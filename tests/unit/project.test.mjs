import {describe,expect,it} from 'vitest';
import {createBackup,readBackup} from '../../dist/project/backup.mjs';
import {createEditorHistory} from '../../dist/project/editor-history.mjs';
import {createProjectRecovery} from '../../dist/project/project-recovery.mjs';
import {projectSchemaVersion,readSnapshot,storageMessage} from '../../dist/project/schema.mjs';
import {createTextRecovery} from '../../dist/project/text-recovery.mjs';
import {packStorageFiles,restoreStorageFiles} from '../../dist/project/storage-files.mjs';

function project() {
  const file = new File(['photo bytes'],'memory.png',{type:'image/png',lastModified:123});
  return {
    values:['My film','Keep it calm','memory','wide'],
    media:[{id:'photo-1',file,duration:15,isPhoto:true,label:'First memory'}],
    shots:[{id:'photo-1',start:0,length:2,caption:'Opening'}],
    music:new File(['music bytes'],'song.wav',{type:'audio/wav',lastModified:321}),
    captions:[{start:0,end:1,text:'Welcome'}],output:{transition:'wipe'}
  };
}

describe('project storage schema and backups',() => {
  it('opens an unversioned snapshot without modifying its original data',() => {
    const original = project();
    const upgraded = readSnapshot(original);
    expect(upgraded.schemaVersion).toBe(projectSchemaVersion);
    expect(upgraded.media[0].file).toBe(original.media[0].file);
    expect(original.schemaVersion).toBeUndefined();
  });

  it('refuses an unsupported future schema',() => {
    expect(() => readSnapshot({...project(),schemaVersion:999})).toThrow(/different version/);
  });

  it('round-trips sources, edits, audio and saved versions',async () => {
    const original = project();
    const version = {...original,shots:[{...original.shots[0],length:3}],music:undefined};
    const archive = createBackup({
      project:{...original,archived:true,revision:11,media:[{...original.media[0],url:'blob:temporary'}]},
      versions:[{label:'Earlier cut',createdAt:456,snapshot:version}]
    });
    const restored = await readBackup(archive);
    expect(restored.project.shots).toEqual(original.shots);
    expect(restored.project.captions).toEqual(original.captions);
    expect(restored.project.output).toEqual(original.output);
    expect(restored.project.revision).toBeUndefined();
    expect(restored.project.archived).toBeUndefined();
    expect(restored.project.media[0].url).toBeUndefined();
    expect(restored.project.media[0].file.type).toBe('image/png');
    expect(restored.project.media[0].file.lastModified).toBe(123);
    expect(await restored.project.media[0].file.text()).toBe('photo bytes');
    expect(await restored.project.music.text()).toBe('music bytes');
    expect(restored.versions[0]).toMatchObject({label:'Earlier cut',createdAt:456,snapshot:{shots:[{length:3}]}});
    expect(restored.versions[0].snapshot.media[0].file).toBe(restored.project.media[0].file);
  });

  it('rejects truncated and unrelated files',async () => {
    const archive = createBackup({project:project()});
    await expect(readBackup(archive.slice(0,archive.size-1))).rejects.toThrow(/missing media/);
    await expect(readBackup(new Blob(['plain text']))).rejects.toThrow(/supported format/);
  });

  it('rejects dangling media references and source times outside their asset',async () => {
    for (const invalid of [{id:'missing'},{length:20}]) {
      const before = project();
      const archive = createBackup({project:{...before,shots:[{...before.shots[0],...invalid}]}});
      await expect(readBackup(archive)).rejects.toThrow(/invalid timing|missing media/);
    }
  });

  it('explains storage quota and storage permission failures',() => {
    expect(storageMessage(new DOMException('disk','QuotaExceededError'))).toMatch(/storage is full/);
    expect(storageMessage(new DOMException('blocked','SecurityError'))).toMatch(/blocked local/);
  });

  it('restores file contents and metadata from the IndexedDB buffer fallback',async () => {
    const original = project();
    const packed = await packStorageFiles(original);
    expect(packed.media[0].file.bytes).toBeInstanceOf(ArrayBuffer);
    const restored = restoreStorageFiles(structuredClone(packed));
    expect(restored.media[0].file).toBeInstanceOf(File);
    expect(restored.media[0].file.lastModified).toBe(123);
    expect(await restored.media[0].file.text()).toBe('photo bytes');
    expect(await restored.music.text()).toBe('music bytes');
  });
});

