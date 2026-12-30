import {connectSpeech,prepareNarration,scheduleBackground,microphoneFormat} from './narration.mjs';
import {analyzeSoundtrack,beatsInRange,snapCuts} from './beat-sync.mjs';
import {reviseCut,reviewCut} from './cut-review.mjs';
import {storyCandidates,requestStory,orderStory} from './story-director.mjs';
import {renderAudioMix} from './audio-export.mjs';
import {readProject,saveProject,saveVersion,projectVersions,restoreVersion,readProjectVersion,
  createAlternateProject,createProjectDraft,readProjectArchive,studioLink} from './projects-store.mjs';
import {previewFrames,renderDimensions,supportedFormats,fadeThroughBlack,videoBitrate} from './export-settings.mjs';
import {readCaptions,subtitleFile,subtitlesAt,subtitleTiming} from './subtitles.mjs';
import {collectSpeech,recognizeSpeech,speechMix,speechSampleRate,timedCues,timedWordCues} from './speech-captions.mjs';
import {connectVisualSearch} from './visual-search.mjs';
import {connectFootageAnalysis,createFootageAnalyzer} from './footage-analysis.mjs';
import {connectMilo} from './milo-director.mjs';
import {proposeMiloOperation,rankBroll} from './project/milo-operations.mjs';
import {memorySequence} from './project/memory-sequence.mjs';
import {connectStudioCrew,sampleMedia} from './studio-crew.mjs';
import {connectSocialKit} from './social-kit.mjs';
import {referenceStyle} from './project/reference-style.mjs';
import {connectCaptionTranslation} from './caption-translation.mjs';
import {connectShotTimeline} from './shot-timeline.mjs';
import {appearanceControls,drawShotImage} from './shot-appearance.mjs';
import {connectMediaDetails,findDuplicateMedia,mediaName} from './media-library.mjs';
import {shotAudioControls,shotAudioLevel} from './shot-audio.mjs';
import {shotRate,sourceTime,playbackControl} from './shot-timing.mjs';
import {transitionDuration,overlayOutgoing} from './shot-transitions.mjs';
import {textStyleControls,drawTitle,drawSubtitles} from './editor-text.mjs';
import {connectEmotionCurve,emotionFade,energyAt} from './emotion-curve.mjs';
import {alternateCuts,draftShot,paceLengths,roughPlan,replacementOptions,replaceShotSource} from './creative-cuts.mjs';
import {compareCuts} from './version-compare.mjs';
import {createEditorHistory} from './project/editor-history.mjs';
import {createProjectRecovery} from './project/project-recovery.mjs';
import {prepareBackup} from './project/backup.mjs';
import {storageMessage} from './project/schema.mjs';
import {createTextRecovery} from './project/text-recovery.mjs';
import {bookendLength,editTimeline,migrateTimeline,timelineDuration,validateTimeline} from './project/multitrack.mjs';
import {reconcileTransitions} from './project/clip-transition.mjs';
import {connectMultitrack} from './multitrack-ui.mjs';
import {createMultitrackComposition,releaseVisual} from './multitrack-preview.mjs';
import {connectPreviewPerformance} from './preview-performance.mjs';
import {audibleClips,prepareMultitrackAudio,renderMultitrackMix,renderMultitrackWav} from './multitrack-audio.mjs';
import {measureRenderedMix} from './project/rendered-mix-peaks.mjs';
import {playComposition,recordComposition} from './multitrack-video.mjs';
import {exportStage} from './export-deadline.mjs';
import {encodeDeterministicVideo} from './deterministic-video.mjs';
import {connectPreviewTransform} from './preview-transform.mjs';
import {waveDuration} from './project/wave-duration.mjs';

const byId = id => document.getElementById(id);
const webkitMedia = /AppleWebKit/.test(navigator.userAgent) && !/Chrom(?:e|ium)/.test(navigator.userAgent);
const screen = byId('screen');
const context = screen.getContext('2d');
const presets = {
  memory: { seconds: 3.5, filter: 'saturate(.87) sepia(.12) brightness(1.05)' },
  cinematic: { seconds: 4.5, filter: 'contrast(1.16) saturate(.86)' },
  energetic: { seconds: 2, filter: 'saturate(1.25) contrast(1.06)' },
  aesthetic: { seconds: 4, filter: 'saturate(.82) brightness(1.08) contrast(.94)' },
  travel: { seconds: 3, filter: 'saturate(1.13) contrast(1.06)' },
  professional: { seconds: 4, filter: 'contrast(1.03)' },
  celebration: { seconds: 2.5, filter: 'saturate(1.22) brightness(1.06)' },
  devotional: { seconds: 5, filter: 'sepia(.17) saturate(.88) brightness(1.04)' },
  vintage: { seconds: 4, filter: 'sepia(.36) saturate(.76) contrast(.95)' }
};
const formats = supportedFormats(window.MediaRecorder);
const voiceFormat = microphoneFormat(window.MediaRecorder);
let media = [];
let shots = [];
let timeline;
let audioAssets = [];
let captions = [];
let transcription;
let storyPlanning;
let proposedStory;
let replacementTarget;
let showSubtitles = true;
let subtitleStyle = {};
const editHistory = createEditorHistory();
let playhead = 0;
let previewRequest = 0;
let paintedRequest = 0;
let scrubbing = false;
let busy = false;
let downloadUrl;
let persistence = Promise.resolve();
let textSaveTimer;
const projectId = new URL(location.href).searchParams.get('project') || 'current';
const textRecovery = createTextRecovery(projectId);
const projectRecovery = createProjectRecovery(projectId);
let projectRevision = 0;
let storageReady = false;
let archivedProject = false;
let committedProject;
let saveSequence = 0;
const status = message => { byId('status').textContent = message; };
const crew = connectStudioCrew();
const fields = ['title', 'prompt', 'style', 'ratio'];
const outputFields = ['clip-volume','music-volume','transition','resolution','frame-rate','export-timing','video-format','video-quality','narration-volume','narration-start'];
const curve = connectEmotionCurve(save);

function activeCurve() {
  const {enabled,points} = curve.value();
  return enabled ? points : undefined;
}

function projectSnapshot() {
  return {
    media:media.map(({url,...item}) => ({...item})),
    shots: shots.map(shot => ({...shot})), timeline, audioAssets, values: fields.map(id => byId(id).value),
    music: soundtrack, captions:captions.map(cue => ({...cue})), showSubtitles, subtitleStyle,
    output:Object.fromEntries(outputFields.map(id => [id,byId(id).value])),
    musicFade:byId('music-fade').checked,
    narration,
    duckMusic:byId('duck-music').checked,
    cleanSpeech:byId('clean-speech').checked,
    captionLanguage:byId('caption-language').value,
    storyDuration:byId('story-duration').value,
    emotionCurve:curve.value()
  };
}
function save() {
  persistProject(true);
}
function persistProject(record) {
  byId('mix-analysis-status').textContent = '';
  byId('mix-analysis-points').replaceChildren();
  byId('version-comparison').hidden = true;
  clearTimeout(textSaveTimer);
  textSaveTimer = undefined;
  const snapshot = projectSnapshot();
  if (record) editHistory.commit(snapshot,playhead);
  controls();
  if (!storageReady || archivedProject) return;
  const sequence = ++saveSequence;
  projectRecovery.stage(committedProject,snapshot,projectRevision);
  const indicator = byId('save-status');
  if (indicator.textContent !== 'Saving locally…') indicator.textContent = 'Saving locally…';
  persistence = persistence.then(async () => {
    projectRevision = await saveProject(projectId,snapshot,projectRevision);
    committedProject = snapshot;
    projectRecovery.committed(snapshot,projectRevision,sequence !== saveSequence ? projectSnapshot() : undefined);
    textRecovery.committed(snapshot.values.slice(0,2));
    if (sequence === saveSequence) indicator.textContent = 'Saved on this device.';
  }).catch(error => {
    if (sequence === saveSequence) {
      indicator.textContent = storageMessage(error,'Could not save your latest changes.');
      console.warn('ClipMochi project save failed',{name:error?.name ?? 'Error'});
    }
  });
}

let soundtrack;
let narration;
let voiceRecorder;
let voiceStream;

