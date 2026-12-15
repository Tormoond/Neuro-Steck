import { onScrollToElement } from './scroll';

const mobileMenuRef = document.querySelector('.js-mobile-menu');
const linkRefs = document.querySelectorAll('.js-mobile-link, .js-nav-link');

linkRefs.forEach(linkRef => {
  linkRef.addEventListener('click', event => {
    event.preventDefault();
    const elementId = linkRef.getAttribute('href').slice(1);

    if (mobileMenuRef) {
      mobileMenuRef.classList.remove('is-open');
      document.body.classList.remove('is-menu-open');
    }

    onScrollToElement(elementId);
  });
});
