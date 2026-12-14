import {featherBands,maskGeometry} from './project/clip-mask.mjs';

export function createMaskRenderer() {
  let layer;
  let matte;
  let matteKey;

  function paintMatte(mask,width,height) {
    const key = JSON.stringify([width,height,mask]);
    if (key === matteKey) return;
    const geometry = maskGeometry(mask,width,height);
    matte.clearRect(0,0,width,height);
    matte.save();
    try {
      matte.translate(geometry.x,geometry.y);
      matte.rotate(geometry.rotation);
      matte.fillStyle = '#fff';
      for (const band of featherBands(geometry)) {
        matte.globalAlpha = band.alpha;
        if (mask.shape === 'rectangle') {
          matte.fillRect(-band.width/2,-band.height/2,band.width,band.height);
        } else {
          matte.beginPath();
          matte.ellipse(0,0,band.width/2,band.height/2,0,0,Math.PI*2);
          matte.fill();
        }
      }
    } finally { matte.restore(); }
    matteKey = key;
  }

  return {
    clear() {
      for (const context of [layer,matte]) {
        if (context) context.canvas.width = context.canvas.height = 0;
      }
      layer = matte = matteKey = undefined;
    },
    draw(target,mask,opacity,drawLayer) {
      const {width,height} = target.canvas;
      if (!layer) {
        layer = document.createElement('canvas').getContext('2d');
        matte = document.createElement('canvas').getContext('2d');
      }
      for (const context of [layer,matte]) {
        if (context.canvas.width === width && context.canvas.height === height) continue;
        context.canvas.width = width;
        context.canvas.height = height;
        matteKey = undefined;
      }
      layer.clearRect(0,0,width,height);
      drawLayer(layer,1);
      paintMatte(mask,width,height);
      layer.save();
      try {
        layer.globalCompositeOperation = 'destination-in';
        layer.drawImage(matte.canvas,0,0);
      } finally { layer.restore(); }
      target.globalAlpha = opacity;
      target.drawImage(layer.canvas,0,0);
    }
  };
}
