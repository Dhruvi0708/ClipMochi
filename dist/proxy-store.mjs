import {exportStage} from './export-deadline.mjs';

const maxStoredBytes = 128*1024*1024;
const storageTimeout = 8000;
let connection;

function database() {
  if (!connection) connection = new Promise((resolve,reject) => {
    const request = indexedDB.open('clipmochi-preview-cache',2);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (event.oldVersion) {
        // Old proxy data is disposable. Project and source data use another database.
        request.transaction.objectStore('entries').clear();
        request.transaction.objectStore('frames').clear();
      } else {
        db.createObjectStore('entries',{keyPath:'key'});
        db.createObjectStore('frames');
      }
    };
    let blocked = false;
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('The preview cache is open in another tab.'));
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function requestResult(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode,work,signal = new AbortController().signal) {
  const db = await exportStage(database,signal,storageTimeout,'The browser did not open the proxy cache.');
  signal.throwIfAborted();
  const tx = db.transaction(['entries','frames'],mode);
  const finished = new Promise((resolve,reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Proxy storage was interrupted.'));
  });
  finished.catch(() => {});
  try {
    const [,value] = await exportStage(() => Promise.all([
      finished, work(tx.objectStore('entries'),tx.objectStore('frames'))
    ]),signal,storageTimeout,'The browser did not finish accessing the proxy cache.');
    return value;
  } catch (error) {
    if (tx.error === null) {
      try { tx.abort(); } catch { /* The transaction already completed or aborted. */ }
    }
    throw error;
  }
}

export function listProjectProxies(projectId) {
  return transaction('readonly',async entries =>
    (await requestResult(entries.getAll())).filter(entry => entry.projectId === projectId));
}

export function readProxy(key) {
  return transaction('readonly',async (entries,frames) => {
    const [entry,payload] = await Promise.all([requestResult(entries.get(key)),requestResult(frames.get(key))]);
    if (!entry || !payload || payload.data.byteLength !== entry.bytes) return;
    const jpeg = 'image/jpeg';
    const packed = new Blob([payload.data],{type:jpeg});
    return {...entry,frames:payload.ends.map((end,index) => packed.slice(payload.ends[index-1] ?? 0,end,jpeg))};
  });
}

export async function saveProxy(entry,framesToPack,signal) {
  // WebKit can stall while persisting arrays of Canvas-generated Blob objects.
  const data = await exportStage(() => new Blob(framesToPack).arrayBuffer(),signal,storageTimeout,
    'The browser did not finish preparing the proxy cache data.');
  let offset = 0;
  const ends = framesToPack.map(frame => {
    offset += frame.size;
    return offset;
  });
  return transaction('readwrite',async (entries,frames) => {
    const older = (await requestResult(entries.getAll())).filter(item => item.key !== entry.key)
      .sort((a,b) => a.created-b.created || a.key.localeCompare(b.key));
    let bytes = older.reduce((total,item) => total+item.bytes,entry.bytes);
    for (const item of older) {
      if (bytes <= maxStoredBytes) break;
      entries.delete(item.key);
      frames.delete(item.key);
      bytes -= item.bytes;
    }
    entries.put({...entry,created:Date.now()});
    frames.put({data,ends},entry.key);
  },signal);
}

function removeProxies(matches) {
  return transaction('readwrite',async (entries,frames) => {
    for (const entry of await requestResult(entries.getAll())) {
      if (!matches(entry)) continue;
      entries.delete(entry.key);
      frames.delete(entry.key);
    }
  });
}

export function clearProjectProxies(projectId) {
  return removeProxies(entry => entry.projectId === projectId);
}

export function pruneOrphanedProxies(projectIds) {
  return removeProxies(entry => !projectIds.has(entry.projectId));
}
