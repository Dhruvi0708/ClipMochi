export const analysisWidth = 64;
export const analysisHeight = 36;

function metrics(bytes,width,height) {
  const luminance = new Float32Array(width*height);
  let total = 0, dark = 0, bright = 0, coverage = 0, warmth = 0;
  for (let index = 0; index < luminance.length; index++) {
    const at = index*4;
    const value = (.2126*bytes[at]+.7152*bytes[at+1]+.0722*bytes[at+2])/255;
    luminance[index] = value;
    if (bytes[at+3] < 128) continue;
    total += value;
    warmth += (bytes[at]-bytes[at+2])/255;
    coverage++;
    if (value < .06) dark++;
    if (value > .94) bright++;
  }
  let squares = 0, edgeSum = 0, horizontal = 0, vertical = 0;
  for (let y = 1; y < height-1; y++) {
    for (let x = 1; x < width-1; x++) {
      const index = x+y*width;
      const edge = 4*luminance[index]-luminance[index-1]-luminance[index+1]
        -luminance[index-width]-luminance[index+width];
      squares += edge**2;
      const saliency = Math.abs(edge)*Math.sin(Math.PI*x/width)*Math.sin(Math.PI*y/height);
      edgeSum += saliency;
      horizontal += x*saliency;
      vertical += y*saliency;
    }
  }
  const brightness = coverage ? total/coverage : 0;
  const detail = squares/((width-2)*(height-2));
  const focus = edgeSum > 1 ? [horizontal/edgeSum/width,vertical/edgeSum/height] : undefined;
  const blocks = new Float32Array(64);
  const counts = new Uint16Array(64);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = Math.floor(8*x/width)+Math.floor(8*y/height)*8;
      blocks[index] += luminance[x+y*width];
      counts[index]++;
    }
  }
  const hash = [...blocks].map((sum,index) => Number(sum/counts[index] >= brightness)).join('');
  return {brightness,dark:coverage ? dark/coverage : 0,bright:coverage ? bright/coverage : 0,
    detail,coverage:coverage/luminance.length,warmth:coverage ? warmth/coverage : 0,focus,hash,luminance};
}

export function visualMood(frames) {
  const usable = frames.filter(frame => frame.coverage >= .5);
  if (!usable.length) return [];
  const average = key => usable.reduce((sum,frame) => sum+frame[key],0)/usable.length;
  const light = average('brightness');
  const warmth = average('warmth');
  return [light < .32 ? 'low light' : light > .68 ? 'bright' : 'balanced light',
    warmth > .09 ? 'warm palette' : warmth < -.09 ? 'cool palette' : 'neutral palette'];
}

function motion(before,after,width,height) {
  const radius = 4;
  let best = {cost:Infinity,x:0,y:0}, second = Infinity, unshifted;
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      let cost = 0;
      for (let row = radius; row < height-radius; row += 3) {
        for (let col = radius; col < width-radius; col += 3) {
          cost += Math.abs(before[col+row*width]-after[col+x+(row+y)*width]);
        }
      }
      if (x === 0 && y === 0) unshifted = cost;
      if (cost < best.cost) {
        second = best.cost;
        best = {cost,x,y};
      } else second = Math.min(second,cost);
    }
  }
  const samples = Math.ceil((height-2*radius)/3)*Math.ceil((width-2*radius)/3);
  return {x:best.x/width,y:best.y/height,difference:unshifted/samples,residual:best.cost/samples,
    confidence:second > 0 ? 1-best.cost/second : 0};
}

export function analyzeFrames(samples) {
  const frames = [];
  const scenes = [];
  let previous;
  let best;
  for (const {time,pixels} of samples) {
    const {luminance,...frame} = metrics(pixels,analysisWidth,analysisHeight);
    const shift = previous && motion(previous,luminance,analysisWidth,analysisHeight);
    if (shift?.residual > .22) scenes.push(time);
    frame.time = time;
    frame.motion = shift;
    frame.score = frame.coverage*(1-Math.abs(frame.brightness-.5))*0.65+
      Math.min(.3,frame.detail*8)-.25*(frame.dark+frame.bright);
    frames.push(frame);
    if (!best || frame.score > best.score) best = frame;
    previous = luminance;
  }
  return {frames,scenes,highlight:best?.time ?? 0,hash:best?.hash,mood:visualMood(frames)};
}

export function hashDistance(a,b) {
  if (!a || !b || a.length !== 64 || b.length !== 64) return Infinity;
  let distance = 0;
  for (let index = 0; index < 64; index++) distance += Number(a[index] !== b[index]);
  return distance;
}
