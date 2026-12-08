export function shotAudioLevel(shot) {
  return shot.muted ? 0 : (shot.volume ?? 100)/100;
}

export function shotAudioControls(shot,onChange) {
  const controls = document.createElement('details');
  controls.className = 'shot-appearance';
  const heading = document.createElement('summary');
  heading.textContent = 'Shot audio';
  const fields = document.createElement('div');
  fields.className = 'appearance-fields';
  const volume = document.createElement('label');
  volume.textContent = 'Shot volume (%)';
  const input = document.createElement('input');
  input.type = 'number';
  input.min = '0';
  input.max = '100';
  input.step = '1';
  input.value = shot.volume ?? 100;
  input.addEventListener('change',() => {
    const value = Number.isFinite(input.valueAsNumber) ?
      Math.min(100,Math.max(0,Math.round(input.valueAsNumber))) : (shot.volume ?? 100);
    input.value = value;
    if (value !== (shot.volume ?? 100)) onChange('volume',value);
  });
  volume.append(input);
  const mute = document.createElement('label');
  mute.className = 'shot-mute';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = Boolean(shot.muted);
  checkbox.addEventListener('change',() => onChange('muted',checkbox.checked));
  mute.append(checkbox,' Mute this shot');
  fields.append(volume,mute);
  controls.append(heading,fields);
  return controls;
}
