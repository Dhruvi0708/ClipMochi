export const gradeControls = {
  temperature:['Temperature',-100,100], tint:['Tint',-100,100], exposure:['Exposure (EV)',-3,3,.1],
  contrast:['Contrast',-100,100], highlights:['Highlights',-100,100], shadows:['Shadows',-100,100],
  saturation:['Saturation',-100,100]
};
export const gradeChannels = ['red','green','blue'];
export const gradeWheels = ['shadows','midtones','highlights'];
export const gradePresets = {
  neutral:{}, warm:{temperature:24,tint:5,highlights:-12,saturation:8},
  cool:{temperature:-24,contrast:12,shadows:-8}, soft:{contrast:-20,highlights:-16,shadows:18,saturation:-10}
};
const clamp = value => Math.max(0,Math.min(1,value));
const inRange = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const channelsOf = color => [1,3,5].map(index => parseInt(color.slice(index,index+2),16)/255);

function validCurve(points) {
  return Array.isArray(points) && points.length >= 2 && points.length <= 12 &&
    points.every((point,index) => Array.isArray(point) && point.length === 2 &&
      point.every(value => inRange(value,0,1)) && (!index || point[0] > points[index-1][0])) &&
    points[0][0] === 0 && points.at(-1)[0] === 1;
}

function validLut(lut) {
  return record(lut) && Object.keys(lut).every(key => key === 'size' || key === 'data') &&
    Number.isInteger(lut.size) && lut.size >= 2 && lut.size <= 17 &&
    Array.isArray(lut.data) && lut.data.length === 3*lut.size**3 && lut.data.every(value => inRange(value,0,1));
}

export function validGrade(grade) {
  if (grade === undefined) return true;
  if (!record(grade)) return false;
  return Object.keys(grade).every(key => Object.hasOwn(gradeControls,key) || ['curves','wheels','lut','background'].includes(key)) &&
    Object.entries(gradeControls).every(([key,[,min,max]]) =>
    grade[key] === undefined || inRange(grade[key],min,max)) &&
    (grade.curves === undefined || record(grade.curves) && Object.entries(grade.curves)
      .every(([key,value]) => gradeChannels.includes(key) && validCurve(value))) &&
    (grade.wheels === undefined || record(grade.wheels) && Object.entries(grade.wheels)
      .every(([key,value]) => gradeWheels.includes(key) && hexColor(value))) &&
    (grade.lut === undefined || validLut(grade.lut)) &&
    (grade.background === undefined || record(grade.background) &&
      Object.keys(grade.background).every(key => ['color','tolerance','softness'].includes(key)) &&
      hexColor(grade.background.color) && inRange(grade.background.tolerance,0,70) &&
      inRange(grade.background.softness,1,50));
}

export function recommendPhotoGrade(pixels) {
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index+3] < 128) continue;
    histogram[Math.round(.2126*pixels[index]+.7152*pixels[index+1]+.0722*pixels[index+2])]++;
    count++;
  }
  if (!count) throw new Error('This image has no opaque pixels to measure.');
  function percentile(fraction) {
    let cumulative = 0;
    return histogram.findIndex(amount => (cumulative += amount) >= fraction*count)/255;
  }
  const low = percentile(.1), middle = percentile(.5), high = percentile(.95);
  const exposure = Math.max(-.5,Math.min(.6,Math.log2(.48/Math.max(.02,middle)),Math.log2(.96/Math.max(.02,high))));
  return {exposure:Math.round(exposure*10)/10,contrast:Math.round(Math.max(0,.45-high+low)*45),
    shadows:Math.round(Math.max(0,.13-low)*65),highlights:high > .95 ? -8 : 0};
}

export function parseGradeLut(source) {
  let size;
  const data = [];
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.split('#',1)[0].trim();
    if (!line || /^TITLE\s/.test(line)) continue;
    const [key,...values] = line.split(/\s+/);
    if (key === 'LUT_3D_SIZE' && size === undefined && values.length === 1) {
      size = Number(values[0]);
      if (!Number.isInteger(size) || size < 2 || size > 17) throw new Error('Choose a 3D .cube LUT from 2³ to 17³.');
    } else if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      if (values.length !== 3 || !values.every(value => Number(value) === (key === 'DOMAIN_MIN' ? 0 : 1))) {
        throw new Error('This LUT uses an unsupported color domain.');
      }
    } else {
      const row = [key,...values].map(Number);
      if (size === undefined || row.length !== 3 || !row.every(value => inRange(value,0,1)) ||
          data.length >= 3*size**3) throw new Error('This .cube LUT contains unsupported data.');
      data.push(...row);
    }
  }
  const lut = {size,data};
  if (!validLut(lut)) throw new Error('This .cube LUT is incomplete.');
  return lut;
}

