// Пункт меню Services підсвічує свій рядок у розділі послуг
const linkRefs = document.querySelectorAll('.js-service-link');
const itemRefs = document.querySelectorAll('.js-service-item');

linkRefs.forEach(linkRef => {
  linkRef.addEventListener('click', () => {
    itemRefs.forEach(itemRef => {
      itemRef.classList.toggle('is-picked', itemRef.dataset.service === linkRef.dataset.service);
    });
  });
});
