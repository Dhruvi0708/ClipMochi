export const properties = {
  x:{label:'Position X (%)',initial:0,min:-100,max:100},
  y:{label:'Position Y (%)',initial:0,min:-100,max:100},
  scale:{label:'Scale (%)',initial:100,min:5,max:400},
  rotation:{label:'Rotation (°)',initial:0,min:-360,max:360},
  opacity:{label:'Opacity (%)',initial:100,min:0,max:100},
  volume:{label:'Volume (%)',initial:100,min:0,max:200}
};

export const easings = {
  linear:t => t,
  'ease-in':t => t*t,
  'ease-out':t => t*(2-t),
  'ease-in-out':t => t*t*(3-2*t),
  hold:() => 0
};

export const visualProperties = ['x','y','scale','rotation','opacity'];
export function clipProperties(kind) {
  if (kind === 'music' || kind === 'narration') return ['volume'];
  return kind === 'video' ? [...visualProperties,'volume'] : visualProperties;
}

export function baseValue(clip,property) {
  return clip.transform?.[property] ?? (property === 'volume' ? clip.appearance?.volume : undefined) ??
    properties[property].initial;
}

export function animatedValue(clip,property,time) {
  const keys = clip.keyframes?.[property];
  if (!keys?.length) return baseValue(clip,property);
  const at = time+(clip.keyframeOffset ?? 0);
  if (at <= keys[0].time) return keys[0].value;
  let left = 0;
  let right = keys.length-1;
  while (right-left > 1) {
    const middle = (left+right) >> 1;
    if (keys[middle].time <= at) left = middle;
    else right = middle;
  }
  const from = keys[left];
  const to = keys[right];
  if (at >= to.time) return to.value;
  const progress = easings[from.easing]((at-from.time)/(to.time-from.time));
  return from.value+(to.value-from.value)*progress;
}

export function visualTransform(clip,offset) {
  return Object.fromEntries(visualProperties.map(property => [property,animatedValue(clip,property,offset)]));
}

function within(property,value) {
  const {min,max} = properties[property];
  return Number.isFinite(value) && value >= min && value <= max;
}

export function validAnimation(clip) {
  const allowed = clipProperties(clip.kind);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const offset = clip.keyframeOffset ?? 0;
  if (!Number.isFinite(offset) || offset < 0 || offset > 86400) return false;
  if (clip.transform !== undefined && (!object(clip.transform) ||
      !Object.entries(clip.transform).every(([property,value]) => allowed.includes(property) && within(property,value)))) return false;
  return clip.keyframes === undefined || (object(clip.keyframes) &&
    Object.entries(clip.keyframes).every(([property,keys]) => allowed.includes(property) && Array.isArray(keys) &&
      keys.length <= 500 && keys.every((key,index) => object(key) && Number.isFinite(key.time) && key.time >= 0 &&
        key.time <= 86400 && (index === 0 || key.time > keys[index-1].time) &&
        Object.hasOwn(easings,key.easing) && within(property,key.value))));
}

export function visibleKeys(clip,property) {
  const offset = clip.keyframeOffset ?? 0;
  return (clip.keyframes?.[property] ?? []).map(key => ({...key,local:key.time-offset}))
    .filter(key => key.local >= -1e-8 && key.local <= clip.length+1e-8);
}

export function editAnimation(clip,operation) {
  const allowed = clipProperties(clip.kind);
  const offset = clip.keyframeOffset ?? 0;
  const absoluteTime = local => {
    if (!Number.isFinite(local) || local < -1e-8 || local > clip.length+1e-8) {
      throw new Error('A keyframe must be inside the clip.');
    }
    return offset+Math.min(clip.length,Math.max(0,local));
  };
  const changeKey = (property,value,time,easing,previous) => {
    if (!allowed.includes(property)) throw new Error('Choose a property supported by the clip.');
    const keys = (clip.keyframes ??= {})[property] ??= [];
    const old = keys.findIndex(key => key.time === previous);
    if (previous !== undefined && old < 0) throw new Error('Select a keyframe to edit.');
    if (old >= 0) keys.splice(old,1);
    if (time === undefined) return;
    const duplicate = keys.findIndex(key => Math.abs(key.time-time) < 1e-8);
    if (duplicate >= 0) keys.splice(duplicate,1);
    keys.push({time,value,easing});
    keys.sort((a,b) => a.time-b.time);
  };
  if (operation.type === 'clip-transform') {
    for (const [property,value] of Object.entries(operation.values)) {
      if (!allowed.includes(property)) throw new Error('Choose a property supported by the clip.');
      if (clip.keyframes?.[property]?.length) {
        const time = absoluteTime(operation.local);
        const prior = clip.keyframes[property].find(key => Math.abs(key.time-time) < 1e-8);
        changeKey(property,value,time,prior?.easing ?? 'linear',prior?.time);
      } else (clip.transform ??= {})[property] = value;
    }
  } else if (operation.type === 'reset-transform') {
    for (const property of visualProperties) {
      delete clip.transform?.[property];
      delete clip.keyframes?.[property];
    }
  } else if (operation.type === 'keyframe-delete') {
    changeKey(operation.property,undefined,undefined,undefined,operation.previous);
  } else {
    changeKey(operation.property,operation.value,absoluteTime(operation.local),operation.easing,operation.previous);
  }
}
