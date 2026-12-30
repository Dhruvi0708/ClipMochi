import {mediaName} from './media-library.mjs';
import {editingPreferences} from './project/editor-preferences.mjs';

const sumLength = shots => shots.reduce((seconds,shot) => seconds+shot.length,0);

export function connectMilo({state,plan,propose,apply,seek,compare}) {
  const get = id => document.getElementById(id);
  const mode = get('milo-mode');
  const guide = get('milo-guide');
  const conversation = get('milo-conversation');
  const result = get('milo-result');
  const board = get('milo-board');
  const status = get('milo-status');
  const accept = get('milo-apply');
  const reject = get('milo-discard');
  const preview = get('milo-source-preview');
  const compareButton = get('milo-compare-frames');
  const comparison = get('milo-frames');
  const comparisonTime = get('milo-frame-time');
  const frames = [...comparison.querySelectorAll('canvas')];
  const profile = editingPreferences();
  const remember = get('milo-remember');
  const mood = get('milo-mood');
  const frame = get('milo-platform');
  const reference = get('milo-reference');
  const saved = profile.get();
  const cancelPlanning = get('milo-cancel-planning');
  remember.checked = saved.enabled;
  if (saved.enabled && saved.style) mood.value = saved.style;
  if (saved.enabled && saved.ratio) frame.value = saved.ratio;
  let draft;
  let generation = 0;
  let planning = false;
  let planningController;
  let referenceOptions;
  let recentClip;
  let comparing;

  function clear() {
    generation++;
    planningController?.abort();
    comparing?.abort();
    draft = undefined;
    result.hidden = true;
    comparison.hidden = compareButton.hidden = true;
    board.replaceChildren();
    preview.replaceChildren();
  }

  function response(text) { status.textContent = text; }
  function renderDraft() {
    result.hidden = false;
    compareButton.hidden = !draft.operation;
    board.replaceChildren();
    if (!draft.shots) return;
    const duration = sumLength(draft.shots);
    get('milo-comparison').textContent = `Current cut ${draft.before.toFixed(1)} s · proposed cut ${duration.toFixed(1)} s`;
    const byId = new Map(state().media.map(asset => [asset.id,asset]));
    for (const [index,shot] of draft.shots.entries()) {
      const media = byId.get(shot.id);
      if (!media) continue;
      const row = document.createElement('li');
      row.textContent = `${mediaName(media)} · ${shot.length.toFixed(2)} s `;
      if (draft.memory) row.append(shot.decision+' ');
      for (const [title,handler,disabled] of [
        ['Preview source',() => {
          const visual = document.createElement(media.isPhoto ? 'img' : 'video');
          visual.src = media.url;
          if (media.isPhoto) visual.alt = mediaName(media);
          else {
            visual.controls = true;
            visual.muted = true;
            visual.preload = 'metadata';
            visual.addEventListener('loadedmetadata',() => { visual.currentTime = shot.start; },{once:true});
          }
          preview.replaceChildren(visual);
        }],
        ['Move earlier',() => swap(index,index-1),index === 0],
        ['Move later',() => swap(index,index+1),index === draft.shots.length-1]
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = title;
        button.disabled = Boolean(disabled);
        button.addEventListener('click',handler);
        row.append(button);
      }
      board.append(row);
    }
  }
  function swap(from,to) {
    [draft.shots[from],draft.shots[to]] = [draft.shots[to],draft.shots[from]];
    renderDraft();
  }
  function sync() {
    const {enabled,busy,media} = state();
    guide.hidden = mode.value === 'pro' || enabled;
    conversation.hidden = mode.value !== 'copilot';
    get('milo-create').disabled = planning || busy || !media.length || enabled;
    cancelPlanning.hidden = !planning;
    get('milo-send').disabled = busy;
    compareButton.disabled = busy || Boolean(comparing);
    if (busy && comparing) comparing.abort();
    accept.disabled = busy;
    get('milo-save-profile').disabled = busy || !remember.checked;
    const choices = media.map(asset => [asset.id,mediaName(asset)]);
    const signature = JSON.stringify(choices);
    if (signature !== referenceOptions) {
      referenceOptions = signature;
      const prior = reference.value;
      reference.replaceChildren(new Option('No reference',''),...choices.map(([id,name]) => new Option(name,id)));
      if (choices.some(([id]) => id === prior)) reference.value = prior;
    }
  }
  remember.addEventListener('change',() => { profile.enable(remember.checked); sync(); });
  cancelPlanning.addEventListener('click',() => {
    clear();
    response('Storyboard planning cancelled.');
  });
  get('milo-save-profile').addEventListener('click',() => {
    profile.learn(mood.value,frame.value);
    response('Editing preferences saved on this device.');
  });
  get('milo-reset-profile').addEventListener('click',() => {
    profile.reset();
    remember.checked = false;
    mood.value = 'memory';
    frame.value = 'wide';
    sync();
    response('Saved editing preferences deleted.');
  });
  mode.addEventListener('change',() => {
    clear();
    sync();
    response(mode.value === 'pro' ? 'Manual editing is active.' :
      mode.value === 'magic' ? 'Describe the film to generate an editable storyboard.' :
        'Ask for an edit or prepare a storyboard. You approve each proposal.');
  });
  guide.addEventListener('submit',async event => {
    event.preventDefault();
    if (state().busy || planning || guide.hidden) return;
    clear();
    const request = generation;
    planning = true;
    planningController = new AbortController();
    sync();
    try {
      const next = await plan({
        purpose:get('milo-purpose').value,audience:get('milo-audience').value,
        mood:mood.value,duration:get('milo-duration').valueAsNumber,ratio:frame.value,
        memory:get('milo-memory').checked,reference:reference.value
      },planningController.signal);
      if (request !== generation) return;
      draft = next;
      renderDraft();
      const transition = next.reference?.transition;
      response(next.reference ? 'Milo used the sampled reference color and pacing.'+
        (transition ? ` The draft uses ${transition.label} transitions based on ${transition.count} estimated reference event(s).` : '') :
        'Milo drafted this order from the footage in your library. Rearrange it before applying.');
    } catch (error) { if (request === generation) response(error.message); }
    finally { planning = false; planningController = undefined; sync(); }
  });
  conversation.addEventListener('submit',event => {
    event.preventDefault();
    if (state().busy || conversation.hidden) return;
    clear();
    try {
      draft = propose(get('milo-message').value,recentClip);
      renderDraft();
      if (draft.operation) {
        get('milo-comparison').textContent = draft.description;
        seek(draft.previewTime);
      }
      response(draft.description);
    } catch (error) { response(error.message); }
  });
  compareButton.addEventListener('click',async () => {
    if (!draft?.operation || state().busy || comparing) return;
    comparison.hidden = true;
    comparing = new AbortController();
    const {signal} = comparing;
    sync();
    response('Rendering the current and proposed frames…');
    try {
      const time = await compare(draft,frames.map(canvas => canvas.getContext('2d')),signal);
      signal.throwIfAborted();
      comparisonTime.textContent = `Compared at ${time.toFixed(2)} s`;
      comparison.hidden = false;
      response('Frame comparison ready.');
    } catch (error) { if (!signal.aborted) response(error.message); }
    finally { comparing = undefined; sync(); }
  });
  accept.addEventListener('click',() => {
    if (!draft || state().busy) return;
    try {
      apply(draft);
      if (draft.operation?.clipId) recentClip = draft.operation.clipId;
      if (draft.mood) profile.learn(draft.mood,draft.ratio);
      clear();
      response('Edit applied. Use Undo to restore the previous cut.');
    } catch (error) { response(error.message); }
  });
  reject.addEventListener('click',() => { clear(); response('Proposal discarded.'); });
  return {sync};
}
