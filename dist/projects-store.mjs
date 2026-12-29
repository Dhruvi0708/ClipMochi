import {readSnapshot} from './project/schema.mjs';
import {timelineDuration} from './project/multitrack.mjs';
import {packStorageFiles,restoreStorageFiles} from './project/storage-files.mjs';
import {clearProjectProxies,pruneOrphanedProxies} from './proxy-store.mjs';

let connection;
let useBufferedFiles = false;

function restoreSnapshot(snapshot) {
  return readSnapshot(restoreStorageFiles(snapshot));
}

async function writeWithFiles(snapshots,write) {
  if (useBufferedFiles) return write(await Promise.all(snapshots.map(packStorageFiles)));
  try {
    return await write(snapshots);
  } catch (error) {
    if (!/preparing Blob\/File data/i.test(error?.message ?? '')) throw error;
    useBufferedFiles = true;
    return write(await Promise.all(snapshots.map(packStorageFiles)));
  }
}

function summary(id,project) {
  return {
    id, revision:project.revision ?? 0, archived:project.archived ?? false,
    title:project.values?.[0]?.trim() || 'Untitled film',
    updatedAt:project.updatedAt ?? 0,
    assets:project.media?.length ?? 0,
    duration:project.timeline?.enabled ? timelineDuration(project.timeline) :
      (project.shots?.reduce((total,shot) => total+shot.length,0) ?? 0)
  };
}

function openDatabase() {
  if (connection) return connection;
  const opening = new Promise((resolve,reject) => {
    const request = indexedDB.open('clipmochi',3);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      const projects = db.objectStoreNames.contains('projects') ?
        request.transaction.objectStore('projects') : db.createObjectStore('projects');
      if (!db.objectStoreNames.contains('summaries')) {
        const summaries = db.createObjectStore('summaries',{keyPath:'id'});
        const records = projects.openCursor();
        records.onsuccess = () => {
          const record = records.result;
          if (!record) return;
          summaries.put(summary(record.primaryKey,record.value));
          record.continue();
        };
      }
      if (!db.objectStoreNames.contains('versions')) {
        const versions = db.createObjectStore('versions',{keyPath:'id'});
        versions.createIndex('project','projectId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        if (connection === opening) connection = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Close older ClipMochi tabs so the project library can update.'));
    };
  });
  connection = opening;
  opening.catch(() => { if (connection === opening) connection = undefined; });
  return opening;
}

function requested(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode,work,withVersions = false) {
  const db = await openDatabase();
  const names = withVersions ? ['projects','summaries','versions'] : ['projects','summaries'];
  const txn = mode === 'readwrite' ? db.transaction(names,mode,{durability:'strict'}) : db.transaction(names,mode);
  const done = new Promise((resolve,reject) => {
    txn.oncomplete = resolve;
    txn.onabort = () => reject(txn.error ?? new Error('The project update was cancelled.'));
  });
  done.catch(() => {});
  try {
    const value = await work(txn.objectStore('projects'),txn.objectStore('summaries'),withVersions ? txn.objectStore('versions') : undefined);
    await done;
    return value;
  } catch (error) {
    try { txn.abort(); } catch {}
    throw error;
  }
}

export function readProject(id) {
  return transaction('readonly',async projects => {
    const project = await requested(projects.get(id));
    return project && restoreSnapshot(project);
  });
}

export async function listProjects() {
  const entries = await transaction('readonly',(_projects,summaries) => requested(summaries.getAll()));
  void pruneOrphanedProxies(new Set(entries.filter(entry => !entry.archived).map(entry => entry.id))).catch(() => {});
  return entries;
}

function writeRecords(projects,summaries,id,data) {
  const project = readSnapshot(data);
  projects.put(project,id);
  summaries.put(summary(id,project));
}

export function saveProject(id,snapshot,revision) {
  return writeWithFiles([snapshot],([project]) => transaction('readwrite',async (projects,summaries) => {
    const previous = await requested(summaries.get(id));
    if (previous?.archived) throw new Error('This project is archived. Restore it in My projects before saving.');
    if ((previous?.revision ?? 0) !== revision) throw new Error('This project changed in another tab. Reopen it to continue saving.');
    const next = revision+1;
    writeRecords(projects,summaries,id,{...project,revision:next,updatedAt:Date.now()});
    return next;
  }));
}

export function createProject(copyOf) {
  return transaction('readwrite',async (projects,summaries) => {
    const source = copyOf ? await requested(projects.get(copyOf)) : null;
    if (copyOf && !source) throw new Error('The original project could not be found.');
    const id = crypto.randomUUID();
    const project = source ? {...source,values:[
      (summary(copyOf,source).title.slice(0,73) + ' (copy)'),...source.values.slice(1)
    ]} : {media:[],shots:[],values:['My little film','','memory','wide']};
    writeRecords(projects,summaries,id,{...project,archived:false,revision:1,updatedAt:Date.now()});
    return id;
  });
}

