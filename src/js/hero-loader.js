// Екран завантаження «приціл». Поки він на екрані, за ним вантажиться й прогрівається 3D-сцена
// (шейдери, текстури, усі вигляди подорожі), тому після нього нічого не смикається.
// Відсоток — справжній: кожен етап сцени повідомляє про себе подією на document, а між
// подіями число потроху повзе далі, тому не завмирає й не стрибає.
// Кільце сходиться разом із відсотком; на 100% приціл фіксується, число змінюється назвою,
// і екран розчиняється в лампу. Дотик, клік або клавіша після 100% одразу відкривають сайт.
const MAX_SPEED = 46; // %/с: приціл не сходиться швидше, ніж це можна роздивитися
const STIFFNESS = 4; // як жваво число наздоганяє прогрес: менше — плавніше
const CREEP = 16; // на скільки % число може забігти вперед, поки етап ще триває
const CREEP_TIME = 3; // як швидко воно туди повзе, с
const SPIN = 40; // швидкість кільця на 0%, градусів за секунду
const MAX_LOAD_MS = 15000; // щось зависло — не тримаємо людину довше
const HOLD = 0.7; // скільки біле «100%» тримається, перш ніж стати назвою, с
const FILL = HOLD + 0.48; // мить, коли назва загоряється, с після 100%
const LINGER = 1.6; // скільки назва з підписом стоїть, перш ніж розчинитися, с
const LEAVE_MS = 700; // має збігатися з transition у css/loader.css
const TICKS = 72;
const LINE = 522; // довжина горизонтальної лінії, px сцени

const WARM = 'rgb(150 128 100 / 0.6)';
const AMBER = '#f0a040';

const rootRef = document.documentElement;
const loaderRef = document.querySelector('.js-loader');

const clamp01 = value => Math.min(1, Math.max(0, value));
const mix = (from, to, t) => from + (to - from) * t;
const ramp = (value, start, length) => clamp01((value - start) / length);
const easeOut = t => 1 - (1 - t) ** 3;
const easeIn = t => t ** 3;
const snappy = t => (t >= 1 ? 1 : 1 - 2 ** (-11 * t));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Кільце: 72 риски й чотири хрестики
const buildRing = () => {
  const svgNs = 'http://www.w3.org/2000/svg';
  const addLine = (parentRef, [x1, y1, x2, y2], width) => {
    const lineRef = document.createElementNS(svgNs, 'line');
    Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => lineRef.setAttribute(key, value.toFixed(1)));
    if (width) lineRef.setAttribute('stroke-width', width);
    parentRef.append(lineRef);
  };
  const ticksRef = loaderRef.querySelector('.js-loader-ticks');
  for (let i = 0; i < TICKS; i += 1) {
    const angle = (i * 5 * Math.PI) / 180;
    const isLong = i % 6 === 0;
    const inner = isLong ? 352 : 368;
    addLine(
      ticksRef,
      [Math.cos(angle) * 380, Math.sin(angle) * 380, Math.cos(angle) * inner, Math.sin(angle) * inner],
      isLong ? '2' : ''
    );
  }
  const marksRef = loaderRef.querySelector('.js-loader-marks');
  [45, 135, 225, 315].forEach(degrees => {
    const angle = (degrees * Math.PI) / 180;
    const x = Math.cos(angle) * 460;
    const y = Math.sin(angle) * 460;
    addLine(marksRef, [x - 10, y, x + 10, y]);
    addLine(marksRef, [x, y - 10, x, y + 10]);
  });
};

// Сцена 1920×1080 вписується в будь-який екран; у портреті — вужча середина із запасом з боків
const fitStage = () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = width < height;
  loaderRef.classList.toggle('is-portrait', isPortrait);
  const scale = isPortrait ? Math.min(width / 1100, height / 1600) : Math.min(width / 1920, height / 1080);
  loaderRef.querySelector('.js-loader-stage').style.transform = `translate(-50%, -50%) scale(${scale})`;
};

