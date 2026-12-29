import {mediaName} from './media-library.mjs';

function sampleTimes(item) {
  if (item.isPhoto) return [0];
  const fractions = item.duration < 1 ? [.5] : [.1,.35,.65,.9];
  return fractions.map(fraction => item.duration*fraction);
}

function similarity(a,b) {
  let score = 0;
  for (let index = 0; index < a.length; index++) score += a[index]*b[index];
  return score;
}

function displayTime(seconds) {
  const tenths = Math.floor(seconds*10);
  return Math.floor(tenths/600) + ':' + ((tenths%600)/10).toFixed(1).padStart(4,'0');
}

export function connectVisualSearch({openVisual,seek,assets,onAdd,setBusy}) {
  const form = document.getElementById('visual-search-form');
  const query = document.getElementById('visual-query');
  const submit = document.getElementById('visual-submit');
  const cancel = document.getElementById('visual-cancel');
  const status = document.getElementById('visual-status');
  const results = document.getElementById('visual-results');
  const index = new Map();
  const size = 224;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d',{willReadFrequently:true});
  let worker;
  let job;

  function stopWorker() {
    worker?.terminate();
    worker = undefined;
  }

  function encode(message,signal,transfer = []) {
    signal.throwIfAborted();
    worker ??= new Worker(new URL('./visual-search-worker.mjs',import.meta.url),{type:'module'});
    const active = worker;
    return new Promise((resolve,reject) => {
      function finish(error,vector) {
        signal.removeEventListener('abort',abort);
        active.onmessage = active.onerror = active.onmessageerror = null;
        if (error) {
          stopWorker();
          reject(error);
        } else {
          resolve(vector);
        }
      }
      const abort = () => finish(signal.reason);
      const failed = () => finish(new Error('Visual search could not load or run. Check your connection and try again.'));
      signal.addEventListener('abort',abort,{once:true});
      active.onmessage = ({data}) => data.error ? failed() : finish(null,data.vector);
      active.onerror = active.onmessageerror = failed;
      try {
        active.postMessage(message,transfer);
      } catch {
        failed();
      }
    });
  }

  async function framesFor(item,signal) {
    if (index.has(item.id)) return index.get(item.id);
    const frames = [];
    try {
      const visual = await openVisual(item.url,item.isPhoto);
      try {
        const width = item.isPhoto ? visual.naturalWidth : visual.videoWidth;
        const height = item.isPhoto ? visual.naturalHeight : visual.videoHeight;
        const scale = size/Math.max(width,height);
        const w = width*scale;
        const h = height*scale;
        for (const time of sampleTimes(item)) {
          signal.throwIfAborted();
          if (!item.isPhoto) await seek(visual,time);
          signal.throwIfAborted();
          context.fillStyle = '#808080';
          context.fillRect(0,0,size,size);
          context.drawImage(visual,(size-w)/2,(size-h)/2,w,h);
          frames.push({
            time,thumbnail:canvas.toDataURL('image/jpeg',.7),
            pixels:context.getImageData(0,0,size,size).data.buffer
          });
        }
      } finally {
        if (!item.isPhoto) {
          visual.removeAttribute('src');
          visual.load();
        }
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
    for (const frame of frames) {
      frame.vector = await encode({type:'frame',size,pixels:frame.pixels},signal,[frame.pixels]);
      delete frame.pixels;
    }
    if (frames.length) index.set(item.id,frames);
    return frames;
  }

  function showMatch({item,frame}) {
    const row = document.createElement('li');
    row.dataset.asset = item.id;
    const image = document.createElement('img');
    image.src = frame.thumbnail;
    image.alt = '';
    const info = document.createElement('div');
    info.className = 'asset-info';
    const name = document.createElement('strong');
    const time = document.createElement('small');
    time.textContent = item.isPhoto ? 'Photo' : displayTime(frame.time);
    info.append(name,time);
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'icon';
    add.textContent = '+';
    add.addEventListener('click',() => onAdd(item,frame.time));
    row.append(image,info,add);
    setMatchName(row,item);
    results.append(row);
  }

  function setMatchName(row,item) {
    row.querySelector('strong').textContent = mediaName(item);
    const time = row.querySelector('small').textContent;
    row.querySelector('button').setAttribute('aria-label','Add ' + mediaName(item) +
      (item.isPhoto ? '' : ' at ' + time) + ' to timeline');
  }

  form.addEventListener('submit',async event => {
    event.preventDefault();
    const description = query.value.trim();
    if (job || submit.disabled || !description) return;
    if (!document.getElementById('visual-model-consent').checked) {
      status.textContent = 'Allow the model download to start visual search. Footage stays on this device.';
      return;
    }
    const items = assets();
    if (!items.length) return;
    job = new AbortController();
    const {signal} = job;
    results.replaceChildren();
    setBusy(true);
    try {
      status.textContent = worker ? 'Reading your description…' : 'Loading visual search. The first search downloads the models…';
      const target = await encode({type:'query',query:description},signal);
      const matches = [];
      let skipped = 0;
      for (const [position,item] of items.entries()) {
        status.textContent = 'Checking media ' + (position+1) + ' of ' + items.length + '…';
        const frames = await framesFor(item,signal);
        const ranked = frames.map(frame => ({item,frame,score:similarity(frame.vector,target)}))
          .sort((a,b) => b.score-a.score);
        if (ranked.length) matches.push(ranked[0]);
        else skipped++;
      }
      signal.throwIfAborted();
      matches.sort((a,b) => b.score-a.score).slice(0,8).forEach(showMatch);
      status.textContent = matches.length ? 'Closest visual matches' +
        (skipped ? ' · ' + skipped + ' unable to read' : '') : 'No frames could be read from your media.';
    } catch (error) {
      status.textContent = signal.aborted ? 'Visual search cancelled.' : error.message;
    } finally {
      job = undefined;
      setBusy(false);
    }
  });
  cancel.addEventListener('click',() => {
    job?.abort();
    status.textContent = 'Cancelling visual search…';
    cancel.disabled = true;
  });

  return {
    clearResults() {
      results.replaceChildren();
      status.textContent = '';
    },
    controls(busy,hasMedia) {
      query.disabled = submit.disabled = busy || !hasMedia;
      cancel.hidden = !job;
      cancel.disabled = job?.signal.aborted ?? false;
      for (const button of results.querySelectorAll('button')) button.disabled = busy;
    },
    remove(id) {
      index.delete(id);
      Array.from(results.children).find(row => row.dataset.asset === id)?.remove();
      if (!results.children.length && status.textContent.startsWith('Closest visual matches')) status.textContent = '';
    },
    updateName(item) {
      const row = Array.from(results.children).find(row => row.dataset.asset === item.id);
      if (row) setMatchName(row,item);
    }
  };
}
