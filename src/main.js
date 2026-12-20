import { isReduced } from './js/journey-state';

// Loading screen first: it counts the real loading of the 3D scene
import './js/hero-loader';

// Language: must run before the titles are split into letters
import './js/language';

// Navigation
import './js/logo-sparks';
import './js/nav-dropdown';
import './js/nav-pulse';
import './js/service-highlight';
import './js/open-close-mobile-menu';

// Intro switch and the classic site after the journey
import './js/intro-toggle';
import './js/site-reveal';
import './js/site-cover';
import './js/hero-cursor';
import './js/site-parallax';
import './js/site-assembly';
import './js/leads-estimate';
import './js/work-carousel';
import './js/work-case';
import './js/site-reviews';
import './js/run-button';

// Smooth wheel scrolling and section links
import './js/smooth-scroll';

// Utilities
import './js/current-year';

// Scroll handlers
import './js/mobile-menu-handler';

if (isReduced) document.documentElement.classList.add('is-static', 'no-webgl');

// 3D world and scroll animation start only after the first paint,
// so that the header and text never wait for the graphics card
requestAnimationFrame(() => setTimeout(() => import('./js/journey')));