// ---------- справжній прогрес ----------
const trackProgress = () => {
  const progress = { done: 0, total: 0, doneCount: 0, totalCount: 0 };
  const parts = {}; // частково пройдені етапи: назва → скільки ваги вже зараховано

  // 3D не буде (Intro вимкнули, нема WebGL) — етапи сцени вважаємо пройденими
  const sceneGone = new Promise(resolve => {
    const check = () => {
      if (rootRef.classList.contains('is-static') || rootRef.classList.contains('is-intro-off')) resolve();
    };
    new MutationObserver(check).observe(rootRef, { attributes: true, attributeFilter: ['class'] });
    check();
  });
  const onEvent = name =>
    Promise.race([new Promise(resolve => document.addEventListener(name, resolve, { once: true })), sceneGone]);
  const track = (promise, weight, name) => {
    if (name) parts[name] = { weight, done: 0 };
    progress.total += weight;
    progress.totalCount += 1;
    Promise.resolve(promise)
      .catch(() => {})
      .then(() => {
        progress.done += weight;
        progress.doneCount += 1;
        delete parts[name];
      });
  };
  // дрібні кроки всередині етапу: { stage, part }, part — від 0 до 1
  document.addEventListener('scenestep', ({ detail: { stage, part } }) => {
    if (parts[stage]) parts[stage].done = parts[stage].weight * part;
  });

  track(document.fonts?.ready, 1);
  track(
    new Promise(resolve =>
      document.readyState === 'complete' ? resolve() : window.addEventListener('load', resolve, { once: true })
    ),
    2
  );
  track(onEvent('scenechunk'), 2); // 3D-рушій
  track(onEvent('sceneready'), 3, 'sceneready'); // лампа, скло, світло
  track(onEvent('scenewarm'), 4, 'scenewarm'); // нейрони й усі вигляди подорожі

  const startedAt = performance.now();
  progress.percent = () => {
    if (progress.doneCount === progress.totalCount || performance.now() - startedAt > MAX_LOAD_MS) return 100;
    const partial = Object.values(parts).reduce((sum, { done }) => sum + done, 0);
    return ((progress.done + partial) / progress.total) * 100;
  };
  return progress;
};