describe('cut history and text recovery',() => {
  it('undoes document edits while sharing immutable source files',() => {
    const history = createEditorHistory(2);
    const snapshot = project();
    snapshot.shots[0].titleStyle = {size:'large'};
    history.commit(snapshot,1);
    snapshot.shots[0].titleStyle.size = 'small';
    snapshot.captions[0].text = 'Changed';
    history.commit(snapshot,2);
    const prior = history.move('undo',3);
    expect(prior.playhead).toBe(1);
    expect(prior.project.shots[0].titleStyle.size).toBe('large');
    expect(prior.project.captions[0].text).toBe('Welcome');
    expect(prior.project.media[0].file).toBe(snapshot.media[0].file);
    expect(history.canRedo).toBe(true);
    prior.project.output.transition = 'cut';
    history.commit(prior.project,2);
    expect(history.canRedo).toBe(false);
    expect(history.move('undo',2).project.output.transition).toBe('wipe');
  });

  it('recovers saved-source timeline, subtitle and audio-setting edits at the matching revision',() => {
    let value;
    const storage = () => ({getItem:() => value,setItem:(_key,json) => { value = json; },removeItem:() => { value = null; }});
    const original = project();
    const edited = {...original,shots:[{...original.shots[0],length:1}],
      captions:[{start:0,end:.8,text:'Recovered caption'}],output:{'music-volume':'30'}};
    createProjectRecovery('project',storage).stage(original,edited,5);
    const next = createProjectRecovery('project',storage);
    expect(next.recover(original,6)).toBeUndefined();
    const recovered = next.recover(original,5);
    expect(recovered.shots[0].length).toBe(1);
    expect(recovered.captions[0].text).toBe('Recovered caption');
    expect(recovered.music).toBe(original.music);
    expect(recovered.output['music-volume']).toBe('30');
    next.committed(recovered,6);
    expect(value).toBeNull();
  });

  it('keeps unsaved binary sources out of the recovery journal',() => {
    const original = project();
    let attempts = 0;
    const manager = createProjectRecovery('project',() => ({setItem:() => { attempts++; }}));
    const newAudio = {...original,music:new File(['new source'],'new.wav')};
    manager.stage(original,newAudio,2);
    expect(attempts).toBe(0);
  });

  it('recovers only text based on the current saved value',() => {
    const storage = new Map();
    const adapter = () => ({getItem:key => storage.get(key) ?? null,setItem:(key,value) => storage.set(key,value),
      removeItem:key => storage.delete(key)});
    const draft = createTextRecovery('one',adapter);
    draft.remember(['Saved title','Saved prompt'],['Draft title','Draft prompt']);
    const reopened = createTextRecovery('one',adapter);
    expect(reopened.recover(['Saved title','Newer prompt'])).toEqual(['Draft title','Newer prompt']);
    reopened.committed(['Draft title','Newer prompt']);
    expect(storage.size).toBe(0);
  });

  it('rebases a newer draft after an earlier autosave finishes',() => {
    let serialized = null;
    const adapter = () => ({getItem:() => serialized,setItem:(_key,value) => { serialized = value; },
      removeItem:() => { serialized = null; }});
    const draft = createTextRecovery('two',adapter);
    draft.remember(['Original',''],['Newer text','']);
    draft.committed(['Earlier change','']);
    expect(createTextRecovery('two',adapter).recover(['Earlier change',''])).toEqual(['Newer text','']);
  });
});
