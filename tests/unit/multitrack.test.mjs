import {describe,expect,it} from 'vitest';
import {compositionAt,compositionLayers,createVisualSampler,editTimeline,timelineDuration} from '../../dist/project/multitrack.mjs';
import {readSnapshot} from '../../dist/project/schema.mjs';
import {createBackup,readBackup} from '../../dist/project/backup.mjs';
import {createProjectRecovery} from '../../dist/project/project-recovery.mjs';
import {createEditorHistory} from '../../dist/project/editor-history.mjs';
import {waveDuration} from '../../dist/project/wave-duration.mjs';
import {configuredTransitions,transitionProgress} from '../../dist/project/clip-transition.mjs';

function legacy() {
  return {
    schemaVersion:1,values:['Film','','memory','wide'],
    media:[{id:'video',file:new File(['original'],'clip.mp4',{type:'video/mp4'}),duration:10}],
    shots:[{id:'video',start:1,length:2,rate:2},{id:'video',start:0,length:2}]
  };
}

function edit(project,operation) {
  return editTimeline(project.timeline,operation,project);
}

describe('multitrack project',() => {
  it('indexes long cuts without changing layer order, source times or endpoint sampling',() => {
    const clips = Array.from({length:200},(_,index) => ({
      id:'source-'+index,kind:'photo',start:index*.75,length:1,sourceStart:0,rate:1
    })).reverse();
    const timeline = {tracks:[{type:'video',visible:true,clips:[...clips,
      {id:'long',kind:'photo',start:0,length:180,sourceStart:0,rate:1}]}]};
    const layers = compositionLayers(timeline);
    const duration = timelineDuration(timeline);
    const sample = createVisualSampler(timeline,layers,duration);
    for (const time of [0,.75,1,34.8,100.25,150,180,181]) {
      expect(sample(time)).toEqual(compositionAt(timeline,time,layers,duration).visual);
    }
  });
  it('uses real overlap for transitions and invalidates them when the handle moves',() => {
    const project = readSnapshot(legacy());
    const [track] = project.timeline.tracks;
    const [outgoing,incoming] = track.clips;
    const selection = {trackId:track.id,clipId:incoming.id};
    const operation = {...selection,type:'clip-transition',values:{
      from:outgoing.id,kind:'dissolve',duration:.5,easing:'smooth',direction:'left',audio:true
    }};
    expect(() => edit(project,operation)).toThrow(/overlap/);
    project.timeline = edit(project,{...selection,type:'move',target:track.id,start:1.25});
    expect(() => edit(project,{...operation,values:{...operation.values,duration:1}})).toThrow(/overlap/);
    project.timeline = edit(project,operation);
    const [pair] = configuredTransitions(project.timeline);
    expect([pair.start,pair.end]).toEqual([1.5,2]);
    expect([1,1.625,1.75,2].map(time => transitionProgress(pair,time))).toEqual([0,.15625,.5,1]);
    expect(compositionAt(project.timeline,1.75).visual.map(sample => sample.sourceTime)).toEqual([4.5,.5]);
    project.timeline = edit(project,{...selection,type:'move',target:track.id,start:2});
    expect(configuredTransitions(project.timeline)).toEqual([]);
  });
  it('migrates a legacy cut with deterministic IDs, source time and an untouched original',() => {
    const original = legacy();
    const migrated = readSnapshot(original);
    const [first,second] = migrated.timeline.tracks[0].clips;
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.timeline.enabled).toBe(false);
    expect([first.start,second.start]).toEqual([0,2]);
    expect(compositionAt(migrated.timeline,.5).visual[0].sourceTime).toBe(2);
    expect(readSnapshot(original).timeline.tracks[0].clips[0].id).toBe(first.id);
    expect(original.timeline).toBeUndefined();
    expect(migrated.media[0].file).toBe(original.media[0].file);
  });

  it('creates, moves, orders and deletes tracks with overlapping clip positions',() => {
    const project = readSnapshot(legacy());
    project.timeline = edit(project,{type:'add-track',kind:'video'});
    const [top,base] = project.timeline.tracks;
    const [first,second] = base.clips;
    project.timeline = edit(project,{type:'move',trackId:base.id,clipId:second.id,target:top.id,start:1});
    expect(timelineDuration(project.timeline)).toBe(3);
    expect(compositionAt(project.timeline,1.5).visual.map(({clip}) => clip.id)).toEqual([first.id,second.id]);
    project.timeline = edit(project,{type:'reorder-track',trackId:base.id,step:-1});
    expect(compositionAt(project.timeline,1.5).visual.map(({clip}) => clip.id)).toEqual([second.id,first.id]);
    project.timeline = edit(project,{type:'delete-track',trackId:top.id});
    expect(project.timeline.tracks).toHaveLength(1);
    expect(timelineDuration(project.timeline)).toBe(2);
  });

  it('trims and splits without rewriting original bytes and enforces locks and source bounds',() => {
    const project = readSnapshot(legacy());
    const [track] = project.timeline.tracks;
    const operation = {trackId:track.id,clipId:track.clips[0].id};
    project.timeline = edit(project,{...operation,type:'trim',head:.25,tail:.25});
    project.timeline = edit(project,{...operation,type:'split',time:1});
    const [left,right] = project.timeline.tracks[0].clips;
    expect([left.start,left.sourceStart,left.length]).toEqual([.25,1.5,.75]);
    expect([right.start,right.sourceStart,right.length]).toEqual([1,3,.75]);
    expect(right.id).not.toBe(left.id);
    expect(() => edit(project,{type:'add-clip',trackId:track.id,clip:{...left,sourceStart:10}})).toThrow(/invalid/);
    project.timeline = edit(project,{...operation,type:'track-state',key:'locked'});
    expect(() => edit(project,{...operation,type:'delete-clip'})).toThrow(/Unlock/);
    expect(() => edit(project,{...operation,type:'delete-track'})).toThrow(/Unlock/);
  });

  it('mixes only visible and unmuted sources while preserving visual layers when muted',() => {
    const project = readSnapshot(legacy());
    project.audioAssets = [{id:'song',kind:'music',duration:6,file:new File(['song'],'song.wav')}];
    project.timeline = edit(project,{type:'add-track',kind:'music'});
    const [music,video] = project.timeline.tracks;
    project.timeline = edit(project,{type:'add-clip',trackId:music.id,
      clip:{kind:'music',mediaId:'song',start:.5,length:2,sourceStart:1,rate:1}});
    expect(compositionAt(project.timeline,1).audio.map(({sourceTime}) => sourceTime)).toEqual([3,1.5]);
    project.timeline = edit(project,{type:'track-state',trackId:video.id,key:'muted'});
    expect(compositionAt(project.timeline,1)).toMatchObject({visual:[{}],audio:[{clip:{kind:'music'}}]});
    project.timeline = edit(project,{type:'track-state',trackId:video.id,key:'visible'});
    expect(compositionAt(project.timeline,1).visual).toEqual([]);
  });

  it('round-trips independent audio and original media through a named-version backup and recovery journal',async () => {
    const project = readSnapshot(legacy());
    project.audioAssets = [{id:'song',kind:'music',duration:6,file:new File(['song'],'song.wav')}];
    project.timeline = {...edit(project,{type:'add-track',kind:'music'}),enabled:true,customized:true};
    const [track] = project.timeline.tracks;
    project.timeline = edit(project,{type:'add-clip',trackId:track.id,
      clip:{kind:'music',mediaId:'song',start:.5,length:2,sourceStart:1,rate:1}});
    const decoded = await readBackup(createBackup({project,
      versions:[{label:'Layered cut',createdAt:1,snapshot:project}]}));
    expect(await decoded.project.media[0].file.text()).toBe('original');
    expect(await decoded.project.audioAssets[0].file.text()).toBe('song');
    expect(decoded.versions[0].snapshot.timeline).toEqual(project.timeline);
    const entries = new Map();
    const recovery = createProjectRecovery('cut',() => ({
      getItem:key => entries.get(key),setItem:(key,value) => entries.set(key,value)
    }));
    const pending = {...project,timeline:edit(project,{type:'track-state',trackId:track.id,key:'muted'})};
    recovery.stage(project,pending,8);
    expect(recovery.recover(project,7)).toBeUndefined();
    expect(recovery.recover(project,8).timeline).toEqual(pending.timeline);
    expect(recovery.recover(project,8).audioAssets[0].file).toBe(project.audioAssets[0].file);
  });

  it('undos and redoes layout changes and rejects a duplicated clip ID in a saved snapshot',() => {
    const project = readSnapshot(legacy());
    project.timeline = {...project.timeline,enabled:true,customized:true};
    const history = createEditorHistory();
    history.commit(project,0);
    const edited = {...project,timeline:edit(project,{type:'add-track',kind:'text'})};
    history.commit(edited,1);
    expect(history.move('undo',1).project.timeline).toEqual(project.timeline);
    expect(history.move('redo',0).project.timeline).toEqual(edited.timeline);
    const invalid = structuredClone(edited.timeline);
    invalid.tracks[1].clips.push(invalid.tracks[1].clips[0]);
    expect(() => readSnapshot({...edited,timeline:invalid})).toThrow(/invalid tracks/);
  });

  it('reads PCM WAV timing and rejects truncated audio data without decoding a buffer',async () => {
    const wave = Buffer.alloc(44+2000);
    wave.write('RIFF',0);
    wave.writeUInt32LE(wave.length-8,4);
    wave.write('WAVEfmt ',8);
    wave.writeUInt32LE(16,16);
    wave.writeUInt16LE(1,20);
    wave.writeUInt16LE(1,22);
    wave.writeUInt32LE(1000,24);
    wave.writeUInt32LE(2000,28);
    wave.writeUInt16LE(2,32);
    wave.writeUInt16LE(16,34);
    wave.write('data',36);
    wave.writeUInt32LE(2000,40);
    expect(await waveDuration(new Blob([wave]))).toBe(1);
    expect(await waveDuration(new Blob([wave.subarray(0,100)]))).toBeUndefined();
  });
});
