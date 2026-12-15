import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  WebGLRenderer,
} from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import titleFontData from '../fonts/typeface/schibsted-grotesk-800.typeface.json';
import taglineFontData from '../fonts/typeface/newsreader-italic.typeface.json';
import { FILAMENT, VIDEO_W, VIDEO_H, getFilamentPoint } from './bulb-filament';

// Назва фірми великими 3D-літерами з'являється зліва по одній літері,
// під нею — речення. Літери освітлює сама лампа з відео: яскравість
// світла береться з пікселів відео навколо нитки розжарювання.

const TITLE = 'NEURO-STECK';
const TITLE_BREAK = 6; // на портретних екранах: "NEURO-" / "STECK"
const TITLE_LINE_HEIGHT = 1.2;
const TAGLINE = 'The future is here.';

// Таймлайн у секундах відео (лампа загоряється приблизно на 2-й секунді)
const TITLE_START = 1.8;
const TITLE_STAGGER = 0.16;
const TITLE_DUR = 1.15;
const TAG_START = TITLE_START + TITLE.length * TITLE_STAGGER + 0.45;
const TAG_STAGGER = 0.045;
const TAG_DUR = 0.95;

const FOV = 32;
const CAM_Z = 14;

const introRef = document.querySelector('.js-intro');
const videoRef = document.querySelector('.js-intro-video');
const canvasRef = document.querySelector('.js-intro-canvas');

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp01 = v => Math.min(1, Math.max(0, v));
const easeOutCubic = p => 1 - Math.pow(1 - p, 3);
const easeOutBack = p => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};
const smoothstep = (a, b, v) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

const createMaterials = ({ front, side, emissive }) => [
  new MeshStandardMaterial({
    color: front,
    roughness: 0.42,
    metalness: 0.05,
    emissive,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0,
  }),
  new MeshStandardMaterial({
    color: side,
    roughness: 0.3,
    metalness: 0.35,
    emissive,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0,
  }),
];

// Створює по мешу на кожен символ; геометрія центрована, щоб літера
// оберталась навколо свого центру.
const createLetters = (font, text, geometryOptions, materialOptions) => {
  const scale = 1 / font.data.resolution;
  const letters = [];

  [...text].forEach(char => {
    const glyph = font.data.glyphs[char] || font.data.glyphs['?'];
    const advance = glyph.ha * scale;

    if (char === ' ') {
      letters.push({ char, advance, mesh: null });
      return;
    }

    const geometry = new TextGeometry(char, { font, size: 1, ...geometryOptions });
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const cx = (box.max.x + box.min.x) / 2;
    const cy = (box.max.y + box.min.y) / 2;
    const cz = (box.max.z + box.min.z) / 2;
    geometry.translate(-cx, -cy, -cz);

    const mesh = new Mesh(geometry, createMaterials(materialOptions));
    mesh.visible = false;
    letters.push({ char, advance, mesh, cx, cy, top: box.max.y, baseX: 0, baseY: 0 });
  });

  return letters;
};

// Розкладає літери по рядках у локальних одиницях групи; повертає ширину найдовшого рядка
const arrangeLetters = (letters, breakAt, lineHeight, tracking) => {
  let pen = 0;
  let line = 0;
  let maxWidth = 0;

  letters.forEach((letter, i) => {
    if (breakAt && i === breakAt) {
      pen = 0;
      line += 1;
    }
    if (letter.mesh) {
      letter.baseX = pen + letter.cx;
      letter.baseY = letter.cy - line * lineHeight;
    }
    pen += letter.advance + tracking;
    maxWidth = Math.max(maxWidth, pen - tracking);
  });

  return maxWidth;
};

