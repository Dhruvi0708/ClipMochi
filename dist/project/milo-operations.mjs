const registry = {
  'split selected clip':({playhead}) => ({type:'split',time:playhead}),
  'remove selected clip':() => ({type:'delete-clip'}),
  'reverse selected clip':({clip}) => {
    if (clip.kind !== 'video') throw new Error('Select a video clip to reverse.');
    return {type:'clip-reverse',enabled:!clip.reverse};
  },
  'lock selected track':({track}) => {
    if (track.locked) throw new Error('This track is already locked.');
    return {type:'track-state',key:'locked'};
  }
};

export function proposeMiloOperation(message,selection) {
  const command = message.trim().toLowerCase().replace(/[.!?]$/,'').replace(/^(move|reverse|remove|split) it\b/,'$1 selected clip');
  const time = command.match(/^move selected clip to (\d+(?:\.\d+)?)\s*(?:s|seconds?)$/);
  if (!time && !Object.hasOwn(registry,command)) {
    throw new Error('Try “split selected clip”, “move selected clip to 3 seconds”, “reverse selected clip”, “lock selected track”, or “remove selected clip”.');
  }
  if (!selection) throw new Error('Select a clip on the timeline first.');
  const {clip,track} = selection;
  const operation = time ? {type:'move',target:track.id,start:Number(time[1])} : registry[command](selection);
  return {...operation,trackId:track.id,clipId:clip.id};
}

const words = text => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? []);

export function rankBroll(caption,media,used,tagsFor = () => []) {
  const query = words(caption);
  return media.filter(asset => !used.has(asset.id)).map(asset => {
    const metadata = words([asset.label,asset.storyNote,asset.file.name.replace(/\.[^.]+$/,'')].filter(Boolean).join(' '));
    const tags = words(tagsFor(asset.id).join(' '));
    const named = [...query].filter(word => metadata.has(word)).length;
    const inferred = [...query].filter(word => !metadata.has(word) && tags.has(word)).length;
    return {asset,score:2*named+inferred,tagOnly:!named && inferred > 0};
  }).filter(result => result.score > 0).sort((a,b) => b.score-a.score);
}
