// Перегляд проєкту: клік на вікно в «Роботах» — екран темнішає, вікно стає фронтально, і камера
// облітає картки: сайт → головна фраза → розділи → усе здалеку з назвою проєкту.
// Камера — це обернене перетворення картки, біля якої вона стоїть. Увесь політ рахуємо
// наперед і віддаємо браузеру одним набором кадрів, тож він іде рівно й без роботи щокадру.
// Клік, стрілки, колесо чи свайп — далі або назад; після цього камера сама вже не летить.
// Менше руху в системі або дуже низький екран — ті самі картки звичайним списком.
import { onLanguageChange } from './language';
import { onScrollToElement } from './scroll';
import { workView } from './work-carousel';

const FRAME = 1000 / 30; // темп прописано в кадрах, 30 за секунду

// Де стоять картки: x і z — у ширинах картки, y — у висотах, кути — у градусах
const WIDE = [
  { x: 0, y: 0, z: 0, ry: 0, rz: 0 },
  { x: 1.363, y: -0.371, z: -0.524, ry: -38, rz: 0 },
  { x: 2.089, y: 1.186, z: -0.685, ry: 0, rz: 90 }, // лежить на боці
];
const TALL = [
  { x: 0, y: 0, z: 0, ry: 0, rz: 0 },
  { x: 1.2, y: 0.86, z: -0.524, ry: -38, rz: 0 },
  { x: 0.35, y: 2.0, z: -0.685, ry: 0, rz: 90 },
];
const OVERVIEW = 3; // четверта зупинка: усе здалеку

const ENTER = 26 * FRAME; // вікно стає фронтально
const FLIGHT = [28, 28, 32, 32].map(frames => frames * FRAME); // переліт до зупинки
const HOLD = [1100, 3000, 2400, 3000]; // скільки стоїмо, щоб устигнути прочитати, мс
const LEAVE = 620; // повернення вікна на місце, мс
const WARM_FRAMES = 5; // стільки кадрів картка чекає перед стартом
const HOP = 0.3; // посеред польоту камера від'їжджає
const PUSH = 0.015; // поки стоїть — ледь наближається
const PERSPECTIVE = 2.1; // у ширинах картки
const MAX_CARD = 900; // px
const MIN_HEIGHT = 500; // нижчий екран — без польотів, px

const LONG_QUOTE = 80; // довша фраза — дрібнішим, літер

const MOTES = 70;
const WHEEL_STEP = 30; // менший рух колеса — випадковий, px
const WHEEL_REST = 750; // інерція тачпада не гортає далі, мс
const SWIPE = 40; // px

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const toRad = degrees => (degrees * Math.PI) / 180;
const easeSine = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));

// cubic-bezier(0.62, 0, 0.16, 1): повільний старт і довге м'яке гальмування
const easeFlight = t => {
  if (t <= 0 || t >= 1) return clamp(t);
  let low = 0;
  let high = 1;
  let u = t;
  for (let i = 0; i < 22; i += 1) {
    const x = 3 * (1 - u) ** 2 * u * 0.62 + 3 * (1 - u) * u ** 2 * 0.16 + u ** 3;
    if (x < t) low = u;
    else high = u;
    u = (low + high) / 2;
  }
  return 3 * (1 - u) * u ** 2 + u ** 3;
};

const dialogRef = document.querySelector('.js-case');
const windowRefs = [...document.querySelectorAll('.js-work-window')];

