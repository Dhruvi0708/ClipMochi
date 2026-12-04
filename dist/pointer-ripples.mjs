export function mountPointerRipples(hero) {
  const surface = document.createElement('div');
  surface.className = 'pointer-water';
  surface.setAttribute('aria-hidden','true');
  document.body.append(surface);

  let enabled = false;
  let last;

  function ripple(event) {
    if (!enabled || !event.isPrimary) return;
    const {clientX:x,clientY:y,timeStamp:time} = event;
    if (last && time-last.time < 165) {
      if (time-last.time < 65 || Math.hypot(x-last.x,y-last.y) < 29) return;
    }
    const {top,bottom} = hero.getBoundingClientRect();
    if (y < top - 40 || y > bottom + 24) {
      last = undefined;
      return;
    }
    last = {x,y,time};

    const ring = document.createElement('span');
    ring.className = 'pointer-ripple';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    ring.addEventListener('animationend',animation => {
      if (!animation.pseudoElement && animation.animationName === 'water-expand') ring.remove();
    });

    if (surface.childElementCount >= 10) surface.firstElementChild.remove();
    surface.append(ring);
  }

  addEventListener('pointermove',event => {
    if (event.pointerType !== 'touch') ripple(event);
  },{passive:true});
  addEventListener('pointerdown',event => {
    if (event.pointerType === 'touch') ripple(event);
  },{passive:true});

  return {setMotion(value) {
    enabled = value;
    if (!enabled) {
      last = undefined;
      surface.replaceChildren();
    }
  }};
}
