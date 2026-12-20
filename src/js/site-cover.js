// Перший екран сайту закріплений, а калькулятор наїжджає на нього (css/site-hero.css).
const coverRef = document.querySelector('.site-cover');
const heroRef = document.querySelector('.site-hero');

if (coverRef && heroRef) {
  // Вміст вищий за екран (телефон горизонтально, великий шрифт): закріплюємо, лише коли видно низ
  const measure = () => {
    heroRef.style.setProperty('--hero-top', `${Math.min(0, window.innerHeight - heroRef.offsetHeight)}px`);
  };
  measure();
  window.addEventListener('resize', measure);
  new ResizeObserver(measure).observe(heroRef);

  // Клавіша Tab повернулась на кнопку, яку вже накрило, — показуємо її
  heroRef.addEventListener('focusin', ({ target }) => {
    const nextTop = heroRef.nextElementSibling.getBoundingClientRect().top;
    if (target.matches(':focus-visible') && target.getBoundingClientRect().bottom > nextTop) {
      coverRef.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  });
}
