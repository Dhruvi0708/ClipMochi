export const speedPresets = {
  'slow-fast-slow':[[0,.5],[.25,1],[.5,2],[.75,1],[1,.5]],
  'fast-slow-fast':[[0,2],[.25,1],[.5,.5],[.75,1],[1,2]]
};

function validPoints(points) {
  return Array.isArray(points) && points.length >= 2 && points.length <= 16 &&
    points[0]?.[0] === 0 && points.at(-1)?.[0] === 1 &&
    points.every((point,index) => Array.isArray(point) && point.length === 2 &&
      point.every(Number.isFinite) && point[1] >= .25 && point[1] <= 4 &&
      (index === 0 || point[0] > points[index-1][0]));
}

export function validSourceTiming(clip) {
  const {reverse,speedCurve} = clip;
  if (reverse !== undefined && (typeof reverse !== 'boolean' || clip.kind !== 'video')) return false;
  if (speedCurve === undefined) return true;
  return clip.kind === 'video' && speedCurve && validPoints(speedCurve.points) &&
    [speedCurve.duration,speedCurve.from,speedCurve.to].every(Number.isFinite) &&
    speedCurve.duration > 0 && speedCurve.duration <= 24*3600 && speedCurve.from >= 0 &&
    speedCurve.to <= 1 && speedCurve.from < speedCurve.to &&
    Math.abs(clip.length-speedCurve.duration*(speedCurve.to-speedCurve.from)) < 1e-5;
}

// Integrate the piecewise-linear speed curve in normalized timeline coordinates.
function areaAt(points,time) {
  let area = 0;
  for (let index = 1; index < points.length; index++) {
    const [start,first] = points[index-1];
    const [end,last] = points[index];
    const span = Math.max(0,Math.min(end,time)-start);
    area += span*(first+(last-first)*span/(2*(end-start)));
    if (time <= end) break;
  }
  return area;
}

export function sourceDistance(clip,local) {
  const at = Math.min(clip.length,Math.max(0,local));
  const curve = clip.speedCurve;
  if (!curve) return at*clip.rate;
  const to = Math.min(curve.to,curve.from+at/curve.duration);
  return (areaAt(curve.points,to)-areaAt(curve.points,curve.from))*curve.duration;
}

export function clipSourceTime(clip,local) {
  const distance = sourceDistance(clip,local);
  return clip.sourceStart+(clip.reverse ? Math.max(0,sourceDistance(clip,clip.length)-distance) : distance);
}

export function hasForwardAudio(clip) {
  return !clip.reverse && !clip.speedCurve;
}

export function trimSourceTime(clip,head,tail) {
  const end = clip.length-tail;
  clip.sourceStart = clip.reverse ? clipSourceTime(clip,end) : clipSourceTime(clip,head);
  const curve = clip.speedCurve;
  if (curve) clip.speedCurve = {...curve,from:Math.min(curve.to,curve.from+head/curve.duration),
    to:Math.min(curve.to,curve.from+end/curve.duration)};
}

function speedAt(points,time) {
  const index = Math.max(1,points.findIndex(([position]) => position >= time));
  const [start,first] = points[index-1];
  const [end,last] = points[index];
  return first+(last-first)*(time-start)/(end-start);
}

export function activeSpeedPoints(clip) {
  const curve = clip.speedCurve;
  if (!curve) return [[0,clip.rate],[1,clip.rate]];
  const {points,from,to} = curve;
  return [[0,speedAt(points,from)],...points.filter(([time]) => time > from && time < to)
    .map(([time,speed]) => [(time-from)/(to-from),speed]),[1,speedAt(points,to)]];
}

export function setSpeedPoints(clip,points) {
  if (clip.kind !== 'video') throw new Error('Speed ramps are available for video clips.');
  const distance = sourceDistance(clip,clip.length);
  if (points === undefined) {
    delete clip.speedCurve;
    clip.length = distance/clip.rate;
    return;
  }
  if (!validPoints(points)) throw new Error('Use 2–16 ordered points from 0% to 100% and speeds from 0.25× to 4×.');
  const duration = distance/areaAt(points,1);
  clip.speedCurve = {points,duration,from:0,to:1};
  clip.length = duration;
}
