// Спільний стан подорожі: GSAP змінює його за скролом, сцена читає щокадру.

// Висоти секцій у vh — мають збігатися з css/base/section.css
export const STAGES = {
  home: 350,
  vision: 160,
  work1: 140,
  work2: 140,
  work3: 140,
  services: 150,
  about: 160,
};

// Номер точки маршруту камери для кожної секції (див. js/camera-path.js).
// Після About подорож закінчується і починається класичний сайт.
export const STATIONS = { vision: 5, work1: 6, work2: 7, work3: 8, services: 9, about: 10 };

// Вужчі за це співвідношення екрани — «стовпчик»: усе по центру, об'єкти над текстом.
// Має збігатися з (min-aspect-ratio: 11/10) у css.
export const STACKED_ASPECT = 1.1;

export const isTouch = window.matchMedia('(pointer: coarse)').matches;
export const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const state = {
  u: 0, // позиція камери на маршруті
  film: 0, // кадр кінопольоту крізь лампу 0…1
  heat: 0, // розжарення нитки 0…1
  sparks: 0, // кількість іскор 0…1
  warp: 0, // заломлення в момент проходу крізь скло
  inside: 0, // 0 — зовні лампи, 1 — у нейронному просторі
  menu: 0, // 1 — відкрите меню в шапці: сцена темна й розмита
  shown: true, // подорож на екрані; false — її сховав класичний сайт, сцену не малюємо
};

export const clamp01 = v => Math.min(1, Math.max(0, v));
export const smooth = (a, b, v) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
// детермінований «рандом»
export const rand = i => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
