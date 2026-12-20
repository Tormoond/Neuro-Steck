// Паралакс класичного сайту: шари рухаються з різною швидкістю, і сторінка має глибину.
//   data-parallax="0.2"     — зсув по вертикалі: додатне число — шар відстає (глибше),
//                             від'ємне — випереджає (ближче до глядача)
//   data-parallax-x="-0.4"  — зсув по горизонталі (рядки, що їдуть убік)
//   data-parallax-progress  — лише змінна --progress (−1…1: де блок відносно центру екрана),
//                             з якою CSS робить що завгодно (рух картинки в рамці, згасання)
//   data-parallax-from="1280" — шар рухається лише на екранах від цієї ширини
// Позиції міряємо один раз (і після змін розміру); під час прокрутки лише рахуємо й зсуваємо.
const SMALL_SCREEN = 768; // на вузьких екранах рух м'якший
const SMALL_FACTOR = 0.6;

const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const siteRef = document.querySelector('.js-site');
const layerRefs = [...document.querySelectorAll('[data-parallax], [data-parallax-x], [data-parallax-progress]')];

const readNumber = (ref, name) => {
  const value = ref.getAttribute(name);
  return value === null || value === '' ? 0 : Number(value);
};

const layers = layerRefs.map(ref => ({
  ref,
  y: readNumber(ref, 'data-parallax'),
  x: readNumber(ref, 'data-parallax-x'),
  hasProgress: ref.hasAttribute('data-parallax-progress'),
  from: readNumber(ref, 'data-parallax-from'),
  center: 0,
  isOn: true,
}));

let viewHeight = window.innerHeight;
let factor = 1;
let isVisible = false;
let isQueued = false;

const update = () => {
  isQueued = false;
  const middle = window.scrollY + viewHeight / 2;
  layers.forEach(layer => {
    if (!layer.isOn) return;
    const distance = layer.center - middle;
    // далеко за екраном — не чіпаємо
    if (Math.abs(distance) > viewHeight * 1.6) return;
    if (layer.y || layer.x) {
      const y = (-distance * layer.y * factor).toFixed(1);
      const x = (distance * layer.x * factor).toFixed(1);
      layer.ref.style.translate = `${x}px ${y}px`;
    }
    if (layer.hasProgress) {
      const progress = Math.max(-1, Math.min(1, distance / viewHeight));
      layer.ref.style.setProperty('--progress', progress.toFixed(3));
    }
  });
};

const queue = () => {
  if (isQueued || !isVisible) return;
  isQueued = true;
  requestAnimationFrame(update);
};

// Закріплений екран (js-pin) стоїть, поки сторінка їде: наскільки він зараз нижче свого місця
const getPinShift = ref => {
  const pinRef = ref.closest('.js-pin');
  return pinRef ? pinRef.getBoundingClientRect().top - pinRef.parentElement.getBoundingClientRect().top : 0;
};

// Де центр кожного шару без зсуву
const measure = () => {
  viewHeight = window.innerHeight;
  factor = window.innerWidth < SMALL_SCREEN ? SMALL_FACTOR : 1;
  layers.forEach(layer => {
    layer.isOn = window.innerWidth >= layer.from;
    layer.ref.style.translate = '';
    if (!layer.isOn) {
      layer.ref.style.removeProperty('--progress');
      return;
    }
    const rect = layer.ref.getBoundingClientRect();
    layer.center = rect.top - getPinShift(layer.ref) + window.scrollY + rect.height / 2;
  });
  isQueued = false;
  queue();
};

if (siteRef && layers.length && !isReduced) {
  document.documentElement.classList.add('has-parallax');
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', measure);
  // подорож з'явилась чи зникла, шрифти змінили висоту тексту — міряємо наново
  document.addEventListener('introchange', measure);
  new ResizeObserver(measure).observe(document.body);
  // рахуємо, лише поки класичний сайт видно
  new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    // шари готуються до руху (will-change) лише поки їх видно
    document.documentElement.classList.toggle('is-parallax-live', isVisible);
    queue();
  }).observe(siteRef);
}
