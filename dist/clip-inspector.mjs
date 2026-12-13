import {animatedValue,clipProperties,easings,properties,visibleKeys,visualProperties} from './project/clip-animation.mjs';

function labeled(text,control) {
  const label = document.createElement('label');
  label.append(text,control);
  return label;
}

function number(value,min,max) {
  const input = document.createElement('input');
  input.type = 'number';
  input.step = 'any';
  input.min = min;
  input.max = max;
  input.value = Math.round(value*10000)/10000;
  return input;
}

function button(text,disabled,handler) {
  const control = document.createElement('button');
  control.textContent = text;
  control.type = 'button';
  control.disabled = disabled;
  control.addEventListener('click',handler);
  return control;
}

export function clipInspector({clip,track,playhead,edit,seek,busy,preferences}) {
  const panel = document.createElement('section');
  panel.className = 'clip-properties';
  panel.setAttribute('aria-label','Clip properties and keyframes');
  const disabled = busy || track.locked;
  const id = {clipId:clip.id,trackId:track.id};
  const keys = clipProperties(clip.kind);
  const localTime = () => Math.max(0,Math.min(clip.length,playhead()-clip.start));
  const values = document.createElement('div');
  values.className = 'multitrack-tools';
  const inputs = new Map();
  const transform = values => edit({...id,type:'clip-transform',values,local:localTime()});
  for (const property of keys) {
    const {label,min,max} = properties[property];
    const input = number(animatedValue(clip,property,localTime()),min,max);
    input.disabled = disabled;
    input.dataset.focusKey = clip.id + ':property:' + property;
    input.addEventListener('change',() => transform({[property]:input.valueAsNumber}));
    inputs.set(property,input);
    values.append(labeled(label,input));
  }
  if (keys.includes('scale')) {
    const layout = document.createElement('select');
    layout.add(new Option('Choose layout',''));
    const presets = {'Full frame':[0,0,100],'Centered inset':[0,0,50],
      'Top left':[-29,-29,36],'Top right':[29,-29,36],
      'Bottom left':[-29,29,36],'Bottom right':[29,29,36]};
    for (const name of Object.keys(presets)) layout.add(new Option(name,name));
    layout.disabled = disabled;
    layout.addEventListener('change',() => {
      if (!layout.value) return;
      const [x,y,scale] = presets[layout.value];
      transform({x,y,scale,rotation:0});
    });
    values.append(labeled('Layout preset',layout),button('Reset transform',disabled,() => edit({...id,type:'reset-transform'})));
  }
  panel.append(values);
  const animation = document.createElement('div');
  animation.className = 'multitrack-tools';
  const property = document.createElement('select');
  for (const key of keys) property.add(new Option(properties[key].label,key));
  property.value = keys.includes(preferences.property) ? preferences.property : keys[0];
  const keyList = document.createElement('select');
  const time = number(localTime(),0,clip.length);
  const value = number(0,0,100);
  const easing = document.createElement('select');
  const labels = {linear:'Linear','ease-in':'Ease in','ease-out':'Ease out','ease-in-out':'Ease in and out',hold:'Hold'};
  for (const key of Object.keys(easings)) easing.add(new Option(labels[key],key));
  for (const control of [property,keyList,time,value,easing]) control.disabled = disabled;
  const add = button('Add keyframe at playhead',disabled,() => {
    const local = localTime();
    preferences.time = local+(clip.keyframeOffset ?? 0);
    edit({...id,type:'keyframe-set',property:property.value,local,
      value:animatedValue(clip,property.value,local),easing:easing.value});
  });
  const apply = button('Save keyframe',disabled,() => {
    const local = picked && Math.abs(time.valueAsNumber-picked.local) <= .00005 ? picked.local : time.valueAsNumber;
    preferences.time = local+(clip.keyframeOffset ?? 0);
    edit({...id,type:'keyframe-set',property:property.value,local,value:value.valueAsNumber,
      easing:easing.value,previous:picked?.time});
  });
  const remove = button('Delete keyframe',true,() => {
    edit({...id,type:'keyframe-delete',property:property.value,previous:picked?.time});
  });
  let picked;
  function syncFields() {
    const {min,max} = properties[property.value];
    time.value = Math.round((picked?.local ?? localTime())*10000)/10000;
    value.min = min;
    value.max = max;
    value.value = Math.round((picked?.value ?? animatedValue(clip,property.value,localTime()))*10000)/10000;
    easing.value = picked?.easing ?? 'linear';
    remove.disabled = disabled || !picked;
  }
  function listKeys() {
    const keys = visibleKeys(clip,property.value);
    keyList.replaceChildren(new Option('New keyframe',''));
    for (const key of keys) keyList.add(new Option(Math.max(0,key.local).toFixed(3) + ' s',key.time));
    picked = keys.find(key => key.time === preferences.time);
    keyList.value = picked?.time ?? '';
    syncFields();
  }
  property.addEventListener('change',() => {
    preferences.property = property.value;
    preferences.time = undefined;
    listKeys();
  });
  keyList.addEventListener('change',() => {
    preferences.time = keyList.value === '' ? undefined : Number(keyList.value);
    listKeys();
    if (picked) seek(clip.start+picked.local);
  });
  listKeys();
  animation.append(labeled('Keyframe property',property),labeled('Keyframe',keyList),labeled('Clip time (s)',time),
    labeled('Keyframe value',value),labeled('Easing to next keyframe',easing),add,apply,remove);
  panel.append(animation);
  return {panel,update() {
    for (const [key,input] of inputs) {
      if (input !== document.activeElement) input.value = Math.round(animatedValue(clip,key,localTime())*10000)/10000;
    }
  }};
}

export function keyframeMarkers(clip) {
  const times = new Set(clipProperties(clip.kind).flatMap(key => visibleKeys(clip,key).map(frame => frame.local)));
  return [...times].map(time => {
    const marker = document.createElement('span');
    marker.className = 'keyframe-marker';
    marker.setAttribute('aria-hidden','true');
    marker.style.left = Math.min(98,Math.max(2,time/clip.length*100)) + '%';
    return marker;
  });
}
