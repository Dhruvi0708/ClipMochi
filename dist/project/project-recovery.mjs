import {projectMetadata} from './editor-history.mjs';
import {validateImportedSnapshot} from './schema.mjs';

function audioSources(project) {
  const sources = new Map(project.audioAssets?.map(asset => [asset.id,asset.file]));
  for (const kind of ['music','narration']) {
    const id = 'legacy-source-' + kind;
    if (!sources.has(id) && project[kind]) sources.set(id,project[kind]);
  }
  return sources;
}

export function createProjectRecovery(projectId,storage = () => globalThis.localStorage) {
  const key = 'clipmochi:pending-project:' + projectId;
  const owner = crypto.randomUUID();
  function read() {
    try { return JSON.parse(storage().getItem(key)); } catch { return null; }
  }
  function stage(baseline,project,revision) {
    const sources = new Map(baseline.media.map(asset => [asset.id,asset.file]));
    const audioFiles = audioSources(baseline);
    if (project.media.some(asset => sources.get(asset.id) !== asset.file) ||
      project.audioAssets?.some(asset => audioFiles.get(asset.id) !== asset.file) ||
      (project.music && project.music !== baseline.music) ||
      (project.narration && project.narration !== baseline.narration)) return;
    try {
      storage().setItem(key,JSON.stringify({version:1,owner,revision,project:projectMetadata(project)}));
    } catch {}
  }
  return {
    stage,
    recover(baseline,revision) {
      const entry = read();
      if (entry?.version !== 1 || entry.revision !== revision) return;
      const sources = new Map(baseline.media.map(asset => [asset.id,asset]));
      try {
        const {media,audioAssets,music,narration,...settings} = entry.project;
        const audioFiles = audioSources(baseline);
        if ((music && !baseline.music) || (narration && !baseline.narration)) return;
        const project = validateImportedSnapshot({
          ...settings,
          media:media.map(asset => ({...asset,file:sources.get(asset.id)?.file,thumbnail:sources.get(asset.id)?.thumbnail})),
          audioAssets:audioAssets?.map(asset => ({...asset,file:audioFiles.get(asset.id)})),
          music:music ? baseline.music : undefined,
          narration:narration ? baseline.narration : undefined
        });
        if (JSON.stringify(projectMetadata(project)) === JSON.stringify(projectMetadata(baseline))) return;
        stage(baseline,project,revision);
        return project;
      } catch { return undefined; }
    },
    committed(baseline,revision,pending) {
      const entry = read();
      if (entry && entry.owner !== owner) return;
      if (pending) {
        stage(baseline,pending,revision);
      } else {
        try { storage().removeItem(key); } catch {}
      }
    }
  };
}
