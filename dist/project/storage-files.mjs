const packedFiles = new WeakMap();

function mapFiles(snapshot,convert) {
  return {...snapshot,media:snapshot.media.map(asset => ({...asset,file:convert(asset.file)})),
    audioAssets:snapshot.audioAssets?.map(asset => ({...asset,file:convert(asset.file)})),
    music:convert(snapshot.music),narration:convert(snapshot.narration)};
}

async function pack(file) {
  if (!(file instanceof File)) return file;
  if (!packedFiles.has(file)) {
    const result = file.arrayBuffer().then(bytes => ({
      encoding:'clipmochi-file-buffer',bytes,name:file.name,type:file.type,lastModified:file.lastModified
    }));
    packedFiles.set(file,result);
    result.catch(() => { packedFiles.delete(file); });
  }
  return packedFiles.get(file);
}

export async function packStorageFiles(snapshot) {
  const mapped = mapFiles(snapshot,pack);
  const resolved = assets => Promise.all(assets.map(async asset => ({...asset,file:await asset.file})));
  const [media,audioAssets,music,narration] = await Promise.all([
    resolved(mapped.media),mapped.audioAssets && resolved(mapped.audioAssets),mapped.music,mapped.narration
  ]);
  return {...mapped,media,audioAssets,music,narration};
}

export function restoreStorageFiles(snapshot) {
  return mapFiles(snapshot,file => {
    if (file?.encoding !== 'clipmochi-file-buffer') return file;
    const source = new File([file.bytes],file.name,{type:file.type,lastModified:file.lastModified});
    packedFiles.set(source,Promise.resolve(file));
    return source;
  });
}
