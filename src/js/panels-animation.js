import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isTouch, rand } from './journey-state';
import { isIntroOff } from './intro-toggle';
import { onLanguageChange, translate } from './language';

gsap.registerPlugin(ScrollTrigger);

// Панелі секцій виринають із глибини, а на виході пролітають повз камеру.
// Літери заголовків злітаються з 3D-простору, як у першій версії сайту, а за ними так само
// збирається решта тексту слайда. Довгі тексти летять цілими словами, а на телефоні й планшеті —
// рядками: кожна частинка — окремий шар для відеокарти, і багато шарів гальмують рух.
const TITLE = { x: 200, y: 150, depth: 500, turn: 1, duration: 0.9, amount: 0.45 };
const TEXT = { x: 110, y: 90, depth: 360, turn: 0.6, duration: 0.8, amount: 0.5 };
const LINE = { x: 46, y: 70, depth: 300, turn: 0.22, duration: 0.85, amount: 0.4 }; // рядки на дотикових екранах
const MAX_LETTERS = 180; // більше літер у тексті слайда — летять слова
const TEXT_START = 0.25; // текст рушає трохи згодом після заголовка, с
const TEXT_STEP = 0.12; // затримка між сусідніми абзацами, с
const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'; // швидкий зліт і м'яка посадка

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

// Збирає слова, що стоять на одному рядку, в одну частинку
const groupLines = wordRefs => {
  const lines = [];
  let top = null;
  wordRefs.forEach(wordRef => {
    const { offsetTop, parentNode } = wordRef;
    const line = lines.at(-1);
    if (line && Math.abs(offsetTop - top) < 4 && line[0].parentNode === parentNode) line.push(wordRef);
    else lines.push([wordRef]);
    top = offsetTop;
  });
  return lines.map(line => {
    const lineRef = document.createElement('span');
    lineRef.className = 'type-line';
    lineRef.setAttribute('aria-hidden', 'true');
    line[0].before(lineRef);
    const last = line.at(-1);
    while (lineRef.nextSibling !== last) lineRef.append(lineRef.nextSibling);
    lineRef.append(last);
    return lineRef;
  });
};

const animatePanel = (panelRef, index) => {
  const stageRef = panelRef.closest('.stage');
  const hold = stageRef.offsetHeight / window.innerHeight - 1;

  // На телефоні панель не масштабуємо: інакше браузер щокадру малює кожне слово заново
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
    { autoAlpha: 0, scale: isTouch ? 1 : 0.82 },
    { autoAlpha: 1, scale: 1, duration: 0.55, ease: 'power2.out' }
  );
  timeline.to(panelRef, { autoAlpha: 0, scale: isTouch ? 1 : 1.3, duration: 0.55, ease: 'power2.in' }, 0.55 + hold);

  // роки «2030» і «2036» мова не міняє, тож перед новим поділом повертаємо їм початковий вигляд
  const blocks = [...panelRef.querySelectorAll('.js-panel-title, p, dt, dd')].map(ref => ({
    ref,
    isTitle: ref.matches('.js-panel-title'),
    html: ref.dataset.i18n ? null : ref.innerHTML,
  }));
  // тексти з перекладу повертаємо до цілого вигляду (мова робить це сама)
  const restore = () =>
    blocks.forEach(({ ref, html }) => {
      if (html === null) ref.innerHTML = translate(ref.dataset.i18n);
    });
  if (!blocks.length) return;

  const flyIn = () => {
    // Кожну літеру веде сама відеокарта (Web Animations): скрипт не працює щокадру,
    // тому на телефоні текст збирається плавно й не гальмує 3D-сцену
    const flights = [];
    blocks.forEach(({ ref, html }) => {
      if (html !== null) ref.innerHTML = html;
    });
    const letters = blocks.reduce((sum, { ref, isTitle }) => sum + (isTitle ? 0 : ref.textContent.trim().length), 0);
    const byWord = isTouch || letters > MAX_LETTERS;
    let textCount = 0;
    blocks.forEach(({ ref, isTitle }, block) => {
      const { x, y, depth, turn, duration, amount } = isTitle ? TITLE : isTouch ? LINE : TEXT;
      const seed = index * 100 + (isTitle ? 0 : (block + 1) * 1000);
      const spread = (i, k, range) => (rand(seed + i * 7 + k) * 2 - 1) * range;
      const start = isTitle ? 0 : TEXT_START + TEXT_STEP * textCount;
      const parts = splitText(ref, byWord && !isTitle);
      const pieces = isTouch && !isTitle ? groupLines(parts) : parts;
      pieces.forEach((pieceRef, i) => {
        const place = (px, py, pz, rx, ry, rz) =>
          `perspective(900px) translate3d(${px}px, ${py}px, ${pz}px) rotate(${rz}deg) rotateY(${ry}deg) rotateX(${rx}deg)`;
        const flight = pieceRef.animate(
          [
            {
              opacity: 0,
              transform: place(
                spread(i, 1, x),
                spread(i, 2, y),
                -200 - rand(seed + i * 7 + 3) * depth,
                spread(i, 4, 150 * turn),
                spread(i, 5, 170 * turn),
                spread(i, 6, 90 * turn)
              ),
            },
            { opacity: 1, transform: place(0, 0, 0, 0, 0, 0) },
          ],
          {
            duration: duration * 1000,
            delay: (start + (amount * i) / Math.max(1, pieces.length - 1)) * 1000,
            easing: EASE,
            fill: 'backwards', // до зльоту літери сховані, після — звичайний текст
          }
        );
        flight.pause();
        flights.push(flight);
      });
      if (!isTitle) textCount += 1;
    });
    const run = rate =>
      flights.forEach(flight => {
        flight.playbackRate = rate;
        flight.play();
      });
    const trigger = ScrollTrigger.create({
      trigger: stageRef,
      start: 'top 32%',
      onEnter: () => run(1),
      onLeaveBack: () => run(-1),
    });
    return () => {
      trigger.kill();
      flights.forEach(flight => flight.cancel());
    };
  };

  // нова мова — новий текст, літери злітаються знову
  let stop = flyIn();
  const refresh = () => {
    stop();
    stop = flyIn();
  };
  if (!isTouch) {
    onLanguageChange(refresh);
    return;
  }
  // рядки міряємо, коли шрифт нової мови вже завантажився
  onLanguageChange(async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    await document.fonts?.ready;
    refresh();
  });
  // телефон повернули — рядки переламуються інакше, збираємо їх наново
  let { innerWidth } = window;
  window.addEventListener('resize', () => {
    if (window.innerWidth === innerWidth) return;
    innerWidth = window.innerWidth;
    restore();
    refresh();
  });
};

// По одній панелі за раз, щоб підготовка не затримувала перший екран
const initPanels = async () => {
  await document.fonts?.ready; // рядки ламаються вже справжнім шрифтом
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
