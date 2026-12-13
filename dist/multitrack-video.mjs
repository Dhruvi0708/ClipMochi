import {supportedFormats} from './export-settings.mjs';
import {scheduleMultitrackAudio} from './multitrack-audio.mjs';

class RecorderFailure extends Error {}

function nextFrame(signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const cancel = () => {
      cancelAnimationFrame(frame);
      reject(signal.reason);
    };
    const frame = requestAnimationFrame(() => {
      signal.removeEventListener('abort',cancel);
      resolve();
    });
    signal.addEventListener('abort',cancel,{once:true});
  });
}

export async function playComposition({paint,duration,from = 0,fps,signal,progress,
  audioContext,entries,levels,destination,recorderStart}) {
  await paint(from,signal);
  signal.throwIfAborted();
  const clock = audioContext ? () => audioContext.currentTime : () => performance.now()/1000;
  recorderStart?.();
  const anchor = clock();
  const stopAudio = audioContext && scheduleMultitrackAudio(audioContext,destination,entries,levels,anchor,from);
  try {
    let frame = 0;
    do {
      const timestamp = Math.min(duration-1e-6,from+frame/fps);
      await paint(Math.max(0,timestamp),signal);
      progress(Math.max(from,timestamp),duration);
      const next = frame+1;
      let elapsed;
      do {
        await nextFrame(signal);
        elapsed = clock()-anchor;
      } while (elapsed < Math.min(next/fps,duration-from));
      frame = Math.max(next,Math.floor(elapsed*fps));
      if (elapsed >= duration-from) break;
    } while (from+frame/fps < duration);
    progress(duration,duration);
  } finally { stopAudio?.(); }
}

async function recordingAttempt(options,format,mime) {
  const {canvas,signal,audioContext,fps,bitrate} = options;
  const destination = audioContext?.createMediaStreamDestination();
  let stream;
  let recorder;
  let timeout;
  const attempt = new AbortController();
  try {
    try {
      stream = canvas.captureStream(fps);
      for (const track of destination?.stream.getAudioTracks() ?? []) stream.addTrack(track);
      recorder = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrate});
    } catch { throw new RecorderFailure('The browser could not start the ' + format.toUpperCase() + ' encoder.'); }
    const chunks = [];
    let recorderError;
    const finish = new Promise(resolve => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => resolve(new Blob(chunks,{type:recorder.mimeType || mime}));
      recorder.onerror = () => {
        recorderError = new RecorderFailure('The ' + format.toUpperCase() + ' encoder stopped unexpectedly.');
        attempt.abort(recorderError);
        resolve(null);
      };
    });
    await playComposition({...options,from:0,signal:AbortSignal.any([signal,attempt.signal]),
      destination,recorderStart() {
        try { recorder.start(250); }
        catch { throw new RecorderFailure('The browser rejected the selected video codec.'); }
      },
      async paint(time,abortSignal) {
        await options.paint(time,abortSignal);
        if (recorder.state === 'recording') stream.getVideoTracks()[0]?.requestFrame?.();
      }
    });
    signal.throwIfAborted();
    if (recorder.state === 'recording') recorder.stop();
    let onAbort;
    try {
      const file = await Promise.race([finish,new Promise((_,reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener('abort',onAbort,{once:true});
        timeout = setTimeout(() => reject(new RecorderFailure('The browser did not finish encoding the video.')),6000);
      })]);
      if (recorderError) throw recorderError;
      if (!file?.size) throw new RecorderFailure('The browser produced an empty ' + format.toUpperCase() + ' recording.');
      return file;
    } finally { signal.removeEventListener('abort',onAbort); }
  } finally {
    clearTimeout(timeout);
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    destination?.stream.getTracks().forEach(track => track.stop());
    destination?.disconnect();
  }
}

export async function recordComposition(options) {
  if (!options.canvas.captureStream || typeof MediaRecorder === 'undefined') {
    throw new Error('Canvas video recording is unavailable in this browser.');
  }
  const formats = supportedFormats(MediaRecorder,options.entries.length > 0);
  const candidates = options.choice === 'auto' ? [...formats] : [[options.choice,formats.get(options.choice)]];
  if (!candidates[0]?.[1]) throw new Error('This browser cannot record the selected video and audio format.');
  for (const [index,[format,mime]] of candidates.entries()) {
    options.signal.throwIfAborted();
    try {
      return {file:await recordingAttempt(options,format,mime),format};
    } catch (error) {
      if (!(error instanceof RecorderFailure) || index+1 === candidates.length || options.signal.aborted) throw error;
      options.retry(candidates[index+1][0]);
    }
  }
}
