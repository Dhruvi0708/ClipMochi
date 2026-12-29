export const socialTargets = {
  reel:{label:'Vertical reel',ratio:'tall',seconds:30},
  square:{label:'Square post',ratio:'square',seconds:30},
  landscape:{label:'Landscape video',ratio:'wide',seconds:60}
};

export function socialCopy(title,target,text = '') {
  const profile = socialTargets[target];
  if (!profile) throw new Error('Choose a delivery format.');
  const cleanTitle = title.replace(/\s+/g,' ').trim().slice(0,80) || 'My little film';
  const headline = cleanTitle;
  const description = text.replace(/\s+/g,' ').trim().slice(0,240) || cleanTitle+' · A short film made in ClipMochi.';
  return {profile,headline,description};
}

export function connectSocialKit({state,create,thumbnail}) {
  const get = id => document.getElementById(id);
  const target = get('social-platform');
  const title = get('social-title');
  const description = get('social-description');
  const createCut = get('social-create');
  const download = get('social-notes');
  const status = get('social-status');
  const link = get('social-open');
  for (const [key,profile] of Object.entries(socialTargets)) target.add(new Option(profile.label,key));
  function sync() {
    const {busy,media,duration} = state();
    createCut.disabled = busy || !media.length;
    get('social-thumbnail').disabled = busy || !duration;
  }
  get('social-draft').addEventListener('click',() => {
    const {headline,description:copy} = socialCopy(state().title,target.value,state().caption);
    title.value = headline;
    description.value = copy;
    status.textContent = 'Review and edit the publishing copy before downloading it.';
  });
  get('social-thumbnail').addEventListener('click',thumbnail);
  createCut.addEventListener('click',async () => {
    const {profile,headline} = socialCopy(title.value || state().title,target.value);
    if (state().busy || !state().media.length || createCut.disabled) return;
    link.hidden = true;
    createCut.disabled = true;
    status.textContent = 'Creating a separate platform cut…';
    try {
      link.href = await create(profile,headline);
      link.hidden = false;
      status.textContent = `${profile.label} draft saved to My Projects.`;
    } catch (error) { status.textContent = error.message; }
    finally { sync(); }
  });
  download.addEventListener('click',() => {
    const copy = socialCopy(title.value || state().title,target.value,description.value || state().caption);
    const content = [copy.headline,copy.description,copy.profile.label,`Draft target duration: ${copy.profile.seconds} seconds`].join('\n\n');
    const url = URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'clipmochi-social-kit.txt';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  });
  return {sync};
}
