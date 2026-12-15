export const onScrollToElement = elementId => {
  const element = document.getElementById(elementId);
  if (element) {
    const offsetTop = element.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: offsetTop - 60, behavior: 'smooth' });
  }
};
