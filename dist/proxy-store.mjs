const maxStoredBytes = 128*1024*1024;
let connection;

function database() {
  if (!connection) connection = new Promise((resolve,reject) => {
    const request = indexedDB.open('clipmochi-preview-cache',1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('entries',{keyPath:'key'});
      request.result.createObjectStore('frames');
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

async function transaction(mode,work) {
  const db = await database();
  const tx = db.transaction(['entries','frames'],mode);
  const finished = new Promise((resolve,reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Proxy storage was interrupted.'));
  });
  // Observe a transaction failure even if a request first rejects.
  finished.catch(() => {});
  try {
    const value = await work(tx.objectStore('entries'),tx.objectStore('frames'));
    await finished;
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
    return entry && payload ? {...entry,frames:payload} : undefined;
  });
}

export function saveProxy(entry,payload) {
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
    frames.put(payload,entry.key);
  });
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
