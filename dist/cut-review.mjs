import {shotAudioLevel} from './shot-audio.mjs';
import {shotRate,sourceTime} from './shot-timing.mjs';

export function reviseCut(input,shots,assets,shotLimit = .15) {
  const command = input.trim().toLowerCase();
  if (!shots.length) throw new Error('Make a rough cut first.');
  const next = shots.map(shot => ({...shot}));
  const namedShot = command.match(/^(?:remove|delete|drop)\s+(?:shot|clip)\s+(\d+)[.!]?$/i);
  if (namedShot) {
    const index = Number(namedShot[1])-1;
    if (!next[index]) throw new Error('That shot is outside the timeline.');
    if (assets.get(next[index].id)?.pinned) throw new Error('Unstar that media before removing it with a command.');
    next.splice(index,1);
    return {shots:next,description:'Removed shot ' + (index+1) + '.'};
  }
  const move = command.match(/^move\s+(?:shot|clip)\s+(\d+)\s+(?:to\s+)?(?:the\s+)?(first|last|beginning|end)[.!]?$/i);
  if (move) {
    const index = Number(move[1])-1;
    if (!next[index]) throw new Error('That shot is outside the timeline.');
    const [shot] = next.splice(index,1);
    const first = /first|beginning/.test(move[2]);
    next.splice(first ? 0 : next.length,0,shot);
    return {shots:next,description:'Moved shot ' + (index+1) + (first ? ' to the beginning.' : ' to the end.')};
  }
  const photos = command.match(/^(?:put|move)\s+(?:the\s+)?photos?\s+(?:at\s+the\s+)?(first|last|beginning|end)[.!]?$/i);
  if (photos) {
    const first = /first|beginning/.test(photos[1]);
    next.sort((a,b) => (Number(assets.get(a.id)?.isPhoto)-Number(assets.get(b.id)?.isPhoto))*(first ? -1 : 1));
    return {shots:next,description:first ? 'Moved photos to the beginning.' : 'Moved photos to the end.'};
  }
  const shorter = command.match(/^(?:shorten|trim|make)\s+(?:(?:it|the film|the cut)\s+)?(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)[.!]?$/i);
  if (shorter) {
    const target = Number(shorter[1]);
    const duration = next.reduce((total,shot) => total+shot.length,0);
    const minimum = next.reduce((total,shot) => total+Math.min(shot.length,shotLimit),0);
    if (target >= duration) throw new Error('The cut is already shorter than that target.');
    if (target < minimum) throw new Error('That target is too short for every shot. Remove some shots first.');
    const fraction = (target-minimum)/(duration-minimum);
    for (const shot of next) {
      const floor = Math.min(shot.length,shotLimit);
      shot.length = floor + (shot.length-floor)*fraction;
    }
    return {shots:next,description:'Shortened the current cut to ' + target + ' seconds.'};
  }
  throw new Error('Try “move shot 3 first,” “remove shot 2,” “put photos last,” or “shorten to 10 seconds.”');
}

export function reviewCut(shots,captions,{clipVolume,musicVolume,withMusic,assets}) {
  const notes = [];
  let duration = 0;
  for (const [index,shot] of shots.entries()) {
    duration += shot.length;
    if (shot.length < .35) notes.push('Shot ' + (index+1) + ' is under 0.35 seconds.');
    const previous = shots[index-1];
    if (previous?.id === shot.id && !assets.get(shot.id)?.isPhoto) {
      const overlap = Math.min(sourceTime(shot,shot.length),sourceTime(previous,previous.length))-Math.max(shot.start,previous.start);
      if (overlap > Math.min(shot.length*shotRate(shot),previous.length*shotRate(previous))*.55) {
        notes.push('Shots ' + index + ' and ' + (index+1) + ' repeat much of the same footage.');
      }
    }
  }
  const cues = captions.filter(cue => cue.text.trim()).sort((a,b) => a.start-b.start);
  let last = 0;
  let overlaps = 0;
  let outside = 0;
  let fast = 0;
  for (const cue of cues) {
    if (cue.start < last) overlaps++;
    if (cue.end > duration+.01) outside++;
    if (cue.text.trim().length/(cue.end-cue.start) > 23) fast++;
    last = Math.max(last,cue.end);
  }
  if (overlaps) notes.push(overlaps + ' subtitle cue(s) overlap. Check that the text is easy to read.');
  if (outside) notes.push(outside + ' subtitle cue(s) extend beyond the end of the cut.');
  if (fast) notes.push(fast + ' subtitle cue(s) display more than 23 characters per second.');
  if (withMusic && shots.some(shot =>
    !assets.get(shot.id)?.isPhoto && clipVolume*shotAudioLevel(shot) + musicVolume > 125)) {
    notes.push('Clip audio and music are both set high. Preview the mix and lower either track if the sound distorts.');
  }
  return notes;
}
