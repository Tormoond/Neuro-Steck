import { scrollToY } from './smooth-scroll';

// Переліт до розділу за посиланням меню
export const onScrollToElement = elementId => {
  const element = document.getElementById(elementId);
  // секція схована (подорож вимкнена) — на самий верх
  if (!element || !element.getClientRects().length) {
    scrollToY(0);
    return;
  }
  scrollToY(element.getBoundingClientRect().top + window.scrollY + 1);
};