function voiceSettings() {
  return {
    file:narration,
    start:Math.max(0,Number(byId('narration-start').value) || 0),
    volume:Number(byId('narration-volume').value)/100,
    duck:byId('duck-music').checked
  };
}
function audioSettings() {
  return {
    clip:Number(byId('clip-volume').value)/100,
    music:Number(byId('music-volume').value)/100,
    fade:byId('music-fade').checked,
    cleanup:byId('clean-speech').checked,
    emotion:activeCurve()
  };
}
function multitrackLevels() {
  const voice = voiceSettings();
  return {...audioSettings(),narration:voice.volume,duck:voice.duck,duration:durationOfCut()};
}
let beatAnalysis;
function updateOutputDetails() {
  const [width,height] = renderDimensions(byId('ratio').value,byId('resolution').value);
  const duration = durationOfCut();
  const bitrate = videoBitrate(byId('resolution').value,byId('video-quality').value,byId('ratio').value);
  const estimatedMB = duration*(bitrate+128000)/8e6;
  byId('output-size').textContent = width + ' × ' + height + ' px' +
    (duration ? ' · about ' + estimatedMB.toFixed(1) + ' MB' : '');
  byId('clip-level').textContent = byId('clip-volume').value + '%';
  byId('music-level').textContent = byId('music-volume').value + '%';
  byId('music-track').hidden = !soundtrack;
  byId('music-name').textContent = soundtrack?.name || '';
  byId('narration-level').textContent = byId('narration-volume').value + '%';
  byId('narration-track').hidden = !narration;
  byId('narration-name').textContent = narration?.name || '';
}
function refreshVideoFormats() {
  const timestampMP4 = timeline?.enabled && byId('export-timing').value === 'timestamp' && typeof VideoEncoder === 'function';
  for (const option of byId('video-format').options) {
    if (option.value !== 'auto') option.disabled = !formats.has(option.value) && !(timestampMP4 && option.value === 'mp4');
  }
}
function controls() {
  const advanced = Boolean(timeline?.enabled);
  refreshVideoFormats();
  byId('cut').disabled = busy || advanced || !media.length;
  byId('analyze-beats').disabled = busy || !soundtrack;
  byId('snap-beats').disabled = busy || advanced || shots.length < 2 || (beatAnalysis?.beats.length ?? 0) < 2;
  byId('run-review').disabled = busy || advanced || !shots.length;
  byId('apply-command').disabled = busy || advanced || !shots.length;
  byId('cut-command').disabled = busy || advanced || !shots.length;
  byId('generate-story').disabled = busy || advanced || media.length < 2;
  byId('cancel-story').hidden = !storyPlanning;
  byId('cancel-story').disabled = storyPlanning?.signal.aborted ?? false;
  byId('apply-story').disabled = busy || advanced;
  byId('story-duration').disabled = busy;
  byId('create-alternate').disabled = busy || !media.length;
  byId('alternate-style').disabled = busy;
  byId('undo').disabled = busy || (!editHistory.canUndo && textSaveTimer === undefined);
  byId('redo').disabled = busy || !editHistory.canRedo || textSaveTimer !== undefined;
  byId('backup-project').disabled = busy;
  const duration = durationOfCut();
  crew.guide({busy,mediaCount:media.length,duration,multitrack:advanced});
  byId('scrub').disabled = busy || duration === 0;
  byId('add-caption').disabled = busy || playhead >= duration;
  const hasSubtitles = captions.some(cue => cue.text.trim() && (duration === 0 || cue.start < duration));
  byId('save-srt').disabled = busy || !hasSubtitles;
  byId('save-vtt').disabled = busy || !hasSubtitles;
  byId('import-captions').disabled = busy;
  byId('read-caption').disabled = busy || !globalThis.speechSynthesis || !hasSubtitles;
  byId('caption-language').disabled = busy;
  byId('caption-word-timing').disabled = busy;
  const hasSourceAudio = shots.some(shotHasAudio);
  const audible = advanced && !busy ? audibleClips(timeline,media,multitrackLevels()) : [];
  byId('auto-captions').disabled = busy || !(advanced ? audible.some(clip => clip.kind !== 'music') : hasSourceAudio);
  byId('cancel-captions').hidden = !transcription;
  byId('cancel-captions').disabled = transcription?.signal.aborted ?? false;
  byId('burn-captions').disabled = busy;
  const selection = advanced ? undefined : shotAt(playhead);
  updateReplacementTarget(selection);
  byId('split').disabled = busy || !selection || selection.offset < .15 || selection.shot.length - selection.offset < .15;
  byId('play').disabled = busy || duration === 0;
  byId('export').disabled = busy || duration === 0;
  byId('export-thumbnail').disabled = busy || duration === 0;
  const usableMusic = soundtrack && Number(byId('music-volume').value) > 0;
  const usableClipAudio = Number(byId('clip-volume').value) > 0 && hasSourceAudio;
  const voice = voiceSettings();
  const usableVoice = voice.file && voice.start < duration && voice.volume > 0;
  byId('export-audio').disabled = busy || (advanced ? !audible.length :
    !shots.length || !(usableMusic || usableClipAudio || usableVoice));
  byId('record-voice').disabled = busy || !voiceFormat || !navigator.mediaDevices?.getUserMedia || playhead >= duration;
  byId('analyze-mix').disabled = busy || !advanced || byId('export-audio').disabled;
  byId('stop-voice').hidden = voiceRecorder?.state !== 'recording';
  byId('studio-sample').disabled = busy;
  for (const element of document.querySelectorAll('#library button, #storyboard-scenes button, #timeline button, #timeline input, #timeline select, #caption-list button, #caption-list input, #caption-list textarea, #subtitle-appearance input, #subtitle-appearance select, #version-form input, #version-form button, #saved-versions button, #story-notes input, #remove-narration, .setup input, .setup select, .setup textarea, #remove-music')) element.disabled = busy;
  milo.sync();
  social.sync();
  captionTranslation.sync();
  for (const element of document.querySelectorAll('#emotion-curve input, #emotion-curve select, #emotion-curve button, #replacement-options button')) element.disabled = busy;
  byId('media-search').disabled = byId('media-folder-filter').disabled = busy || !media.length;
  visualSearch.controls(busy,media.length > 0);
  shotTimeline.controls(busy);
  multitrackUI.controls(busy);
}
function setBusy(value) {
  busy = value;
  if (value) stillRequest?.abort();
  previewPerformance.busy(value);
  controls();
  screen.setAttribute('aria-busy', String(value));
}
function waitFor(element, event, action, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timer);
      element.removeEventListener(event, ready);
      element.removeEventListener('error', failed);
      signal?.removeEventListener('abort',cancel);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error('This media format could not be decoded.'));
    const cancel = () => finish(signal.reason);
    const timer = setTimeout(() => finish(new Error('This media took too long to load.')), 8000);
    element.addEventListener(event, ready, {once:true});
    element.addEventListener('error', failed, {once:true});
    signal?.addEventListener('abort',cancel,{once:true});
    try { action(); } catch (error) { finish(error); }
  });
}
async function openVisual(url, isPhoto, signal, waitForPresentation = false) {
  signal?.throwIfAborted();
  if (isPhoto) {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal?.throwIfAborted();
    return image;
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (signal && (webkitMedia || waitForPresentation)) {
    // Keep a rendered element when the caller needs to observe a paused seek frame.
    video.className = 'multitrack-decoder';
    video.setAttribute('aria-hidden','true');
    document.body.append(video);
  }
  try {
    await waitFor(video, 'loadeddata', () => { video.src = url; },signal);
    return video;
  } catch (error) {
    releaseVisual(video);
    throw error;
  }
}
function presentedFrame(video,time) {
  let callback;
  let timer;
  let settle;
  let released = false;
  const pending = new Promise(resolve => { settle = resolve; });
  const release = () => {
    if (released) return;
    released = true;
    clearTimeout(timer);
    if (callback !== undefined) video.cancelVideoFrameCallback?.(callback);
    settle();
  };
  const accept = (_,frame) => {
    if (Math.abs(frame.mediaTime-time) < .15) release();
    else callback = video.requestVideoFrameCallback(accept);
  };
  if (video.requestVideoFrameCallback) callback = video.requestVideoFrameCallback(accept);
  return {wait() {
    // Some paused decoders do not deliver compositor callbacks.
    if (!released) timer = setTimeout(release,150);
    return pending;
  },release};
}

async function seek(video, time, signal, waitForPresentation = false) {
  if (!video.seeking && Math.abs(video.currentTime - time) < (signal ? .001 : .01)) return;
  const frame = signal && (webkitMedia || waitForPresentation) && video.requestVideoFrameCallback ?
    presentedFrame(video,time) : undefined;
  if (frame) signal.addEventListener('abort',frame.release,{once:true});
  try {
    await waitFor(video, 'seeked', () => { video.currentTime = time; },signal);
    await frame?.wait();
    signal?.throwIfAborted();
  } finally {
    if (frame) {
      frame.release();
      signal.removeEventListener('abort',frame.release);
    }
  }
}

const sampler = document.createElement('canvas');
sampler.width = 48;
sampler.height = 27;
const samples = sampler.getContext('2d', {willReadFrequently:true});
const thumbnailCanvas = document.createElement('canvas');
thumbnailCanvas.width = 144;
thumbnailCanvas.height = 81;
const thumbnailContext = thumbnailCanvas.getContext('2d');
function makeThumbnail(visual,width,height) {
  const scale = Math.max(144/width,81/height);
  const w = width*scale;
  const h = height*scale;
  thumbnailContext.clearRect(0,0,144,81);
  thumbnailContext.drawImage(visual,(144-w)/2,(81-h)/2,w,h);
  return thumbnailCanvas.toDataURL('image/webp',.72);
}
function sampleFrame(visual) {
  samples.drawImage(visual, 0, 0, 48, 27);
  const pixels = samples.getImageData(0, 0, 48, 27).data;
  let brightness = 0;
  let detail = 0;
  const tones = [];
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const tone = (pixels[offset] + pixels[offset + 1] + pixels[offset + 2]) / 3;
    brightness += tone;
    tones.push(tone);
    if (offset % 192) detail += Math.abs(pixels[offset + 1] - pixels[offset - 3]);
  }
  return {
    score: 1 - Math.abs(brightness / tones.length - 130) / 130 + Math.min(1,detail / (tones.length * 30)),
    tones
  };
}
function frameDifference(previous,current) {
  let difference = 0;
  for (let index = 0; index < current.tones.length; index++) {
    difference += Math.abs(current.tones[index]-previous.tones[index]);
  }
  return difference/current.tones.length;
}
async function analyze(file,folder) {
  const isPhoto = file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(file.name);
  if (!isPhoto && !file.type.startsWith('video/') &&
      /^(text|audio)\/|^application\/(pdf|zip)$/i.test(file.type) &&
      !/\.(mp4|mov|webm|m4v|ogv|avi|mpe?g)$/i.test(file.name)) {
    throw new Error('Choose a photo or video supported by your browser.');
  }
  const url = URL.createObjectURL(file);
  try {
    const visual = await openVisual(url, isPhoto);
    let duration = isPhoto ? 15 : visual.duration;
    if (!isPhoto && !Number.isFinite(duration)) {
      // Browser-recorded files can omit a duration until the decoder seeks to the end.
      const endProbe = 86400;
      await seek(visual,endProbe);
      duration = Number.isFinite(visual.duration) ? visual.duration : visual.currentTime;
      if (duration >= endProbe) throw new Error('The video duration is unavailable.');
      await seek(visual,0);
    }
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Invalid video duration.');
    let previous = sampleFrame(visual);
    let score = previous.score;
    let highlight = 0;
    let scene;
    let activity = 0;
    const width = visual.videoWidth || visual.naturalWidth;
    const height = visual.videoHeight || visual.naturalHeight;
    let thumbnail;
    if (!isPhoto) {
      const boundaries = [0];
      const count = Math.min(10,Math.max(3,Math.ceil(duration / 2)));
      for (let index = 1; index <= count; index++) {
        const time = duration * index / (count + 1);
        await seek(visual,time);
        const sample = sampleFrame(visual);
        const difference = frameDifference(previous,sample);
        activity += difference;
        if (difference > 49) boundaries.push(duration * (index - .5) / (count + 1));
        if (sample.score > score) {
          score = sample.score;
          highlight = time;
        }
        previous = sample;
      }
      activity = Math.min(1,activity/(count*45));
      const nextBoundary = boundaries.findIndex(time => time > highlight);
      scene = nextBoundary < 0 ? [boundaries.at(-1),duration] :
        [boundaries[nextBoundary - 1],boundaries[nextBoundary]];
      await seek(visual,highlight);
      thumbnail = makeThumbnail(visual,width,height);
      visual.removeAttribute('src');
      visual.load();
    } else {
      thumbnail = makeThumbnail(visual,width,height);
    }
    media.push({id:crypto.randomUUID(),file,url,isPhoto,duration,score,highlight,scene,activity,width,height,thumbnail,folder,pinned:false});
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
const mediaSearch = byId('media-search');
const visualSearch = connectVisualSearch({openVisual,seek,releaseVisual,assets:() => media,
  onAdd:addMediaToTimeline,onTags:renderLibrary,setBusy});
const footageAnalyzer = createFootageAnalyzer({openVisual,seek,releaseVisual});
const footageReview = connectFootageAnalysis({assets:() => media,analyzer:footageAnalyzer,onAnalysis:renderLibrary,
  stage:(phase,message,value) => crew.stage(phase,message,value)});
const shotTimeline = connectShotTimeline({seek:seekShot,reorder:moveShot});
const multitrackUI = connectMultitrack({
  state:() => ({timeline,project:{media,audioAssets},captions,playhead,busy}),
  scanFootage:footageAnalyzer.scan,analysisFor:footageAnalyzer.lookup,
  mixLevels:multitrackLevels,
  seek:setPlayhead,history:restoreEdit,
  onSelection:() => previewTransform.update(),
  async importAudio(file,kind) {
    if (busy || !timeline?.enabled) return;
    const player = new Audio();
    const url = URL.createObjectURL(file);
    setBusy(true);
    try {
      let duration = await waveDuration(file);
      if (duration === undefined) {
        player.preload = 'metadata';
        await waitFor(player,'loadedmetadata',() => { player.src = url; });
        duration = player.duration;
      }
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('This audio file has no readable duration.');
      audioAssets = [...audioAssets,{id:crypto.randomUUID(),kind,file,duration}];
      updateMultitrack();
    } catch {
      throw new Error('This browser could not read the selected audio source.');
    } finally {
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  },
  commit(operation) {
    if (busy || !timeline?.enabled) return;
    const next = editTimeline(timeline,operation,projectSnapshot());
    if (next === timeline) return;
    timeline = next;
    if (operation.type === 'add-bookends' && operation.intro.trim()) {
      captions = captions.map(cue => ({
        ...cue,start:cue.start+bookendLength,end:cue.end+bookendLength,
        ...(cue.wordTiming ? {wordTiming:cue.wordTiming.map(time => time+bookendLength)} : {})
      }));
      playhead = 0;
      renderSubtitles();
    }
    updateMultitrack();
  },
  toggle() {
    if (busy) return;
    try {
      const project = projectSnapshot();
      if (!timeline) {
        project.audioAssets = ['music','narration'].filter(kind => project[kind])
          .map(kind => ({id:'legacy-source-' + kind,kind,file:project[kind]}));
      }
      timeline = validateTimeline({...(timeline ?? migrateTimeline(project)),enabled:!timeline?.enabled,customized:true},project);
      audioAssets = project.audioAssets;
      releasePreview();
      clearMultitrackPreview();
      if (!timeline.enabled && !shots.length) {
        context.clearRect(0,0,screen.width,screen.height);
        byId('empty').hidden = false;
      }
      updateMultitrack();
    } catch (error) {
      status(error.message);
    }
  }
});
let transformDraft;
const milo = connectMilo({
  state:() => ({busy,enabled:timeline?.enabled,media}),
  seek:setPlayhead,
  async compare(draft,contexts,signal) {
    if (!draft.operation || timeline !== draft.base) throw new Error('The timeline changed. Request a fresh proposal.');
    const cuts = [draft.base,draft.next];
    const [width,height] = renderDimensions(byId('ratio').value,480);
    const time = playhead;
    for (const [index,context] of contexts.entries()) {
      const renderer = newComposition(false,cuts[index]);
      try {
        context.canvas.width = Math.round(width/2);
        context.canvas.height = Math.round(height/2);
        await renderer.paint(context,time,signal);
        signal.throwIfAborted();
      } finally { renderer.clear(); }
    }
    if (timeline !== draft.base) throw new Error('The timeline changed. Request a fresh proposal.');
    return time;
  },
  async plan({purpose,audience,mood,duration,ratio,memory,reference},signal) {
    if (timeline?.enabled || !media.length || !Number.isInteger(duration) || duration < 1 || duration > 600 ||
        !['memory','cinematic','energetic'].includes(mood) || !['wide','tall','square'].includes(ratio)) {
      throw new Error('Choose a valid film brief and open the sequential editor.');
    }
    const direction = [purpose.trim(),audience.trim() ? 'For '+audience.trim() : '',
      mood === 'energetic' ? 'Quick highlights' : mood === 'cinematic' ? 'Cinematic highlights' : 'Gentle memory film']
      .filter(Boolean).join('. ');
    const base = JSON.stringify(shots);
    const before = durationOfCut();
    const sources = [...media];
    const chronology = memory ? await memorySequence(sources,signal) : [];
    const source = sources.find(asset => asset.id === reference);
    const denseReference = source && !source.isPhoto && source.duration <= 15;
    const measured = source ? referenceStyle(await footageAnalyzer.scan(source,signal,undefined,denseReference)) : undefined;
    signal.throwIfAborted();
    let planned = roughPlan(sources,{prompt:duration+' seconds. '+direction,
      seconds:measured?.pacing ?? presets[mood].seconds,points:activeCurve()});
    if (measured) planned = planned.map(shot => ({...shot,brightness:measured.brightness,contrast:measured.contrast}));
    if (memory) {
      const positions = new Map(chronology.map(({asset,source,chapter},index) => [asset.id,{index,source,chapter}]));
      planned = planned.sort((a,b) => positions.get(a.id).index-positions.get(b.id).index).map(shot => {
        const {source,chapter} = positions.get(shot.id);
        return {...shot,decision:`Chapter ${chapter} · ${source}. Adjust the order if needed.`};
      });
    }
    return {shots:planned,before,base,direction,mood,ratio,duration,memory,reference:measured};
  },
  propose(message,recentClip) {
    if (timeline?.enabled) {
      let selected = multitrackUI.selected();
      if (/^(move|reverse|remove|split) it\b/i.test(message.trim())) {
        const track = timeline.tracks.find(row => row.clips.some(clip => clip.id === recentClip));
        const clip = track?.clips.find(item => item.id === recentClip);
        if (!clip) throw new Error('Use a named command on a selected clip first. Milo remembers the last clip it edited in this session.');
        selected = {track,clip,playhead};
      }
      let operation,description,previewTime;
      if (/^suggest b[- ]?roll[.!]?$/i.test(message.trim())) {
        const track = timeline.tracks.find(row => row.type === 'overlay' && !row.locked && row.visible);
        const cue = captions.find(caption => caption.start <= playhead && playhead < caption.end);
        if (!track || !cue) throw new Error('Add an unlocked overlay track and place the playhead in a subtitle cue.');
        const used = new Set(timeline.tracks.flatMap(row => row.clips.map(clip => clip.mediaId)));
        const [match] = rankBroll(cue.text,media,used,visualSearch.inferredTags);
        if (!match) throw new Error('No unused source matched this cue. Add descriptive media notes or estimate visual tags first.');
        const {asset} = match;
        const candidate = draftShot(asset,Math.min(3,cue.end-playhead));
        operation = {type:'add-clip',trackId:track.id,clip:{kind:asset.isPhoto ? 'photo' : 'video',mediaId:asset.id,
          start:playhead,length:candidate.length,sourceStart:candidate.start,rate:1,appearance:{muted:true}}};
        description = `Insert ${mediaName(asset)} above the current cut. ${match.tagOnly ? 'Its estimated visual tags' : 'Its media details'} match words in this subtitle.`;
        previewTime = playhead;
      } else {
        operation = proposeMiloOperation(message,selected);
        description = message.trim();
        previewTime = operation.time ?? selected.clip.start;
      }
      const next = editTimeline(timeline,operation,projectSnapshot());
      return {base:timeline,next,operation,previewTime,
        description:`${description} · current cut ${timelineDuration(timeline).toFixed(1)} s · proposed cut ${timelineDuration(next).toFixed(1)} s`};
    }
    const proposed = reviseCut(message,shots,editAssets());
    return {...proposed,before:durationOfCut(),base:JSON.stringify(shots)};
  },
  apply(draft) {
    if (busy) throw new Error('Wait for Studio to finish the current operation.');
    if (draft.operation) {
      if (timeline !== draft.base || !timeline?.enabled) throw new Error('The timeline changed. Request a fresh proposal.');
      timeline = editTimeline(timeline,draft.operation,projectSnapshot());
      updateMultitrack();
      return;
    }
    if (timeline?.enabled || JSON.stringify(shots) !== draft.base ||
        draft.shots.some(shot => !media.some(asset => asset.id === shot.id))) {
      throw new Error('The cut or media changed. Request a fresh storyboard.');
    }
    if (draft.direction !== undefined) {
      byId('prompt').value = draft.direction;
      byId('style').value = draft.mood;
      byId('ratio').value = draft.ratio;
      byId('story-duration').value = draft.duration;
      if (draft.reference?.transition) byId('transition').value = draft.reference.transition.mode;
    }
    shots = draft.shots;
    playhead = 0;
    byId('storyboard').open = true;
    update();
  }
});
const social = connectSocialKit({
  state:() => ({busy,media,duration:durationOfCut(),title:byId('title').value,caption:captions.find(cue => cue.text.trim())?.text}),
  async create(profile,title) {
    setBusy(true);
    try {
      const snapshot = projectSnapshot();
      if (!snapshot.shots.length && !snapshot.timeline?.enabled) {
        snapshot.shots = roughPlan(media,{prompt:profile.seconds+' seconds',seconds:3,points:activeCurve()});
      }
      return studioLink(await createProjectDraft(snapshot,(title.slice(0,55)+' · '+profile.label).slice(0,80),
        {ratio:profile.ratio,target:profile.seconds}));
    } finally { setBusy(false); }
  },
  thumbnail:() => void exportThumbnail()
});
const captionTranslation = connectCaptionTranslation({
  state:() => ({captions,busy}),
  apply(results) {
    captions = results;
    renderSubtitles();
    updateSubtitles();
  }
});
const previewTransform = connectPreviewTransform({canvas:screen,selected:multitrackUI.selected,
  commit:multitrackUI.edit,onDraft:draft => {
    transformDraft = draft;
    requestFrame();
  }});

function updateMultitrack() {
  byId('storyboard').hidden = timeline?.enabled || !shots.length;
  refreshPlayhead();
  multitrackUI.render();
  save();
  updateOutputDetails();
  requestFrame();
}

function removeTimelineSource(match) {
  if (!timeline) return true;
  if (timeline.tracks.some(track => track.locked && track.clips.some(match))) {
    status('Unlock the tracks that use this source before removing it.');
    return false;
  }
  timeline = reconcileTransitions({...timeline,tracks:timeline.tracks.map(track => ({
    ...track,clips:track.clips.filter(clip => !match(clip)).map(clip => clip.transition ? {...clip} : clip)
  }))});
  return true;
}
const mediaDetails = connectMediaDetails((item,label,folder) => {
  item.label = label === item.file.name ? '' : label;
  item.folder = folder;
  visualSearch.updateName(item);
  render();
  save();
  (byId('media-details-' + item.id) ?? byId('media-folder-filter')).focus();
  status('Saved details for ' + mediaName(item) + '.');
});

function shotHasAudio(shot) {
  return shotAudioLevel(shot) > 0 && media.some(item => item.id === shot.id && !item.isPhoto);
}

function addMediaToTimeline(item,time) {
  if (timeline?.enabled) {
    const kind = item.isPhoto ? 'photo' : 'video';
    const track = timeline.tracks.find(track => !track.locked && (track.type === kind || track.type === 'video'));
    if (!track) {
      status('Add an unlocked ' + kind + ' track first.');
      return;
    }
    const sourceStart = item.isPhoto ? 0 : Math.max(0,Math.min(time ?? 0,item.duration-.05));
    const clip = {kind,mediaId:item.id,start:playhead,sourceStart,rate:1,
      length:Math.min(3,item.isPhoto ? 3 : item.duration-sourceStart)};
    try {
      timeline = editTimeline(timeline,{type:'add-clip',clip,trackId:track.id},projectSnapshot());
      updateMultitrack();
      status('Added ' + mediaName(item) + ' to ' + track.name + '.');
    } catch (error) { status(error.message); }
    return;
  }
  playhead = durationOfCut();
  const source = item.isPhoto || time === undefined ? item : {...item,highlight:time,scene:undefined};
  shots.push(draftShot(source,presets[byId('style').value].seconds));
  update();
  status('Added ' + mediaName(item) + ' to the timeline.');
}

function mediaThumbnail(item) {
  if (!item.thumbnail && !item.isPhoto) return undefined;
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.className = 'asset-thumbnail';
  image.src = item.thumbnail || item.url;
  return image;
}
function fileSize(bytes) {
  return bytes < 1024*1024 ? Math.max(1,Math.round(bytes/1024)) + ' KB' :
    (bytes/1024/1024).toFixed(1) + ' MB';
}
async function importFiles(files) {
  if (busy || !files.length) return;
  const folder = mediaDetails.selectedFolder();
  setBusy(true);
  const failed = [];
  const duplicates = [];
  let added = 0;
  try {
    for (const [index,file] of files.entries()) {
      crew.stage('media',`Milo is checking source ${index+1} of ${files.length}.`,index/files.length);
      status('Milo is checking ' + file.name + '…');
      try {
        const existing = await findDuplicateMedia(file,media);
        if (existing) {
          duplicates.push(file.name + ' matches ' + mediaName(existing));
          continue;
        }
        await analyze(file,folder);
        added++;
      } catch (error) {
        failed.push(file.name + ' (' + (error.message || 'could not decode') + ')');
      }
    }
    status([
      added ? 'Added ' + added + (added === 1 ? ' file.' : ' files.') : '',
      duplicates.length ? 'Skipped ' + duplicates.length + (duplicates.length === 1 ? ' duplicate' : ' duplicates') +
        ' (' + duplicates.slice(0,3).join(', ') + (duplicates.length > 3 ? ', …' : '') + ').' : '',
      failed.length ? 'Could not open ' + failed.join(', ') + '.' : ''
    ].filter(Boolean).join(' '));
    if (added) save();
    crew.stage(added ? 'ready' : failed.length ? 'error' : 'ready',
      added ? 'Sources are ready. Add them to the timeline or ask Milo for a storyboard.' : 'Review the import message and try again if needed.');
  } finally {
    render();
    setBusy(false);
  }
}

function button(symbol, label, handler) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'icon';
  element.textContent = symbol;
  element.setAttribute('aria-label', label);
  element.addEventListener('click', handler);
  return element;
}
function durationOfCut() {
  if (timeline?.enabled) return timelineDuration(timeline);
  return shots.reduce((time,shot) => time + shot.length,0);
}
function shotAt(time) {
  let start = 0;
  for (const [index,shot] of shots.entries()) {
    const end = start + shot.length;
    if (time < end || index === shots.length - 1) {
      return {shot,index,start,offset:Math.min(shot.length,Math.max(0,time-start))};
    }
    start = end;
  }
}
function refreshPlayhead(updateControls = true) {
  const duration = durationOfCut();
  playhead = Math.min(playhead,duration);
  byId('scrub').max = String(duration);
  byId('scrub').value = String(playhead);
  byId('scrub-time').textContent = playhead.toFixed(2) + ' / ' + duration.toFixed(2) + ' s';
  const index = shotAt(playhead)?.index;
  shotTimeline.setPosition(playhead,duration,index);
  multitrackUI.setPosition(playhead);
  Array.from(byId('timeline').children).forEach((row,number) => {
    row.classList.toggle('current-shot',number === index);
  });
  if (updateControls) controls();
}
function setPlayhead(time) {
  playhead = time;
  refreshPlayhead();
  requestFrame();
}
function seekShot(index) {
  const start = shots.slice(0,index).reduce((total,shot) => total+shot.length,0);
  setPlayhead(start + shots[index].length/2);
}
function restoreEdit(direction) {
  flushPendingText();
  const previous = editHistory.move(direction,playhead);
  if (!previous) return;
  loadProjectState(previous.project);
  playhead = previous.playhead;
  byId('review-status').textContent = '';
  byId('review-findings').replaceChildren();
  renderSubtitles();
  render();
  persistProject(false);
  requestFrame();
  status(direction === 'undo' ? 'Edit undone.' : 'Edit redone.');
}
function moveShot(index,next) {
  if (busy || index === next || next < 0 || next >= shots.length) return;
  const [shot] = shots.splice(index,1);
  shots.splice(next,0,shot);
  update();
}
function removeShot(index) {
  shots.splice(index,1);
  update();
}
function splitAtPlayhead() {
  const selected = shotAt(playhead);
  if (!selected || selected.offset < .15 || selected.shot.length - selected.offset < .15) return;
  const {shot,index,offset} = selected;
  const photo = media.find(item => item.id === shot.id).isPhoto;
  const first = {...shot,length:offset};
  const second = {...shot,start:photo ? 0 : sourceTime(shot,offset),length:shot.length-offset};
  if (photo && shot.photoMotion && shot.photoMotion !== 'none') {
    const start = shot.motionStart ?? 0;
    const end = shot.motionEnd ?? 1;
    first.motionEnd = second.motionStart = start + (end-start)*offset/shot.length;
  }
  shots.splice(index,1,first,second);
  update();
  status('Shot split at ' + playhead.toFixed(2) + ' seconds.');
}
function update() {
  if (replacementTarget) clearReplacementOptions();
  byId('review-status').textContent = '';
  byId('review-findings').replaceChildren();
  render();
  save();
  requestFrame();
}
function renderLibrary() {
  footageReview.sync();
  visualSearch.syncSources();
  const library = byId('library');
  library.replaceChildren();
  const query = mediaSearch.value.trim().toLowerCase();
  for (const item of media) {
    const label = mediaName(item);
    if (!mediaDetails.inFolder(item) ||
      !(label.toLowerCase().includes(query) || item.file.name.toLowerCase().includes(query) ||
        visualSearch.matchesTags(item.id,query) || footageAnalyzer.lookup(item)?.mood.join(' ').includes(query))) continue;
    const row = document.createElement('li');
    const info = document.createElement('div');
    info.className = 'asset-info';
    const name = document.createElement('strong');
    name.textContent = label;
    const details = document.createElement('small');
    details.textContent = [item.isPhoto ? 'Photo' : item.duration.toFixed(1) + ' s',
      item.width && item.height ? item.width + ' × ' + item.height : null,fileSize(item.file.size),item.folder]
      .filter(Boolean).join(' · ');
    const thumbnail = mediaThumbnail(item);
    if (thumbnail) row.append(thumbnail);
    info.append(name,details);
    const actions = document.createElement('div');
    actions.className = 'media-actions';
    const pin = button(item.pinned ? '★' : '☆','Keep ' + label + ' in rough cuts',() => {
      item.pinned = !item.pinned;
      pin.textContent = item.pinned ? '★' : '☆';
      pin.setAttribute('aria-pressed',String(item.pinned));
      controls();
      save();
    });
    pin.setAttribute('aria-pressed',String(Boolean(item.pinned)));
    const edit = button('Details','Open media details for ' + label,() => mediaDetails.open(item));
    edit.classList.add('media-details-button');
    edit.id = 'media-details-' + item.id;
    actions.append(edit,pin,button('+','Add ' + label + ' to timeline',() => addMediaToTimeline(item)),
      button('×','Remove ' + label,() => {
        if (!removeTimelineSource(clip => clip.mediaId === item.id)) return;
        URL.revokeObjectURL(item.url);
        media = media.filter(asset => asset !== item);
        visualSearch.remove(item.id);
        if (proposedStory?.includes(item.id)) { proposedStory = undefined; renderProposal(); }
        shots = shots.filter(shot => shot.id !== item.id);
        update();
      }));
    row.append(info,actions);
    library.append(row);
  }
  byId('media-filter-status').hidden = Boolean(!media.length || library.children.length);
}
function render() {
  previewPerformance.sync(media);
  mediaDetails.updateFolders(media);
  renderLibrary();
  const timeline = byId('timeline');
  timeline.replaceChildren();
  const assets = editAssets();
  shotTimeline.render(shots,assets);
  for (const [index, shot] of shots.entries()) {
    const item = assets.get(shot.id);
    const row = document.createElement('li');
    const heading = document.createElement('div');
    heading.className = 'shot-head';
    const name = document.createElement('strong');
    name.textContent = mediaName(item);
    heading.append(name,button('▷','Preview shot ' + (index + 1),() => seekShot(index)));
    for (const [offset, symbol] of [[-1,'↑'],[1,'↓']]) {
      const next = index + offset;
      if (next < 0 || next >= shots.length) continue;
      heading.append(button(symbol,'Move ' + mediaName(item) + (offset < 0 ? ' earlier' : ' later'),() => moveShot(index,next)));
    }
    heading.append(button('×','Remove shot ' + (index+1),() => removeShot(index)));
    const inputs = document.createElement('div');
    inputs.className = 'shot-controls';
    for (const [label, key] of [['Start (s)','start'],['Length (s)','length'],['On-screen text','caption']]) {
      if (item.isPhoto && key === 'start') continue;
      const wrapper = document.createElement('label');
      wrapper.textContent = label;
      const input = document.createElement('input');
      input.value = key === 'caption' ? shot[key] : Number(shot[key].toFixed(2));
      if (key !== 'caption') {
        input.type = 'number';
        input.step = '.01';
        const length = (item.duration-shot.start)/shotRate(shot);
        input.min = key === 'start' ? '0' : String(Math.min(.15,length));
        input.max = String(key === 'start' ? Math.max(0,item.duration - Math.min(.15,shot.length)*shotRate(shot)) : length);
      } else {
        input.maxLength = 100;
      }
      input.addEventListener('change', () => {
        if (key !== 'caption' && !Number.isFinite(input.valueAsNumber)) {
          input.value = Number(shot[key].toFixed(2));
          return;
        }
        if (key === 'caption') shot.caption = input.value;
        else if (key === 'start') {
          shot.start = Math.min(Number(input.max),Math.max(0,input.valueAsNumber));
          shot.length = Math.min(shot.length,(item.duration-shot.start)/shotRate(shot));
        } else {
          shot.length = Math.min(Number(input.max),Math.max(.15,input.valueAsNumber));
        }
        update();
      });
      wrapper.append(input);
      inputs.append(wrapper);
    }
    const transforms = document.createElement('div');
    transforms.className = 'shot-transforms';
    const framing = document.createElement('label');
    framing.textContent = 'Framing';
    const fit = document.createElement('select');
    for (const [value,label] of [['contain','Fit'],['cover','Fill frame']]) fit.add(new Option(label,value));
    fit.value = shot.fit ?? 'contain';
    fit.addEventListener('change',() => {
      shot.fit = fit.value;
      update();
    });
    framing.append(fit);
    const flip = button('Flip','Flip shot ' + (index+1) + ' horizontally',() => {
      shot.flip = !shot.flip;
      update();
    });
    flip.setAttribute('aria-pressed',String(Boolean(shot.flip)));
    transforms.append(framing,button('Rotate','Rotate shot ' + (index+1) + ' clockwise',() => {
      shot.rotation = ((shot.rotation ?? 0)+90)%360;
      update();
    }),flip);
    const changeAppearance = (key,value) => {
      shot[key] = value;
      if (key === 'photoMotion') {
        shot.motionStart = 0;
        shot.motionEnd = 1;
      }
      if (shotAt(playhead)?.index === index) {
        controls();
        requestFrame();
      } else {
        seekShot(index);
      }
      save();
    };
    transforms.append(playbackControl(shot,item.isPhoto,value => {
      if (item.isPhoto) {
        changeAppearance('photoMotion',value);
        return;
      }
      shot.length *= shotRate(shot)/value;
      shot.rate = value;
      playhead = shots.slice(0,index).reduce((total,entry) => total+entry.length,0) + shot.length/2;
      update();
      byId('timeline').children[index].querySelector('.shot-playback-control')?.focus();
      status('Clip speed set to ' + value + '×.' + (captions.length ? ' Review subtitle timing on the updated timeline.' : ''));
    }));
    row.append(heading,inputs,transforms,appearanceControls(shot,changeAppearance,true),
      appearanceControls(shot,changeAppearance,false),textStyleControls(shot.titleStyle,
        (key,value) => changeAppearance('titleStyle',{...shot.titleStyle,[key]:value}),true));
    if (!item.isPhoto) row.append(shotAudioControls(shot,(key,value) => {
      shot[key] = value;
      byId('review-status').textContent = '';
      byId('review-findings').replaceChildren();
      controls();
      save();
    }));
    timeline.append(row);
  }
  if (!shots.length) {
    if (!scrubbing) releasePreview();
    byId('empty').hidden = false;
    context.clearRect(0,0,screen.width,screen.height);
  }
  renderStoryboard();
  renderStoryNotes();
  drawBeatWave();
  refreshPlayhead();
  multitrackUI.render();
  updateOutputDetails();
}
function renderStoryboard() {
  const panel = byId('storyboard');
  panel.hidden = timeline?.enabled || !shots.length;
  const board = byId('storyboard-scenes');
  board.replaceChildren();
  let at = 0;
  for (const [index,shot] of shots.entries()) {
    const item = media.find(asset => asset.id === shot.id);
    const start = at;
    at += shot.length;
    const scene = document.createElement('li');
    const thumbnail = mediaThumbnail(item);
    if (thumbnail) scene.append(thumbnail);
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = index === 0 ? 'Opening shot' : index === shots.length-1 ? 'Closing shot' : 'Shot ' + (index+1);
    const name = document.createElement('span');
    name.className = 'hint';
    name.textContent = mediaName(item);
    const time = document.createElement('small');
    time.textContent = start.toFixed(2) + '–' + at.toFixed(2) + ' s';
    info.append(title,name,time);
    if (shot.decision) {
      const reason = document.createElement('small');
      reason.className = 'cut-decision';
      reason.textContent = shot.decision + (item.isPhoto ? '' :
        ' Uses ' + shot.start.toFixed(2) + '–' + sourceTime(shot,shot.length).toFixed(2) + ' s of the source.');
      info.append(reason);
    }
    const actions = document.createElement('div');
    actions.className = 'storyboard-actions';
    actions.append(button('▷','Preview storyboard shot ' + (index+1),() => setPlayhead(start+shot.length/2)));
    if (index > 0) actions.append(button('↑','Move storyboard shot ' + (index+1) + ' earlier',() => moveShot(index,index-1)));
    if (index < shots.length-1) actions.append(button('↓','Move storyboard shot ' + (index+1) + ' later',() => moveShot(index,index+1)));
    actions.append(button('×','Remove storyboard shot ' + (index+1),() => removeShot(index)));
    scene.append(info,actions);
    board.append(scene);
  }
  const used = new Set(shots.map(shot => shot.id));
  const unused = media.filter(item => !used.has(item.id));
  const note = byId('cut-unused');
  note.hidden = !unused.length;
  note.textContent = unused.length ? unused.length + ' outside this cut · ' +
    unused.slice(0,5).map(mediaName).join(', ') + (unused.length > 5 ? '…' : '') : '';
}

function clearReplacementOptions() {
  replacementTarget = undefined;
  byId('replacement-options').replaceChildren();
  byId('replacement-status').textContent = '';
}
function updateReplacementTarget(selection) {
  const selected = selection && media.find(item => item.id === selection.shot.id);
  const target = byId('replace-shot-target');
  const description = !selected ? 'Add footage to the timeline, then move the playhead to a shot.' :
    'Shot ' + (selection.index+1) + ' · ' + mediaName(selected) +
    (selected.pinned ? ' · Starred media is protected.' : ' · Keep its length and try different footage.');
  if (target.textContent !== description) target.textContent = description;
  byId('suggest-replacement').disabled = busy || !selected || selected.pinned || media.length < 2;
  if (replacementTarget && (selection?.shot !== replacementTarget.shot || selected?.pinned)) {
    clearReplacementOptions();
  }
}

function suggestReplacement() {
  const selection = shotAt(playhead);
  if (!selection || byId('suggest-replacement').disabled) return;
  const points = activeCurve();
  const energy = points ? energyAt(points,(selection.start+selection.shot.length/2)/durationOfCut()) : undefined;
  const options = replacementOptions(selection.shot,media,shots,energy);
  replacementTarget = selection;
  const list = byId('replacement-options');
  list.replaceChildren();
  for (const item of options) {
    const row = document.createElement('li');
    const thumbnail = mediaThumbnail(item);
    const name = document.createElement('strong');
    name.textContent = mediaName(item);
    const use = button('Use shot','Replace with ' + mediaName(item),() => {
      const current = shotAt(playhead);
      if (busy || current?.shot !== selection.shot || current.index !== selection.index || !media.includes(item)) return;
      shots[selection.index] = replaceShotSource(selection.shot,item);
      update();
      byId('replacement-status').textContent = 'Replaced shot ' + (selection.index+1) + ' with ' + mediaName(item) + '.' +
        (captions.length ? ' Review the subtitles for this shot.' : '');
      byId('suggest-replacement').focus();
    });
    use.className = 'button secondary small';
    if (thumbnail) row.append(thumbnail);
    row.append(name,use);
    list.append(row);
  }
  byId('replacement-status').textContent = options.length ?
    'Choose footage that covers the selected shot’s duration.' : 'No other source is long enough for this shot.';
}
function renderStoryNotes() {
  const pane = byId('story-notes');
  pane.replaceChildren();
  for (const asset of media) {
    const label = document.createElement('label');
    label.textContent = mediaName(asset);
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 180;
    input.value = asset.storyNote ?? '';
    input.placeholder = 'What happens in this clip?';
    input.addEventListener('input',() => {
      asset.storyNote = input.value;
      queueTextSave();
    });
    input.addEventListener('change',flushPendingText);
    label.append(input);
    pane.append(label);
  }
}
function renderProposal() {
  const board = byId('story-proposal');
  board.replaceChildren();
  byId('apply-story').hidden = !proposedStory;
  for (const id of proposedStory ?? []) {
    const asset = media.find(item => item.id === id);
    const row = document.createElement('li');
    row.textContent = mediaName(asset) + (asset.pinned ? ' · Must include' : '');
    board.append(row);
  }
}
function storyLength() {
  return Math.min(999,Math.max(1,Number(byId('story-duration').value) || 30));
}
async function generateStory() {
  if (busy || media.length < 2) return;
  const report = message => { byId('story-status').textContent = message; };
  const candidates = storyCandidates(media,shots,captions);
  storyPlanning = new AbortController();
  proposedStory = undefined;
  renderProposal();
  setBusy(true);
  crew.stage('story','Milo is planning an order for the footage.');
  try {
    const direction = byId('prompt').value.trim().slice(0,800) || 'Create a clear story with a beginning, middle, and ending.';
    const style = byId('style').selectedOptions[0].textContent;
    const {signal} = storyPlanning;
    const scores = await requestStory(candidates,direction,storyLength(),style,signal,report);
    signal.throwIfAborted();
    proposedStory = orderStory(candidates,scores,storyLength(),media.filter(asset => asset.pinned).map(asset => asset.id));
    renderProposal();
    report('Review Milo’s proposed order before applying it.');
    crew.stage('ready','Milo has a proposed story order to review.');
  } catch (error) {
    report(storyPlanning.signal.aborted ? 'Story planning cancelled.' : error.message);
    crew.stage('error','Story planning stopped. You can restart it or arrange the footage by hand.');
  } finally {
    storyPlanning = undefined;
    setBusy(false);
  }
}
function applyStory() {
  if (busy || !proposedStory?.length) return;
  const selected = proposedStory.map(id => media.find(asset => asset.id === id)).filter(Boolean);
  if (!selected.length) return;
  const target = storyLength();
  const points = activeCurve();
  const lengths = paceLengths(selected.length,target/selected.length,points,target);
  shots = selected.map((asset,index) => ({
    ...draftShot(asset,lengths[index]),
    decision:(asset.pinned ? 'Kept because it was starred.' :
      index === 0 ? 'The story model placed this in the opening.' :
      index === selected.length-1 ? 'The story model placed this in the ending.' :
      'The story model selected this for the middle.') + (points ? ' Pacing follows the curve.' : '')
  }));
  playhead = 0;
  proposedStory = undefined;
  renderProposal();
  byId('storyboard').open = true;
  update();
  byId('story-status').textContent = 'Story applied · ' + durationOfCut().toFixed(1) + ' seconds.' +
    (captions.length ? ' Review or regenerate your existing subtitles for the new order.' : '');
}

function makeCut() {
  playhead = 0;
  shots = roughPlan(media,{prompt:byId('prompt').value,seconds:presets[byId('style').value].seconds,points:activeCurve()});
  update();
  status('Rough cut ready · ' + shots.length + ' shots · ' + durationOfCut().toFixed(1) + ' seconds. See edit decisions in Storyboard.');
}

function updateSubtitles() {
  controls();
  save();
  requestFrame();
}

function renderSubtitles() {
  const list = byId('caption-list');
  list.replaceChildren();
  captions.forEach((cue,index) => {
    const row = document.createElement('li');
    row.className = 'caption-row';
    for (const [label,key] of [['Start (s)','start'],['End (s)','end'],['Subtitle text','text']]) {
      const wrapper = document.createElement('label');
      wrapper.textContent = label;
      const input = document.createElement(key === 'text' ? 'textarea' : 'input');
      input.value = String(cue[key]);
      if (key === 'text') {
        wrapper.className = 'caption-copy';
        input.rows = 2;
        input.addEventListener('input',() => {
          cue.text = input.value;
          cue.generated = false;
          delete cue.wordTiming;
          queueTextSave();
          requestFrame();
        });
        input.addEventListener('change',flushPendingText);
        row.append(button('×','Remove subtitle ' + (index+1),() => {
          captions.splice(index,1);
          renderSubtitles();
          updateSubtitles();
        }));
      } else {
        input.type = 'number';
        input.step = '.001';
        input.min = '0';
        input.addEventListener('change',() => {
          const value = input.valueAsNumber;
          if (!Number.isFinite(value) || value < 0 || (key === 'start' ? value >= cue.end : value <= cue.start)) {
            input.value = String(cue[key]);
            status('Subtitle end must be after its start.');
            return;
          }
          cue[key] = value;
          cue.generated = false;
          delete cue.wordTiming;
          updateSubtitles();
        });
      }
      wrapper.append(input);
      row.append(wrapper);
    }
    list.append(row);
  });
  controls();
}

function addSubtitle() {
  const duration = durationOfCut();
  if (busy || playhead >= duration) return;
  captions.push({start:Math.round(playhead*1000)/1000,end:Math.round(Math.min(duration,playhead+2.5)*1000)/1000,text:''});
  renderSubtitles();
  updateSubtitles();
  byId('caption-list').lastElementChild.querySelector('textarea').focus();
}

async function importSubtitles(file) {
  if (!file || busy) return;
  setBusy(true);
  try {
    if (file.size > 2*1024*1024) {
      status('Choose an SRT or WebVTT file under 2 MiB.');
      return;
    }
    const {cues,skipped} = readCaptions(await file.text());
    if (cues.length) {
      captions = [...captions,...cues].sort((a,b) => a.start-b.start);
      renderSubtitles();
      save();
    }
    status(cues.length ? 'Imported ' + cues.length + (cues.length === 1 ? ' subtitle' : ' subtitles') +
      (skipped ? ' (' + skipped + ' invalid entries skipped).' : '.') : 'This file has no readable SRT or WebVTT subtitles.');
  } catch {
    status('Could not read the subtitle file.');
  } finally {
    setBusy(false);
    requestFrame();
  }
}

async function generateCaptions() {
  if (busy || byId('auto-captions').disabled) return;
  const progress = message => { byId('speech-status').textContent = message; };
  transcription = new AbortController();
  const {signal} = transcription;
  const language = byId('caption-language').value;
  const alignWords = byId('caption-word-timing').checked;
  setBusy(true);
  crew.stage('captions','The crew is listening for speech.');
  try {
    let audio, skipped;
    const duration = durationOfCut();
    if (timeline?.enabled) {
      if (duration > 120) throw new Error('Caption generation for multitrack cuts supports up to two minutes.');
      progress('Rendering narration and clip audio for captioning…');
      const mix = await renderMultitrackMix({timeline,media,audioAssets,signal,levels:{...multitrackLevels(),music:0}},
        {rate:speechSampleRate,allowEmpty:true});
      audio = speechMix(mix.buffer);
      skipped = mix.skipped;
    } else ({audio,skipped} = await collectSpeech(shots,media,signal,progress));
    signal.throwIfAborted();
    if (!audio) {
      progress('No readable clip audio was found. Try a video with speech.');
      return;
    }
    const {chunks,wordTiming} = await recognizeSpeech(audio,language,signal,progress,alignWords);
    signal.throwIfAborted();
    const generated = wordTiming ? timedWordCues(chunks,duration) : timedCues(chunks,duration);
    if (!generated.length) {
      progress('No speech was recognized. Try choosing a language or review the clip audio.');
      return;
    }
    captions = [...captions.filter(cue => !cue.generated),...generated].sort((a,b) => a.start-b.start);
    renderSubtitles();
    save();
    progress('Added ' + generated.length + (generated.length === 1 ? ' subtitle.' : ' subtitles.') +
      (skipped ? ' Audio could not be read from ' + skipped + (skipped === 1 ? ' shot.' : ' shots.') : '') +
      (generated.some(cue => cue.wordTiming) ? ' Word timings are speech-model estimates.' :
        alignWords ? ' Only cue timing was available.' : '')+' Review the text and timing before exporting.');
  } catch (error) {
    progress(signal.aborted ? 'Caption generation cancelled.' : error.message || 'Caption generation failed. Try again.');
  } finally {
    crew.stage('ready','Review caption timing in the subtitle list.');
    transcription = undefined;
    setBusy(false);
    requestFrame();
  }
}

function downloadSubtitles(format) {
  const {count,content} = subtitleFile(captions,format,durationOfCut());
  if (!count) {
    status('Add subtitle text within the film to download a subtitle file.');
    return;
  }
  const url = URL.createObjectURL(new Blob([content],{type:format === 'vtt' ? 'text/vtt' : 'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  const title = byId('title').value.trim().replace(/[^\p{L}\p{N}_ -]/gu,'');
  link.download = (title || 'clipmochi') + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

function paint(visual,shot,offset,preset,time,{target = context,opacity = 1,outgoing,transition,progress = 1} = {}) {
  drawShotImage(target,visual,shot,preset,opacity,offset);
  overlayOutgoing(target,outgoing,transition,progress);
  const subtitle = showSubtitles ? subtitlesAt(captions,time) : '';
  drawTitle(target,shot,offset,Boolean(subtitle),opacity);
  drawSubtitles(target,subtitle,subtitleStyle,subtitle && subtitleStyle.animation ? subtitleTiming(captions,time) : undefined);
}

function sourceFrame(shot,offset,item) {
  return Math.min(Math.max(0,item.duration-.02),sourceTime(shot,offset));
}

function captureOutgoing(visual,shot,preset,width,height) {
  const frame = document.createElement('canvas');
  frame.width = width;
  frame.height = height;
  drawShotImage(frame.getContext('2d'),visual,shot,preset,1,shot.length);
  return frame;
}

async function readOutgoingFrame(shot,preset,width,height) {
  const item = media.find(asset => asset.id === shot.id);
  const visual = await openVisual(item.url,item.isPhoto);
  try {
    if (!item.isPhoto) await seek(visual,sourceFrame(shot,shot.length,item));
    return captureOutgoing(visual,shot,preset,width,height);
  } finally {
    if (!item.isPhoto) {
      visual.removeAttribute('src');
      visual.load();
    }
  }
}
let previewOutgoing;
async function stillTransition({shot,index,offset},preset,width,height,useCache) {
  const transition = byId('transition').value;
  const previous = shots[index-1];
  const duration = transitionDuration(transition,previous,shot);
  if (offset >= duration) return {};
  const key = JSON.stringify([previous,preset.filter,width,height]);
  let outgoing;
  if (useCache && previewOutgoing?.key === key) {
    outgoing = previewOutgoing.frame;
  } else {
    outgoing = await readOutgoingFrame(previous,preset,width,height);
    if (useCache) previewOutgoing = {key,frame:outgoing};
  }
  return {outgoing,transition,progress:offset/duration};
}
let previewVisual;
let previewAsset;
let multitrackPreview;
let multitrackPreviewInputs;
let stillRequest;
const previewPerformance = connectPreviewPerformance({projectId,openVisual,seek,releaseVisual,changed() {
  clearMultitrackPreview();
  requestFrame();
}});
addEventListener('pagehide',clearMultitrackPreview);
function clearMultitrackPreview() {
  multitrackPreview?.clear();
  multitrackPreview = undefined;
}

function newComposition(usePreview = false,model = timeline) {
  return createMultitrackComposition({openVisual,seek,timeline:model,media,preset:presets[byId('style').value],
    captions:showSubtitles ? captions : [],subtitleStyle,preview:usePreview ? previewPerformance.input() : undefined});
}

function currentComposition() {
  const inputs = [timeline,media,byId('style').value,showSubtitles,captions,subtitleStyle];
  if (!multitrackPreview || inputs.some((input,index) => input !== multitrackPreviewInputs[index])) {
    clearMultitrackPreview();
    multitrackPreview = newComposition(true);
    multitrackPreviewInputs = inputs;
  }
  return multitrackPreview;
}

function releasePreview() {
  if (previewVisual instanceof HTMLVideoElement) {
    previewVisual.removeAttribute('src');
    previewVisual.load();
  }
  previewVisual = undefined;
  previewAsset = undefined;
}
function requestFrame() {
  previewRequest++;
  stillRequest?.abort();
  if (!scrubbing && !busy && (timeline?.enabled || shots.length)) void drawStill();
}
async function drawStill() {
  scrubbing = true;
  try {
    while (!busy && (timeline?.enabled || shots.length) && paintedRequest !== previewRequest) {
      const revision = previewRequest;
      paintedRequest = revision;
      const time = playhead;
      if (timeline?.enabled) {
        const [width,height] = previewFrames[byId('ratio').value];
        stillRequest = new AbortController();
        try {
          if (screen.width !== width || screen.height !== height) {
            screen.width = width;
            screen.height = height;
          }
          const current = () => revision === previewRequest && !busy;
          const shown = await currentComposition().paint(context,time,stillRequest.signal,current,transformDraft);
          if (current()) byId('empty').hidden = shown;
        } catch (error) {
          if (revision === previewRequest && error.name !== 'AbortError') status(error.message || 'Could not preview that frame.');
        } finally { stillRequest = undefined; }
        continue;
      }
      const selection = shotAt(time);
      const {shot,offset} = selection;
      const item = media.find(asset => asset.id === shot.id);
      try {
        if (previewAsset !== item) {
          releasePreview();
          previewVisual = await openVisual(item.url,item.isPhoto);
          previewAsset = item;
        }
        if (!item.isPhoto) await seek(previewVisual,sourceFrame(shot,offset,item));
        if (busy || revision !== previewRequest) continue;
        const [width,height] = previewFrames[byId('ratio').value];
        const preset = presets[byId('style').value];
        const composition = await stillTransition(selection,preset,width,height,true);
        if (busy || revision !== previewRequest) continue;
        if (screen.width !== width || screen.height !== height) {
          screen.width = width;
          screen.height = height;
        }
        paint(previewVisual,shot,offset,preset,time,composition);
        byId('empty').hidden = true;
      } catch (error) {
        releasePreview();
        if (revision === previewRequest && !busy) status(error.message || 'Could not preview this frame.');
      }
    }
  } finally {
    scrubbing = false;
    if (!shots.length) releasePreview();
  }
}
async function exportThumbnail() {
  const advanced = timeline?.enabled;
  const selection = advanced ? undefined : shotAt(playhead);
  if (busy || (!selection && (!advanced || !durationOfCut()))) return;
  const time = playhead;
  setBusy(true);
  let visual;
  const renderer = advanced ? newComposition() : undefined;
  try {
    status('Preparing your thumbnail…');
    const frame = document.createElement('canvas');
    [frame.width,frame.height] = renderDimensions(byId('ratio').value,byId('resolution').value);
    const target = frame.getContext('2d');
    if (advanced) {
      await renderer.paint(target,time);
    } else {
      const {shot,offset} = selection;
      const item = media.find(asset => asset.id === shot.id);
      visual = await openVisual(item.url,item.isPhoto);
      if (!item.isPhoto) await seek(visual,sourceFrame(shot,offset,item));
      const preset = presets[byId('style').value];
      const composition = await stillTransition(selection,preset,frame.width,frame.height,false);
      paint(visual,shot,offset,preset,time,{...composition,target});
    }
    const file = await new Promise(resolve => frame.toBlob(resolve,'image/png'));
    if (!file) throw new Error('This browser could not create a PNG.');
    const href = URL.createObjectURL(file);
    const link = document.createElement('a');
    const title = byId('title').value.trim().replace(/[^\p{L}\p{N}_ -]/gu,'');
    link.href = href;
    link.download = (title || 'clipmochi') + '-thumbnail.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href),10000);
    status('Thumbnail ready · PNG · ' + frame.width + ' × ' + frame.height + ' px');
  } catch (error) {
    status(error.message || 'Could not export the selected frame.');
  } finally {
    renderer?.clear();
    if (visual instanceof HTMLVideoElement) {
      visual.removeAttribute('src');
      visual.load();
    }
    setBusy(false);
    requestFrame();
  }
}

let cancelPlayback;
async function playMultitrack(record) {
  const duration = durationOfCut();
  if (busy || !duration) return;
  const controller = new AbortController();
  const {signal} = controller;
  const renderer = newComposition(!record);
  const cancelWhenHidden = () => {
    if (document.hidden) controller.abort(new DOMException('Keep the Studio visible while rendering.','AbortError'));
  };
  clearMultitrackPreview();
  cancelPlayback = () => controller.abort(new DOMException('Multitrack operation cancelled.','AbortError'));
  document.addEventListener('visibilitychange',cancelWhenHidden);
  setBusy(true);
  if (record) crew.stage('export','The crew is preparing your film.');
  byId('stop-render').hidden = false;
  byId('stop-render').textContent = record ? 'Cancel export' : 'Stop preview';
  byId('download').hidden = true;
  const from = playhead >= duration-.01 ? 0 : playhead;
  const levels = multitrackLevels();
  const ratio = byId('ratio').value;
  const resolution = byId('resolution').value;
  const [width,height] = record ? renderDimensions(ratio,resolution) : previewFrames[ratio];
  screen.width = width;
  screen.height = height;
  let audioContext;
  let fallback = '';
  try {
    renderer.validate();
    status(record ? 'Preparing your multitrack export…' : 'Preparing preview…');
    let previousPercent;
    const progress = time => {
      playhead = time;
      refreshPlayhead(false);
      const percent = Math.floor(time/duration*100);
      if (record && previousPercent !== percent) {
        previousPercent = percent;
        status('Rendering multitrack video · ' + percent + '%');
        crew.stage('export','The crew is rendering your film.',percent/100);
      }
    };
    const paint = async (time,abortSignal) => {
      byId('empty').hidden = await renderer.paint(context,time,abortSignal);
    };
    const options = {duration,paint,signal,progress,levels,entries:[],fps:Number(byId('frame-rate').value)};
    const hasAudio = audibleClips(timeline,media,levels).length > 0;
    const mixOptions = {timeline,media,audioAssets,levels,signal};
    let skipped = 0;
    const note = () => skipped ? ' · ' + skipped + ' audio clip(s) could not be decoded' : '';
    const prepareRealtime = async () => {
      if (!hasAudio) return options;
      const RealtimeContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (typeof RealtimeContext !== 'function') throw new Error('Multitrack audio mixing is unavailable in this browser.');
      audioContext = new RealtimeContext();
      status('Starting audio output…');
      await exportStage(() => audioContext.resume(),signal,5000,
        'Audio output did not start. Check that this browser has a working audio output device.');
      status('Preparing multitrack audio…');
      const mix = await exportStage(() => prepareMultitrackAudio(audioContext,mixOptions),signal,30000,
        'Audio preparation timed out. Try a smaller audio source or another format.');
      skipped = mix.skipped;
      if (!mix.entries.length) {
        void audioContext.close().catch(() => {});
        audioContext = undefined;
      }
      return {...options,audioContext,entries:mix.entries};
    };
    if (record) {
      const choice = byId('video-format').value;
      const bitrate = videoBitrate(resolution,byId('video-quality').value,ratio);
      const exact = byId('export-timing').value === 'timestamp';
      let file, format;
      if (exact) {
        try {
          const prepareAudio = hasAudio ? async rate => {
            if (!globalThis.AudioEncoder || !globalThis.AudioData) throw new Error('This browser has no WebCodecs audio encoder.');
            status('Rendering the offline audio mix…');
            const mix = await renderMultitrackMix(mixOptions,{rate,allowEmpty:true});
            skipped = mix.skipped;
            return mix.buffer;
          } : undefined;
          format = choice === 'mp4' ? 'mp4' : 'webm';
          file = await encodeDeterministicVideo({...options,canvas:screen,bitrate,format,prepareAudio});
        } catch (error) {
          signal.throwIfAborted();
          fallback = error.message;
        }
      }
      if (!file) {
        if (fallback) status(fallback+' Switching to real-time recording…');
        ({file,format} = await recordComposition({...await prepareRealtime(),canvas:screen,choice,bitrate,
          retry:format => status('Restarting export in ' + format.toUpperCase() + '…')}));
      }
      downloadOutput(file,format);
      const timing = exact ? fallback ? ' · Real-time fallback: ' + fallback : ' · Timestamp-based' : '';
      status('Film ready · ' + format.toUpperCase() + ' · ' + width + ' × ' + height + ' px' + timing + note());
    } else {
      await playComposition({...await prepareRealtime(),from,destination:audioContext?.destination});
      status('Preview finished' + note() + '.');
    }
  } catch (error) {
    const message = error.message || 'Could not play or render the multitrack cut.';
    status(fallback && !signal.aborted ? fallback+' Real-time recording also stopped. '+message : message);
    if (record) crew.stage('error','Rendering stopped. Review the export message and try again.');
  } finally {
    controller.abort();
    renderer.clear();
    if (audioContext) void audioContext.close().catch(() => {});
    cancelPlayback = undefined;
    document.removeEventListener('visibilitychange',cancelWhenHidden);
    byId('stop-render').hidden = true;
    setBusy(false);
    requestFrame();
  }
}

async function playSequence(record,retryFormat) {
  if (timeline?.enabled) {
    await playMultitrack(record);
    return;
  }
  if (busy || !shots.length) return;
  const levels = audioSettings();
  const voice = voiceSettings();
  const cutDuration = durationOfCut();
  const useMusic = soundtrack && levels.music > 0;
  const useClipAudio = levels.clip > 0 && shots.some(shotHasAudio);
  const useVoice = voice.file && voice.volume > 0 && voice.start < cutDuration;
  const availableFormats = supportedFormats(window.MediaRecorder,Boolean(useMusic || useClipAudio || useVoice));
  const choice = byId('video-format').value;
  const format = retryFormat ?? (choice === 'auto' ? availableFormats.keys().next().value : choice);
  const selectedMime = availableFormats.get(format);
  if (record && (!selectedMime || !screen.captureStream)) {
    status('Video export is unavailable in this browser. Try a current desktop browser.');
    return;
  }
  setBusy(true);
  if (record) crew.stage('export','The crew is preparing your film.');
  byId('download').hidden = true;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  let cancelled = false;
  cancelPlayback = () => { cancelled = true; };
  byId('play').disabled = false;
  byId('play').textContent = 'Stop';
  byId('empty').hidden = true;
  const ratio = byId('ratio').value;
  const resolution = byId('resolution').value;
  const fps = Number(byId('frame-rate').value);
  [screen.width,screen.height] = record ? renderDimensions(ratio,resolution) : previewFrames[ratio];

  const preset = presets[byId('style').value];
  const transition = byId('transition').value;
  const fades = transition === 'fade' || (transition === 'auto' &&
    (/fade|gentle/.test(byId('prompt').value.toLowerCase()) || byId('style').value !== 'energetic'));
  const fadeEdge = (shot,start) => {
    if (transition === 'auto' && levels.emotion) {
      const energy = energyAt(levels.emotion,(start+shot.length/2)/cutDuration);
      return emotionFade(energy);
    }
    return fades ? .22 : 0;
  };
  const visuals = [];
  let audio;
  let musicSource;
  let musicGain;
  let voiceTrack;
  let stream;
  let recorder;
  let recording;
  let stopTimer;
  let activeVideo;
  let fallbackFormat;
  let pausedForVisibility = false;
  const checkVisibility = () => {
    if (document.hidden && record) {
      pausedForVisibility = true;
      cancelPlayback();
    }
  };
  document.addEventListener('visibilitychange', checkVisibility);
  try {
    status('Milo is getting your film ready…');
    if (useMusic || useClipAudio || useVoice) {
      audio = new AudioContext();
      await audio.resume();
    }
    const mix = audio?.createMediaStreamDestination();
    const output = record ? mix : audio?.destination;
    const clipGain = useClipAudio ? audio.createGain() : null;
    if (clipGain) {
      clipGain.gain.value = levels.clip;
      connectSpeech(audio,clipGain,output,levels.cleanup);
    }
    if (useMusic) {
      const buffer = await audio.decodeAudioData(await soundtrack.arrayBuffer());
      musicSource = audio.createBufferSource();
      musicSource.buffer = buffer;
      musicSource.loop = true;
      musicGain = audio.createGain();
      musicSource.connect(musicGain).connect(output);
    }
    if (useVoice) voiceTrack = await prepareNarration(audio,output,voice,cutDuration,levels.cleanup);
    for (const shot of shots) {
      if (cancelled) break;
      const item = media.find(asset => asset.id === shot.id);
      const visual = await openVisual(item.url,item.isPhoto);
      visuals.push(visual);
      if (!item.isPhoto) {
        await seek(visual, shot.start);
        visual.playbackRate = shotRate(shot);
        visual.preservesPitch = false;
        const level = shotAudioLevel(shot);
        if (clipGain && level > 0) {
          const sourceGain = audio.createGain();
          sourceGain.gain.value = level;
          visual.muted = false;
          audio.createMediaElementSource(visual).connect(sourceGain).connect(clipGain);
        }
      }
    }
    if (cancelled) throw new Error('Playback stopped.');
    paint(visuals[0],shots[0],0,preset,0,{opacity:fadeEdge(shots[0],0) ? 0 : 1});
    if (record) {
      stream = screen.captureStream(fps);
      for (const track of mix?.stream.getAudioTracks() || []) stream.addTrack(track);
      const videoBitsPerSecond = videoBitrate(resolution,byId('video-quality').value,ratio);
      recorder = new MediaRecorder(stream,{mimeType:selectedMime,videoBitsPerSecond});
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recording = new Promise(resolve => {
        recorder.onstop = () => resolve(new Blob(chunks, {type:recorder.mimeType}));
        recorder.onerror = () => { cancelPlayback(); resolve(null); };
      });
      recorder.start(250);
    }
    const audioStart = audio ? audio.currentTime+.025 : 0;
    if (audio) {
      if (musicSource) {
        scheduleBackground(musicGain.gain,audioStart,cutDuration,levels.music,levels.fade,voiceTrack?.windows ?? [],levels.emotion);
        musicSource.start(audioStart);
      }
      voiceTrack?.start(audioStart);
    }
    let shotStart = 0;
    let outgoing;
    for (const [index, shot] of shots.entries()) {
      if (cancelled) break;
      const visual = visuals[index];
      status((record ? 'Rendering' : 'Playing') + ' shot ' + (index + 1) + ' of ' + shots.length + (record ? ' · Keep this tab visible' : ''));
      activeVideo = visual instanceof HTMLVideoElement ? visual : null;
      const blend = transitionDuration(transition,shots[index-1],shot);
      const fade = fadeEdge(shot,shotStart);
      if (activeVideo) await activeVideo.play();
      await new Promise(resolve => {
        let firstFrame;
        const draw = time => {
          const first = firstFrame === undefined;
          firstFrame ??= time;
          const elapsed = audio ? Math.max(0,audio.currentTime-audioStart-shotStart) : (time-firstFrame)/1000;
          if (cancelled || (!first && elapsed >= shot.length)) { resolve(); return; }
          const offset = Math.min(elapsed,shot.length);
          const timeInCut = shotStart + offset;
          const opacity = fade ? fadeThroughBlack(offset,shot.length,fade) : 1;
          paint(visual,shot,offset,preset,timeInCut,{opacity,outgoing,transition,progress:blend ? offset/blend : 1});
          if (first && record) stream.getVideoTracks()[0]?.requestFrame?.();
          requestAnimationFrame(draw);
        };
        requestAnimationFrame(draw);
      });
      activeVideo?.pause();
      outgoing = !cancelled && shots[index+1] && transitionDuration(transition,shot,shots[index+1]) ?
        captureOutgoing(visual,shot,preset,screen.width,screen.height) : undefined;
      shotStart += shot.length;
    }
    if (recorder?.state === 'recording') recorder.stop();
    const file = recording && await Promise.race([recording,new Promise((_,reject) => {
      stopTimer = setTimeout(() => reject(new Error('The browser did not finish recording. Try another video format.')),6000);
    })]);
    if (cancelled) {
      status(pausedForVisibility ? 'Export stopped because the tab was hidden. Keep the studio visible while rendering.' : 'Playback stopped.');
      if (record) crew.stage('error','Rendering stopped. You can start a new export.');
    } else if (record && !file?.size) {
      if (choice === 'auto' && !retryFormat) {
        fallbackFormat = [...availableFormats.keys()].find(candidate => candidate !== format);
      }
      if (!fallbackFormat) throw new Error('The browser produced an empty video. Try another video format.');
    } else if (record) {
      downloadOutput(file,format);
      status('Film ready · ' + format.toUpperCase() + ' · ' + screen.width + ' × ' + screen.height + ' px');
    } else {
      status('Preview finished.');
    }
  } catch (error) {
    status(cancelled ? 'Playback stopped.' : error.message || 'Milo could not play this cut.');
  } finally {
    clearTimeout(stopTimer);
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    for (const visual of visuals) {
      if (visual instanceof HTMLVideoElement) {
        visual.pause();
        visual.removeAttribute('src');
        visual.load();
      }
    }
    if (audio) await audio.close().catch(() => {});
    document.removeEventListener('visibilitychange', checkVisibility);
    cancelPlayback = undefined;
    byId('play').textContent = 'Preview';
    setBusy(false);
  }
  if (fallbackFormat) await playSequence(true,fallbackFormat);
}

function downloadOutput(file,extension) {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(file);
  const link = byId('download');
  const title = byId('title').value.trim().replace(/[^\p{L}\p{N}_ -]/gu,'');
  link.href = downloadUrl;
  link.download = (title || 'clipmochi') + '.' + extension;
  link.hidden = false;
  link.click();
  crew.finish(downloadUrl);
}

async function analyzeRenderedMix() {
  if (busy || !timeline?.enabled) return;
  const report = byId('mix-analysis-status');
  const points = byId('mix-analysis-points');
  const controller = new AbortController();
  const {signal} = controller;
  setBusy(true);
  byId('cancel-mix-analysis').hidden = false;
  byId('cancel-mix-analysis').onclick = () => controller.abort(new DOMException('Mix analysis cancelled.','AbortError'));
  points.replaceChildren();
  report.textContent = 'Rendering the mix for analysis…';
  try {
    const {buffer,skipped} = await renderMultitrackMix({timeline,media,audioAssets,levels:multitrackLevels(),signal});
    const {peak,peakTime,clipped,incidents,truePeak,truePeakTime} = await measureRenderedMix(buffer,signal);
    signal.throwIfAborted();
    const level = peak ? (20*Math.log10(peak)).toFixed(1)+' dBFS' : 'silence';
    const trueLevel = truePeak ? (20*Math.log10(truePeak)).toFixed(1)+' dBTP' : 'silence';
    report.textContent = `Rendered sample peak · ${level}. Estimated true peak · ${trueLevel}. `+
      (clipped ? `${clipped.toLocaleString()} sample frames reached or exceeded full scale.` : 'No sample frames reached full scale.')+
      (truePeak >= 1 && peak < 1 ? ' An intersample peak reached full scale.' : '')+
      (skipped ? ` ${skipped} audio clip(s) could not be decoded.` : '');
    const addPoint = (label,time) => {
      const row = document.createElement('li');
      row.append(button(`${label} · ${time.toFixed(3)} s`,`Seek to ${label.toLowerCase()} at ${time.toFixed(3)} seconds`,
        () => { if (!busy) setPlayhead(time); }));
      points.append(row);
    };
    if (peak) addPoint('Peak',peakTime);
    if (truePeakTime !== peakTime) addPoint('True peak',truePeakTime);
    for (const time of incidents) if (time !== peakTime) addPoint('Full scale',time);
  } catch (error) {
    report.textContent = error.message;
  } finally {
    byId('cancel-mix-analysis').hidden = true;
    byId('cancel-mix-analysis').onclick = null;
    setBusy(false);
  }
}

async function downloadAudio() {
  if (busy || byId('export-audio').disabled) return;
  setBusy(true);
  byId('download').hidden = true;
  status('Preparing your audio mix…');
  const controller = new AbortController();
  const {signal} = controller;
  if (timeline?.enabled) {
    byId('stop-render').hidden = false;
    byId('stop-render').textContent = 'Cancel export';
    cancelPlayback = () => {
      controller.abort(new DOMException('Audio export cancelled.','AbortError'));
      status('Cancelling audio export…');
    };
  }
  try {
    const {file,skipped} = timeline?.enabled ?
      await renderMultitrackWav({timeline,media,audioAssets,levels:multitrackLevels(),signal}) :
      await renderAudioMix(shots,media,soundtrack,audioSettings(),voiceSettings());
    signal.throwIfAborted();
    downloadOutput(file,'wav');
    status(skipped ? 'WAV ready · ' + skipped + ' audio clip(s) could not be decoded' : 'Audio ready · WAV');
  } catch (error) {
    status(error.message || 'Could not export the audio.');
  } finally {
    byId('stop-render').hidden = true;
    cancelPlayback = undefined;
    setBusy(false);
    requestFrame();
  }
}

byId('media').tabIndex = 0;
byId('media').addEventListener('change', event => {
  void importFiles([...event.target.files]);
  event.target.value = '';
});
const drop = byId('drop');
for (const type of ['dragover','dragleave','drop']) drop.addEventListener(type, event => {
  event.preventDefault();
  drop.classList.toggle('active', type === 'dragover' && !busy);
  if (type === 'drop') void importFiles([...event.dataTransfer.files]);
});
function drawBeatWave() {
  const canvas = byId('beat-wave');
  canvas.hidden = !beatAnalysis;
  byId('beat-key').hidden = !beatAnalysis;
  if (!beatAnalysis) return;
  const context = canvas.getContext('2d');
  const {width,height} = canvas;
  const middle = height/2;
  const time = durationOfCut() || beatAnalysis.duration;
  context.clearRect(0,0,width,height);
  context.fillStyle = '#e5d7f8';
  const columns = 156;
  for (let index = 0; index < columns; index++) {
    const first = index*time/columns;
    const last = (index+1)*time/columns;
    let peak = 0;
    for (let point = first; point < last; point += Math.max(beatAnalysis.step,(last-first)/20)) {
      const sample = Math.floor((point%beatAnalysis.duration)/beatAnalysis.step);
      peak = Math.max(peak,beatAnalysis.peaks[sample] ?? 0);
    }
    const radius = Math.max(1,Math.sqrt(peak)*(middle-7));
    const x = index*width/columns;
    context.fillRect(x,middle-radius,Math.max(1,width/columns-1),radius*2);
  }
  context.fillStyle = '#7554b7';
  const loops = Math.floor(time/beatAnalysis.duration);
  const remainder = time-loops*beatAnalysis.duration;
  const beatCount = loops*beatAnalysis.beats.length + beatAnalysis.beats.filter(beat => beat <= remainder).length;
  if (beatCount <= columns*2) {
    for (const beat of beatsInRange(beatAnalysis,0,time)) context.fillRect(beat/time*width,5,2,height-10);
  }
  context.fillStyle = '#ba5680';
  let at = 0;
  for (const shot of shots.slice(0,-1)) {
    at += shot.length;
    context.fillRect(at/time*width-1,10,3,height-20);
  }
  canvas.setAttribute('aria-label','Music waveform for '+time.toFixed(1)+' seconds with '+beatCount+' detected beats');
}

function clearBeatAnalysis() {
  beatAnalysis = undefined;
  byId('beat-status').textContent = '';
  drawBeatWave();
}

byId('analyze-beats').addEventListener('click',async () => {
  if (busy || !soundtrack) return;
  setBusy(true);
  crew.stage('audio','Melody is listening for the beat.');
  byId('beat-status').textContent = 'Listening for rhythmic peaks…';
  try {
    beatAnalysis = await analyzeSoundtrack(soundtrack);
    const count = beatAnalysis.beats.length;
    drawBeatWave();
    byId('beat-status').textContent = count >= 2 ? 'Detected '+count+' beat candidates in the music.' :
      'Too few clear beats to sync cuts. Try a track with a stronger rhythm.';
  } catch {
    clearBeatAnalysis();
    byId('beat-status').textContent = 'This music file could not be analyzed in your browser.';
  } finally {
    crew.stage('ready','Check the music panel to review the beat analysis.');
    setBusy(false);
  }
});
byId('snap-beats').addEventListener('click',() => {
  if (busy || !beatAnalysis) return;
  const {shots:aligned,moved} = snapCuts(shots,new Map(media.map(item => [item.id,item])),beatAnalysis);
  if (!moved) {
    byId('beat-status').textContent = 'No cuts can move to a nearby beat within the current trims.';
    return;
  }
  shots = aligned;
  update();
  byId('beat-status').textContent = 'Snapped '+moved+' '+(moved === 1 ? 'cut' : 'cuts')+' to nearby beats. Film length is unchanged.';
});

byId('music').addEventListener('change',event => {
  if (!event.target.files[0]) return;
  soundtrack = event.target.files[0];
  clearBeatAnalysis();
  event.target.value = '';
  updateOutputDetails();
  controls();
  multitrackUI.render();
  save();
});
byId('remove-music').addEventListener('click',() => {
  soundtrack = undefined;
  clearBeatAnalysis();
  updateOutputDetails();
  controls();
  multitrackUI.render();
  save();
  requestFrame();
  byId('music').focus();
});
for (const id of outputFields) {
  byId(id).addEventListener('input',() => { updateOutputDetails(); controls(); });
  byId(id).addEventListener('change',save);
}
byId('transition').addEventListener('change',requestFrame);
async function recordVoice() {
  if (busy || !voiceFormat) return;
  const start = playhead;
  const multitrack = timeline?.enabled;
  const report = message => { byId('voice-status').textContent = message; };
  let deadline;
  setBusy(true);
  report('Waiting for microphone access…');
  try {
    voiceStream = await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}
    });
    const recorder = new MediaRecorder(voiceStream,{mimeType:voiceFormat.type});
    voiceRecorder = recorder;
    const chunks = [];
    const recorded = new Promise((resolve,reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => resolve(chunks);
      recorder.onerror = () => reject(new Error('The browser could not record the microphone.'));
    });
    const started = performance.now();
    recorder.start(250);
    deadline = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); },300000);
    controls();
    report('Recording at ' + start.toFixed(2) + ' s. Select Stop recording when finished.');
    await recorded;
    if (!chunks.length) throw new Error('No audio was captured. Hold the recording a little longer.');
    const file = new File(chunks,'Voice-over.' + voiceFormat.extension,{type:recorder.mimeType || voiceFormat.type});
    if (multitrack) {
      const length = Math.min(300,(performance.now()-started)/1000);
      if (length < .05) throw new Error('Record at least 0.05 seconds of narration.');
      const source = {id:crypto.randomUUID(),kind:'narration',file,duration:length};
      const project = {...projectSnapshot(),audioAssets:[...audioAssets,source]};
      let next = timeline;
      const currentTrack = multitrackUI.selected()?.track;
      let track = currentTrack?.type === 'narration' && !currentTrack.locked ? currentTrack :
        next.tracks.find(row => row.type === 'narration' && !row.locked);
      if (!track) {
        next = editTimeline(next,{type:'add-track',kind:'narration'},project);
        [track] = next.tracks;
      }
      timeline = editTimeline(next,{type:'add-clip',trackId:track.id,clip:{
        kind:'narration',mediaId:source.id,start,length,sourceStart:0,rate:1
      }},project);
      audioAssets = project.audioAssets;
      updateMultitrack();
      report('Recording added as a narration clip.');
      return;
    }
    narration = file;
    byId('narration-start').value = String(Math.round(start*100)/100);
    updateOutputDetails();
    save();
    report('Recording added to voice-over.');
  } catch (error) {
    report(error.name === 'NotAllowedError' ? 'Microphone access was declined. You can still import an audio file.' :
      error.message || 'Could not record voice-over.');
  } finally {
    clearTimeout(deadline);
    voiceStream?.getTracks().forEach(track => track.stop());
    voiceStream = undefined;
    voiceRecorder = undefined;
    setBusy(false);
    byId('record-voice').focus({preventScroll:true});
  }
}

