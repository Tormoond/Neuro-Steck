import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { rand } from './journey-state';
import { isIntroOff } from './intro-toggle';
import { onLanguageChange } from './language';

gsap.registerPlugin(ScrollTrigger);

// Панелі секцій виринають із глибини, а на виході пролітають повз камеру.
// Літери заголовків злітаються з 3D-простору, як у першій версії сайту.

const splitIntoChars = titleRef => {
  const label = titleRef.textContent.trim().replace(/\s+/g, ' ');
  const chars = [];

  const splitText = textNode => {
    const fragment = document.createDocumentFragment();
    textNode.textContent.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (!part.trim()) {
        fragment.append(' ');
        return;
      }
      const wordRef = document.createElement('span');
      wordRef.className = 'type-word';
      wordRef.setAttribute('aria-hidden', 'true');
      [...part].forEach(char => {
        const charRef = document.createElement('span');
        charRef.className = 'type-char';
        charRef.textContent = char;
        wordRef.append(charRef);
        chars.push(charRef);
      });
      fragment.append(wordRef);
    });
    textNode.replaceWith(fragment);
  };

  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) splitText(child);
      else walk(child);
    });
  };
  walk(titleRef);

  // цілий заголовок для скрінрідерів
  const labelRef = document.createElement('span');
  labelRef.className = 'visually-hidden';
  labelRef.textContent = label;
  titleRef.prepend(labelRef);
  return chars;
};

const animatePanel = (panelRef, index) => {
  const stageRef = panelRef.closest('.stage');
  const hold = stageRef.offsetHeight / window.innerHeight - 1;

  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: stageRef,
      start: 'top 55%',
      end: 'bottom 45%',
      scrub: 0.6,
    },
  });
  timeline.fromTo(
    panelRef,
    { autoAlpha: 0, scale: 0.82 },
    { autoAlpha: 1, scale: 1, duration: 0.55, ease: 'power2.out' }
  );
  timeline.to(panelRef, { autoAlpha: 0, scale: 1.3, duration: 0.55, ease: 'power2.in' }, 0.55 + hold);

  const titleRef = panelRef.querySelector('.js-panel-title');
  if (!titleRef) return;
  const spread = (i, k, range) => (rand(index * 100 + i * 7 + k) * 2 - 1) * range;
  const flyIn = () =>
    gsap.from(splitIntoChars(titleRef), {
      opacity: 0,
      x: i => spread(i, 1, 200),
      y: i => spread(i, 2, 150),
      z: i => -200 - rand(index * 100 + i * 7 + 3) * 500,
      rotationX: i => spread(i, 4, 150),
      rotationY: i => spread(i, 5, 170),
      rotationZ: i => spread(i, 6, 90),
      transformPerspective: 900,
      duration: 0.9,
      ease: 'power4.out',
      stagger: { amount: 0.45 },
      scrollTrigger: { trigger: stageRef, start: 'top 32%', toggleActions: 'play none none reverse' },
    });

  // нова мова — новий текст заголовка, літери злітаються знову
  let tween = flyIn();
  onLanguageChange(() => {
    tween.scrollTrigger.kill();
    tween.kill();
    tween = flyIn();
  });
};

// По одній панелі за раз, щоб підготовка не затримувала перший екран
const initPanels = async () => {
  for (const [index, panelRef] of document.querySelectorAll('.js-panel').entries()) {
    animatePanel(panelRef, index);
    await new Promise(resolve => setTimeout(resolve));
  }
};

// Подорож вимкнена — розміри секцій невідомі, чекаємо, поки її ввімкнуть
const startPanels = () => {
  if (isIntroOff()) return;
  document.removeEventListener('introchange', startPanels);
  initPanels();
};
if (!document.documentElement.classList.contains('is-static')) {
  document.addEventListener('introchange', startPanels);
  startPanels();
}
