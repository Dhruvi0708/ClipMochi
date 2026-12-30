import {BufferTarget,EncodedAudioPacketSource,EncodedPacket,EncodedVideoPacketSource,Mp4OutputFormat,Output} from 'mediabunny';
import {exportStage} from './export-deadline.mjs';
import {encodeAudioPackets} from './timestamp-audio.mjs';

const aacFrames = 1024;
export const aacSampleRate = 48000;

export function h264Config({width,height,bitrate,fps}) {
  const blocks = Math.ceil(width/16)*Math.ceil(height/16);
  const level = blocks <= 3600 && blocks*fps <= 108000 ? '1f' :
    blocks <= 8704 && blocks*fps <= 522240 ? '2a' : '33';
  return {codec:`avc1.4200${level}`,avc:{format:'avc'},width,height,bitrate,framerate:fps,latencyMode:'quality'};
}

export async function createMp4Writer({duration,signal,maxBytes,audio:mix}) {
  const target = new BufferTarget();
  const output = new Output({format:new Mp4OutputFormat({fastStart:false}),target});
  const video = new EncodedVideoPacketSource('avc');
  const audio = mix && new EncodedAudioPacketSource('aac');
  output.addVideoTrack(video);
  if (audio) output.addAudioTrack(audio);
  let bytes = 0, frames = 0, pending = Promise.resolve(), failure;
  const drain = async () => {
    await exportStage(() => pending,signal,10000,'Writing MP4 packets timed out.');
    if (failure) throw failure;
  };
  const append = (source,chunk,metadata,timestamp,length) => {
    if (failure) throw failure;
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error('Timestamp-based MP4 exceeded its memory budget.');
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    const packet = new EncodedPacket(data,chunk.type,timestamp,length);
    pending = pending.then(() => {
      if (!failure && !signal.aborted) return source.add(packet,metadata);
    }).catch(error => { failure = error; });
  };
  try {
    await exportStage(() => output.start(),signal,10000,'Starting the MP4 writer timed out.');
    if (audio) {
      const config = {codec:'mp4a.40.2',sampleRate:aacSampleRate,numberOfChannels:2,bitrate:128000,aac:{format:'aac'}};
      const limit = Math.min(mix.length,Math.round(duration*aacSampleRate));
      let origin, packets = 0, writtenEnd;
      await encodeAudioPackets({buffer:mix,config,signal,frames:aacFrames,tail:3*aacFrames,label:'AAC',drain,
        output(chunk,metadata) {
          const start = Math.round(chunk.timestamp*aacSampleRate/1e6);
          origin ??= start;
          const expected = origin+packets*aacFrames;
          const packetLength = chunk.duration == null ? aacFrames : Math.round(chunk.duration*aacSampleRate/1e6);
          if (origin > 0 || origin < -3*aacFrames || Math.abs(start-expected) > 1 || Math.abs(packetLength-aacFrames) > 1) {
            throw new Error('The AAC encoder returned an unexpected packet timeline.');
          }
          packets++;
          if (expected >= limit) return;
          writtenEnd = Math.min(expected+aacFrames,limit);
          append(audio,chunk,metadata,expected/aacSampleRate,(writtenEnd-expected)/aacSampleRate);
        }});
      if (writtenEnd !== limit) throw new Error('The AAC encoder did not cover the full mix.');
      audio.close();
    }
  } catch (error) {
    void output.cancel().catch(() => {});
    throw error;
  }
  return {
    append(chunk,metadata,timestamp,length) {
      if (chunk.timestamp !== timestamp || (frames === 0 && chunk.type !== 'key')) {
        throw new Error('The H.264 encoder returned an unexpected frame timeline.');
      }
      append(video,chunk,metadata,timestamp/1e6,length/1e6);
      frames++;
    },
    drain,
    async finish(expectedFrames) {
      if (frames !== expectedFrames) throw new Error('The H.264 encoder did not return every video frame.');
      await drain();
      video.close();
      await exportStage(() => output.finalize(),signal,10000,'Finalizing the MP4 file timed out.');
      if (!target.buffer?.byteLength || target.buffer.byteLength > maxBytes) {
        throw new Error('The MP4 file was empty or exceeded its memory budget.');
      }
      return new Blob([target.buffer],{type:'video/mp4'});
    },
    cancel() { void output.cancel().catch(() => {}); }
  };
}
