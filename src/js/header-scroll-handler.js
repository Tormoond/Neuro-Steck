const headerRef = document.querySelector('.js-header');

if (headerRef) {
  const onScroll = () => {
    headerRef.classList.toggle('is-scrolled', window.scrollY > 50);
  };

  window.addEventListener('scroll', onScroll);
  onScroll();
}
