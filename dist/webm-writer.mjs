const encodeText = new TextEncoder();

function uint(value) {
  const octets = [value % 256];
  while (value >= 256) {
    value = Math.floor(value/256);
    octets.unshift(value % 256);
  }
  return Uint8Array.from(octets);
}

function dataSize(value) {
  let width = 1;
  while (value >= 2**(width*7)-1) width++;
  const bytes = new Uint8Array(width);
  const encoded = uint(value);
  bytes.set(encoded,width-encoded.length);
  bytes[0] |= 2**(8-width);
  return bytes;
}

function element(id,...parts) {
  const size = parts.reduce((bytes,part) => bytes+(part.byteLength ?? part.size),0);
  return new Blob([uint(id),dataSize(size),...parts]);
}

const text = (id,value) => element(id,encodeText.encode(value));
const whole = (id,value) => element(id,uint(value));
function float(id,value) {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setFloat64(0,value);
  return element(id,buffer);
}

export function createWebmWriter({width,height,fps,duration,maxBytes}) {
  const clusters = [];
  const audio = [];
  let current;
  let bytes = 0, count = 0, last = -1;
  function copy(chunk) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error('The deterministic export reached its memory limit.');
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    return data;
  }
  return {
    append(chunk) {
      const time = Math.round(chunk.timestamp/1000);
      const key = chunk.type === 'key';
      if (time <= last || (!count && !key)) throw new Error('The encoder produced an invalid WebM frame sequence.');
      if (!current || key) {
        current = {time,blocks:[]};
        clusters.push(current);
      }
      const elapsed = time-current.time;
      if (elapsed > 32767) throw new Error('The encoder did not produce a keyframe in time.');
      current.blocks.push({time,blob:element(0xa3,Uint8Array.of(0x81,elapsed >> 8,elapsed & 255,key ? 0x80 : 0),copy(chunk))});
      last = time;
      count++;
    },
    appendAudio(chunk) {
      audio.push(copy(chunk));
    },
    finish(expectedFrames,audioTrack) {
      if (count !== expectedFrames) throw new Error('The encoder did not return every requested frame.');
      if (audioTrack) {
        const {packetCount,padding} = audioTrack;
        if (audio.length < packetCount) throw new Error('The encoder did not cover the full audio mix.');
        let cluster = 0;
        for (let index = 0; index < packetCount; index++) {
          const time = index*20;
          while (clusters[cluster+1]?.time <= time) cluster++;
          const elapsed = time-clusters[cluster].time;
          const block = Uint8Array.of(0x82,elapsed >> 8,elapsed & 255,0);
          let blob;
          if (index === packetCount-1 && padding) {
            const signed = new Uint8Array(4);
            new DataView(signed.buffer).setInt32(0,padding);
            blob = element(0xa0,element(0xa1,block,audio[index]),element(0x75a2,signed));
          } else {
            block[3] = 0x80;
            blob = element(0xa3,block,audio[index]);
          }
          clusters[cluster].blocks.push({time,blob});
        }
      }
      const header = element(0x1a45dfa3,whole(0x4286,1),whole(0x42f7,1),whole(0x42f2,4),whole(0x42f3,8),
        text(0x4282,'webm'),whole(0x4287,audioTrack ? 4 : 2),whole(0x4285,2));
      const info = element(0x1549a966,whole(0x2ad7b1,1000000),float(0x4489,duration*1000),
        text(0x4d80,'ClipMochi'),text(0x5741,'ClipMochi'));
      const video = element(0xae,whole(0xd7,1),whole(0x73c5,1),whole(0x83,1),whole(0x9c,0),
        whole(0x23e383,Math.round(1e9/fps)),text(0x86,'V_VP8'),
        element(0xe0,whole(0xb0,width),whole(0xba,height)));
      const audioEntry = audioTrack ? [element(0xae,whole(0xd7,2),whole(0x73c5,2),whole(0x83,2),whole(0x9c,0),
        text(0x86,'A_OPUS'),element(0x63a2,audioTrack.header),whole(0x56aa,audioTrack.delay),
        whole(0x56bb,80000000),element(0xe1,float(0xb5,48000),whole(0x9f,2)))] : [];
      const tracks = element(0x1654ae6b,video,...audioEntry);
      const packed = clusters.map(({time,blocks}) => ({
        time,blob:element(0x1f43b675,whole(0xe7,time),...blocks.sort((a,b) => a.time-b.time).map(block => block.blob))
      }));
      let offset = info.size+tracks.size;
      const cuePoints = packed.map(({time,blob}) => {
        const cue = element(0xbb,whole(0xb3,time),element(0xb7,whole(0xf7,1),whole(0xf1,offset)));
        offset += blob.size;
        return cue;
      });
      const segment = element(0x18538067,info,tracks,...packed.map(item => item.blob),element(0x1c53bb6b,...cuePoints));
      return new Blob([header,segment],{type:'video/webm'});
    }
  };
}
