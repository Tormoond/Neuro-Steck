// Іскри навколо блискавки в логотипі. Рух — у css/header.css, тут лише
// випадкові напрямки, які змінюються щоразу, коли іскра гасне.
const SPARKS = 16;

const boltRef = document.querySelector('.js-logo-bolt');

const aim = sparkRef => {
  const angle = Math.random() * Math.PI * 2;
  const distance = 16 + Math.random() * 30;
  sparkRef.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
  sparkRef.style.setProperty('--y', `${Math.sin(angle) * distance}px`);
  sparkRef.style.setProperty('--angle', `${angle}rad`);
  sparkRef.style.setProperty('--length', `${3 + Math.random() * 6}px`);
};

if (boltRef) {
  for (let i = 0; i < SPARKS; i += 1) {
    const sparkRef = document.createElement('span');
    sparkRef.className = 'logo-spark';
    sparkRef.style.setProperty('--delay', `${Math.random() * 700}ms`);
    sparkRef.style.setProperty('--time', `${420 + Math.random() * 420}ms`);
    aim(sparkRef);
    sparkRef.addEventListener('animationiteration', () => aim(sparkRef));
    boltRef.append(sparkRef);
  }
}
