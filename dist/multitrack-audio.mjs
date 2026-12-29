import {compositionLayers,enforceOverlap,timelineDuration} from './project/multitrack.mjs';
import {connectSpeech} from './narration.mjs';
import {musicLevel} from './export-settings.mjs';
import {encodeWave} from './audio-export.mjs';
import {animatedValue} from './project/clip-animation.mjs';
import {waveInfo} from './project/wave-duration.mjs';
import {clipSourceTime,sourceDistance} from './project/clip-source-time.mjs';
import {configuredTransitions,transitionProgress} from './project/clip-transition.mjs';
import {profileClipAudio} from './project/quiet-audio.mjs';
import {emotionMusicGain} from './emotion-curve.mjs';
import {exportStage} from './export-deadline.mjs';

const maxDecodedBytes = 256*1024*1024;
const sampleRate = 44100;

async function decodeAudio(context,file) {
  const wave = await waveInfo(file);
  try {
    // PCM WAV stays usable on browser builds that only provide the Web Audio mixer.
    if (wave?.codec !== 1 || wave.bits !== 16 || wave.channels > 2 || wave.blockAlign !== wave.channels*2 ||
        wave.size*2 > maxDecodedBytes) return await context.decodeAudioData(await file.arrayBuffer());
    const data = new DataView(await file.slice(wave.start,wave.start+wave.size).arrayBuffer());
    const buffer = context.createBuffer(wave.channels,wave.size/wave.blockAlign,wave.sampleRate);
    for (let channel = 0; channel < wave.channels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] = data.getInt16(i*wave.blockAlign+channel*2,true)/32768;
    }
    return buffer;
  } catch { return undefined; }
}

export async function scanClipAudio(asset,clip,signal) {
  const OfflineContext = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (typeof OfflineContext !== 'function') throw new Error('Local audio decoding is unavailable in this browser.');
  if (!asset?.file || asset.file.size > 32*1024*1024 || !(asset.duration <= 600) || clip.length > 300) {
    throw new Error('Choose a source up to 32 MiB and ten minutes, with a selection up to five minutes.');
  }
  const context = new OfflineContext(1,1,sampleRate);
  const buffer = await decodeAudio(context,asset.file);
  signal.throwIfAborted();
  if (!buffer) throw new Error('The browser could not decode an audio stream for this clip.');
  return profileClipAudio(buffer,{...clip,signal});
}

export function audibleClips(timeline,media,levels) {
  const visual = new Map(media.map(item => [item.id,item]));
  return compositionLayers(timeline).audio.filter(clip =>
    clip.kind === 'video' ? levels.clip > 0 && visual.get(clip.mediaId)?.hasAudio !== false :
      levels[clip.kind] > 0);
}

export function clipGainAt(clip,local,levels,narration = []) {
  const source = clip.kind === 'video' ? 'clip' : clip.kind;
  const volume = animatedValue(clip,'volume',local)/100;
  if (clip.kind !== 'music') return levels[source]*volume;
  const at = clip.start+local;
  let duck = 0;
  for (const voice of narration) {
    const attack = (at-voice.start+.12)/.12;
    const release = (voice.start+voice.playLength+.23-at)/.23;
    duck = Math.max(duck,Math.min(1,attack,release));
  }
  const emotion = levels.duration > 0 ? emotionMusicGain(levels.emotion,at/levels.duration) : 1;
  return musicLevel(levels.music,local,clip.length,levels.fade)*volume*(1-.68*duck)*emotion;
}

export async function prepareMultitrackAudio(context,{timeline,media,audioAssets,levels,signal}) {
  const clips = audibleClips(timeline,media,levels);
  enforceOverlap(clips,'audio');
  const sources = new Map([...media,...audioAssets].map(item => [item.id,item]));
  const fades = new Map();
  for (const pair of configuredTransitions(timeline)) {
    if (!pair.settings.audio) continue;
    for (const [clip,incoming] of [[pair.incoming,true],[pair.outgoing,false]]) {
      if (!fades.has(clip.id)) fades.set(clip.id,[]);
      fades.get(clip.id).push({pair,incoming});
    }
  }
  const buffers = new Map();
  const entries = [];
  let bytes = 0;
  let skipped = 0;
  for (const clip of clips) {
    signal?.throwIfAborted();
    if (!buffers.has(clip.mediaId)) {
      const file = sources.get(clip.mediaId)?.file;
      if (file?.size > maxDecodedBytes) throw new Error('An audio source is too large for the browser mixer.');
      const buffer = file && await decodeAudio(context,file);
      signal?.throwIfAborted();
      if (buffer) {
        bytes += buffer.length*buffer.numberOfChannels*4;
        if (bytes > maxDecodedBytes) throw new Error('This cut exceeds the browser audio memory limit.');
      }
      buffers.set(clip.mediaId,buffer);
    }
    const buffer = buffers.get(clip.mediaId);
    if (!buffer) {
      skipped++;
      continue;
    }
    const playLength = Math.min(clip.length,(buffer.duration-clip.sourceStart)/clip.rate);
    if (playLength > 0) entries.push({clip,buffer,playLength,fades:fades.get(clip.id) ?? []});
  }
  return {entries,skipped};
}

