import {describe,expect,it} from 'vitest';
import {animatedValue,editAnimation,visibleKeys} from '../../dist/project/clip-animation.mjs';
import {compositionAt,editTimeline,enforceOverlap} from '../../dist/project/multitrack.mjs';
import {readSnapshot} from '../../dist/project/schema.mjs';
import {clipGainAt} from '../../dist/multitrack-audio.mjs';

const keys = easing => [{time:0,value:0,easing},{time:4,value:100,easing:'linear'}];
const photo = {id:'clip',kind:'photo',mediaId:'source',start:0,length:4,sourceStart:0,rate:1,
  keyframes:{x:keys('ease-in-out')}};
const project = () => ({schemaVersion:2,values:['Clip','','memory','wide'],shots:[],
  media:[{id:'source',file:new File(['photo'],'source.png',{type:'image/png'}),duration:10,isPhoto:true}],
  timeline:{enabled:true,customized:true,tracks:[{id:'photo',name:'Photo',type:'photo',visible:true,muted:false,
    locked:false,clips:[structuredClone(photo)]}]}});

describe('clip animation and composition',() => {
  it.each([['linear',25],['ease-in',6.25],['ease-out',43.75],['ease-in-out',15.625],['hold',0]])(
    'uses %s on the outgoing segment', (easing,expected) => {
      const clip = {keyframes:{opacity:keys(easing)}};
      expect(animatedValue(clip,'opacity',1)).toBe(expected);
      expect(animatedValue(clip,'opacity',4)).toBe(100);
    });

  it('retains the exact eased curve after head trimming and splits into independently editable clips',() => {
    const original = project();
    const reference = original.timeline.tracks[0].clips[0];
    const operation = {trackId:'photo',clipId:'clip'};
    let timeline = editTimeline(original.timeline,{...operation,type:'trim',head:.5,tail:0},original);
    timeline = editTimeline(timeline,{...operation,type:'split',time:2.5},original);
    const [left,right] = timeline.tracks[0].clips;
    expect(animatedValue(left,'x',1)).toBe(animatedValue(reference,'x',1.5));
    expect(animatedValue(right,'x',.5)).toBe(animatedValue(reference,'x',3));
    expect(visibleKeys(right,'x').map(key => key.local)).toEqual([1.5]);
    const updated = editTimeline(timeline,{trackId:'photo',clipId:right.id,type:'keyframe-set',
      property:'x',local:1,value:40,easing:'hold'},original);
    expect(updated.tracks[0].clips[0].keyframes.x).toHaveLength(2);
    expect(updated.tracks[0].clips[1].keyframes.x).toHaveLength(3);
  });

  it('migrates schema 2 and validates sorted keyframe data and finite transforms',() => {
    const previous = project();
    delete previous.timeline.tracks[0].clips[0].keyframes;
    const migrated = readSnapshot(previous);
    expect(migrated.schemaVersion).toBe(4);
    expect(animatedValue(migrated.timeline.tracks[0].clips[0],'opacity',0)).toBe(100);
    expect(previous.schemaVersion).toBe(2);
    const invalid = project();
    invalid.timeline.tracks[0].clips[0].keyframes.x.reverse();
    expect(() => readSnapshot(invalid)).toThrow(/invalid tracks/);
  });

  it('moves and deletes keys and edits animated values at an exact clip timestamp',() => {
    const clip = structuredClone(photo);
    editAnimation(clip,{type:'keyframe-set',property:'x',local:3,value:80,previous:4,easing:'hold'});
    editAnimation(clip,{type:'clip-transform',values:{x:26,y:-15},local:1});
    expect(animatedValue(clip,'x',1)).toBe(26);
    expect(animatedValue(clip,'y',2)).toBe(-15);
    editAnimation(clip,{type:'keyframe-delete',property:'x',previous:1});
    expect(clip.keyframes.x.map(key => key.time)).toEqual([0,3]);
  });

  it('plans overlapping source times and enforces the same limit at adjacent range boundaries',() => {
    const older = {...photo,start:0,sourceStart:4,rate:2};
    const newer = {...photo,start:1,sourceStart:6,rate:.5};
    const timeline = {tracks:[{type:'video',visible:true,clips:[newer]},{type:'photo',visible:true,clips:[older]}]};
    expect(compositionAt(timeline,2).visual.map(sample => sample.sourceTime)).toEqual([8,6.5]);
    expect(() => enforceOverlap([...Array(8).fill(older),{...newer,start:4}],'visual')).not.toThrow();
    expect(() => enforceOverlap([...Array(8).fill(older),newer],'visual')).toThrow(/eight/);
  });

  it('computes fades, animated gain and narration ducking from clip-local time',() => {
    const clip = {kind:'music',start:2,length:4,keyframes:{volume:keys('linear')}};
    const levels = {music:.8,fade:true};
    expect(clipGainAt(clip,0,levels)).toBe(0);
    expect(clipGainAt(clip,2,levels)).toBeCloseTo(.4);
    expect(clipGainAt(clip,2,levels,[{start:3,playLength:2}])).toBeCloseTo(.128);
  });
});
