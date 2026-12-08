import {mediaName} from './media-library.mjs';

export function connectShotTimeline({seek,reorder}) {
  const panel = document.getElementById('shot-strip');
  const zoom = document.getElementById('timeline-zoom');
  const track = document.getElementById('shot-track');
  const tiles = document.getElementById('shot-tiles');
  const marker = document.getElementById('shot-marker');
  let source;
  let disabled = false;

  function clearDrop() {
    tiles.querySelector('.drop-before, .drop-after')?.classList.remove('drop-before','drop-after');
  }

  function syncZoom() {
    track.style.width = Number(zoom.value)*100 + '%';
  }
  zoom.addEventListener('change',syncZoom);
  syncZoom();

  return {
    render(shots,assets) {
      source = undefined;
      tiles.replaceChildren();
      panel.hidden = shots.length === 0;
      for (const [index,shot] of shots.entries()) {
        const tile = document.createElement('button');
        const asset = assets.get(shot.id);
        tile.type = 'button';
        tile.className = 'shot-tile';
        tile.style.flexGrow = shot.length;
        tile.draggable = !disabled && shots.length > 1;
        tile.disabled = disabled;
        tile.title = mediaName(asset) + ' · ' + shot.length.toFixed(2) + ' s';
        tile.setAttribute('aria-label','Shot ' + (index+1) + ', ' + tile.title);
        tile.textContent = (index+1) + ' · ' + mediaName(asset);
        tile.addEventListener('click',() => seek(index));
        tile.addEventListener('keydown',event => {
          if (!event.altKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
          const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
          if (next < 0 || next >= shots.length) return;
          event.preventDefault();
          reorder(index,next);
          tiles.children[next]?.focus();
        });
        tile.addEventListener('dragstart',event => {
          if (disabled || shots.length < 2) return event.preventDefault();
          source = index;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain','ClipMochi shot');
        });
        tile.addEventListener('dragover',event => {
          if (disabled || source === undefined || source === index) return;
          event.preventDefault();
          clearDrop();
          event.dataTransfer.dropEffect = 'move';
          const box = tile.getBoundingClientRect();
          tile.classList.add(event.clientX < box.left + box.width/2 ? 'drop-before' : 'drop-after');
        });
        tile.addEventListener('dragleave',clearDrop);
        tile.addEventListener('dragend',() => {
          source = undefined;
          clearDrop();
        });
        tile.addEventListener('drop',event => {
          if (disabled || source === undefined || source === index) return;
          event.preventDefault();
          const box = tile.getBoundingClientRect();
          const insertion = event.clientX < box.left + box.width/2 ? index : index+1;
          const next = source < insertion ? insertion-1 : insertion;
          const from = source;
          source = undefined;
          clearDrop();
          reorder(from,next);
        });
        tiles.append(tile);
      }
    },
    setPosition(time,duration,selected) {
      marker.style.left = (duration ? time/duration*100 : 0) + '%';
      for (const [index,tile] of Array.from(tiles.children).entries()) {
        if (index === selected) tile.setAttribute('aria-current','true');
        else tile.removeAttribute('aria-current');
      }
    },
    controls(busy) {
      disabled = busy;
      zoom.disabled = busy;
      for (const tile of tiles.children) {
        tile.disabled = busy;
        tile.draggable = !busy && tiles.children.length > 1;
      }
    }
  };
}
