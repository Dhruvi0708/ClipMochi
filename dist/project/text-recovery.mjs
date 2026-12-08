export function createTextRecovery(projectId,storage = () => globalThis.localStorage) {
  const key = 'clipmochi:pending-text:' + projectId;
  const owner = crypto.randomUUID();
  const pair = value => Array.isArray(value) && value.length === 2 && value.every(text => typeof text === 'string');

  function read() {
    try {
      const entry = JSON.parse(storage().getItem(key));
      if (entry && pair(entry.base) && pair(entry.draft) && typeof entry.owner === 'string') return entry;
    } catch {}
    return null;
  }
  function write(entry) {
    try { storage().setItem(key,JSON.stringify(entry)); } catch {}
  }
  return {
    remember(base,draft) {
      write({owner,base,draft});
    },
    recover(saved) {
      const entry = read();
      if (!entry) return saved;
      const draft = saved.map((text,index) => text === entry.base[index] ? entry.draft[index] : text);
      if (draft.some((text,index) => text !== saved[index])) write({owner,base:saved,draft});
      return draft;
    },
    committed(values) {
      const entry = read();
      if (!entry || entry.owner !== owner) return;
      if (entry.draft.every((text,index) => text === values[index])) {
        try { storage().removeItem(key); } catch {}
      } else {
        write({...entry,base:values});
      }
    }
  };
}
