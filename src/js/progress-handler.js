import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Нитка прогресу: світло доходить до точки поточної секції
const progressRef = document.querySelector('.js-progress');
const lightRef = document.querySelector('.js-progress-light');

if (progressRef && lightRef) {
  const linkRefs = [...progressRef.querySelectorAll('a')];
  const sectionRefs = linkRefs.map(linkRef => document.getElementById(linkRef.hash.slice(1)));

  const onScroll = () => {
    const middle = window.innerHeight / 2;
    const tops = sectionRefs.map(sectionRef => sectionRef.getBoundingClientRect().top);
    const active = Math.max(0, tops.filter(top => top <= middle).length - 1);
    const next = tops[active + 1];
    const part =
      next === undefined ? 0 : gsap.utils.clamp(0, 1, (middle - tops[active]) / (next - tops[active]));
    gsap.set(lightRef, { scaleY: (active + part) / (linkRefs.length - 1) });
    linkRefs.forEach((linkRef, i) => {
      linkRef.classList.toggle('is-active', i === active);
      if (i === active) linkRef.setAttribute('aria-current', 'true');
      else linkRef.removeAttribute('aria-current');
    });
  };

  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: onScroll, onRefresh: onScroll });
}
