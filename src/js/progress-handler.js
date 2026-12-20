import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Нитка прогресу: поки екран стоїть, світло закінчується рівно в його крапці,
// а до наступної біжить лише під час переходу між екранами
const progressRef = document.querySelector('.js-progress');
const lightRef = document.querySelector('.js-progress-light');

if (progressRef && lightRef) {
  const linkRefs = [...progressRef.querySelectorAll('a')];
  const sectionRefs = linkRefs.map(linkRef => document.getElementById(linkRef.hash.slice(1)));

  const onScroll = () => {
    const { innerHeight } = window;
    const rects = sectionRefs.map(sectionRef => sectionRef.getBoundingClientRect());
    // крапка загоряється, щойно екран зайняв половину вікна
    const active = Math.max(0, rects.filter(({ top }) => top <= innerHeight / 2).length - 1);
    // останній екран, до якого вже доїхали (2 px — округлення прокрутки)
    const reached = Math.max(0, rects.filter(({ top }) => top <= 2).length - 1);
    const next = rects[reached + 1];
    let part = 0;
    if (next) {
      // перехід починається, коли екран відпускає; перший — політ крізь лампу — одразу
      const leave = reached === 0 ? rects[0].top : rects[reached].bottom - innerHeight;
      part = gsap.utils.clamp(0, 1, -leave / (next.top - leave));
    }
    gsap.set(lightRef, { scaleY: (reached + part) / (linkRefs.length - 1) });
    linkRefs.forEach((linkRef, i) => {
      linkRef.classList.toggle('is-active', i === active);
      if (i === active) linkRef.setAttribute('aria-current', 'true');
      else linkRef.removeAttribute('aria-current');
    });
  };

  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: onScroll, onRefresh: onScroll });
}
