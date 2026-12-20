// Відгуки про проєкти: стос карток. Верхня відлітає вбік — то ліворуч, то праворуч —
// огинає стос і стає позаду, решта підсувається вперед.
// Картки гортаються самі; наведена мишка чи кнопка паузи їх зупиняє. Кнопка «плей» одразу
// гортає далі, і після неї мишка вже не заважає. Можна тягнути картку вбік, клікнути на неї
// або натиснути стрілку.
// Кадри польоту рахуємо раз на рух і віддаємо браузеру; між рухами скрипт не працює зовсім.
import { onLanguageChange } from './language';

const BASE = 960; // пози записано для картки такої ширини, px
const BEHIND = 4; // п'ята картка й далі — уже повністю заховані за стосом

const HOLD = 4000; // час прочитати відгук, мс
const SWIPE = 1320; // верхня картка летить назад
const FOLLOW = 440; // решта рушає трохи згодом
const ADVANCE = 720;
const STAGGER = 70;
const TOTAL = FOLLOW + ADVANCE + STAGGER * (BEHIND - 1);
const HURRY = 2.2; // натиснули ще раз посеред руху — догравати швидше
const FRAMES = 40;

const PULL = 0.28; // частина шляху вбік, яку картка проходить слідом за пальцем, с
const MIN_PULL = 60; // коротше — картка повертається, px
const LONG_TEXT = 130; // довший відгук — дрібнішим, літер

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mod = (value, count) => ((value % count) + count) % count;

// Поза: [x, y, z, поворот Y, поворот Z, масштаб]. Кожна наступна картка лівіше, вище й далі;
// на телефоні й планшеті — лише вище й далі, щоб стос стояв по центру
const centered = window.matchMedia('(max-width: 1279px)');
const getSlot = place => {
  const side = centered.matches ? 0 : -100;
  if (place <= 2) return [place * side, -place * 72, -place * 120, 0, 0, 1];
  return [2 * side, -150, -240 - 45 * (Math.min(place, BEHIND) - 2), 0, 0, 0.94];
};

// Плавна крива через пози в задані секунди (на краях швидкість нульова)
const getTrack = keys => {
  const last = keys.length - 1;
  const slopes = keys.map(([, pose], i) =>
    pose.map((_, axis) =>
      i === 0 || i === last
        ? 0
        : (keys[i + 1][1][axis] - keys[i - 1][1][axis]) / (keys[i + 1][0] - keys[i - 1][0])
    )
  );
  return time => {
    if (time <= 0) return keys[0][1];
    if (time >= keys[last][0]) return keys[last][1];
    const i = keys.findIndex(([end], number) => number > 0 && time <= end) - 1;
    const span = keys[i + 1][0] - keys[i][0];
    const s = (time - keys[i][0]) / span;
    return keys[i][1].map(
      (value, axis) =>
        (2 * s ** 3 - 3 * s ** 2 + 1) * value +
        (s ** 3 - 2 * s ** 2 + s) * span * slopes[i][axis] +
        (3 * s ** 2 - 2 * s ** 3) * keys[i + 1][1][axis] +
        (s ** 3 - s ** 2) * span * slopes[i + 1][axis]
    );
  };
};
// side: -1 — ліворуч, 1 — праворуч
const getSwipe = side =>
  getTrack([
    [0, getSlot(0)],
    [PULL, [side * 420, 12, 140, -side * 12, side * 6, 1]],
    [0.58, [side * 1010, -30, -160, -side * 32, side * 8, 1]],
    [0.9, [side * 700, -160, -600, -side * 24, side * 3, 1]],
    [SWIPE / 1000, getSlot(BEHIND)],
  ]);
let swipes = { [-1]: getSwipe(-1), 1: getSwipe(1) };

const rootRef = document.querySelector('.js-reviews');

