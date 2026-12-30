import {analysisWidth,analysisHeight,hashDistance} from './project/footage-analysis.mjs';
import {mediaName} from './media-library.mjs';

function runWorker(samples,signal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./footage-analysis-worker.mjs',import.meta.url),{type:'module'});
  return new Promise((resolve,reject) => {
    const finish = (callback,value) => {
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      worker.terminate();
      callback(value);
    };
    const abort = () => finish(reject,signal.reason);
    const timer = setTimeout(() => finish(reject,new Error('Footage analysis took too long. Try again.')),12000);
    signal.addEventListener('abort',abort,{once:true});
    worker.onmessage = ({data}) => data.error ? finish(reject,new Error(data.error)) : finish(resolve,data.analysis);
    worker.onerror = () => finish(reject,new Error('The footage analysis worker could not start.'));
    try { worker.postMessage(samples,samples.map(sample => sample.pixels.buffer)); }
    catch (error) { finish(reject,error); }
  });
}

export function connectFootageAnalysis({assets,analyzer,stage,onAnalysis}) {
  const panel = document.getElementById('footage-analysis');
  const source = document.getElementById('analysis-source');
  const status = document.getElementById('analysis-status');
  const results = document.getElementById('analysis-results');
  const button = document.getElementById('analyze-source');
  const cancel = document.getElementById('cancel-analysis');
  const progress = document.getElementById('analysis-progress');
  let controller;
  let signature;
  function sync() {
    const entries = assets().map(asset => [asset.id,mediaName(asset)]);
    const keys = JSON.stringify(entries);
    if (keys !== signature) {
      signature = keys;
      const selected = source.value;
      source.replaceChildren(...entries.map(([id,name]) => new Option(name,id)));
      if (entries.some(([id]) => id === selected)) source.value = selected;
      else {
        controller?.abort();
        results.replaceChildren();
      }
    }
    button.disabled = !entries.length || Boolean(controller);
  }
  panel.addEventListener('toggle',sync);
  source.addEventListener('change',() => { results.replaceChildren(); status.textContent = ''; });
  cancel.addEventListener('click',() => controller?.abort());
  addEventListener('pagehide',() => controller?.abort());
  button.addEventListener('click',async () => {
    const media = assets().find(asset => asset.id === source.value);
    if (!media || controller) return;
    controller = new AbortController();
    const {signal} = controller;
    source.disabled = button.disabled = true;
    progress.hidden = cancel.hidden = false;
    progress.value = 0;
    status.textContent = 'Sampling source frames…';
    stage?.('analysis','Milo is measuring image samples.',0);
    results.replaceChildren();
    try {
      const analysis = await analyzer.scan(media,signal,(done,total) => {
        progress.value = done/total;
        stage?.('analysis','Milo is measuring image samples.',done/total);
      });
      signal.throwIfAborted();
      const {frames,scenes,highlight,hash,mood} = analysis;
      const similar = analyzer.similar(media,assets(),hash);
      const dark = frames.filter(frame => frame.dark > .5).length;
      const bright = frames.filter(frame => frame.bright > .5).length;
      const soft = frames.filter(frame => frame.detail < .004).length;
      const motion = frames.filter(frame => frame.motion?.confidence > .22 &&
        frame.motion.residual < .2 && Math.hypot(frame.motion.x,frame.motion.y) > .045).length;
      const notes = [
        `Brightness · ${dark} mostly dark and ${bright} mostly bright samples`,
        `Focus · ${soft} low-detail samples. Smooth subjects can also look soft.`,
        `Motion · ${motion} samples with estimated global movement`,
        mood.length && `Visual mood estimate · ${mood.join(', ')}. Based on sampled light and color.`,
        !media.isPhoto && `Possible scene changes · ${scenes.map(time => time.toFixed(2)+' s').join(', ') || 'None detected'}`,
        !media.isPhoto && `Highest-scoring sampled moment · ${highlight.toFixed(2)} s`,
        similar.length && `Visually similar analyzed sources · ${similar.map(mediaName).join(', ')}`
      ];
      for (const note of notes.filter(Boolean)) {
        const item = document.createElement('li');
        item.textContent = note;
        results.append(item);
      }
      status.textContent = `Analyzed ${frames.length} sampled ${frames.length === 1 ? 'frame' : 'frames'}.`;
      onAnalysis?.();
      stage?.('ready','Footage estimates are ready in the review panel.');
    } catch (error) {
      status.textContent = signal.aborted ? 'Analysis cancelled.' : error.message;
      stage?.('error','Footage analysis stopped. You can run it again.');
    } finally {
      controller = undefined;
      source.disabled = false;
      progress.hidden = cancel.hidden = true;
      sync();
    }
  });
  return {sync};
}

export function createFootageAnalyzer({openVisual,seek,releaseVisual}) {
  const cache = new Map();
  const keyFor = (asset,dense) => JSON.stringify([asset.id,asset.file.name,asset.file.size,asset.file.lastModified,asset.duration,dense]);
  return {
    lookup(asset) { return asset && cache.get(keyFor(asset,false)); },
    async scan(asset,signal,progress = () => {},dense = false) {
      signal.throwIfAborted();
      const key = keyFor(asset,dense);
      if (cache.has(key)) return cache.get(key);
      const count = asset.isPhoto ? 1 : dense ? Math.min(120,Math.ceil(asset.duration*8)) :
        Math.min(32,Math.max(3,Math.ceil(asset.duration*3)));
      const canvas = document.createElement('canvas');
      canvas.width = analysisWidth;
      canvas.height = analysisHeight;
      const context = canvas.getContext('2d',{willReadFrequently:true});
      const samples = [];
      const visual = await openVisual(asset.url,asset.isPhoto,signal);
      try {
        for (let index = 0; index < count; index++) {
          signal.throwIfAborted();
          const time = index*asset.duration/count;
          if (!asset.isPhoto) await seek(visual,time,signal);
          context.clearRect(0,0,analysisWidth,analysisHeight);
          context.drawImage(visual,0,0,analysisWidth,analysisHeight);
          samples.push({time,pixels:context.getImageData(0,0,analysisWidth,analysisHeight).data});
          progress(index+1,count);
        }
      } finally {
        releaseVisual(visual);
        canvas.width = canvas.height = 0;
      }
      const analysis = await runWorker(samples,signal);
      cache.set(key,analysis);
      if (cache.size > 64) cache.delete(cache.keys().next().value);
      return analysis;
    },
    similar(asset,assets,hash) {
      if (!cache.get(keyFor(asset,false))?.frames.some(frame => frame.detail > .002)) return [];
      return assets.filter(item => item !== asset).map(item => [item,cache.get(keyFor(item,false))])
        .filter(([,result]) => result?.frames.some(frame => frame.detail > .002) && hashDistance(hash,result.hash) <= 8)
        .map(([item]) => item);
    }
  };
}
