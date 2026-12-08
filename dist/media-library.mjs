export function mediaName(item) {
  return item.label || item.file.name;
}

export async function findDuplicateMedia(file,items) {
  const chunkSize = 1024*1024;
  for (const item of items) {
    if (item.file.size !== file.size) continue;
    let same = true;
    for (let offset = 0; offset < file.size && same; offset += chunkSize) {
      const end = offset+chunkSize;
      const [original,candidate] = await Promise.all([item.file,file].map(blob =>
        blob.slice(offset,end).arrayBuffer().then(buffer => new Uint8Array(buffer))));
      for (let index = 0; index < candidate.length; index++) {
        if (original[index] === candidate[index]) continue;
        same = false;
        break;
      }
    }
    if (same) return item;
  }
}

export function connectMediaDetails(onSave) {
  const dialog = document.getElementById('media-details');
  const form = document.getElementById('media-details-form');
  const name = document.getElementById('media-label');
  const folder = document.getElementById('media-item-folder');
  const original = document.getElementById('original-media-name');
  const preview = document.getElementById('source-preview');
  const feedback = document.getElementById('source-preview-status');
  const filter = document.getElementById('media-folder-filter');
  const suggestions = document.getElementById('media-folder-names');
  let item;
  let folders = [];

  form.addEventListener('submit',event => {
    event.preventDefault();
    const asset = item;
    const label = name.value.trim() || asset.file.name;
    const requested = folder.value.trim();
    const destination = folders.find(folder => folder.toLowerCase() === requested.toLowerCase()) ?? requested;
    dialog.close();
    if (label === mediaName(asset) && destination === (asset.folder ?? '')) return;
    onSave(asset,label,destination);
  });
  document.getElementById('close-media-details').addEventListener('click',() => dialog.close());
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    const video = preview.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    preview.replaceChildren();
    item = undefined;
  });
  return {
    open(asset) {
      item = asset;
      name.value = mediaName(asset);
      folder.value = asset.folder ?? '';
      original.textContent = asset.file.name;
      feedback.textContent = '';
      const visual = document.createElement(asset.isPhoto ? 'img' : 'video');
      if (asset.isPhoto) {
        visual.alt = mediaName(asset);
      } else {
        visual.controls = true;
        visual.playsInline = true;
        visual.preload = 'auto';
        visual.poster = asset.thumbnail ?? '';
        visual.setAttribute('aria-label',mediaName(asset));
      }
      visual.addEventListener('error',() => {
        if (dialog.open && preview.contains(visual)) feedback.textContent = 'This file could not be previewed.';
      });
      preview.replaceChildren(visual);
      dialog.showModal();
      visual.src = asset.url;
    },
    updateFolders(items) {
      const selection = filter.value;
      folders = [...new Set(items.map(item => item.folder).filter(Boolean))].sort((a,b) => a.localeCompare(b));
      filter.replaceChildren(new Option('All folders','all'),new Option('Unfiled','unfiled'),
        ...folders.map(folder => new Option(folder,'folder:' + folder)));
      if (Array.from(filter.options).some(option => option.value === selection)) filter.value = selection;
      suggestions.replaceChildren(...folders.map(folder => new Option(folder)));
    },
    inFolder(item) {
      return filter.value === 'all' || (item.folder ? filter.value === 'folder:' + item.folder : filter.value === 'unfiled');
    },
    selectedFolder() {
      return filter.value.startsWith('folder:') ? filter.value.slice(7) : '';
    }
  };
}
