import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape } from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import titleFontData from '../fonts/typeface/schibsted-grotesk-800.typeface.json';
import taglineFontData from '../fonts/typeface/newsreader-italic.typeface.json';
import { clamp01, smooth } from './journey-state';
import { onLanguageChange, translate } from './language';

// 3D-назва, що стоїть поруч із лампою і освітлюється нею.
const BOLT = '⚡'; // стоїть замість літери S
const BOLT_SCALE = 1.24; // блискавка трохи вища за літери
const TITLE = `NEURO-${BOLT}TECK`;
const TITLE_BREAK = 6; // на портретних екранах: "NEURO-" / "STECK"
const LINE_HEIGHT = 1.2;
let taglineFont = taglineFontData;

// Підпис може мати виділене слово: '<em>IT</em> started…' → текст і номери золотих літер
const readTagline = () => {
  const [before, accent, after] = translate('tagline').split(/<\/?em>/);
  return { text: before + (accent ?? '') + (after ?? ''), from: before.length, to: before.length + (accent ?? '').length };
};

// Кирилицю й чеські літери для 3D-підпису завантажуємо, лише коли вибрали таку мову
const ensureGlyphs = async text => {
  if ([...text].every(char => taglineFont.glyphs[char])) return;
  try {
    const { default: extra } = /[\u0400-\u04ff]/.test(text)
      ? await import('../fonts/typeface/source-serif-italic-cyrillic.typeface.json')
      : await import('../fonts/typeface/newsreader-italic-czech.typeface.json');
    taglineFont = { ...taglineFontData, glyphs: { ...extra.glyphs, ...taglineFontData.glyphs } };
  } catch (error) {
    console.warn('Tagline letters not loaded:', error);
  }
};

const LETTER_TIME = 1.3; // скільки летить одна літера, с
const TAGLINE_STAGGER = 0.03; // пауза між літерами підпису, с
const BOLT_GLOW = 1.5; // стале світіння блискавки в назві (як у літер без розжарення × 3)

// Контур блискавки (той самий, що icon-bolt), висота 20
const BOLT_POINTS = [
  [9.4, 20],
  [0, 8.1],
  [5.3, 8.1],
  [2.6, 0],
  [13, 12.3],
  [7.5, 12.3],
];
const createBoltShape = height => {
  const shape = new Shape();
  BOLT_POINTS.forEach(([x, y], i) => {
    shape[i ? 'lineTo' : 'moveTo']((x / 20) * height, (y / 20) * height);
  });
  shape.closePath();
  return shape;
};

const createLetters = (text, fontData, depth, bevel, frontColor, detail, accent = { from: 0, to: 0 }) => {
  const font = new Font(fontData);
  const capHeight = Math.max(...font.generateShapes('E', 1)[0].getPoints().map(p => p.y));
  const shapes = new Map(); // однакові літери ділять одну геометрію
  const createShape = char => {
    const isBolt = char === BOLT;
    const extrude = {
      depth,
      curveSegments: detail.curve,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.6,
      bevelSegments: detail.bevel,
    };
    const geometry = isBolt
      ? new ExtrudeGeometry(createBoltShape(capHeight * BOLT_SCALE), extrude)
      : new TextGeometry(char, { font, size: 1, ...extrude });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const cx = (max.x + min.x) / 2;
    const cy = isBolt ? capHeight / 2 : (max.y + min.y) / 2;
    const cap = max.y; // translate нижче змінює boundingBox
    geometry.translate(-cx, -(max.y + min.y) / 2, -depth / 2);
    return { geometry, cx, cy, cap };
  };

  return [...text].map((char, index) => {
    const isBolt = char === BOLT;
    const isGold = isBolt || (index >= accent.from && index < accent.to);
    const glyph = fontData.glyphs[char];
    const advance = isBolt ? capHeight * 0.84 : (glyph || fontData.glyphs[' ']).ha / fontData.resolution;
    if (char === ' ' || (!glyph && !isBolt)) return { advance };
    if (!shapes.has(char)) shapes.set(char, createShape(char));
    const { geometry, cx, cy, cap } = shapes.get(char);
    const front = new MeshStandardMaterial({
      color: isGold ? 0xffc14d : frontColor,
      roughness: 0.45,
      metalness: 0.1,
      emissive: isGold ? 0xffa726 : 0xffdcae,
      transparent: true,
    });
    const side = new MeshStandardMaterial({
      color: 0xb8782c,
      roughness: 0.3,
      metalness: 0.7,
      emissive: 0x7a3c08,
      transparent: true,
    });
    return { advance, cx, cy, cap, glow: isBolt ? 3 : 1, mesh: new Mesh(geometry, [front, side]), x: 0, y: 0 };
  });
};

