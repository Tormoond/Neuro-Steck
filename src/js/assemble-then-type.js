// Ефект «assemble-then-type-flyin»:
// 1) на порожній сітці без тексту з усіх боків влітають і з перельотом стають
//    на місце компоненти-«скелет» (елементи з data-piece="кадр старту");
// 2) потім текст (елементи з data-type="кадр старту") по одній літері
//    прилітає з 3D-простору, обертаючись: спершу великий заголовок, потім дрібні підписи;
// 3) фінальний штрих: CTA заливається золотом, фото проявляється з сірого
//    в колір, регулятори зсуваються зі своїх нейтральних позицій.
// Час рахується в кадрах (30 fps), як у референсі.

const FPS = 30;
const END_FRAME = 150;
const TEXT_DEADLINE = 128; // усі літери мають стати на місце до цього кадру

const PIECE_DUR = 16;
const PIECE_ROT_LAG = 4;
const CHAR_DUR = 16;

const GUIDES_IN = [0, 6];
const GUIDES_OUT = [46, 58];
const CTA_FILL = [118, 132];
const WIPE = [124, 146];

const guidesRef = document.querySelector('.js-assemble-guides');
const ctaRef = document.querySelector('.js-assemble-cta');
const wipeRef = document.querySelector('.js-assemble-wipe');
const wipeLineRef = document.querySelector('.js-assemble-wipe-line');
const dialsRef = document.querySelector('.js-assemble-dials');
const introRef = document.querySelector('.js-intro');

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// детермінований «рандом»
const rand = i => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clamp01 = v => clamp(v, 0, 1);
const range = (f, [a, b]) => clamp01((f - a) / (b - a));
const easeOvershoot = p => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};
const easeSnappy = p => 1 - Math.pow(1 - p, 4);
const easeInOut = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

// Розбиває текст елемента на span-и по словах і літерах.
// Слова — inline-block без переносу, пробіли лишаються звичайними пробілами.
const splitIntoChars = el => {
  const label = el.textContent.trim().replace(/\s+/g, ' ');
  const chars = [];

  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child);
        return;
      }
      if (child.nodeType !== Node.TEXT_NODE) return;

      const fragment = document.createDocumentFragment();
      child.textContent.split(/(\s+)/).forEach(part => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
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
      child.replaceWith(fragment);
    });
  };

  walk(el);

  const srRef = document.createElement('span');
  srRef.className = 'visually-hidden';
  srRef.textContent = label;
  el.prepend(srRef);

  return chars;
};

