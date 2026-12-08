import {shotRate,sourceTime} from './shot-timing.mjs';

export function analyzeBeats(channels,sampleRate) {
  const length = channels[0]?.length ?? 0;
  if (!length || sampleRate <= 0) throw new Error('This track has no readable audio.');
  const hop = Math.max(1,Math.round(sampleRate*.01));
  const step = hop/sampleRate;
  const frames = Math.ceil(length/hop);
  const envelope = new Float32Array(frames);
  const peaks = new Float32Array(frames);
  for (let index = 0; index < frames; index++) {
    const start = index*hop;
    const stop = Math.min(length,start+hop);
    let sum = 0;
    let max = 0;
    for (const channel of channels) {
      for (let sample = start; sample < stop; sample++) {
        const amplitude = Math.abs(channel[sample]);
        max = Math.max(max,amplitude);
        sum += amplitude*amplitude;
      }
    }
    envelope[index] = Math.sqrt(sum / ((stop-start)*channels.length));
    peaks[index] = max;
  }

  const rises = new Float32Array(frames);
  let baseline = 0;
  for (let index = 0; index < frames; index++) {
    const loudness = Math.log1p(envelope[index]*45);
    rises[index] = envelope[index] > .005 ? Math.max(0,loudness-baseline) : 0;
    baseline += (loudness-baseline)*.36;
  }

  const beatFrames = [];
  const gap = Math.round(.235/step);
  const nearby = Math.max(1,Math.round(.025/step));
  let floor = 0;
  for (let index = 0; index < frames; index++) {
    const rise = rises[index];
    const threshold = Math.max(.19,floor*2.1);
    floor += (rise-floor)*.085;
    if (rise < threshold) continue;
    let localPeak = true;
    for (let offset = Math.max(0,index-nearby); offset <= Math.min(frames-1,index+nearby); offset++) {
      if (rises[offset] > rise || (rises[offset] === rise && offset < index)) localPeak = false;
    }
    if (!localPeak) continue;
    const previous = beatFrames.at(-1);
    if (previous !== undefined && index-previous < gap) {
      if (rises[index] > rises[previous]) beatFrames[beatFrames.length-1] = index;
    } else {
      beatFrames.push(index);
    }
  }
  return {beats:beatFrames.map(index => index*step),peaks,step,duration:length/sampleRate};
}

export function beatsInRange(track,start,end) {
  const hits = [];
  if (track.duration <= 0 || !track.beats.length || start > end) return hits;
  const first = Math.max(0,Math.floor(start/track.duration));
  const last = Math.floor(end/track.duration);
  for (let loop = first; loop <= last; loop++) {
    const base = loop*track.duration;
    let left = 0;
    let right = track.beats.length;
    while (left < right) {
      const mid = (left+right)>>>1;
      if (track.beats[mid]+base < start) left = mid+1;
      else right = mid;
    }
    for (let index = left; index < track.beats.length && track.beats[index]+base <= end; index++) {
      hits.push(track.beats[index]+base);
    }
  }
  return hits;
}

export function snapCuts(shots,assets,track) {
  if (shots.length < 2 || !track.beats.length) return {shots,moved:0};
  const bounds = shots.map(shot => {
    const asset = assets.get(shot.id);
    const available = (asset?.duration ?? sourceTime(shot,shot.length))-shot.start;
    const sceneEnd = asset?.scene?.[1];
    const max = Number.isFinite(sceneEnd) ? Math.min(available,sceneEnd-shot.start) : available;
    return {min:Math.min(.15,shot.length),max:Math.max(shot.length,max/shotRate(shot))};
  });
  const original = [0];
  for (const shot of shots) original.push(original.at(-1)+shot.length);
  const cut = [0];
  let moved = 0;

  for (let index = 0; index < shots.length-1; index++) {
    const time = original[index+1];
    const prior = cut.at(-1);
    const next = original[index+2];
    const earliest = Math.max(time-.35,prior+bounds[index].min,next-bounds[index+1].max);
    const latest = Math.min(time+.35,prior+bounds[index].max,next-bounds[index+1].min);
    const hits = beatsInRange(track,earliest-1e-8,latest+1e-8);
    let closest;
    for (const beat of hits) {
      if (closest === undefined || Math.abs(beat-time) < Math.abs(closest-time)) closest = beat;
    }
    if (closest !== undefined && Math.abs(closest-time) > .015) {
      cut.push(closest);
      moved++;
    } else {
      cut.push(time);
    }
  }
  cut.push(original.at(-1));
  return {shots:shots.map((shot,index) => ({...shot,length:cut[index+1]-cut[index]})),moved};
}

export async function analyzeSoundtrack(file) {
  const decoder = new OfflineAudioContext(1,1,16000);
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  return analyzeBeats(channels,buffer.sampleRate);
}
