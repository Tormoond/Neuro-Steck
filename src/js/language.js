import { swapWithBlur } from './language-blur';
import { DEFAULT_LANGUAGE, LANGUAGES, translations } from './translations';

// Перемикання мови. Вибір навмисно не запам'ятовується:
// сайт завжди відкривається англійською.
const textRefs = [...document.querySelectorAll('[data-i18n]')];
const labelRefs = [...document.querySelectorAll('[data-i18n-label]')];
const buttonRefs = [...document.querySelectorAll('.js-lang')];
const currentRefs = [...document.querySelectorAll('.js-lang-current')];
const listeners = [];
// написи, які міняють інші скрипти: підсумок калькулятора
const blurRefs = [...textRefs, ...currentRefs, ...document.querySelectorAll('.js-lang-blur')];

const getLabelName = ref => (ref.tagName === 'IMG' ? 'alt' : 'aria-label');

// Англійські тексти беремо зі сторінки, поки її не змінила анімація заголовків
const english = { pageTitle: document.title };
textRefs.forEach(ref => {
  english[ref.dataset.i18n] = ref.innerHTML.trim();
});
labelRefs.forEach(ref => {
  english[ref.dataset.i18nLabel] = ref.getAttribute(getLabelName(ref));
});

let current = DEFAULT_LANGUAGE;
let wanted = null; // тексти саме розмиваються, далі буде ця мова

export const translate = key => translations[current]?.[key] ?? english[key];

// callback викликається після того, як тексти на сторінці вже замінено
export const onLanguageChange = callback => listeners.push(callback);

const applyLanguage = language => {
  if (language === current) return;
  current = language;
  document.documentElement.lang = language;
  document.title = translate('pageTitle');
  textRefs.forEach(ref => {
    ref.innerHTML = translate(ref.dataset.i18n);
  });
  labelRefs.forEach(ref => ref.setAttribute(getLabelName(ref), translate(ref.dataset.i18nLabel)));
  currentRefs.forEach(ref => {
    ref.textContent = LANGUAGES[language].label;
  });
  buttonRefs.forEach(ref => ref.setAttribute('aria-pressed', String(ref.dataset.lang === language)));
  listeners.forEach(callback => callback());
};

const setLanguage = language => {
  if (language === (wanted ?? current) || !LANGUAGES[language]) return;
  const isSwapping = wanted !== null;
  wanted = language;
  if (isSwapping) return; // передумали, поки тексти розмиті, — просто з'явиться інша мова
  swapWithBlur(blurRefs, () => {
    applyLanguage(wanted);
    wanted = null;
  });
};

buttonRefs.forEach(ref => ref.addEventListener('click', () => setLanguage(ref.dataset.lang)));
