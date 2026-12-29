import {analyzeFrames} from './project/footage-analysis.mjs';

self.onmessage = ({data}) => {
  try { self.postMessage({analysis:analyzeFrames(data)}); }
  catch { self.postMessage({error:'Could not measure the sampled footage.'}); }
};
