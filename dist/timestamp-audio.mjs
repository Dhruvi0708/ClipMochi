import {exportStage} from './export-deadline.mjs';

export const opusSampleRate = 48000;
const packetFrames = 960;
const packetMicros = 20000;

export async function encodeTimestampedAudio(buffer,muxer,signal) {
  const config = {codec:'opus',sampleRate:opusSampleRate,numberOfChannels:2,bitrate:128000,opus:{frameDuration:packetMicros}};
  let header, first, shift = 0, count = 0;
  await encodeAudioPackets({buffer,config,signal,frames:packetFrames,tail:packetFrames,label:'Opus',
    output(chunk,metadata) {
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
    }});
  if (header?.length !== 19 || new TextDecoder().decode(header.subarray(0,8)) !== 'OpusHead' || header[9] !== 2 || header[18] !== 0) {
    throw new Error('The Opus encoder did not provide compatible track metadata.');
  }
  const preSkip = new DataView(header.buffer).getUint16(10,true);
  const packetCount = Math.ceil((buffer.length+preSkip)/packetFrames);
  return {header,packetCount,delay:Math.round(preSkip*1e9/opusSampleRate),
    padding:Math.round((packetCount*packetFrames-buffer.length-preSkip)*1e9/opusSampleRate)};
}

export async function encodeAudioPackets({buffer,config,signal,frames,tail,label,output,drain}) {
  if (!globalThis.AudioEncoder || !globalThis.AudioData) throw new Error('This browser has no WebCodecs audio encoder.');
  if (buffer.sampleRate !== config.sampleRate || buffer.numberOfChannels !== config.numberOfChannels) {
    throw new Error('The offline mix does not match the export audio configuration.');
  }
  const {supported} = await exportStage(() => AudioEncoder.isConfigSupported(config),signal,5000,
    `The browser did not report ${label} support.`);
  if (!supported) throw new Error(`This browser cannot encode the mix as ${label}.`);
  let failure;
  const encoder = new AudioEncoder({
    output(chunk,metadata) {
      if (failure) return;
      try { output(chunk,metadata); } catch (error) { failure = error; }
    },
    error(error) { failure = error; }
  });
  const {sampleRate,numberOfChannels} = config;
  const planes = Array.from({length:numberOfChannels},(_,channel) => buffer.getChannelData(channel));
  const data = new Float32Array(frames*numberOfChannels);
  try {
    encoder.configure(config);
    // Supply silence past the mix boundary so codec look-ahead cannot truncate it.
    for (let start = 0; start < buffer.length+tail; start += frames) {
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
          },signal,10000,`The ${label} encoder stopped responding.`);
        } finally {
          if (dequeued) encoder.removeEventListener('dequeue',dequeued);
        }
        if (failure) throw failure;
      }
      if (drain && start % (frames*16) === 0) await drain();
      data.fill(0);
      for (const [channel,samples] of planes.entries()) {
        data.set(samples.subarray(start,start+frames),channel*frames);
      }
      const audio = new AudioData({format:'f32-planar',sampleRate,numberOfChannels,
        numberOfFrames:frames,timestamp:Math.round(start*1e6/sampleRate),data});
      try { encoder.encode(audio); } finally { audio.close(); }
    }
    await exportStage(() => encoder.flush(),signal,10000,`The browser did not finish encoding ${label}.`);
    if (failure) throw failure;
    await drain?.();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
