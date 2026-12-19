import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { filamentCurve } from './bulb-model';
import { curve, getPose } from './camera-path';
import { STACKED_ASPECT, STATIONS, isTouch, rand, smooth } from './journey-state';

// Простір усередині лампи: нейромережа вздовж маршруту камери
// та об'єкти біля станцій (екрани проєктів, кільця послуг).

const NODES = 640;
const STREAMS = isTouch ? 1300 : 2400;
const MAX_LINK = 9.5;
const OBJECT_DISTANCE = 8;

const AMBER = new Color(0xd9681a);
const GOLD = new Color(0xf2a53a);
const CREAM = new Color(0xffe9b8);
const palette = t => (t < 0.5 ? AMBER.clone().lerp(GOLD, t * 2) : GOLD.clone().lerp(CREAM, t * 2 - 1));

const FADE = `
  float depthFade(float d) { return (1.0 - smoothstep(14.0, 46.0, d)) * smoothstep(0.5, 4.0, d); }
`;
const SPRITE = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float core = 1.0 - smoothstep(0.0, 0.26, r);
    vec3 c = vColor * pow(1.0 - r, 2.6) * 0.8 + vec3(1.6, 1.25, 0.75) * core;
    gl_FragColor = vec4(c * vAlpha, 1.0);
  }`;

// Вузол мережі — справжня клітина з дендритами (атлас 2×2 з kie.ai)
const NEURON = `
  uniform sampler2D uNeurons; varying vec3 vColor; varying float vAlpha, vVariant, vAngle;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float c = cos(vAngle), s = sin(vAngle);
    p = mat2(c, -s, s, c) * p;
    vec2 cell = vec2(mod(vVariant, 2.0), floor(vVariant / 2.0));
    vec3 cellColor = texture2D(uNeurons, (p * 0.96 + 0.5 + cell) * 0.5).rgb;
    float edge = 1.0 - smoothstep(0.5, 1.0, r); // аксони сусідніх клітинок обрізаємо м'яко
    float core = 1.0 - smoothstep(0.0, 0.07, r);
    vec3 col = cellColor * mix(vec3(1.0), vColor * 1.4, 0.35) * edge * 1.1 + vec3(1.2, 0.95, 0.6) * core;
    gl_FragColor = vec4(col * vAlpha, 1.0);
  }`;
const LINK_STEPS = 7; // з скількох відрізків складається вигнутий зв'язок

const createGeometry = attributes => {
  const geometry = new BufferGeometry();
  Object.entries(attributes).forEach(([name, [data, size]]) => {
    geometry.setAttribute(name, new Float32BufferAttribute(data, size));
  });
  return geometry;
};

const createNetwork = material => {
  const center = new Vector3();
  const nodes = Array.from({ length: NODES }, (_, i) => {
    curve.getPoint(0.315 + rand(i * 7 + 1) * 0.685, center);
    const angle = rand(i * 7 + 2) * Math.PI * 2;
    const radius = 3.4 + Math.pow(rand(i * 7 + 3), 0.75) * 12;
    return {
      x: center.x + Math.cos(angle) * radius * 1.35,
      y: center.y + Math.sin(angle) * radius * 0.85,
      z: center.z + (rand(i * 7 + 4) - 0.5) * 6,
      color: palette(rand(i * 7 + 5)),
      size: rand(i * 7 + 6) > 0.9 ? 2.2 : 0.7 + rand(i * 7 + 7) * 0.6,
    };
  });

  // Кожен вузол з'єднуємо з трьома найближчими
  const seen = new Set();
  const links = [];
  nodes.forEach((a, i) => {
    const nearest = []; // три найближчі, від ближчого до дальшого
    nodes.forEach((b, j) => {
      const distance = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2;
      if (j === i || distance >= MAX_LINK ** 2) return;
      if (nearest.length === 3 && distance >= nearest[2].distance) return;
      const place = nearest.findIndex(item => distance < item.distance);
      nearest.splice(place < 0 ? nearest.length : place, 0, { j, distance });
      nearest.length = Math.min(3, nearest.length);
    });
    nearest.forEach(({ j }) => {
      const key = Math.min(i, j) * NODES + Math.max(i, j);
      if (!seen.has(key)) links.push([a, nodes[j]]);
      seen.add(key);
    });
  });

  const nodePoints = new Points(
    createGeometry({
      position: [nodes.flatMap(n => [n.x, n.y, n.z]), 3],
      aColor: [nodes.flatMap(n => n.color.toArray()), 3],
      aSize: [nodes.map(n => n.size), 1],
      aVariant: [nodes.map((_, i) => Math.floor(rand(i * 7 + 8) * 4)), 1],
      aAngle: [nodes.map((_, i) => rand(i * 7 + 9) * Math.PI * 2), 1],
    }),
    material(
      `attribute vec3 aColor; attribute float aSize, aVariant, aAngle; uniform float uTime, uScale, uInside;
       varying vec3 vColor; varying float vAlpha, vVariant, vAngle; ${FADE}
       void main() {
         vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
         vColor = aColor; vVariant = aVariant; vAngle = aAngle + sin(uTime * 0.2 + aAngle) * 0.15;
         vAlpha = depthFade(d) * uInside * (0.75 + 0.25 * sin(uTime * 1.6 + position.x * 9.0));
         gl_PointSize = min(min(aSize, 1.4) * 2.5 * uScale / max(d, 0.1), 300.0);
         gl_Position = projectionMatrix * mv;
       }`,
      NEURON
    )
  );

  // Зв'язки, якими біжать імпульси
  // Зв'язки вигнуті, як дендрити: квадратична крива через зсунуту середину
  const curved = { position: [], aColor: [], aT: [], aPhase: [] };
  links.forEach(([a, b], i) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const bend = [rand(i + 900) - 0.5, rand(i + 1900) - 0.5, rand(i + 2900) - 0.5].map(k => k * length * 0.45);
    const mid = [(a.x + b.x) / 2 + bend[0], (a.y + b.y) / 2 + bend[1], (a.z + b.z) / 2 + bend[2]];
    const at = t => [
      (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mid[0] + t ** 2 * b.x,
      (1 - t) ** 2 * a.y + 2 * (1 - t) * t * mid[1] + t ** 2 * b.y,
      (1 - t) ** 2 * a.z + 2 * (1 - t) * t * mid[2] + t ** 2 * b.z,
    ];
    for (let k = 0; k < LINK_STEPS; k += 1) {
      [k / LINK_STEPS, (k + 1) / LINK_STEPS].forEach(t => {
        curved.position.push(...at(t));
        curved.aColor.push(...a.color.clone().lerp(b.color, t).toArray());
        curved.aT.push(t);
        curved.aPhase.push(rand(i + 300));
      });
    }
  });
  const linkLines = new LineSegments(
    createGeometry({
      position: [curved.position, 3],
      aColor: [curved.aColor, 3],
      aT: [curved.aT, 1],
      aPhase: [curved.aPhase, 1],
    }),
    material(
      `attribute vec3 aColor; attribute float aT, aPhase;
       varying vec3 vColor; varying float vT, vPhase, vDepth;
       void main() {
         vec4 mv = modelViewMatrix * vec4(position, 1.0);
         vColor = aColor; vT = aT; vPhase = aPhase; vDepth = -mv.z;
         gl_Position = projectionMatrix * mv;
       }`,
      `uniform float uTime, uInside; varying vec3 vColor; varying float vT, vPhase, vDepth; ${FADE}
       void main() {
         float head = fract(uTime * 0.2 + vPhase) * 1.5 - 0.25;
         float pulse = 1.0 - smoothstep(0.0, 0.15, abs(vT - head));
         gl_FragColor = vec4((vColor * 0.36 + vec3(1.7, 1.2, 0.6) * pulse) * depthFade(vDepth) * uInside, 1.0);
       }`
    )
  );

  // Нитка розсипається на потоки світла, що розтікаються по найближчих зв'язках
  const nearLinks = links.filter(([a]) => a.z > -42);
  const from = [];
  const starts = [];
  const ends = [];
  const seed = [];
  for (let i = 0; i < STREAMS; i += 1) {
    const p = filamentCurve.getPoint(rand(i + 40000));
    const [a, b] = nearLinks[Math.floor(rand(i + 50000) * nearLinks.length)];
    from.push(p.x, p.y, p.z);
    starts.push(a.x, a.y, a.z);
    ends.push(b.x, b.y, b.z);
    seed.push(rand(i + 60000));
  }
  const streams = new Points(
    createGeometry({ position: [from, 3], aStart: [starts, 3], aEnd: [ends, 3], aSeed: [seed, 1] }),
    material(
      `attribute vec3 aStart, aEnd; attribute float aSeed; uniform float uTime, uScale, uMorph;
       varying vec3 vColor; varying float vAlpha; ${FADE}
       void main() {
         vec3 to = mix(aStart, aEnd, fract(aSeed * 7.0 + uTime * (0.04 + aSeed * 0.08)));
         float m = smoothstep(0.0, 1.0, clamp(uMorph * 1.7 - aSeed * 0.7, 0.0, 1.0));
         vec3 p = mix(position, to, m);
         p.xy += sin(vec2(m * 9.0 + aSeed * 20.0, m * 7.0 + aSeed * 31.0)) * m * (1.0 - m) * 3.0;
         vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z;
         vColor = vec3(1.5, 0.85, 0.28);
         vAlpha = mix(smoothstep(0.1, 0.8, d), depthFade(d), m) * smoothstep(0.0, 0.06, uMorph) * 0.6;
         gl_PointSize = clamp(0.2 * uScale / max(d, 0.1), 1.5, 34.0);
         gl_Position = projectionMatrix * mv;
       }`,
      SPRITE
    )
  );

  return [linkLines, nodePoints, streams];
};

// Візерунки на екранах: хвилі, орбіти, тканина
const PATTERNS = [
  'float line = p.y * 1.4 + sin(p.x * (2.2 + k * 0.22) + t * 2.0 + k * 0.5) * 0.3 * (1.0 - abs(p.x) * 0.7) + (k - 4.0) * 0.035;',
  'float line = length(p - vec2(sin(t + k * 0.35), cos(t * 0.8 + k * 0.3)) * 0.2) - 0.06 - k * 0.052;',
  'float line = p.x * 0.8 + p.y * sin(t * 0.6) * 0.6 + sin(p.y * 5.0 + k + t * 3.0) * 0.07 + (k - 4.0) * 0.14;',
];

// Екран проєкту. Замість візерунка можна підставити текстуру зі скріншотом роботи.
const createScreen = (material, index) =>
  new Mesh(
    new PlaneGeometry(1.5, 1, 24, 1),
    material(
      `varying vec2 vUv; varying float vDepth;
       void main() {
         vUv = uv; vec3 p = position; p.z += p.x * p.x * 0.16;
         vec4 mv = modelViewMatrix * vec4(p, 1.0); vDepth = -mv.z;
         gl_Position = projectionMatrix * mv;
       }`,
      `uniform float uTime, uInside; varying vec2 vUv; varying float vDepth; ${FADE}
       void main() {
         vec2 p = (vUv - 0.5) * vec2(1.5, 1.0);
         vec2 q = abs(p) - vec2(0.75, 0.5) + 0.05;
         float shape = length(max(q, 0.0)) - 0.05;
         float mask = 1.0 - smoothstep(-0.004, 0.004, shape);
         float border = 1.0 - smoothstep(0.0, 0.007, abs(shape + 0.006));
         float t = uTime * 0.16 + ${(index * 2.7 + 1).toFixed(1)};
         vec3 c = vec3(0.016, 0.009, 0.004);
         for (int i = 0; i < 9; i++) {
           float k = float(i);
           ${PATTERNS[index]}
           c += mix(vec3(0.9, 0.26, 0.04), vec3(1.3, 0.9, 0.42), k / 8.0) * (0.0013 / (abs(line) + 0.0035));
         }
         c = c * mask + vec3(1.2, 0.75, 0.3) * border;
         float a = depthFade(vDepth) * uInside;
         gl_FragColor = vec4(c, max(mask, border) * a);
       }`,
      true
    )
  );

// Три золоті кільця послуг
const createRings = () => {
  const group = new Group();
  const metal = new MeshStandardMaterial({ color: 0xe0a650, metalness: 1, roughness: 0.2, transparent: true });
  const glow = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffb04a,
    emissiveIntensity: 4,
    transparent: true,
  });
  const rings = [1, 0.76, 0.52].map(radius => new Mesh(new TorusGeometry(radius, 0.034, 16, 120), metal));
  group.add(new Mesh(new SphereGeometry(0.09, 24, 16), glow), ...rings);

  const animate = (time, alpha) => {
    metal.opacity = alpha;
    glow.opacity = alpha;
    rings.forEach((ring, i) => {
      ring.rotation.set(time * (0.22 + i * 0.13) + i, time * (0.3 - i * 0.08) + i * 1.3, 0);
    });
  };
  return { group, animate };
};

export const createNeuralSpace = shared => {
  const uniforms = { uMorph: { value: 0 }, ...shared };
  // мережа має власну яскравість: за фразою Vision вона відступає на другий план
  const netUniforms = { ...uniforms, uInside: { value: 0 } };
  const createFactory = values => (vertexShader, fragmentShader, isSolid) =>
    new ShaderMaterial({
      uniforms: values,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      ...(isSolid ? {} : { blending: AdditiveBlending }),
    });

  const group = new Group();
  const material = createFactory(uniforms);
  const network = createNetwork(createFactory(netUniforms));
  network.forEach(object => {
    object.frustumCulled = false;
  });
  const rings = createRings();
  const screens = PATTERNS.map((_, i) => createScreen(material, i));
  screens.forEach(screen => {
    screen.renderOrder = 2; // екран перекриває мережу позаду
  });
  group.add(...network, ...screens, rings.group);

  // side: 1 — праворуч від тексту, -1 — ліворуч
  const stations = [
    { object: screens[0], u: STATIONS.work1, side: 1, fit: 0.255 },
    { object: screens[1], u: STATIONS.work2, side: -1, fit: 0.255 },
    { object: screens[2], u: STATIONS.work3, side: 1, fit: 0.255 },
    { object: rings.group, u: STATIONS.services, side: 1, fit: 0.2, max: 0.13, lift: 0.27 },
  ];

  const layout = (viewHeight, aspect) => {
    const height = viewHeight * OBJECT_DISTANCE;
    const width = height * aspect;
    const portrait = aspect < STACKED_ASPECT;
    stations.forEach(station => {
      const { position, quaternion } = getPose(station.u - 0.05); // точка, де камера зупиняється
      const offset = portrait
        ? new Vector3(0, height * (station.lift || 0.2), -OBJECT_DISTANCE)
        : new Vector3(width * 0.215 * station.side, 0, -OBJECT_DISTANCE);
      station.object.position.copy(offset.applyQuaternion(quaternion).add(position));
      station.base = quaternion;
      station.size = portrait
        ? Math.min(width * station.fit * 1.75, height * (station.max || 0.3))
        : Math.min(width * station.fit, height * 0.5);
    });
  };

  const update = (time, { u, inside }, morph, pointer) => {
    group.visible = inside > 0.001 || morph > 0.001;
    uniforms.uMorph.value = morph;
    const nearVision = 1 - smooth(0.15, 0.7, Math.abs(u - STATIONS.vision));
    netUniforms.uInside.value = inside * (1 - 0.5 * nearVision);
    stations.forEach(({ object, u: at, base, side, size }) => {
      // об'єкт розгортається, коли камера вже летить саме до нього
      const open = 1 - smooth(0.35, 0.85, at - u);
      object.visible = inside > 0.01 && open > 0.001 && u - at < 1;
      if (!object.visible || !base) return;
      object.quaternion.copy(base);
      object.scale.setScalar(size * open);
      object.rotateY(-0.22 * side + pointer.x * 0.16);
      object.rotateX(pointer.y * 0.1 + Math.sin(time * 0.5 + at) * 0.03);
    });
    rings.animate(time, inside * Math.max(0, 1 - Math.abs(u - STATIONS.services)));
  };

  return { group, layout, update };
};
