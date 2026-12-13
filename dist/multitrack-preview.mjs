import {compositionAt} from './project/multitrack.mjs';
import {drawShotImage} from './shot-appearance.mjs';
import {drawTitle,drawSubtitles} from './editor-text.mjs';
import {shotAudioLevel} from './shot-audio.mjs';

function release(element) {
  if (element instanceof HTMLMediaElement) {
    element.pause();
    element.removeAttribute('src');
    element.load();
  }
}

export function createMultitrackPreview({openVisual,seek}) {
  const opened = new Map();
  const players = new Map();
  const audioUrls = new Map();
  let revision = 0;

  function stopAudio() {
    for (const player of players.values()) release(player);
    players.clear();
    for (const url of audioUrls.values()) URL.revokeObjectURL(url);
    audioUrls.clear();
  }

  return {
    clear() {
      revision++;
      for (const {element} of opened.values()) release(element);
      opened.clear();
      stopAudio();
    },
    stopAudio,
    async paint(target,timeline,media,time,preset,subtitle,subtitleStyle) {
      const request = revision;
      const {visual} = compositionAt(timeline,time);
      if (visual.filter(({clip}) => clip.kind !== 'text').length > 8) {
        throw new Error('Preview supports up to eight visual clips at one time.');
      }
      const next = new Set(visual.filter(({clip}) => clip.mediaId).map(({clip}) => clip.id));
      for (const [id,{element}] of opened) {
        if (next.has(id)) continue;
        release(element);
        opened.delete(id);
      }
      const assets = new Map(media.map(asset => [asset.id,asset]));
      for (const sample of visual) {
        const {clip,sourceTime} = sample;
        if (!clip.mediaId) continue;
        const asset = assets.get(clip.mediaId);
        let entry = opened.get(clip.id);
        if (entry?.asset !== asset) {
          release(entry?.element);
          entry = {asset,element:await openVisual(asset.url,asset.isPhoto)};
          if (request !== revision) {
            release(entry.element);
            return;
          }
          opened.set(clip.id,entry);
        }
        sample.element = entry.element;
        if (!asset.isPhoto) await seek(entry.element,Math.min(Math.max(0,asset.duration-.02),sourceTime));
        if (request !== revision) return;
      }
      target.fillStyle = '#181423';
      target.fillRect(0,0,target.canvas.width,target.canvas.height);
      for (const {clip,offset,element} of visual) {
        const shot = {...clip.appearance,length:clip.length};
        if (element) drawShotImage(target,element,shot,preset,1,offset,false);
        else shot.caption = clip.text;
        drawTitle(target,shot,offset,Boolean(subtitle),1);
      }
      drawSubtitles(target,subtitle,subtitleStyle);
      return visual.length > 0 || Boolean(subtitle);
    },
    syncAudio(timeline,media,sources,levels,time,report) {
      const assets = new Map(media.map(asset => [asset.id,asset]));
      const samples = compositionAt(timeline,time).audio.filter(({clip}) =>
        clip.kind !== 'video' || assets.get(clip.mediaId)?.hasAudio !== false);
      if (samples.length > 8) throw new Error('Preview supports up to eight audio clips at one time.');
      const active = new Set(samples.map(({clip}) => clip.id));
      for (const [id,player] of players) {
        if (active.has(id)) continue;
        release(player);
        players.delete(id);
      }
      for (const {clip,sourceTime} of samples) {
        let player = players.get(clip.id);
        if (!player) {
          let url = assets.get(clip.mediaId)?.url;
          if (!url) {
            const file = sources.find(asset => asset.id === clip.mediaId)?.file;
            if (!file) continue;
            if (!audioUrls.has(file)) audioUrls.set(file,URL.createObjectURL(file));
            url = audioUrls.get(file);
          }
          player = new Audio();
          player.src = url;
          player.playbackRate = clip.rate;
          const gain = clip.kind === 'video' ? levels.clip*shotAudioLevel(clip.appearance ?? {}) :
            (clip.kind === 'music' ? levels.music : levels.narration);
          player.volume = Math.max(0,Math.min(1,gain));
          players.set(clip.id,player);
          player.addEventListener('error',() => {
            if (players.get(clip.id) === player) report('This browser could not play an audio source.');
          });
        }
        if (Number.isFinite(player.duration) && sourceTime >= player.duration) {
          player.pause();
          continue;
        }
        if (Math.abs(player.currentTime-sourceTime) > .35) player.currentTime = sourceTime;
        if (player.paused && !player.error) {
          player.play().catch(error => {
            if (error.name !== 'AbortError' && players.get(clip.id) === player) report('This browser could not start a preview audio source.');
          });
        }
      }
    }
  };
}
