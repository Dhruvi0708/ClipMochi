import {storyHints} from './story-director.mjs';

function cosine(a,b) {
  let total = 0;
  for (let index = 0; index < a.length; index++) total += a[index]*b[index];
  return total;
}

self.onmessage = async ({data:{candidates,direction,style}}) => {
  const progress = message => self.postMessage({type:'progress',message});
  try {
    progress('Loading the compact story model…');
    const {pipeline,env} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    let reported = -10;
    const embed = await pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{
      device:'wasm',dtype:'q8',
      progress_callback(event) {
        if (event.status !== 'progress' || !event.file.endsWith('.onnx')) return;
        const progressNow = Math.floor(event.progress/10)*10;
        if (progressNow <= reported) return;
        reported = progressNow;
        progress('Downloading the story model · ' + progressNow + '%');
      }
    });
    progress('Milo is matching clips to the opening, middle, and ending…');
    const hints = storyHints(direction,style);
    const texts = candidates.map(clip => [
      clip.name.replace(/\.[^.]+$/,'').replaceAll('_',' '),clip.note,clip.transcript
    ].filter(Boolean).join('. '));
    const encodedHints = (await embed(hints,{pooling:'mean',normalize:true})).tolist();
    const scores = [];
    for (let offset = 0; offset < texts.length; offset += 6) {
      const encoded = (await embed(texts.slice(offset,offset+6),{pooling:'mean',normalize:true})).tolist();
      scores.push(...encoded.map(clip => encodedHints.map(hint => cosine(clip,hint))));
    }
    self.postMessage({type:'result',scores});
  } catch (error) {
    console.error('Story model error',error);
    self.postMessage({type:'error',message:'Milo could not run the story model. Check your connection and available memory, then try again.'});
  }
};
