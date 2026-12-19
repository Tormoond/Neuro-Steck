import gsap from 'gsap';
import { state } from './journey-state';

// Меню праворуч: при наведенні (або з клавіатури) темна коробка розкривається,
// а сторінка за нею розмивається й темнішає. Мови мають власну вузьку смужку
// під кодом мови: вона виїжджає окремо, без розмиття сторінки.
const CLOSE_DELAY = 160;

const boxRef = document.querySelector('.js-nav-box');
const dropRef = document.querySelector('.js-nav-drop');
const stripRef = document.querySelector('.js-nav-strip');
const triggerRefs = [...document.querySelectorAll('.js-nav-trigger')];
const submenuRefs = [...document.querySelectorAll('.js-nav-submenu')];

if (boxRef && dropRef) {
  let closeTimer = 0;
  let current = '';

  const render = id => {
    clearTimeout(closeTimer);
    if (id === current) return;
    current = id;
    triggerRefs.forEach(triggerRef => {
      triggerRef.setAttribute('aria-expanded', String(triggerRef.getAttribute('aria-controls') === id));
    });
    submenuRefs.forEach(submenuRef => submenuRef.classList.toggle('is-active', submenuRef.id === id));
    const activeRef = submenuRefs.find(submenuRef => submenuRef.id === id);
    const isWide = Boolean(activeRef) && dropRef.contains(activeRef);
    const isStrip = Boolean(activeRef) && !isWide;
    dropRef.style.height = isWide ? `${activeRef.offsetHeight}px` : '0px';
    stripRef.style.height = isStrip ? `${activeRef.offsetHeight}px` : '0px';
    boxRef.classList.toggle('is-open', isWide);
    document.body.classList.toggle('is-nav-open', isWide);
    gsap.to(state, { menu: isWide ? 1 : 0, duration: 0.5, ease: 'power2.out', overwrite: 'auto' });
  };
  const close = () => render('');

  triggerRefs.forEach(triggerRef => {
    const id = triggerRef.getAttribute('aria-controls');
    triggerRef.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') render(id);
    });
    triggerRef.addEventListener('click', event => {
      // мишею меню вже відкрите наведенням; дотик і клавіатура — перемикають
      const isMouse = event.detail > 0 && event.pointerType === 'mouse';
      render(!isMouse && current === id ? '' : id);
    });
  });

  boxRef.querySelector('.js-nav-contact').addEventListener('pointerenter', close);
  boxRef.addEventListener('pointerenter', () => clearTimeout(closeTimer));
  boxRef.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    closeTimer = setTimeout(close, CLOSE_DELAY);
  });
  boxRef.addEventListener('focusout', event => {
    if (event.relatedTarget && !boxRef.contains(event.relatedTarget)) close();
  });
  boxRef.addEventListener('click', event => {
    if (event.target.closest('a, .js-lang')) close();
  });
  document.addEventListener('pointerdown', event => {
    if (!boxRef.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !current) return;
    const triggerRef = triggerRefs.find(ref => ref.getAttribute('aria-controls') === current);
    if (document.activeElement.closest('.js-nav-submenu')) triggerRef.focus();
    close();
  });
}
