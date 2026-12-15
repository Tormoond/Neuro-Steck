import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  LineSegments,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from 'three';

// Нескінченна нейромережа: вузли, з'єднані тонкими нитками світла.
// Нитка лампи розсипається на потоки частинок, що розтікаються по зв'язках.
// Після інтро мережа лишається живим фоном сайту: камера повільно пливе
// вперед, реагує на курсор і на прокрутку.

const LENGTH = 60; // довжина ділянки, яка безшовно повторюється
const NODES = 230;
const LINKS_PER_NODE = 3;
const MAX_LINK = 10;
const STREAMS = 2600;
const FILAMENT_Z = -7;
const CRUISE = 1.6;

const canvasRef = document.querySelector('.js-network');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const rand = i => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

const AMBER = new Color(0xd9681a);
const GOLD = new Color(0xf2a53a);
const CREAM = new Color(0xffe9b8);
const palette = t => (t < 0.5 ? AMBER.clone().lerp(GOLD, t * 2) : GOLD.clone().lerp(CREAM, t * 2 - 1));

const FADE = `
  float depthFade(float d) { return smoothstep(58.0, 22.0, d) * smoothstep(0.4, 3.5, d); }
`;
const SPRITE = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float halo = pow(1.0 - r, 2.6);
    float core = smoothstep(0.26, 0.0, r);
    gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.85), (halo * 0.7 + core) * vAlpha);
  }
