import {exportStage} from './export-deadline.mjs';
import {createWebmWriter} from './webm-writer.mjs';
import {encodeTimestampedAudio} from './timestamp-audio.mjs';

export async function encodeDeterministicVideo({canvas,duration,fps,bitrate,paint,progress,signal,audio}) {
  if (typeof globalThis.VideoEncoder !== 'function' || typeof globalThis.VideoFrame !== 'function') {
    throw new Error('This browser does not have a WebCodecs video encoder.');
  }
  if (duration > 120) throw new Error('Timestamp-based export supports cuts up to two minutes.');
  const {width,height} = canvas;
  const config = {codec:'vp8',width,height,bitrate,framerate:fps,latencyMode:'quality'};
  const {supported} = await exportStage(() => VideoEncoder.isConfigSupported(config),signal,5000,
    'The browser did not report its encoder capabilities.');
  if (!supported) throw new Error('This browser cannot encode deterministic VP8 at these dimensions.');
  const muxer = createWebmWriter({width,height,fps,duration,maxBytes:64*1024*1024});
  const audioTrack = audio && await encodeTimestampedAudio(audio,muxer,signal);
  let failure;
  const encoder = new VideoEncoder({
    output(chunk) {
      if (failure) return;
      try { muxer.append(chunk); } catch (error) { failure = error; }
    },
    error(error) { failure = error; }
  });
  const frames = Math.ceil(duration*fps-1e-8);
  try {
    encoder.configure(config);
    for (let index = 0; index < frames; index++) {
      signal.throwIfAborted();
      if (failure) throw failure;
      if (encoder.encodeQueueSize >= 4) {
        await exportStage(() => encoder.flush(),signal,10000,'The browser stopped encoding video frames.');
        if (failure) throw failure;
      }
      await paint(index/fps,signal);
      const timestamp = Math.round(index*1e6/fps);
      const end = Math.round(Math.min(duration,(index+1)/fps)*1e6);
      const frame = new VideoFrame(canvas,{timestamp,duration:Math.max(1,end-timestamp)});
      try { encoder.encode(frame,{keyFrame:index % fps === 0}); }
      finally { frame.close(); }
      progress(index/fps);
    }
    await exportStage(() => encoder.flush(),signal,10000,'The browser did not finish encoding the video.');
    if (failure) throw failure;
    progress(duration);
    return muxer.finish(frames,audioTrack);
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
