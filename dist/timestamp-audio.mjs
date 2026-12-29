import {exportStage} from './export-deadline.mjs';

export const opusSampleRate = 48000;
const packetFrames = 960;
const packetMicros = 20000;

export async function encodeTimestampedAudio(buffer,muxer,signal) {
  if (!globalThis.AudioEncoder || !globalThis.AudioData) throw new Error('This browser has no WebCodecs audio encoder.');
  const config = {codec:'opus',sampleRate:opusSampleRate,numberOfChannels:2,bitrate:128000,
    opus:{frameDuration:packetMicros}};
  const {supported} = await exportStage(() => AudioEncoder.isConfigSupported(config),signal,5000,
    'The browser did not report Opus support.');
  if (!supported) throw new Error('This browser cannot encode the mix as Opus.');
  let header, failure, first, shift = 0, count = 0;
  const encoder = new AudioEncoder({
    output(chunk,metadata) {
      if (failure) return;
      try {
        const description = metadata?.decoderConfig?.description;
        if (description) header = new Uint8Array(description).slice();
        first ??= chunk.timestamp;
        // Firefox reports packet zero at the input start and subsequent packets
        // on a priming-adjusted timeline. WebM signals that delay separately.
        if (count === 1 && header?.length >= 12) {
          const preSkip = new DataView(header.buffer).getUint16(10,true);
          const delayMicros = Math.round(preSkip*1e6/opusSampleRate);
          if (Math.abs(chunk.timestamp-first-packetMicros+delayMicros) <= 1) shift = -delayMicros;
        }
        if ((count > 0 && Math.abs(chunk.timestamp-first-count*packetMicros-shift) > 1) ||
            (chunk.duration != null && chunk.duration !== packetMicros)) {
          throw new Error('The Opus encoder returned an unexpected packet timeline.');
        }
        muxer.appendAudio(chunk);
        count++;
      } catch (error) { failure = error; }
    },
    error(error) { failure = error; }
  });
  const planes = [buffer.getChannelData(0),buffer.getChannelData(1)];
  const data = new Float32Array(packetFrames*2);
  try {
    encoder.configure(config);
    // Feed one extra packet so the encoder look-ahead cannot truncate the end of the mix.
    for (let start = 0; start < buffer.length+packetFrames; start += packetFrames) {
      signal.throwIfAborted();
      if (failure) throw failure;
      while (encoder.encodeQueueSize >= 8) {
        let dequeued;
        try {
          await exportStage(() => {
            if (encoder.encodeQueueSize < 8) return;
            return new Promise(resolve => {
              dequeued = resolve;
              encoder.addEventListener('dequeue',dequeued,{once:true});
            });
          },signal,10000,'The Opus encoder stopped responding.');
        } finally {
          if (dequeued) encoder.removeEventListener('dequeue',dequeued);
        }
        if (failure) throw failure;
      }
      data.fill(0);
      for (const [channel,samples] of planes.entries()) {
        data.set(samples.subarray(start,start+packetFrames),channel*packetFrames);
      }
      const audio = new AudioData({format:'f32-planar',sampleRate:opusSampleRate,numberOfChannels:2,
        numberOfFrames:packetFrames,timestamp:start/packetFrames*packetMicros,data});
      try { encoder.encode(audio); } finally { audio.close(); }
    }
    await exportStage(() => encoder.flush(),signal,10000,'The browser did not finish encoding Opus.');
    if (failure) throw failure;
    if (header?.length !== 19 || new TextDecoder().decode(header.subarray(0,8)) !== 'OpusHead' || header[9] !== 2 || header[18] !== 0) {
      throw new Error('The Opus encoder did not provide compatible track metadata.');
    }
    const preSkip = new DataView(header.buffer).getUint16(10,true);
    const packetCount = Math.ceil((buffer.length+preSkip)/packetFrames);
    return {header,packetCount,delay:Math.round(preSkip*1e9/opusSampleRate),
      padding:Math.round((packetCount*packetFrames-buffer.length-preSkip)*1e9/opusSampleRate)};
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
