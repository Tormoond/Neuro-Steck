const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const onScrollToElement = elementId => {
  const element = document.getElementById(elementId);
  if (element) {
    const offsetTop = element.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: offsetTop + 1, behavior: isReduced ? 'auto' : 'smooth' });
  }
};
