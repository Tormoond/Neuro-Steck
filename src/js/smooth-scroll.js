// М'яка прокрутка: колесо миші не стрибає рядками, а пливе з інерцією,
// посилання меню доїжджають до розділу з розгоном і гальмуванням.
// На сенсорних екранах колесо не чіпаємо (там свій свайп — js/touch-glide.js),
// а з вимкненою в системі анімацією все працює як звичайно.
const EASE_RATE = 9; // що більше, то швидше сторінка доганяє колесо
const LINE_HEIGHT = 40; // крок «рядка», якщо мишка рахує рядками, px

const rootRef = document.documentElement;
const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasWheel = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

let target = 0;
let position = 0; // власна позиція: браузер округлює scrollY, і без неї рух міг не завершитись
let frame = 0;
let last = 0;
let glide = null; // переліт до розділу: { from, to, start, duration }

const maxScroll = () => rootRef.scrollHeight - window.innerHeight;
const clamp = value => Math.min(maxScroll(), Math.max(0, value));
const easeInOut = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const stop = () => {
  cancelAnimationFrame(frame);
  frame = 0;
  glide = null;
};

const step = now => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (glide) {
    const t = Math.min(1, (now - glide.start) / glide.duration);
    position = glide.from + (glide.to - glide.from) * easeInOut(t);
    if (t >= 1) glide = null;
  } else {
    position += (target - position) * (1 - Math.exp(-dt * EASE_RATE));
    if (Math.abs(target - position) < 0.5) position = target;
  }
  window.scrollTo({ top: position, behavior: 'instant' });
  if (glide || position !== target) frame = requestAnimationFrame(step);
  else frame = 0;
};

const run = () => {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(step);
};

// Плавний переліт до позиції (посилання в меню, кнопки)
export const scrollToY = y => {
  const to = clamp(y);
  if (isReduced) {
    window.scrollTo({ top: to, behavior: 'instant' });
    return;
  }
  stop();
  const from = window.scrollY;
  const screens = Math.abs(to - from) / window.innerHeight;
  target = to;
  glide = { from, to, start: performance.now(), duration: Math.min(2600, 700 + screens * 160) };
  run();
};

const onWheel = event => {
  if (event.ctrlKey || event.defaultPrevented) return; // масштабування сторінки
  // екран завантаження або відкрите меню — сторінка стоїть
  if (rootRef.classList.contains('has-loader') || document.body.classList.contains('is-menu-open')) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? LINE_HEIGHT : event.deltaMode === 2 ? window.innerHeight : 1;
  if (!frame || glide) {
    glide = null;
    target = window.scrollY;
    position = target;
  }
  target = clamp(target + event.deltaY * unit);
  run();
};

if (hasWheel && !isReduced) {
  window.addEventListener('wheel', onWheel, { passive: false });
  // клавіші, повзунок, виділення мишею — віддаємо сторінку браузеру
  ['keydown', 'mousedown'].forEach(name => window.addEventListener(name, stop, { passive: true }));
}
// дотик під час перельоту до розділу — зупиняємося там, де палець
if (!isReduced) {
  window.addEventListener('touchstart', () => glide && stop(), { passive: true });
}
