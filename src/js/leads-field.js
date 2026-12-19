import { rand } from './journey-state';

// Поле ламп: кожна — група старих лідів. Запалені — ті, хто може повернутися.
// Малюємо на canvas лише тоді, коли щось рухається; у спокої кадрів немає.
const MIN_CELL = 30; // вужчих ламп уже не розгледіти, px
const RATIO = 0.72; // ширина комірки відносно висоти
const IGNITE_STEP = 45; // пауза між сусідніми спалахами, мс
const IGNITE_MAX = 1100; // усі мають загорітися за цей час, мс
const PAD = 28; // запас згори й знизу, щоб сяйво не обрізалось, px
const REACH = 130; // на якій відстані курсор підігріває лампи, px

const GLASS = 'M40 27C39 44 17 56 17 85C17 110 32 127 50 127C68 127 83 110 83 85C83 56 61 44 60 27Z';
const CAP = 'M39 4H61V25H39Z';
const CORD = 'M50 -8V4';
const FILAMENT = 'M43 27L38 78L46 62L50 84L54 62L62 78L57 27';

// Лампа малюється один раз, далі лише копіюється
const createSprite = (height, isLit) => {
  const canvas = document.createElement('canvas');
  const scale = height / 140;
  canvas.width = Math.ceil(100 * scale);
  canvas.height = Math.ceil(140 * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  // на маленьких лампах лінії товщі, щоб не зникали
  const line = Math.max(2, 1.1 / scale);
  const glass = new Path2D(GLASS);
  if (isLit) {
    const light = context.createRadialGradient(50, 76, 4, 50, 80, 52);
    light.addColorStop(0, 'rgb(255 236 196)');
    light.addColorStop(0.4, 'rgb(246 178 84 / 0.85)');
    light.addColorStop(1, 'rgb(196 104 30 / 0.3)');
    context.fillStyle = light;
    context.fill(glass);
  } else {
    context.fillStyle = 'rgb(228 197 138 / 0.035)';
    context.fill(glass);
  }
  context.lineWidth = line;
  context.strokeStyle = isLit ? 'rgb(255 222 164)' : 'rgb(171 150 117 / 0.5)';
  context.stroke(glass);
  context.stroke(new Path2D(CORD));
  context.fillStyle = isLit ? 'rgb(196 140 70)' : 'rgb(110 92 66 / 0.6)';
  context.fill(new Path2D(CAP));
  context.strokeStyle = isLit ? '#fffaf0' : 'rgb(171 150 117 / 0.4)';
  context.lineWidth = isLit ? line * 1.5 : line * 0.8;
  context.stroke(new Path2D(FILAMENT));
  return canvas;
};

const createHalo = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const light = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  light.addColorStop(0, 'rgb(246 170 72 / 0.4)');
  light.addColorStop(0.3, 'rgb(236 140 48 / 0.15)');
  light.addColorStop(1, 'rgb(220 110 30 / 0)');
  context.fillStyle = light;
  context.fillRect(0, 0, 256, 256);
  return canvas;
};

