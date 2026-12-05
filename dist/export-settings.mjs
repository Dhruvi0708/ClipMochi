export const previewFrames = {
  wide:[960,540],
  tall:[540,960],
  square:[720,720]
};

const sizes = {
  480:[854,480],
  720:[1280,720],
  1080:[1920,1080]
};

export function renderDimensions(ratio,resolution) {
  const [width,height] = sizes[resolution] ?? sizes[720];
  if (ratio === 'tall') return [height,width];
  if (ratio === 'square') return [height,height];
  return [width,height];
}

export function supportedFormats(recorder) {
  const formats = new Map();
  if (!recorder?.isTypeSupported) return formats;
  for (const [name,types] of [
    ['mp4',['video/mp4']],
    ['webm',['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm']]
  ]) {
    const type = types.find(candidate => recorder.isTypeSupported(candidate));
    if (type) formats.set(name,type);
  }
  return formats;
}

export function fadeThroughBlack(elapsed,duration) {
  const edge = Math.min(.22,duration/2);
  return Math.max(0,Math.min(1,elapsed/edge,(duration-elapsed)/edge));
}

export function musicLevel(base,elapsed,duration,fade) {
  if (!fade) return base;
  const edge = Math.min(1,duration/2);
  return base*Math.max(0,Math.min(1,elapsed/edge,(duration-elapsed)/edge));
}
