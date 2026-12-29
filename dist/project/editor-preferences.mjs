const key = 'clipmochi:editing-preferences';
const validStyle = value => ['memory','cinematic','energetic'].includes(value);
const validRatio = value => ['wide','tall','square'].includes(value);

export function editingPreferences(storage = () => globalThis.localStorage) {
  let profile = {enabled:false};
  try {
    const saved = JSON.parse(storage().getItem(key));
    if (saved?.enabled === true) {
      profile = {enabled:true,style:validStyle(saved.style) ? saved.style : undefined,
        ratio:validRatio(saved.ratio) ? saved.ratio : undefined};
    }
  } catch { /* Profiles can be kept for the current session. */ }
  const write = () => {
    try {
      if (profile.enabled) storage().setItem(key,JSON.stringify(profile));
      else storage().removeItem(key);
    } catch { /* Editing still works when storage is disabled. */ }
  };
  return {
    get() { return {...profile}; },
    enable(enabled) { profile = enabled ? {...profile,enabled:true} : {enabled:false}; write(); },
    learn(style,ratio) {
      if (!profile.enabled) return;
      if (validStyle(style)) profile.style = style;
      if (validRatio(ratio)) profile.ratio = ratio;
      write();
    },
    reset() { profile = {enabled:false}; write(); }
  };
}
