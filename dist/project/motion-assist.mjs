const bounded = (value,limit) => Math.max(-limit,Math.min(limit,value));

export function motionSuggestions(frames,mode) {
  let pathX = 0, pathY = 0, averageX = 0, averageY = 0, x = 0, y = 0, reliable = 0;
  const points = frames.map(({time,motion,focus}) => {
    if (mode === 'stabilize') {
      if (motion?.residual > .22) pathX = pathY = averageX = averageY = 0;
      if (motion?.confidence > .22 && motion.residual < .18) {
        pathX += motion.x;
        pathY += motion.y;
        reliable++;
      } else {
        pathX = pathX*.6+averageX*.4;
        pathY = pathY*.6+averageY*.4;
      }
      averageX = .85*averageX+.15*pathX;
      averageY = .85*averageY+.15*pathY;
      x = bounded(averageX-pathX,.08);
      y = bounded(averageY-pathY,.08);
    } else if (focus) {
      x = .6*x+.4*bounded(.5-focus[0],.18);
      y = .6*y+.4*bounded(.5-focus[1],.18);
      reliable++;
    }
    return [time,x,y];
  });
  if (!reliable) throw new Error(mode === 'stabilize' ?
    'No reliable camera displacement was measured in these samples.' :
    'No reliable visual focus was measured in this source.');
  return {mode,points};
}

export function validMotionAssist(assist,duration) {
  return assist && typeof assist === 'object' && Object.keys(assist).every(key => ['mode','points'].includes(key)) &&
    ['stabilize','focus'].includes(assist.mode) && Array.isArray(assist.points) &&
    assist.points.length >= 1 && assist.points.length <= 120 &&
    assist.points.every((point,index) => Array.isArray(point) && point.length === 3 &&
      point.every(Number.isFinite) && point[0] >= 0 && point[0] <= duration &&
      (index === 0 || point[0] > assist.points[index-1][0]) &&
      Math.abs(point[1]) <= .18 && Math.abs(point[2]) <= .18);
}

export function motionAt(assist,time) {
  const {points,mode} = assist;
  const right = points.findIndex(point => point[0] > time);
  const first = points[Math.max(0,right === -1 ? points.length-1 : right-1)];
  const next = right > 0 ? points[right] : first;
  const t = next === first ? 0 : (time-first[0])/(next[0]-first[0]);
  return {zoom:mode === 'stabilize' ? 1.22 : 1.6,cover:mode === 'focus',
    x:first[1]+t*(next[1]-first[1]),y:first[2]+t*(next[2]-first[2])};
}