byId('music-fade').addEventListener('change',save);
byId('duck-music').addEventListener('change',save);
byId('clean-speech').addEventListener('change',save);
byId('narration-file').addEventListener('change',event => {
  const file = event.target.files[0];
  if (!file || busy) return;
  narration = file;
  event.target.value = '';
  byId('voice-status').textContent = 'Voice-over added.';
  updateOutputDetails();
  controls();
  multitrackUI.render();
  save();
});
byId('remove-narration').addEventListener('click',() => {
  narration = undefined;
  byId('voice-status').textContent = 'Voice-over removed.';
  updateOutputDetails();
  controls();
  multitrackUI.render();
  save();
  requestFrame();
  byId('narration-file').focus();
});
byId('record-voice').addEventListener('click',() => void recordVoice());
byId('stop-voice').addEventListener('click',() => {
  if (voiceRecorder?.state === 'recording') voiceRecorder.stop();
  controls();
});
addEventListener('pagehide',() => voiceStream?.getTracks().forEach(track => track.stop()));
mediaSearch.addEventListener('input',renderLibrary);
byId('media-folder-filter').addEventListener('change',renderLibrary);
byId('project-list-link').addEventListener('click',async event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (textSaveTimer !== undefined) save();
  await persistence;
  location.href = byId('project-list-link').href;
});
byId('cut').addEventListener('click', makeCut);
byId('studio-sample').addEventListener('click',async () => {
  if (busy) return;
  setBusy(true);
  crew.stage('media','The crew is preparing a sample project.');
  try {
    const examples = await sampleMedia();
    const title = 'A day with the Mochi Crew';
    const settings = {prompt:'A gentle film in three scenes.',style:'memory',ratio:'wide'};
    const sample = {values:[title,settings.prompt,settings.style,settings.ratio],media:examples,shots:[]};
    const id = await createAlternateProject(sample,title,settings,examples.map(asset => draftShot(asset,2)));
    await persistence;
    location.href = studioLink(id)+'&sample=1';
  } catch (error) {
    crew.stage('error',error.message || 'The sample project could not open. You can still add your own footage.');
    setBusy(false);
  }
});
byId('suggest-replacement').addEventListener('click',suggestReplacement);
const alternateStyle = byId('alternate-style');
for (const [key,variant] of Object.entries(alternateCuts)) alternateStyle.add(new Option(variant.label,key));
byId('alternate-form').addEventListener('submit',async event => {
  event.preventDefault();
  if (busy || !media.length) return;
  const variant = alternateCuts[alternateStyle.value];
  const result = byId('alternate-status');
  const link = byId('open-alternate');
  link.hidden = true;
  setBusy(true);
  try {
    const suffix = ' · ' + variant.label;
    const title = (byId('title').value.trim() || 'Untitled film').slice(0,80-suffix.length) + suffix;
    const alternate = roughPlan(media,{prompt:variant.prompt,seconds:presets[variant.style].seconds,points:activeCurve()});
    const id = await createAlternateProject(projectSnapshot(),title,variant,alternate);
    result.textContent = 'Saved ' + title + ' in My projects.';
    link.href = studioLink(id);
    link.hidden = false;
  } catch (error) {
    result.textContent = error.message || 'Could not save the alternate cut.';
  } finally {
    setBusy(false);
    requestFrame();
  }
});
byId('scrub').addEventListener('input',event => setPlayhead(Number(event.target.value)));
byId('split').addEventListener('click',splitAtPlayhead);
byId('undo').addEventListener('click',() => restoreEdit('undo'));
byId('redo').addEventListener('click',() => restoreEdit('redo'));
byId('play').addEventListener('click', () => cancelPlayback ? cancelPlayback() : void playSequence(false));
let versionsBusy = false;
const versionDate = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
function versionStatus(message) {
  byId('version-status').textContent = message;
}
function showComparison(version,snapshot) {
  const {notes,rows} = compareCuts(snapshot,projectSnapshot());
  const panel = byId('version-comparison');
  byId('comparison-title').textContent = version.label + ' compared with current cut';
  const noteBox = byId('comparison-notes');
  noteBox.replaceChildren();
  for (const note of notes) {
    const line = document.createElement('p');
    line.className = 'hint';
    line.textContent = note;
    noteBox.append(line);
  }
  const rowBox = byId('comparison-rows');
  rowBox.replaceChildren();
  for (const row of rows) {
    const element = document.createElement('div');
    element.className = 'comparison-row';
    const title = document.createElement('strong');
    title.textContent = 'Shot ' + row.index;
    const before = document.createElement('span');
    before.textContent = 'Saved · ' + row.before;
    const after = document.createElement('span');
    after.textContent = 'Current · ' + row.after;
    element.append(title,before,after);
    for (const change of row.changes) {
      const note = document.createElement('small');
      note.className = 'hint';
      note.textContent = change;
      element.append(note);
    }
    rowBox.append(element);
  }
  if (!rows.length && !notes.length) noteBox.textContent = 'No timeline or editing setting differences found.';
  panel.hidden = false;
  panel.tabIndex = -1;
  panel.focus();
}
async function renderVersions() {
  const versions = await projectVersions(projectId);
  const list = byId('saved-versions');
  list.replaceChildren();
  for (const version of versions) {
    const row = document.createElement('li');
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = version.label;
    const detail = document.createElement('small');
    detail.textContent = versionDate.format(version.createdAt) + ' · ' +
      version.shots + (version.shots === 1 ? ' shot' : ' shots') + ' · ' + version.duration.toFixed(1) + ' s';
    const restore = button('Restore','Restore ' + version.label,() => void versionAction(async () => {
      await restoreVersion(projectId,version.id,projectRevision,projectSnapshot());
      location.reload();
    }));
    restore.className = 'button secondary';
    const compare = button('Compare','Compare ' + version.label,() => void versionAction(async () => {
      showComparison(version,await readProjectVersion(projectId,version.id));
    }));
    compare.className = 'button secondary';
    const fork = button('Create draft','Create draft from ' + version.label,() => void versionAction(async () => {
      const snapshot = await readProjectVersion(projectId,version.id);
      const name = snapshot.values[0].trim() || 'My little film';
      const title = name.slice(0,48)+' · '+version.label.slice(0,28);
      const link = byId('open-version-draft');
      link.hidden = true;
      link.href = studioLink(await createProjectDraft(snapshot,title));
      link.hidden = false;
      versionStatus('Draft created from '+version.label+'.');
    }));
    fork.className = 'button secondary';
    const actions = document.createElement('div');
    actions.className = 'version-actions';
    actions.append(compare,restore,fork);
    info.append(title,detail);
    row.append(info,actions);
    list.append(row);
  }
  if (!versions.length) versionStatus('Save a version to keep this cut for later.');
}
async function versionAction(work,report = versionStatus) {
  if (busy || versionsBusy) return;
  versionsBusy = true;
  setBusy(true);
  try {
    if (textSaveTimer !== undefined) save();
    await persistence;
    await work();
  } catch (error) {
    report(storageMessage(error,'Could not complete the project operation.'));
  } finally {
    versionsBusy = false;
    setBusy(false);
    requestFrame();
  }
}
function editAssets() {
  return new Map(media.map(item => [item.id,item]));
}

