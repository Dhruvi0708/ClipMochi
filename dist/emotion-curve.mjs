const phases = ['Introduction','Build-up','Climax','Memories','Ending'];
const defaults = [30,65,95,70,35];

export function normalizeCurve(saved) {
  const points = defaults.map((value,index) => {
    const point = saved?.points?.[index];
    return Number.isFinite(point) ? Math.max(0,Math.min(100,Math.round(point))) : value;
  });
  return {enabled:Boolean(saved?.enabled),points};
}

export function energyAt(points,position) {
  if (!points || points.length < 2) return .5;
  const at = Math.max(0,Math.min(1,position))*(points.length-1);
  const left = Math.min(points.length-2,Math.floor(at));
  return (points[left] + (points[left+1]-points[left])*(at-left))/100;
}

export function connectEmotionCurve(onChange) {
  const enabled = document.getElementById('emotion-enabled');
  const reset = document.getElementById('emotion-reset');
  const canvas = document.getElementById('emotion-graph');
  const box = document.getElementById('emotion-points');
  const context = canvas.getContext('2d');
  const inputs = phases.map((phase,index) => {
    const label = document.createElement('label');
    label.className = 'emotion-point';
    const name = document.createElement('span');
    name.textContent = phase;
    const input = document.createElement('input');
    input.id = 'emotion-point-' + index;
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.setAttribute('aria-label',phase + ' intensity');
    const output = document.createElement('output');
    output.htmlFor = input.id;
    input.addEventListener('input',draw);
    input.addEventListener('change',changed);
    label.append(name,output,input);
    box.append(label);
    return {input,output};
  });

  function value() {
    return {enabled:enabled.checked,points:inputs.map(({input}) => Number(input.value))};
  }
  function draw() {
    const {width,height} = canvas;
    context.clearRect(0,0,width,height);
    context.beginPath();
    context.strokeStyle = '#eadff4';
    for (let index = 0; index < 3; index++) {
      const y = 12 + index*(height-24)/2;
      context.moveTo(12,y);
      context.lineTo(width-12,y);
    }
    context.stroke();
    context.beginPath();
    context.strokeStyle = '#6946c5';
    context.lineWidth = 3;
    const coordinates = inputs.map(({input,output},index) => {
      output.textContent = input.value + '%';
      return [12+(width-24)*index/(inputs.length-1),12+(height-24)*(1-Number(input.value)/100)];
    });
    coordinates.forEach(([x,y],index) => {
      if (index) context.lineTo(x,y);
      else context.moveTo(x,y);
    });
    context.stroke();
    context.fillStyle = '#6946c5';
    for (const [x,y] of coordinates) {
      context.beginPath();
      context.arc(x,y,5,0,2*Math.PI);
      context.fill();
    }
    context.lineWidth = 1;
  }
  function changed() {
    draw();
    onChange(value());
  }
  function restore(saved) {
    const next = normalizeCurve(saved);
    enabled.checked = next.enabled;
    inputs.forEach(({input},index) => { input.value = next.points[index]; });
    draw();
  }
  enabled.addEventListener('change',changed);
  reset.addEventListener('click',() => {
    restore({enabled:enabled.checked});
    onChange(value());
  });
  restore();
  return {restore,value};
}
