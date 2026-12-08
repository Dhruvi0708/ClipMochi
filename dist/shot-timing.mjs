export function shotRate(shot) {
  return shot.rate ?? 1;
}

export function sourceTime(shot,offset) {
  return shot.start + offset*shotRate(shot);
}

export function playbackControl(shot,isPhoto,onChange) {
  const label = document.createElement('label');
  label.textContent = isPhoto ? 'Photo motion' : 'Clip speed';
  const select = document.createElement('select');
  select.className = 'shot-playback-control';
  const options = isPhoto ? [
    ['none','Still'],['push','Zoom in'],['pull','Zoom out'],['pan','Pan across']
  ] : [.5,.75,1,1.25,1.5,2].map(rate => [rate,rate + '×']);
  for (const [value,text] of options) select.add(new Option(text,value));
  select.value = isPhoto ? shot.photoMotion ?? 'none' : shotRate(shot);
  select.addEventListener('change',() => onChange(isPhoto ? select.value : Number(select.value)));
  label.append(select);
  return label;
}

export function animatedFraming(shot,offset) {
  const scale = shot.frameScale ?? 100;
  const x = shot.frameX ?? 0;
  const y = shot.frameY ?? 0;
  const start = shot.motionStart ?? 0;
  const end = shot.motionEnd ?? 1;
  const phase = start + (end-start)*Math.max(0,Math.min(1,offset/shot.length));
  const ease = phase*phase*(3-2*phase);
  switch (shot.photoMotion) {
    case 'push': return [scale*(1 + .18*ease),x,y];
    case 'pull': return [scale*(1.18 - .18*ease),x,y];
    case 'pan': return [scale*1.18,Math.max(-100,Math.min(100,x+100*ease-50)),y];
    default: return [scale,x,y];
  }
}
