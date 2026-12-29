import {mediaName} from './media-library.mjs';

const sumLength = shots => shots.reduce((seconds,shot) => seconds+shot.length,0);

export function connectMilo({state,plan,propose,apply,seek}) {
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
  let draft;
  let generation = 0;
  let planning = false;

  function clear() {
    generation++;
    draft = undefined;
    result.hidden = true;
    board.replaceChildren();
    preview.replaceChildren();
  }

  function response(text) { status.textContent = text; }
  function renderDraft() {
    result.hidden = false;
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
    get('milo-send').disabled = busy;
    accept.disabled = busy;
  }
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
    sync();
    try {
      const next = await plan({
        purpose:get('milo-purpose').value,audience:get('milo-audience').value,
        mood:get('milo-mood').value,duration:get('milo-duration').valueAsNumber,
        ratio:get('milo-platform').value,memory:get('milo-memory').checked
      });
      if (request !== generation) return;
      draft = next;
      renderDraft();
      response('Milo drafted this order from the footage in your library. Rearrange it before applying.');
    } catch (error) { if (request === generation) response(error.message); }
    finally { planning = false; sync(); }
  });
  conversation.addEventListener('submit',event => {
    event.preventDefault();
    if (state().busy || conversation.hidden) return;
    clear();
    try {
      draft = propose(get('milo-message').value);
      renderDraft();
      if (draft.operation) {
        get('milo-comparison').textContent = draft.description;
        seek(draft.previewTime);
      }
      response(draft.description);
    } catch (error) { response(error.message); }
  });
  accept.addEventListener('click',() => {
    if (!draft || state().busy) return;
    try {
      apply(draft);
      clear();
      response('Edit applied. Use Undo to restore the previous cut.');
    } catch (error) { response(error.message); }
  });
  reject.addEventListener('click',() => { clear(); response('Proposal discarded.'); });
  return {sync};
}
