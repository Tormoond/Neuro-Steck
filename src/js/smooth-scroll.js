// М'яка прокрутка: колесо миші не стрибає рядками, а пливе з інерцією.
// У 3D-подорожі досить одного руху колеса: сайт сам доїжджає до сусіднього екрана,
// посилання меню доїжджають до розділу з розгоном і гальмуванням.
// На сенсорних екранах колесо не чіпаємо (там свій свайп — js/touch-glide.js),
// а з вимкненою в системі анімацією все працює як звичайно.
import { FLIGHT_MS, STOP_GAP, getStops } from './journey-stops';

const MIN_TURN = 24; // менший рух колеса чи тачпада — випадковий, px
const GESTURE_GAP = 150; // пауза, після якої рух колеса вважаємо новим, мс
const REST = 900; // стільки після зупинки гасимо інерцію тачпада, мс
const EASE_RATE = 9; // що більше, то швидше сторінка доганяє колесо
const SNAP_RATE = 4.5; // те саме, коли їдемо до зупинки в секції (карусель робіт)
const SNAP_GAP = 450; // після такої паузи рахуємо прокручене наново, мс
const LINE_HEIGHT = 40; // крок «рядка», якщо мишка рахує рядками, px

const rootRef = document.documentElement;
const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasWheel = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

let target = 0;
let position = 0; // власна позиція: браузер округлює scrollY, і без неї рух міг не завершитись
let raw = 0; // скільки накрутили насправді; target може бути далі — на зупинці
let rate = EASE_RATE;
let snapWheel = null;
let frame = 0;
let last = 0;
let turned = 0; // скільки накрутили колесом за цей рух
let turnedAt = -Infinity;
let arrivedAt = -Infinity; // коли автодокрутка довезла до зупинки
let glide = null; // переліт до розділу: { from, to, start, duration, ease }

const maxScroll = () => rootRef.scrollHeight - window.innerHeight;
const clamp = value => Math.min(maxScroll(), Math.max(0, value));
// довгий політ: м'якіший розгін, рівний хід
const easeSine = t => (1 - Math.cos(Math.PI * t)) / 2;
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
    position = glide.from + (glide.to - glide.from) * glide.ease(t);
    if (t >= 1) {
      if (glide.isStep) arrivedAt = now;
      glide = null;
    }
  } else {
    position += (target - position) * (1 - Math.exp(-dt * rate));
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

// Плавний переліт до позиції (посилання в меню, кнопки); duration — для довгого польоту, мс
export const scrollToY = (y, { duration } = {}) => {
  const to = clamp(y);
  if (isReduced) {
    window.scrollTo({ top: to, behavior: 'instant' });
    return;
  }
  stop();
  const from = window.scrollY;
  const screens = Math.abs(to - from) / window.innerHeight;
  target = to;
  glide = {
    from,
    to,
    start: performance.now(),
    duration: duration ?? Math.min(2600, 700 + screens * 160),
    ease: duration ? easeSine : easeInOut,
  };
  run();
};

// Автодокрутка: від будь-якого місця подорожі до сусідньої зупинки
const stepTo = (stops, direction) => {
  const from = window.scrollY;
  const to =
    direction > 0 ? stops.find(top => top > from + STOP_GAP) : stops.findLast(top => top < from - STOP_GAP);
  if (to === undefined) return;
  const screens = Math.abs(to - from) / window.innerHeight;
  const isFlight = direction > 0 && from < stops[1] - STOP_GAP; // крізь лампу летимо повільніше
  const flight = (FLIGHT_MS * (to - from)) / (stops[1] - stops[0]);
  scrollToY(to + 1, { duration: Math.max(900, isFlight ? flight : 900 + screens * 500) });
  if (glide) glide.isStep = true;
};

// Секція може сама вирішувати, де зупинитись: callback(накручено, напрямок, scrollY) повертає
// { y, raw } — куди їхати й звідки рахувати далі — або null, якщо прокрутка звичайна
export const setWheelSnap = callback => {
  snapWheel = callback;
};

const onWheel = event => {
  if (event.ctrlKey || event.defaultPrevented) return; // масштабування сторінки
  // екран завантаження або відкрите меню — сторінка стоїть
  if (rootRef.classList.contains('has-loader') || document.body.classList.contains('is-menu-open')) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? LINE_HEIGHT : event.deltaMode === 2 ? window.innerHeight : 1;
  const delta = event.deltaY * unit;
  const direction = Math.sign(delta);
  const now = performance.now();
  const gap = now - turnedAt;
  if (!direction) return;
  turnedAt = now;
  // щойно доїхали, а тачпад ще шле інерцію того самого руху
  if (!glide && gap < GESTURE_GAP && now - arrivedAt < REST) return;

  const stops = getStops();
  const siteTop = stops[stops.length - 1] ?? -Infinity;
  const { scrollY } = window;
  const isInJourney = scrollY < siteTop - STOP_GAP || (direction < 0 && scrollY <= siteTop + STOP_GAP);
  if (isInJourney) {
    if (glide && Math.sign(glide.to - glide.from) === direction) return; // вже їдемо туди
    turned = gap > GESTURE_GAP || Math.sign(turned) !== direction ? delta : turned + delta;
    if (Math.abs(turned) < MIN_TURN) return;
    turned = 0;
    stepTo(stops, direction);
    return;
  }

  // той самий рух на зупинці: накручене не губимо (тачпад шле багато дрібних кроків)
  const isFresh = Boolean(glide) || gap > SNAP_GAP || Math.abs(raw - scrollY) > window.innerHeight;
  if (!frame || glide) {
    glide = null;
    target = scrollY;
    position = target;
  }
  if (isFresh) raw = target;
  raw = clamp(raw + delta);
  const snapped = snapWheel?.(raw, direction, scrollY);
  if (snapped) raw = snapped.raw;
  target = snapped ? clamp(snapped.y) : raw;
  rate = snapped ? SNAP_RATE : EASE_RATE;
  // знизу догори: спершу зупиняємось на початку сайту, у подорож веде вже наступний рух
  if (target < siteTop + 1) {
    target = siteTop + 1;
    raw = target;
    arrivedAt = now;
  }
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
