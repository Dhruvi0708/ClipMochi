import {mediaName} from './media-library.mjs';
import {shotRate} from './shot-timing.mjs';
import {normalizeCurve} from './emotion-curve.mjs';

const shotSettings = ['fit','flip','rotation','frameScale','frameX','frameY','brightness','contrast','saturation',
  'effect','photoMotion','motionStart','motionEnd','titleStyle','volume','muted'];
const textStyleKeys = ['font','size','color','position','animation','background'];

function styleValues(style) {
  return textStyleKeys.map(key => style?.[key] ?? null);
}

function snapshotShots(snapshot) {
  const media = new Map(snapshot.media.map(item => [item.id,item]));
  return snapshot.shots.map(shot => {
    const asset = media.get(shot.id);
    return {
      name:asset ? mediaName(asset) : 'Unavailable media',
      timing:[shot.id,shot.start,shot.length,shotRate(shot)],
      settings:JSON.stringify(shotSettings.map(key => key === 'titleStyle' ? styleValues(shot[key]) : shot[key] ?? null)),
      caption:shot.caption || ''
    };
  });
}

function describeShot(shot) {
  if (!shot) return 'No shot';
  const [,start,length,rate] = shot.timing;
  return shot.name + ' · ' + length.toFixed(2) + ' s from ' + start.toFixed(2) + ' s' +
    (rate !== 1 ? ' · ' + rate + '×' : '');
}

export function compareCuts(before,after) {
  const left = snapshotShots(before);
  const right = snapshotShots(after);
  const seconds = entries => entries.reduce((sum,shot) => sum+shot.timing[2],0).toFixed(2);
  const notes = [];
  const tracks = snapshot => snapshot.timeline?.customized ? snapshot.timeline : null;
  if (JSON.stringify(tracks(before)) !== JSON.stringify(tracks(after))) notes.push('Multitrack layout or settings changed.');
  if (left.length !== right.length || seconds(left) !== seconds(right)) {
    notes.push(left.length + ' → ' + right.length + ' shots · ' + seconds(left) + ' → ' + seconds(right) + ' s');
  }
  const captions = snapshot => (snapshot.captions ?? []).map(({start,end,text}) => [start,end,text]);
  if (JSON.stringify(captions(before)) !== JSON.stringify(captions(after))) notes.push('Subtitle text or timing changed.');
  if (JSON.stringify(styleValues(before.subtitleStyle)) !== JSON.stringify(styleValues(after.subtitleStyle))) {
    notes.push('Subtitle styling changed.');
  }
  if (before.values[2] !== after.values[2] || before.values[3] !== after.values[3]) notes.push('Film style or aspect ratio changed.');
  if (JSON.stringify(normalizeCurve(before.emotionCurve)) !== JSON.stringify(normalizeCurve(after.emotionCurve))) {
    notes.push('Emotion Curve settings changed.');
  }
  if ([...new Set([...Object.keys(before.output ?? {}),...Object.keys(after.output ?? {})])]
    .some(key => before.output?.[key] !== after.output?.[key])) notes.push('Output or audio mix settings changed.');
  const rows = [];
  for (let index = 0; index < Math.max(left.length,right.length); index++) {
    const a = left[index];
    const b = right[index];
    const timing = JSON.stringify(a?.timing) !== JSON.stringify(b?.timing);
    if (!timing && a.name === b.name && a.settings === b.settings && a.caption === b.caption) continue;
    const changes = [];
    if (a?.caption !== b?.caption && a && b) changes.push('On-screen text changed.');
    if (a?.settings !== b?.settings && a && b) changes.push('Shot appearance or audio settings changed.');
    rows.push({index:index+1,before:describeShot(a),after:describeShot(b),changes});
  }
  return {notes,rows};
}
