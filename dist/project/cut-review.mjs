import {hasForwardAudio,sourceDistance} from './clip-source-time.mjs';
import {clipGainAt} from '../multitrack-audio.mjs';
import {baseValue} from './clip-animation.mjs';

export function reviewCut(timeline,media,captions,analysisFor,audioReview) {
  const issues = [];
  const seen = new Set();
  const assets = new Map(media.map(asset => [asset.id,asset]));
  for (const track of timeline.tracks) {
    if (!track.visible || !['photo','video'].includes(track.type)) continue;
    for (const clip of [...track.clips].sort((a,b) => a.start-b.start)) {
      const name = assets.get(clip.mediaId)?.label || assets.get(clip.mediaId)?.file?.name || 'Clip';
      const key = JSON.stringify([clip.mediaId,clip.sourceStart,clip.length,clip.rate,clip.reverse,clip.speedCurve]);
      const first = !seen.has(key);
      seen.add(key);
      const selection = {trackId:track.id,clipId:clip.id};
      const warn = (text,operation,offset = clip.length/2) => issues.push({text:name+' · '+text,time:clip.start+offset,
        operation:!track.locked && operation ? {...selection,...operation} : undefined});
      if (!first) warn('This source range appears more than once. Review whether the repetition is intentional.',{type:'delete-clip'});
      if (clip.length < .25) warn('This shot is shorter than a quarter second and may be hard to read.',{type:'delete-clip'});
      else if (clip.length > 12) warn('This shot lasts more than 12 seconds. Review the pacing near the midpoint.',
        {type:'split',time:clip.start+clip.length/2});
      const analysis = analysisFor(assets.get(clip.mediaId));
      const samples = analysis?.frames.filter(frame => clip.kind === 'photo' ||
        frame.time >= clip.sourceStart && frame.time <= clip.sourceStart+sourceDistance(clip,clip.length));
      if (!samples?.length) continue;
      const dark = samples.filter(frame => frame.dark > .55).length > samples.length/2;
      const bright = samples.filter(frame => frame.bright > .55).length > samples.length/2;
      if (dark || bright) warn(dark ? 'Most sampled frames are very dark.' : 'Most sampled frames are very bright.',
        {type:'clip-grade',values:{...clip.grade,exposure:dark ? .35 : -.35}});
      if (samples.filter(frame => frame.detail < .004).length > samples.length/2) {
        warn('Samples have low edge detail. Check whether the softness is intentional.');
      }
      const focus = samples.filter(frame => frame.focus);
      if (focus.length && focus.filter(frame => frame.focus.some(value => Math.abs(value-.5) > .28)).length > focus.length/2) {
        warn('Estimated visual focus is near the frame edge in most samples. Check the framing in preview.');
      }
      if (samples.filter(frame => frame.motion?.confidence > .22 && frame.motion.residual < .2 &&
          Math.hypot(frame.motion.x,frame.motion.y) > .045).length > samples.length/3) {
        warn('Several samples show global movement. Check the clip before applying stabilization.');
      }
    }
  }
  for (const cue of captions) {
    if (cue.text.length > 60 || cue.text.length/(cue.end-cue.start) > 22) {
      issues.push({text:'A caption may be difficult to read at this duration.',time:cue.start});
    }
  }
  return [...issues,...(audioReview ? reviewAudio(timeline,audioReview) : [])].slice(0,40);
}

function reviewAudio(timeline,{profileFor,levels,nameFor}) {
  const issues = [];
  const scanned = [];
  for (const track of timeline.tracks) {
    if (!track.visible || track.muted) continue;
    for (const clip of track.clips) {
      if (!['video','music','narration'].includes(clip.kind) || !hasForwardAudio(clip) || clip.appearance?.muted ||
          !levels[clip.kind === 'video' ? 'clip' : clip.kind]) continue;
      const profile = profileFor(clip);
      if (profile) scanned.push({clip,track,profile});
    }
  }
  const voices = scanned.filter(({clip}) => clip.kind === 'narration');
  const ducking = levels.duck ? voices.map(({clip}) => ({start:clip.start,playLength:clip.length})) : [];
  for (const {clip,track,profile} of scanned) {
    const name = nameFor(clip);
    if (profile.peak >= .99) {
      issues.push({text:name+' · Source audio peaks near full scale. Listen for possible distortion.',
        time:clip.start+profile.peakTime});
    }
    if (clip.kind !== 'music' || profile.rms < .004) continue;
    for (const voice of voices) {
      const start = Math.max(clip.start,voice.clip.start);
      const end = Math.min(clip.start+clip.length,voice.clip.start+voice.clip.length);
      if (end-start < .25 || voice.profile.rms < .004) continue;
      const time = (start+end)/2;
      const music = profile.rms*clipGainAt(clip,time-clip.start,levels,ducking);
      const speech = voice.profile.rms*clipGainAt(voice.clip,time-voice.clip.start,levels);
      if (speech <= 0 || music < speech) continue;
      const volume = Math.floor(baseValue(clip,'volume')*speech*.5/music);
      issues.push({text:name+' · Scanned levels suggest the music may compete with overlapping narration.',
        time,operation:!track.locked && !clip.keyframes?.volume?.length ?
          {type:'clip-transform',trackId:track.id,clipId:clip.id,values:{volume},local:0} : undefined});
      break;
    }
  }
  return issues;
}
