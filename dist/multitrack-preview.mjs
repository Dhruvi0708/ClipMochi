import {compositionAt,compositionLayers,enforceOverlap,timelineDuration} from './project/multitrack.mjs';
import {visualTransform} from './project/clip-animation.mjs';
import {drawShotImage} from './shot-appearance.mjs';
import {drawTitle,drawSubtitles} from './editor-text.mjs';
import {subtitlesAt} from './subtitles.mjs';
import {createMaskRenderer} from './canvas-mask.mjs';

export function releaseVisual(element) {
  if (element instanceof HTMLMediaElement) {
    element.pause();
    element.removeAttribute('src');
    element.load();
    if (element.classList.contains('multitrack-decoder')) element.remove();
  }
}

export function createMultitrackComposition({timeline,media,preset,captions,subtitleStyle,openVisual,seek}) {
  const opened = new Map();
  const assets = new Map(media.map(asset => [asset.id,asset]));
  const layers = compositionLayers(timeline);
  const duration = timelineDuration(timeline);
  const lifetime = new AbortController();
  const masks = createMaskRenderer();

  async function resolveVisual(sample,signal) {
    const {clip,sourceTime} = sample;
    if (!clip.mediaId) return sample;
    const asset = assets.get(clip.mediaId);
    let element = opened.get(clip.id);
    if (!element) {
      element = await openVisual(asset.url,asset.isPhoto,signal);
      if (signal.aborted) {
        releaseVisual(element);
        signal.throwIfAborted();
      }
      opened.set(clip.id,element);
    }
    if (!asset.isPhoto) await seek(element,Math.min(Math.max(0,asset.duration-.001),sourceTime),signal);
    return {...sample,element};
  }

  return {
    clear() {
      lifetime.abort();
      for (const element of opened.values()) releaseVisual(element);
      opened.clear();
      masks.clear();
    },
    validate() { enforceOverlap(layers.visual.filter(clip => clip.mediaId),'visual'); },
    async paint(target,time,signal = lifetime.signal,shouldPaint = () => true,draft) {
      const cancelled = signal === lifetime.signal ? signal : AbortSignal.any([lifetime.signal,signal]);
      cancelled.throwIfAborted();
      const {visual} = compositionAt(timeline,time,layers,duration);
      if (visual.filter(({clip}) => clip.mediaId).length > 8) throw new Error('The timeline supports up to eight simultaneous visual sources.');
      const active = new Set(visual.map(({clip}) => clip.id));
      for (const [id,element] of opened) {
        if (active.has(id)) continue;
        releaseVisual(element);
        opened.delete(id);
      }
      const resolved = await Promise.allSettled(visual.map(sample => resolveVisual(sample,cancelled)));
      cancelled.throwIfAborted();
      const failure = resolved.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      if (!shouldPaint()) return;
      const {width,height} = target.canvas;
      const subtitle = subtitlesAt(captions,time);
      target.fillStyle = '#181423';
      target.fillRect(0,0,width,height);
      for (const {value:{clip,offset,element}} of resolved) {
        const shot = {...clip.appearance,length:clip.length};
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
            if (element) drawShotImage(surface,element,shot,preset,alpha,offset,false);
            else shot.caption = clip.text;
            drawTitle(surface,shot,offset,Boolean(subtitle),alpha);
          };
          if (mask) masks.draw(target,mask,opacity/100,draw);
          else draw(target,opacity/100);
        } finally { target.restore(); }
      }
      drawSubtitles(target,subtitle,subtitleStyle);
      return visual.length > 0 || Boolean(subtitle);
    }
  };
}
