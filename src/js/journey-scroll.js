import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { STAGES, STATIONS, state } from './journey-state';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

// Один таймлайн на всю сторінку. Час таймлайна = прокрутка у vh,
// тому кожне число нижче читається як «на якому vh скролу це стається».
const journeyRef = document.querySelector('.js-journey');
const runRef = document.querySelector('.js-run-place'); // кнопка першого екрана гасне за прокруткою

if (journeyRef && !document.documentElement.classList.contains('is-static')) {
  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: journeyRef, start: 'top top', end: 'bottom bottom', scrub: 1.1 },
  });
  const to = (values, start, end, ease = 'none') =>
    timeline.to(state, { ...values, duration: end - start, ease }, start);

  // Кінокадри польоту: від тьмяної лампи до нейронів
  to({ film: 0.53 }, 0, 120);
  to({ film: 1 }, 120, 292);

  // 1. Наближення, нитка розжарюється
  to({ u: 1 }, 0, 120, 'sine.in');
  to({ heat: 0.4 }, 15, 90, 'power1.in');
  to({ heat: 1 }, 90, 170, 'power1.out');
  // 2. Світіння й іскри, камера впритул до скла
  to({ sparks: 1 }, 115, 175);
  to({ u: 2 }, 120, 205);
  // 3. Крізь скло і нитку всередину
  to({ warp: 1 }, 190, 222, 'power2.in');
  to({ u: 3 }, 205, 245);
  to({ warp: 0 }, 222, 268, 'power2.out');
  to({ sparks: 0 }, 235, 265);
  to({ inside: 1 }, 238, 292);
  to({ u: 4 }, 245, 290);

  // 4. Від станції до станції: біля кожної камера майже зупиняється
  let sectionStart = STAGES.home;
  let previousEnd = 290;
  Object.entries(STATIONS).forEach(([name, station]) => {
    const dwell = STAGES[name] - 100;
    const ease = name === 'vision' ? 'sine.out' : 'sine.inOut';
    to({ u: station - 0.05 }, previousEnd, sectionStart, ease);
    to({ u: station + 0.05 }, sectionStart, sectionStart + dwell);
    previousEnd = sectionStart + dwell;
    sectionStart += STAGES[name];
  });

  if (runRef) {
    gsap.to(runRef, {
      autoAlpha: 0,
      scrollTrigger: { start: 10, end: () => window.innerHeight * 0.3, scrub: true },
    });
  }
}