if (dialogRef && windowRefs.length) {
  const stageRef = dialogRef.querySelector('.js-case-stage');
  const worldRef = dialogRef.querySelector('.js-case-world');
  const dustRef = dialogRef.querySelector('.js-case-dust');
  const shotRef = dialogRef.querySelector('.js-case-shot');
  const quoteRef = dialogRef.querySelector('.js-case-quote');
  const sectionsRef = dialogRef.querySelector('.js-case-sections');
  const endRef = dialogRef.querySelector('.js-case-end');
  const titleRef = dialogRef.querySelector('.js-case-title');
  const typeRef = dialogRef.querySelector('.js-case-type');
  const nextRef = dialogRef.querySelector('.js-case-next');
  const cardRefs = [...dialogRef.querySelectorAll('.js-case-card')];
  const stepRefs = [...dialogRef.querySelectorAll('.js-case-step')];
  const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let project = 0;
  let station = 0;
  let isFlat = false;
  let isAuto = true; // камера летить далі сама
  let isClosing = false;
  let isSwapping = false; // міняємо проєкт
  let isLeaving = false; // закриваємо, щоб перейти до контактів
  let size = { width: 0, height: 0, textHeight: 0, perspective: 0 };
  let poses = [];
  let leg = null; // поточний переліт: { from, to, hop, flight, hold }
  let camera = null; // його анімація
  let progress = null; // лінія «скільки ще стоїмо»
  let timers = [];

  // --- Камера ---
  const toTransform = ({ x, y, z, rx = 0, ry, rz, s }) =>
    `scale3d(${1 / s}, ${1 / s}, ${1 / s}) rotateZ(${-rz}deg) rotateY(${-ry}deg) rotateX(${-rx}deg) translate3d(${-x}px, ${-y}px, ${-z}px)`;

  const mixPose = (a, b, t) => ({
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    z: mix(a.z, b.z, t),
    rx: mix(a.rx ?? 0, b.rx ?? 0, t),
    ry: mix(a.ry, b.ry, t),
    rz: mix(a.rz, b.rz, t),
    s: Math.exp(mix(Math.log(a.s), Math.log(b.s), t)),
  });

  // Де камера через стільки мілісекунд після початку перельоту
  const getPose = ({ from, to, hop, flight, hold }, time) => {
    if (time < flight) {
      const e = easeFlight(time / flight);
      const pose = mixPose(from, to, e);
      pose.s *= 1 + hop * Math.sin(Math.PI * e);
      return pose;
    }
    return { ...to, s: to.s * (1 - (hold ? PUSH * easeSine((time - flight) / hold) : 0)) };
  };
  const getCamera = () => getPose(leg, Number(camera.currentTime ?? 0));

  const move = next => {
    const { flight, hold } = next;
    const total = flight + hold;
    const frames = [];
    const add = time => frames.push({ offset: time / total, transform: toTransform(getPose(next, time)) });
    const count = Math.ceil(flight / 20);
    for (let i = 0; i < count; i += 1) add((flight * i) / count);
    const rest = hold ? 12 : 0;
    for (let i = 0; i < rest; i += 1) add(flight + (hold * i) / rest);
    add(total);
    const previous = camera;
    leg = next;
    camera = worldRef.animate(frames, { duration: total, fill: 'both' });
    previous?.cancel();
    startDust();
    return camera;
  };

  // --- Порошинки у світлі ---
  const context = dustRef.getContext('2d');
  const moteRef = document.createElement('canvas');
  moteRef.width = 32;
  moteRef.height = 32;
  {
    const ink = moteRef.getContext('2d');
    const glow = ink.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, 'rgb(255 236 200 / 1)');
    glow.addColorStop(0.25, 'rgb(255 214 150 / 0.75)');
    glow.addColorStop(1, 'rgb(242 165 58 / 0)');
    ink.fillStyle = glow;
    ink.fillRect(0, 0, 32, 32);
  }
  const motes = Array.from({ length: MOTES }, () => ({
    x: mix(-1.3, 3.4, Math.random()),
    y: mix(-1.3, 2.3, Math.random()),
    z: mix(-1.85, 0.3, Math.random()),
    radius: mix(3, 9, Math.random() ** 2),
    alpha: mix(0.15, 0.6, Math.random()),
  }));
  let dustFrame = 0;

  const drawDust = () => {
    const { width, height } = dustRef;
    const pose = getCamera();
    const [sinX, cosX] = [Math.sin(toRad(-(pose.rx ?? 0))), Math.cos(toRad(pose.rx ?? 0))];
    const [sinY, cosY] = [Math.sin(toRad(-pose.ry)), Math.cos(toRad(pose.ry))];
    const [sinZ, cosZ] = [Math.sin(toRad(-pose.rz)), Math.cos(toRad(pose.rz))];
    context.clearRect(0, 0, width, height);
    motes.forEach(mote => {
      const x0 = mote.x * size.width - pose.x;
      const y0 = mote.y * size.width - pose.y;
      const z0 = mote.z * size.width - pose.z;
      const y1 = y0 * cosX - z0 * sinX;
      const z1 = y0 * sinX + z0 * cosX;
      const x2 = x0 * cosY + z1 * sinY;
      const z2 = -x0 * sinY + z1 * cosY;
      const x3 = x2 * cosZ - y1 * sinZ;
      const y3 = x2 * sinZ + y1 * cosZ;
      const depth = size.perspective - z2 / pose.s;
      if (depth < size.perspective * 0.2) return; // за спиною камери
      const zoom = size.perspective / depth / pose.s;
      const x = width / 2 + x3 * zoom;
      const y = height / 2 + y3 * zoom;
      const radius = mote.radius * clamp(zoom, 0.35, 1.6);
      if (x < -radius || y < -radius || x > width + radius || y > height + radius) return;
      context.globalAlpha = mote.alpha;
      context.drawImage(moteRef, x - radius, y - radius, radius * 2, radius * 2);
    });
  };
  // камера стала — порошинки теж, малювати нема чого
  const runDust = () => {
    dustFrame = 0;
    if (!camera) return;
    drawDust();
    if (camera.playState === 'running') dustFrame = requestAnimationFrame(runDust);
  };
  const startDust = () => {
    if (!dustFrame) dustFrame = requestAnimationFrame(runDust);
  };

  // --- Розміри ---
  // Камера для загального плану: усі картки вміщаються в прямокутник екрана area
  const fitOverview = area => {
    const points = cardRefs.flatMap((ref, index) => {
      const { x, y, z, ry, rz } = poses[index];
      const height = index ? size.textHeight : size.height;
      return [-1, 1].flatMap(sideX =>
        [-1, 1].map(sideY => {
          const px = (sideX * size.width) / 2;
          const py = (sideY * height) / 2;
          const qx = px * Math.cos(toRad(rz)) - py * Math.sin(toRad(rz));
          const qy = px * Math.sin(toRad(rz)) + py * Math.cos(toRad(rz));
          return { x: x + qx * Math.cos(toRad(ry)), y: y + qy, z: z - qx * Math.sin(toRad(ry)) };
        })
      );
    });
    const pose = { x: 0, y: 0, z: 0, ry: 0, rz: 0, s: 2.5 };
    for (let i = 0; i < 12; i += 1) {
      const seen = points.map(point => {
        const zoom = size.perspective / (size.perspective - point.z / pose.s) / pose.s;
        return { x: (point.x - pose.x) * zoom, y: (point.y - pose.y) * zoom };
      });
      const left = Math.min(...seen.map(({ x }) => x));
      const right = Math.max(...seen.map(({ x }) => x));
      const top = Math.min(...seen.map(({ y }) => y));
      const bottom = Math.max(...seen.map(({ y }) => y));
      pose.x += ((left + right) / 2 - area.x) * pose.s;
      pose.y += ((top + bottom) / 2 - area.y) * pose.s;
      pose.s *= Math.max((right - left) / area.width, (bottom - top) / area.height);
    }
    return pose;
  };

  const measure = () => {
    const { innerWidth, innerHeight } = window;
    isFlat = isReduced || innerHeight < MIN_HEIGHT;
    dialogRef.classList.toggle('is-flat', isFlat);
    if (isFlat) {
      cardRefs.forEach(ref => ref.removeAttribute('style'));
      shotRef.style.setProperty('--k', 1);
      return;
    }
    // картка — те саме вікно, лише більше: однакові пропорції, тому підміни не видно
    const sourceRef = windowRefs[project];
    const ratio = sourceRef.offsetHeight / sourceRef.offsetWidth;
    const isTall = innerWidth < 640 || innerWidth < innerHeight * 0.9;
    const width = Math.round(Math.min(MAX_CARD, innerWidth * 0.88, (innerHeight * 0.76) / ratio));
    const height = width * ratio;
    size = {
      width,
      height,
      textHeight: Math.round(isTall ? Math.min(innerHeight * 0.64, width * 1.3) : height),
      perspective: width * PERSPECTIVE,
    };
    stageRef.style.perspective = `${size.perspective}px`;
    shotRef.style.setProperty('--k', width / sourceRef.offsetWidth);
    poses = (isTall ? TALL : WIDE).map(({ x, y, z, ry, rz }) => ({
      x: x * width,
      y: y * size.textHeight,
      z: z * width,
      ry,
      rz,
      s: 1,
    }));
    cardRefs.forEach((ref, index) => {
      const { x, y, z, ry, rz } = poses[index];
      const cardHeight = index ? size.textHeight : height;
      ref.style.width = `${width}px`;
      ref.style.height = `${cardHeight}px`;
      ref.style.left = `${-width / 2}px`;
      ref.style.top = `${-cardHeight / 2}px`;
      ref.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateY(${ry}deg) rotateZ(${rz}deg)`;
    });
    // на широкому екрані назва стає в порожній кут під першою карткою, на вузькому — під усіма
    const top = isTall ? 76 : 64;
    const bottom = isTall ? innerHeight - endRef.offsetTop + 16 : 64;
    poses[OVERVIEW] = fitOverview({
      x: 0,
      y: (top - bottom) / 2,
      width: innerWidth * (isTall ? 0.9 : 0.86),
      height: innerHeight - top - bottom,
    });
    dustRef.width = innerWidth;
    dustRef.height = innerHeight;
  };

  // Поза, з якої картка виглядає точно як вікно в секції «Роботи»
  const getHome = () => {
    const ref = windowRefs[project];
    const rect = ref.getBoundingClientRect();
    const { rx, ry } = workView.getTurn(project);
    const s = (size.width * Math.cos(toRad(ry))) / rect.width;
    return {
      x: ((window.innerWidth / 2 - rect.left - rect.width / 2) * s) / Math.cos(toRad(ry)),
      y: (window.innerHeight / 2 - rect.top - rect.height / 2) * s,
      z: 0,
      rx: -rx,
      ry: -ry,
      rz: 0,
      s,
    };
  };

  // --- Вміст ---
  const toRise = (text, order) => {
    const ref = document.createElement('span');
    ref.className = 'case-rise';
    ref.style.setProperty('--order', order);
    ref.append(Object.assign(document.createElement('span'), { textContent: text }));
    return ref;
  };
  const fillNames = () => {
    const ref = windowRefs[project];
    titleRef.replaceChildren(toRise(ref.querySelector('.work-window-title').textContent, 0));
    typeRef.textContent = ref.querySelector('.work-window-type').textContent;
  };
  const fill = () => {
    const ref = windowRefs[project];
    const copyRef = document.createElement('div');
    copyRef.className = 'work-window';
    copyRef.append(...[...ref.children].filter(child => !child.matches('.js-work-open, .work-window-shade')).map(child => child.cloneNode(true)));
    copyRef.querySelector('.js-work-command').textContent = ref.dataset.command;
    copyRef.querySelector('.js-work-result').removeAttribute('style');
    copyRef.querySelector('img').loading = 'eager';
    shotRef.replaceChildren(copyRef);
    quoteRef.classList.toggle('is-long', ref.dataset.quote.length > LONG_QUOTE);
    quoteRef.replaceChildren(
      ...ref.dataset.quote.split(' ').flatMap((word, index) => [toRise(word, index), ' '])
    );
    sectionsRef.replaceChildren(
      ...ref.dataset.sections.split('|').map((name, index) => {
        const itemRef = document.createElement('li');
        itemRef.append(toRise(name, index * 2));
        return itemRef;
      })
    );
    fillNames();
    [...cardRefs, endRef].forEach(card => card.classList.remove('is-read'));
  };
  const showSource = isShown => windowRefs.forEach((ref, index) => {
    ref.style.visibility = isShown || index !== project ? '' : 'hidden';
  });

  // --- Зупинки ---
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
    progress?.cancel();
    progress = null;
  };
  const later = (callback, delay) => timers.push(setTimeout(callback, Math.max(0, delay)));

  const go = (index, { from = getCamera(), flight = FLIGHT[index], hop = HOP } = {}) => {
    clear();
    station = index;
    const isOver = index === OVERVIEW;
    dialogRef.style.setProperty('--flight', `${flight}ms`);
    cardRefs.forEach((ref, number) => ref.classList.toggle('is-current', number === index));
    stepRefs.forEach((ref, number) =>
      number === index ? ref.setAttribute('aria-current', 'step') : ref.removeAttribute('aria-current')
    );
    const landing = isOver ? endRef : cardRefs[index];
    later(() => landing.classList.add('is-read'), flight - 8 * FRAME);
    if (isOver) later(() => dialogRef.classList.add('is-over'), flight * 0.5);
    else dialogRef.classList.remove('is-over');

    const hold = HOLD[index];
    const animation = move({ from, to: poses[index], hop: isOver ? 0 : hop, flight, hold });
    if (!isAuto || isOver) return;
    progress = cardRefs[index]
      .querySelector('.js-case-line')
      ?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: hold, delay: flight });
    animation.onfinish = () => go(index + 1);
  };

  // Людина гортає сама
  const turnTo = index => {
    if (isFlat || isClosing || isSwapping || !dialogRef.classList.contains('is-open') || index < 0 || index > OVERVIEW || index === station) return;
    isAuto = false;
    go(index);
  };

  // --- Відкрити, закрити, наступний ---
  const open = index => {
    if (dialogRef.open) return;
    project = index;
    station = 0;
    isAuto = true;
    isClosing = false;
    fill();
    document.body.classList.add('is-menu-open'); // сторінка позаду не гортається
    dialogRef.showModal();
    measure();
    if (isFlat) {
      dialogRef.scrollTop = 0;
      dialogRef.classList.add('is-open');
      return;
    }
    const home = getHome();
    showSource(false);
    cardRefs[0].style.transition = 'none'; // ця картка вже на екрані, їй нема звідки проступати
    go(0, { from: home, flight: ENTER, hop: 0 });
    cardRefs[0].getBoundingClientRect();
    cardRefs[0].style.transition = '';
    // Перший кадр браузер малює довго. Картка поки стоїть точно на місці вікна, тож цього не видно
    const start = camera;
    start.pause();
    let wait = WARM_FRAMES;
    const begin = () => {
      if (camera !== start || isClosing) return; // уже закрили або погортали далі
      wait -= 1;
      if (wait) {
        requestAnimationFrame(begin);
        return;
      }
      start.play();
      startDust();
      dialogRef.classList.add('is-open');
      later(() => workView.show(project), ENTER); // секція позаду теж стає на цю роботу
    };
    requestAnimationFrame(begin);
  };

  const close = () => {
    if (isClosing || isFlat) {
      dialogRef.close();
      return;
    }
    isClosing = true;
    clear();
    camera.onfinish = null;
    dialogRef.classList.add('is-closing');
    dialogRef.classList.remove('is-over', 'is-open');
    dialogRef.style.setProperty('--flight', `${LEAVE / 2}ms`);
    cardRefs.forEach((ref, number) => ref.classList.toggle('is-current', number === 0));
    move({ from: getCamera(), to: getHome(), hop: 0, flight: LEAVE, hold: 0 }).onfinish = () => dialogRef.close();
  };

  // Спрацьовує за будь-якого закриття, тож прибирання — тут
  dialogRef.addEventListener('close', () => {
    clear();
    cancelAnimationFrame(dustFrame);
    dustFrame = 0;
    camera?.cancel();
    camera = null;
    dialogRef.classList.remove('is-open', 'is-over', 'is-closing');
    stageRef.getAnimations().forEach(animation => animation.cancel());
    isSwapping = false;
    showSource(true);
    document.body.classList.remove('is-menu-open');
    if (isLeaving) {
      isLeaving = false;
      document.querySelector('.js-contact-mail').focus({ preventScroll: true });
      onScrollToElement('site-contact');
      return;
    }
    windowRefs[project].querySelector('.js-work-open').focus({ preventScroll: true });
  });
  dialogRef.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  const openNext = () => {
    if (isClosing || isSwapping) return;
    const change = () => {
      showSource(true);
      project = (project + 1) % windowRefs.length;
      fill();
      measure();
      workView.show(project);
    };
    if (isFlat) {
      change();
      dialogRef.scrollTop = 0;
      return;
    }
    isSwapping = true;
    clear();
    const fade = { duration: 240, easing: 'ease', fill: 'forwards' };
    dialogRef.classList.remove('is-over');
    const out = stageRef.animate([{ opacity: 1 }, { opacity: 0 }], fade);
    out.onfinish = () => {
      change();
      showSource(false);
      isSwapping = false;
      isAuto = true;
      // нове вікно повертається до нас із глибини
      go(0, { from: { x: 0, y: 0, z: 0, ry: 32, rz: 0, s: 1.7 }, flight: ENTER, hop: 0 });
      stageRef.animate([{ opacity: 0 }, { opacity: 1 }], { ...fade, duration: 420, fill: 'none' });
      out.cancel();
    };
    dialogRef.querySelector('.js-case-close').focus({ preventScroll: true });
  };

  windowRefs.forEach((ref, index) =>
    ref.querySelector('.js-work-open').addEventListener('click', () => open(index))
  );
  dialogRef.querySelector('.js-case-close').addEventListener('click', close);
  nextRef.addEventListener('click', openNext);
  dialogRef.querySelector('.js-case-contact').addEventListener('click', event => {
    event.preventDefault();
    isLeaving = true;
    dialogRef.close();
  });
  stepRefs.forEach((ref, index) => ref.addEventListener('click', () => turnTo(index)));

  // --- Гортання ---
  let pressed = null;
  stageRef.addEventListener('pointerdown', event => {
    pressed = event.button ? null : { x: event.clientX, y: event.clientY };
  });
  stageRef.addEventListener('pointerup', event => {
    if (!pressed) return;
    const moved = event.clientX - pressed.x;
    const isTap = Math.hypot(moved, event.clientY - pressed.y) < 10;
    pressed = null;
    if (isTap && station === OVERVIEW) turnTo(cardRefs.indexOf(event.target.closest('.js-case-card')));
    else if (isTap) turnTo(station + 1);
    else if (Math.abs(moved) > SWIPE) turnTo(station - Math.sign(moved));
  });

  dialogRef.addEventListener('keydown', event => {
    const turn = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!turn || isFlat) return;
    event.preventDefault();
    turnTo(station + turn);
  });

  let turnedAt = -Infinity;
  dialogRef.addEventListener(
    'wheel',
    event => {
      if (isFlat || event.ctrlKey || Math.abs(event.deltaY) < WHEEL_STEP) return;
      const now = performance.now();
      if (now - turnedAt < WHEEL_REST) return;
      turnedAt = now;
      turnTo(station + Math.sign(event.deltaY));
    },
    { passive: true }
  );

  let seen = [window.innerWidth, window.innerHeight];
  window.addEventListener('resize', () => {
    if (!dialogRef.open || isClosing) return;
    const [width, height] = seen;
    // рядок адреси на телефоні то є, то нема — через нього не перебудовуємо
    if (window.innerWidth === width && Math.abs(window.innerHeight - height) < 120) return;
    seen = [window.innerWidth, window.innerHeight];
    clear();
    measure();
    if (isFlat) {
      camera?.cancel();
      camera = null;
      return;
    }
    go(station, { from: poses[station], flight: 1, hop: 0 });
  });
  onLanguageChange(fillNames);
}
