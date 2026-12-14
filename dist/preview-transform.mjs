import {visualTransform,properties} from './project/clip-animation.mjs';
import {shotGeometry} from './shot-appearance.mjs';
import {maskGeometry,maskLimits} from './project/clip-mask.mjs';

const clamp = (key,value) => Math.min(properties[key].max,Math.max(properties[key].min,value));
const limitMask = (key,value) => Math.min(maskLimits[key].max,Math.max(maskLimits[key].min,value));

export function connectPreviewTransform({canvas,selected,onDraft,commit}) {
  const box = document.getElementById('pip-bounds');
  const frame = box.parentElement;
  let drag;
  let draft;
  let geometry;
  const guides = new Map();

  function update() {
    const selection = selected();
    if (!selection || selection.busy || !selection.track.visible || !selection.asset ||
        selection.playhead < selection.clip.start || selection.playhead >= selection.clip.start+selection.clip.length) {
      frame.hidden = true;
      return;
    }
    const {clip,asset,playhead,track} = selection;
    const offset = playhead-clip.start;
    const {width,height} = canvas;
    const screenRect = canvas.getBoundingClientRect();
    const parentRect = canvas.parentElement.getBoundingClientRect();
    const size = Math.min(screenRect.width/width,screenRect.height/height);
    frame.style.width = width*size + 'px';
    frame.style.height = height*size + 'px';
    frame.style.left = screenRect.left-parentRect.left+(screenRect.width-width*size)/2 + 'px';
    frame.style.top = screenRect.top-parentRect.top+(screenRect.height-height*size)/2 + 'px';
    frame.hidden = false;
    box.classList.toggle('pip-locked',track.locked);

    const transform = visualTransform(clip,offset);
    const activeDraft = draft?.clipId === clip.id ? draft : undefined;
    if (activeDraft?.values) Object.assign(transform,activeDraft.values);
    const radians = transform.rotation*Math.PI/180;
    const scale = transform.scale/100;
    const mask = selection.maskHandles && (activeDraft?.mask ?? clip.mask);
    const shot = {...clip.appearance,length:clip.length};
    const fit = shotGeometry(width,height,asset.width || width,asset.height || height,shot,offset);
    const filled = shot.fit === 'cover' && fit.w >= width && fit.h >= height;
    const shape = mask && maskGeometry(mask,width,height);
    const x = shape ? shape.x-width/2 : filled ? 0 : fit.x;
    const y = shape ? shape.y-height/2 : filled ? 0 : fit.y;
    const centerX = width*(.5+transform.x/100)+(x*Math.cos(radians)-y*Math.sin(radians))*scale;
    const centerY = height*(.5+transform.y/100)+(x*Math.sin(radians)+y*Math.cos(radians))*scale;
    box.style.left = centerX*size + 'px';
    box.style.top = centerY*size + 'px';
    const boxWidth = shape?.width ?? Math.min(filled ? width : fit.w,filled || fit.rotation%180 === 0 ? width : height);
    const boxHeight = shape?.height ?? Math.min(filled ? height : fit.h,filled || fit.rotation%180 === 0 ? height : width);
    box.style.width = boxWidth*size*scale + 'px';
    box.style.height = boxHeight*size*scale + 'px';
    box.style.transform = 'translate(-50%, -50%) rotate(' + (transform.rotation+(mask?.rotation ?? (filled ? 0 : fit.rotation))) + 'deg)';
    box.classList.toggle('pip-mask',Boolean(mask));
    box.classList.toggle('pip-mask-ellipse',mask?.shape === 'ellipse');
    geometry = {centerX:centerX*size,centerY:centerY*size,width:width*size,height:height*size,mask,radians,scale};
    for (const guide of frame.querySelectorAll('.pip-guide')) {
      const axis = guide.dataset.axis;
      guide.hidden = !guides.has(axis);
      if (!guide.hidden) guide.style[axis === 'x' ? 'left' : 'top'] = guides.get(axis) + '%';
    }
  }

  function snap(value,axis) {
    for (const near of [-100/6,0,100/6]) {
      if (Math.abs(value-near) > 2) continue;
      guides.set(axis,50+near);
      return near;
    }
    return value;
  }

  box.addEventListener('pointerdown',event => {
    const selection = selected();
    if (!selection || selection.busy || selection.track.locked || !geometry || event.button !== 0) return;
    event.preventDefault();
    const {clip,track,playhead} = selection;
    const local = playhead-clip.start;
    const rect = frame.getBoundingClientRect();
    const {centerX,centerY,width,height,mask,radians,scale} = geometry;
    const x = event.clientX;
    const y = event.clientY;
    drag = {pointer:event.pointerId,x,y,width,height,vectorX:x-rect.left-centerX,vectorY:y-rect.top-centerY,
      clipId:clip.id,trackId:track.id,local,resize:event.target.classList.contains('pip-handle'),
      start:visualTransform(clip,local),mask,radians,scale};
    box.setPointerCapture(event.pointerId);
  });
  box.addEventListener('pointermove',event => {
    if (drag?.pointer !== event.pointerId) return;
    const {start,x,y,width,height,vectorX,vectorY} = drag;
    const dx = event.clientX-x;
    const dy = event.clientY-y;
    if (!draft && Math.hypot(dx,dy) < 2) return;
    guides.clear();
    const ratio = (dx*vectorX+dy*vectorY)/Math.max(1,vectorX**2+vectorY**2);
    if (drag.mask) {
      const {mask,radians,scale} = drag;
      const localX = (dx*Math.cos(radians)+dy*Math.sin(radians))/scale;
      const localY = (-dx*Math.sin(radians)+dy*Math.cos(radians))/scale;
      const changes = drag.resize ? {width:limitMask('width',mask.width*(1+ratio)),
        height:limitMask('height',mask.height*(1+ratio))} :
        {x:limitMask('x',mask.x+100*localX/width),y:limitMask('y',mask.y+100*localY/height)};
      draft = {clipId:drag.clipId,mask:{...mask,...changes}};
    } else {
      const values = drag.resize ? {scale:clamp('scale',start.scale*(1+ratio))} :
        {x:clamp('x',snap(start.x+dx/width*100,'x')),y:clamp('y',snap(start.y+dy/height*100,'y'))};
      draft = {clipId:drag.clipId,values};
    }
    onDraft(draft);
    update();
  });
  function finish(event,apply) {
    if (drag?.pointer !== event.pointerId) return;
    const {clipId,trackId,local} = drag;
    const result = draft;
    drag = draft = undefined;
    guides.clear();
    onDraft();
    if (apply && result) commit({type:result.mask ? 'clip-mask' : 'clip-transform',clipId,trackId,
      local,values:result.mask ?? result.values});
    update();
  }
  box.addEventListener('pointerup',event => finish(event,true));
  box.addEventListener('pointercancel',event => finish(event,false));
  box.addEventListener('lostpointercapture',event => finish(event,false));
  new ResizeObserver(update).observe(canvas);
  return {update};
}
