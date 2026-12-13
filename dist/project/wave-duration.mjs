// PCM WAV timing can be read without allocating a decoded audio buffer.
export async function waveDuration(file) {
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
  if (header.slice(0,4) !== 'RIFF' || header.slice(8,12) !== 'WAVE') return undefined;
  let offset = 12;
  let bytesPerSecond;
  let blockAlign;
  let dataLength;
  for (let chunks = 0; chunks < 256 && offset+8 <= file.size; chunks++) {
    const bytes = await file.slice(offset,offset+8).arrayBuffer();
    const type = String.fromCharCode(...new Uint8Array(bytes,0,4));
    const size = new DataView(bytes).getUint32(4,true);
    const start = offset+8;
    if (start+size > file.size) return undefined;
    if (type === 'fmt ' && size >= 16) {
      const format = new DataView(await file.slice(start,start+16).arrayBuffer());
      if (![1,3].includes(format.getUint16(0,true))) return undefined;
      const channels = format.getUint16(2,true);
      const sampleRate = format.getUint32(4,true);
      bytesPerSecond = format.getUint32(8,true);
      blockAlign = format.getUint16(12,true);
      if (!channels || !sampleRate || !blockAlign || bytesPerSecond !== sampleRate*blockAlign) return undefined;
    }
    if (type === 'data') dataLength = size;
    if (bytesPerSecond && dataLength && dataLength%blockAlign === 0) return dataLength/bytesPerSecond;
    offset = start+size+(size%2);
  }
}
