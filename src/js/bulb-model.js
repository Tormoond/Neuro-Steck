import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  ShaderMaterial,
  SplineCurve,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { rand } from './journey-state';

// 3D-модель лампи Едісона. Центр нитки — у початку координат.

const HAIRPINS = 7;
const SPARKS = 420;

// Нитка «біляча клітка»: дріт ходить угору-вниз по колу
const filamentPoints = Array.from({ length: HAIRPINS * 2 + 1 }, (_, i) => {
  // зсув на пів кроку лишає проміжок навпроти камери, щоб вона пролетіла між дротами
  const angle = ((i + 0.5) / (HAIRPINS * 2)) * Math.PI * 2 + Math.PI / 2;
  const isTop = i % 2 === 0;
  const radius = isTop ? 0.2 : 0.4;
  return new Vector3(Math.cos(angle) * radius, isTop ? 0.62 : -0.72, Math.sin(angle) * radius);
});
export const filamentCurve = new CatmullRomCurve3(filamentPoints, false, 'catmullrom', 0.12);

const HEAT_RAMP = `
  vec3 heatColor(float h) {
    vec3 c = mix(vec3(0.02, 0.008, 0.003), vec3(0.75, 0.09, 0.01), smoothstep(0.0, 0.3, h));
    c = mix(c, vec3(2.6, 0.8, 0.1), smoothstep(0.25, 0.6, h));
    return mix(c, vec3(3.8, 1.95, 0.6), smoothstep(0.55, 1.0, h));
  }
`;

// Тіло обертання з профілю [радіус, висота]
const lathe = (points, segments, smoothCount) => {
  let profile = points.map(p => new Vector2(...p));
  if (smoothCount) profile = new SplineCurve(profile).getPoints(smoothCount);
  profile.forEach(p => {
    p.x = Math.max(0, p.x);
  });
  return new LatheGeometry(profile, segments);
};

const createGlass = (geometry, uniforms, side) =>
  new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms,
      side,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        varying vec3 vNormal, vView, vPos, vWorldPos, vWorldNormal; varying vec2 vUv;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalMatrix * normal; vView = -mv.xyz; vPos = position; vUv = uv;
          vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uHeat, uAlpha; uniform sampler2D uEnvMap, uSmudge;
        varying vec3 vNormal, vView, vPos, vWorldPos, vWorldNormal; varying vec2 vUv;
        void main() {
          vec3 n = normalize(vNormal), v = normalize(vView);
          float side = dot(n, v) < 0.0 ? -1.0 : 1.0;
          n *= side;
          float facing = clamp(dot(n, v), 0.0, 1.0);
          float fresnel = pow(1.0 - facing, 3.2);
          // справжня студія у відблисках (панорама з kie.ai)
          vec3 wn = vWorldNormal * side;
          vec3 r = reflect(normalize(vWorldPos - cameraPosition), wn);
          vec2 envUv = vec2(atan(r.z, r.x) / 6.2832 + 0.5, asin(clamp(r.y, -1.0, 1.0)) / 3.1416 + 0.5);
          vec3 studio = texture2D(uEnvMap, envUv).rgb;
          float reflectance = 0.04 + 0.96 * fresnel;
          vec3 rim = mix(vec3(1.0, 0.72, 0.36), vec3(0.85, 0.4, 0.12), smoothstep(-0.6, 0.6, n.x));
          vec3 color = rim * fresnel * (0.32 + uHeat * 0.3);
          color += studio * studio * reflectance * 1.6 * smoothstep(1.0, 5.0, length(vView));
          // пил і відбитки пальців на склі ловлять світло нитки
          float smudge = texture2D(uSmudge, vUv * vec2(3.0, 1.4)).r;
          color += vec3(1.0, 0.78, 0.5) * smudge * (0.025 + fresnel * 0.12 + uHeat * 0.22);
          // світло нитки розтікається по колбі
          float glow = exp(-dot(vPos.xy * vec2(1.0, 0.8), vPos.xy) * 1.1);
          color += vec3(1.0, 0.5, 0.13) * uHeat * (0.018 + glow * 0.05 + fresnel * 0.2);
          // біля самої камери скло зникає, щоб не перекривати кадр
          color *= smoothstep(0.05, 0.5, length(vView));
          gl_FragColor = vec4(color * uAlpha, 1.0);
        }`,
    })
  );

const createFilament = uniforms =>
  new Mesh(
    new TubeGeometry(filamentCurve, 520, 0.0105, 7),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: `
        varying vec2 vUv; varying vec3 vNormal;
        void main() {
          vUv = uv; vNormal = normalMatrix * normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uHeat, uTime, uAlpha; varying vec2 vUv; varying vec3 vNormal;
        ${HEAT_RAMP}
        void main() {
          // жар розповзається від середини дроту до країв
          float spread = abs(vUv.x - 0.5) * 2.0;
          float h = clamp(uHeat * 1.55 - spread * 0.55 * (1.0 - uHeat), 0.0, 1.0);
          h *= 0.95 + 0.05 * sin(uTime * 9.0 + vUv.x * 60.0);
          float coil = 0.72 + 0.28 * sin(vUv.x * 2600.0) * (1.0 - smoothstep(0.3, 1.5, fwidth(vUv.x * 2600.0)));
          vec3 cold = vec3(0.2, 0.14, 0.08) * pow(max(0.0, normalize(vNormal).x * -0.6 + 0.5), 2.0);
          gl_FragColor = vec4(cold + heatColor(h) * coil, uAlpha);
        }`,
    })
  );

// М'яке сяйво навколо нитки, завжди повернуте до камери
const createHalo = uniforms => {
  const halo = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: `
        varying vec2 vUv; varying float vNear;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vNear = smoothstep(0.4, 6.5, -c.z); // зблизька сяйво слабшає, щоб не засвітити кадр
          c.xy += position.xy * 13.0;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `
        uniform float uHeat, uAlpha; varying vec2 vUv; varying float vNear;
        void main() {
          float r = length(vUv);
          float edge = smoothstep(1.0, 0.2, r);
          float core = exp(-r * 13.0) * 0.55;
          float haze = exp(-r * 4.2) * 0.13;
          vec3 c = vec3(1.0, 0.62, 0.22) * core + vec3(0.95, 0.4, 0.09) * haze;
          gl_FragColor = vec4(c * edge * uHeat * uHeat * uAlpha * (0.12 + 0.88 * vNear), 1.0);
        }`,
    })
  );
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  return halo;
};

