import {connectSpeech,prepareNarration,scheduleBackground} from './narration.mjs';
import {shotAudioLevel} from './shot-audio.mjs';
import {shotRate} from './shot-timing.mjs';

export async function renderAudioMix(shots,media,music,levels,narration) {
  const sampleRate = 44100;
  const duration = shots.reduce((time,shot) => time+shot.length,0);
  const graph = new OfflineAudioContext(2,Math.ceil(duration*sampleRate),sampleRate);
  const assets = new Map(media.map(item => [item.id,item]));
  const buffers = new Map();
  const voice = await prepareNarration(graph,graph.destination,narration,duration,levels.cleanup);
  voice?.start(0);
  let sources = voice ? 1 : 0;
  let skipped = 0;
  let at = 0;
  const clipGain = graph.createGain();
  clipGain.gain.value = levels.clip;
  connectSpeech(graph,clipGain,graph.destination,levels.cleanup);
  async function decode(file) {
    try { return await graph.decodeAudioData(await file.arrayBuffer()); }
    catch { return null; }
  }
  for (const shot of shots) {
    const start = at;
    at += shot.length;
    const asset = assets.get(shot.id);
    const level = shotAudioLevel(shot);
    if (asset.isPhoto || !levels.clip || !level) continue;
    if (!buffers.has(asset.id)) buffers.set(asset.id,await decode(asset.file));
    const buffer = buffers.get(asset.id);
    if (!buffer) {
      skipped++;
      continue;
    }
    if (shot.start >= buffer.duration) continue;
    const source = graph.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = shotRate(shot);
    const gain = graph.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(clipGain);
    source.start(start,shot.start,Math.min(shot.length*shotRate(shot),buffer.duration-shot.start));
    sources++;
  }
  if (music && levels.music) {
    const buffer = await decode(music);
    if (!buffer) throw new Error('Could not decode the background music.');
    const source = graph.createBufferSource();
    const gain = graph.createGain();
    source.buffer = buffer;
    source.loop = true;
    scheduleBackground(gain.gain,0,duration,levels.music,levels.fade,voice?.windows ?? [],levels.emotion);
    source.connect(gain).connect(graph.destination);
    source.start(0);
    sources++;
  }
  if (!sources) throw new Error('No readable audio in the cut. Add music, narration, or unmute a video clip.');
  return {file:encodeWave(await graph.startRendering()),skipped};
}

export function encodeWave(buffer) {
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  const bytes = buffer.length*channels.length*2;
  const wave = new DataView(new ArrayBuffer(44+bytes));
  const word = (at,text) => Array.from(text).forEach((character,index) => wave.setUint8(at+index,character.charCodeAt(0)));
  word(0,'RIFF');
  wave.setUint32(4,bytes+36,true);
  word(8,'WAVE');
  word(12,'fmt ');
  wave.setUint32(16,16,true);
  wave.setUint16(20,1,true);
  wave.setUint16(22,channels.length,true);
  wave.setUint32(24,buffer.sampleRate,true);
  wave.setUint32(28,buffer.sampleRate*channels.length*2,true);
  wave.setUint16(32,channels.length*2,true);
  wave.setUint16(34,16,true);
  word(36,'data');
  wave.setUint32(40,bytes,true);
  let at = 44;
  for (let sample = 0; sample < buffer.length; sample++) {
    for (const channel of channels) {
      const value = Math.max(-1,Math.min(1,channel[sample]));
      wave.setInt16(at,value*(value < 0 ? 32768 : 32767),true);
      at += 2;
    }
  }
  return new Blob([wave],{type:'audio/wav'});
}
