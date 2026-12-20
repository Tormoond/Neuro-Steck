// Роботи: 3D-карусель, якою керує звичайна прокрутка сторінки. Секція стоїть на екрані, а
// камера перелітає від вікна до вікна й посеред польоту від'їжджає назад, тож видно сусідні.
// Долетіли — у вікні друкується команда, за нею виїжджають назва й опис. Після останньої
// роботи сторінка гортається далі.
// Досить одного руху колеса: камера сама доїжджає до вікна (setWheelSnap у js/smooth-scroll.js).
// Після свайпу чи клавіш те саме робить settle().
// Менше руху в системі або дуже низький екран — роботи стоять звичайною сіткою (css/site-work.css).
import { scrollToY, setWheelSnap } from './smooth-scroll';

// Розміри світу — в умовних одиницях: вікно завжди 1180 завширшки, далі все множиться на scale
const WINDOW = 1180;
const PERSPECTIVE = 1700;
const PULL = 1250; // наскільки камера від'їжджає посеред польоту
const TILT = -4; // нахил камери, градуси
const STEP_X = 1500; // відстань між вікнами
const POSES = [
  { y: 0, z: 0, ry: -22 },
  { y: -60, z: -220, ry: -28 },
  { y: 30, z: 260, ry: -14 },
  { y: -30, z: -80, ry: -24 },
];
const VIEW = [9, 8, 10, 8]; // вікно ніколи не стоїть зовсім рівно: легкий поворот, градуси

const FADE_FROM = 0.15; // камера рушила далі — попереднє вікно тане…
const FADE_LENGTH = 0.45; // …і зникає ще до того, як наступне стане на місце, частки кроку

const MAX_WINDOW = 640; // найбільша ширина вікна, px
const MIN_HEIGHT = 560; // на нижчому екрані сцена не вміститься, px
const STEP = 0.45; // прокрутки на одну роботу, у висотах екрана
const REST = 0.06; // біля вікна камера трохи стоїть, частка кроку
const COVER_LIFT = 0.07; // відгуки наїжджають — сцена відпливає вгору, частка екрана…
const COVER_FADE = 0.65; // …і гасне
const CATCH_MS = 500; // розігнана прокрутка спершу зупиняється на першій роботі
const SETTLE_MS = 140; // прокрутка стихла — доїжджаємо до вікна
const SETTLE_FROM = 0.12; // зрушили менше — повертаємось
const NEAR = 4; // так близько — вже на місці, px

const CHAR_MS = 42;
const RESULT_MS = 260; // назва й опис виїжджають

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

// Повернуте вікно через перспективу зсунуте вбік: ближній край більший за дальній.
// На стільки посуваємо камеру, щоб вікно стояло рівно посередині екрана
const getCentering = angle => {
  const turn = (angle * Math.PI) / 180;
  const depth = (WINDOW / 2) * Math.sin(turn);
  return ((WINDOW / 2) * Math.cos(turn) * PERSPECTIVE * depth) / (PERSPECTIVE ** 2 - depth ** 2);
};

const rootRef = document.querySelector('.js-work');
const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Для перегляду проєкту (js/work-case.js): як вікно повернуте на екрані й як до нього прокрутити
export const workView = {
  getTurn: () => ({ rx: 0, ry: 0 }),
  show: index =>
    rootRef.querySelectorAll('.js-work-window')[index].scrollIntoView({ block: 'center', behavior: 'instant' }),
};

if (rootRef && isReduced) {
  rootRef.querySelectorAll('.js-work-window').forEach(ref => {
    ref.querySelector('.js-work-command').textContent = ref.dataset.command;
  });
}

