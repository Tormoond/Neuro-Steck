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
import { STATIONS, rand, smooth } from './journey-state';

// Простір усередині лампи: нейромережа вздовж маршруту камери
// та об'єкти біля станцій (хмара думок, екрани проєктів, кільця послуг).

const NODES = 640;
const STREAMS = 2400;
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
    nodes
      .map((b, j) => ({ j, distance: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) }))
      .filter(({ j, distance }) => j !== i && distance < MAX_LINK)
      .sort((p, q) => p.distance - q.distance)
      .slice(0, 3)
      .forEach(({ j }) => {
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
    }),
    material(
      `attribute vec3 aColor; attribute float aSize; uniform float uTime, uScale, uInside;
       varying vec3 vColor; varying float vAlpha; ${FADE}
       void main() {
         vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
         vColor = aColor;
         vAlpha = depthFade(d) * uInside * (0.75 + 0.25 * sin(uTime * 1.6 + position.x * 9.0));
         gl_PointSize = min(aSize * uScale / max(d, 0.1), 150.0);
         gl_Position = projectionMatrix * mv;
       }`,
      SPRITE
    )
  );

  // Зв'язки, якими біжать імпульси
  const linkLines = new LineSegments(
    createGeometry({
      position: [links.flatMap(([a, b]) => [a.x, a.y, a.z, b.x, b.y, b.z]), 3],
      aColor: [links.flatMap(([a, b]) => [...a.color.toArray(), ...b.color.toArray()]), 3],
      aT: [links.flatMap(() => [0, 1]), 1],
      aPhase: [links.flatMap((_, i) => [rand(i + 300), rand(i + 300)]), 1],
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

// Хмара «думок»: сфера з точок, що дихає
const createMind = material => {
  const count = 3200;
  const position = [];
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const angle = i * 2.399963;
    position.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
  }
  return new Points(
    createGeometry({ position: [position, 3] }),
    material(
      `uniform float uTime, uScale, uInside; varying vec3 vColor; varying float vAlpha; ${FADE}
       void main() {
         vec3 n = position;
         float w = sin(n.x * 4.0 + uTime * 0.7) * sin(n.y * 5.0 - uTime * 0.5) * sin(n.z * 4.0 + uTime * 0.6);
         float fold = sin(n.y * 13.0 + sin(n.x * 6.0) * 2.0 + uTime * 0.4) * 0.05;
         vec4 mv = modelViewMatrix * vec4(n * (0.86 + w * 0.22 + fold), 1.0); float d = -mv.z;
         vColor = mix(vec3(0.8, 0.28, 0.05), vec3(1.4, 0.95, 0.42), smoothstep(-0.3, 0.5, w + fold * 4.0));
         float front = 0.35 + 0.65 * smoothstep(-0.4, 0.7, normalize(normalMatrix * n).z);
         vAlpha = depthFade(d) * uInside * front * 0.75;
         gl_PointSize = clamp(0.1 * uScale / max(d, 0.1), 1.2, 22.0);
         gl_Position = projectionMatrix * mv;
       }`,
      SPRITE
    )
  );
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
  const material = (vertexShader, fragmentShader, isSolid) =>
    new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      ...(isSolid ? {} : { blending: AdditiveBlending }),
    });

  const group = new Group();
  const network = createNetwork(material);
  network.forEach(object => {
    object.frustumCulled = false;
  });
  const rings = createRings();
  const mind = createMind(material);
  const screens = PATTERNS.map((_, i) => createScreen(material, i));
  screens.forEach(screen => {
    screen.renderOrder = 2; // екран перекриває мережу позаду
  });
  group.add(...network, mind, ...screens, rings.group);

  // side: 1 — праворуч від тексту, -1 — ліворуч
  const stations = [
    { object: mind, u: STATIONS.vision, side: 1, fit: 0.19 },
    { object: screens[0], u: STATIONS.work1, side: 1, fit: 0.255 },
    { object: screens[1], u: STATIONS.work2, side: -1, fit: 0.255 },
    { object: screens[2], u: STATIONS.work3, side: 1, fit: 0.255 },
    { object: rings.group, u: STATIONS.services, side: 1, fit: 0.2 },
  ];

  const layout = (viewHeight, aspect) => {
    const height = viewHeight * OBJECT_DISTANCE;
    const width = height * aspect;
    const portrait = aspect < 1.1;
    stations.forEach(station => {
      const { position, quaternion } = getPose(station.u);
      const offset = portrait
        ? new Vector3(0, height * 0.2, -OBJECT_DISTANCE)
        : new Vector3(width * 0.215 * station.side, 0, -OBJECT_DISTANCE);
      station.object.position.copy(offset.applyQuaternion(quaternion).add(position));
      station.base = quaternion;
      station.size =
        portrait ? Math.min(width * station.fit * 1.75, height * 0.3) : Math.min(width * station.fit, height * 0.5);
    });
  };

  const update = (time, { u, inside }, morph, pointer) => {
    group.visible = inside > 0.001 || morph > 0.001;
    uniforms.uMorph.value = morph;
    stations.forEach(({ object, u: at, base, side, size }) => {
      // об'єкт розгортається, коли камера вже летить саме до нього
      const open = at === STATIONS.vision ? 1 : 1 - smooth(0.35, 0.85, at - u);
      object.visible = inside > 0.01 && open > 0.001 && u - at < 1;
      if (!object.visible || !base) return;
      object.quaternion.copy(base);
      object.scale.setScalar(size * open);
      if (object === mind) {
        object.rotateY(time * 0.14);
        return;
      }
      object.rotateY(-0.22 * side + pointer.x * 0.16);
      object.rotateX(pointer.y * 0.1 + Math.sin(time * 0.5 + at) * 0.03);
    });
    rings.animate(time, inside * Math.max(0, 1 - Math.abs(u - STATIONS.services)));
  };

  return { group, layout, update };
};
