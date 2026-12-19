// Класичний сайт: блоки м'яко виринають, коли доходять до екрана.
// По черзі («сходинкою») — лише пункти списків; решта з'являється разом.
const STEP_MS = 80; // затримка між сусідніми пунктами
const MAX_DELAY_MS = 240;

const revealRefs = document.querySelectorAll('.js-reveal');

if (revealRefs.length && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('has-reveal');
  const observer = new IntersectionObserver(
    entries => {
      entries
        .filter(({ isIntersecting }) => isIntersecting)
        .forEach(({ target }, _, shown) => {
          // номер серед пунктів того самого списку, що з'являються разом
          const index =
            target.tagName === 'LI'
              ? shown.filter(entry => entry.target.parentElement === target.parentElement).findIndex(entry => entry.target === target)
              : 0;
          target.style.setProperty('--reveal-delay', `${Math.min(index * STEP_MS, MAX_DELAY_MS)}ms`);
          target.classList.add('is-shown');
          observer.unobserve(target);
          // після появи затримка не потрібна (наведення мишею має реагувати одразу)
          setTimeout(() => target.style.removeProperty('--reveal-delay'), 800 + MAX_DELAY_MS);
        });
    },
    { rootMargin: '0px 0px -10% 0px' }
  );
  revealRefs.forEach(ref => observer.observe(ref));
}

// Фото, що вантажаться пізніше, проявляються плавно, а не вистрибують
document.querySelectorAll('.js-fade-image').forEach(imageRef => {
  const show = () => imageRef.classList.add('is-loaded');
  if (imageRef.complete && imageRef.naturalWidth) show();
  else imageRef.addEventListener('load', show, { once: true });
});
