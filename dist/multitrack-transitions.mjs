import {transitionProgress} from './project/clip-transition.mjs';

export function createTransitionRenderer() {
  let mix;
  let stage;
  return {
    clear() {
      for (const canvas of [mix,stage]) if (canvas) canvas.width = canvas.height = 0;
    },
    draw(target,pair,time,outgoing,incoming) {
      mix ??= document.createElement('canvas');
      stage ??= document.createElement('canvas');
      const {width,height} = target.canvas;
      for (const canvas of [mix,stage]) {
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
      }
      const blend = mix.getContext('2d');
      const layer = stage.getContext('2d');
      blend.clearRect(0,0,width,height);
      const {kind,direction} = pair.settings;
      const progress = transitionProgress(pair,time);
      const horizontal = direction === 'left' || direction === 'right';
      const sign = direction === 'left' || direction === 'up' ? 1 : -1;
      const dx = horizontal ? sign*width : 0;
      const dy = horizontal ? 0 : sign*height;

      function composite(paint,alpha,{x = 0,y = 0,scale = 1,blur = 0,rect,add = false} = {}) {
        if (alpha <= 0) return;
        layer.clearRect(0,0,width,height);
        paint(layer);
        blend.save();
        try {
          if (rect) {
            blend.beginPath();
            blend.rect(...rect);
            blend.clip();
          }
          blend.globalAlpha = alpha;
          if (add) blend.globalCompositeOperation = 'lighter';
          if (blur) blend.filter = `blur(${blur}px)`;
          blend.drawImage(stage,x+(1-scale)*width/2,y+(1-scale)*height/2,width*scale,height*scale);
        } finally { blend.restore(); }
      }

      if (kind === 'slide' || kind === 'push') {
        const distance = kind === 'push' ? -progress : 0;
        composite(outgoing,1,{x:dx*distance,y:dy*distance});
        composite(incoming,1,{x:dx*(1-progress),y:dy*(1-progress)});
      } else if (kind === 'wipe') {
        const span = horizontal ? width : height;
        const shown = Math.round(span*progress);
        const rectangle = (start,length) => horizontal ? [start,0,length,height] : [0,start,width,length];
        composite(outgoing,1,{rect:rectangle(sign > 0 ? 0 : shown,span-shown)});
        composite(incoming,1,{rect:rectangle(sign > 0 ? span-shown : 0,shown)});
      } else if (kind === 'dip') {
        const darkness = 1-Math.abs(2*progress-1);
        blend.fillStyle = '#000';
        blend.globalAlpha = darkness;
        blend.fillRect(0,0,width,height);
        blend.globalAlpha = 1;
        composite(progress < .5 ? outgoing : incoming,1-darkness,{add:true});
      } else {
        const zoom = kind === 'zoom' ? .18 : 0;
        const blur = kind === 'blur' ? Math.min(width,height)*.022 : 0;
        composite(outgoing,1-progress,{scale:1+progress*zoom,blur:progress*blur});
        composite(incoming,progress,{scale:1+(1-progress)*zoom,blur:(1-progress)*blur,add:true});
        if (kind === 'flash') {
          blend.fillStyle = '#fff';
          blend.globalAlpha = Math.max(0,1-4*Math.abs(progress-.5))*.9;
          blend.fillRect(0,0,width,height);
          blend.globalAlpha = 1;
        }
      }
      target.drawImage(mix,0,0);
    }
  };
}
