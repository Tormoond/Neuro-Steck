// Перший екран класичного сайту збирається на очах: щоразу, коли на нього приходять з інтро,
// а з вимкненим інтро — один раз після оновлення сторінки. Прокрутка знизу нагору збірку
// не запускає. Два кроки:
//   1. на порожній сітці з усіх боків злітається каркас без тексту —
//      шапка, вогники, блискавки, рамки кнопок;
//   2. літери по одній прилітають з глибини, обертаючись у 3D: спершу великий
//      заголовок, далі меню й дрібні підписи. Насамкінець «вмикається» золота кнопка.
// Справжній текст лишається на місці, лише прозорий: літають його копії, розставлені
// за виміряними позиціями. Тому верстка, переклади й читачі екрана нічого не помічають,
// а в останньому кадрі сайт точно такий, як завжди.
import { isIntroOff } from './intro-toggle';
import { isReduced } from './journey-state';
import { onLanguageChange } from './language';

const FRAME = 1000 / 30; // усі часи нижче — у кадрах по 1/30 с; менше число — швидша збірка
const PIECE_FRAMES = 16;
const CHAR_FRAMES = 16;
const TEXT_END = 128; // до цього кадру долітає остання літера
const POWER = { start: 118, length: 14 }; // вмикається золота кнопка
const LIGHT = { start: 124, length: 22 }; // розгораються вогники
const DIM = 0.35; // яскравість вогників, поки сайт збирається

const OVERSHOOT = 'cubic-bezier(0.34, 1.45, 0.64, 1)';
const SNAPPY = 'cubic-bezier(0.16, 1, 0.3, 1)';

// Розмиття в польоті навмисно немає: на відеокарті воно давало помітні ривки.
const HURRY = 4; // натиснули чи гортають далі — добудовуємо у стільки разів швидше
const SETTLE_MS = 450; // стільки сторінка стоїть — людина зупинилась
const FONTS_MS = 1500; // довше на шрифти не чекаємо
const PASS_SPEED = 0.0022; // швидше (екранів за мс) — пролітаємо повз до іншого розділу

// Каркас: [селектор, кадр старту, зсув x, зсув y, поворот]
const PIECES = [
  ['.site-hero-orb-1', 10, -300, 140, -7],
  ['.site-hero-orb-3', 14, 320, -160, 6],
  ['.logo-bolt', 17, -120, -120, -7],
  ['.nav-box', 19, 260, -120, 3],
  ['.header-menu-btn', 19, 160, -120, 6],
  ['.intro-switch', 23, -220, -120, -4],
  ['.site-hero .site-eyebrow-bolt', 23, 180, -260, 7],
  ['.site-hero .btn-primary', 27, -380, 180, -7],
  ['.site-hero .btn-secondary', 31, 400, 140, 7],
  ['.site-hero-orb-5', 35, 120, -260, 5],
  ['.site-hero-orb-2', 39, -240, 160, -6],
  ['.site-hero-orb-4', 44, 260, 160, 6],
];

// Тексти: [селектор, кадр старту першого рядка, кадр старту наступного]
const HERO_TEXTS = [
  ['.site-hero-title', 58, 66],
  ['.site-hero .site-eyebrow span', 79],
  ['.site-hero-text', 84],
  ['.site-hero .btn-primary', 90],
  ['.site-hero .btn-secondary', 95],
];
const HEADER_TEXTS = [
  ['.logo-word-left', 76],
  ['.logo-word-right', 80],
  ['.intro-switch > span:first-child', 82],
  ['.nav-row > .nav-trigger:nth-child(1) > span:first-child', 85],
  ['.nav-row > .nav-trigger:nth-child(2) > span:first-child', 88],
  ['.nav-contact', 91, 91],
  ['.nav-lang-current', 96],
];

const rootClasses = document.documentElement.classList;
const siteRef = document.querySelector('.js-site');
const heroRef = document.querySelector('.site-hero');
const innerRef = document.querySelector('.site-hero-inner');
const headerRef = document.querySelector('.js-header');

// «Випадковість» завжди однакова: політ щоразу той самий
const random = seed => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const spread = (seed, range) => (random(seed) * 2 - 1) * range;
const isDrawn = ref => ref.getClientRects().length > 0;

let mode = 'idle'; // idle — сайт звичайний, armed — чекає на появу, playing — збирається
let isDone = false; // уже збирався: без інтро повторимо лише після оновлення сторінки
let animations = [];
let helpers = []; // тимчасові елементи: сітка й копії літер
let hiddenRefs = []; // справжні тексти, поки замість них літають копії
let settleTimer = 0;
let lastY = 0;
let lastTime = 0;

const play = (ref, keyframes, start, length, options = {}) => {
  const animation = ref.animate(keyframes, {
    delay: start * FRAME,
    duration: length * FRAME,
    fill: 'backwards',
    ...options,
  });
  animations.push(animation);
  return animation;
};

