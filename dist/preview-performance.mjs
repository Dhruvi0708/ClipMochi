import {generateFrameProxy,proxyKey,proxyLimits} from './preview-proxy.mjs';
import {clearProjectProxies,listProjectProxies,readProxy,saveProxy} from './proxy-store.mjs';

export function connectPreviewPerformance({projectId,openVisual,seek,releaseVisual,changed}) {
  const byId = id => document.getElementById(id);
  const mode = byId('preview-quality');
  const status = byId('proxy-status');
  const progress = byId('proxy-progress');
  const generate = byId('generate-proxies');
  const cancel = byId('cancel-proxies');
  const clear = byId('clear-proxies');
  const usage = byId('proxy-usage');
  const payloads = new Map();
  let entries = new Map();
  let assets = [];
  let job;
  let studioBusy = false;
  const preference = 'clipmochi:preview-quality';
  try {
    const saved = localStorage.getItem(preference);
    if ([...mode.options].some(option => option.value === saved)) mode.value = saved;
  } catch { /* Preview settings work for this session even with storage disabled. */ }

  function render() {
    const bytes = [...entries.values()].reduce((total,entry) => total+entry.bytes,0);
    usage.textContent = entries.size + (entries.size === 1 ? ' cached proxy' : ' cached proxies') +
      ' · '+(bytes/1048576).toFixed(2)+' MiB on this device';
    generate.textContent = entries.size ? 'Generate or refresh proxies' : 'Generate proxies';
    generate.disabled = Boolean(job || studioBusy || mode.value === 'original' || !assets.some(asset => !asset.isPhoto));
    clear.disabled = Boolean(job || studioBusy);
    mode.disabled = Boolean(job || studioBusy);
    cancel.hidden = !job || progress.hidden;
  }

  async function refresh() {
    try {
      const list = await listProjectProxies(projectId);
      const valid = new Set(assets.flatMap(asset => [360,540].map(height => proxyKey(projectId,asset,height))));
      entries = new Map(list.filter(entry => valid.has(entry.key)).map(entry => [entry.key,entry]));
      for (const key of payloads.keys()) {
        if (!entries.has(key)) payloads.delete(key);
      }
    } catch {
      status.textContent = 'Proxy storage is unavailable. Preview will use original media.';
    }
    render();
  }

  async function lookup(asset,height) {
    const key = [height,height === 360 ? 540 : 360].map(size => proxyKey(projectId,asset,size))
      .find(candidate => entries.has(candidate));
    if (!key) return;
    if (!payloads.has(key)) payloads.set(key,readProxy(key));
    return payloads.get(key);
  }

  function report(error) {
    status.textContent = error.name === 'QuotaExceededError' ?
      'Browser storage is full. Clear cached proxies or continue with original media.' : error.message;
  }

  mode.addEventListener('change',() => {
    try { localStorage.setItem(preference,mode.value); } catch { /* Session preference is sufficient. */ }
    changed();
    render();
  });
  cancel.addEventListener('click',() => job?.abort());
  clear.addEventListener('click',async () => {
    if (job || studioBusy) return;
    job = new AbortController();
    render();
    try {
      await clearProjectProxies(projectId);
      entries.clear();
      payloads.clear();
      status.textContent = 'Preview caches cleared.';
      changed();
    } catch (error) { report(error); }
    finally { job = undefined; render(); }
  });
  generate.addEventListener('click',async () => {
    if (generate.disabled) return;
    const videos = assets.filter(asset => !asset.isPhoto);
    const skipped = videos.filter(asset => asset.duration > proxyLimits.duration).length;
    const eligible = videos.filter(asset => asset.duration <= proxyLimits.duration);
    if (!eligible.length) {
      status.textContent = 'Frame proxies support videos up to five minutes. Longer clips use the preview frame cache.';
      return;
    }
    job = new AbortController();
    const {signal} = job;
    progress.hidden = false;
    progress.value = 0;
    render();
    let saved = 0;
    const errors = [];
    try {
      for (const [index,asset] of eligible.entries()) {
        signal.throwIfAborted();
        const height = mode.value === 'performance' || (mode.value === 'auto' &&
          (navigator.hardwareConcurrency <= 4 || Math.max(asset.width,asset.height) >= 1920)) ? 360 : 540;
        const key = proxyKey(projectId,asset,height);
        status.textContent = 'Generating '+asset.file.name+' · '+(index+1)+' of '+eligible.length;
        try {
          const {frames,...entry} = await generateFrameProxy(asset,height,{openVisual,seek,releaseVisual,signal,
            onProgress: (done,total) => { progress.value = (index+done/total)/eligible.length; }});
          signal.throwIfAborted();
          if (!assets.some(current => proxyKey(projectId,current,height) === key)) continue;
          status.textContent = 'Saving proxy for '+asset.file.name;
          await saveProxy({...entry,key,projectId},frames,signal);
          payloads.delete(key);
          saved++;
        } catch (error) {
          if (signal.aborted || error.name === 'QuotaExceededError') throw error;
          errors.push(asset.file.name + ' · ' + error.message);
        }
      }
      status.textContent = saved+' ready.'+(skipped ? ' '+skipped+' longer videos use original media.' : '')+
        (errors.length ? ' '+errors.join(' ') : '');
    } catch (error) {
      if (signal.aborted) status.textContent = 'Generation stopped. '+saved+' proxies saved.';
      else report(error);
    } finally {
      progress.hidden = true;
      await refresh();
      changed();
      job = undefined;
      render();
    }
  });
  addEventListener('pagehide',() => { job?.abort(); payloads.clear(); });
  document.addEventListener('visibilitychange',() => { if (document.hidden && !progress.hidden) job?.abort(); });
  render();
  return {
    input() { return {quality:mode.value,lookup,error:() => {
      status.textContent = 'A proxy could not be decoded. Preview is using original media.';
    }}; },
    sync(current) {
      if (assets === current) return;
      assets = current;
      void refresh();
    },
    busy(value) {
      studioBusy = value;
      if (value && !progress.hidden) job?.abort();
      render();
    }
  };
}
