import {exportStage} from './export-deadline.mjs';
import {createWebmWriter} from './webm-writer.mjs';
import {encodeTimestampedAudio,opusSampleRate} from './timestamp-audio.mjs';

export async function encodeDeterministicVideo({canvas,duration,fps,bitrate,paint,progress,signal,prepareAudio,format = 'webm'}) {
  if (typeof globalThis.VideoEncoder !== 'function' || typeof globalThis.VideoFrame !== 'function') {
    throw new Error('This browser does not have a WebCodecs video encoder.');
  }
  if (duration > 120) throw new Error('Timestamp-based export supports cuts up to two minutes.');
  const {width,height} = canvas;
  const mp4 = format === 'mp4' && await import('./mp4-writer.mjs');
  const config = mp4 ? mp4.h264Config({width,height,bitrate,fps}) :
    {codec:'vp8',width,height,bitrate,framerate:fps,latencyMode:'quality'};
  const {supported} = await exportStage(() => VideoEncoder.isConfigSupported(config),signal,5000,
    'The browser did not report its encoder capabilities.');
  if (!supported) throw new Error(`This browser cannot encode timestamped ${mp4 ? 'H.264' : 'VP8'} at these dimensions.`);
  const audio = await prepareAudio?.(mp4 ? mp4.aacSampleRate : opusSampleRate);
  const maxBytes = 64*1024*1024;
  const muxer = mp4 ? await mp4.createMp4Writer({duration,signal,maxBytes,audio}) :
    createWebmWriter({width,height,fps,duration,maxBytes});
  let encoder, failure, written = 0;
  const frames = Math.ceil(duration*fps-1e-8);
  const frameTime = index => Math.round(index*1e6/fps);
  const frameLength = index => Math.max(1,Math.min(Math.round(duration*1e6),frameTime(index+1))-frameTime(index));
  try {
    const audioTrack = !mp4 && audio && await encodeTimestampedAudio(audio,muxer,signal);
    encoder = new VideoEncoder({
      output(chunk,metadata) {
        if (failure) return;
        try {
          muxer.append(chunk,metadata,frameTime(written),frameLength(written));
          written++;
        } catch (error) { failure = error; }
      },
      error(error) { failure = error; }
    });
    encoder.configure(config);
    for (let index = 0; index < frames; index++) {
      signal.throwIfAborted();
      if (failure) throw failure;
      if (encoder.encodeQueueSize >= 4) {
        await exportStage(() => encoder.flush(),signal,10000,'The browser stopped encoding video frames.');
        if (failure) throw failure;
      }
      if (mp4 && index % 16 === 0) await muxer.drain();
      await paint(index/fps,signal);
      const frame = new VideoFrame(canvas,{timestamp:frameTime(index),duration:frameLength(index)});
      try { encoder.encode(frame,{keyFrame:index % fps === 0}); }
      finally { frame.close(); }
      progress(index/fps);
    }
    await exportStage(() => encoder.flush(),signal,10000,'The browser did not finish encoding the video.');
    if (failure) throw failure;
    progress(duration);
    return await muxer.finish(frames,audioTrack);
  } finally {
    if (encoder && encoder.state !== 'closed') encoder.close();
    if (mp4) muxer.cancel();
  }
}
