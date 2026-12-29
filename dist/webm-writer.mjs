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
  let current;
  let bytes = 0, count = 0, last = -1;
  function finishCluster() {
    if (!current) return;
    const {time,blocks} = current;
    clusters.push({time,blob:element(0x1f43b675,whole(0xe7,time),...blocks)});
  }
  return {
    append(chunk) {
      const time = Math.round(chunk.timestamp/1000);
      const key = chunk.type === 'key';
      if (time <= last || (!count && !key)) throw new Error('The encoder produced an invalid WebM frame sequence.');
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new Error('The deterministic export reached its memory limit.');
      if (!current || key) {
        finishCluster();
        current = {time,blocks:[]};
      }
      const elapsed = time-current.time;
      if (elapsed > 32767) throw new Error('The encoder did not produce a keyframe in time.');
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      current.blocks.push(element(0xa3,Uint8Array.of(0x81,elapsed >> 8,elapsed & 255,key ? 0x80 : 0),data));
      last = time;
      count++;
    },
    finish(expectedFrames) {
      if (count !== expectedFrames) throw new Error('The encoder did not return every requested frame.');
      finishCluster();
      const header = element(0x1a45dfa3,whole(0x4286,1),whole(0x42f7,1),whole(0x42f2,4),whole(0x42f3,8),
        text(0x4282,'webm'),whole(0x4287,2),whole(0x4285,2));
      const info = element(0x1549a966,whole(0x2ad7b1,1000000),float(0x4489,duration*1000),
        text(0x4d80,'ClipMochi'),text(0x5741,'ClipMochi'));
      const tracks = element(0x1654ae6b,element(0xae,whole(0xd7,1),whole(0x73c5,1),whole(0x83,1),whole(0x9c,0),
        whole(0x23e383,Math.round(1e9/fps)),text(0x86,'V_VP8'),
        element(0xe0,whole(0xb0,width),whole(0xba,height))));
      let offset = info.size+tracks.size;
      const cuePoints = clusters.map(({time,blob}) => {
        const cue = element(0xbb,whole(0xb3,time),element(0xb7,whole(0xf7,1),whole(0xf1,offset)));
        offset += blob.size;
        return cue;
      });
      const segment = element(0x18538067,info,tracks,...clusters.map(item => item.blob),element(0x1c53bb6b,...cuePoints));
      return new Blob([header,segment],{type:'video/webm'});
    }
  };
}
