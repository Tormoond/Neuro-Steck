import { refreshIntro } from './intro-toggle';

// 3D-сцена важить більше за всю решту сайту, тому завантажується окремим файлом:
// текст, меню й прокрутка працюють, не чекаючи на неї. Поки «Intro» вимкнене
// (або анімацію вимкнено в системі), сцену не завантажуємо зовсім.
const canvasRef = document.querySelector('.js-scene');
const rootClasses = document.documentElement.classList;
let isStarted = false;

const start = () => {
  if (isStarted || rootClasses.contains('is-intro-off') || rootClasses.contains('is-static')) return;
  isStarted = true;
  document.removeEventListener('introchange', start);

  const context = canvasRef.getContext('webgl2', {
    alpha: true,
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  const disable = () => {
    // Без сцени лишається класичний сайт
    rootClasses.add('is-static', 'no-webgl');
    refreshIntro();
  };
  if (!context) {
    disable();
    return;
  }
  import('./journey-scene')
    .then(({ initScene }) => {
      document.dispatchEvent(new Event('scenechunk')); // для екрана завантаження
      return initScene(canvasRef, context);
    })
    .catch(error => {
      disable();
      console.warn('3D scene disabled:', error);
    });
};

if (canvasRef) {
  document.addEventListener('introchange', start); // увімкнули «Intro» — завантажуємо
  start();
}
