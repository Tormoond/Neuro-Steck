// Екран завантаження «приціл». Поки він на екрані, за ним вантажиться й прогрівається 3D-сцена
// (шейдери, текстури, усі вигляди подорожі), тому після нього нічого не смикається.
// Відсоток — справжній: кожен етап сцени повідомляє про себе подією на document, а між
// подіями число потроху повзе далі, тому не завмирає й не стрибає.
// Увесь рух 0→100% веде відеокарта (анімації на «шкалі прогресу»), а скрипт лише змінює
// швидкість. Тому, поки він зайнятий збиранням сцени, лічильник і кільце рухаються далі.
// Кільце сходиться разом із відсотком; на 100% приціл фіксується, число змінюється назвою,
// і екран розчиняється в лампу. Дотик, клік або клавіша після 100% одразу відкривають сайт.
const MAX_SPEED = 46; // %/с: приціл не сходиться швидше, ніж це можна роздивитися
const STIFFNESS = 3; // як жваво число наздоганяє прогрес: менше — плавніше
const CRAWL = 0.07; // без новин проходимо таку частку решти шляху за секунду
const RATE_STEP = 100; // як часто міняємо швидкість анімацій, мс
const SCALE = 100; // шкала прогресу: 1% = 100 мс анімації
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

// Барабан цифр: рядок 0…9 зсувається, а не переписується — відеокарті не треба чекати скрипт
const buildDigits = numberRef => {
  numberRef.textContent = '';
  return [' 123456789', '0123456789'].map(digits => {
    const cellRef = document.createElement('span');
    const stripRef = document.createElement('span');
    cellRef.className = 'loader-digit';
    stripRef.className = 'loader-digit-strip';
    stripRef.textContent = [...digits].join('\n');
    cellRef.append(stripRef);
    numberRef.append(cellRef);
    return stripRef;
  });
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

  // Анімації на шкалі прогресу: їхній «час» — це відсоток, а швидкість — темп завантаження
  const tracks = [];
  const addTrack = (ref, keyframes) => {
    const animation = ref.animate(keyframes, { duration: 100 * SCALE, fill: 'both' });
    animation.playbackRate = 0.4;
    tracks.push(animation);
    return animation;
  };
  // крива getStyle(p), розкладена на ключові кадри
  const addCurve = (ref, getStyle, count = 50) =>
    addTrack(ref, Array.from({ length: count + 1 }, (_, i) => getStyle(i / count)));

  // приціл сходиться разом із прогресом і заспокоюється біля 100%
  addCurve(refs.ring, p => {
    const wobble = (1 - p) ** 2;
    const x = (Math.sin(p * 13) * 16 + Math.sin(p * 29) * 4) * wobble;
    const y = (Math.sin(p * 11) * 12 + Math.sin(p * 25) * 3) * wobble;
    return { transform: `translate(${x}px, ${y}px) scale(${mix(2.8, 1, 1 - (1 - p) ** 2)})` };
  });
  const slide = p => LINE * (1 - easeOut(ramp(p, 0.35, 0.3)));
  addCurve(refs.lineLeft, p => ({ transform: `translateX(${-slide(p)}px)` }));
  addCurve(refs.lineRight, p => ({ transform: `translateX(${slide(p)}px)` }));
  readoutRefs.forEach(ref =>
    addCurve(ref, p => ({ opacity: ramp(p, 0.55, 0.1), transform: `translateY(${8 * (1 - ramp(p, 0.55, 0.1))}px)` }))
  );
  addTrack(refs.scene, [{ transform: 'scale(1)' }, { transform: 'scale(1.015)' }]);
  const heat = p => ramp(p, 0.88, 0.11);
  const untilLock = [
    addCurve(refs.countOutline, p => ({ opacity: 1 - heat(p) })),
    addCurve(refs.countHot, p => ({ opacity: heat(p) })),
    addCurve(refs.light, p => ({ opacity: 0.08 + 0.1 * heat(p) })),
  ];
  numberRefs.forEach(ref => {
    const [tensRef, onesRef] = buildDigits(ref);
    // цифра стоїть увесь свій відсоток і змінюється одразу
    const roll = (stripRef, count, getDigit) =>
      addTrack(
        stripRef,
        Array.from({ length: count + 1 }, (_, i) => ({
          offset: i / count,
          transform: `translateY(${-getDigit(Math.min(i, count - 1)) * 10}%)`,
          easing: 'step-end',
        }))
      );
    roll(tensRef, 10, i => i);
    roll(onesRef, 100, i => i % 10);
  });

  // поява: кільце проступає, лічильник влітає
  refs.ring.animate([{ opacity: 0 }, { opacity: 1 }], 350);
  refs.ring.style.opacity = 1;
  refs.count.animate(
    Array.from({ length: 21 }, (_, i) => ({
      opacity: clamp01(i / 10),
      transform: `scale(${mix(3.2, 1, snappy(i / 20))})`,
    })),
    400
  );

  // Стан, що накопичується з кадру в кадр
  let shown = 0;
  let speed = 0;
  let ratedAt = -Infinity;
  let lastAssets = '';
  let lastNumber = -1;
  let lockedAt = null;

  // Один кадр: t — секунди від початку, dt — від минулого кадру; повертає секунди після 100%
  return ({ t, dt, percent, doneCount, totalCount }) => {
    // --- прогрес: справжній, а швидкість змінюється м'яко, як у пружини ---
    if (lockedAt === null) {
      const isDone = percent >= 100;
      shown = Math.min(100, tracks[0].currentTime / SCALE);
      // наприкінці цілимось далі за 100, щоб не гальмувати на останніх відсотках
      const aim = isDone ? 112 : percent;
      const steps = Math.max(1, Math.ceil(dt / 0.017)); // дрібними кроками: без розгойдування
      for (let i = 0; i < steps; i += 1) {
        speed += ((STIFFNESS ** 2 * (aim - shown) - 2 * STIFFNESS * speed) * dt) / steps;
        speed = Math.min(MAX_SPEED, Math.max((98 - shown) * CRAWL, 0, speed));
      }
      // скрипт може надовго зайнятися: лишаємо запас, щоб не дійти до 100% завчасно
      if (!isDone) speed = Math.min(speed, Math.max(0, 98.5 - shown) / 0.7);
      const now = performance.now();
      if (now - ratedAt > RATE_STEP) {
        ratedAt = now;
        tracks.forEach(track => track.updatePlaybackRate((speed * SCALE) / 1000));
        ringSpin.updatePlaybackRate(mix(1, 0.15, shown / 100)); // що ближче до 100%, то спокійніше
      }
    }
    const number = Math.floor(shown);
    if (number !== lastNumber) {
      lastNumber = number;
      loaderRef.setAttribute('aria-valuenow', number);
    }
    const assets = `${doneCount}/${totalCount}`;
    if (assets !== lastAssets) {
      lastAssets = assets;
      refs.assets.textContent = assets;
    }

    // --- 100%: приціл фіксується ---
    if (shown >= 100 && lockedAt === null) {
      lockedAt = t;
      ringSpin.pause();
      untilLock.forEach(track => track.cancel()); // далі цими шарами керує код нижче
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
    refs.countOutline.style.opacity = isLit ? 0 : 1;
    refs.countHot.style.opacity = 0;
    refs.countSolid.style.opacity = isLit ? 1 : 0;
    refs.countGlow.style.opacity = isLit ? Math.max(firstFlash, 0.12) : 0;
    refs.count.style.opacity = 1 - countOut;
    refs.count.style.transform = `scale(${mix(1, 0.82, countOut)})`;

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

    refs.light.style.opacity = 0.18 + 0.35 * Math.max(firstFlash, secondFlash) + (isBrandLit ? 0.06 : 0);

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
