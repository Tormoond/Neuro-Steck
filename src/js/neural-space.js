import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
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

const NODES = 300;
const STREAMS = isTouch ? 1300 : 2400;
const MAX_LINK = 12;
const PULSE_SPEED = 6.5; // як швидко імпульс біжить зв'язком, одиниць за секунду
const PULSE_PERIOD = 7; // через скільки секунд нейрон спалахує знову
const PULSE_SEEDS = 9; // скільки нейронів запускають хвилі самі
const OBJECT_DISTANCE = 8;

const AMBER = new Color(0xd9681a);
const GOLD = new Color(0xf2a53a);
const CREAM = new Color(0xffe9b8);
const palette = t => (t < 0.5 ? AMBER.clone().lerp(GOLD, t * 2) : GOLD.clone().lerp(CREAM, t * 2 - 1));

const FADE = `
  float depthFade(float d) { return (1.0 - smoothstep(14.0, 46.0, d)) * smoothstep(0.5, 4.0, d); }
`;
// Хвиля світла, що біжить мережею вглиб, коли камера летить до наступного слайда
const WAVE = `
  float wave(float d) { return uWave <= 0.0 ? 0.0 : exp(-pow((d - uWave * 44.0) * 0.22, 2.0)) * (1.0 - uWave); }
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

// Вузол мережі — справжня клітина з дендритами (атлас 2×2 з kie.ai).
// vFlash — нейрон щойно отримав імпульс: тіло розжарюється, світло розходиться дендритами
const NEURON = `
  uniform sampler2D uNeurons; varying vec3 vColor; varying float vAlpha, vVariant, vAngle, vFlash, vSpread;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float c = cos(vAngle), s = sin(vAngle);
    p = mat2(c, -s, s, c) * p;
    vec2 cell = vec2(mod(vVariant, 2.0), floor(vVariant / 2.0));
    vec3 cellColor = texture2D(uNeurons, (p * 0.96 + 0.5 + cell) * 0.5).rgb;
    float edge = 1.0 - smoothstep(0.72, 1.0, r); // краї клітинок обрізаємо м'яко
    float ring = exp(-pow((r - vSpread) * 5.0, 2.0)); // імпульс біжить від тіла до кінчиків
    vec3 col = cellColor * mix(vec3(1.0), vColor * 1.3, 0.3) * edge * (0.75 + vFlash * 1.5 + ring * vFlash * 3.0);
    col += vec3(1.5, 1.0, 0.5) * exp(-r * 7.0) * vFlash * 0.55;
    gl_FragColor = vec4(col * vAlpha, 1.0);
  }`;
const LINK_STEPS = isTouch ? 8 : 12; // з скількох відрізків складається вигнутий зв'язок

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
      index: i,
      offset: [Math.cos(angle) * radius, Math.sin(angle) * radius],
      x: center.x + Math.cos(angle) * radius * 1.35,
      y: center.y + Math.sin(angle) * radius * 0.85,
      z: center.z + (rand(i * 7 + 4) - 0.5) * 6,
      color: palette(rand(i * 7 + 5)),
      size: rand(i * 7 + 6) > 0.9 ? 2.2 : 0.7 + rand(i * 7 + 7) * 0.6,
    };
  });

  // Як близько зв'язок підходить до осі маршруту (відстань від центра кадру)
  const nearestOnLink = (a, b) =>
    Math.min(
      ...[0, 0.2, 0.4, 0.6, 0.8, 1].map(t => {
        const at = axis => a.offset[axis] + (b.offset[axis] - a.offset[axis]) * t;
        return Math.hypot(at(0), at(1));
      })
    );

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
      const b = nodes[j];
      // зв'язок, що перетинає шлях камери, перекреслив би текст
      const gap = nearestOnLink(a, b);
      if (!seen.has(key) && gap > 2.8) links.push([a, b]);
      seen.add(key);
    });
  });

  // Хто коли спалахує. Кілька нейронів запускають хвилю, далі вона йде мережею сама:
  // імпульс доходить зв'язком до сусіда, той спалахує й передає сигнал своїм сусідам.
  const neighbours = nodes.map(() => []);
  links.forEach(([a, b]) => {
    const time = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / PULSE_SPEED;
    neighbours[a.index].push([b, time]);
    neighbours[b.index].push([a, time]);
  });
  nodes.forEach(node => {
    node.fire = Infinity;
  });
  const queue = nodes.filter((_, i) => i % Math.floor(NODES / PULSE_SEEDS) === 0);
  queue.forEach((node, i) => {
    node.fire = rand(i + 77) * PULSE_PERIOD;
  });
  while (queue.length) {
    const node = queue.shift();
    neighbours[node.index].forEach(([next, time]) => {
      if (node.fire + time >= next.fire) return;
      next.fire = node.fire + time;
      queue.push(next);
    });
  }
  nodes.forEach((node, i) => {
    if (node.fire === Infinity) node.fire = rand(i + 177) * PULSE_PERIOD; // острівець без хвилі блимає сам
  });

  const nodePoints = new Points(
    createGeometry({
      position: [nodes.flatMap(n => [n.x, n.y, n.z]), 3],
      aColor: [nodes.flatMap(n => n.color.toArray()), 3],
      aSize: [nodes.map(n => n.size), 1],
      aVariant: [nodes.map((_, i) => Math.floor(rand(i * 7 + 8) * 4)), 1],
      aAngle: [nodes.map((_, i) => rand(i * 7 + 9) * Math.PI * 2), 1],
      aFire: [nodes.map(n => n.fire), 1],
    }),
    material(
      `attribute vec3 aColor; attribute float aSize, aVariant, aAngle, aFire; uniform float uTime, uScale, uInside, uWave;
       varying vec3 vColor; varying float vAlpha, vVariant, vAngle, vFlash, vSpread; ${FADE} ${WAVE}
       void main() {
         vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
         vColor = aColor; vVariant = aVariant; vAngle = aAngle + sin(uTime * 0.2 + aAngle) * 0.15;
         float t = mod(uTime - aFire, ${PULSE_PERIOD.toFixed(1)});
         vFlash = smoothstep(0.0, 0.09, t) * exp(-t * 1.7) + wave(d);
         vSpread = t * 1.5;
         vAlpha = depthFade(d) * uInside;
         gl_PointSize = min(min(aSize, 1.5) * 3.4 * (1.0 + vFlash * 0.05) * uScale / max(d, 0.1), ${isTouch ? '300.0' : '640.0'});
         gl_Position = projectionMatrix * mv;
       }`,
      NEURON
    )
  );

  // Зв'язки, якими біжать імпульси: тонкі стрічки, завжди повернуті до камери.
  // Вигнуті, як аксони: квадратична крива через зсунуту середину
  const curved = { position: [], aTangent: [], aSide: [], aColor: [], aT: [], aFire: [], aTime: [] };
  const indices = [];
  links.forEach(([first, second], i) => {
    // імпульс біжить від нейрона, що спалахнув раніше
    const [a, b] = first.fire <= second.fire ? [first, second] : [second, first];
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const bend = [rand(i + 900) - 0.5, rand(i + 1900) - 0.5, rand(i + 2900) - 0.5].map(k => k * length * 0.6);
    const curveAt = axis => {
      const mid = (a[axis] + b[axis]) / 2 + bend['xyz'.indexOf(axis)];
      return t => [
        (1 - t) ** 2 * a[axis] + 2 * (1 - t) * t * mid + t ** 2 * b[axis],
        2 * (1 - t) * (mid - a[axis]) + 2 * t * (b[axis] - mid),
      ];
    };
    const axes = ['x', 'y', 'z'].map(curveAt);
    const start = curved.aT.length;
    for (let k = 0; k <= LINK_STEPS; k += 1) {
      const t = k / LINK_STEPS;
      const points = axes.map(at => at(t));
      const color = a.color.clone().lerp(b.color, t).toArray();
      [-1, 1].forEach(side => {
        curved.position.push(...points.map(([value]) => value));
        curved.aTangent.push(...points.map(([, slope]) => slope));
        curved.aSide.push(side);
        curved.aColor.push(...color);
        curved.aT.push(t);
        curved.aFire.push(a.fire);
        curved.aTime.push(length / PULSE_SPEED);
      });
      if (k === LINK_STEPS) break;
      const at = start + k * 2;
      indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
  });
  const linkGeometry = createGeometry({
    position: [curved.position, 3],
    aTangent: [curved.aTangent, 3],
    aSide: [curved.aSide, 1],
    aColor: [curved.aColor, 3],
    aT: [curved.aT, 1],
    aFire: [curved.aFire, 1],
    aTime: [curved.aTime, 1],
  });
  linkGeometry.setIndex(indices);
  const linkLines = new Mesh(
    linkGeometry,
    material(
      `attribute vec3 aTangent, aColor; attribute float aSide, aT, aFire, aTime; uniform float uScale;
       varying vec3 vColor; varying float vT, vFire, vTime, vDepth, vSide, vThin;
       void main() {
         vec4 mv = modelViewMatrix * vec4(position, 1.0);
         vec3 along = normalize(mat3(modelViewMatrix) * aTangent);
         vec3 across = cross(along, normalize(mv.xyz));
         across /= max(length(across), 0.2);
         float d = max(-mv.z, 0.1);
         float width = mix(0.034, 0.016, smoothstep(0.0, 0.3, aT)); // біля тіла клітини аксон товщий
         float pixel = d / uScale; // не тонше за півтора пікселя, тоді край не рветься; зблизька — не канат
         vThin = min(1.0, width / (1.7 * pixel));
         mv.xyz += across * aSide * clamp(width, 1.7 * pixel, 4.5 * pixel);
         vColor = aColor; vT = aT; vFire = aFire; vTime = aTime; vDepth = d; vSide = aSide;
         gl_Position = projectionMatrix * mv;
       }`,
      `uniform float uTime, uInside, uWave;
       varying vec3 vColor; varying float vT, vFire, vTime, vDepth, vSide, vThin; ${FADE} ${WAVE}
       void main() {
         float t = mod(uTime - vFire, ${PULSE_PERIOD.toFixed(1)});
         float head = t / vTime; // де зараз імпульс: 0 — нейрон-відправник, 1 — отримувач
         float back = head - vT;
         float tail = step(0.0, back) * exp(-back * vTime * 5.0);
         float spark = exp(-pow(back * vTime * 11.0, 2.0)) * step(head, 1.1);
         float body = 1.0 - vSide * vSide;
         vec3 c = vColor * 0.3 + vec3(1.3, 0.68, 0.22) * tail * 0.7 + vec3(2.8, 1.8, 0.8) * spark;
         c += vec3(1.4, 0.8, 0.3) * wave(vDepth) * 0.6;
         gl_FragColor = vec4(c * body * mix(0.35, 1.0, vThin) * smoothstep(2.0, 8.0, vDepth) * depthFade(vDepth) * uInside, 1.0);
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
const createRings = material => {
  const group = new Group();
  const metal = new MeshStandardMaterial({ color: 0xe0a650, metalness: 1, roughness: 0.2, transparent: true });
  const glow = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffb04a,
    emissiveIntensity: 4,
    transparent: true,
  });
  const rings = [1, 0.76, 0.52].map(radius => new Mesh(new TorusGeometry(radius, 0.034, 16, 120), metal));
  // м'яке сяйво навколо ядра
  const halo = new Mesh(
    new PlaneGeometry(1.7, 1.7),
    material(
      'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      `uniform float uTime; uniform float uGlow; varying vec2 vUv;
       void main() {
         float r = length(vUv);
         float light = exp(-r * 9.0) * 1.6 + exp(-r * 3.6) * 0.22;
         light *= smoothstep(1.0, 0.4, r) * (0.92 + 0.08 * sin(uTime * 1.7));
         gl_FragColor = vec4(vec3(1.5, 0.78, 0.26) * light * uGlow, 1.0);
       }`
    )
  );
  group.add(new Mesh(new SphereGeometry(0.07, 24, 16), glow), halo, ...rings);

  const animate = (time, alpha) => {
    metal.opacity = alpha;
    glow.opacity = alpha;
    halo.material.uniforms.uGlow.value = alpha;
    rings.forEach((ring, i) => {
      ring.rotation.set(time * (0.22 + i * 0.13) + i, time * (0.3 - i * 0.08) + i * 1.3, 0);
    });
  };
  return { group, animate };
};

export const createNeuralSpace = shared => {
  const uniforms = { uMorph: { value: 0 }, uWave: { value: 0 }, ...shared };
  // мережа має власну яскравість: за фразою Vision вона відступає на другий план
  const netUniforms = { ...uniforms, uInside: { value: 0 } };
  const createFactory = values => (vertexShader, fragmentShader, isSolid) =>
    new ShaderMaterial({
      uniforms: values,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      ...(isSolid ? {} : { blending: AdditiveBlending, side: DoubleSide }),
    });

  const group = new Group();
  const material = createFactory(uniforms);
  const network = createNetwork(createFactory(netUniforms));
  network.forEach(object => {
    object.frustumCulled = false;
  });
  const rings = createRings(createFactory({ uTime: shared.uTime, uGlow: { value: 0 } }));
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

  // hasFilm — позаду грає кіно з нейронами: сітка лише додає глибини й живих імпульсів
  const update = (time, { u, inside }, morph, pointer, hasFilm) => {
    group.visible = inside > 0.001 || morph > 0.001;
    uniforms.uMorph.value = hasFilm ? 0 : morph;
    network[2].visible = !hasFilm;
    // дорогою до наступного слайда хвиля світла біжить попереду камери
    const leg = u > STATIONS.vision ? smooth(0.1, 0.8, u - Math.floor(u)) : 0;
    uniforms.uWave.value = leg < 1 ? leg : 0;
    const nearVision = 1 - smooth(0.15, 0.7, Math.abs(u - STATIONS.vision));
    const shown = hasFilm ? smooth(4.25, 5, u) * 0.8 : inside;
    netUniforms.uInside.value = shown * (1 - 0.5 * nearVision);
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