const initIntroTitle = () => {
  const renderer = new WebGLRenderer({ canvas: canvasRef, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);

  // Світло лампи + м'яке фронтальне заповнення
  const ambient = new AmbientLight(0xfff1dc, 0.1);
  const bulbLight = new PointLight(0xffc982, 0, 0, 1);
  const fillLight = new DirectionalLight(0xffe2b8, 0);
  scene.add(ambient, bulbLight, fillLight, fillLight.target);

  const titleFont = new Font(titleFontData);
  const taglineFont = new Font(taglineFontData);

  const titleLetters = createLetters(
    titleFont,
    TITLE,
    { depth: 0.26, curveSegments: 10, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.018, bevelSegments: 3 },
    { front: 0xf6eee0, side: 0xb8782c, emissive: 0xffb45a }
  );
  const taglineLetters = createLetters(
    taglineFont,
    TAGLINE,
    { depth: 0.05, curveSegments: 10, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 },
    { front: 0xfbecce, side: 0xa97c3e, emissive: 0xffd596 }
  );

  const titleGroup = new Group();
  const taglineGroup = new Group();
  titleLetters.forEach(l => l.mesh && titleGroup.add(l.mesh));
  taglineLetters.forEach(l => l.mesh && taglineGroup.add(l.mesh));
  scene.add(titleGroup, taglineGroup);

  // Висота великої літери у локальних одиницях (для вертикального вирівнювання)
  const titleCap = titleLetters.find(l => l.char === 'N').top;
  const taglineCap = taglineLetters.find(l => l.char === 'T').top;

  // Семплінг яскравості лампи прямо з відео
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 16;
  sampleCanvas.height = 16;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  let glow = 0;

  const sampleBulb = () => {
    if (videoRef.readyState < 2) return 0;
    const [fx, fy] = FILAMENT;
    const vw = videoRef.videoWidth || VIDEO_W;
    const vh = videoRef.videoHeight || VIDEO_H;
    const size = vh * 0.16;
    try {
      sampleCtx.drawImage(videoRef, fx * vw - size / 2, fy * vh - size / 2, size, size, 0, 0, 16, 16);
      const { data } = sampleCtx.getImageData(0, 0, 16, 16);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += Math.max(data[i], data[i + 1], data[i + 2]);
      }
      return sum / (data.length / 4) / 255;
    } catch {
      return Math.min(1, videoRef.currentTime / 3);
    }
  };

  // Дрібний пил, що мерехтить у світлі лампи
  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 32;
  dotCanvas.height = 32;
  const dotCtx = dotCanvas.getContext('2d');
  const gradient = dotCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  dotCtx.fillStyle = gradient;
  dotCtx.fillRect(0, 0, 32, 32);

  const dustPositions = Array.from({ length: 150 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const radius = 1 + Math.random() * 3.6;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, (Math.random() - 0.5) * 5];
  }).flat();
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new Float32BufferAttribute(dustPositions, 3));
  const dustMaterial = new PointsMaterial({
    color: 0xffd28a,
    size: 0.06,
    map: new CanvasTexture(dotCanvas),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const dust = new Points(dustGeometry, dustMaterial);
  scene.add(dust);

  let worldPerPx = 1;

  const toWorld = (x, y) => [(x - window.innerWidth / 2) * worldPerPx, (window.innerHeight / 2 - y) * worldPerPx];

  const layout = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    worldPerPx = (2 * CAM_Z * Math.tan(MathUtils.degToRad(FOV / 2))) / H;

    const portrait = W / H < 0.9;
    const [bulbX] = getFilamentPoint(videoRef);
    const left = Math.max(20, W * 0.06);

    const titleWidth = arrangeLetters(titleLetters, portrait ? TITLE_BREAK : 0, TITLE_LINE_HEIGHT, -0.01);
    const taglineWidth = arrangeLetters(taglineLetters, 0, 1, 0);

    // ширина назви: зліва від лампи, не заходячи на неї
    const targetWidth = portrait ? W * 0.68 : Math.min(W * 0.56, bulbX - W * 0.16 - left);
    const pxPerUnit = targetWidth / titleWidth;
    const capPx = titleCap * pxPerUnit;
    const lines = portrait ? 2 : 1;

    const tagPxPerUnit = Math.min(Math.max(pxPerUnit * 0.34, 20), 52, (targetWidth * 0.95) / taglineWidth);
    const tagCapPx = taglineCap * tagPxPerUnit;
    const tagGap = Math.max(capPx * (portrait ? 0.45 : 0.8), 16);
    const blockHeight = capPx + (lines - 1) * TITLE_LINE_HEIGHT * pxPerUnit + tagGap + tagCapPx;

    // назва + речення: по центру лівої частини (або під лампою на портретних екранах)
    const top = portrait ? H * 0.75 : H * 0.47 - blockHeight / 2;
    const titleBaseline = top + capPx;
    const tagBaseline = titleBaseline + (lines - 1) * TITLE_LINE_HEIGHT * pxPerUnit + tagGap + tagCapPx;

    const [tx, ty] = toWorld(left, titleBaseline);
    titleGroup.position.set(tx, ty, 0);
    titleGroup.scale.setScalar(pxPerUnit * worldPerPx);

    const [gx, gy] = toWorld(left + pxPerUnit * 0.04, tagBaseline);
    taglineGroup.position.set(gx, gy, 0);
    taglineGroup.scale.setScalar(tagPxPerUnit * worldPerPx);

    fillLight.target.position.set(tx, ty, 0);
  };

  const animateLetters = (letters, t, start, stagger, duration, from) => {
    let index = 0;
    letters.forEach(letter => {
      if (!letter.mesh) {
        index += 1;
        return;
      }
      const p = clamp01((t - (start + index * stagger)) / duration);
      index += 1;
      const { mesh } = letter;
      mesh.visible = p > 0;
      if (!mesh.visible) return;

      const e = easeOutCubic(p);
      const k = 1 - e;
      mesh.position.set(letter.baseX + from.x * k, letter.baseY + from.y * k, from.z * k);
      mesh.rotation.set(from.rx * k, from.ry * k, from.rz * k);
      mesh.scale.setScalar(0.6 + 0.4 * easeOutBack(p));

      const opacity = clamp01(p * 2.2);
      mesh.material.forEach(m => {
        m.opacity = opacity;
        m.transparent = opacity < 1;
      });
    });
  };

  const setGlow = (letters, base, gain) => {
    letters.forEach(({ mesh }) => {
      if (!mesh) return;
      mesh.material[0].emissiveIntensity = base + gain * glow;
      mesh.material[1].emissiveIntensity = (base + gain * glow) * 0.6;
    });
  };

  let frameId = 0;
  let diveStart = 0;
  let diveDuration = 1;

  const render = () => {
    frameId = requestAnimationFrame(render);
    const t = reduce ? 99 : videoRef.currentTime;

    if (!diveStart) {
      // плавне слідування за реальною яскравістю лампи
      const raw = smoothstep(0.12, 0.9, sampleBulb());
      glow += (raw - glow) * 0.12;

      animateLetters(titleLetters, t, TITLE_START, TITLE_STAGGER, TITLE_DUR, {
        x: 0.6,
        y: -0.35,
        z: -5,
        rx: 0.9,
        ry: -1.3,
        rz: 0.12,
      });
      animateLetters(taglineLetters, t, TAG_START, TAG_STAGGER, TAG_DUR, {
        x: 0,
        y: -0.55,
        z: -1.2,
        rx: -1.4,
        ry: 0,
        rz: 0,
      });
    } else {
      // камера їде на лампу — назва пролітає повз глядача
      const p = clamp01((performance.now() - diveStart) / (diveDuration * 0.6));
      const z = p * p * CAM_Z;
      titleGroup.position.z = z;
      taglineGroup.position.z = z;
      [...titleLetters, ...taglineLetters].forEach(({ mesh }) => {
        if (!mesh) return;
        mesh.material.forEach(m => {
          m.transparent = true;
          m.opacity = Math.min(m.opacity, 1 - smoothstep(0.35, 1, p));
        });
      });
      dust.position.z = z;
      dustMaterial.opacity = 0.7 * (1 - p);
    }

    const [bx, by] = getFilamentPoint(videoRef);
    const [wx, wy] = toWorld(bx, by);
    dust.position.x = wx;
    dust.position.y = wy;
    dust.rotation.z = performance.now() * 0.00003;
    dust.rotation.y = Math.sin(performance.now() * 0.0002) * 0.25;
    if (!diveStart) dustMaterial.opacity = 0.7 * glow;
    bulbLight.position.set(wx, wy, 3);
    bulbLight.intensity = 26 * glow;
    fillLight.position.set(wx, wy, 12);
    fillLight.intensity = 0.15 + 1.5 * glow;
    ambient.intensity = 0.12 + 0.25 * glow;
    setGlow(titleLetters, 0.04, 0.2);
    setGlow(taglineLetters, 0.12, 0.45);

    canvasRef.style.filter = diveStart ? '' : `drop-shadow(0 0 ${Math.round(4 + 22 * glow)}px rgb(255 180 90 / ${(0.12 + 0.3 * glow).toFixed(3)}))`;

    renderer.render(scene, camera);
  };

  const dispose = () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener('resize', layout);
    scene.traverse(obj => {
      if (obj.isMesh) {
        obj.geometry.dispose();
        obj.material.forEach(m => m.dispose());
      }
    });
    dustGeometry.dispose();
    dustMaterial.map.dispose();
    dustMaterial.dispose();
    renderer.dispose();
  };

  layout();
  window.addEventListener('resize', layout);
  render();

  // під час наїзду літери летять повз камеру, на старті мережі — звільняємо WebGL
  document.addEventListener('intro:dive', event => {
    diveStart = performance.now();
    diveDuration = event.detail.duration;
  });
  document.addEventListener('network:start', dispose, { once: true });
};

if (introRef && videoRef && canvasRef) {
  try {
    initIntroTitle();
  } catch (error) {
    // без WebGL інтро все одно працює — просто без 3D-назви
    console.warn('Intro 3D title disabled:', error);
  }
}
