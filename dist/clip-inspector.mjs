import {animatedValue,clipProperties,easings,properties,visibleKeys,visualProperties} from './project/clip-animation.mjs';
import {defaultMask,maskLimits} from './project/clip-mask.mjs';
import {activeSpeedPoints,speedPresets} from './project/clip-source-time.mjs';
import {gradeChannels,gradeControls,gradePresets,gradeWheels,parseGradeLut,recommendPhotoGrade,validGrade} from './project/color-grade.mjs';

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

function group(title,open,change) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = title;
  details.append(summary);
  details.open = Boolean(open);
  details.addEventListener('toggle',() => change(details.open));
  const row = document.createElement('div');
  row.className = 'multitrack-tools';
  details.append(row);
  return {details,row};
}

function colorControls(clip,asset,id,preferences,disabled,edit) {
  const {details,row} = group('Color grade',preferences.gradeOpen,value => { preferences.gradeOpen = value; });
  const saved = clip.grade ?? {};
  const primary = {};
  const curves = {};
  const wheels = {};
  const message = document.createElement('p');
  message.className = 'hint';
  message.setAttribute('role','status');
  let lut = saved.lut;
  const apply = values => {
    if (!validGrade(values)) {
      message.textContent = 'Check the adjustment ranges and enter increasing RGB curve points from 0 to 1.';
      return;
    }
    preferences.gradeOpen = true;
    edit({...id,type:'clip-grade',values});
  };
  for (const [key,[label,min,max,step = 1]] of Object.entries(gradeControls)) {
    const input = number(saved[key] ?? 0,min,max);
    input.step = step;
    primary[key] = input;
    row.append(labeled(label,input));
  }
  for (const name of gradeChannels) {
    const input = document.createElement('input');
    input.placeholder = '0:0, 0.5:0.6, 1:1';
    input.title = 'Enter input:output pairs from 0 to 1. Leave empty for a straight curve.';
    input.value = saved.curves?.[name]?.map(point => point.join(':')).join(', ') ?? '';
    curves[name] = input;
    row.append(labeled(name[0].toUpperCase()+name.slice(1)+' curve',input));
  }
  for (const name of gradeWheels) {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = saved.wheels?.[name] ?? '#808080';
    wheels[name] = input;
    row.append(labeled(name[0].toUpperCase()+name.slice(1)+' color',input));
  }
  const preset = document.createElement('select');
  for (const name of Object.keys(gradePresets)) preset.add(new Option(name[0].toUpperCase()+name.slice(1),name));
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.cube';
  const remove = button('Remove LUT',disabled || !lut,() => {
    lut = undefined;
    file.value = '';
    remove.disabled = true;
    message.textContent = 'LUT removed from draft. Apply the grade to save.';
  });
  file.addEventListener('change',async () => {
    const selected = file.files[0];
    if (!selected) return;
    try {
      if (selected.size > 512*1024) throw new Error('Choose a .cube LUT under 512 KiB.');
      const source = await selected.text();
      if (file.files[0] !== selected || !file.isConnected) return;
      lut = parseGradeLut(source);
      remove.disabled = false;
      message.textContent = 'LUT ready. Apply the grade to save.';
    } catch (error) {
      message.textContent = error.message;
      file.value = '';
    }
  });
  const keyed = document.createElement('input');
  keyed.type = 'checkbox';
  keyed.checked = Boolean(saved.background);
  const keyColor = document.createElement('input');
  keyColor.type = 'color';
  keyColor.value = saved.background?.color ?? '#00ff00';
  const tolerance = number(saved.background?.tolerance ?? 12,0,70);
  const softness = number(saved.background?.softness ?? 8,1,50);
  for (const input of [...Object.values(primary),...Object.values(curves),...Object.values(wheels),
    preset,file,keyed,keyColor,tolerance,softness]) {
    input.disabled = disabled;
  }
  if (clip.kind === 'photo' && asset) {
    const enhance = button('Enhance photo',disabled,async () => {
      enhance.disabled = true;
      const image = new Image();
      image.src = asset.thumbnail ?? asset.url;
      try {
        await image.decode();
        if (!enhance.isConnected) return;
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 36;
        const context = canvas.getContext('2d');
        context.drawImage(image,0,0,64,36);
        apply({...saved,...recommendPhotoGrade(context.getImageData(0,0,64,36).data)});
      } catch (error) { message.textContent = error.message || 'Could not measure this photo.'; }
      finally { enhance.disabled = false; }
    });
    row.append(enhance);
  }
  row.append(labeled('Grade preset',preset),button('Apply preset',disabled,() => apply(
    preset.value === 'neutral' ? undefined : gradePresets[preset.value])),
    labeled('Remove solid-color background',keyed),labeled('Background color',keyColor),
    labeled('Key tolerance (%)',tolerance),labeled('Key softness (%)',softness),
    labeled('Import 3D LUT',file),remove,button('Apply color grade',disabled,() => {
      const points = Object.fromEntries(Object.entries(curves).filter(([,input]) => input.value.trim())
        .map(([key,input]) => [key,input.value.split(',').map(pair => pair.split(':').map(value =>
          value.trim() ? Number(value) : NaN))]));
      apply({...Object.fromEntries(Object.entries(primary).map(([key,input]) => [key,input.valueAsNumber])),
        curves:points,wheels:Object.fromEntries(Object.entries(wheels).map(([key,input]) => [key,input.value])),
        ...(lut ? {lut} : {}),...(keyed.checked ? {background:{
          color:keyColor.value,tolerance:tolerance.valueAsNumber,softness:softness.valueAsNumber
        }} : {})});
    }),button('Reset color grade',disabled || !clip.grade,() => apply()),message);
  return details;
}

