import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { state } from './journey-state';

// Перемикач «Intro» у шапці: вимикає 3D-подорож, і сайт одразу стає класичним.
// Вибір запам'ятовується в браузері (клас на сторінку ставить скрипт в index.html).
const STORAGE_KEY = 'neuro-steck-intro';
const rootClasses = document.documentElement.classList;
const toggleRefs = [...document.querySelectorAll('.js-intro-toggle')];
const journeyRef = document.querySelector('.js-journey');
const siteRef = document.querySelector('.js-site');

export const isIntroOff = () => rootClasses.contains('is-intro-off') || rootClasses.contains('is-static');

// Подорож з'явилась або зникла: решта скриптів перераховує розміри
export const refreshIntro = () => {
  ScrollTrigger.refresh();
  document.dispatchEvent(new Event('introchange'));
};

const setIntro = isOn => {
  // хто вже в класичній частині, лишається на тому ж місці
  const inSite = siteRef ? window.scrollY - (siteRef.getBoundingClientRect().top + window.scrollY) : 0;
  rootClasses.toggle('is-intro-off', !isOn);
  toggleRefs.forEach(ref => ref.setAttribute('aria-checked', String(isOn)));
  try {
    if (isOn) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, 'off');
  } catch (error) {
    // приватний режим без сховища: перемикач просто працює до перезавантаження
  }
  window.scrollTo({ top: isOn ? 0 : Math.max(0, inSite), behavior: 'instant' });
  refreshIntro();
};

// стан перемикача після перезавантаження
toggleRefs.forEach(ref => ref.setAttribute('aria-checked', String(!rootClasses.contains('is-intro-off'))));

toggleRefs.forEach(ref => {
  ref.addEventListener('click', () => setIntro(rootClasses.contains('is-intro-off')));
});

// Поки подорож на екрані — працює 3D; далі шапка стає шапкою класичного сайту
if (journeyRef) {
  new IntersectionObserver(([entry]) => {
    state.shown = entry.isIntersecting;
    rootClasses.toggle('is-site', !entry.isIntersecting);
  }).observe(journeyRef);
}
