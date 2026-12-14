import {expect,it} from 'vitest';
import {activeSpeedPoints,clipSourceTime,setSpeedPoints,sourceDistance,speedPresets} from '../../dist/project/clip-source-time.mjs';
import {defaultMask,featherBands,maskGeometry} from '../../dist/project/clip-mask.mjs';
import {compositionAt,editTimeline} from '../../dist/project/multitrack.mjs';
import {animatedValue} from '../../dist/project/clip-animation.mjs';
import {createBackup,readBackup} from '../../dist/project/backup.mjs';
import {readSnapshot} from '../../dist/project/schema.mjs';

function project() {
  return {schemaVersion:3,values:['Film','','memory','wide'],shots:[],
    media:[{id:'source',file:new File(['generated video'],'test.webm',{type:'video/webm'}),duration:8}],
    timeline:{enabled:true,customized:true,tracks:[{id:'primary',name:'Video',type:'video',visible:true,locked:false,muted:false,
      clips:[{id:'clip',kind:'video',mediaId:'source',start:0,length:4,sourceStart:2,rate:1}]}]}};
}
const firstClip = timeline => timeline.tracks[0].clips[0];
const edit = (snapshot,operation) => editTimeline(snapshot.timeline,{trackId:'primary',clipId:'clip',...operation},snapshot);

it('opens constant-speed schema 3 projects with their original mapping and audio',() => {
  const original = project();
  const migrated = readSnapshot(original);
  expect(migrated.schemaVersion).toBe(4);
  expect(original.schemaVersion).toBe(3);
  expect(compositionAt(migrated.timeline,1.5).audio[0].sourceTime).toBe(3.5);
  expect(firstClip(migrated.timeline).speedCurve).toBeUndefined();
});

it('maps reversed clips from their high source edge and trims and splits without negative times',() => {
  const snapshot = project();
  snapshot.timeline = edit(snapshot,{type:'clip-reverse',enabled:true});
  expect(clipSourceTime(firstClip(snapshot.timeline),0)).toBe(6);
  expect(compositionAt(snapshot.timeline,1.5).audio).toEqual([]);
  snapshot.timeline = edit(snapshot,{type:'trim',head:1,tail:.5});
  const clip = firstClip(snapshot.timeline);
  expect([clipSourceTime(clip,0),clipSourceTime(clip,2.5)]).toEqual([5,2.5]);
  snapshot.timeline = edit(snapshot,{type:'split',time:2});
  const [left,right] = snapshot.timeline.tracks[0].clips;
  expect(clipSourceTime(left,left.length)).toBe(clipSourceTime(right,0));
  expect(clipSourceTime(right,100)).toBe(2.5);
});

it('integrates a custom speed ramp and resizes the clip while preserving source bounds',() => {
  const snapshot = project();
  const clip = firstClip(snapshot.timeline);
  setSpeedPoints(clip,[[0,.5],[1,2]]);
  expect(clip.length).toBeCloseTo(3.2);
  expect(clipSourceTime(clip,1.6)).toBeCloseTo(3.4);
  expect(sourceDistance(clip,clip.length)).toBeCloseTo(4);
  expect(compositionAt(snapshot.timeline,1.6).audio).toHaveLength(0);
  expect(() => setSpeedPoints(clip,[[0,.5],[.5,5],[1,1]])).toThrow(/ordered points/);
  expect(() => setSpeedPoints(clip,[[0,1],[0,2],[1,1]])).toThrow(/ordered points/);
  expect(() => readSnapshot({...snapshot,media:[{...snapshot.media[0],duration:5}]})).toThrow(/invalid tracks/);
  setSpeedPoints(clip);
  expect(clip.length).toBeCloseTo(4);
  expect(firstClip(snapshot.timeline).speedCurve).toBeUndefined();
});

it('keeps sample and keyframe times aligned across a reversed ramp trim and split',() => {
  const snapshot = project();
  snapshot.timeline = edit(snapshot,{type:'clip-speed',points:speedPresets['fast-slow-fast']});
  snapshot.timeline = edit(snapshot,{type:'clip-reverse',enabled:true});
  snapshot.timeline = edit(snapshot,{type:'keyframe-set',property:'opacity',local:0,value:100,easing:'ease-in'});
  snapshot.timeline = edit(snapshot,{type:'keyframe-set',property:'opacity',local:2,value:30,easing:'hold'});
  const original = firstClip(snapshot.timeline);
  snapshot.timeline = edit(snapshot,{type:'trim',head:.4,tail:.3});
  snapshot.timeline = edit(snapshot,{type:'split',time:1.4});
  const [,right] = snapshot.timeline.tracks[0].clips;
  expect(clipSourceTime(right,.2)).toBeCloseTo(clipSourceTime(original,1.6));
  expect(animatedValue(right,'opacity',.2)).toBeCloseTo(animatedValue(original,'opacity',1.6));
  expect(activeSpeedPoints(right).map(point => point[0]).at(-1)).toBe(1);
});

it('uses clip-frame coordinates for both masks and a linear inward alpha falloff',() => {
  const mask = {...defaultMask('ellipse'),x:10,y:-10,width:50,height:60,rotation:90,feather:25};
  const geometry = maskGeometry(mask,200,100);
  expect(geometry).toEqual({x:120,y:40,width:100,height:60,rotation:Math.PI/2,feather:15});
  const bands = featherBands(geometry);
  let alpha = 0;
  for (const [index,band] of bands.entries()) {
    alpha += band.alpha*(1-alpha);
    expect(alpha).toBeCloseTo((index+1)/bands.length);
  }
  expect(featherBands({...geometry,feather:0})).toEqual([{width:100,height:60,alpha:1}]);
});

it('round-trips masks, reverse, speed ramps and a named version without changing the media bytes',async () => {
  const snapshot = project();
  const baseline = structuredClone(snapshot);
  snapshot.timeline = edit(snapshot,{type:'clip-mask',values:{shape:'rectangle',feather:25}});
  snapshot.timeline = edit(snapshot,{type:'clip-reverse',enabled:true});
  snapshot.timeline = edit(snapshot,{type:'clip-speed',points:speedPresets['slow-fast-slow']});
  const backup = await readBackup(createBackup({project:snapshot,versions:[{snapshot:baseline,label:'Original',createdAt:1}]}));
  expect(firstClip(backup.project.timeline)).toEqual(firstClip(snapshot.timeline));
  expect(firstClip(backup.versions[0].snapshot.timeline).mask).toBeUndefined();
  expect(await backup.project.media[0].file.text()).toBe('generated video');
  expect(() => edit(snapshot,{type:'clip-mask',values:{width:-10}})).toThrow(/invalid tracks/);
});
