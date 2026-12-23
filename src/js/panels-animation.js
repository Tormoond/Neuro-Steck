import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isTouch, rand } from './journey-state';
import { isIntroOff } from './intro-toggle';
import { onLanguageChange } from './language';

gsap.registerPlugin(ScrollTrigger);

// Панелі секцій виринають із глибини, а на виході пролітають повз камеру.
// Літери заголовків злітаються з 3D-простору, як у першій версії сайту, а за ними так само
// збирається решта тексту слайда. Довгі тексти, а на телефоні всі, летять цілими словами:
// літер забагато, щоб рух лишався плавним.
const TITLE = { x: 200, y: 150, depth: 500, turn: 1, duration: 0.9, amount: 0.45 };
const TEXT = { x: 110, y: 90, depth: 360, turn: 0.6, duration: 0.8, amount: 0.5 };
const MAX_LETTERS = 180; // більше літер у тексті слайда — летять слова
const TEXT_START = 0.25; // текст рушає трохи згодом після заголовка, с
const TEXT_STEP = 0.12; // затримка між сусідніми абзацами, с

// Повертає частинки, що полетять: літери або (byWord) слова
const splitText = (blockRef, byWord) => {
  const label = blockRef.textContent.trim().replace(/\s+/g, ' ');
  const pieces = [];

  const splitNode = textNode => {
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
      fragment.append(wordRef);
      if (byWord) {
        wordRef.textContent = part;
        pieces.push(wordRef);
        return;
      }
      [...part].forEach(char => {
        const charRef = document.createElement('span');
        charRef.className = 'type-char';
        charRef.textContent = char;
        wordRef.append(charRef);
        pieces.push(charRef);
      });
    });
    textNode.replaceWith(fragment);
  };

  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) splitNode(child);
      else walk(child);
    });
  };
  walk(blockRef);

  // цілий текст для скрінрідерів
  const labelRef = document.createElement('span');
  labelRef.className = 'visually-hidden';
  labelRef.textContent = label;
  blockRef.prepend(labelRef);
  return pieces;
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

  // роки «2030» і «2036» мова не міняє, тож перед новим поділом повертаємо їм початковий вигляд
  const blocks = [...panelRef.querySelectorAll('.js-panel-title, p, dt, dd')].map(ref => ({
    ref,
    isTitle: ref.matches('.js-panel-title'),
    html: ref.dataset.i18n ? null : ref.innerHTML,
  }));
  if (!blocks.length) return;

  const flyIn = () => {
    const assembly = gsap.timeline({
      scrollTrigger: { trigger: stageRef, start: 'top 32%', toggleActions: 'play none none reverse' },
    });
    blocks.forEach(({ ref, html }) => {
      if (html !== null) ref.innerHTML = html;
    });
    const letters = blocks.reduce((sum, { ref, isTitle }) => sum + (isTitle ? 0 : ref.textContent.trim().length), 0);
    const byWord = isTouch || letters > MAX_LETTERS;
    let textCount = 0;
    blocks.forEach(({ ref, isTitle }, block) => {
      const { x, y, depth, turn, duration, amount } = isTitle ? TITLE : TEXT;
      const seed = index * 100 + (isTitle ? 0 : (block + 1) * 1000);
      const spread = (i, k, range) => (rand(seed + i * 7 + k) * 2 - 1) * range;
      assembly.from(
        splitText(ref, byWord && !isTitle),
        {
          opacity: 0,
          x: i => spread(i, 1, x),
          y: i => spread(i, 2, y),
          z: i => -200 - rand(seed + i * 7 + 3) * depth,
          rotationX: i => spread(i, 4, 150 * turn),
          rotationY: i => spread(i, 5, 170 * turn),
          rotationZ: i => spread(i, 6, 90 * turn),
          transformPerspective: 900,
          duration,
          ease: 'power4.out',
          stagger: { amount },
        },
        isTitle ? 0 : TEXT_START + TEXT_STEP * textCount
      );
      if (!isTitle) textCount += 1;
    });
    return assembly;
  };

  // нова мова — новий текст, літери злітаються знову
  let assembly = flyIn();
  onLanguageChange(() => {
    assembly.scrollTrigger.kill();
    assembly.kill();
    assembly = flyIn();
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
