import {exportStage} from './export-deadline.mjs';

export const proxyLimits = {assetBytes:32*1024*1024, duration:300, frameBytes:32*1024*1024};
export const proxyProfiles = {360:15,540:24};

export function proxySampling(duration,resolution) {
  const nominal = proxyProfiles[resolution];
  if (!nominal || !Number.isFinite(duration) || duration <= 0 || duration > proxyLimits.duration) {
    throw new Error('Frame proxies support videos up to five minutes. Longer clips use original media and the preview frame cache.');
  }
  const count = Math.min(nominal*60,Math.ceil(duration*nominal));
  return {count,fps:duration <= 60 ? nominal : count/duration};
}

export function previewResolution(quality,asset,clip,layerCount,hardware = navigator.hardwareConcurrency) {
  if (quality === 'original' || asset.isPhoto) return 0;
  if (quality === 'performance') return 360;
  if (quality === 'balanced') return 540;
  if (layerCount > 1 || hardware <= 4 || Math.max(asset.width,asset.height) >= 1920) return 360;
  if (clip.reverse || clip.speedCurve || asset.duration > 20 || Math.min(asset.width,asset.height) >= 720) return 540;
  return 0;
}

export function proxyKey(projectId,asset,height) {
  const {name,size,type,lastModified} = asset.file;
  return JSON.stringify([1,projectId,asset.id,name,size,type,lastModified,asset.duration,asset.width,asset.height,height]);
}

export function proxyDimensions(width,height,resolution) {
  const scale = Math.min(1,resolution/Math.min(width,height),resolution*2/Math.max(width,height));
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}

export function proxyFrameIndex(proxy,time) {
  return Math.max(0,Math.min(proxy.frames.length-1,Math.floor(time*proxy.fps+1e-8)));
}

export async function generateFrameProxy(asset,resolution,{openVisual,seek,releaseVisual,signal,onProgress = () => {}}) {
  if (asset.isPhoto) throw new Error('Frame proxies are available for video sources.');
  const {fps,count} = proxySampling(asset.duration,resolution);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context || !canvas.toBlob) throw new Error('This browser cannot encode proxy images.');
  let video;
  try {
    video = await openVisual(asset.url,false,signal);
    [canvas.width,canvas.height] = proxyDimensions(video.videoWidth,video.videoHeight,resolution);
    const frames = [];
    let bytes = 0;
    for (let index = 0; index < count; index++) {
      signal.throwIfAborted();
      await seek(video,index/fps,signal);
      context.drawImage(video,0,0,canvas.width,canvas.height);
      const blob = await exportStage(() => new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.76)),
        signal,5000,'The browser did not finish encoding a proxy frame.');
      signal.throwIfAborted();
      if (!blob?.size || blob.type !== 'image/jpeg') throw new Error('This browser could not encode a JPEG proxy frame.');
      bytes += blob.size;
      if (bytes > proxyLimits.assetBytes) throw new Error('This proxy exceeds the 32 MiB per-video limit.');
      frames.push(blob);
      onProgress(index+1,count);
    }
    return {frames,bytes,fps,duration:asset.duration,width:canvas.width,height:canvas.height};
  } finally {
    if (video) releaseVisual(video);
    canvas.width = canvas.height = 0;
  }
}

export function createFrameCache(limit = proxyLimits.frameBytes) {
  const entries = new Map();
  let bytes = 0;
  function remove(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    bytes -= entry.bytes;
    if (entry.value.close) entry.value.close();
    else entry.value.width = entry.value.height = 0;
  }
  return {
    get bytes() { return bytes; },
    get(key) {
      const entry = entries.get(key);
      if (entry) {
        entries.delete(key);
        entries.set(key,entry);
      }
      return entry?.value;
    },
    put(key,value) {
      remove(key);
      const size = value.width*value.height*4;
      if (size > limit) throw new Error('This frame exceeds the preview memory limit.');
      while (bytes+size > limit) remove(entries.keys().next().value);
      entries.set(key,{value,bytes:size});
      bytes += size;
      return value;
    },
    clear() { for (const key of entries.keys()) remove(key); }
  };
}

export async function decodeProxyFrame(blob,signal) {
  signal.throwIfAborted();
  if (typeof createImageBitmap === 'function') {
    const image = await createImageBitmap(blob).catch(() => undefined);
    if (image && signal.aborted) image.close();
    signal.throwIfAborted();
    if (image) return image;
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image,0,0);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
