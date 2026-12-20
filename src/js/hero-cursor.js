import gsap from 'gsap';
import { isReduced } from './journey-state';

// Перший екран: за курсором миші йде тепле світло, ніби лампа в руці. Яскрава серцевина
// тримається майже біля курсора, широке сяйво м'яко наздоганяє. Світло лежить під текстом
// (css/site-hero.css). На дотик не реагує, а без руху миші скрипт не працює.
const heroRef = document.querySelector('.site-hero');
const lights = [
  { ref: document.querySelector('.js-hero-halo'), follow: 0.9 },
  { ref: document.querySelector('.js-hero-spark'), follow: 0.28 },
];

if (heroRef && lights.every(({ ref }) => ref) && !isReduced) {
  const refs = lights.map(({ ref }) => ref);
  gsap.set(refs, { xPercent: -50, yPercent: -50, scale: 0.5, opacity: 0 });
  const moves = lights.map(({ ref, follow }) => ({
    x: gsap.quickTo(ref, 'x', { duration: follow, ease: 'power3.out' }),
    y: gsap.quickTo(ref, 'y', { duration: follow, ease: 'power3.out' }),
  }));
  let isLit = false;

  const toggle = isOn => {
    if (isOn === isLit) return;
    isLit = isOn;
    gsap.to(refs, {
      opacity: isOn ? 1 : 0,
      scale: isOn ? 1 : 0.5,
      duration: isOn ? 0.6 : 0.9,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  };

  heroRef.addEventListener('pointermove', ({ pointerType, clientX, clientY }) => {
    if (pointerType !== 'mouse') return;
    const { left, top } = heroRef.getBoundingClientRect();
    const x = clientX - left;
    const y = clientY - top;
    // щойно зайшли: світло вмикається під курсором, а не летить здалеку
    moves.forEach(move => {
      if (isLit) {
        move.x(x);
        move.y(y);
      } else {
        move.x(x, x);
        move.y(y, y);
      }
    });
    toggle(true);
  });
  heroRef.addEventListener('pointerleave', () => toggle(false));
}
