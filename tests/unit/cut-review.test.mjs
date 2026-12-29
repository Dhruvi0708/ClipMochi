import {expect,it} from 'vitest';
import {reviewCut} from '../../dist/project/cut-review.mjs';
import {clipGainAt} from '../../dist/multitrack-audio.mjs';

it('flags measured peaks and overlapping music, respecting locks and mute',() => {
  const music = {id:'bed',kind:'music',start:0,length:3,transform:{volume:80}};
  const narration = {id:'voice',kind:'narration',start:1,length:1};
  const bed = {id:'music-track',type:'music',visible:true,clips:[music]};
  const voice = {id:'voice-track',type:'narration',visible:true,clips:[narration]};
  const levels = {music:1,narration:1};
  const audio = {levels,nameFor:clip => clip.id,profileFor:clip =>
    clip === music ? {rms:.4,peak:.85} : {rms:.1,peak:1,peakTime:.25}};
  const review = () => reviewCut({tracks:[bed,voice]},[],[],() => undefined,audio);
  expect(review()).toEqual([
    expect.objectContaining({time:1.5,operation:{type:'clip-transform',trackId:'music-track',clipId:'bed',local:0,values:{volume:12}}}),
    expect.objectContaining({time:1.25,text:expect.stringContaining('full scale')})
  ]);
  bed.locked = true;
  expect(review()[0].operation).toBeUndefined();
  voice.muted = true;
  expect(review()).toEqual([]);
});

it('applies emotion to music using cut time and leaves narration unchanged',() => {
  const levels = {music:.8,narration:1,duration:10,emotion:[0,100]};
  expect(clipGainAt({kind:'music',start:4,length:2},1,levels)).toBeCloseTo(.66);
  expect(clipGainAt({kind:'narration',start:4,length:2},1,levels)).toBe(1);
});
