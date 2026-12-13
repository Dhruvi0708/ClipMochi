// PCM WAV headers can be read without allocating a decoded audio buffer.
export async function waveInfo(file) {
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
  if (header.slice(0,4) !== 'RIFF' || header.slice(8,12) !== 'WAVE') return undefined;
  let offset = 12;
  let format;
  let data;
  for (let chunks = 0; chunks < 256 && offset+8 <= file.size; chunks++) {
    const bytes = await file.slice(offset,offset+8).arrayBuffer();
    const type = String.fromCharCode(...new Uint8Array(bytes,0,4));
    const size = new DataView(bytes).getUint32(4,true);
    const start = offset+8;
    if (start+size > file.size) return undefined;
    if (type === 'fmt ' && size >= 16) {
      const view = new DataView(await file.slice(start,start+16).arrayBuffer());
      const codec = view.getUint16(0,true);
      if (![1,3].includes(codec)) return undefined;
      const channels = view.getUint16(2,true);
      const sampleRate = view.getUint32(4,true);
      const bytesPerSecond = view.getUint32(8,true);
      const blockAlign = view.getUint16(12,true);
      const bits = view.getUint16(14,true);
      if (!channels || !sampleRate || !blockAlign || bytesPerSecond !== sampleRate*blockAlign) return undefined;
      format = {codec,channels,sampleRate,bytesPerSecond,blockAlign,bits};
    }
    if (type === 'data' && size) data = {start,size};
    if (format && data && data.size%format.blockAlign === 0) return {...format,...data,duration:data.size/format.bytesPerSecond};
    offset = start+size+(size%2);
  }
}

export async function waveDuration(file) {
  return (await waveInfo(file))?.duration;
}