const createSparks = uniforms => {
  const origin = [];
  const velocity = [];
  const seed = [];
  for (let i = 0; i < SPARKS; i += 1) {
    const p = filamentCurve.getPoint(rand(i + 10));
    const angle = rand(i + 600) * Math.PI * 2;
    const speed = 0.35 + rand(i + 1200) * 1.5;
    origin.push(p.x, p.y, p.z);
    velocity.push(Math.cos(angle) * speed, 0.2 + rand(i + 1800) * 1.5, Math.sin(angle) * speed);
    seed.push(rand(i + 2400));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(origin, 3));
  geometry.setAttribute('aVelocity', new Float32BufferAttribute(velocity, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const sparks = new Points(
    geometry,
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        attribute vec3 aVelocity; attribute float aSeed;
        uniform float uTime, uSparks, uScale, uAlpha; varying float vLife, vOn;
        void main() {
          float clock = uTime * (0.35 + aSeed * 0.4) + aSeed * 17.0;
          float age = fract(clock), cycle = floor(clock);
          vOn = step(fract(sin(cycle * 12.9 + aSeed * 78.2) * 43758.5), uSparks - 0.001) * uAlpha;
          vLife = age;
          float t = age * 1.9;
          vec3 p = position + aVelocity * (1.0 - exp(-t * 1.5)) * 1.2;
          p.y -= 0.42 * t * t;
          p.x += sin(t * 6.0 + aSeed * 40.0) * 0.05 * t;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((0.06 - age * 0.034) * uScale / max(0.2, -mv.z), 1.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vLife, vOn;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0 || vOn < 0.01) discard;
          vec3 c = mix(vec3(4.5, 2.7, 1.0), vec3(1.8, 0.35, 0.03), vLife);
          gl_FragColor = vec4(c * pow(1.0 - r, 2.0) * (1.0 - vLife) * vOn, 1.0);
        }`,
    })
  );
  sparks.frustumCulled = false;
  sparks.renderOrder = 5;
  return sparks;
};

export const createBulb = shared => {
  const uniforms = { uHeat: { value: 0 }, uAlpha: { value: 1 }, uSparks: { value: 0 }, ...shared };
  const group = new Group();

  const brass = new MeshStandardMaterial({ color: 0xc08a45, metalness: 1, roughness: 0.3, transparent: true });
  const black = new MeshStandardMaterial({ color: 0x17120d, metalness: 0.35, roughness: 0.42, transparent: true });
  const wire = new MeshStandardMaterial({ color: 0x8a6a44, metalness: 1, roughness: 0.35, transparent: true });
  const solids = [brass, black, wire];

  // Колба: два боки окремо, щоб задня стінка малювалася першою
  const glassGeometry = lathe(
    [
      [0, -1.78],
      [0.3, -1.74],
      [0.7, -1.55],
      [1.0, -1.12],
      [1.12, -0.6],
      [1.05, -0.05],
      [0.86, 0.5],
      [0.64, 1.0],
      [0.48, 1.38],
      [0.43, 1.66],
    ],
    112,
    90
  );
  const back = createGlass(glassGeometry, uniforms, BackSide);
  const front = createGlass(glassGeometry, uniforms, FrontSide);
  back.renderOrder = 1;
  front.renderOrder = 3;

  // Скляна ніжка всередині
  const stem = createGlass(
    lathe(
      [
        [0, 0.62],
        [0.07, 0.64],
        [0.06, 0.85],
        [0.07, 1.1],
        [0.14, 1.35],
        [0.3, 1.6],
      ],
      40,
      40
    ),
    uniforms,
    FrontSide
  );
  stem.renderOrder = 2;

  // Різьба цоколя
  const thread = [];
  for (let i = 0; i <= 90; i += 1) {
    const t = i / 90;
    thread.push([0.445 + Math.sin(t * Math.PI * 2 * 4) * 0.026, 1.6 + t * 0.5]);
  }
  const base = new Mesh(lathe(thread, 72), brass);

  // Патрон і дріт
  const socket = new Mesh(
    lathe(
      [
        [0.46, 1.98],
        [0.545, 1.99],
        [0.56, 2.03],
        [0.56, 2.5],
        [0.545, 2.54],
        [0.5, 2.56],
        [0.5, 2.6],
        [0.47, 2.78],
        [0.36, 2.92],
        [0.16, 2.98],
        [0.13, 3.0],
        [0.12, 3.2],
        [0.04, 3.22],
      ],
      72
    ),
    black
  );
  const collar = new Mesh(
    lathe(
      [
        [0.562, 2.1],
        [0.578, 2.11],
        [0.578, 2.17],
        [0.562, 2.18],
      ],
      72
    ),
    brass
  );
  const cord = new Mesh(new CylinderGeometry(0.035, 0.035, 14, 12), black);
  cord.position.y = 10.1;
  group.add(base, socket, collar, cord);

  // Тримачі нитки
  filamentPoints.forEach((p, i) => {
    if (i % 2) return;
    const path = new CatmullRomCurve3([
      new Vector3(0, 0.78, 0),
      new Vector3(p.x * 0.6, 0.76, p.z * 0.6),
      p.clone(),
    ]);
    group.add(new Mesh(new TubeGeometry(path, 12, 0.005, 5), wire));
  });

  // Світло лампи трохи перед нею, щоб освітлювати передні грані літер
  const light = new PointLight(0xffb866, 0, 0, 1.1);
  light.position.set(0, 0, 1.6);
  // жар нитки зсередини: підсвічує низ цоколя й ніжку
  const inner = new PointLight(0xff9a3c, 0, 3.2, 2);
  inner.position.set(0, 0.55, 0);

  group.add(
    back,
    createFilament(uniforms),
    stem,
    front,
    createHalo(uniforms),
    createSparks(uniforms),
    light,
    inner
  );

  const update = ({ heat, alpha, sparks }) => {
    group.visible = alpha > 0.002;
    uniforms.uHeat.value = heat;
    uniforms.uAlpha.value = alpha;
    uniforms.uSparks.value = sparks;
    light.intensity = heat * heat * 26 * alpha;
    inner.intensity = heat * heat * 9 * alpha;
    solids.forEach(material => {
      material.opacity = alpha;
    });
  };

  // латунь із текстурою: колір і рельєф насічок
  const setTextures = ({ brass: brassMap }) => {
    if (!brassMap.image) return;
    brass.map = brassMap;
    brass.bumpMap = brassMap;
    brass.bumpScale = 0.6;
    brass.color.set(0xd8b27a);
    brass.needsUpdate = true;
  };

  // Лампу показує кіно: від моделі лишаємо тільки світло, що падає на літери назви
  const hideModel = () => {
    group.children.forEach(child => {
      if (!child.isLight) child.visible = false;
    });
  };

  return { group, update, setTextures, hideModel };
};