const createScope = () => {
  const get = name => loaderRef.querySelector(`.js-loader-${name}`);
  const refs = {
    scene: get('scene'),
    light: get('light'),
    ring: get('ring'),
    ringMain: get('ring-main'),
    ringTicks: get('ring-ticks'),
    lineLeft: get('line-left'),
    lineRight: get('line-right'),
    assets: get('assets'),
    target: get('target'),
    targetValue: get('target-value'),
    count: get('count'),
    countOutline: get('count-outline'),
    countHot: get('count-hot'),
    countGlow: get('count-glow'),
    countSolid: get('count-solid'),
    brand: get('brand'),
    brandOutline: get('brand-outline'),
    brandGlow: get('brand-glow'),
    brandSolid: get('brand-solid'),
    eyebrow: get('eyebrow'),
    sub: get('sub'),
  };
  const readoutRefs = loaderRef.querySelectorAll('.js-loader-readout');
  const litRefs = loaderRef.querySelectorAll('.js-loader-lit');
  const numberRefs = loaderRef.querySelectorAll('.js-loader-number');
  const [firstShockRef, secondShockRef] = loaderRef.querySelectorAll('.js-loader-shock');
  litRefs.forEach(ref => ref.setAttribute('stroke', WARM));

  // Обертання веде відеокарта: воно не зупиняється, навіть коли скрипти зайняті сценою
  const spin = (ref, degrees, duration) =>
    ref.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${degrees}deg)` }], {
      duration,
      iterations: Infinity,
    });
  const ringSpin = spin(refs.ringMain, 360, (360 / SPIN) * 1000);
  spin(refs.ringTicks, -360, 150000); // внутрішні риски «дихають» завжди

  // Стан, що накопичується з кадру в кадр
  let shown = 0;
  let goal = 0; // куди рухається число: справжній прогрес плюс повільне повзання
  let speed = 0;
  let lastAssets = '';
  let isHot = false;
  let lastNumber = -1;
  let lockedAt = null;

  // Один кадр: t — секунди від початку, dt — від минулого кадру; повертає секунди після 100%
  return ({ t, dt, percent, doneCount, totalCount }) => {
    // --- прогрес: справжній, а швидкість змінюється м'яко, як у пружини ---
    if (lockedAt === null) {
      const isDone = percent >= 100;
      goal = Math.max(goal, percent);
      const ahead = Math.min(98, percent + CREEP);
      if (ahead > goal) goal += (ahead - goal) * (1 - Math.exp(-dt / CREEP_TIME));
      // наприкінці цілимось трохи далі за 100, щоб не гальмувати на останніх відсотках
      const aim = isDone ? 108 : goal;
      // дрібними кроками: після довгого кадру пружина не розгойдується
      const steps = Math.ceil(dt / 0.017);
      const step = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        speed += (STIFFNESS ** 2 * (aim - shown) - 2 * STIFFNESS * speed) * step;
        speed = Math.min(MAX_SPEED, Math.max(0, speed));
        shown += speed * step;
      }
      shown = Math.min(shown, isDone ? 100 : 99);
    }
    const p = shown / 100;

    const heat = ramp(p, 0.88, 0.11);
    const number = Math.floor(shown);
    if (number !== lastNumber || isHot !== heat > 0) {
      lastNumber = number;
      isHot = heat > 0;
      // розжарений шар із сяйвом дорогий: не чіпаємо його, поки він невидимий
      numberRefs.forEach(ref => {
        if (isHot || !refs.countHot.contains(ref)) ref.textContent = number;
      });
      loaderRef.setAttribute('aria-valuenow', number);
      ringSpin.updatePlaybackRate(mix(1, 0.15, p)); // що ближче до 100%, то спокійніше
    }
    const assets = `${doneCount}/${totalCount}`;
    if (assets !== lastAssets) {
      lastAssets = assets;
      refs.assets.textContent = assets;
    }

    // --- приціл сходиться разом із прогресом, поки не завантажилось — тремтить ---
    refs.ring.style.opacity = clamp01(t / 0.35);
    const converge = 1 - (1 - p) ** 2;
    const wobble = (1 - p) ** 2;
    const x = (Math.sin(t * 2.3) * 16 + Math.sin(t * 5.1) * 4) * wobble;
    const y = (Math.cos(t * 1.9) * 12 + Math.cos(t * 4.3) * 3) * wobble;
    refs.ring.style.transform = `translate(${x}px, ${y}px) scale(${mix(2.8, 1, converge)})`;

    const slide = easeOut(ramp(p, 0.35, 0.3));
    refs.lineLeft.style.transform = `translateX(${-LINE * (1 - slide)}px)`;
    refs.lineRight.style.transform = `translateX(${LINE * (1 - slide)}px)`;
    const readout = ramp(p, 0.55, 0.1);
    readoutRefs.forEach(ref => {
      ref.style.opacity = readout;
      ref.style.transform = `translateY(${8 * (1 - readout)}px)`;
    });

    refs.scene.style.transform = `scale(${1 + 0.015 * p})`;

    // --- 100%: приціл фіксується ---
    if (shown >= 100 && lockedAt === null) {
      lockedAt = t;
      ringSpin.pause();
      document.dispatchEvent(new Event('loaderfull')); // сцена під екраном може оживати
      litRefs.forEach(ref => ref.setAttribute('stroke', AMBER));
      refs.target.classList.add('is-lit');
      refs.targetValue.textContent = 'LOCKED';
    }
    const since = lockedAt === null ? -1 : t - lockedAt;
    const isLit = since >= 0;

    // лічильник: контур → розжарений → біле «100%» → стискається й зникає
    const firstFlash = isLit ? 1 - clamp01(since / 0.27) : 0;
    const countOut = isLit ? easeIn(clamp01((since - HOLD) / 0.22)) : 0;
    const intro = snappy(clamp01(t / 0.37));
    refs.countOutline.style.opacity = isLit ? 0 : 1 - heat;
    refs.countHot.style.opacity = isLit ? 0 : heat;
    refs.countSolid.style.opacity = isLit ? 1 : 0;
    refs.countGlow.style.opacity = isLit ? Math.max(firstFlash, 0.12) : 0;
    refs.count.style.opacity = clamp01(t / 0.2) * (1 - countOut);
    refs.count.style.transform = `scale(${mix(3.2, 1, intro) * mix(1, 0.82, countOut)})`;

    // назва: контур влітає, потім така сама різка заливка
    const brandIn = isLit ? clamp01((since - HOLD - 0.1) / 0.35) : 0;
    const isBrandLit = isLit && since >= FILL;
    const secondFlash = isBrandLit ? 1 - clamp01((since - FILL) / 0.3) : 0;
    refs.brand.style.opacity = clamp01(brandIn * 4);
    refs.brand.style.transform = `scale(${mix(1.1, 1, snappy(brandIn))})`;
    refs.brandOutline.style.opacity = isBrandLit ? 0 : 1;
    refs.brandSolid.style.opacity = isBrandLit ? 1 : 0;
    refs.brandGlow.style.opacity = isBrandLit ? Math.max(secondFlash, 0.1) : 0;

    // ударні хвилі: на 100% і коли загоряється назва
    const firstShock = isLit ? easeOut(clamp01(since / 0.47)) : 0;
    const secondShock = isBrandLit ? easeOut(clamp01((since - FILL) / 0.55)) : 0;
    firstShockRef.style.opacity = isLit ? 0.9 * (1 - firstShock) : 0;
    firstShockRef.style.transform = `scale(${1 + 0.39 * firstShock})`;
    secondShockRef.style.opacity = isBrandLit ? 0.7 * (1 - secondShock) : 0;
    secondShockRef.style.transform = `scale(${1 + 0.55 * secondShock})`;

    refs.light.style.opacity = 0.08 + 0.1 * heat + 0.35 * Math.max(firstFlash, secondFlash) + (isBrandLit ? 0.06 : 0);

    // напрям і підпис піднімаються, коли назва загорілась
    const eyebrow = isBrandLit ? easeOut(clamp01((since - FILL - 0.08) / 0.4)) : 0;
    const sub = isBrandLit ? easeOut(clamp01((since - FILL - 0.2) / 0.4)) : 0;
    refs.eyebrow.style.opacity = eyebrow;
    refs.eyebrow.style.transform = `translateY(${14 * (1 - eyebrow)}px)`;
    refs.sub.style.opacity = sub;
    refs.sub.style.transform = `translateY(${14 * (1 - sub)}px)`;

    return since;
  };
};

// Один безперервний таймлайн: від 0% до розчинення в лампу
const runScope = () =>
  new Promise(resolve => {
    const progress = trackProgress();
    const render = createScope();
    let last = null;
    let t = 0;
    let isSkipped = false;

    // після 100% будь-який дотик чи клавіша — одразу на сайт
    const skip = () => {
      isSkipped = true;
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach(name => window.addEventListener(name, skip, { passive: true }));

    const frame = now => {
      // час теж накопичуємо: після довгого кадру рух продовжується, а не перестрибує
      const dt = Math.min(0.1, (now - (last ?? now)) / 1000);
      last = now;
      t += dt;
      const since = render({
        t,
        dt,
        percent: progress.percent(),
        doneCount: progress.doneCount,
        totalCount: progress.totalCount,
      });
      if (since >= FILL + LINGER || (since >= 0 && isSkipped)) {
        events.forEach(name => window.removeEventListener(name, skip));
        resolve();
        return;
      }
      // до 100% дотики не рахуються
      if (since < 0) isSkipped = false;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

const leave = async () => {
  // лампа вже під екраном: літери починають злітатися, поки він розчиняється
  document.dispatchEvent(new Event('loaderdone'));
  loaderRef.removeAttribute('role');
  loaderRef.classList.add('is-leaving');
  await wait(LEAVE_MS);
  rootRef.classList.remove('has-loader');
  loaderRef.remove();
};

const start = async () => {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  buildRing();
  fitStage();
  window.addEventListener('resize', fitStage);
  await runScope();
  window.removeEventListener('resize', fitStage);
  await leave();
};

if (loaderRef) {
  if (rootRef.classList.contains('has-loader')) start();
  else loaderRef.remove();
}