export const createLeadsField = (canvasRef, { isReduced, onCount }) => {
  const context = canvasRef.getContext('2d');
  const halo = createHalo();
  const bulbs = [];
  let density = 0.5; // 0…1: наскільки густе поле
  let leads = Infinity; // ламп не буває більше, ніж лідів
  let rate = 0;
  let isOn = false;
  let width = 0;
  let height = 0;
  let pixel = 1;
  let grid = { cols: 1, rows: 1, cell: 1, left: 0, top: 0 };
  let total = 0;
  let sprites = null;
  let order = [];
  let pointer = null;
  let frame = 0;
  let last = 0;

  // Запалюємо перші за «випадковим» порядком: сусідні значення повзунка не перемішують поле
  const ignite = () => {
    const lit = isOn ? Math.max(1, Math.round((total * rate) / 100)) : 0;
    const now = performance.now();
    const fresh = order.slice(0, lit).filter(index => !bulbs[index].isLit);
    const gap = Math.min(IGNITE_STEP, IGNITE_MAX / Math.max(1, fresh.length));
    fresh.forEach((index, step) => {
      bulbs[index].isLit = true;
      bulbs[index].wakeAt = now + step * gap;
    });
    order.slice(lit).forEach(index => {
      bulbs[index].isLit = false;
    });
  };

  const arrange = () => {
    if (!width || !height) return;
    const inner = height - PAD * 2;
    const most = Math.min(320, (width * inner) / (MIN_CELL ** 2 / RATIO));
    const wanted = Math.min(leads * 0.85, most * (0.4 + 0.6 * density));
    const rows = Math.max(2, Math.round(Math.sqrt((wanted * inner * RATIO) / width)));
    const cell = inner / rows;
    const cols = Math.max(3, Math.floor(width / (cell * RATIO)));
    grid = { cols, rows, cell, left: (width - cols * cell * RATIO) / 2, top: PAD };
    total = cols * rows;
    for (let i = bulbs.length; i < total; i += 1) bulbs.push({ glow: 0, isLit: false, wakeAt: 0, warm: 0, x: null });
    bulbs.length = total;
    order = bulbs.map((_, index) => index).sort((a, b) => rand(a) - rand(b));
    const spriteHeight = Math.ceil(cell * 0.86 * pixel);
    sprites = { off: createSprite(spriteHeight, false), lit: createSprite(spriteHeight, true) };
    onCount(total);
  };

  const draw = now => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let isMoving = false;
    context.setTransform(pixel, 0, 0, pixel, 0, 0);
    context.clearRect(0, 0, width, height);
    const bulbHeight = grid.cell * 0.86;
    const bulbWidth = (bulbHeight * 100) / 140;
    const ease = rateOf => (isReduced ? 1 : 1 - Math.exp(-dt * rateOf));

    bulbs.forEach((bulb, index) => {
      const col = index % grid.cols;
      const row = Math.floor(index / grid.cols);
      const x = grid.left + (col + 0.5) * grid.cell * RATIO;
      // сусідні стовпчики висять на різній висоті
      const y = grid.top + (row + 0.5) * grid.cell + (col % 2 ? 1 : -1) * grid.cell * 0.06;
      if (bulb.x === null) Object.assign(bulb, { x, y });
      bulb.x += (x - bulb.x) * ease(9);
      bulb.y += (y - bulb.y) * ease(9);

      const goal = bulb.isLit && (isReduced || now >= bulb.wakeAt) ? 1 : 0;
      bulb.glow += (goal - bulb.glow) * ease(goal ? 5 : 9);
      const near = pointer ? Math.max(0, 1 - Math.hypot(pointer.x - bulb.x, pointer.y - bulb.y) / REACH) : 0;
      bulb.warm += (near * 0.45 - bulb.warm) * ease(8);

      if (
        Math.abs(goal - bulb.glow) > 0.004 ||
        (bulb.isLit && !goal) ||
        Math.abs(near * 0.45 - bulb.warm) > 0.004 ||
        Math.abs(x - bulb.x) + Math.abs(y - bulb.y) > 0.3
      ) {
        isMoving = true;
      }
      // нитка розгоряється нерівно, як справжня
      const flicker = goal && bulb.glow < 0.9 && !isReduced ? 0.7 + 0.3 * Math.sin(now / 24 + index) : 1;
      bulb.power = Math.max(bulb.glow * flicker, bulb.warm);
      context.globalAlpha = 1 - bulb.power * 0.8;
      context.drawImage(sprites.off, bulb.x - bulbWidth / 2, bulb.y - bulbHeight / 2, bulbWidth, bulbHeight);
    });

    // світло лягає й на згаслих сусідів
    context.globalCompositeOperation = 'lighter';
    const haloSize = Math.max(170, grid.cell * 3.4);
    bulbs.forEach(({ x, y, power }) => {
      if (power < 0.02) return;
      context.globalAlpha = power;
      context.drawImage(halo, x - haloSize / 2, y - haloSize / 2 + bulbHeight * 0.06, haloSize, haloSize);
    });
    context.globalCompositeOperation = 'source-over';
    bulbs.forEach(({ x, y, power }) => {
      if (power < 0.02) return;
      context.globalAlpha = power;
      context.drawImage(sprites.lit, x - bulbWidth / 2, y - bulbHeight / 2, bulbWidth, bulbHeight);
    });
    context.globalAlpha = 1;
    frame = isMoving ? requestAnimationFrame(draw) : 0;
  };

  const wake = () => {
    if (frame || !total) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  };

  new ResizeObserver(([{ contentRect }]) => {
    if (!contentRect.width || (contentRect.width === width && contentRect.height === height)) return;
    ({ width, height } = contentRect);
    pixel = Math.min(2, window.devicePixelRatio || 1);
    canvasRef.width = Math.round(width * pixel);
    canvasRef.height = Math.round(height * pixel);
    arrange();
    bulbs.forEach(bulb => {
      bulb.x = null;
    });
    ignite();
    // новий розмір очищає полотно — малюємо одразу
    cancelAnimationFrame(frame);
    last = performance.now();
    draw(last);
  }).observe(canvasRef);

  if (window.matchMedia('(hover: hover)').matches && !isReduced) {
    canvasRef.addEventListener('pointermove', ({ offsetX, offsetY }) => {
      pointer = { x: offsetX, y: offsetY };
      wake();
    });
    canvasRef.addEventListener('pointerleave', () => {
      pointer = null;
      wake();
    });
  }

  return {
    set(next) {
      if (next.density !== density) {
        ({ density, leads } = next);
        arrange();
      }
      rate = next.rate;
      if (total) ignite();
      wake();
    },
    switchOn() {
      isOn = true;
      if (total) ignite();
      wake();
    },
  };
};
