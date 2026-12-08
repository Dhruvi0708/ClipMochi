import {energyAt} from './emotion-curve.mjs';
import {shotRate} from './shot-timing.mjs';

export const alternateCuts = {
  cinematic:{label:'Cinematic',style:'cinematic',prompt:'best highlights',ratio:'wide'},
  energetic:{label:'Energetic highlights',style:'energetic',prompt:'quick highlights',ratio:'wide'},
  vertical:{label:'Vertical short',style:'energetic',prompt:'quick highlights, 20 seconds',ratio:'tall'}
};

export function draftShot(item,length) {
  const [sceneStart,sceneEnd] = item.scene ?? [0,item.duration];
  const duration = Math.min(length,item.duration,Math.max(.15,sceneEnd-sceneStart));
  const start = item.isPhoto ? 0 : Math.max(0,Math.min(item.duration-duration,
    Math.max(sceneStart,Math.min((item.highlight ?? 0)-duration/2,sceneEnd-duration))));
  return {id:item.id,start,length:duration,caption:''};
}

function activity(item) {
  return item.isPhoto ? 0 : item.activity ?? .5;
}

function curveOrder(sequence,points) {
  if (!points || Math.max(...points)-Math.min(...points) < 1) return sequence;
  const sorted = [...sequence].sort((a,b) => activity(a)-activity(b));
  if (!sorted.length || activity(sorted.at(-1))-activity(sorted[0]) < .01) return sequence;
  const slots = sequence.map((_,index) => ({index,energy:energyAt(points,(index+.5)/sequence.length)}));
  slots.sort((a,b) => a.energy-b.energy);
  const order = [];
  slots.forEach(({index},rank) => { order[index] = sorted[rank]; });
  return order;
}

export function paceLengths(count,seconds,points,target = Infinity) {
  const lengths = Array.from({length:count},(_,index) => points ?
    seconds*(1.45-.85*energyAt(points,(index+.5)/count)) : seconds);
  const total = lengths.reduce((sum,length) => sum+length,0);
  const factor = Math.min(1,target/total);
  return lengths.map(length => Math.max(.15,length*factor));
}

export function roughPlan(media,{prompt,seconds,points}) {
  const direction = prompt.toLowerCase();
  const length = /quick|short|fast/.test(direction) ? 1.75 : /slow|gentle/.test(direction) ? 5 : seconds;
  let sequence = [...media].sort((a,b) => a.file.lastModified - b.file.lastModified);
  const highlights = /brightest|best|highlights/.test(direction);
  if (highlights) {
    const count = Math.max(1,Math.ceil(sequence.length*.7));
    const best = new Set([...sequence].sort((a,b) => (b.score ?? 0)-(a.score ?? 0)).slice(0,count));
    sequence = sequence.filter(item => item.pinned || best.has(item));
  }
  const ordered = curveOrder(sequence,points);
  const curveOrdered = sequence !== ordered;
  sequence = [...ordered];
  const photoOrder = direction.match(/photos? (?:go )?(first|last)/);
  if (photoOrder) {
    const sign = photoOrder[1] === 'first' ? -1 : 1;
    sequence.sort((a,b) => sign*(Number(a.isPhoto)-Number(b.isPhoto)));
  }
  const match = direction.match(/(\d+)\s*(?:seconds?|secs?)\b/);
  const lengths = paceLengths(sequence.length,length,points,match ? Number(match[1]) : Infinity);
  return sequence.map((item,index) => {
    const reasons = [item.pinned ? 'Kept because it was starred.' : highlights ?
      'Selected for the highlights cut using sampled brightness and detail.' : 'Included from the media library.'];
    if (curveOrdered) reasons.push('Ordered by sampled frame changes to fit the curve.');
    if (photoOrder) reasons.push('Photos placed ' + photoOrder[1] + ' by your direction.');
    if (points) reasons.push('Pacing follows the curve.');
    return {...draftShot(item,lengths[index]),decision:reasons.join(' ')};
  });
}

export function replacementOptions(shot,media,shots,energy) {
  const current = media.find(item => item.id === shot.id);
  if (current?.pinned) return [];
  const used = new Set(shots.map(entry => entry.id));
  return media.filter(item => item.id !== shot.id && item.duration >= shot.length*(item.isPhoto ? 1 : shotRate(shot)))
    .sort((a,b) => Number(used.has(a.id))-Number(used.has(b.id)) ||
      (energy === undefined ? Number(current?.isPhoto === b.isPhoto)-Number(current?.isPhoto === a.isPhoto) :
        Math.abs(activity(a)-energy)-Math.abs(activity(b)-energy)) ||
      (b.score ?? 0)-(a.score ?? 0)).slice(0,3);
}

export function replaceShotSource(shot,item) {
  const rate = item.isPhoto ? 1 : shotRate(shot);
  const required = shot.length*rate;
  const sceneLength = item.scene ? item.scene[1]-item.scene[0] : item.duration;
  const source = draftShot(required > sceneLength ? {...item,scene:undefined} : item,required);
  return {...shot,id:source.id,start:source.start,rate,photoMotion:item.isPhoto ? shot.photoMotion : undefined,
    decision:'Replaced this shot while retaining its timeline length.'};
}