if (rootRef) {
  const stageRef = rootRef.querySelector('.js-review-stage');
  const cardRefs = [...rootRef.querySelectorAll('.js-review-card')];
  const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const count = cardRefs.length;

  // --- Вміст карток: список проєктів ліворуч і затемнення ---
  const boltRef = document.querySelector('.site-eyebrow-bolt');
  const cards = cardRefs.map((ref, index) => {
    const sideRef = document.createElement('div');
    sideRef.className = 'review-side';
    sideRef.setAttribute('aria-hidden', 'true');
    const brandRef = document.createElement('p');
    brandRef.className = 'review-brand';
    if (boltRef) {
      const iconRef = boltRef.cloneNode(true);
      iconRef.removeAttribute('class');
      brandRef.append(iconRef);
    }
    brandRef.append('Neuro-Steck');
    const linkRefs = cardRefs.map((_, number) => {
      const linkRef = document.createElement('p');
      linkRef.className = `review-link${number === index ? ' is-current' : ''}`;
      return linkRef;
    });
    sideRef.append(brandRef, ...linkRefs);
    const fogRef = document.createElement('span');
    fogRef.className = 'review-fog';
    ref.prepend(sideRef);
    ref.append(fogRef);
    return { ref, fogRef, linkRefs };
  });
  const fillText = () => {
    const names = cardRefs.map(ref => ref.querySelector('.js-review-title').textContent);
    cards.forEach(({ ref, linkRefs }) => {
      linkRefs.forEach((linkRef, number) => {
        linkRef.textContent = names[number];
      });
      const textRef = ref.querySelector('.js-review-text');
      textRef.classList.toggle('is-long', textRef.textContent.trim().length > LONG_TEXT);
    });
  };

  // --- Пози ---
  let front = 0; // яка картка зверху
  let side = -1; // куди полетить наступна
  let scale = 1;
  let animations = [];
  let queued = null;
  let timer = 0;
  let drag = null;
  let isSeen = false;
  let isHovered = false;
  let isPaused = false;
  let isPlayed = false; // натиснули «плей»: гортаємо, навіть коли мишка над картками

  const toTransform = ([x, y, z, ry, rz, s]) =>
    `translate3d(${x * scale}px, ${y * scale}px, ${z * scale}px) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;
  const getFog = ([, , z, ry]) => clamp(Math.max(-z * 0.0016, (Math.abs(ry) - 6) / 60), 0, 0.62);

  const setPose = ({ ref, fogRef }, pose) => {
    ref.style.transform = toTransform(pose);
    fogRef.style.opacity = getFog(pose);
  };
  const place = () => {
    cards.forEach((card, index) => {
      const order = mod(index - front, count);
      setPose(card, getSlot(order));
      // захована картка лише прозора: читач екрана бачить усі відгуки
      card.ref.style.opacity = order < BEHIND ? '' : 0;
    });
  };

  // --- Рух ---
  const plan = () => {
    clearTimeout(timer);
    if (isReduced || !isSeen || (isHovered && !isPlayed) || isPaused || drag || animations.length) return;
    timer = setTimeout(() => step(1), HOLD);
  };

  // forward: 1 — наступний відгук, -1 — попередній (той самий рух задом наперед)
  const step = (forward, { to = side, from = 0 } = {}) => {
    if (animations.length) {
      queued = () => step(forward);
      animations.forEach(animation => animation.updatePlaybackRate(Math.sign(animation.playbackRate) * HURRY));
      return;
    }
    clearTimeout(timer);
    const start = forward > 0 ? front : mod(front - 1, count);
    const track = swipes[to];
    side = -to;

    if (isReduced) {
      front = mod(front + forward, count);
      place();
      return;
    }
    const play = (card, poses, timing) => {
      const options = { ...timing, fill: 'both', endDelay: TOTAL - from * 1000 - timing.delay - timing.duration };
      card.ref.style.opacity = '';
      animations.push(
        card.ref.animate(poses.map(pose => ({ transform: toTransform(pose) })), options),
        card.fogRef.animate(poses.map(pose => ({ opacity: getFog(pose) })), options)
      );
    };
    cards.forEach((card, index) => {
      const order = mod(index - start, count);
      if (order > BEHIND) return;
      if (order === 0) {
        const length = SWIPE / 1000 - from;
        const poses = Array.from({ length: FRAMES + 1 }, (_, i) => track(from + (length * i) / FRAMES));
        play(card, poses, { delay: 0, duration: length * 1000 });
        return;
      }
      play(card, [getSlot(order), getSlot(order - 1)], {
        delay: FOLLOW - from * 1000 + (order - 1) * STAGGER,
        duration: ADVANCE,
        easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
      });
    });
    if (forward < 0) animations.forEach(animation => animation.reverse());

    Promise.all(animations.map(({ finished }) => finished)).then(() => {
      front = mod(front + forward, count);
      place();
      animations.forEach(animation => animation.cancel());
      animations = [];
      const next = queued;
      queued = null;
      if (next) next();
      else plan();
    });
  };

  // --- Картку можна тягнути ---
  // Скільки секунд шляху відповідає такому зсуву: далі рух продовжується рівно з цього місця
  const getDragTime = distance => {
    let low = 0;
    let high = PULL;
    for (let i = 0; i < 14; i += 1) {
      const middle = (low + high) / 2;
      if (Math.abs(swipes[1](middle)[0]) * scale < distance) low = middle;
      else high = middle;
    }
    return low;
  };

  stageRef.addEventListener('pointerdown', event => {
    if (event.button || animations.length) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
    clearTimeout(timer);
  });
  stageRef.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    drag.moved = event.clientX - drag.x;
    if (Math.abs(drag.moved) < 6 || isReduced) return;
    if (!stageRef.hasPointerCapture(drag.id)) stageRef.setPointerCapture(drag.id);
    stageRef.classList.add('is-dragged');
    setPose(cards[front], swipes[Math.sign(drag.moved)](getDragTime(Math.abs(drag.moved))));
  });
  const release = event => {
    if (event.pointerId !== drag?.id) return;
    const { moved, y } = drag;
    const isCanceled = event.type === 'pointercancel';
    drag = null;
    stageRef.classList.remove('is-dragged');
    const distance = Math.abs(moved);
    if (!isCanceled && distance > MIN_PULL) {
      step(1, { to: Math.sign(moved), from: isReduced ? 0 : getDragTime(distance) });
      return;
    }
    if (!isCanceled && distance < 6 && Math.abs(event.clientY - y) < 6 && event.target.closest('.js-review-card')) {
      step(1);
      return;
    }
    if (distance >= 6 && !isReduced) {
      // потягнули замало — картка повертається
      const { ref, fogRef } = cards[front];
      const back = { duration: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
      ref.animate([{ transform: ref.style.transform }, { transform: toTransform(getSlot(0)) }], back);
      fogRef.animate([{ opacity: fogRef.style.opacity }, { opacity: 0 }], back);
      place();
    }
    plan();
  };
  stageRef.addEventListener('pointerup', release);
  stageRef.addEventListener('pointercancel', release);

  // --- Кнопки й пауза ---
  rootRef.querySelector('.js-review-prev').addEventListener('click', () => step(-1));
  rootRef.querySelector('.js-review-next').addEventListener('click', () => step(1));
  rootRef.querySelector('.js-review-pause').addEventListener('click', () => {
    isPaused = !isPaused;
    isPlayed = !isPaused;
    rootRef.classList.toggle('is-paused', isPaused);
    // перша картка летить одразу; якщо рух ще триває, наступну запланує він сам
    if (isPlayed && !animations.length) step(1);
    else plan();
  });
  const worldRef = rootRef.querySelector('.js-review-world'); // лише самі картки, не вся ширина екрана
  worldRef.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    isHovered = true;
    plan();
  });
  worldRef.addEventListener('pointerleave', () => {
    isHovered = false;
    plan();
  });

  const measure = () => {
    scale = cardRefs[0].offsetWidth / BASE;
    if (!animations.length) place();
  };
  new ResizeObserver(measure).observe(cardRefs[0]);
  centered.addEventListener('change', () => {
    swipes = { [-1]: getSwipe(-1), 1: getSwipe(1) };
    measure();
  });
  fillText();
  measure();
  onLanguageChange(fillText);

  new IntersectionObserver(
    ([{ isIntersecting }]) => {
      isSeen = isIntersecting;
      rootRef.classList.toggle('is-live', isSeen);
      plan();
    },
    { threshold: 0.2 }
  ).observe(rootRef);
}
