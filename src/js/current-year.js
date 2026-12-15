const yearRef = document.querySelector('.js-current-year');

if (yearRef) {
  yearRef.textContent = new Date().getFullYear();
}
