import {sourceDistance} from './clip-source-time.mjs';

export function reviewCut(timeline,media,captions,analysisFor) {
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
  return issues.slice(0,40);
}
