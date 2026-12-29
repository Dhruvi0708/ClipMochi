import {animatedFraming} from './shot-timing.mjs';

const framing = [
  ['frameScale','Zoom (%)',100,300,100],
  ['frameX','Horizontal position (%)',-100,100,0],
  ['frameY','Vertical position (%)',-100,100,0]
];
const colors = [
  ['brightness','Brightness (%)',25,200,100],
  ['contrast','Contrast (%)',25,200,100],
  ['saturation','Saturation (%)',0,200,100]
];
const effects = [
  ['none','None'],['vignette','Vignette'],['monochrome','Monochrome'],['soft-focus','Soft focus']
];

export function appearanceControls(shot,onChange,framingControls) {
  const section = document.createElement('details');
  section.className = 'shot-appearance';
  const summary = document.createElement('summary');
  summary.textContent = framingControls ? 'Pan and zoom' : 'Color and effects';
  const inputs = document.createElement('div');
  inputs.className = 'appearance-fields';
  for (const [key,label,min,max,initial] of framingControls ? framing : colors) {
    const wrapper = document.createElement('label');
    wrapper.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = '1';
    input.value = shot[key] ?? initial;
    input.addEventListener('change',() => {
      const value = Number.isFinite(input.valueAsNumber) ?
        Math.min(max,Math.max(min,Math.round(input.valueAsNumber))) : (shot[key] ?? initial);
      input.value = value;
      if (value !== (shot[key] ?? initial)) onChange(key,value);
    });
    wrapper.append(input);
    inputs.append(wrapper);
  }
  if (!framingControls) {
    const wrapper = document.createElement('label');
    wrapper.textContent = 'Effect';
    const select = document.createElement('select');
    for (const [value,label] of effects) select.add(new Option(label,value));
    select.value = shot.effect ?? 'none';
    select.addEventListener('change',() => onChange('effect',select.value));
    wrapper.append(select);
    inputs.append(wrapper);
  }
  section.append(summary,inputs);
  return section;
}

export function shotGeometry(width,height,sourceWidth,sourceHeight,shot,offset) {
  const {rotation = 0,motionAdjustment} = shot;
  const [frameScale,frameX,frameY] = animatedFraming(shot,offset);
  const swap = rotation % 180 !== 0;
  const factorX = width/(swap ? sourceHeight : sourceWidth);
  const factorY = height/(swap ? sourceWidth : sourceHeight);
  const base = shot.fit === 'cover' || motionAdjustment?.cover ? Math.max(factorX,factorY) : Math.min(factorX,factorY);
  const zoom = motionAdjustment?.zoom ?? 1;
  const w = sourceWidth*base*frameScale*zoom/100;
  const h = sourceHeight*base*frameScale*zoom/100;
  const travelX = Math.abs(width-(swap ? h : w))/2;
  const travelY = Math.abs(height-(swap ? w : h))/2;
  return {w,h,x:travelX*frameX/100,y:travelY*frameY/100,rotation};
}

export function drawShotImage(context,visual,shot,preset,opacity,offset = 0,background = true) {
  const {width,height} = context.canvas;
  const {flip,effect} = shot;
  const {w,h,x,y,rotation} = shotGeometry(width,height,visual.videoWidth || visual.naturalWidth || visual.width,
    visual.videoHeight || visual.naturalHeight || visual.height,shot,offset);
  if (background) {
    context.fillStyle = '#181423';
    context.fillRect(0,0,width,height);
  }
  const filters = [preset.filter];
  for (const [key,, , ,initial] of colors) {
    const filter = key === 'saturation' ? 'saturate' : key;
    if (shot[key] !== undefined && shot[key] !== initial) filters.push(filter + '(' + shot[key] + '%)');
  }
  if (effect === 'monochrome') filters.push('grayscale(1)');
  if (effect === 'soft-focus') filters.push('blur(' + Math.max(1,Math.min(width,height)*.003) + 'px)');
  context.save();
  context.globalAlpha = opacity;
  context.filter = filters.join(' ');
  context.translate(width/2+x,height/2+y);
  context.rotate(rotation*Math.PI/180);
  if (flip) context.scale(-1,1);
  if (shot.motionAdjustment) context.translate(shot.motionAdjustment.x*w,shot.motionAdjustment.y*h);
  context.drawImage(visual,-w/2,-h/2,w,h);
  context.restore();
  if (effect === 'vignette') {
    const gradient = context.createRadialGradient(width/2,height/2,Math.min(width,height)*.24,
      width/2,height/2,Math.hypot(width,height)/2);
    gradient.addColorStop(0,'transparent');
    gradient.addColorStop(1,'#100b19d9');
    context.save();
    context.globalAlpha = opacity;
    context.fillStyle = gradient;
    context.fillRect(0,0,width,height);
    context.restore();
  }
}
