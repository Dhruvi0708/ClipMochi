// Files are immutable. Keep shared File references while copying editable metadata.
export function projectMetadata(project) {
  const {media,music,narration,schemaVersion,revision,updatedAt,archived,...settings} = project;
  return {...settings,media:media.map(({file,thumbnail,...asset}) => asset),
    music:Boolean(music),narration:Boolean(narration)};
}

function cloneProject(project) {
  const {media,music,narration,...settings} = project;
  return {
    ...structuredClone(settings),
    media:media.map(({file,thumbnail,...asset}) => ({...structuredClone(asset),file,thumbnail})),
    music,narration
  };
}

export function createEditorHistory(limit = 30) {
  const undo = [];
  const redo = [];
  let current;
  return {
    get canUndo() { return undo.length > 0; },
    get canRedo() { return redo.length > 0; },
    commit(project,playhead) {
      const key = JSON.stringify(projectMetadata(project));
      if (current && current.key === key && current.project.music === project.music &&
          current.project.narration === project.narration &&
          current.project.media.every((asset,index) => asset.file === project.media[index].file)) return;
      if (current) undo.push(current);
      if (undo.length > limit) undo.shift();
      redo.length = 0;
      current = {project:cloneProject(project),playhead,key};
    },
    move(direction,playhead) {
      const [from,to] = direction === 'undo' ? [undo,redo] : [redo,undo];
      if (!from.length) return undefined;
      to.push({...current,playhead});
      current = from.pop();
      return {project:cloneProject(current.project),playhead:current.playhead};
    }
  };
}
