import {musicLevel} from './export-settings.mjs';
import {energyAt} from './emotion-curve.mjs';

export function connectSpeech(context,input,output,enabled) {
  if (!enabled) {
    input.connect(output);
    return;
  }
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 105;
  const lowpass = context.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 7600;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -19;
  compressor.ratio.value = 3;
  compressor.attack.value = .007;
  compressor.release.value = .18;
  input.connect(highpass).connect(lowpass).connect(compressor).connect(output);
}

export function narrationWindows(buffer,offset,duration,volume) {
  if (!volume) return [];
  const frames = Math.max(1,Math.round(buffer.sampleRate*.035));
  const end = Math.min(buffer.length,Math.round(Math.max(0,duration-offset)*buffer.sampleRate));
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  const windows = [];
  for (let first = 0; first < end; first += frames) {
    const last = Math.min(end,first+frames);
    let power = 0;
    for (const channel of channels) {
      for (let at = first; at < last; at += 4) power += channel[at]**2;
    }
    if (Math.sqrt(power/(Math.ceil((last-first)/4)*channels.length))*volume < .017) continue;
    const start = offset+first/buffer.sampleRate;
    const stop = offset+last/buffer.sampleRate;
    const prior = windows.at(-1);
    if (prior && start-prior.end <= .24) prior.end = stop;
    else windows.push({start,end:stop});
  }
  return windows;
}

export function scheduleBackground(parameter,start,duration,level,fade,windows,emotion) {
  const valueAt = time => musicLevel(level,time,duration,fade) *
    (emotion ? .65 + .35*energyAt(emotion,time/duration) : 1);
  if (!fade && !windows.length && !emotion) {
    parameter.setValueAtTime(level,start);
    return;
  }
  const points = new Set([0,duration]);
  if (emotion) for (let index=1; index<emotion.length-1; index++) points.add(duration*index/(emotion.length-1));
  if (fade) {
    const edge = Math.min(duration/2,1);
    points.add(edge);
    points.add(duration-edge);
  }
  for (const {start:from,end:to} of windows) {
    points.add(Math.max(0,from-.12));
    points.add(from);
    points.add(to);
    points.add(Math.min(duration,to+.23));
  }
  let windowIndex = 0;
  for (const time of [...points].sort((a,b) => a-b)) {
    while (windowIndex < windows.length && windows[windowIndex].end+.23 < time) windowIndex++;
    let duck = 0;
    for (let index = windowIndex; index < windows.length && windows[index].start-.12 <= time; index++) {
      const window = windows[index];
      duck = Math.max(duck,Math.max(0,Math.min(1,(time-window.start+.12)/.12,(window.end+.23-time)/.23)));
    }
    const value = valueAt(time)*(1-.68*duck);
    if (time === 0) parameter.setValueAtTime(value,start);
    else parameter.linearRampToValueAtTime(value,start+time);
  }
}

export async function prepareNarration(context,output,track,duration,cleanup) {
  if (!track?.file || track.start >= duration || track.volume <= 0) return null;
  let buffer;
  try { buffer = await context.decodeAudioData(await track.file.arrayBuffer()); }
  catch { throw new Error('Could not decode the voice-over audio. Try another file.'); }
  const source = context.createBufferSource();
  const gain = context.createGain();
  gain.gain.value = track.volume;
  source.buffer = buffer;
  source.connect(gain);
  connectSpeech(context,gain,output,cleanup);
  return {
    windows:track.duck ? narrationWindows(buffer,track.start,duration,track.volume) : [],
    start(time) {
      source.start(time+track.start,0,Math.min(buffer.duration,duration-track.start));
    }
  };
}

export function microphoneFormat(recorder) {
  return [
    {type:'audio/webm;codecs=opus',extension:'webm'},
    {type:'audio/mp4',extension:'m4a'},
    {type:'audio/ogg;codecs=opus',extension:'ogg'}
  ].find(format => recorder?.isTypeSupported?.(format.type));
}