`;

const createNodes = () =>
  Array.from({ length: NODES }, (_, i) => {
    const angle = rand(i * 5 + 1) * Math.PI * 2;
    const radius = 2.6 + Math.pow(rand(i * 5 + 2), 0.8) * 13;
    return {
      x: Math.cos(angle) * radius * 1.45,
      y: Math.sin(angle) * radius * 0.9,
      z: -rand(i * 5 + 3) * LENGTH,
      color: palette(rand(i * 5 + 4)),
      size: rand(i * 5 + 5) > 0.88 ? 2.6 : 0.8 + rand(i * 5 + 6) * 0.7,
    };
  });

// Найближчі сусіди; відстань по z циклічна, тому стику ділянок не видно
const createLinks = nodes => {
  const seen = new Set();
  const links = [];
  nodes.forEach((a, i) => {
    nodes
      .map((b, j) => {
        const dz = b.z - a.z - Math.round((b.z - a.z) / LENGTH) * LENGTH;
        return { j, dz, distance: Math.hypot(b.x - a.x, b.y - a.y, dz) };
      })
      .filter(({ j, distance }) => j !== i && distance < MAX_LINK)
      .sort((p, q) => p.distance - q.distance)
      .slice(0, LINKS_PER_NODE)
      .forEach(({ j, dz }) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (seen.has(key)) return;
        seen.add(key);
        links.push({ a, b: nodes[j], end: [nodes[j].x, nodes[j].y, a.z + dz] });
      });
  });
  return links;
};

const createGeometry = attributes => {
  const geometry = new BufferGeometry();
  Object.entries(attributes).forEach(([name, [data, size]]) => {
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  });
  return geometry;
};

// Зигзаг нитки — та сама форма, що у лампи на відео
const ZIGZAG = [[-1, -0.12], [-0.72, 0.05], [-0.5, -0.1], [-0.05, 0.16], [0.3, -0.02], [0.55, 0.1], [1, -0.06]];
const filamentPoint = t => {
  const s = t * (ZIGZAG.length - 1);
  const i = Math.min(ZIGZAG.length - 2, Math.floor(s));
  const [a, b] = [ZIGZAG[i], ZIGZAG[i + 1]];
  return [a[0] + (b[0] - a[0]) * (s - i), a[1] + (b[1] - a[1]) * (s - i)];
};

const initNetwork = () => {
  const renderer = new WebGLRenderer({ canvas: canvasRef, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  const scene = new Scene();
  const camera = new PerspectiveCamera(62, 1, 0.1, 140);

  const uniforms = {
    uTime: { value: 0 },
    uCamZ: { value: 0 },
    uScale: { value: 1 },
    uMorph: { value: 0 },
    uNet: { value: 0 },
  };
  const createMaterial = (vertexShader, fragmentShader) =>
    new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    });

  const nodes = createNodes();
  const links = createLinks(nodes);

  // Вузли
  const nodePoints = new Points(
    createGeometry({
      position: [nodes.flatMap(n => [n.x, n.y, n.z]), 3],
      aColor: [nodes.flatMap(n => n.color.toArray()), 3],
      aSize: [nodes.map(n => n.size), 1],
      aPhase: [nodes.map((_, i) => rand(i + 900)), 1],
    }),
    createMaterial(
      `attribute vec3 aColor; attribute float aSize, aPhase;
       uniform float uTime, uCamZ, uScale, uNet; varying vec3 vColor; varying float vAlpha;
       ${FADE}
       void main() {
         vec3 p = position;
         p.z = uCamZ + mod(p.z - uCamZ, ${LENGTH.toFixed(1)}) - ${LENGTH.toFixed(1)};
         vec4 mv = viewMatrix * vec4(p, 1.0);
         float d = -mv.z;
         float beat = 0.75 + 0.25 * sin(uTime * 1.6 + aPhase * 6.283);
         vColor = aColor; vAlpha = depthFade(d) * beat * uNet;
         gl_PointSize = min(aSize * uScale / max(d, 0.1), 190.0);
         gl_Position = projectionMatrix * mv;
       }`,
      SPRITE
    )
  );

  // Нитки-зв'язки з імпульсами світла
  const linkGeometry = createGeometry({
    position: [links.flatMap(l => [l.a.x, l.a.y, l.a.z, ...l.end]), 3],
    aColor: [links.flatMap(l => [...l.a.color.toArray(), ...l.b.color.toArray()]), 3],
    aT: [links.flatMap(() => [0, 1]), 1],
    aPhase: [links.flatMap((_, i) => [rand(i + 300), rand(i + 300)]), 1],
  });
  const linkMaterial = createMaterial(
    `attribute vec3 aColor; attribute float aT, aPhase;
     varying vec3 vColor; varying float vT, vPhase, vDepth;
     void main() {
       vec4 mv = modelViewMatrix * vec4(position, 1.0);
       vColor = aColor; vT = aT; vPhase = aPhase; vDepth = -mv.z;
       gl_Position = projectionMatrix * mv;
     }`,
    `uniform float uTime, uNet; varying vec3 vColor; varying float vT, vPhase, vDepth;
     ${FADE}
     void main() {
       float head = fract(uTime * 0.22 + vPhase) * 1.5 - 0.25;
       float pulse = smoothstep(0.16, 0.0, abs(vT - head));
       vec3 color = mix(vColor, vec3(1.0, 0.94, 0.78), pulse * 0.8);
       gl_FragColor = vec4(color, (0.34 + pulse * 0.66) * depthFade(vDepth) * uNet);
     }`
  );
  const linkCopies = [1, 0, -1].map(offset => {
    const lines = new LineSegments(linkGeometry, linkMaterial);
    lines.userData.offset = offset * LENGTH;
    lines.frustumCulled = false;
    return lines;
  });

  // Потоки: старт — на нитці лампи, далі — рух уздовж зв'язків
  const streams = Array.from({ length: STREAMS }, (_, i) => {
    const link = links[Math.floor(rand(i * 3 + 2000) * links.length)];
    const [fx, fy] = filamentPoint(rand(i * 3 + 2001));
    const spread = 0.09 * Math.pow(rand(i + 5000), 3);
    const angle = rand(i + 7000) * Math.PI * 2;
    return {
      from: [(fx + Math.cos(angle) * spread) * 3.4, (fy + Math.sin(angle) * spread) * 3.4, FILAMENT_Z + rand(i + 8000) * 0.3],
      a: [link.a.x, link.a.y, link.a.z],
      b: link.end,
      color: palette(0.45 + rand(i + 9000) * 0.55).toArray(),
      seed: rand(i + 11000),
    };
  });
  const streamPoints = new Points(
    createGeometry({
      position: [streams.flatMap(s => s.from), 3],
      aA: [streams.flatMap(s => s.a), 3],
      aB: [streams.flatMap(s => s.b), 3],
      aColor: [streams.flatMap(s => s.color), 3],
      aSeed: [streams.map(s => s.seed), 1],
    }),
    createMaterial(
      `attribute vec3 aA, aB, aColor; attribute float aSeed;
       uniform float uTime, uCamZ, uScale, uMorph; varying vec3 vColor; varying float vAlpha;
       ${FADE}
       void main() {
         float along = fract(aSeed * 7.0 + uTime * (0.04 + aSeed * 0.08));
         vec3 to = mix(aA, aB, along);
         to.z = uCamZ + mod(to.z - uCamZ, ${LENGTH.toFixed(1)}) - ${LENGTH.toFixed(1)};
         float m = smoothstep(0.0, 1.0, clamp(uMorph * 1.7 - aSeed * 0.7, 0.0, 1.0));
         vec3 p = mix(position, to, m);
         p.xy += sin(vec2(m * 9.0 + aSeed * 20.0, m * 7.0 + aSeed * 31.0)) * m * (1.0 - m) * 3.2;
         vec4 mv = viewMatrix * vec4(p, 1.0);
         float d = -mv.z;
         vColor = mix(vec3(1.0, 0.86, 0.58), aColor, m);
         float fade = mix(smoothstep(0.1, 1.0, d), depthFade(d), m);
         vAlpha = fade * mix(0.8, 0.55, m);
         gl_PointSize = clamp(mix(0.2, 0.26, m) * uScale / max(d, 0.1), 1.5, 46.0);
         gl_Position = projectionMatrix * mv;
       }`,
      SPRITE
    )
  );

  [nodePoints, streamPoints].forEach(points => {
    points.frustumCulled = false;
  });
  scene.add(...linkCopies, nodePoints, streamPoints);

  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let flight = 0; // секунди від старту польоту
  let travelled = 0;
  let scrolled = 0;
  let last = 0;
  let frameId = 0;

  const draw = () => {
    const z = -travelled - scrolled;
    camera.position.set(Math.sin(flight * 0.21) * 0.7 + pointer.sx * 0.9, Math.cos(flight * 0.17) * 0.45 - pointer.sy * 0.6, z);
    // у момент старту камера дивиться рівно на нитку
    const settle = smooth(0, 1.5, flight);
    camera.position.x *= settle;
    camera.position.y *= settle;
    camera.rotation.set(pointer.sy * -0.03, pointer.sx * -0.05, Math.sin(flight * 0.13) * 0.09 * settle);
    camera.updateMatrixWorld();

    const base = -Math.floor(-z / LENGTH) * LENGTH;
    linkCopies.forEach(lines => {
      lines.position.z = base + lines.userData.offset;
    });

    uniforms.uTime.value = flight;
    uniforms.uCamZ.value = z;
    uniforms.uMorph.value = smooth(0.1, 2.1, flight);
    uniforms.uNet.value = smooth(0.25, 1.7, flight);
    renderer.render(scene, camera);
  };

  const tick = now => {
    frameId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    flight += dt;
    // політ: розгін крізь нитку, потім плавне сповільнення до дрейфу
    const rush = smooth(0.1, 0.9, flight) * (1 - smooth(1.4, 3.6, flight));
    travelled += (CRUISE + 4 * (1 - smooth(0, 1, flight)) + 20 * rush) * dt;
    scrolled += (window.scrollY * 0.014 - scrolled) * Math.min(1, dt * 5);
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 2.5);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 2.5);
    draw();
  };

  const resize = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    uniforms.uScale.value = H * renderer.getPixelRatio();
    if (reduce && flight) draw();
  };
  resize();
  draw(); // прогрів: шейдери компілюються заздалегідь, а не посеред польоту
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', event => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  });

  const start = skipFlight => {
    canvasRef.classList.add('is-active');
    if (skipFlight) flight = 6;
    if (reduce) {
      draw();
      return;
    }
    last = performance.now();
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(tick);
  };

  document.addEventListener('network:start', event => start(event.detail.skipFlight), { once: true });
  document.addEventListener('intro:done', () => canvasRef.classList.add('is-background'), { once: true });
};

if (canvasRef) {
  try {
    initNetwork();
  } catch (error) {
    // без WebGL лишається темний фон — сайт працює як завжди
    console.warn('Neural network background disabled:', error);
  }
}
