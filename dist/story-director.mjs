import {mediaName} from './media-library.mjs';

export function storyCandidates(media,shots,captions) {
  const transcript = new Map();
  let at = 0;
  for (const shot of shots) {
    const end = at+shot.length;
    const existing = transcript.get(shot.id) ?? [];
    const phrases = captions.filter(cue => cue.text.trim() && cue.start < end && cue.end > at);
    for (const phrase of phrases) if (!existing.includes(phrase.text.trim())) existing.push(phrase.text.trim());
    transcript.set(shot.id,existing);
    at = end;
  }
  const chronological = [...media].sort((a,b) => a.file.lastModified-b.file.lastModified);
  const shortlist = chronological.length <= 30 ? chronological :
    [...chronological].sort((a,b) =>
      Number(Boolean(b.pinned))-Number(Boolean(a.pinned)) ||
      Number(Boolean(b.storyNote))-Number(Boolean(a.storyNote)) ||
      (b.score ?? 0)-(a.score ?? 0)).slice(0,30).sort((a,b) => chronological.indexOf(a)-chronological.indexOf(b));
  return shortlist.map((asset,index) => ({
    id:asset.id,number:index+1,name:mediaName(asset),kind:asset.isPhoto ? 'photo' : 'video',
    seconds:asset.isPhoto ? 0 : Math.round(asset.duration*10)/10,
    pinned:Boolean(asset.pinned),
    note:asset.storyNote?.trim() || '',
    transcript:(transcript.get(asset.id) ?? []).join(' ').slice(0,200)
  }));
}

export function storyHints(direction,style) {
  const parts = direction.split(/(?:[.;!?]+\s*|,\s*|\s+)(?=(?:then|after|follow|next|finally|last|close|finish|end|middle|opening|start|begin)\b)/i)
    .map(part => part.trim()).filter(Boolean);
  let opening = '';
  let middle = '';
  let ending = '';
  for (const part of parts) {
    if (/^(?:finally|last|close|finish|end)\b/i.test(part)) ending += ' ' + part;
    else if (/^(?:then|after|follow|next|middle)\b/i.test(part)) middle += ' ' + part;
    else if (/^(?:opening|start|begin)\b/i.test(part)) opening += ' ' + part;
    else middle += ' ' + part;
  }
  return [
    opening.trim() || 'opening introduction arrival setting the scene ' + style,
    middle.trim() || direction,
    ending.trim() || 'ending final scene farewell conclusion closing group photo ' + style
  ];
}

export function orderStory(candidates,similarities,seconds,required) {
  if (similarities.length !== candidates.length || similarities.length < 2) {
    throw new Error('Milo needs at least two clips to plan a story.');
  }
  let opener = 0;
  let closer = 1;
  let best = -Infinity;
  for (let left = 0; left < similarities.length; left++) {
    for (let right = 0; right < similarities.length; right++) {
      if (left === right) continue;
      const a = similarities[left];
      const b = similarities[right];
      const score = a[0]+b[2]-(a[2]+b[0])*.35 + (left < right ? .015 : 0);
      if (score > best) {
        best = score;
        opener = left;
        closer = right;
      }
    }
  }
  if (!Number.isFinite(best)) throw new Error('The story model did not return a usable score.');
  const count = Math.max(2,Math.ceil(seconds/3.8));
  const middle = candidates.map((clip,index) => ({clip,index,score:similarities[index][1]}))
    .filter(item => item.index !== opener && item.index !== closer)
    .sort((a,b) => Number(b.clip.pinned)-Number(a.clip.pinned) || b.score-a.score)
    .filter((item,index) => index < count-2 || item.clip.pinned)
    .sort((a,b) => a.index-b.index)
    .map(item => item.clip.id);
  const beginning = candidates[opener].id;
  const ending = candidates[closer].id;
  for (const id of required) {
    if (id !== beginning && id !== ending && !middle.includes(id)) middle.push(id);
  }
  return [beginning,...middle,ending];
}

export function requestStory(candidates,direction,seconds,style,signal,onProgress) {
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const worker = new Worker(new URL('./story-worker.mjs',import.meta.url),{type:'module'});
    function finish(error,result) {
      worker.terminate();
      signal.removeEventListener('abort',cancel);
      if (error) reject(error);
      else resolve(result);
    }
    const cancel = () => finish(signal.reason ?? new DOMException('Cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage = ({data}) => {
      if (data.type === 'progress') onProgress(data.message);
      if (data.type === 'result') finish(null,data.scores);
      if (data.type === 'error') finish(new Error(data.message));
    };
    worker.onerror = () => finish(new Error('The story model could not start in this browser.'));
    worker.postMessage({candidates,direction,seconds,style});
  });
}