// Копії літер одного елемента точно над справжніми
const buildText = (ref, layerRef, starts) => {
  const layerRect = layerRef.getBoundingClientRect();
  const walker = document.createTreeWalker(ref, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const blocks = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.data.trim()) continue;
    const style = getComputedStyle(node.parentElement);
    const blockRef = document.createElement('span');
    blockRef.className = 'assembly-text';
    blockRef.setAttribute('aria-hidden', 'true');
    ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'textTransform', 'color'].forEach(name => {
      blockRef.style[name] = style[name];
    });
    [...node.data].forEach((char, index) => {
      if (!char.trim()) return;
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getBoundingClientRect();
      if (!rect.width) return;
      const charRef = document.createElement('span');
      charRef.className = 'assembly-char';
      charRef.textContent = char;
      charRef.style.left = `${rect.left - layerRect.left}px`;
      charRef.style.top = `${rect.top - layerRect.top}px`;
      charRef.style.height = `${rect.height}px`;
      charRef.style.lineHeight = `${rect.height}px`;
      blockRef.append(charRef);
    });
    blocks.push({ blockRef, start: starts[Math.min(blocks.length, starts.length - 1)], isPrimary: ref.matches('.btn-primary') });
  }
  hiddenRefs.push(ref);
  return blocks;
};

const buildTexts = (texts, layerRef) => {
  const layer = document.createElement('div');
  layer.className = 'assembly-layer';
  const blocks = texts.flatMap(([selector, ...starts]) => {
    const ref = document.querySelector(selector);
    return ref && isDrawn(ref) ? buildText(ref, layerRef, starts) : [];
  });
  layer.append(...blocks.map(({ blockRef }) => blockRef));
  layerRef.append(layer);
  helpers.push(layer);
  return blocks;
};

const flyText = ({ blockRef, start, isPrimary }, blockIndex, reach) => {
  const charRefs = [...blockRef.children];
  const step = Math.min(1.6, Math.max(0.35, (TEXT_END - start - CHAR_FRAMES) / charRefs.length));
  charRefs.forEach((charRef, index) => {
    const seed = blockIndex * 97 + index * 7;
    const depth = 200 + random(seed + 3) * 560;
    const from = [
      'perspective(900px)',
      `translate3d(${spread(seed + 1, 260) * reach}px, ${spread(seed + 2, 200) * reach}px, ${-depth}px)`,
      `rotateX(${spread(seed + 4, 170)}deg)`,
      `rotateY(${spread(seed + 5, 190)}deg)`,
      `rotateZ(${spread(seed + 6, 120)}deg)`,
    ].join(' ');
    const to = 'perspective(900px) translate3d(0, 0, 0) rotateX(0deg) rotateY(0deg) rotateZ(0deg)';
    play(
      charRef,
      [{ transform: from, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: to, opacity: 1 }],
      start + index * step,
      CHAR_FRAMES,
      { easing: SNAPPY }
    );
  });
  // напис на золотій кнопці темніє разом з її ввімкненням
  if (isPrimary) play(blockRef, [{ color: 'var(--accent)' }, {}], POWER.start, POWER.length);
};

const flyPiece = ([selector, start, x, y, angle], reach) => {
  const ref = document.querySelector(selector);
  if (!ref || !isDrawn(ref)) return;
  play(
    ref,
    [
      { transform: `translate(${x * reach}px, ${y * reach}px) rotate(${angle}deg)` },
      { transform: 'translate(0, 0) rotate(0deg)' },
    ],
    start,
    PIECE_FRAMES,
    { easing: OVERSHOOT }
  );
  if (!ref.matches('.site-hero-orb')) play(ref, [{ opacity: 0 }, {}], start, 5);
};

// Вогники й сяйво: спершу тьмяні, насамкінець розгораються
const lightUp = (ref, start) => {
  const full = Number(getComputedStyle(ref).opacity);
  const end = LIGHT.start + LIGHT.length;
  const at = frame => (frame - start) / (end - start);
  play(
    ref,
    [
      { opacity: 0 },
      { opacity: full * DIM, offset: at(start + 6) },
      { opacity: full * DIM, offset: at(LIGHT.start), easing: 'ease-in-out' },
      { opacity: full },
    ],
    start,
    end - start
  );
};

const finish = () => {
  mode = 'idle';
  clearTimeout(settleTimer);
  const running = animations;
  animations = [];
  running.forEach(animation => animation.cancel());
  helpers.forEach(ref => ref.remove());
  helpers = [];
  hiddenRefs.forEach(ref => ref.classList.remove('is-assembling-text'));
  hiddenRefs = [];
  rootClasses.remove('is-assembly', 'is-assembly-armed', 'is-assembly-near', 'is-assembly-header');
};

const hurry = () => animations.forEach(animation => animation.updatePlaybackRate(HURRY));

