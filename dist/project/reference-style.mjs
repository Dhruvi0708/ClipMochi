export function referenceStyle({frames,scenes}) {
  if (!frames.length) throw new Error('The reference has no readable samples.');
  const byBrightness = frames.map(frame => frame.brightness).sort((a,b) => a-b);
  const middle = byBrightness[Math.floor(byBrightness.length/2)];
  const width = byBrightness.at(-1)-byBrightness[0];
  const intervals = scenes.map((time,index) => time-(scenes[index-1] ?? 0)).filter(time => time > .3);
  intervals.sort((a,b) => a-b);
  const pacing = intervals.length >= 2 ? Math.min(8,Math.max(1,intervals[Math.floor(intervals.length/2)])) : undefined;
  return {pacing,brightness:Math.round(85+middle*30),contrast:Math.round(92+width*18)};
}
