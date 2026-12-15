const mobileMenuRef = document.querySelector('.js-mobile-menu');
const openMenuBtnRef = document.querySelector('.js-open-menu');
const closeMenuBtnRef = document.querySelector('.js-close-menu');

const toggleMenu = () => {
  const isOpen = mobileMenuRef.classList.toggle('is-open');
  document.body.classList.toggle('is-menu-open', isOpen);
};

if (mobileMenuRef && openMenuBtnRef && closeMenuBtnRef) {
  openMenuBtnRef.addEventListener('click', toggleMenu);
  closeMenuBtnRef.addEventListener('click', toggleMenu);
}