const initAssembly = () => {
  const distanceScale = clamp(window.innerWidth / 1280, 0.5, 1);

  const pieces = [...document.querySelectorAll('[data-piece]')].map((el, i) => {
    const angle = rand(i * 13 + 1) * Math.PI * 2;
    const distance = (120 + rand(i * 13 + 2) * 300) * distanceScale;
    return {
      el,
      start: Number(el.dataset.piece),
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
      rot: (rand(i * 13 + 3) * 2 - 1) * 7,
      prev: null,
      done: false,
    };
  });

  let charIndex = 0;
  const chars = [...document.querySelectorAll('[data-type]')].flatMap(el => {
    const start = Number(el.dataset.type);
    const charRefs = splitIntoChars(el);
    const step = clamp((TEXT_DEADLINE - start - CHAR_DUR) / charRefs.length, 0.35, 1.6);

    return charRefs.map((charRef, j) => {
      const i = (charIndex += 1);
      return {
        el: charRef,
        start: start + j * step,
        dx: (rand(i * 7 + 1) * 2 - 1) * 260 * distanceScale,
        dy: (rand(i * 7 + 2) * 2 - 1) * 200 * distanceScale,
        dz: -200 - rand(i * 7 + 3) * 560,
        rx: (rand(i * 7 + 4) * 2 - 1) * 170,
        ry: (rand(i * 7 + 5) * 2 - 1) * 190,
        rz: (rand(i * 7 + 6) * 2 - 1) * 120,
        done: false,
      };
    });
  });

  if (reduce) return;

  // початковий стан: порожня сітка
  pieces.forEach(({ el }) => {
    // окремий шар на час польоту, щоб блок не перемальовувався щокадру
    el.style.willChange = 'transform, filter, opacity';
    el.style.opacity = 0;
  });
  chars.forEach(({ el }) => {
    el.style.opacity = 0;
  });
  if (ctaRef) ctaRef.style.setProperty('--fill', 0);
  if (wipeRef) wipeRef.style.setProperty('--wipe', 0);
  if (dialsRef) dialsRef.style.setProperty('--turn', 0);

  const updatePiece = (piece, f) => {
    if (piece.done) return;
    const t = f - piece.start;
    if (t < 0) return;

    const { el } = piece;
    if (t >= PIECE_DUR + PIECE_ROT_LAG) {
      el.style.transform = '';
      el.style.filter = '';
      el.style.opacity = '';
      el.style.willChange = '';
      piece.done = true;
      return;
    }

    const k = 1 - easeOvershoot(clamp01(t / PIECE_DUR));
    const x = piece.dx * k;
    const y = piece.dy * k;
    // обертання сходиться на 4 кадри пізніше за позицію
    const r = piece.rot * (1 - easeOvershoot(clamp01(t / (PIECE_DUR + PIECE_ROT_LAG))));

    // розмиття від швидкості (px/кадр × 0.32, максимум 18px)
    let blur = 0;
    if (piece.prev) {
      const df = Math.max(f - piece.prev.f, 0.001);
      blur = Math.min(18, (Math.hypot(x - piece.prev.x, y - piece.prev.y) / df) * 0.32);
    }
    piece.prev = { x, y, f };

    el.style.opacity = clamp01(t / 4);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg)`;
    el.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : '';
  };

  const updateChar = (char, f) => {
    if (char.done) return;
    const t = f - char.start;
    if (t < 0) return;

    const { el } = char;
    const p = clamp01(t / CHAR_DUR);
    if (p >= 1) {
      // скидаємо transform, щоб не тримати сотні композитних шарів
      el.style.transform = 'none';
      el.style.filter = '';
      el.style.opacity = '';
      char.done = true;
      return;
    }

    const k = 1 - easeSnappy(p);
    const z = char.dz * k;
    el.style.opacity = clamp01(p * 3);
    el.style.transform =
      `perspective(900px) translate3d(${(char.dx * k).toFixed(1)}px, ${(char.dy * k).toFixed(1)}px, ${z.toFixed(1)}px) ` +
      `rotateX(${(char.rx * k).toFixed(1)}deg) rotateY(${(char.ry * k).toFixed(1)}deg) rotateZ(${(char.rz * k).toFixed(1)}deg)`;
    // глибина різкості: чим далі літера, тим сильніше розмита
    const blur = Math.min(6, Math.abs(z) / 110);
    el.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : '';
  };

  const updateFinish = f => {
    if (guidesRef) {
      guidesRef.style.opacity = (easeInOut(range(f, GUIDES_IN)) * (1 - easeInOut(range(f, GUIDES_OUT)))).toFixed(3);
    }
    if (ctaRef) ctaRef.style.setProperty('--fill', easeInOut(range(f, CTA_FILL)).toFixed(3));

    const wipe = easeInOut(range(f, WIPE));
    if (wipeRef) wipeRef.style.setProperty('--wipe', wipe.toFixed(4));
    if (wipeLineRef) wipeLineRef.style.opacity = wipe > 0 && wipe < 1 ? 1 : 0;
    if (dialsRef) dialsRef.style.setProperty('--turn', wipe.toFixed(4));
  };

  const finish = () => {
    pieces.forEach(piece => updatePiece(piece, Infinity));
    chars.forEach(char => updateChar(char, Infinity));
    updateFinish(Infinity);
    if (guidesRef) guidesRef.style.opacity = 0;
  };

  const start = () => {
    const t0 = performance.now();
    const tick = now => {
      const f = ((now - t0) / 1000) * FPS;
      pieces.forEach(piece => updatePiece(piece, f));
      chars.forEach(char => updateChar(char, f));
      updateFinish(f);
      if (f < END_FRAME) requestAnimationFrame(tick);
      else finish();
    };
    requestAnimationFrame(tick);
  };

  // старт — коли політ крізь лампу сповільнюється
  if (introRef) document.addEventListener('intro:done', start, { once: true });
  else start();
};

initAssembly();