export function createAlternateProject(snapshot,title,{prompt,style,ratio},shots) {
  return writeWithFiles([snapshot],([project]) => transaction('readwrite',(projects,summaries) => {
    const id = crypto.randomUUID();
    writeRecords(projects,summaries,id,{
      ...project,values:[title,prompt,style,ratio],shots,timeline:undefined,audioAssets:undefined,captions:[],narration:undefined,
      archived:false,revision:1,updatedAt:Date.now()
    });
    return id;
  }));
}

export function createProjectDraft(snapshot,title,{ratio,target} = {}) {
  return writeWithFiles([snapshot],([project]) => transaction('readwrite',(projects,summaries) => {
    const id = crypto.randomUUID();
    const [,prompt,style,originalRatio] = project.values;
    writeRecords(projects,summaries,id,{...project,values:[title,prompt,style,ratio ?? originalRatio],
      ...(target !== undefined ? {storyDuration:String(target)} : {}),archived:false,revision:1,updatedAt:Date.now()});
    return id;
  }));
}

export async function archiveProject(id,archived) {
  await transaction('readwrite',async (projects,summaries) => {
    const project = await requested(projects.get(id));
    if (!project) throw new Error('This project could not be found.');
    writeRecords(projects,summaries,id,{...project,archived,revision:(project.revision ?? 0)+1,updatedAt:Date.now()});
  });
  if (archived) await clearProjectProxies(id).catch(() => {});
}

function versionEntry(projectId,label,snapshot) {
  return {id:crypto.randomUUID(),projectId,label,createdAt:Date.now(),snapshot:readSnapshot(snapshot)};
}

export function saveVersion(projectId,label,snapshot,revision) {
  return writeWithFiles([snapshot],([project]) => transaction('readwrite',async (_projects,summaries,versions) => {
    const active = await requested(summaries.get(projectId));
    if (active?.archived || (active?.revision ?? 0) !== revision) {
      throw new Error('The project changed in another tab. Reopen it before saving a version.');
    }
    versions.add(versionEntry(projectId,label,project));
  },true));
}

export function projectVersions(projectId) {
  return transaction('readonly',async (_projects,_summaries,versions) => {
    const entries = await requested(versions.index('project').getAll(projectId));
    return entries.map(({id,label,createdAt,snapshot}) => ({
      id,label,createdAt,
      shots:snapshot.timeline?.enabled ? snapshot.timeline.tracks.reduce((count,track) => count+track.clips.length,0) :
        snapshot.shots.length,
      duration:summary(id,snapshot).duration
    })).sort((a,b) => b.createdAt-a.createdAt);
  },true);
}

export function readProjectVersion(projectId,versionId) {
  return transaction('readonly',async (_projects,_summaries,versions) => {
    const version = await requested(versions.get(versionId));
    if (!version || version.projectId !== projectId) throw new Error('Could not find that version.');
    return restoreSnapshot(version.snapshot);
  },true);
}

export function readProjectArchive(id) {
  return transaction('readonly',async (projects,_summaries,versions) => {
    const project = await requested(projects.get(id));
    if (!project) throw new Error('Save the project before downloading a backup.');
    const entries = await requested(versions.index('project').getAll(id));
    return {project:restoreSnapshot(project),versions:entries.map(entry => ({
      ...entry,snapshot:restoreSnapshot(entry.snapshot)
    }))};
  },true);
}

export async function importProjectArchive(archive) {
  // Persist detached bytes so imported assets do not depend on the source backup file handle.
  const [project,...snapshots] = await Promise.all([archive.project,...archive.versions.map(entry => entry.snapshot)]
    .map(packStorageFiles));
  return transaction('readwrite',(projects,summaries,versions) => {
    const id = crypto.randomUUID();
    writeRecords(projects,summaries,id,{...project,archived:false,revision:1,updatedAt:Date.now()});
    for (const [index,{label,createdAt}] of archive.versions.entries()) {
      versions.add({...versionEntry(id,label,snapshots[index]),createdAt});
    }
    return id;
  },true);
}

export function restoreVersion(projectId,versionId,revision,current) {
  return writeWithFiles([current],([previous]) => transaction('readwrite',async (projects,summaries,versions) => {
    const active = await requested(summaries.get(projectId));
    if (active?.archived || (active?.revision ?? 0) !== revision) {
      throw new Error('The project changed in another tab. Reopen it before restoring a version.');
    }
    const version = await requested(versions.get(versionId));
    if (!version || version.projectId !== projectId) throw new Error('Could not find that version.');
    versions.add(versionEntry(projectId,'Before restoring ' + version.label,previous));
    writeRecords(projects,summaries,projectId,{...version.snapshot,revision:revision+1,updatedAt:Date.now()});
  },true));
}

export function studioLink(id) {
  return 'studio.html?project=' + encodeURIComponent(id);
}
