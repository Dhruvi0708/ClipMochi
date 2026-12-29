import {editAnimation,validAnimation} from './clip-animation.mjs';
import {clipSourceTime,hasForwardAudio,setSpeedPoints,sourceDistance,trimSourceTime,validSourceTiming} from './clip-source-time.mjs';
import {defaultMask,validMask} from './clip-mask.mjs';
import {reconcileTransitions,transitionPairs,validTransition} from './clip-transition.mjs';
import {validGrade} from './color-grade.mjs';
import {validMotionAssist} from './motion-assist.mjs';
import {indexClipIntervals} from './clip-intervals.mjs';

export const trackLabels = {
  video:'Video', photo:'Photo', overlay:'Overlay', text:'Text', music:'Music', narration:'Narration'
};
export const bookendLength = 2;
const minLength = .05;
const maxTime = 24*3600;
const rates = [.5,.75,1,1.25,1.5,2];
const finite = Number.isFinite;
const isId = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const audio = type => type === 'music' || type === 'narration';
export const visualTrack = type => !audio(type) && type !== 'text';

export function trackAccepts(type,kind) {
  return type === kind || ((type === 'video' || type === 'overlay') && (kind === 'video' || kind === 'photo'));
}

export function assetKind(asset) {
  return asset.isPhoto || asset.file?.type?.startsWith('image/') ||
    /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(asset.file?.name ?? '') ? 'photo' : 'video';
}

export function migrateTimeline(project) {
  const assets = new Map(project.media.map(asset => [asset.id,asset]));
  let start = 0;
  const clips = project.shots.map(({id,start:sourceStart,length,rate = 1,...appearance},index) => {
    const clip = {id:'legacy-clip-' + index,kind:assetKind(assets.get(id) ?? {}),mediaId:id,
      start,length,sourceStart,rate,appearance};
    start += length;
    return clip;
  });
  const tracks = [{id:'legacy-video',type:'video',name:'Main video',clips}];
  for (const type of ['music','narration']) {
    const mediaId = 'legacy-source-' + type;
    if (!project.audioAssets?.some(asset => asset.id === mediaId)) continue;
    const offset = type === 'narration' ? Math.max(0,Number(project.output?.['narration-start']) || 0) : 0;
    tracks.push({id:'legacy-' + type,type,name:trackLabels[type],clips:start-offset >= minLength ? [{
      id:'legacy-' + type + '-clip',kind:type,mediaId,start:offset,length:start-offset,sourceStart:0,rate:1
    }] : []});
  }
  return {enabled:false,customized:false,tracks:tracks.map(track => ({...track,locked:false,muted:false,visible:true}))};
}

