import {migrateTimeline,validateTimeline} from './multitrack.mjs';

export const projectSchemaVersion = 4;
export const projectStyles = ['memory','cinematic','energetic','aesthetic','travel','professional','celebration','devotional','vintage'];
export const projectRatios = ['wide','tall','square','portrait','classic','cinema'];

const object = value => value && typeof value === 'object' && !Array.isArray(value);
const number = value => typeof value === 'number' && Number.isFinite(value);
const string = value => typeof value === 'string';

export function readSnapshot(value) {
  if (!object(value)) throw new Error('The project data is incomplete.');
  const version = value.schemaVersion ?? 0;
  if (![0,1,2,3,projectSchemaVersion].includes(version)) {
    throw new Error('This project requires a different version of ClipMochi.');
  }
  if (!Array.isArray(value.media) || !Array.isArray(value.shots) || !Array.isArray(value.values)) {
    throw new Error('The project is missing its media, timeline, or settings.');
  }
  // The sequential cut stays available to the legacy editing and recording tools.
  const timeline = value.timeline === undefined || value.timeline?.customized === false && value.timeline?.enabled === false ?
    migrateTimeline(value) : validateTimeline(value.timeline,value);
  return {...value,timeline,schemaVersion:projectSchemaVersion};
}

export function validateImportedSnapshot(value) {
  const project = readSnapshot(value);
  const {values,media,shots,captions,music,narration,audioAssets} = project;
  if (values.length !== 4 || !values.every(string) ||
    !projectStyles.includes(values[2]) || !projectRatios.includes(values[3])) {
    throw new Error('The backup contains unsupported project settings.');
  }
  const assets = new Map();
  for (const item of media) {
    if (!object(item) || !string(item.id) || !item.id || assets.has(item.id) ||
      !(item.file instanceof File) || !number(item.duration) || item.duration <= 0 ||
      ![item.label,item.folder,item.storyNote].every(value => value == null || string(value)) ||
      (item.thumbnail != null && (!string(item.thumbnail) || !/^data:image\/(?:webp|png|jpeg);base64,/i.test(item.thumbnail))) ||
      (item.scene != null && (!Array.isArray(item.scene) || item.scene.length !== 2 || !item.scene.every(number) ||
        item.scene[0] < 0 || item.scene[1] <= item.scene[0] || item.scene[1] > item.duration + .02))) {
      throw new Error('The backup contains an invalid media entry.');
    }
    assets.set(item.id,item);
  }
  const numericShotFields = ['rotation','frameScale','frameX','frameY','brightness','contrast','saturation',
    'motionStart','motionEnd','volume'];
  for (const shot of shots) {
    const asset = object(shot) && assets.get(shot.id);
    const rate = shot?.rate ?? 1;
    if (!asset || !number(shot.start) || shot.start < 0 || !number(shot.length) || shot.length <= 0 ||
        ![.5,.75,1,1.25,1.5,2].includes(rate) || shot.start + shot.length*rate > asset.duration + .02 ||
        (shot.caption != null && !string(shot.caption)) ||
        (shot.decision != null && !string(shot.decision)) ||
        !numericShotFields.every(key => shot[key] == null || number(shot[key])) ||
        (shot.titleStyle != null && !object(shot.titleStyle))) {
      throw new Error('A shot in the backup has invalid timing or refers to missing media.');
    }
  }
  if (captions != null && (!Array.isArray(captions) || !captions.every(cue =>
    object(cue) && number(cue.start) && number(cue.end) && cue.start >= 0 && cue.end >= cue.start && string(cue.text) &&
    (cue.wordTiming === undefined || Array.isArray(cue.wordTiming) && cue.wordTiming.length >= 2 &&
      cue.wordTiming.length <= 300 && cue.wordTiming.length === cue.text.trim().split(/\s+/).length &&
      cue.wordTiming[0] === cue.start && cue.wordTiming.every((time,index) =>
        number(time) && time < cue.end && (!index || time > cue.wordTiming[index-1])))))) {
    throw new Error('The backup contains invalid subtitles.');
  }
  if ([music,narration].some(file => file != null && !(file instanceof File))) {
    throw new Error('The backup is missing an audio file.');
  }
  if (audioAssets?.some(asset => !(asset.file instanceof File))) {
    throw new Error('The backup is missing a track audio file.');
  }
  return project;
}

export function storageMessage(error,fallback = 'Could not access saved projects in this browser.') {
  if (error?.name === 'QuotaExceededError') {
    return 'Browser storage is full. Download a project backup or export your film before closing this tab.';
  }
  if (error?.name === 'SecurityError' || error?.name === 'NotAllowedError') {
    return 'This browser blocked local project storage. You can still export your work.';
  }
  return error?.message || fallback;
}