export function scheduleMultitrackAudio(context,destination,entries,levels,anchor,from = 0) {
  if (!entries.length) return () => {};
  const master = context.createDynamicsCompressor();
  master.threshold.value = -3;
  master.knee.value = 0;
  master.ratio.value = 16;
  master.connect(destination);
  const narration = levels.duck ? entries.filter(({clip}) => clip.kind === 'narration')
    .map(({clip,playLength}) => ({start:clip.start,playLength})) : [];
  const nodes = [];
  for (const {clip,buffer,playLength,fades = []} of entries) {
    const local = Math.max(0,from-clip.start);
    if (local >= playLength) continue;
    const when = anchor + Math.max(0,clip.start-from);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = clip.rate;
    source.connect(gain);
    connectSpeech(context,gain,master,levels.cleanup && clip.kind !== 'music');
    const valueAt = offset => fades.reduce((value,{pair,incoming}) => {
      const progress = transitionProgress(pair,clip.start+offset);
      return value*(incoming ? progress : 1-progress);
    },clipGainAt(clip,offset,levels,narration));
    gain.gain.setValueAtTime(valueAt(local),when);
    const offsets = new Set();
    if (clip.keyframes?.volume?.length > 1 || clip.kind === 'music' && (levels.fade || narration.length)) {
      // Short ramps approximate eased volume curves without scheduling one event per sample.
      const points = Math.ceil((playLength-local)*50);
      for (let i = 1; i <= points; i++) {
        offsets.add(local+(playLength-local)*i/points);
      }
    }
    if (clip.kind === 'music' && levels.emotion && levels.duration > 0) {
      offsets.add(playLength);
      for (let i = 1; i < levels.emotion.length; i++) {
        const offset = levels.duration*i/(levels.emotion.length-1)-clip.start;
        if (offset > local && offset < playLength) offsets.add(offset);
      }
    }
    for (const {pair} of fades) {
      const start = Math.max(local,pair.start-clip.start);
      const end = Math.min(playLength,pair.end-clip.start);
      const points = Math.ceil((end-start)*50);
      if (start > local && start < playLength) offsets.add(start);
      for (let i = 1; i <= points; i++) offsets.add(start+(end-start)*i/points);
    }
    for (const offset of [...offsets].sort((a,b) => a-b)) {
      gain.gain.linearRampToValueAtTime(valueAt(offset),when+offset-local);
    }
    source.start(when,clipSourceTime(clip,local),sourceDistance(clip,playLength)-sourceDistance(clip,local));
    nodes.push(source);
  }
  return () => {
    for (const source of nodes) {
      source.stop();
      source.disconnect();
    }
    master.disconnect();
  };
}

export async function renderMultitrackMix(options,{rate = sampleRate,allowEmpty = false} = {}) {
  const OfflineContext = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (typeof OfflineContext !== 'function') throw new Error('Offline audio rendering is unavailable in this browser.');
  const signal = options.signal ?? new AbortController().signal;
  const duration = timelineDuration(options.timeline);
  const frames = Math.ceil(duration*rate);
  if (!frames || frames*2*4 > maxDecodedBytes) throw new Error('This cut is empty or too long for offline audio rendering.');
  const context = new OfflineContext(2,frames,rate);
  const {entries,skipped} = await exportStage(() => prepareMultitrackAudio(context,{...options,signal}),signal,30000,
    'Audio preparation timed out.');
  if (!entries.length) {
    if (allowEmpty) return {buffer:undefined,skipped};
    throw new Error('No readable, unmuted audio in the multitrack cut.');
  }
  scheduleMultitrackAudio(context,context.destination,entries,options.levels,0);
  const buffer = await exportStage(() => context.startRendering(),signal,30000,'Offline audio rendering timed out.');
  return {buffer,skipped};
}

export async function renderMultitrackWav(options) {
  const {buffer,skipped} = await renderMultitrackMix(options);
  return {file:encodeWave(buffer),skipped};
}
