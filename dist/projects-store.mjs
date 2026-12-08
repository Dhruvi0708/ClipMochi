let connection;

function summary(id,project) {
  return {
    id, revision:project.revision ?? 0, archived:project.archived ?? false,
    title:project.values?.[0]?.trim() || 'Untitled film',
    updatedAt:project.updatedAt ?? 0,
    assets:project.media?.length ?? 0,
    duration:project.shots?.reduce((total,shot) => total+shot.length,0) ?? 0
  };
}

function openDatabase() {
  connection ??= new Promise((resolve,reject) => {
    const request = indexedDB.open('clipmochi',3);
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
      const versions = db.createObjectStore('versions',{keyPath:'id'});
      versions.createIndex('project','projectId');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close older ClipMochi tabs so the project library can update.'));
  });
  return connection;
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
  const txn = db.transaction(names,mode);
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
  return transaction('readonly',projects => requested(projects.get(id)));
}

export function listProjects() {
  return transaction('readonly',(_projects,summaries) => requested(summaries.getAll()));
}

function writeRecords(projects,summaries,id,data) {
  projects.put(data,id);
  summaries.put(summary(id,data));
}

export function saveProject(id,snapshot,revision) {
  return transaction('readwrite',async (projects,summaries) => {
    const previous = await requested(summaries.get(id));
    if (previous?.archived) throw new Error('This project is archived. Restore it in My projects before saving.');
    if ((previous?.revision ?? 0) !== revision) throw new Error('This project changed in another tab. Reopen it to continue saving.');
    const next = revision+1;
    writeRecords(projects,summaries,id,{...snapshot,revision:next,updatedAt:Date.now()});
    return next;
  });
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
  return transaction('readwrite',(projects,summaries) => {
    const id = crypto.randomUUID();
    writeRecords(projects,summaries,id,{
      ...snapshot,values:[title,prompt,style,ratio],shots,captions:[],narration:undefined,
      archived:false,revision:1,updatedAt:Date.now()
    });
    return id;
  });
}

export function archiveProject(id,archived) {
  return transaction('readwrite',async (projects,summaries) => {
    const project = await requested(projects.get(id));
    if (!project) throw new Error('This project could not be found.');
    writeRecords(projects,summaries,id,{...project,archived,revision:(project.revision ?? 0)+1,updatedAt:Date.now()});
  });
}

function versionEntry(projectId,label,snapshot) {
  return {id:crypto.randomUUID(),projectId,label,createdAt:Date.now(),snapshot};
}

export function saveVersion(projectId,label,snapshot,revision) {
  return transaction('readwrite',async (_projects,summaries,versions) => {
    const active = await requested(summaries.get(projectId));
    if (active?.archived || (active?.revision ?? 0) !== revision) {
      throw new Error('The project changed in another tab. Reopen it before saving a version.');
    }
    versions.add(versionEntry(projectId,label,snapshot));
  },true);
}

export function projectVersions(projectId) {
  return transaction('readonly',async (_projects,_summaries,versions) => {
    const entries = await requested(versions.index('project').getAll(projectId));
    return entries.map(({id,label,createdAt,snapshot}) => ({
      id,label,createdAt,
      shots:snapshot.shots.length,
      duration:snapshot.shots.reduce((total,shot) => total+shot.length,0)
    })).sort((a,b) => b.createdAt-a.createdAt);
  },true);
}

export function readProjectVersion(projectId,versionId) {
  return transaction('readonly',async (_projects,_summaries,versions) => {
    const version = await requested(versions.get(versionId));
    if (!version || version.projectId !== projectId) throw new Error('Could not find that version.');
    return version.snapshot;
  },true);
}

export function restoreVersion(projectId,versionId,revision,current) {
  return transaction('readwrite',async (projects,summaries,versions) => {
    const active = await requested(summaries.get(projectId));
    if (active?.archived || (active?.revision ?? 0) !== revision) {
      throw new Error('The project changed in another tab. Reopen it before restoring a version.');
    }
    const version = await requested(versions.get(versionId));
    if (!version || version.projectId !== projectId) throw new Error('Could not find that version.');
    versions.add(versionEntry(projectId,'Before restoring ' + version.label,current));
    writeRecords(projects,summaries,projectId,{...version.snapshot,revision:revision+1,updatedAt:Date.now()});
  },true);
}

export function studioLink(id) {
  return 'studio.html?project=' + encodeURIComponent(id);
}
