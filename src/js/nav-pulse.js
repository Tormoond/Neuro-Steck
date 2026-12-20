// Жива крива у випадному меню: навели на пункт — навпроти нього, праворуч, пульс пише себе
// зліва направо, доходить до краю й далі тече, вистрілює піками, гальмує і повністю завмирає.
// Аж тоді в кінці кривої загоряється лампочка і світить, поки курсор на цьому пункті.
// Для кожного пункту малюнок трохи інший, але завжди той самий.
import lanternUrl from '../img/nav/lantern.png';

const SCALE = 0.65; // ширина малюнка: px екрана на одиницю кривої
const SPEED = 375; // швидкість запису, одиниць/с
const RUN = 1.26; // стільки секунд крива біжить рівно
const BRAKE = 0.54; // а стільки гальмує до повної зупинки
const TOTAL = RUN + BRAKE;
const LENGTH = SPEED * (RUN + BRAKE / 2); // уся написана крива
const HOT = '255,168,62'; // великий пік

const boxRef = document.querySelector('.js-nav-box');
const linkRefs = [...document.querySelectorAll('.js-nav-drop .nav-sublink')];
const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const bell = (distance, width) => Math.exp(-((distance / width) ** 2));
// пік: коротка тінь перед ним, удар, провал і слабкий відгомін
const spike = d => bell(d, 4.5) - 0.2 * bell(d + 13, 5) - 0.38 * bell(d - 10, 4.5) + 0.2 * bell(d - 23, 6);

// Крива пункту: висота (−1…1, догори) у точці d від початку запису; view — скільки видно одразу
const createCurve = (index, view) => {
  const phase = index * 1.9;
  const main = LENGTH - view * (0.34 + 0.07 * Math.sin(phase)); // де великий пік після зупинки
  const spikes = [
    [view * 0.6 + 8 * Math.cos(phase), 0.4],
    [main - view * (0.52 + 0.06 * Math.cos(phase * 2)), 0.5],
    [main, 1],
  ];
  return {
    main,
    at: d =>
      0.07 * Math.sin(d / 8 + phase) +
      0.045 * Math.sin(d / 4.1 + phase * 2) +
      0.05 * Math.sin(d / 27 + phase) +
      spikes.reduce((sum, [place, height]) => sum + height * spike(d - place), 0),
  };
};

const createPulse = (linkRef, index) => {
  const canvasRef = document.createElement('canvas');
  canvasRef.className = 'nav-pulse';
  canvasRef.setAttribute('aria-hidden', 'true');
  // лампочка: невидима, поки пульс не завершиться
  const lanternRef = document.createElement('img');
  lanternRef.className = 'nav-lantern';
  lanternRef.src = lanternUrl;
  lanternRef.alt = '';
  linkRef.parentElement.append(canvasRef, lanternRef);
  const context = canvasRef.getContext('2d');
  let width = 0;
  let height = 0;
  let line = '';
  let curve = null;
  let startedAt = 0;
  let frame = 0;

  const measure = () => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = canvasRef.clientWidth;
    height = canvasRef.clientHeight;
    canvasRef.width = Math.round(width * ratio);
    canvasRef.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    line = getComputedStyle(canvasRef).getPropertyValue('--accent-rgb').trim().split(' ').join(',');
    curve = createCurve(index, width / SCALE);
  };

  const drawDot = (x, y, radius, alpha) => {
    context.fillStyle = `rgba(${line},${alpha})`;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  };

  const draw = written => {
    const edge = width - 4; // тут зупиняється перо: впритул до цоколя лампочки
    const offset = Math.max(0, written * SCALE - edge);
    const end = Math.min(edge, written * SCALE);
    const y = x => height * (0.7 - curve.at((x + offset) / SCALE) * 0.6);
    context.clearRect(0, 0, width, height);
    // старіше тьмяніє ліворуч, великий пік гарячий
    const gradient = context.createLinearGradient(0, 0, width, 0);
    for (let i = 0; i <= 24; i += 1) {
      const part = i / 24;
      const isHot = bell((part * width + offset) / SCALE - curve.main, 15) > 0.25;
      gradient.addColorStop(part, `rgba(${isHot ? HOT : line},${0.12 + 0.88 * part ** 0.7})`);
    }
    context.beginPath();
    for (let x = 0; x < end; x += 0.5) context.lineTo(x, y(x));
    context.lineTo(end, y(end));
    context.strokeStyle = gradient;
    context.lineWidth = 1.5;
    context.lineJoin = 'round';
    context.stroke();
    // перо, що пише криву
    drawDot(end, y(end), 4, 0.2);
    drawDot(end, y(end), 1.75, 1);
  };

  const step = now => {
    const time = Math.min(TOTAL, Math.max(0, (now - startedAt) / 1000));
    const braking = Math.max(0, time - RUN);
    draw(SPEED * (time - braking ** 2 / (2 * BRAKE)));
    frame = time < TOTAL ? requestAnimationFrame(step) : 0;
    if (!frame) lanternRef.classList.add('is-lit');
  };

  return {
    isRunning: () => frame !== 0,
    start: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      measure();
      if (!width) return; // вузький екран: випадного меню немає
      canvasRef.classList.add('is-on');
      lanternRef.classList.remove('is-lit');
      if (isReduced) {
        draw(LENGTH); // без руху — одразу готова крива й увімкнена лампочка
        lanternRef.classList.add('is-lit');
        return;
      }
      startedAt = performance.now();
      frame = requestAnimationFrame(step);
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      canvasRef.classList.remove('is-on');
      lanternRef.classList.remove('is-lit');
    },
  };
};

if (boxRef && linkRefs.length) {
  const pulses = linkRefs.map(createPulse);
  let current = null;

  const show = pulse => {
    if (pulse === current && pulse.isRunning()) return; // ця крива ще пишеться
    if (current && current !== pulse) current.stop();
    current = pulse;
    pulse.start();
  };

  linkRefs.forEach((linkRef, index) => {
    linkRef.addEventListener('pointerenter', event => event.pointerType === 'mouse' && show(pulses[index]));
    linkRef.addEventListener('focus', () => linkRef.matches(':focus-visible') && show(pulses[index]));
  });

  // меню закрилось або перейшли в інше — пульс гасне
  const onMenuChange = () => {
    if (!current) return;
    const linkRef = linkRefs[pulses.indexOf(current)];
    if (boxRef.classList.contains('is-open') && linkRef.closest('.nav-submenu').classList.contains('is-active')) return;
    current.stop();
    current = null;
  };
  const observer = new MutationObserver(onMenuChange);
  [boxRef, ...boxRef.querySelectorAll('.nav-submenu')].forEach(ref => observer.observe(ref, { attributeFilter: ['class'] }));
}
