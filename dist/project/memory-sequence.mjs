function exifCapture(view,start,end) {
  if (start+14 > end || view.getUint32(start) !== 0x45786966 || view.getUint16(start+4) !== 0) return;
  const tiff = start+6;
  const endian = view.getUint16(tiff);
  if (![0x4949,0x4d4d].includes(endian)) return;
  const little = endian === 0x4949;
  const word = offset => view.getUint16(offset,little);
  const dword = offset => view.getUint32(offset,little);
  if (word(tiff+2) !== 42) return;
  function entry(directory,tag) {
    if (directory < tiff || directory+2 > end) return;
    const count = word(directory);
    if (directory+2+count*12 > end) return;
    for (let index = 0; index < count; index++) {
      const p = directory+2+index*12;
      if (word(p) === tag) return p;
    }
  }
  const base = tiff+dword(tiff+4);
  const pointer = entry(base,0x8769);
  const original = pointer === undefined ? undefined : entry(tiff+dword(pointer+8),0x9003);
  const field = original ?? entry(base,0x0132);
  if (field === undefined || word(field+2) !== 2 || dword(field+4) < 19) return;
  const offset = tiff+dword(field+8);
  if (offset+19 > end) return;
  const stamp = new TextDecoder().decode(new Uint8Array(view.buffer,view.byteOffset+offset,19));
  const parts = stamp.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
  if (!parts) return;
  const [,year,month,day,hour,minute,second] = parts;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  if (!Number.isFinite(+date) || date.getUTCDate() !== Number(day)) return;
  return {time:+date,source:original === field ? 'camera timestamp (time zone unknown)' : 'EXIF file timestamp'};
}

export function jpegCapture(bytes) {
  const view = new DataView(bytes);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return;
  for (let offset = 2; offset+4 <= view.byteLength;) {
    const marker = view.getUint16(offset);
    if (marker === 0xffda || marker === 0xffd9 || (marker & 0xff00) !== 0xff00) return;
    const length = view.getUint16(offset+2);
    const end = offset+2+length;
    if (length < 2 || end > view.byteLength) return;
    if (marker === 0xffe1) {
      const captured = exifCapture(view,offset+4,end);
      if (captured) return captured;
    }
    offset = end;
  }
}

export async function memorySequence(media,signal) {
  const captures = [];
  for (const asset of media) {
    signal?.throwIfAborted();
    const embedded = asset.isPhoto && (asset.file.type === 'image/jpeg' || /\.jpe?g$/i.test(asset.file.name)) ?
      jpegCapture(await asset.file.slice(0,128*1024).arrayBuffer()) : undefined;
    captures.push({asset,...(embedded ?? {time:asset.file.lastModified,source:'file modification estimate'})});
  }
  captures.sort((a,b) => a.time-b.time);
  let chapter = 0;
  for (const [index,item] of captures.entries()) {
    if (index === 0 || item.time-captures[index-1].time > 6*3600*1000) chapter++;
    item.chapter = chapter;
  }
  return captures;
}