byId('cut-command-form').addEventListener('submit',event => {
  event.preventDefault();
  if (busy) return;
  try {
    const {shots:edited,description} = reviseCut(byId('cut-command').value,shots,editAssets());
    shots = edited;
    update();
    byId('command-status').textContent = description +
      (captions.length ? ' Review subtitle timing after changing the cut.' : '');
  } catch (error) {
    byId('command-status').textContent = error.message;
  }
});

byId('run-review').addEventListener('click',() => {
  const results = reviewCut(shots,captions,{
    clipVolume:Number(byId('clip-volume').value), musicVolume:Number(byId('music-volume').value),
    withMusic:Boolean(soundtrack),assets:editAssets()
  });
  const list = byId('review-findings');
  list.replaceChildren();
  for (const result of results) {
    const item = document.createElement('li');
    item.textContent = result;
    list.append(item);
  }
  byId('review-status').textContent = results.length ? results.length + ' item(s) to review.' :
    'No pacing, repeat, subtitle timing, or audio-level flags found.';
});
byId('generate-story').addEventListener('click',() => void generateStory());
byId('cancel-story').addEventListener('click',() => {
  storyPlanning?.abort();
  controls();
});
byId('apply-story').addEventListener('click',applyStory);
byId('story-duration').addEventListener('change',save);
byId('version-history').addEventListener('toggle',event => {
  if (event.target.open) void renderVersions().catch(error => versionStatus(error.message));
});
byId('version-form').addEventListener('submit',event => {
  event.preventDefault();
  const field = byId('version-name');
  const label = field.value.trim();
  if (!label) return;
  void versionAction(async () => {
    await saveVersion(projectId,label,projectSnapshot(),projectRevision);
    field.value = '';
    await renderVersions();
    versionStatus('Saved ' + label + '.');
  });
});
const backupStatus = message => { byId('backup-status').textContent = message; };
byId('backup-project').addEventListener('click',() => void versionAction(async () => {
  backupStatus('Preparing backup…');
  let versions = [];
  let versionWarning = '';
  if (storageReady && projectRevision > 0) {
    try {
      ({versions} = await readProjectArchive(projectId));
    } catch {
      versionWarning = ' Saved versions could not be read.';
    }
  }
  prepareBackup({project:projectSnapshot(),versions},byId('save-backup-file'));
  backupStatus('Project backup ready.' + versionWarning);
},backupStatus));
byId('export').addEventListener('click',() => void playSequence(true));
byId('export-thumbnail').addEventListener('click',() => void exportThumbnail());
byId('export-audio').addEventListener('click',() => void downloadAudio());
byId('analyze-mix').addEventListener('click',() => void analyzeRenderedMix());
byId('stop-render').addEventListener('click',() => cancelPlayback?.());
for (const id of ['title','prompt']) byId(id).addEventListener('input',queueTextSave);
function queueTextSave() {
  if (storageReady && !archivedProject) {
    projectRecovery.stage(committedProject,projectSnapshot(),projectRevision);
    saveSequence++;
    const indicator = byId('save-status');
    if (indicator.textContent !== 'Unsaved changes…') indicator.textContent = 'Unsaved changes…';
  }
  clearTimeout(textSaveTimer);
  textSaveTimer = setTimeout(save,250);
  controls();
}
function flushPendingText() {
  if (textSaveTimer !== undefined) save();
}
addEventListener('pagehide',flushPendingText);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) flushPendingText();
});
for (const id of fields) byId(id).addEventListener('change', () => {
  if (id === 'title' || id === 'prompt') {
    flushPendingText();
    return;
  }
  if (id === 'ratio') updateOutputDetails();
  save();
  if (id === 'style' || id === 'ratio') requestFrame();
});
byId('add-caption').addEventListener('click',addSubtitle);
byId('auto-captions').addEventListener('click',() => void generateCaptions());
byId('caption-language').addEventListener('change',save);
byId('cancel-captions').addEventListener('click',() => {
  transcription?.abort();
  controls();
});
byId('import-captions').addEventListener('click',() => byId('caption-file').click());
byId('caption-file').addEventListener('change',event => {
  void importSubtitles(event.target.files[0]);
  event.target.value = '';
});
let activeCaptionSpeech;
byId('read-caption').addEventListener('click',() => {
  const synthesis = globalThis.speechSynthesis;
  if (busy || !synthesis) return;
  const text = subtitlesAt(captions,playhead);
  const report = message => { byId('speech-status').textContent = message; };
  if (!text) {
    report('Move the playhead into a caption to hear it.');
    return;
  }
  const code = {english:'en',hindi:'hi',gujarati:'gu'}[byId('caption-language').value] ?? navigator.language.split('-')[0];
  const voice = synthesis.getVoices().find(candidate => candidate.localService && candidate.lang.toLowerCase().split('-')[0] === code);
  if (!voice) {
    report('No installed voice matches the selected language.');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  const stop = byId('stop-reading-caption');
  activeCaptionSpeech = utterance;
  synthesis.cancel();
  const finish = message => {
    if (activeCaptionSpeech !== utterance) return;
    activeCaptionSpeech = undefined;
    stop.hidden = true;
    report(message);
  };
  utterance.voice = voice;
  utterance.onend = () => finish('Caption preview finished.');
  utterance.onerror = () => finish('Caption reading stopped.');
  stop.hidden = false;
  report('Reading the active caption with an installed voice.');
  synthesis.speak(utterance);
});
byId('stop-reading-caption').addEventListener('click',event => {
  globalThis.speechSynthesis?.cancel();
  event.currentTarget.hidden = true;
});
byId('burn-captions').addEventListener('change',event => {
  showSubtitles = event.target.checked;
  updateSubtitles();
});
byId('save-srt').addEventListener('click',() => downloadSubtitles('srt'));
byId('save-vtt').addEventListener('click',() => downloadSubtitles('vtt'));
function renderSubtitleAppearance() {
  byId('subtitle-appearance').replaceChildren(textStyleControls(subtitleStyle,(key,value) => {
    subtitleStyle = {...subtitleStyle,[key]:value};
    updateSubtitles();
  },false));
}
function loadProjectState(saved) {
  releasePreview();
  previewOutgoing = undefined;
  const previous = new Map(media.map(item => [item.id,item]));
  media = saved.media.map(item => {
    const prior = previous.get(item.id);
    if (prior?.file === item.file) previous.delete(item.id);
    return {...item,url:prior?.file === item.file ? prior.url : URL.createObjectURL(item.file),
      isPhoto:item.file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(item.file.name)};
  });
  for (const item of previous.values()) {
    URL.revokeObjectURL(item.url);
    visualSearch.remove(item.id);
  }
  visualSearch.clearResults();
  proposedStory = undefined;
  renderProposal();
  if (replacementTarget) clearReplacementOptions();
  shots = saved.shots;
  timeline = saved.timeline?.customized ? saved.timeline : undefined;
  audioAssets = saved.audioAssets ?? [];
  clearMultitrackPreview();
  captions = saved.captions ?? [];
  showSubtitles = saved.showSubtitles ?? true;
  byId('burn-captions').checked = showSubtitles;
  subtitleStyle = saved.subtitleStyle ?? {};
  renderSubtitleAppearance();
  curve.restore(saved.emotionCurve);
  byId('caption-language').value = saved.captionLanguage ?? 'auto';
  byId('story-duration').value = saved.storyDuration ?? '30';
  const musicChanged = soundtrack !== saved.music;
  soundtrack = saved.music;
  narration = saved.narration;
  if (musicChanged) clearBeatAnalysis();
  byId('duck-music').checked = saved.duckMusic ?? true;
  byId('clean-speech').checked = saved.cleanSpeech ?? false;
  byId('music-fade').checked = saved.musicFade ?? false;
  for (const id of outputFields) {
    const control = byId(id);
    const value = saved.output?.[id];
    if (id === 'video-format') refreshVideoFormats();
    if (value === undefined) continue;
    if (control instanceof HTMLSelectElement && !Array.from(control.options).some(option => option.value === value && !option.disabled)) continue;
    control.value = value;
  }
  fields.forEach((id,index) => { byId(id).value = saved.values[index]; });
}

setBusy(true);
let saveInitialEdit = false;
try {
  const saved = await readProject(projectId);
  if (saved) {
    projectRevision = saved.revision ?? 0;
    archivedProject = Boolean(saved.archived);
    loadProjectState(saved);
    status(archivedProject ? 'Restore this archived project from My projects before saving changes.' :
      soundtrack ? 'Project restored · Music: ' + soundtrack.name : 'Project restored from this browser.');
    byId('save-status').textContent = archivedProject ? 'Archived project. Restore it in My projects to save edits.' : 'Saved on this device.';
  }
  storageReady = true;
  committedProject = projectSnapshot();
} catch (error) {
  byId('save-status').textContent = storageMessage(error,'Local project saving is unavailable.');
  console.warn('ClipMochi project restore failed',{name:error?.name ?? 'Error'});
}
editHistory.commit(projectSnapshot(),playhead);
if (storageReady && !archivedProject) {
  const recovered = projectRecovery.recover(committedProject,projectRevision);
  if (recovered) {
    loadProjectState(recovered);
    status('Recovered unsaved project edits.');
    saveInitialEdit = true;
  } else {
    const savedText = committedProject.values.slice(0,2);
    const legacy = textRecovery.recover(savedText);
    if (legacy.some((text,index) => text !== savedText[index])) {
      byId('title').value = legacy[0];
      byId('prompt').value = legacy[1];
      status('Recovered unsaved project text.');
      saveInitialEdit = true;
    }
  }
}
const locationURL = new URL(location.href);
if (locationURL.searchParams.has('sample') && media.length) {
  crew.stage('ready','Try Preview, then reorder a shot or switch to the multitrack editor. You can undo every sample edit.');
}
const style = locationURL.searchParams.get('style');
if (Object.hasOwn(presets,style)) {
  byId('style').value = style;
  locationURL.searchParams.delete('style');
  history.replaceState(history.state,'',locationURL);
  saveInitialEdit = true;
}
renderSubtitleAppearance();
updateOutputDetails();
renderSubtitles();
render();
setBusy(false);
if (saveInitialEdit) save();
requestFrame();