export function validateTimeline(timeline,project) {
  const fail = () => { throw new Error('The multitrack timeline has invalid tracks, timing or media references.'); };
  if (typeof timeline?.enabled !== 'boolean' || typeof timeline.customized !== 'boolean' ||
      (timeline.enabled && !timeline.customized) || !Array.isArray(timeline.tracks) || timeline.tracks.length > 64) fail();
  const ids = new Set();
  const assets = new Map(project.media.map(asset => [asset.id,asset]));
  const audioAssets = new Map();
  if (project.audioAssets !== undefined && !Array.isArray(project.audioAssets)) fail();
  for (const asset of project.audioAssets ?? []) {
    if (!isId(asset?.id) || !audio(asset.kind) || !asset.file || audioAssets.has(asset.id) ||
        (asset.duration != null && (!finite(asset.duration) || asset.duration <= 0))) fail();
    audioAssets.set(asset.id,asset);
  }
  for (const track of timeline.tracks) {
    if (!isId(track?.id) || ids.has(track.id) || !Object.hasOwn(trackLabels,track.type) ||
        !isId(track.name) || ![track.locked,track.muted,track.visible].every(value => typeof value === 'boolean') ||
        !Array.isArray(track.clips) || track.clips.length > 5000) fail();
    ids.add(track.id);
    for (const clip of track.clips) {
      if (!isId(clip?.id) || ids.has(clip.id) || !trackAccepts(track.type,clip.kind) ||
          ![clip.start,clip.length,clip.sourceStart].every(finite) || clip.start < 0 ||
          clip.length <= 0 || clip.start+clip.length > maxTime || clip.sourceStart < 0 ||
          !rates.includes(clip.rate) || !validSourceTiming(clip) || !validMask(clip) ||
          (clip.grade !== undefined && (!visualTrack(clip.kind) || !validGrade(clip.grade))) ||
          (clip.motionAssist !== undefined && (!visualTrack(clip.kind) ||
            !validMotionAssist(clip.motionAssist,assets.get(clip.mediaId)?.duration))) ||
          clip.sourceStart+sourceDistance(clip,clip.length) > maxTime || !validAnimation(clip)) fail();
      ids.add(clip.id);
      if (visualTrack(clip.kind)) {
        const asset = assets.get(clip.mediaId);
        const data = clip.appearance;
        const numeric = ['rotation','frameScale','frameX','frameY','brightness','contrast','saturation',
          'motionStart','motionEnd','volume'];
        if (!asset || assetKind(asset) !== clip.kind || (clip.kind === 'video' &&
            (!finite(asset.duration) || clip.sourceStart+sourceDistance(clip,clip.length) > asset.duration+.02)) ||
            (data != null && (typeof data !== 'object' || Array.isArray(data) ||
              !numeric.every(key => data[key] == null || finite(data[key])) ||
              (data.caption != null && typeof data.caption !== 'string')))) fail();
      } else if (audio(clip.kind)) {
        const asset = audioAssets.get(clip.mediaId);
        if (asset?.kind !== clip.kind || clip.rate !== 1 ||
            (finite(asset.duration) && clip.sourceStart+clip.length > asset.duration+.02)) fail();
      } else if (typeof clip.text !== 'string' || clip.text.length > 500 || clip.rate !== 1 ||
          (clip.titleCard !== undefined && !['lavender','night'].includes(clip.titleCard))) fail();
      if (clip.kind !== 'text' && clip.titleCard !== undefined) fail();
    }
    if (track.clips.some(clip => clip.transition !== undefined)) {
      const pairs = transitionPairs(track);
      for (const clip of track.clips) {
        if (clip.transition !== undefined && !validTransition(pairs.get(clip.id),clip.transition)) fail();
      }
    }
  }
  return timeline;
}

export function timelineDuration(timeline) {
  return timeline.tracks.reduce((end,track) =>
    track.clips.reduce((latest,clip) => Math.max(latest,clip.start+clip.length),end),0);
}

// The first row is the highest layer. Later clips in the same row take precedence.
export function compositionLayers(timeline) {
  const layers = {visual:[],audio:[]};
  for (const track of [...timeline.tracks].reverse()) {
    if (!track.visible) continue;
    for (const clip of track.clips) {
      if (!audio(track.type)) layers.visual.push(clip);
      if (!track.muted && (audio(track.type) || (clip.kind === 'video' && !clip.appearance?.muted && hasForwardAudio(clip)))) {
        layers.audio.push(clip);
      }
    }
  }
  return layers;
}

export function compositionAt(timeline,time,layers = compositionLayers(timeline),duration = timelineDuration(timeline)) {
  const at = time === duration ? Math.max(0,time-.000001) : time;
  return {visual:sampleClips(layers.visual,at),audio:sampleClips(layers.audio,at)};
}

function sampleClips(clips,at) {
  return clips.flatMap(clip => {
    const offset = at-clip.start;
    return offset >= 0 && offset < clip.length ? [{clip,offset,sourceTime:clipSourceTime(clip,offset)}] : [];
  });
}

const visualIndexes = new WeakMap();
export function createVisualSampler(timeline,layers,duration) {
  let lookup = visualIndexes.get(timeline);
  if (!lookup) {
    lookup = indexClipIntervals(layers.visual);
    visualIndexes.set(timeline,lookup);
  }
  return time => {
    const at = time === duration ? Math.max(0,time-.000001) : time;
    return sampleClips(lookup(at),at);
  };
}

export function enforceOverlap(clips,kind) {
  const edges = clips.flatMap(({start,length}) => [[start,1],[start+length,-1]]);
  edges.sort(([a,dA],[b,dB]) => a-b || dA-dB);
  let count = 0;
  for (const [,delta] of edges) {
    count += delta;
    if (count > 8) throw new Error('The timeline supports up to eight simultaneous ' + kind + ' sources.');
  }
}