// Розставляє літери в рядок (або два) і повертає ширину
const arrange = (letters, breakAt, isCentered) => {
  let pen = 0;
  let line = 0;
  const lineWidths = [];
  letters.forEach((letter, i) => {
    if (breakAt && i === breakAt) {
      pen = 0;
      line += 1;
    }
    letter.x = pen + (letter.cx || 0);
    letter.y = (letter.cy || 0) - line * LINE_HEIGHT;
    pen += letter.advance;
    letter.line = line;
    lineWidths[line] = pen;
  });
  const width = Math.max(...lineWidths);
  if (isCentered) {
    letters.forEach(letter => {
      letter.x += (width - lineWidths[letter.line]) / 2;
    });
  }
  return width;
};

export const createTitle = async () => {
  await ensureGlyphs(readTagline().text);
  const group = new Group();
  const title = createLetters(TITLE, titleFontData, 0.28, 0.03, 0xf6eee0, { curve: 10, bevel: 3 });
  const createTagline = () => {
    const { text, ...accent } = readTagline();
    return createLetters(text, taglineFont, 0.05, 0.008, 0xfbecce, { curve: 6, bevel: 1 }, accent);
  };
  let tagline = createTagline();
  let taglineStart = 1.9;
  let now = 0;
  let frame = null;
  const titleGroup = new Group();
  const taglineGroup = new Group();
  title.forEach(l => l.mesh && titleGroup.add(l.mesh));
  tagline.forEach(l => l.mesh && taglineGroup.add(l.mesh));
  group.add(titleGroup, taglineGroup);

  // left/top/width — у світових одиницях площини z = 0
  const layout = params => {
    frame = params;
    const { left, top, width, portrait } = params;
    const scale = width / arrange(title, portrait ? TITLE_BREAK : 0, portrait);
    const cap = title[0].cap * scale;
    const baseline = portrait ? top - cap : top - cap / 2;
    titleGroup.position.set(left, baseline, 0);
    titleGroup.scale.setScalar(scale);

    const taglineWidth = arrange(tagline, 0);
    const tagScale = Math.min(scale * 0.42, (width * 0.9) / taglineWidth);
    const taglineLeft = portrait ? left + (width - taglineWidth * tagScale) / 2 : left + scale * 0.03;
    const lastBaseline = baseline - (portrait ? LINE_HEIGHT * scale : 0);
    taglineGroup.position.set(taglineLeft, lastBaseline - cap * 0.45 - (tagline[0].cap || 0) * tagScale, 0);
    taglineGroup.scale.setScalar(tagScale);
  };

  // Літери прилітають одна за одною після завантаження, fade прибирає їх за скролом
  const animate = (letters, { time, start, stagger, from, fade, emissive }) => {
    letters.forEach(({ mesh, x, y, glow }, i) => {
      if (!mesh) return;
      const p = clamp01((time - start - i * stagger) / LETTER_TIME);
      const k = Math.pow(1 - p, 4);
      mesh.position.set(x + from.x * k, y + from.y * k, from.z * k);
      mesh.rotation.set(from.rx * k, from.ry * k, 0);
      const opacity = smooth(0, 0.5, p) * fade;
      mesh.visible = opacity > 0.002;
      mesh.material.forEach(material => {
        material.opacity = opacity;
      });
      // блискавка світиться рівно, як у спокої: розжарення лампи під час прокрутки її не підпалює
      mesh.material[0].emissiveIntensity = glow > 1 ? BOLT_GLOW : emissive;
    });
  };

  const update = (time, heat, fade) => {
    now = time;
    group.visible = fade > 0.002;
    if (!group.visible) return;
    animate(title, {
      time,
      start: 0.5,
      stagger: 0.09,
      from: { x: 0.5, y: -0.3, z: -5, rx: 0.8, ry: -1.4 },
      fade,
      emissive: 0.5 + heat * 0.15,
    });
    animate(tagline, {
      time,
      start: taglineStart,
      stagger: TAGLINE_STAGGER,
      from: { x: 0, y: -0.7, z: -1, rx: -1.5, ry: 0 },
      fade,
      emissive: 0.42 + heat * 0.2,
    });
  };

  onLanguageChange(async () => {
    const { text } = readTagline();
    await ensureGlyphs(text);
    if (text !== readTagline().text) return; // поки завантажували, мову змінили ще раз
    tagline.forEach(({ mesh }) => {
      if (!mesh) return;
      taglineGroup.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.forEach(material => material.dispose());
    });
    tagline = createTagline();
    tagline.forEach(l => l.mesh && taglineGroup.add(l.mesh));
    taglineStart = now + 0.1;
    if (frame) layout(frame);
  });

  // мить, коли остання літера підпису стала на місце
  const getEnd = () => taglineStart + (tagline.length - 1) * TAGLINE_STAGGER + LETTER_TIME;

  return { group, layout, update, getEnd };
};
