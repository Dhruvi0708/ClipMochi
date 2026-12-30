function sampleTransitions(frames) {
  if (frames.length < 5 || frames.some((frame,index) => index && frame.time-frames[index-1].time > .2)) return;
  const fades = [];
  for (let index = 1; index < frames.length-1; index++) {
    if (frames[index].dark < .85 || frames[index-1].dark >= .85) continue;
    let end = index;
    while (frames[end+1]?.dark >= .85) end++;
    const before = frames.slice(0,index).findLast(frame => frame.brightness >= .3);
    const after = frames.slice(end+1).find(frame => frame.brightness >= .3);
    if (before && after && after.time-before.time >= .24 && after.time-before.time <= .9) {
      fades.push({start:before.time,end:after.time});
    }
  }
  const cuts = frames.filter(frame => frame.motion?.residual > .22 && !fades.some(fade =>
    frame.time > fade.start && frame.time <= fade.end));
  const abrupt = cuts.filter((frame,index) => !index || frame.time-cuts[index-1].time >= .35).length;
  if (fades.length && fades.length >= abrupt) return {mode:'fade',count:fades.length,label:'fade through black'};
  if (abrupt >= 2) return {mode:'cut',count:abrupt,label:'straight cut'};
}

export function referenceStyle({frames,scenes}) {
  if (!frames.length) throw new Error('The reference has no readable samples.');
  const byBrightness = frames.map(frame => frame.brightness).sort((a,b) => a-b);
  const middle = byBrightness[Math.floor(byBrightness.length/2)];
  const width = byBrightness.at(-1)-byBrightness[0];
  const intervals = scenes.map((time,index) => time-(scenes[index-1] ?? 0)).filter(time => time > .3);
  intervals.sort((a,b) => a-b);
  const pacing = intervals.length >= 2 ? Math.min(8,Math.max(1,intervals[Math.floor(intervals.length/2)])) : undefined;
  const transition = sampleTransitions(frames);
  return {pacing,brightness:Math.round(85+middle*30),contrast:Math.round(92+width*18),...(transition && {transition})};
}
