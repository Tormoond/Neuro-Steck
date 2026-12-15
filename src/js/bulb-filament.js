// Нитка розжарювання у кадрі bulb-intro.mp4 (частки ширини/висоти).
// Відео стабілізоване, тому точка не рухається.
export const VIDEO_W = 1920;
export const VIDEO_H = 1080;
export const FILAMENT = [0.7055, 0.541];

// Позиція нитки на екрані (px) з урахуванням object-fit: cover і object-position
export const getFilamentPoint = videoRef => {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const s = Math.max(W / VIDEO_W, H / VIDEO_H);
  const [px, py] = getComputedStyle(videoRef)
    .objectPosition.split(' ')
    .map(v => parseFloat(v) / 100);

  return [
    (W - VIDEO_W * s) * px + FILAMENT[0] * VIDEO_W * s,
    (H - VIDEO_H * s) * py + FILAMENT[1] * VIDEO_H * s,
  ];
};