function maskControls(clip,id,preferences,disabled,edit,refreshPreview) {
  const {details,row} = group('Mask',preferences.maskOpen,value => { preferences.maskOpen = value; });
  const shape = document.createElement('select');
  for (const [value,name] of [['','No mask'],['rectangle','Rectangle'],['ellipse','Ellipse']]) shape.add(new Option(name,value));
  shape.disabled = disabled;
  shape.value = clip.mask?.shape ?? '';
  const apply = values => edit({...id,type:'clip-mask',values});
  shape.addEventListener('change',() => {
    preferences.maskOpen = true;
    preferences.maskHandles = Boolean(shape.value);
    apply(shape.value ? {shape:shape.value} : undefined);
  });
  row.append(labeled('Mask shape',shape));
  if (clip.mask) {
    for (const [key,{label,min,max}] of Object.entries(maskLimits)) {
      const input = number(clip.mask[key],min,max);
      input.disabled = disabled;
      input.title = key === 'feather' ? 'Fade the alpha inward from the mask edge.' : 'Measured in the clip’s frame before placement.';
      input.dataset.focusKey = clip.id + ':mask:' + key;
      input.addEventListener('change',() => {
        preferences.maskOpen = true;
        apply({[key]:input.valueAsNumber});
      });
      row.append(labeled(label,input));
    }
    const handles = document.createElement('input');
    handles.type = 'checkbox';
    handles.checked = Boolean(preferences.maskHandles);
    handles.disabled = disabled;
    handles.addEventListener('change',() => {
      preferences.maskHandles = handles.checked;
      refreshPreview();
    });
    row.append(labeled('Edit mask handles',handles),
      button('Reset mask',disabled,() => apply(defaultMask(clip.mask.shape))),
      button('Remove mask',disabled,() => { preferences.maskHandles = false; apply(); }));
  }
  return details;
}

function speedControls(clip,id,preferences,disabled,edit) {
  const {details,row} = group('Playback and speed',preferences.speedOpen,value => { preferences.speedOpen = value; });
  const reverse = document.createElement('input');
  reverse.type = 'checkbox';
  reverse.checked = Boolean(clip.reverse);
  reverse.disabled = disabled;
  reverse.addEventListener('change',() => {
    preferences.speedOpen = true;
    edit({...id,type:'clip-reverse',enabled:reverse.checked});
  });
  const ramp = document.createElement('select');
  ramp.add(new Option('Choose a preset',''));
  ramp.add(new Option('Slow–fast–slow','slow-fast-slow'));
  ramp.add(new Option('Fast–slow–fast','fast-slow-fast'));
  ramp.disabled = disabled;
  const apply = points => {
    preferences.speedOpen = true;
    edit({...id,type:'clip-speed',points});
  };
  ramp.addEventListener('change',() => { if (ramp.value) apply(speedPresets[ramp.value]); });
  row.append(labeled('Reverse video',reverse),labeled('Speed ramp preset',ramp),
    button('Reset speed ramp',disabled || !clip.speedCurve,() => apply()));
  const custom = group('Custom speed points',preferences.customSpeedOpen,value => { preferences.customSpeedOpen = value; });
  const points = document.createElement('textarea');
  points.rows = 4;
  points.cols = 24;
  points.disabled = disabled;
  points.value = activeSpeedPoints(clip).map(([at,speed]) =>
    Number((at*100).toFixed(3)) + ', ' + Number(speed.toFixed(3))).join('\n');
  points.title = 'One timeline percentage and speed per line. Include 0% and 100%.';
  custom.row.append(labeled('Speed points (timeline %, speed ×)',points),button('Apply speed points',disabled,() => {
    preferences.customSpeedOpen = true;
    const values = points.value.trim().split(/\r?\n/).map(line =>
      line.split(',').map((cell,index) => cell.trim() ? Number(cell)/(index === 0 ? 100 : 1) : NaN));
    apply(values);
  }));
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = clip.reverse || clip.speedCurve ?
    'Source audio is muted for this clip. Music and narration tracks still play.' :
    'Reverse playback and speed ramps mute the clip’s source audio.';
  details.append(custom.details,note);
  return details;
}

export function clipInspector({clip,asset,track,playhead,edit,seek,busy,preferences,refreshPreview}) {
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
  if (clip.kind === 'photo' || clip.kind === 'video') {
    panel.append(maskControls(clip,id,preferences,disabled,edit,refreshPreview));
    panel.append(colorControls(clip,asset,id,preferences,disabled,edit));
  }
  if (clip.kind === 'video') panel.append(speedControls(clip,id,preferences,disabled,edit));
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
