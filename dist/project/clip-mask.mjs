export const maskLimits = {
  x:{min:-100,max:100,label:'Mask X (%)'}, y:{min:-100,max:100,label:'Mask Y (%)'},
  width:{min:5,max:200,label:'Mask width (%)'}, height:{min:5,max:200,label:'Mask height (%)'},
  rotation:{min:-360,max:360,label:'Mask rotation (°)'}, feather:{min:0,max:50,label:'Feather (%)'}
};

export function defaultMask(shape) {
  return {shape,x:0,y:0,width:70,height:70,rotation:0,feather:0};
}

export function validMask(clip) {
  const {mask} = clip;
  if (mask === undefined) return true;
  return ['video','photo'].includes(clip.kind) && mask && ['rectangle','ellipse'].includes(mask.shape) &&
    Object.entries(maskLimits).every(([key,{min,max}]) => Number.isFinite(mask[key]) && mask[key] >= min && mask[key] <= max);
}

export function maskGeometry(mask,width,height) {
  const w = width*mask.width/100;
  const h = height*mask.height/100;
  return {x:width*(.5+mask.x/100),y:height*(.5+mask.y/100),width:w,height:h,
    rotation:mask.rotation*Math.PI/180,feather:Math.min(w,h)*mask.feather/100};
}

export function featherBands({width,height,feather}) {
  const steps = feather ? Math.min(32,Math.max(8,Math.ceil(feather))) : 1;
  return Array.from({length:steps},(_,index) => {
    const inset = feather*index/steps;
    return {width:width-2*inset,height:height-2*inset,
      // Successive source-over fills increase the combined alpha linearly.
      alpha:1/(steps-index)};
  });
}
