import { FLIGHT_MS } from './journey-stops';
import { onScrollToElement } from './scroll';

// Кнопка RUN на першому екрані: натиснули — вона спалахує, а сторінка сама
// пролітає крізь лампу до першої історії.
const FLASH_MS = 500; // спершу видно хвилі навколо кнопки, тоді рух
const APPEAR_MS = 1000; // пауза після того, як зібрався підпис під назвою
const TARGET_ID = 'vision';

const runRef = document.querySelector('.js-run');
const titleRef = document.querySelector(`#${TARGET_ID} .js-panel-title`);

if (runRef) {
  document.addEventListener('titledone', () => setTimeout(() => runRef.classList.add('is-shown'), APPEAR_MS), { once: true });
  runRef.addEventListener('click', () => {
    if (runRef.classList.contains('is-running')) return;
    runRef.classList.add('is-running');
    setTimeout(() => {
      onScrollToElement(TARGET_ID, { duration: FLIGHT_MS });
    }, FLASH_MS);
    // кнопка лишилась позаду: фокус переходить до заголовка історії (якщо людина ще не пішла далі)
    setTimeout(() => {
      const { activeElement } = document;
      if (activeElement === document.body || activeElement === runRef) titleRef?.focus({ preventScroll: true });
    }, FLASH_MS + FLIGHT_MS + 600);
    setTimeout(() => runRef.classList.remove('is-running'), FLASH_MS + 1200);
  });
}