if (rootRef && !isReduced) {
  const pinRef = rootRef.querySelector('.work-pin');
  const stageRef = rootRef.querySelector('.js-work-stage');
  const worldRef = rootRef.querySelector('.js-work-world');
  const currentRef = rootRef.querySelector('.js-work-current');

  const items = [...rootRef.querySelectorAll('.js-work-window')].map((ref, index) => {
    const shadeRef = document.createElement('span');
    shadeRef.className = 'work-window-shade';
    ref.append(shadeRef);
    return {
      ref,
      shadeRef,
      imageRef: ref.querySelector('img'),
      commandRef: ref.querySelector('.js-work-command'),
      cursorRef: ref.querySelector('.js-work-cursor'),
      resultRef: ref.querySelector('.js-work-result'),
      command: ref.dataset.command,
      pose: { x: index * STEP_X, ...POSES[index % POSES.length], view: VIEW[index % VIEW.length] },
      isWritten: false,
      opacity: null,
    };
  });
  const last = items.length - 1;

  let isOn = false; // сцена працює; інакше — звичайна сітка
  let scale = 1;
  let step = 1; // прокрутки на одну роботу, px
  let turn = 0; // поворот камери, градуси
  let place = -1; // де камера: 0 — перше вікно, 1 — друге, 0.5 — посередині
  let covered = 0; // наскільки сцену вже накрили відгуки, 0…1
  let shown = -1; // номер у лічильнику
  let typing = 0;
  let typed = null; // вікно, у якому зараз друкується
  let frame = 0;
  let lastY = window.scrollY;
  let direction = 1;
  let settleTimer = 0;
  let caughtAt = -Infinity;
  let isTouched = false; // палець на екрані або тягнуть смугу прокрутки

  const getTop = () => rootRef.getBoundingClientRect().top + window.scrollY;

  // --- Текст вікна ---
  const clearText = item => {
    item.commandRef.textContent = '';
    item.cursorRef.style.visibility = '';
    item.resultRef.style.opacity = 0;
    item.isWritten = false;
  };
  const fillText = item => {
    if (typed === item) {
      clearTimeout(typing);
      typed = null;
    }
    item.commandRef.textContent = item.command;
    item.cursorRef.style.visibility = 'hidden';
    item.resultRef.style.opacity = '';
    item.isWritten = true;
  };
  // Команда по літері, за нею виїжджають назва й опис
  const typeText = item => {
    if (typed) fillText(typed);
    typed = item;
    let count = 0;
    const type = () => {
      count += 1;
      item.commandRef.textContent = item.command.slice(0, count);
      if (count < item.command.length) {
        typing = setTimeout(type, CHAR_MS);
        return;
      }
      typing = setTimeout(() => {
        fillText(item);
        item.resultRef.animate([{ opacity: 0, transform: 'translateX(-14px)' }, {}], {
          duration: RESULT_MS,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
      }, CHAR_MS * 3);
    };
    typing = setTimeout(type, CHAR_MS);
  };

  // --- Камера ---
  const draw = () => {
    const index = Math.min(last - 1, Math.floor(place));
    const a = items[index].pose;
    const b = items[index + 1].pose;
    const t = clamp((place - index - REST) / (1 - REST * 2));
    const e = t * t * (3 - 2 * t);
    const pull = Math.sin(Math.PI * t) * PULL;
    const eye = index + e;
    turn = mix(a.view - a.ry, b.view - b.ry, e);
    worldRef.style.transform = [
      `translate3d(${mix(getCentering(a.view), getCentering(b.view), e) * scale}px, 0, ${-pull * scale}px)`,
      `rotateX(${TILT}deg)`,
      `rotateY(${turn}deg)`,
      `translate3d(${-mix(a.x, b.x, e) * scale}px, ${-mix(a.y, b.y, e) * scale}px, ${-mix(a.z, b.z, e) * scale}px)`,
    ].join(' ');
    items.forEach((item, number) => {
      const distance = Math.abs(number - eye);
      // позаду — тане, далеко попереду — ще не видно
      const opacity = distance > 2.6 ? 0 : 1 - clamp((eye - number - FADE_FROM) / FADE_LENGTH);
      if (opacity !== item.opacity) {
        item.opacity = opacity;
        item.ref.style.opacity = opacity; // лише прозоре: читач екрана бачить увесь список
        item.ref.style.pointerEvents = opacity ? '' : 'none';
      }
      // чим далі від камери, тим темніше
      if (opacity) item.shadeRef.style.opacity = (0.5 * clamp(distance) * (1 - (0.45 * pull) / PULL)).toFixed(3);
    });
  };

  const update = () => {
    frame = 0;
    if (!isOn) return;
    const { top } = rootRef.getBoundingClientRect();
    const cover = clamp((-top - last * step) / window.innerHeight);
    if (cover !== covered) {
      covered = cover;
      pinRef.style.translate = cover ? `0 ${(-cover * COVER_LIFT * window.innerHeight).toFixed(1)}px` : '';
      pinRef.style.opacity = cover ? (1 - cover * COVER_FADE).toFixed(3) : '';
    }
    const next = clamp(-top / step, 0, last);
    if (next !== place) {
      place = next;
      draw();
    }
    const nearest = Math.round(place);
    if (nearest !== shown) {
      shown = nearest;
      currentRef.textContent = String(nearest + 1).padStart(2, '0');
    }
    // проїхали повз — текст там уже готовий
    items.forEach((item, number) => {
      if (number < place - 0.5 && !item.isWritten) fillText(item);
    });
    const item = items[nearest];
    const isHere = Math.abs(place - nearest) < REST * 2 && top < window.innerHeight * 0.4;
    if (isHere && !item.isWritten && typed !== item) typeText(item);
  };

  // --- Прокрутка ---
  // Колесо: куди їхати, якщо накрутили до raw. null — звичайна прокрутка
  const snap = (raw, turn, from) => {
    if (!isOn) return null;
    const start = getTop();
    const end = start + last * step;
    const now = performance.now();
    const gate = turn > 0 ? start : end; // робота, з якої секція починається для цього напрямку
    const isBefore = turn > 0 ? from < start - NEAR : from > end + NEAR;
    if (isBefore) {
      if (turn > 0 ? raw < start : raw > end) return null;
      caughtAt = now;
      return { y: gate, raw: gate };
    }
    if (turn > 0 ? raw > end : raw < start) return null; // роботи скінчились — далі сторінкою
    if (now - caughtAt < CATCH_MS) return { y: gate, raw: gate };
    const part = (raw - start) / step;
    const number = turn > 0 ? Math.ceil(part - 0.02) : Math.floor(part + 0.02);
    return { y: start + clamp(number, 0, last) * step, raw };
  };

  // Прокрутка стихла між вікнами (палець, клавіші) — доїжджаємо до найближчого за рухом
  const settle = () => {
    if (!isOn || isTouched) return;
    const part = (window.scrollY - getTop()) / step;
    if (part <= 0 || part >= last || Math.abs(part - Math.round(part)) * step < NEAR) return;
    const moved = direction > 0 ? part - Math.floor(part) : Math.ceil(part) - part;
    const isForward = direction > 0 === moved > SETTLE_FROM;
    scrollToY(getTop() + (isForward ? Math.ceil(part) : Math.floor(part)) * step, { duration: 750 });
  };
  const planSettle = () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  };

  // --- Розміри ---
  const measure = () => {
    const wasOn = isOn;
    isOn = window.innerHeight >= MIN_HEIGHT;
    rootRef.classList.toggle('is-3d', isOn);
    if (!isOn) {
      covered = 0;
      [pinRef, worldRef, ...items.flatMap(({ ref, shadeRef }) => [ref, shadeRef])].forEach(ref => ref.removeAttribute('style'));
      items.forEach(fillText);
      return;
    }
    if (!wasOn) items.forEach(clearText);
    step = Math.round(window.innerHeight * STEP);
    rootRef.style.setProperty('--work-scroll', `${step * last}px`);
    // вікно вміщається на сцену разом із підписом і запасом на перспективу
    const frameHeight = items[0].ref.offsetHeight - items[0].imageRef.offsetHeight;
    const byHeight = (stageRef.clientHeight * 0.9 - frameHeight) / 0.577;
    const width = Math.round(Math.min(MAX_WINDOW, stageRef.clientWidth * 0.78, byHeight));
    scale = width / WINDOW;
    stageRef.style.setProperty('--window-width', `${width}px`);
    stageRef.style.perspective = `${PERSPECTIVE * scale}px`;
    const height = items[0].ref.offsetHeight;
    items.forEach(item => {
      const { x, y, z, ry } = item.pose;
      item.ref.style.left = `${-width / 2}px`;
      item.ref.style.top = `${-height / 2}px`;
      item.ref.style.transform = `translate3d(${x * scale}px, ${y * scale}px, ${z * scale}px) rotateY(${ry}deg)`;
      item.opacity = null;
    });
    place = -1; // намалювати наново
    update();
  };

  const showGrid = workView.show;
  workView.getTurn = index => (isOn ? { rx: TILT, ry: turn + items[index].pose.ry } : { rx: 0, ry: 0 });
  workView.show = (index, duration = 1) =>
    isOn ? scrollToY(getTop() + index * step, { duration }) : showGrid(index);
  // клавіша Tab веде камеру до вікна, на якому фокус
  items.forEach(({ ref }, index) => {
    ref.addEventListener('focusin', ({ target }) => {
      if (isOn && target.matches(':focus-visible')) workView.show(index, 600);
    });
  });

  measure();
  setWheelSnap(snap);
  let size = [window.innerWidth, window.innerHeight];
  window.addEventListener('resize', () => {
    const [width, height] = size;
    // на телефоні рядок адреси то є, то нема — сцену через це не перебудовуємо
    if (window.innerWidth === width && Math.abs(window.innerHeight - height) < 120) return;
    size = [window.innerWidth, window.innerHeight];
    measure();
  });

  const queue = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener(
    'scroll',
    () => {
      const { scrollY } = window;
      if (scrollY !== lastY) direction = Math.sign(scrollY - lastY);
      lastY = scrollY;
      queue();
      planSettle();
    },
    { passive: true }
  );
  // інтро ввімкнули чи вимкнули — секція змінила місце
  document.addEventListener('introchange', queue);

  const hold = () => {
    isTouched = true;
    clearTimeout(settleTimer);
  };
  const release = () => {
    if (!isTouched) return;
    isTouched = false;
    planSettle();
  };
  window.addEventListener('touchstart', hold, { passive: true });
  window.addEventListener('touchend', event => event.touches.length || release(), { passive: true });
  window.addEventListener('touchcancel', release, { passive: true });
  window.addEventListener('mousedown', hold, { passive: true });
  window.addEventListener('mouseup', release, { passive: true });
  // після смуги прокрутки mouseup не приходить — дивимось, чи кнопку вже відпустили
  window.addEventListener('mousemove', event => event.buttons || release(), { passive: true });

  // Картинки готуємо заздалегідь, щоб не розпаковувались посеред польоту
  const preloader = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      preloader.disconnect();
      items.forEach(({ imageRef }) => {
        imageRef.loading = 'eager';
        imageRef.decode().catch(() => {}); // не завантажилась — браузер покаже її, коли зможе
      });
    },
    { rootMargin: '1200px 0px' }
  );
  preloader.observe(rootRef);
}
