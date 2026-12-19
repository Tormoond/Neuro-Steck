import gsap from 'gsap';

// Телефон і планшет: свайп пальцем запускає промотку, а далі сайт сам плавно
// доїжджає до наступного (або попереднього) розділу. Дотик будь-коли зупиняє рух.
const MIN_SWIPE = 24; // коротший рух пальцем не вважаємо свайпом, px
const STOP_GAP = 6; // настільки близько до зупинки — вже на місці, px
const CALM_FRAMES = 3; // скільки кадрів поспіль сторінка має майже стояти

import { isIntroOff } from './intro-toggle';

const stageRefs = [...document.querySelectorAll('.journey .stage')];
const siteRef = document.querySelector('.js-site');
const isStatic = document.documentElement.classList.contains('is-static');

if (stageRefs.length && !isStatic) {
  const position = { y: 0 };
  let glide = null;
  let watcher = 0;
  let startY = 0;

  const getStops = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    // остання зупинка — початок класичного сайту
    return [...stageRefs, siteRef]
      .filter(Boolean)
      .map(ref => Math.min(max, ref.getBoundingClientRect().top + window.scrollY));
  };

  const stop = () => {
    cancelAnimationFrame(watcher);
    if (glide) glide.kill();
    glide = null;
  };

  const glideOn = () => {
    const y = window.scrollY;
    const moved = y - startY;
    if (isIntroOff()) return;
    const stops = getStops();
    const siteTop = stops[stops.length - 1];
    // у класичному сайті гортаємо звичайно, без доводки
    if (startY > siteTop - STOP_GAP && y > siteTop) return;
    if (Math.abs(moved) < MIN_SWIPE || stops.some(top => Math.abs(top - y) < STOP_GAP)) return;

    // з подорожі інерція могла проскочити початок сайту — повертаємо до нього
    const next = moved > 0 ? stops.find(top => top > y) : stops.findLast(top => top < y);
    const target = y > siteTop ? siteTop : next;
    if (target === undefined) return;
    const screens = Math.abs(target - y) / window.innerHeight;
    position.y = y;
    glide = gsap.to(position, {
      y: target,
      // довгий політ крізь лампу — близько 4 с, сусідній розділ — до 2 с
      duration: gsap.utils.clamp(0.6, 4.2, 0.5 + screens * 1.25),
      ease: 'sine.inOut',
      onUpdate: () => window.scrollTo({ top: position.y, behavior: 'instant' }),
    });
  };

  // Чекаємо, поки згасне власна інерція браузера, і лише тоді ведемо далі
  const waitForCalm = () => {
    let last = window.scrollY;
    let calm = 0;
    const check = () => {
      const y = window.scrollY;
      calm = Math.abs(y - last) < 3 ? calm + 1 : 0;
      last = y;
      if (calm >= CALM_FRAMES) glideOn();
      else watcher = requestAnimationFrame(check);
    };
    watcher = requestAnimationFrame(check);
  };

  window.addEventListener(
    'touchstart',
    () => {
      stop();
      startY = window.scrollY;
    },
    { passive: true }
  );
  const onRelease = event => {
    if (event.touches.length) return;
    cancelAnimationFrame(watcher);
    waitForCalm();
  };
  window.addEventListener('touchend', onRelease, { passive: true });
  window.addEventListener('touchcancel', onRelease, { passive: true });
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('keydown', stop);
}
