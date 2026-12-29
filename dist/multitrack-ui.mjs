import {assetKind,timelineDuration,trackAccepts,trackLabels,visualTrack} from './project/multitrack.mjs';
import {mediaName} from './media-library.mjs';
import {clipInspector,keyframeMarkers} from './clip-inspector.mjs';
import {transitionKinds,transitionEasings,transitionDirections,transitionPairs} from './project/clip-transition.mjs';
import {hasForwardAudio} from './project/clip-source-time.mjs';
import {scanClipAudio} from './multitrack-audio.mjs';
import {motionSuggestions} from './project/motion-assist.mjs';
import {reviewCut} from './project/cut-review.mjs';

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(text,label,run,disabled = false) {
  const button = element('button',text);
  button.type = 'button';
  button.setAttribute('aria-label',label);
  button.disabled = disabled;
  button.addEventListener('click',run);
  return button;
}

function namedField(label,control) {
  const field = element('label',label);
  field.append(control);
  return field;
}

function fieldNumber(value,min = 0) {
  const input = element('input');
  input.type = 'number';
  input.min = min;
  input.step = '.01';
  input.value = value;
  return input;
}

export function connectMultitrack({state,commit,toggle,seek,history,importAudio,onSelection,scanFootage,analysisFor,mixLevels}) {
  const byId = id => document.getElementById(id);
  const root = byId('multitrack-editor');
  const panel = byId('multitrack-workspace');
  const lanes = byId('multitrack-lanes');
  const inspector = byId('multitrack-inspector');
  const zoom = byId('multitrack-zoom');
  const types = byId('track-type');
  const status = byId('multitrack-status');
  const collage = byId('photo-collage');
  const photoFields = [...collage.querySelectorAll('.collage-photo')];
  const addCollage = byId('add-collage');
  const review = byId('review-cut');
  const reviewStatus = byId('cut-review-status');
  const reviewResults = byId('cut-review-results');
  let reviewed;
  let collageOptions;
  let selection;
  let marker;
  let drag;
  let renderedBusy;
  let updateProperties;
  let quietScan;
  let motionScan;
  const inspectorPreferences = new Map();
  const audioProfiles = new Map();
  const audioRange = clip => [clip.mediaId,clip.sourceStart,clip.length,clip.rate].join(':');
  for (const [type,label] of Object.entries(trackLabels)) types.add(new Option(label,type));
  addCollage.addEventListener('click',() => edit({type:'add-collage',start:state().playhead,
    length:byId('collage-duration').valueAsNumber,assets:photoFields.map(field => field.value).filter(Boolean)}));
  byId('title-cards').addEventListener('toggle',() => {
    const input = byId('intro-card');
    if (!input.value && !input.dataset.seeded) {
      input.value = byId('title').value.slice(0,80);
      input.dataset.seeded = 'yes';
    }
  });
  byId('add-title-cards').addEventListener('click',() => edit({type:'add-bookends',
    intro:byId('intro-card').value,outro:byId('outro-card').value}));
  review.addEventListener('click',() => {
    const {busy,timeline,project,captions} = state();
    if (busy || !timeline?.enabled) return;
    reviewed = timeline;
    const assets = new Map([...project.media,...project.audioAssets].map(asset => [asset.id,asset]));
    const issues = reviewCut(timeline,project.media,captions,analysisFor,{
      levels:mixLevels(),
      nameFor:clip => assets.get(clip.mediaId)?.label || assets.get(clip.mediaId)?.file.name || 'Audio clip',
      profileFor:clip => {
        const cached = audioProfiles.get(audioRange(clip));
        return cached?.file === assets.get(clip.mediaId)?.file ? cached?.profile : undefined;
      }
    });
    reviewResults.replaceChildren();
    reviewStatus.textContent = issues.length ? `${issues.length} notes to review.` :
      'The available checks found no issues. Analyze footage or scan clip audio to include those estimates.';
    for (const {text,time,operation} of issues) {
      const row = element('li',text+' ');
      row.append(action('Preview','Preview at '+time.toFixed(2)+' seconds',() => seek(time)));
      if (operation) {
        const name = {'delete-clip':'Remove this clip','split':'Split at midpoint','clip-grade':'Apply exposure suggestion',
          'clip-transform':'Lower music for narration'}[operation.type];
        row.append(action(name,name,() => {
          if (state().timeline === reviewed && !state().busy) edit(operation);
        }));
      }
      reviewResults.append(row);
    }
  });

  function updateCollage(media,busy) {
    const options = media.filter(asset => assetKind(asset) === 'photo').map(asset => [asset.id,mediaName(asset)]);
    const signature = JSON.stringify(options);
    if (signature !== collageOptions) {
      collageOptions = signature;
      for (const field of photoFields) {
        const selected = field.value;
        field.replaceChildren(new Option('Choose photo',''),...options.map(([id,name]) => new Option(name,id)));
        if (options.some(([id]) => id === selected)) field.value = selected;
      }
    }
    collage.hidden = options.length < 2;
    for (const control of [...photoFields,byId('collage-duration'),addCollage]) control.disabled = busy;
  }

  function edit(operation) {
    try {
      commit(operation);
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    }
  }

  function addControls(track,project,busy) {
    const {id:trackId,type,locked} = track;
    const canEdit = !locked && !busy;
    const field = element(type === 'text' ? 'input' : 'select');
    const duration = fieldNumber(3,.05);
    let sources = [];
    if (visualTrack(type)) {
      sources = project.media.filter(asset => trackAccepts(type,assetKind(asset)));
      for (const asset of sources) field.add(new Option(mediaName(asset),asset.id));
      if (!sources.length) field.add(new Option('Import compatible media',''));
    } else if (type === 'text') {
      field.maxLength = 500;
      field.placeholder = 'Title text';
    } else {
      sources = project.audioAssets.filter(asset => asset.kind === type);
      for (const asset of sources) field.add(new Option(asset.file.name,asset.id));
      if (!sources.length) field.add(new Option('Import audio',''));
    }
    const add = action('Add at playhead','Add clip to ' + track.name,() => {
      const asset = sources.find(item => item.id === field.value);
      const kind = visualTrack(type) ? assetKind(asset) : type;
      const text = field.value.trim();
      if (type === 'text' && !text) {
        status.textContent = 'Enter title text.';
        field.focus();
        return;
      }
      const length = Math.min(duration.valueAsNumber,kind !== 'photo' ? asset?.duration ?? Infinity : Infinity);
      edit({type:'add-clip',trackId,clip:{kind,length,start:state().playhead,sourceStart:0,rate:1,
        ...(asset && {mediaId:asset.id}),...(kind === 'text' && {text})}});
    },!canEdit || (type !== 'text' && !sources.length));
    field.disabled = duration.disabled = !canEdit;
    const controls = element('div',null,'multitrack-add-clip');
    if (!visualTrack(type) && type !== 'text') {
      const upload = element('input');
      upload.type = 'file';
      upload.accept = 'audio/*';
      upload.disabled = !canEdit;
      upload.addEventListener('change',async () => {
        if (!upload.files[0]) return;
        try {
          await importAudio(upload.files[0],type);
          status.textContent = 'Audio source imported.';
        } catch (error) { status.textContent = error.message; }
      });
      controls.append(namedField('Import ' + type,upload));
    }
    controls.append(namedField(type === 'text' ? 'Title' : 'Source media',field),namedField('Duration (s)',duration),add);
    return controls;
  }

  function clipControls(track,clip,timeline,busy) {
    const {id:trackId,locked} = track;
    const selected = {trackId,clipId:clip.id};
    const enable = !busy && !locked;
    const target = element('select');
    for (const row of timeline.tracks) {
      if (row.id === trackId || (!row.locked && trackAccepts(row.type,clip.kind))) target.add(new Option(row.name,row.id));
    }
    target.value = trackId;
    const start = fieldNumber(Math.round(clip.start*100)/100);
    const head = fieldNumber(0);
    const tail = fieldNumber(0);
    for (const input of [target,start,head,tail]) input.disabled = !enable;
    const title = element('input');
    const editTitle = clip.kind === 'text' ? [
      namedField('Selected title text',title),
      action('Update title','Update selected title',() => edit({type:'edit-text',...selected,text:title.value.trim()}),!enable)
    ] : [];
    title.value = clip.text ?? '';
    title.maxLength = 500;
    title.disabled = !enable;
    return [
      ...editTitle,
      namedField('Move to track',target),namedField('Start (s)',start),
      action('Move clip','Move selected clip',() => edit({type:'move',...selected,target:target.value,start:start.valueAsNumber}),!enable),
      namedField('Trim start (s)',head),namedField('Trim end (s)',tail),
      action('Trim clip','Trim selected clip',() => edit({type:'trim',...selected,head:head.valueAsNumber,tail:tail.valueAsNumber}),!enable),
      action('Split clip','Split selected clip at playhead',() => edit({type:'split',...selected,time:state().playhead}),!enable),
      action('Remove clip','Remove selected clip',() => edit({type:'delete-clip',...selected}),!enable)
    ];
  }

  function transitionControls(track,clip,busy) {
    const section = element('details',undefined,'shot-appearance');
    section.append(element('summary','Clip transition'));
    const pair = transitionPairs(track).get(clip.id);
    if (!pair) {
      section.append(element('p','Overlap this clip with the end of the preceding clip on this track. Leave both clips visible across the transition.','hint'));
      return section;
    }
    const settings = clip.transition;
    section.open = Boolean(settings);
    const fields = element('div',undefined,'appearance-fields');
    const select = (choices,value) => {
      const input = element('select');
      for (const [key,label] of Object.entries(choices)) input.add(new Option(label,key));
      input.value = value;
      return input;
    };
    const kind = select(transitionKinds,settings?.kind ?? 'dissolve');
    const easing = select(transitionEasings,settings?.easing ?? 'linear');
    const direction = select(transitionDirections,settings?.direction ?? 'left');
    const duration = fieldNumber(settings?.duration ?? Math.min(.4,Math.floor((pair.available+.000001)*100)/100),.05);
    duration.max = pair.available;
    const audio = element('input');
    audio.type = 'checkbox';
    audio.checked = settings?.audio ?? false;
    const disabled = busy || track.locked;
    for (const input of [kind,easing,direction,duration,audio]) input.disabled = disabled;
    const operation = {type:'clip-transition',trackId:track.id,clipId:clip.id};
    fields.append(namedField('Transition type',kind),namedField('Transition duration (s)',duration),
      namedField('Transition easing',easing),namedField('Transition direction',direction),namedField('Crossfade source audio',audio),
      action('Apply transition','Apply clip transition',() => edit({...operation,values:{
        kind:kind.value,easing:easing.value,direction:direction.value,duration:duration.valueAsNumber,
        audio:audio.checked,from:pair.outgoing.id
      }}),disabled));
    if (settings) fields.append(action('Remove transition','Remove clip transition',() => edit(operation),disabled));
    section.append(element('p','Uses the existing overlap. Direction applies to slides, pushes and wipes.','hint'),fields);
    return section;
  }

  function silenceControls(track,clip,project,busy) {
    const section = element('details',undefined,'shot-appearance');
    section.append(element('summary','Find quiet sections'));
    const message = element('p','Uses the audio level to estimate quiet sections. Preview a suggestion before removing it.','hint');
    message.setAttribute('role','status');
    const suggestions = element('ul');
    const waveform = document.createElement('canvas');
    waveform.width = 480;
    waveform.height = 72;
    waveform.className = 'clip-waveform';
    waveform.hidden = true;
    waveform.setAttribute('aria-label','Peak amplitude waveform');
    waveform.addEventListener('click',event => {
      const bounds = waveform.getBoundingClientRect();
      seek(clip.start+Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width))*clip.length);
    });
    const play = fieldNumber(0);
    play.type = 'range';
    play.max = clip.length;
    play.addEventListener('input',() => seek(clip.start+play.valueAsNumber));
    const playLabel = namedField('Scrub clip audio',play);
    playLabel.hidden = true;
    const asset = [...project.media,...project.audioAssets].find(item => item.id === clip.mediaId);
    const cancel = action('Cancel scan','Cancel quiet scan',() => quietScan?.abort());
    cancel.hidden = true;
    const analyze = action('Scan clip audio','Scan clip audio',async () => {
      const controller = new AbortController();
      quietScan = controller;
      analyze.disabled = true;
      cancel.hidden = false;
      waveform.hidden = playLabel.hidden = true;
      suggestions.replaceChildren();
      message.textContent = 'Scanning source audio…';
      try {
        const {ranges,peaks,volume,rms,peak,peakTime} = await scanClipAudio(asset,clip,controller.signal);
        const key = audioRange(clip);
        audioProfiles.delete(key);
        audioProfiles.set(key,{file:asset.file,profile:{rms,peak,peakTime}});
        if (audioProfiles.size > 64) audioProfiles.delete(audioProfiles.keys().next().value);
        const context = waveform.getContext('2d');
        context.clearRect(0,0,480,72);
        context.fillStyle = '#7655bd';
        for (const [index,peak] of peaks.entries()) {
          const height = 1+peak*68;
          context.fillRect(index*5,36-height/2,3,height);
        }
        waveform.hidden = playLabel.hidden = false;
        if (volume !== undefined && !clip.keyframes?.volume?.length) {
          const item = element('li',`Estimated level correction · ${volume}% of source. `);
          item.append(action('Apply suggested volume','Apply suggested volume',() => edit({
            type:'clip-transform',trackId:track.id,clipId:clip.id,values:{volume},local:0
          })));
          suggestions.append(item);
        }
        message.textContent = ranges.length ?
          `Found ${ranges.length} quiet sections. Removal leaves the remaining clips in place.` :
          'No sustained quiet sections were found.';
        for (const [from,to] of ranges.slice(0,12)) {
          const label = `${(clip.start+from).toFixed(2)}–${(clip.start+to).toFixed(2)} s`;
          const item = element('li',label);
          item.append(action('Seek to start','Seek to quiet section '+label,() => seek(clip.start+from)),
            action('Remove quiet section','Remove quiet section '+label,() => edit({
              type:'remove-quiet-range',trackId:track.id,clipId:clip.id,from,to
            })));
          suggestions.append(item);
        }
      } catch (error) {
        message.textContent = controller.signal.aborted ? 'Scan cancelled.' : error.message;
      } finally {
        if (quietScan === controller) quietScan = undefined;
        analyze.disabled = false;
        cancel.hidden = true;
      }
    },busy || track.locked);
    section.append(message,analyze,cancel,waveform,playLabel,suggestions);
    return section;
  }

  function motionControls(track,clip,asset,busy) {
    const section = element('details',undefined,'shot-appearance');
    section.append(element('summary','Stabilization and reframing'));
    const options = element('select');
    options.add(new Option('Reframe on visual focus','focus'));
    if (clip.kind === 'video' && asset.duration <= 15) {
      options.add(new Option('Reduce camera movement','stabilize'));
    }
    options.value = clip.motionAssist?.mode ?? 'focus';
    const disabled = busy || track.locked;
    options.disabled = disabled;
    const status = element('p','Estimates use sampled image edges and movement. Applying an estimate crops the frame.','hint');
    status.setAttribute('role','status');
    let draft;
    const operation = {type:'clip-motion-assist',trackId:track.id,clipId:clip.id};
    const apply = action('Apply motion estimate','Apply motion estimate',() => edit({...operation,values:draft}),true);
    const cancel = action('Cancel estimate','Cancel motion estimate',() => motionScan?.abort());
    const estimate = action('Estimate motion or focus','Estimate motion or focus',async () => {
      const job = new AbortController();
      motionScan = job;
      const mode = options.value;
      draft = undefined;
      estimate.disabled = options.disabled = apply.disabled = true;
      cancel.hidden = false;
      status.textContent = 'Sampling the source…';
      try {
        const {frames} = await scanFootage(asset,job.signal,(done,count) => {
          status.textContent = `Sampled ${done} of ${count} frames.`;
        },mode === 'stabilize');
        draft = motionSuggestions(frames,mode);
        apply.disabled = false;
        status.textContent = 'Estimate ready. Apply it to inspect the result in the preview.';
      } catch (error) {
        status.textContent = job.signal.aborted ? 'Estimate cancelled.' : error.message;
      } finally {
        if (motionScan === job) motionScan = undefined;
        cancel.hidden = true;
        estimate.disabled = options.disabled = false;
      }
    },disabled);
    cancel.hidden = true;
    options.addEventListener('change',() => { draft = undefined; apply.disabled = true; });
    section.append(namedField('Motion assistance',options),estimate,cancel,apply,status);
    if (clip.motionAssist) section.append(action('Remove motion assistance','Remove motion assistance',() => edit(operation),disabled));
    return section;
  }

  function setPosition(playhead) {
    if (marker) marker.style.left = (100*playhead/Number(marker.dataset.span)) + '%';
    updateProperties?.();
    onSelection();
  }

  function selected() {
    const {timeline,project,playhead,busy} = state();
    if (!timeline?.enabled || !selection) return;
    const track = timeline.tracks.find(track => track.clips.some(clip => clip.id === selection));
    const clip = track?.clips.find(clip => clip.id === selection);
    if (clip) return {track,clip,playhead,busy,asset:project.media.find(asset => asset.id === clip.mediaId),
      maskHandles:Boolean(inspectorPreferences.get(clip.id)?.maskHandles)};
  }

  function render() {
    quietScan?.abort();
    motionScan?.abort();
    const {timeline,project,playhead,busy} = state();
    if (reviewed && reviewed !== timeline) {
      reviewed = undefined;
      reviewResults.replaceChildren();
      reviewStatus.textContent = 'The cut changed. Run the review again for current suggestions.';
    }
    review.disabled = busy;
    for (const id of ['intro-card','outro-card','add-title-cards']) byId(id).disabled = busy;
    updateCollage(project.media,busy);
    const tab = byId('multitrack-toggle');
    const active = Boolean(timeline?.enabled);
    tab.textContent = active ? 'Switch to sequential editor' : 'Open multitrack editor';
    tab.setAttribute('aria-expanded',String(active));
    tab.disabled = busy;
    panel.hidden = !active;
    byId('sequential-timeline').hidden = active;
    renderedBusy = busy;
    updateProperties = undefined;
    if (!active) {
      marker = undefined;
      lanes.replaceChildren();
      inspector.replaceChildren();
      onSelection();
      return;
    }
    types.disabled = zoom.disabled = byId('track-add').disabled = busy;
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.focusKey : undefined;
    const span = Math.max(3,timelineDuration(timeline)+1);
    marker = element('span',null,'multitrack-playhead');
    marker.dataset.span = span;
    marker.setAttribute('aria-hidden','true');
    lanes.style.width = Number(zoom.value)*100 + '%';
    lanes.replaceChildren();
    inspector.replaceChildren();
    const selectedTrack = timeline.tracks.find(track => track.clips.some(clip => clip.id === selection));
    const selectedClip = selectedTrack?.clips.find(clip => clip.id === selection);
    const assetMap = new Map(project.media.map(asset => [asset.id,asset]));
    const ruler = element('div',null,'multitrack-row');
    const clock = element('div',null,'multitrack-clock');
    for (let i = 0; i <= 4; i++) {
      const tick = element('span',(span*i/4).toFixed(1) + 's');
      tick.style.left = (i*25) + '%';
      clock.append(tick);
    }
    clock.addEventListener('click',event => seek(timeAt(event,clock,span)));
    ruler.append(element('strong','Tracks'),clock);
    lanes.append(ruler);
    for (const [index,track] of timeline.tracks.entries()) {
      const trackId = track.id;
      const row = element('div',null,'multitrack-row');
      const header = element('div',null,'multitrack-track-header');
      const name = element('strong',track.name);
      const flags = element('div',null,'multitrack-track-actions');
      header.append(name,flags);
      const nameKey = track.name + ' track ' + (index+1);
      for (const [key,label] of [['locked','Lock'],['muted','Mute'],['visible','Visibility']]) {
        const control = action(label,label + ' ' + nameKey,() => edit({type:'track-state',trackId,key}),busy);
        control.dataset.focusKey = trackId + ':' + key;
        control.setAttribute('aria-pressed',String(track[key]));
        flags.append(control);
      }
      for (const [step,label,symbol] of [[-1,'Move up','↑'],[1,'Move down','↓']]) {
        const neighbor = timeline.tracks[index+step];
        const control = action(symbol,label + ' ' + nameKey,() => edit({type:'reorder-track',trackId,step}),
          busy || track.locked || !neighbor || neighbor.locked);
        control.dataset.focusKey = trackId + ':' + label;
        flags.append(control);
      }
      flags.append(action('×','Delete ' + nameKey,() => edit({type:'delete-track',trackId}),busy || track.locked));
      const lane = element('div',null,'multitrack-lane');
      lane.dataset.trackType = track.type;
      lane.classList.toggle('multitrack-dim',!track.visible);
      lane.addEventListener('click',event => { if (event.target === lane) seek(timeAt(event,lane,span)); });
      lane.addEventListener('dragover',event => {
        if (drag && !busy && !track.locked && trackAccepts(track.type,drag.kind)) event.preventDefault();
      });
      lane.addEventListener('drop',event => {
        if (!drag) return;
        event.preventDefault();
        edit({type:'move',trackId:drag.trackId,clipId:drag.clipId,target:trackId,
          start:Math.max(0,timeAt(event,lane,span)-drag.offset)});
        drag = undefined;
      });
      // Intersections are stacked vertically so both clips remain selectable.
      const ends = [];
      for (const clip of [...track.clips].sort((a,b) => a.start-b.start)) {
        const asset = assetMap.get(clip.mediaId);
        const label = asset ? mediaName(asset) :
          clip.text || project.audioAssets.find(source => source.id === clip.mediaId)?.file.name || track.name;
        const chip = action(label,label + ' at ' + clip.start.toFixed(2) + ' seconds on ' + nameKey,() => {
          selection = clip.id;
          seek(clip.start);
          render();
          lanes.querySelector('[data-clip-id="' + CSS.escape(clip.id) + '"]')?.focus();
        },busy);
        const vacant = ends.findIndex(end => end <= clip.start+.000001);
        const slot = vacant === -1 ? ends.length : vacant;
        ends[slot] = clip.start+clip.length;
        chip.className = 'multitrack-clip';
        chip.dataset.clipId = clip.id;
        chip.dataset.focusKey = clip.id;
        chip.setAttribute('aria-pressed',String(clip.id === selection));
        chip.style.left = (100*clip.start/span) + '%';
        chip.style.width = (100*clip.length/span) + '%';
        chip.style.top = (.35 + slot*2.05) + 'rem';
        chip.draggable = !busy && !track.locked;
        chip.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End S I O Delete');
        chip.title = 'Arrow keys move · Shift+arrow moves one frame · Home/End seek · S splits · I/O trim at playhead';
        chip.addEventListener('dragstart',event => {
          const box = lane.getBoundingClientRect();
          drag = {trackId,clipId:clip.id,kind:clip.kind,offset:Math.max(0,(event.clientX-box.left)*span/box.width-clip.start)};
          event.dataTransfer.setData('text/plain',clip.id);
          event.dataTransfer.effectAllowed = 'move';
        });
        chip.addEventListener('dragend',() => { drag = undefined; });
        chip.addEventListener('keydown',event => {
          if (busy || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === 'Home' || event.key === 'End') {
            seek(event.key === 'Home' ? clip.start : clip.start+clip.length);
            event.preventDefault();
            return;
          }
          if (track.locked) return;
          const selected = {trackId,clipId:clip.id};
          const step = event.shiftKey ? 1/30 : .1;
          const key = event.key.toLowerCase();
          if (key === 'arrowleft' || key === 'arrowright') {
            edit({type:'move',...selected,target:trackId,start:Math.max(0,clip.start+(key === 'arrowleft' ? -step : step))});
          } else if (key === 's') edit({type:'split',...selected,time:state().playhead});
          else if (key === 'i' || key === 'o') {
            const offset = state().playhead-clip.start;
            edit({type:'trim',...selected,head:key === 'i' ? offset : 0,tail:key === 'o' ? clip.length-offset : 0});
          }
          else if (event.key === 'Delete') edit({type:'delete-clip',...selected});
          else return;
          event.preventDefault();
        });
        chip.append(...keyframeMarkers(clip));
        lane.append(chip);
      }
      lane.style.minHeight = (.65 + Math.max(1,ends.length)*2.05) + 'rem';
      row.append(header,lane);
      lanes.append(row);
      header.append(addControls(track,project,busy));
    }
    if (!timeline.tracks.length) lanes.append(element('p','Add a track to start your timeline.','hint'));
    const markerRail = element('div',null,'multitrack-marker-rail');
    markerRail.append(marker);
    lanes.append(markerRail);
    if (selectedClip) {
      if (!inspectorPreferences.has(selectedClip.id)) inspectorPreferences.set(selectedClip.id,{});
      const properties = clipInspector({clip:selectedClip,track:selectedTrack,playhead:() => state().playhead,
        asset:assetMap.get(selectedClip.mediaId),edit,seek,busy,preferences:inspectorPreferences.get(selectedClip.id),refreshPreview:onSelection});
      updateProperties = properties.update;
      inspector.append(...clipControls(selectedTrack,selectedClip,timeline,busy),properties.panel);
      if (visualTrack(selectedClip.kind)) {
        inspector.append(transitionControls(selectedTrack,selectedClip,busy));
        const asset = assetMap.get(selectedClip.mediaId);
        if (asset) inspector.append(motionControls(selectedTrack,selectedClip,asset,busy));
      }
      if (['video','music','narration'].includes(selectedClip.kind) && hasForwardAudio(selectedClip)) {
        inspector.append(silenceControls(selectedTrack,selectedClip,project,busy));
      }
    }
    if (focused) (root.querySelector('[data-focus-key="' + CSS.escape(focused) + '"]:enabled') ??
      byId('track-add')).focus({preventScroll:true});
    setPosition(playhead);
  }

  function timeAt(event,lane,span) {
    const bounds = lane.getBoundingClientRect();
    return Math.max(0,Math.round((event.clientX-bounds.left)*span/bounds.width*100)/100);
  }

  byId('multitrack-toggle').addEventListener('click',toggle);
  byId('track-add').addEventListener('click',() => edit({type:'add-track',kind:types.value}));
  zoom.addEventListener('change',render);
  root.addEventListener('keydown',event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || state().busy ||
        event.target.matches('input,textarea,select')) return;
    event.preventDefault();
    history(event.shiftKey ? 'redo' : 'undo');
  });
  return {render,setPosition,selected,edit,controls(busy) {
    if (busy !== renderedBusy) render();
  }};
}
