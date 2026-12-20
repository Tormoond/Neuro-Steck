// Зміна мови: видимі тексти розмиваються, міняються й знову стають чіткими — хвилею згори вниз.
// Розмиваємо лише написи на екрані, а не всю сторінку: так рух лишається плавним.
const OUT_MS = 200;
const IN_MS = 480;
const WAVE_MS = 160; // на стільки нижній край екрана відстає від верхнього
const BLURRED = { filter: 'blur(10px)', opacity: 0 };

const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

const getSeen = refs =>
  refs
    .map(ref => ({ ref, rect: ref.getBoundingClientRect() }))
    .filter(
      ({ ref, rect }) =>
        rect.width > 1 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth &&
        (ref.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true)
    );

// swap міняє тексти; обіцянка виконується, щойно їх замінено
export const swapWithBlur = async (refs, swap) => {
  if (isReduced.matches || document.hidden) {
    swap();
    return;
  }
  const leaving = getSeen(refs).map(({ ref }) =>
    ref.animate([{ filter: 'blur(0)' }, BLURRED], { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' })
  );
  await new Promise(resolve => setTimeout(resolve, OUT_MS));
  swap();
  leaving.forEach(animation => animation.cancel());
  getSeen(refs).forEach(({ ref, rect }) => {
    ref.animate([BLURRED, { filter: 'blur(0)' }], {
      duration: IN_MS,
      delay: (Math.max(0, rect.top) / window.innerHeight) * WAVE_MS,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'backwards',
    });
  });
};
