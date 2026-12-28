export const transitionKinds = {
  dissolve:'Cross-dissolve', dip:'Dip to black', slide:'Slide', push:'Push',
  zoom:'Zoom', blur:'Blur', wipe:'Directional wipe', flash:'Cinematic flash'
};
export const transitionEasings = {linear:'Linear',smooth:'Ease in and out',in:'Ease in',out:'Ease out'};
export const transitionDirections = {left:'Left',right:'Right',up:'Up',down:'Down'};
const epsilon = .000001;
const visual = clip => clip.kind === 'video' || clip.kind === 'photo';

export function transitionPairs(track) {
  const clips = track.clips.filter(visual).sort((a,b) => a.start-b.start);
  const pairs = new Map();
  let earlierEnd = 0;
  for (let index = 1; index < clips.length; index++) {
    const incoming = clips[index];
    const outgoing = clips[index-1];
    const end = outgoing.start+outgoing.length;
    const available = Math.min(5,end-incoming.start);
    if (outgoing.start < incoming.start && available >= .05-epsilon &&
        incoming.start+incoming.length >= end-epsilon &&
        earlierEnd <= incoming.start+epsilon &&
        !(clips[index+1]?.start < end-epsilon)) {
      pairs.set(incoming.id,{incoming,outgoing,end,available});
    }
    earlierEnd = Math.max(earlierEnd,end);
  }
  return pairs;
}

export function validTransition(pair,transition) {
  return Boolean(pair && transition && typeof transition === 'object' && !Array.isArray(transition) &&
    Object.keys(transition).every(key => ['from','kind','easing','direction','audio','duration'].includes(key)) &&
    Object.hasOwn(transitionKinds,transition.kind) &&
    Object.hasOwn(transitionEasings,transition.easing) && Object.hasOwn(transitionDirections,transition.direction) &&
    typeof transition.audio === 'boolean' && transition.from === pair.outgoing.id &&
    Number.isFinite(transition.duration) && transition.duration >= .05 &&
    transition.duration <= pair.available+epsilon);
}

export function reconcileTransitions(timeline) {
  for (const track of timeline.tracks) {
    if (!track.clips.some(clip => clip.transition !== undefined)) continue;
    const pairs = transitionPairs(track);
    for (const clip of track.clips) {
      if (clip.transition !== undefined && !validTransition(pairs.get(clip.id),clip.transition)) delete clip.transition;
    }
  }
  return timeline;
}

export function configuredTransitions(timeline) {
  return timeline.tracks.filter(track => track.visible).flatMap(track => {
    if (!track.clips.some(clip => clip.transition)) return [];
    return [...transitionPairs(track).values()].filter(pair => pair.incoming.transition).map(pair => ({
      ...pair,settings:pair.incoming.transition,start:pair.end-pair.incoming.transition.duration
    }));
  });
}

export function transitionProgress(pair,time) {
  const t = Math.max(0,Math.min(1,(time-pair.start)/pair.settings.duration));
  if (pair.settings.easing === 'smooth') return t*t*(3-2*t);
  if (pair.settings.easing === 'in') return t*t;
  if (pair.settings.easing === 'out') return 1-(1-t)*(1-t);
  return t;
}
