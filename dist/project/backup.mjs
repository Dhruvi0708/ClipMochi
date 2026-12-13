import {readSnapshot,validateImportedSnapshot} from './schema.mjs';

const magic = new TextEncoder().encode('ClipMochi\x00Archive\x01');
const headerSize = magic.length + 4;
const maximumManifest = 32*1024*1024;

export function createBackup({project,versions = []}) {
  const files = [];
  const fileIndex = new Map();
  function index(file) {
    if (file == null) return null;
    if (!fileIndex.has(file)) {
      fileIndex.set(file,files.length);
      files.push(file);
    }
    return fileIndex.get(file);
  }
  function pack(snapshot) {
    const {media,music,narration,audioAssets,revision,archived,updatedAt,...settings} = readSnapshot(snapshot);
    return {...settings,media:media.map(({file,url,...asset}) => ({...asset,file:index(file)})),
      audioAssets:audioAssets?.map(({file,...asset}) => ({...asset,file:index(file)})),
      music:index(music),narration:index(narration)};
  }
  const manifest = new TextEncoder().encode(JSON.stringify({
    project:pack(project),
    versions:versions.map(({label,createdAt,snapshot}) => ({label,createdAt,snapshot:pack(snapshot)})),
    files:files.map(({name,type,lastModified,size}) => ({name,type,lastModified,size}))
  }));
  if (manifest.length > maximumManifest) throw new Error('This project has too much metadata for one backup.');
  const header = new Uint8Array(headerSize);
  header.set(magic);
  new DataView(header.buffer).setUint32(magic.length,manifest.length);
  return new Blob([header,manifest,...files],{type:'application/octet-stream'});
}

export async function readBackup(blob) {
  const header = new Uint8Array(await blob.slice(0,headerSize).arrayBuffer());
  if (header.length !== headerSize || !magic.every((byte,index) => header[index] === byte)) {
    throw new Error('Choose a ClipMochi project backup in a supported format.');
  }
  const manifestSize = new DataView(header.buffer).getUint32(magic.length);
  let offset = headerSize + manifestSize;
  if (!manifestSize || manifestSize > maximumManifest || offset > blob.size) {
    throw new Error('The backup has missing or invalid project metadata.');
  }
  let manifest;
  try {
    const bytes = await blob.slice(headerSize,offset).arrayBuffer();
    manifest = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  } catch {
    throw new Error('The backup metadata is unreadable.');
  }
  if (!Array.isArray(manifest?.files) || !Array.isArray(manifest.versions)) {
    throw new Error('The backup is missing its file list or version history.');
  }
  const files = manifest.files.map(descriptor => {
    const {size,name,type,lastModified} = descriptor ?? {};
    const end = offset + size;
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(end) || end > blob.size ||
      typeof name !== 'string' || !name || typeof type !== 'string' || !Number.isFinite(lastModified)) {
      throw new Error('The backup is missing media or contains invalid file details.');
    }
    const file = new File([blob.slice(offset,end)],name,{type,lastModified});
    offset = end;
    return file;
  });
  if (offset !== blob.size) throw new Error('The backup size does not match its file list.');

  function fileAt(index) {
    if (index === null) return undefined;
    if (!Number.isInteger(index) || !files[index]) throw new Error('The backup refers to a missing file.');
    return files[index];
  }
  function unpack(snapshot) {
    if (!Array.isArray(snapshot?.media) || (snapshot.audioAssets !== undefined && !Array.isArray(snapshot.audioAssets))) {
      throw new Error('The backup is missing its media or track audio list.');
    }
    return validateImportedSnapshot({
      ...snapshot,media:snapshot.media.map(asset => ({...asset,file:fileAt(asset?.file)})),
      audioAssets:snapshot.audioAssets?.map(asset => ({...asset,file:fileAt(asset?.file)})),
      music:fileAt(snapshot.music),narration:fileAt(snapshot.narration)
    });
  }
  const project = unpack(manifest.project);
  const versions = manifest.versions.map(entry => {
    if (typeof entry?.label !== 'string' || !Number.isFinite(entry.createdAt)) {
      throw new Error('The backup contains an invalid saved version.');
    }
    return {label:entry.label,createdAt:entry.createdAt,snapshot:unpack(entry.snapshot)};
  });
  return {project,versions};
}

export function prepareBackup(archive,link) {
  const file = createBackup(archive);
  if (link.protocol === 'blob:') URL.revokeObjectURL(link.href);
  const title = archive.project.values[0].trim().replace(/[^\p{L}\p{N}_ -]/gu,'');
  link.href = URL.createObjectURL(file);
  link.download = (title || 'clipmochi') + '.clipmochi';
  link.hidden = false;
}
