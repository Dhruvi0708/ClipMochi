import {shotAudioLevel} from './shot-audio.mjs';
import {shotRate} from './shot-timing.mjs';

export const speechSampleRate = 16000;
const sampleRate = speechSampleRate;

export function speechMix(buffer) {
  if (!buffer) return;
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const mono = new Float32Array(buffer.length);
  let peak = 0;
  for (let frame = 0; frame < mono.length; frame++) {
    const value = (left[frame]+right[frame])/2;
    mono[frame] = value;
    peak = Math.max(peak,Math.abs(value));
  }
  return peak > .0001 ? mono : undefined;
}

export async function collectSpeech(shots,media,signal,progress) {
  const duration = shots.reduce((total,shot) => total+shot.length,0);
  const audio = new Float32Array(Math.ceil(duration*sampleRate));
  const decoder = new OfflineAudioContext(1,1,sampleRate);
  const assets = new Map(media.map(item => [item.id,item]));
  let previous;
  let buffer;
  let seconds = 0;
  let skipped = 0;
  let peak = 0;
  for (const [index,shot] of shots.entries()) {
    signal.throwIfAborted();
    const item = assets.get(shot.id);
    const at = Math.round(seconds*sampleRate);
    seconds += shot.length;
    if (item.isPhoto || !shotAudioLevel(shot)) continue;
    progress('Reading audio from shot ' + (index+1) + ' of ' + shots.length + '…');
    if (item !== previous) {
      previous = item;
      buffer = undefined;
      try {
        buffer = await decoder.decodeAudioData(await item.file.arrayBuffer());
      } catch {
        skipped++;
        continue;
      }
    }
    signal.throwIfAborted();
    if (!buffer) {
      skipped++;
      continue;
    }
    const start = Math.round(shot.start*sampleRate);
    const rate = shotRate(shot);
    const end = Math.min(audio.length,Math.round(seconds*sampleRate));
    const channels = Array.from({length:buffer.numberOfChannels},(_,channel) => buffer.getChannelData(channel));
    for (let target=at; target<end; target++) {
      const position = start+(target-at)*rate;
      const source = Math.floor(position);
      if (source >= buffer.length) break;
      const next = Math.min(buffer.length-1,source+1);
      let level = 0;
      for (const channel of channels) level += channel[source] + (channel[next]-channel[source])*(position-source);
      audio[target] = level/channels.length;
      peak = Math.max(peak,Math.abs(audio[target]));
    }
  }
  return {audio:peak > .0001 ? audio : null,duration,skipped};
}

export function recognizeSpeech(audio,language,signal,onProgress,wordTiming = false) {
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const worker = new Worker(new URL('./speech-worker.mjs',import.meta.url),{type:'module'});
    function finish(error,result) {
      worker.terminate();
      signal.removeEventListener('abort',cancel);
      if (error) reject(error);
      else resolve(result);
    }
    const cancel = () => finish(signal.reason ?? new DOMException('Cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage = ({data}) => {
      if (data.type === 'progress') onProgress(data.message);
      if (data.type === 'result') finish(null,{chunks:data.chunks,wordTiming:data.wordTiming === true});
      if (data.type === 'error') finish(new Error(data.message));
    };
    worker.onerror = () => finish(new Error('The speech engine could not start in this browser.'));
    worker.onmessageerror = () => finish(new Error('The speech engine returned an unreadable result.'));
    worker.postMessage({audio,language,wordTiming},[audio.buffer]);
  });
}

export function timedWordCues(chunks,duration) {
  const cues = [];
  let group = [], end = 0, text = '';
  function flush() {
    if (!group.length) return;
    const start = group[0];
    const wordTiming = group.length > 1 && group.length === text.split(/\s+/u).length ? group : undefined;
    cues.push({start,end,text,generated:true,...(wordTiming && {wordTiming})});
    group = [];
    text = '';
    end = 0;
  }
  for (const word of timedCues(chunks,duration).sort((a,b) => a.start-b.start)) {
    if (group.length && word.start > group.at(-1) &&
        (word.start-end > .6 || word.end-group[0] > 4 || text.length+word.text.length > 55 || /[.!?।]$/u.test(text))) {
      end = Math.min(end,word.start);
      flush();
    }
    if (word.start !== group.at(-1)) group.push(word.start);
    text += (text ? ' ' : '') + word.text;
    end = Math.max(end,word.end);
  }
  flush();
  return cues;
}

export function timedCues(chunks,duration) {
  const cues = [];
  for (const chunk of chunks) {
    const [start,end] = chunk.timestamp ?? [];
    const text = chunk.text?.trim();
    if (!text || !Number.isFinite(start) || start >= duration) continue;
    const from = Math.max(0,start);
    const to = Math.min(duration,Number.isFinite(end) ? end : duration);
    const roundedStart = Math.round(from*1000)/1000;
    const roundedEnd = Math.round(to*1000)/1000;
    if (roundedEnd <= roundedStart) continue;
    cues.push({start:roundedStart,end:roundedEnd,text,generated:true});
  }
  return cues;
}
