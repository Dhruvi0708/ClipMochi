export function transitionDuration(mode,previous,incoming) {
  if (!previous || !['dissolve','wipe'].includes(mode)) return 0;
  return Math.min(.4,previous.length/2,incoming.length/2);
}

export function overlayOutgoing(context,frame,mode,progress) {
  if (!frame || progress >= 1) return;
  const {width,height} = context.canvas;
  context.save();
  if (mode === 'wipe') {
    context.beginPath();
    const edge = Math.round(width*progress);
    context.rect(edge,0,width-edge,height);
    context.clip();
  } else {
    context.globalAlpha = 1-progress;
  }
  context.drawImage(frame,0,0,width,height);
  context.restore();
}
