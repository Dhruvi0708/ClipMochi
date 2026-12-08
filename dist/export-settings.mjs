const ratios = {
  wide:[16,9], tall:[9,16], square:[1,1],
  portrait:[4,5], classic:[4,3], cinema:[21,9]
};

export const previewFrames = Object.fromEntries(Object.keys(ratios).map(name => [name,renderDimensions(name,name === 'square' ? 720 : 540)]));

export function renderDimensions(ratio,resolution) {
  const [w,h] = ratios[ratio] ?? ratios.wide;
  const short = [480,540,720,1080].includes(Number(resolution)) ? Number(resolution) : 720;
  const even = value => Math.round(value/2)*2;
  const scale = short/Math.min(w,h);
  return [even(w*scale),even(h*scale)];
}

export function videoBitrate(resolution,quality,ratio) {
  const [width,height] = renderDimensions(ratio,resolution);
  const density = {compact:2.8,balanced:4.7,detail:7.2}[quality] ?? 4.7;
  return Math.max(980000,Math.round(width*height*density/1000)*1000);
}

export function supportedFormats(recorder,hasAudio = true) {
  const formats = new Map();
  if (!recorder?.isTypeSupported) return formats;
  for (const [name,types] of [
    ['mp4',['video/mp4']],
    ['webm',hasAudio ? ['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'] :
      ['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm']]
  ]) {
    const type = types.find(candidate => recorder.isTypeSupported(candidate));
    if (type) formats.set(name,type);
  }
  return formats;
}

export function fadeThroughBlack(elapsed,duration,seconds = .22) {
  const edge = Math.min(seconds,duration/2);
  return Math.max(0,Math.min(1,elapsed/edge,(duration-elapsed)/edge));
}

export function musicLevel(base,elapsed,duration,fade) {
  if (!fade) return base;
  const edge = Math.min(1,duration/2);
  return base*Math.max(0,Math.min(1,elapsed/edge,(duration-elapsed)/edge));
}