const start = () => {
  clearTimeout(settleTimer);
  mode = 'playing';
  isDone = true;
  const reach = Math.min(1, Math.max(0.5, window.innerWidth / 1100)); // на телефоні політ коротший
  // подорож уже за екраном — разом з екраном збирається й шапка
  const hasHeader = siteRef.getBoundingClientRect().top <= 1;
  heroRef.querySelectorAll('.js-reveal').forEach(ref => ref.classList.add('is-shown'));
  if (hasHeader) rootClasses.add('is-site', 'is-assembly-header');
  rootClasses.remove('is-assembly-armed', 'is-assembly-near');

  // спершу міряємо тексти, поки каркас стоїть на своїх місцях
  const blocks = buildTexts(HERO_TEXTS, innerRef);
  if (hasHeader) blocks.push(...buildTexts(HEADER_TEXTS, headerRef));
  hiddenRefs.forEach(ref => ref.classList.add('is-assembling-text'));

  if (hasHeader) {
    play(
      headerRef,
      [{ transform: 'translateY(-120px) rotate(-1.5deg)', opacity: 0 }, { opacity: 1, offset: 0.4 }, {}],
      6,
      PIECE_FRAMES,
      { easing: OVERSHOOT, pseudoElement: '::before' }
    );
  }
  PIECES.filter(([selector]) => hasHeader || selector.startsWith('.site-hero')).forEach(piece => {
    flyPiece(piece, reach);
    if (piece[0].startsWith('.site-hero-orb')) lightUp(document.querySelector(piece[0]), piece[1]);
  });
  lightUp(heroRef.querySelector('.site-hero-glow'), 20);

  const primaryRef = heroRef.querySelector('.btn-primary');
  play(primaryRef, [{ backgroundColor: 'transparent', boxShadow: '0 0 0 transparent' }, {}], POWER.start, POWER.length);
  blocks.forEach((block, index) => flyText(block, index, reach));

  // каркас зібрано — сітка гасне
  const gridRef = helpers.find(ref => ref.matches('.assembly-grid'));
  if (gridRef) play(gridRef, [{ opacity: 1 }, { opacity: 0 }], 48, 14, { fill: 'both' });

  const own = animations;
  Promise.all(own.map(({ finished }) => finished)).then(
    () => own === animations && finish(),
    () => {} // скасовано у finish()
  );
};

const arm = () => {
  mode = 'armed';
  const gridRef = document.createElement('span');
  gridRef.className = 'assembly-grid';
  heroRef.querySelector('.site-hero-depth').append(gridRef);
  helpers.push(gridRef);
  rootClasses.add('is-assembly', 'is-assembly-armed');
};

// Інтро вимкнене, а ми на першому екрані: збираємо одразу, без прокрутки
const begin = () => {
  if (mode === 'idle') arm();
  rootClasses.add('is-assembly-near');
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const limit = new Promise(resolve => setTimeout(resolve, FONTS_MS));
  Promise.race([fonts, limit]).then(() => {
    if (mode === 'armed' && isIntroOff() && window.scrollY < window.innerHeight * 0.4) start();
  });
};

const check = () => {
  const now = performance.now();
  const { scrollY, innerHeight } = window;
  const speed = Math.abs(scrollY - lastY) / innerHeight / Math.max(1, now - lastTime);
  lastY = scrollY;
  lastTime = now;

  const top = siteRef.getBoundingClientRect().top / innerHeight; // де початок сайту, в екранах
  if (top >= 0.98) {
    // сайт під екраном, ми в інтро: готуємось до його появи
    if (mode === 'playing') finish();
    if (mode === 'idle') arm();
    return;
  }
  if (mode === 'playing' && Math.abs(top) > 0.35) hurry();
  if (mode !== 'armed') return;

  clearTimeout(settleTimer);
  if (top < -0.5) {
    finish(); // проїхали повз до іншого розділу
    return;
  }
  const isSlow = speed < PASS_SPEED;
  // під'їжджаємо — шапка гасне, щоб зібратися разом з екраном
  if (isSlow && top < 0.45 && top > -0.05) rootClasses.add('is-assembly-near');
  else if (Math.abs(top) > 0.6) rootClasses.remove('is-assembly-near');
  if (isSlow && Math.abs(top * innerHeight) <= 1.5 && top <= 0) start();
  else if (top < 0.6 && top > -0.4) settleTimer = setTimeout(start, SETTLE_MS);
};

if (siteRef && heroRef && innerRef && headerRef && !isReduced && 'animate' in heroRef) {
  const restart = () => {
    if (mode === 'playing' || (isIntroOff() && mode === 'armed')) finish();
    if (!isIntroOff()) check();
    else if (!isDone && window.scrollY < window.innerHeight * 0.3) begin();
  };
  restart();
  window.addEventListener('scroll', check, { passive: true });
  document.addEventListener('introchange', restart);
  // нетерплячим не заважаємо: дотик, клік чи клавіша швидко добудовують сайт
  ['pointerdown', 'keydown'].forEach(name => window.addEventListener(name, hurry, { passive: true }));
  // інші тексти чи ширина — виміряні позиції вже не дійсні
  onLanguageChange(() => mode === 'playing' && finish());
  let { innerWidth } = window;
  window.addEventListener('resize', () => {
    if (window.innerWidth === innerWidth) return; // на телефоні лише сховався рядок адреси
    innerWidth = window.innerWidth;
    if (mode === 'playing') finish();
  });
}
