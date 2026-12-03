const svg = document.getElementById('film-route');
const motionButton = document.querySelector('.motion-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ns = 'http://www.w3.org/2000/svg';
const destinations = ['.hero', '#how', '#styles', '#studio', '.workspace', 'footer']
  .map(selector => document.querySelector(selector));
let paused = reducedMotion.matches;
let scene;
let film;
let filmLength = 0;
let latestScroll = scrollY;
let frozenScroll = scrollY;
let drawPending = false;

function shape(name, attributes, parent = svg) {
  const node = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

function layFilmstrip() {
  drawPending = false;
  const width = document.documentElement.clientWidth;
  const height = Math.ceil(destinations.at(-1).getBoundingClientRect().bottom + scrollY);
  const [hero, how, styles, studio, workspace, footer] = destinations.map(element => {
    const box = element.getBoundingClientRect();
    return {top: box.top + scrollY, bottom: box.bottom + scrollY};
  });
  const small = width <= 650;
  const rim = small ? 13 : Math.max(29, (width - 1240) / 2 - 17);
  const right = width - rim;
  const left = rim;
  const stripWidth = small ? 33 : 57;
  const start = width * .82;
  const howGap = (hero.bottom + how.top + (small ? 70 : 90)) / 2;
  const stylesGap = (how.bottom + styles.top + (small ? 70 : 90)) / 2;
  const studioGap = (styles.bottom + studio.top + (small ? 70 : 90)) / 2;
  const endX = width * .72;
  const endY = footer.top - 14;
  const route = [
    'M', start, hero.top + 24,
    'C', right, hero.top + 24, right, hero.top + 116, right, hero.top + 165,
    'L', right, hero.bottom - 44,
    'C', right, howGap + 20, left, howGap - 42, left, howGap + 40,
    'L', left, how.bottom - 30,
    'C', left, stylesGap + 44, right, stylesGap - 50, right, stylesGap + 52,
    'L', right, styles.bottom - 26,
    'C', right, studioGap + 49, left, studioGap - 44, left, studioGap + 66,
    'L', left, Math.max(studioGap + 66, workspace.bottom - 38),
    'C', left, endY + 35, endX - 100, endY - 18, endX, endY
  ].join(' ');

  svg.replaceChildren();
  svg.setAttribute('height', height);
  svg.setAttribute('viewBox', [0,0,width,height].join(' '));
  const rail = {d:route, fill:'none','stroke-linecap':'round'};
  const base = shape('path', {...rail, stroke:'#e0d2f3','stroke-width':stripWidth});
  film = shape('path', {...rail, stroke:'#b79ae9','stroke-width':stripWidth});
  filmLength = base.getTotalLength();
  const marks = shape('g', {});
  const frameStep = small ? 32 : 52;
  const holeStep = frameStep / 3;
  for (let distance = holeStep / 2; distance < filmLength; distance += holeStep) {
    const point = base.getPointAtLength(distance);
    const next = base.getPointAtLength(Math.min(filmLength,distance+2));
    const angle = Math.atan2(next.y-point.y,next.x-point.x) * 180 / Math.PI;
    const mark = shape('g',{transform:'translate('+point.x+' '+point.y+') rotate('+angle+')'}, marks);
    for (const side of [-1,1]) {
      shape('rect',{x:-3.5,y:side*(stripWidth/2-5)-2,width:7,height:4,rx:1.3,fill:'#fcfaff'},mark);
    }
    if (Math.round((distance-holeStep/2)/holeStep) % 3 === 1) {
      shape('rect',{x:-(frameStep-5)/2,y:-stripWidth*.31,width:frameStep-5,height:stripWidth*.62,rx:4,fill:'#f9f4ff','fill-opacity':'.83'},mark);
    }
  }
  updateProgress();
}

function updateProgress() {
  if (!film) return;
  const limit = Math.max(1,document.documentElement.scrollHeight-innerHeight);
  const progress = Math.min(1,Math.max(0,(paused ? frozenScroll : latestScroll) / limit));
  film.style.strokeDasharray = filmLength + ' ' + filmLength;
  film.style.strokeDashoffset = filmLength * (1-progress);
}

function motionState() {
  if (paused) frozenScroll = latestScroll;
  motionButton.textContent = paused ? 'Play animation' : 'Pause animation';
  updateProgress();
  scene?.setMotion(!paused);
}

const sizing = new ResizeObserver(() => {
  if (!drawPending) {
    drawPending = true;
    requestAnimationFrame(layFilmstrip);
  }
});
for (const element of destinations) sizing.observe(element);
addEventListener('resize', layFilmstrip);
let scrollPending = false;
addEventListener('scroll', () => {
  latestScroll = scrollY;
  if (scrollPending) return;
  scrollPending = true;
  requestAnimationFrame(() => {
    scrollPending = false;
    if (!paused) updateProgress();
  });
}, {passive:true});
reducedMotion.addEventListener('change', event => {
  paused = event.matches;
  motionState();
});
motionButton.addEventListener('click', () => {
  paused = !paused;
  motionState();
});
motionButton.hidden = false;
motionState();

try {
  const { mountCrew } = await import('./mochi-crew.mjs');
  scene = mountCrew(document.querySelectorAll('[data-crew]'));
  motionState();
} catch (error) {
  console.warn('Live 3D crew unavailable:', error.message);
}