function curveTable(points) {
  if (!points) return;
  let next = 1;
  return Float32Array.from({length:256},(_,index) => {
    const value = index/255;
    while (points[next][0] < value) next++;
    const [left,bottom] = points[next-1];
    const [right,top] = points[next];
    return bottom+(top-bottom)*(value-left)/(right-left);
  });
}

export function compileGrade(grade) {
  const {temperature = 0,tint = 0,exposure = 0,contrast = 0,highlights = 0,shadows = 0,saturation = 0,lut,background} = grade;
  const keyColor = background && channelsOf(background.color);
  const curves = gradeChannels.map(channel => curveTable(grade.curves?.[channel]));
  const wheels = gradeWheels.map(key => {
    const color = grade.wheels?.[key] ?? '#808080';
    return [1,3,5].map(index => (parseInt(color.slice(index,index+2),16)-128)/512);
  });
  const exposureGain = 2**exposure;
  const contrastGain = 1+contrast/110;
  const redShift = temperature/500+tint/1000;
  const greenShift = -tint/400;
  const blueShift = -temperature/500+tint/1000;
  function channel(value,shift,index,low,mid,high) {
    const adjusted = value*exposureGain;
    const tone = (adjusted-.5)*contrastGain+.5+shift+shadows*low/350+highlights*high/350;
    return tone+wheels[0][index]*low+wheels[1][index]*mid+wheels[2][index]*high;
  }
  function lookup(r,g,b,index) {
    return lut.data[3*(r+lut.size*(g+lut.size*b))+index];
  }
  return pixels => {
    for (let index = 0; index < pixels.length; index += 4) {
      if (!pixels[index+3]) continue;
      let r = pixels[index]/255;
      let g = pixels[index+1]/255;
      let b = pixels[index+2]/255;
      if (keyColor) {
        const distance = Math.hypot(r-keyColor[0],g-keyColor[1],b-keyColor[2])*100/Math.sqrt(3);
        pixels[index+3] *= clamp((distance-background.tolerance)/background.softness);
        if (!pixels[index+3]) continue;
      }
      const luma = .2126*r+.7152*g+.0722*b;
      const low = (1-luma)**2;
      const high = luma*luma;
      const mid = 1-low-high;
      r = channel(r,redShift,0,low,mid,high);
      g = channel(g,greenShift,1,low,mid,high);
      b = channel(b,blueShift,2,low,mid,high);
      const gray = .2126*r+.7152*g+.0722*b;
      r = clamp(r+(r-gray)*saturation/100);
      g = clamp(g+(g-gray)*saturation/100);
      b = clamp(b+(b-gray)*saturation/100);
      const rr = curves[0]?.[Math.round(r*255)] ?? r;
      const gg = curves[1]?.[Math.round(g*255)] ?? g;
      const bb = curves[2]?.[Math.round(b*255)] ?? b;
      if (lut) {
        const max = lut.size-1;
        const x = rr*max, y = gg*max, z = bb*max;
        const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
        const x1 = Math.min(max,x0+1), y1 = Math.min(max,y0+1), z1 = Math.min(max,z0+1);
        const dx = x-x0, dy = y-y0, dz = z-z0;
        for (let k = 0; k < 3; k++) {
          const a = lookup(x0,y0,z0,k)*(1-dx)+lookup(x1,y0,z0,k)*dx;
          const c = lookup(x0,y1,z0,k)*(1-dx)+lookup(x1,y1,z0,k)*dx;
          const d = lookup(x0,y0,z1,k)*(1-dx)+lookup(x1,y0,z1,k)*dx;
          const e = lookup(x0,y1,z1,k)*(1-dx)+lookup(x1,y1,z1,k)*dx;
          pixels[index+k] = 255*((a*(1-dy)+c*dy)*(1-dz)+(d*(1-dy)+e*dy)*dz);
        }
      } else {
        pixels[index] = rr*255;
        pixels[index+1] = gg*255;
        pixels[index+2] = bb*255;
      }
    }
  };
}
