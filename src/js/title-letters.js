import { Group, Mesh, MeshStandardMaterial } from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import titleFontData from '../fonts/typeface/schibsted-grotesk-800.typeface.json';
import taglineFontData from '../fonts/typeface/newsreader-italic.typeface.json';
import { clamp01, smooth } from './journey-state';

// 3D-назва, що стоїть поруч із лампою і освітлюється нею.
const TITLE = 'NEURO-STECK';
const TITLE_BREAK = 6; // на портретних екранах: "NEURO-" / "STECK"
const LINE_HEIGHT = 1.2;
const TAGLINE = 'The future is here.';

const createLetters = (text, fontData, depth, bevel, frontColor) => {
  const font = new Font(fontData);
  return [...text].map(char => {
    const advance = fontData.glyphs[char].ha / fontData.resolution;
    if (char === ' ') return { advance };
    const geometry = new TextGeometry(char, {
      font,
      size: 1,
      depth,
      curveSegments: 10,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.6,
      bevelSegments: 3,
    });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const cx = (max.x + min.x) / 2;
    const cy = (max.y + min.y) / 2;
    const cap = max.y; // translate нижче змінює boundingBox
    geometry.translate(-cx, -cy, -depth / 2);
    const front = new MeshStandardMaterial({
      color: frontColor,
      roughness: 0.45,
      metalness: 0.1,
      emissive: 0xffdcae,
      transparent: true,
    });
    const side = new MeshStandardMaterial({
      color: 0xb8782c,
      roughness: 0.3,
      metalness: 0.7,
      emissive: 0x7a3c08,
      transparent: true,
    });
    return { advance, cx, cy, cap, mesh: new Mesh(geometry, [front, side]), x: 0, y: 0 };
  });
};

// Розставляє літери в рядок (або два) і повертає ширину
const arrange = (letters, breakAt) => {
  let pen = 0;
  let line = 0;
  let width = 0;
  letters.forEach((letter, i) => {
    if (breakAt && i === breakAt) {
      pen = 0;
      line += 1;
    }
    letter.x = pen + (letter.cx || 0);
    letter.y = (letter.cy || 0) - line * LINE_HEIGHT;
    pen += letter.advance;
    width = Math.max(width, pen);
  });
  return width;
};

export const createTitle = () => {
  const group = new Group();
  const title = createLetters(TITLE, titleFontData, 0.28, 0.03, 0xf6eee0);
  const tagline = createLetters(TAGLINE, taglineFontData, 0.05, 0.008, 0xfbecce);
  const titleGroup = new Group();
  const taglineGroup = new Group();
  title.forEach(l => l.mesh && titleGroup.add(l.mesh));
  tagline.forEach(l => l.mesh && taglineGroup.add(l.mesh));
  group.add(titleGroup, taglineGroup);

  // left/top/width — у світових одиницях площини z = 0
  const layout = ({ left, top, width, portrait }) => {
    const scale = width / arrange(title, portrait ? TITLE_BREAK : 0);
    const cap = title[0].cap * scale;
    const baseline = portrait ? top - cap : top - cap / 2;
    titleGroup.position.set(left, baseline, 0);
    titleGroup.scale.setScalar(scale);

    const tagScale = Math.min(scale * 0.42, (width * 0.9) / arrange(tagline, 0));
    const lastBaseline = baseline - (portrait ? LINE_HEIGHT * scale : 0);
    taglineGroup.position.set(left + scale * 0.03, lastBaseline - cap * 0.45 - tagline[0].cap * tagScale, 0);
    taglineGroup.scale.setScalar(tagScale);
  };

  // Літери прилітають одна за одною після завантаження, fade прибирає їх за скролом
  const animate = (letters, { time, start, stagger, from, fade, emissive }) => {
    letters.forEach(({ mesh, x, y }, i) => {
      if (!mesh) return;
      const p = clamp01((time - start - i * stagger) / 1.3);
      const k = Math.pow(1 - p, 4);
      mesh.position.set(x + from.x * k, y + from.y * k, from.z * k);
      mesh.rotation.set(from.rx * k, from.ry * k, 0);
      const opacity = smooth(0, 0.5, p) * fade;
      mesh.visible = opacity > 0.002;
      mesh.material.forEach(material => {
        material.opacity = opacity;
      });
      mesh.material[0].emissiveIntensity = emissive;
    });
  };

  const update = (time, heat, fade) => {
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
      start: 1.9,
      stagger: 0.03,
      from: { x: 0, y: -0.7, z: -1, rx: -1.5, ry: 0 },
      fade,
      emissive: 0.42 + heat * 0.2,
    });
  };

  return { group, layout, update };
};
