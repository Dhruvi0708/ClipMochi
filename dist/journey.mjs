import { mountPointerRipples } from './pointer-ripples.mjs';
import { mountRunawayStars } from './runaway-stars.mjs';

if (document.documentElement.hasAttribute('data-opening')) {
  await new Promise(resolve => addEventListener('clipmochi:opening-finished',resolve,{once:true}));
}

const svg = document.getElementById('film-route');
const motionButton = document.querySelector('.motion-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ns = 'http://www.w3.org/2000/svg';
const hero = document.querySelector('.hero');
const footer = document.querySelector('footer');
const stars = mountRunawayStars(hero);
const water = mountPointerRipples(hero);
let paused = reducedMotion.matches;
let scene;
let rail;
let fill;
let playhead;
let length = 0;
let progress = 0;
let target = 0;
let animationFrame;
let layoutFrame;

function shape(name, attributes, parent = svg) {
  const node = document.createElementNS(ns, name);
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  parent.append(node);
  return node;
}

function documentProgress() {
  return Math.min(1,Math.max(0,scrollY / Math.max(1,document.documentElement.scrollHeight-innerHeight)));
}

function paint() {
  if (!rail) return;
  const distance = length * progress;
  fill.style.strokeDasharray = length + ' ' + length;
  fill.style.strokeDashoffset = length - distance;
  const point = rail.getPointAtLength(distance);
  const ahead = rail.getPointAtLength(Math.min(length,distance+1));
  const behind = rail.getPointAtLength(Math.max(0,distance-1));
  const angle = Math.atan2(ahead.y-behind.y,ahead.x-behind.x) * 180 / Math.PI;
  playhead.setAttribute('transform','translate('+point.x+' '+point.y+') rotate('+angle+')');
}

function advance() {
  animationFrame = undefined;
  progress += (target-progress)*.19;
  if (Math.abs(target-progress) < .0008) progress = target;
  paint();
  if (target !== progress && !paused) animationFrame = requestAnimationFrame(advance);
}

function layFilmstrip() {
  layoutFrame = undefined;
  const width = document.documentElement.clientWidth;
  const intro = hero.getBoundingClientRect();
  const ending = footer.getBoundingClientRect();
  const small = width <= 650;
  const stripWidth = small ? 12 : 24;
  const startY = intro.top + scrollY - (small ? 10 : 19);
  const endY = ending.top + scrollY - (small ? 28 : 40);
  const margin = width - intro.right;
  const outer = width - margin * .37;
  const inner = width - margin * .64;
  const bend = small ? 42 : 92;
  const firstSweep = (endY-startY)*.42 + startY;
  const startX = intro.right - (small ? 68 : 130);
  const endX = intro.right - (small ? 48 : 118);
  const route = [
    'M', startX,startY,
    'C', outer-20,startY-10,outer,startY+bend*.22,outer,startY+bend,
    'C', outer,firstSweep-bend,inner,firstSweep-bend,inner,firstSweep,
    'C', inner,firstSweep+bend,outer,firstSweep+bend,outer,firstSweep+bend*2,
    'L', outer,endY-bend,
    'C', outer,endY-bend*.22,outer-16,endY,endX,endY
  ].join(' ');
  const height = Math.ceil(ending.bottom+scrollY);

  svg.replaceChildren();
  svg.setAttribute('height',height);
  svg.setAttribute('viewBox',[0,0,width,height].join(' '));
  const line = {d:route,fill:'none','stroke-linecap':'round','stroke-width':stripWidth};
  rail = shape('path',{...line,stroke:'#e5d9f4'});
  fill = shape('path',{...line,stroke:'#a887df'});
  length = rail.getTotalLength();

  const marks = shape('g',{});
  const step = small ? 15 : 26;
  for (let distance = step/2; distance < length; distance += step) {
    const point = rail.getPointAtLength(distance);
    const next = rail.getPointAtLength(Math.min(length,distance+1));
    const angle = Math.atan2(next.y-point.y,next.x-point.x)*180/Math.PI;
    const mark = shape('g',{transform:'translate('+point.x+' '+point.y+') rotate('+angle+')'},marks);
    shape('rect',{x:-step*.4,y:-stripWidth*.26,width:step*.8,height:stripWidth*.52,rx:2,fill:'#fcfaff','fill-opacity':'.8'},mark);
    for (const side of [-1,1]) {
      for (const shift of [-1,1]) {
        shape('rect',{x:shift*step*.24-1.5,y:side*stripWidth*.39-1,width:3,height:2,rx:.6,fill:'#fcfaff'},mark);
      }
    }
  }

  playhead = shape('g',{});
  const radius = small ? 8 : 13;
  shape('circle',{r:radius+4,fill:'#f7ecff','fill-opacity':'.85'},playhead);
  shape('circle',{r:radius,fill:'#7954c5',stroke:'#fff','stroke-width':2},playhead);
  const tip = radius*.36;
  shape('path',{d:'M '+(-tip)+' '+(-tip)+' L '+tip+' 0 L '+(-tip)+' '+tip+' Z',fill:'#fff'},playhead);
  paint();
}

function scheduleLayout() {
  if (layoutFrame === undefined) layoutFrame = requestAnimationFrame(layFilmstrip);
}

function updateMotion() {
  motionButton.textContent = paused ? 'Play animation' : 'Pause animation';
  scene?.setMotion(!paused);
  stars.setMotion(!paused);
  water.setMotion(!paused);
  if (paused && animationFrame !== undefined) {
    cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
  }
  if (!paused) followScroll();
}

function followScroll() {
  if (paused) return;
  target = documentProgress();
  if (animationFrame === undefined) animationFrame = requestAnimationFrame(advance);
}

progress = target = documentProgress();
const sizing = new ResizeObserver(scheduleLayout);
sizing.observe(document.querySelector('main'));
sizing.observe(footer);
addEventListener('resize',scheduleLayout);
addEventListener('scroll',followScroll,{passive:true});
reducedMotion.addEventListener('change',event => {
  paused = event.matches;
  updateMotion();
});
motionButton.addEventListener('click',() => {
  paused = !paused;
  updateMotion();
});
motionButton.hidden = false;
scheduleLayout();
updateMotion();

try {
  const { mountCrew } = await import('./mochi-crew.mjs');
  scene = mountCrew(document.querySelectorAll('[data-crew]'));
  updateMotion();
} catch (error) {
  console.warn('Live 3D crew unavailable:',error.message);
}
