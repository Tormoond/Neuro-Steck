// Зупинки подорожі: початок кожного екрана й початок класичного сайту.
// Ними користуються колесо миші (js/smooth-scroll.js) і свайп (js/touch-glide.js).
export const STOP_GAP = 6; // настільки близько до зупинки — вже на місці, px
export const FLIGHT_MS = 4600; // політ крізь лампу, від першого екрана до першої історії

const journeyRef = document.querySelector('.js-journey');
const siteRef = document.querySelector('.js-site');
const stageRefs = journeyRef ? [...journeyRef.querySelectorAll('.stage')] : [];

// Порожній список — подорож вимкнена
export const getStops = () => {
  if (!stageRefs.length || !journeyRef.getClientRects().length) return [];
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return [...stageRefs, siteRef].filter(Boolean).map(ref => Math.min(max, ref.getBoundingClientRect().top + window.scrollY));
};
