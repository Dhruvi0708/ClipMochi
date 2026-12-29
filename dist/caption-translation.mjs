import {exportStage} from './export-deadline.mjs';

export async function translatedCues(cues,translate,signal,progress = () => {}) {
  if (cues.length > 200 || cues.reduce((size,cue) => size+cue.text.length,0) > 50000) {
    throw new Error('Translate up to 200 captions and 50,000 characters at a time.');
  }
  const result = [];
  for (const [index,cue] of cues.entries()) {
    signal.throwIfAborted();
    const text = cue.text.trim() ? await exportStage(() => translate(cue.text),signal,30000,
      'The browser did not finish translating a caption.') : cue.text;
    if (typeof text !== 'string' || (cue.text.trim() && !text.trim())) throw new Error('The translator returned an empty caption.');
    result.push({start:cue.start,end:cue.end,text,...(cue.generated ? {generated:true} : {})});
    progress(index+1,cues.length);
  }
  return result;
}

export function connectCaptionTranslation({state,apply}) {
  const get = id => document.getElementById(id);
  const source = get('translate-from');
  const target = get('translate-to');
  const consent = get('translate-consent');
  const check = get('translate-check');
  const run = get('translate-run');
  const cancel = get('translate-cancel');
  const accept = get('translate-apply');
  const status = get('translation-status');
  const preview = get('translation-preview');
  let eligible;
  let task;
  let draft;
  let revision = 0;
  const pair = () => ({sourceLanguage:source.value,targetLanguage:target.value});
  const fingerprint = captions => JSON.stringify(captions);
  function sync() {
    const {captions,busy} = state();
    check.disabled = Boolean(task || busy || !captions.length);
    run.disabled = Boolean(task || busy || !eligible || !captions.length);
    cancel.hidden = !task;
    accept.hidden = !draft;
    accept.disabled = Boolean(task || busy);
  }
  check.addEventListener('click',async () => {
    draft = eligible = undefined;
    preview.textContent = '';
    const current = ++revision;
    status.textContent = 'Checking the installed browser translator…';
    sync();
    try {
      if (!globalThis.Translator?.availability || !globalThis.Translator?.create) {
        throw new Error('This browser has no built-in translator. You can still import translated WebVTT or SRT.');
      }
      if (source.value === target.value) throw new Error('Choose two different languages.');
      const options = pair();
      const statusCode = await Translator.availability(options);
      if (current !== revision) return;
      if (!['available','downloadable','downloading'].includes(statusCode)) throw new Error('The browser does not offer this language pair.');
      eligible = {options,statusCode};
      status.textContent = statusCode === 'available' ?
        'This language pair is ready. Translate a draft to review the result.' :
        'This language pair requires an on-device model download.';
    } catch (error) { if (current === revision) status.textContent = error.message; }
    finally { sync(); }
  });
  for (const field of [source,target]) field.addEventListener('change',() => {
    revision++;
    task?.abort();
    draft = eligible = undefined;
    preview.textContent = '';
    status.textContent = '';
    sync();
  });
  cancel.addEventListener('click',() => task?.abort());
  run.addEventListener('click',async () => {
    if (run.disabled || !eligible) return;
    if (eligible.statusCode !== 'available' && !consent.checked) {
      status.textContent = 'Allow the on-device model download before starting this language pair.';
      return;
    }
    const captions = structuredClone(state().captions);
    const key = fingerprint(captions);
    task = new AbortController();
    const {signal} = task;
    let translator,closed = false;
    draft = undefined;
    preview.textContent = '';
    sync();
    try {
      const pending = Translator.create({...eligible.options,signal,monitor(monitor) {
        monitor.addEventListener('downloadprogress',event => {
          if (!closed) status.textContent = `Downloading language data · ${Math.round(event.loaded*100)}%`;
        });
      }}).then(value => {
        if (closed) value.destroy?.();
        return value;
      });
      translator = await exportStage(() => pending,signal,120000,'The browser did not finish preparing the language model.');
      const results = await translatedCues(captions,text => translator.translate(text,{signal}),signal,(done,total) => {
        status.textContent = `Translated ${done} of ${total} captions.`;
      });
      draft = {key,results};
      preview.textContent = results.find(cue => cue.text.trim())?.text ?? '';
      status.textContent = 'Translation ready for review. Applying it replaces the current caption text.';
    } catch (error) { status.textContent = signal.aborted ? 'Translation cancelled.' : error.message; }
    finally {
      closed = true;
      translator?.destroy?.();
      task = undefined;
      sync();
    }
  });
  accept.addEventListener('click',() => {
    if (!draft || state().busy) return;
    if (draft.key !== fingerprint(state().captions)) {
      status.textContent = 'The captions changed. Translate a fresh draft before applying.';
    } else {
      apply(draft.results);
      status.textContent = 'Translation applied. Use Undo to restore the previous captions.';
    }
    draft = undefined;
    preview.textContent = '';
    sync();
  });
  return {sync};
}
