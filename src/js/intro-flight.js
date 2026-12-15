import { getFilamentPoint } from './bulb-filament';

// Після відео камера без склейки наїжджає на лампу, проходить крізь скло
// і нитку та влітає в нейромережу (neural-network-3d.js). Події:
//   intro:dive    — почався наїзд
//   network:start — нитка на весь екран, починається політ у мережі
//   intro:done    — політ сповільнився, збирається сайт
const DOLLY = 2600;
const DOLLY_SCALE = 15;
const CROSS_AT = 0.74; // частка наїзду, на якій проступає мережа
const FLIGHT = 2500; // політ мережею до появи сайту
const SKIP_FADE = 600;
const START_TIMEOUT = 8000; // відео так і не почало грати → показуємо сайт

const introRef = document.querySelector('.js-intro');
const videoRef = document.querySelector('.js-intro-video');
const bloomRef = document.querySelector('.js-intro-bloom');
const skipRef = document.querySelector('.js-intro-skip');
const siteRef = document.querySelector('.js-site');

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
const clamp01 = v => Math.min(1, Math.max(0, v));

let isDiving = false;
let isNetworkStarted = false;
let isDone = false;
let frameId = 0;

const startNetwork = skipFlight => {
  if (isNetworkStarted) return;
  isNetworkStarted = true;
  emit('network:start', { skipFlight });
};

const finish = () => {
  if (isDone) return;
  isDone = true;
  cancelAnimationFrame(frameId);
  videoRef.pause();
  introRef.classList.add('is-hidden');
  document.body.classList.remove('is-intro');
  siteRef.removeAttribute('aria-hidden');
  window.scrollTo(0, 0);
  emit('intro:done');
};

const dive = () => {
  if (isDiving || isDone) return;
  isDiving = true;
  emit('intro:dive', { duration: DOLLY });

  const [x, y] = getFilamentPoint(videoRef);
  videoRef.style.transformOrigin = `${x}px ${y}px`;
  const t0 = performance.now();

  const tick = now => {
    const elapsed = Math.max(0, now - t0);
    const p = clamp01(elapsed / DOLLY);
    // експоненційний масштаб = стала швидкість камери; старт трохи згладжений
    const move = p * p * (1.6 - 0.6 * p);
    const scale = Math.pow(DOLLY_SCALE, move);
    const center = 1 - Math.pow(1 - p, 2.4);
    const dx = (window.innerWidth / 2 - x) * center;
    const dy = (window.innerHeight / 2 - y) * center;
    videoRef.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;

    const cross = clamp01((p - CROSS_AT) / (1 - CROSS_AT));
    if (cross > 0) startNetwork(false);
    videoRef.style.opacity = 1 - cross;
    // розфокусування ховає пікселі при збільшенні, а золотий тон не дає
    // білим відблискам сіріти, поки відео розчиняється в мережі
    videoRef.style.filter = p > 0.45 ? `blur(${((p - 0.45) * 1.8).toFixed(2)}px) brightness(${1 - cross * 0.45}) sepia(${cross}) saturate(${1 + cross * 2.5})` : '';
    introRef.style.backgroundColor = `rgb(6 4 3 / ${1 - cross})`;

    // теплий спалах лінзи в момент проходу крізь скло
    const after = clamp01((elapsed - DOLLY + 250) / 600);
    const rise = clamp01((p - 0.5) / 0.4);
    bloomRef.style.opacity = rise * rise * (1 - after) * 0.9;

    if (elapsed >= DOLLY * CROSS_AT + FLIGHT) finish();
    else frameId = requestAnimationFrame(tick);
  };
  frameId = requestAnimationFrame(tick);
};

const skip = () => {
  if (isDone) return;
  startNetwork(true);
  introRef.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SKIP_FADE, fill: 'forwards' }).finished.then(finish);
};

if (introRef && videoRef && bloomRef && siteRef) {
  if (reduce) {
    startNetwork(true);
    finish();
  } else {
    setTimeout(() => introRef.classList.add('is-ready'), 1200);

    videoRef.addEventListener('ended', dive);
    videoRef.addEventListener('error', skip);
    videoRef.play().catch(() => introRef.classList.add('is-ready'));

    let isPlaying = false;
    videoRef.addEventListener('playing', () => {
      isPlaying = true;
    });
    setTimeout(() => {
      if (!isPlaying) skip();
    }, START_TIMEOUT);

    if (skipRef) skipRef.addEventListener('click', skip);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') skip();
    });
  }
}
