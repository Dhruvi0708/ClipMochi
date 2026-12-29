import {createVisualSampler,compositionLayers,enforceOverlap,timelineDuration} from './project/multitrack.mjs';
import {visualTransform} from './project/clip-animation.mjs';
import {drawShotImage} from './shot-appearance.mjs';
import {drawTitle,drawSubtitles} from './editor-text.mjs';
import {subtitlesAt,subtitleTiming} from './subtitles.mjs';
import {createMaskRenderer} from './canvas-mask.mjs';
import {createFrameCache,decodeProxyFrame,previewResolution,proxyDimensions,proxyFrameIndex} from './preview-proxy.mjs';
import {configuredTransitions} from './project/clip-transition.mjs';
import {createTransitionRenderer} from './multitrack-transitions.mjs';
import {compileGrade} from './project/color-grade.mjs';
import {motionAt} from './project/motion-assist.mjs';

export function releaseVisual(element) {
  if (element instanceof HTMLMediaElement) {
    element.pause();
    element.removeAttribute('src');
    element.load();
    if (element.classList.contains('multitrack-decoder')) element.remove();
  }
}

export function createMultitrackComposition({timeline,media,preset,captions,subtitleStyle,openVisual,seek,preview}) {
  const opened = new Map();
  const assets = new Map(media.map(asset => [asset.id,asset]));
  const layers = compositionLayers(timeline);
  const duration = timelineDuration(timeline);
  const sampleVisual = createVisualSampler(timeline,layers,duration);
  const lifetime = new AbortController();
  const masks = createMaskRenderer();
  const transitionRenderer = createTransitionRenderer();
  const transitionByIncoming = new Map(configuredTransitions(timeline).map(pair => [pair.incoming.id,pair]));
  const grades = new WeakMap();
  let gradeCanvas;
  const cache = preview ? createFrameCache() : undefined;
  const failedProxies = new Set();
  let prefetch;

  async function proxyPicture(asset,proxy,index,signal) {
    const stamp = proxy.key ?? proxy.height;
    const key = JSON.stringify([asset.id,stamp,index]);
    const hit = cache.get(key);
    if (hit) return hit;
    const picture = await decodeProxyFrame(proxy.frames[index],signal);
    const concurrent = cache.get(key);
    if (concurrent) {
      if (picture.close) picture.close();
      else picture.width = picture.height = 0;
      return concurrent;
    }
    return cache.put(key,picture);
  }

  async function resolveVisual(sample,signal,layerCount) {
    const {clip,sourceTime} = sample;
    if (!clip.mediaId) return sample;
    const asset = assets.get(clip.mediaId);
    const resolution = preview ? previewResolution(preview.quality,asset,clip,layerCount) : 0;
    if (resolution && !failedProxies.has(asset.id)) {
      try {
        const proxy = await preview.lookup(asset,resolution);
        signal.throwIfAborted();
        if (proxy) {
          const index = proxyFrameIndex(proxy,sourceTime);
          const element = await proxyPicture(asset,proxy,index,signal);
          return {...sample,element,warm:{asset,proxy,index:index+(clip.reverse ? -1 : 1)}};
        }
      } catch (error) {
        signal.throwIfAborted();
        failedProxies.add(asset.id);
        preview.error?.(error);
      }
    }
    const key = JSON.stringify(['source',asset.id,asset.file?.size,asset.file?.lastModified,resolution,sourceTime]);
    const hit = resolution && cache.get(key);
    if (hit) return {...sample,element:hit};
    let element = opened.get(clip.id);
    if (!element) {
      element = await openVisual(asset.url,asset.isPhoto,signal,Boolean(resolution));
      if (signal.aborted) {
        releaseVisual(element);
        signal.throwIfAborted();
      }
      opened.set(clip.id,element);
    }
    if (!asset.isPhoto) await seek(element,Math.min(Math.max(0,asset.duration-.001),sourceTime),signal,Boolean(resolution));
    signal.throwIfAborted();
    if (resolution) {
      const concurrent = cache.get(key);
      if (concurrent) return {...sample,element:concurrent};
      const frame = document.createElement('canvas');
      [frame.width,frame.height] = proxyDimensions(element.videoWidth,element.videoHeight,resolution);
      frame.getContext('2d').drawImage(element,0,0,frame.width,frame.height);
      element = cache.put(key,frame);
    }
    return {...sample,element};
  }

  return {
    clear() {
      lifetime.abort();
      prefetch?.abort();
      cache?.clear();
      for (const element of opened.values()) releaseVisual(element);
      opened.clear();
      masks.clear();
      transitionRenderer.clear();
      if (gradeCanvas) gradeCanvas.width = gradeCanvas.height = 0;
    },
    validate() { enforceOverlap(layers.visual.filter(clip => clip.mediaId),'visual'); },
    async paint(target,time,signal = lifetime.signal,shouldPaint = () => true,draft) {
      prefetch?.abort();
      const cancelled = signal === lifetime.signal ? signal : AbortSignal.any([lifetime.signal,signal]);
      cancelled.throwIfAborted();
      const activeSamples = sampleVisual(time);
      const visual = activeSamples.filter(({clip}) => time >= (transitionByIncoming.get(clip.id)?.start ?? 0));
      if (visual.filter(({clip}) => clip.mediaId).length > 8) throw new Error('The timeline supports up to eight simultaneous visual sources.');
      const active = new Set(visual.map(({clip}) => clip.id));
      for (const [id,element] of opened) {
        if (active.has(id)) continue;
        releaseVisual(element);
        opened.delete(id);
      }
      const resolved = await Promise.allSettled(visual.map(sample => resolveVisual(sample,cancelled,visual.length)));
      cancelled.throwIfAborted();
      const failure = resolved.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      if (!shouldPaint()) return;
      const {width,height} = target.canvas;
      const subtitle = subtitlesAt(captions,time);
      target.fillStyle = '#181423';
      target.fillRect(0,0,width,height);
      const samples = new Map(resolved.map(({value}) => [value.clip.id,value]));
      const transitions = new Map();
      for (const id of samples.keys()) {
        const pair = transitionByIncoming.get(id);
        if (pair && time < pair.end && samples.has(pair.outgoing.id)) transitions.set(id,pair);
      }
      const outgoingIds = new Set([...transitions.values()].map(pair => pair.outgoing.id));
      function paintClip(target,{clip,offset,element,sourceTime}) {
        const shot = {...clip.appearance,length:clip.length};
        if (clip.motionAssist) shot.motionAdjustment = motionAt(clip.motionAssist,sourceTime);
        const transform = visualTransform(clip,offset);
        const activeDraft = draft?.clipId === clip.id ? draft : undefined;
        if (activeDraft?.values) Object.assign(transform,activeDraft.values);
        const mask = activeDraft?.mask ?? clip.mask;
        const {x,y,scale,rotation,opacity} = transform;
        target.save();
        try {
          target.translate(width*(.5+x/100),height*(.5+y/100));
          target.rotate(rotation*Math.PI/180);
          target.scale(scale/100,scale/100);
          target.translate(-width/2,-height/2);
          target.beginPath();
          target.rect(0,0,width,height);
          target.clip();
          const draw = (surface,alpha) => {
            if (clip.titleCard) {
              surface.save();
              surface.globalAlpha = alpha;
              surface.fillStyle = clip.titleCard === 'lavender' ? '#684f9d' : '#251e39';
              surface.fillRect(0,0,width,height);
              surface.restore();
            }
            if (element && clip.grade) {
              gradeCanvas ??= document.createElement('canvas');
              if (gradeCanvas.width !== width) gradeCanvas.width = width;
              if (gradeCanvas.height !== height) gradeCanvas.height = height;
              const gradeSurface = gradeCanvas.getContext('2d',{willReadFrequently:true});
              gradeSurface.clearRect(0,0,width,height);
              drawShotImage(gradeSurface,element,shot,preset,1,offset,false);
              const image = gradeSurface.getImageData(0,0,width,height);
              if (!grades.has(clip.grade)) grades.set(clip.grade,compileGrade(clip.grade));
              grades.get(clip.grade)(image.data);
              gradeSurface.putImageData(image,0,0);
              surface.save();
              surface.globalAlpha = alpha;
              surface.drawImage(gradeCanvas,0,0);
              surface.restore();
            } else if (element) drawShotImage(surface,element,shot,preset,alpha,offset,false);
            else shot.caption = clip.text;
            drawTitle(surface,shot,offset,Boolean(subtitle),alpha);
          };
          if (mask) masks.draw(target,mask,opacity/100,draw);
          else draw(target,opacity/100);
        } finally { target.restore(); }
      }
      for (const [id,sample] of samples) {
        if (outgoingIds.has(id)) continue;
        const pair = transitions.get(id);
        if (pair) transitionRenderer.draw(target,pair,time,
          surface => paintClip(surface,samples.get(pair.outgoing.id)),surface => paintClip(surface,sample));
        else paintClip(target,sample);
      }
      drawSubtitles(target,subtitle,subtitleStyle,subtitle && subtitleStyle.animation ? subtitleTiming(captions,time) : undefined);
      const next = resolved.find(result => result.value.warm)?.value.warm;
      if (next?.proxy.frames[next.index]) {
        prefetch = new AbortController();
        const pending = prefetch.signal;
        setTimeout(() => {
          if (!pending.aborted) void proxyPicture(next.asset,next.proxy,next.index,pending).catch(() => {});
        },60);
      }
      return visual.length > 0 || Boolean(subtitle);
    }
  };
}