function trimRange(clip,head,tail) {
  const {appearance,length} = clip;
  if (appearance?.photoMotion && appearance.photoMotion !== 'none') {
    const start = appearance.motionStart ?? 0;
    const end = appearance.motionEnd ?? 1;
    clip.appearance = {...appearance,motionStart:start+(end-start)*head/length,motionEnd:end-(end-start)*tail/length};
  }
  clip.start += head;
  trimSourceTime(clip,head,tail);
  if (clip.keyframes) clip.keyframeOffset = (clip.keyframeOffset ?? 0)+head;
  clip.length -= head+tail;
  return clip;
}

export function editTimeline(timeline,operation,project) {
  const next = structuredClone(timeline);
  const {type,trackId,clipId} = operation;
  const index = next.tracks.findIndex(track => track.id === trackId);
  const track = next.tracks[index];
  if (type === 'add-bookends') {
    const {intro,outro} = operation;
    if (typeof intro !== 'string' || typeof outro !== 'string' || intro.length > 80 || outro.length > 80 ||
        (!intro.trim() && !outro.trim())) throw new Error('Enter at least one title of up to 80 characters.');
    const start = intro.trim() ? bookendLength : 0;
    const end = timelineDuration(next)+start;
    if (start && next.tracks.some(row => row.locked && row.clips.length)) {
      throw new Error('Unlock occupied tracks before inserting an intro.');
    }
    if (start) for (const row of next.tracks) for (const clip of row.clips) clip.start += start;
    const card = (text,time,titleCard) => ({
      id:crypto.randomUUID(),kind:'text',text:text.trim(),start:time,length:bookendLength,sourceStart:0,rate:1,
      titleCard,appearance:{titleStyle:{position:'center',animation:'fade'}}
    });
    const clips = [];
    if (start) clips.push(card(intro,0,'lavender'));
    if (outro.trim()) clips.push(card(outro,end,'night'));
    next.tracks.unshift({id:crypto.randomUUID(),type:'text',name:'Title cards',locked:false,muted:false,visible:true,clips});
  } else if (type === 'add-collage') {
    const {assets,start,length} = operation;
    if (!Array.isArray(assets) || assets.length < 2 || assets.length > 4 ||
        new Set(assets).size !== assets.length || !finite(start) || start < 0 ||
        !finite(length) || length < 1 || length > 30 ||
        assets.some(id => !project.media.some(asset => asset.id === id && assetKind(asset) === 'photo'))) {
      throw new Error('Choose two to four different photos and a duration from 1 to 30 seconds.');
    }
    const points = assets.length === 2 ? [[-25,0],[25,0]] :
      [[-25,-25],[25,-25],assets.length === 3 ? [0,25] : [-25,25],[25,25]];
    const tracks = assets.map((mediaId,index) => {
      const [x,y] = points[index];
      return {id:crypto.randomUUID(),type:'overlay',name:'Collage '+(index+1),locked:false,muted:false,visible:true,
        clips:[{id:crypto.randomUUID(),kind:'photo',mediaId,start,length,sourceStart:0,rate:1,
          appearance:{fit:'cover'},transform:{x,y,scale:48},
          keyframes:{
            scale:[{time:0,value:42,easing:'ease-out'},{time:.7,value:48,easing:'linear'}],
            opacity:[{time:index*.1,value:0,easing:'ease-out'},{time:.5+index*.1,value:100,easing:'linear'}]
          }}]};
    });
    next.tracks.unshift(...tracks);
    const {visual} = compositionLayers(next);
    enforceOverlap(visual.filter(clip => clip.mediaId),'visual');
  } else if (type === 'add-track') {
    if (!Object.hasOwn(trackLabels,operation.kind)) throw new Error('Choose a supported track type.');
    next.tracks.unshift({id:crypto.randomUUID(),type:operation.kind,name:trackLabels[operation.kind],
      locked:false,muted:false,visible:true,clips:[]});
  } else if (!track) {
    throw new Error('Choose a timeline track.');
  } else if (type === 'track-state' && ['locked','muted','visible'].includes(operation.key)) {
    track[operation.key] = !track[operation.key];
  } else if (track.locked) {
    throw new Error('Unlock this track before editing it.');
  } else if (type === 'delete-track') {
    next.tracks.splice(index,1);
  } else if (type === 'reorder-track') {
    const destination = index+operation.step;
    if (Math.abs(operation.step) !== 1 || !next.tracks[destination] || next.tracks[destination].locked) return timeline;
    [next.tracks[index],next.tracks[destination]] = [next.tracks[destination],track];
  } else if (type === 'add-clip') {
    track.clips.push({...operation.clip,id:crypto.randomUUID()});
  } else {
    const clipIndex = track.clips.findIndex(clip => clip.id === clipId);
    const clip = track.clips[clipIndex];
    if (!clip) throw new Error('Choose a timeline clip.');
    if (type === 'delete-clip') {
      track.clips.splice(clipIndex,1);
    } else if (type === 'edit-text' && clip.kind === 'text') {
      clip.text = operation.text;
    } else if (type === 'move') {
      const target = next.tracks.find(row => row.id === operation.target);
      if (!target || target.locked || !trackAccepts(target.type,clip.kind)) throw new Error('Choose an unlocked, compatible track.');
      clip.start = operation.start;
      if (target !== track) {
        track.clips.splice(clipIndex,1);
        target.clips.push(clip);
      }
    } else if (type === 'trim') {
      const {head,tail} = operation;
      if (![head,tail].every(finite) || head < 0 || tail < 0 || clip.length-head-tail < minLength) {
        throw new Error('Leave at least 0.05 seconds in the clip.');
      }
      trimRange(clip,head,tail);
    } else if (type === 'split') {
      const offset = operation.time-clip.start;
      if (!finite(offset) || offset < minLength || clip.length-offset < minLength) throw new Error('Move the playhead inside the clip to split it.');
      const right = trimRange({...structuredClone(clip),id:crypto.randomUUID()},offset,0);
      trimRange(clip,0,clip.length-offset);
      track.clips.splice(clipIndex+1,0,right);
    } else if (type === 'remove-quiet-range') {
      const {from,to} = operation;
      if (!hasForwardAudio(clip) || ![from,to].every(finite) || from < 0 || to > clip.length ||
          to-from < minLength || clip.kind === 'photo' || clip.kind === 'text') {
        throw new Error('Choose a valid quiet interval on a forward, constant-speed clip.');
      }
      const keep = [];
      if (from >= minLength) keep.push(trimRange({...structuredClone(clip)},0,clip.length-from));
      if (clip.length-to >= minLength) keep.push(trimRange({...structuredClone(clip),id:keep.length ? crypto.randomUUID() : clip.id},to,0));
      track.clips.splice(clipIndex,1,...keep);
    } else if (type === 'clip-mask') {
      if (operation.values === undefined) delete clip.mask;
      else clip.mask = {...(clip.mask ?? defaultMask(operation.values.shape)),...operation.values};
    } else if (type === 'clip-reverse') {
      clip.reverse = operation.enabled;
    } else if (type === 'clip-speed') {
      setSpeedPoints(clip,operation.points);
    } else if (type === 'clip-grade' && visualTrack(clip.kind)) {
      if (operation.values === undefined) delete clip.grade;
      else clip.grade = structuredClone(operation.values);
    } else if (type === 'clip-motion-assist' && visualTrack(clip.kind)) {
      if (operation.values === undefined) delete clip.motionAssist;
      else clip.motionAssist = structuredClone(operation.values);
    } else if (type === 'clip-transition') {
      if (operation.values === undefined) delete clip.transition;
      else {
        if (!validTransition(transitionPairs(track).get(clip.id),operation.values)) {
          throw new Error('Choose a duration supported by the overlap with the preceding clip.');
        }
        clip.transition = {...operation.values};
      }
    } else if (['clip-transform','reset-transform','keyframe-set','keyframe-delete'].includes(type)) {
      editAnimation(clip,operation);
    } else {
      throw new Error('Unsupported timeline edit.');
    }
  }
  if (['add-clip','delete-clip','move','trim','split','remove-quiet-range'].includes(type)) reconcileTransitions(next);
  return validateTimeline(next,project);
}
