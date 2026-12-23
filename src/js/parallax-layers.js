import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
} from 'three';
import { rand } from './journey-state';

// Паралакс: фон і три шари частинок, що рухаються з різною швидкістю.
// speed — яку частку руху камери повторює шар (1 = пролітає повз повністю).
const LAYERS = [
  { count: 420, box: [70, 44, 60], speed: 0.16, size: 0.1, alpha: 0.5 },
  { count: 240, box: [34, 22, 34], speed: 0.6, size: 0.085, alpha: 0.6 },
  { count: 34, box: [16, 11, 16], speed: 1.35, size: 0.85, alpha: 0.085 },
];

const createLayer = ({ count, box, speed, size, alpha }, index, shared) => {
  const position = [];
  const seed = [];
  for (let i = 0; i < count; i += 1) {
    const k = i * 3 + index * 5000;
    position.push(rand(k) * box[0], rand(k + 1) * box[1], rand(k + 2) * box[2]);
    seed.push(rand(k + 20000));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));

  const isBokeh = size > 0.5;
  const points = new Points(
    geometry,
    new ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        attribute float aSeed; uniform float uTime, uScale; uniform vec3 uCam; uniform vec2 uPointer;
        varying float vAlpha;
        void main() {
          vec3 box = vec3(${box.map(n => n.toFixed(2)).join(', ')});
          vec3 drift = vec3(sin(uTime * 0.1 + aSeed * 40.0), uTime * 0.06 + cos(uTime * 0.13 + aSeed * 30.0), 0.0) * 0.5;
          vec3 shift = uCam * ${speed.toFixed(2)} + vec3(uPointer, 0.0) * ${(speed * 1.3).toFixed(2)};
          vec3 rel = mod(position + drift - shift, box) - box * 0.5;
          vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
          float d = -mv.z;
          vec3 edge = 1.0 - smoothstep(0.36, 0.5, abs(rel) / box);
          vAlpha = edge.x * edge.y * edge.z * smoothstep(0.3, 2.0, d) * (0.6 + 0.4 * sin(uTime * 1.3 + aSeed * 60.0));
          gl_PointSize = clamp(${size.toFixed(3)} * (0.5 + aSeed) * uScale / max(d, 0.1), 1.2, 180.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float shape = ${isBokeh ? '1.0 - smoothstep(0.55, 1.0, r)' : 'pow(1.0 - r, 1.8)'};
          gl_FragColor = vec4(vec3(1.0, 0.7, 0.34) * shape * vAlpha * ${alpha.toFixed(3)}, 1.0);
        }`,
    })
  );
  points.frustumCulled = false;
  points.renderOrder = isBokeh ? 8 : 0;
  return points;
};

// Далекий серпанок: найповільніший шар, малюється на весь екран
const createBackdrop = shared => {
  const backdrop = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: shared,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `
        uniform float uTime, uInside, uAspect; uniform vec3 uCam; uniform vec2 uPointer; uniform sampler2D uNebula;
        varying vec2 vUv;
        float hash(vec2 p) { // без sin: інакше на деяких відеокартах видно шви між клітинками
          vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.2;
          p += uCam.xy * 0.03 + uPointer * 0.04 + vec2(uCam.z * 0.012, uCam.z * -0.007);
          float n = noise(p + uTime * 0.015) * 0.6 + noise(p * 2.3 - uTime * 0.02) * 0.3 + noise(p * 5.0) * 0.1;
          float haze = pow(n, 2.6) * mix(0.35, 1.5, uInside);
          vec3 c = mix(vec3(0.0022, 0.0016, 0.0011), vec3(0.06, 0.023, 0.006), haze);
          // туманність із kie.ai: заповнює екран і ледь зсувається з камерою
          const float NEBULA_ASPECT = 2.33;
          vec2 q = (vUv - 0.5) * vec2(min(1.0, uAspect / NEBULA_ASPECT), min(1.0, NEBULA_ASPECT / uAspect)) * 0.82;
          q += vec2(uCam.x * 0.004 - uCam.z * 0.0016, uCam.y * 0.004) + uPointer * 0.012;
          vec3 nebula = texture2D(uNebula, q + 0.5).rgb;
          c += nebula * nebula * mix(0.06, 0.9, uInside) * (0.85 + 0.3 * n);
          c += (hash(gl_FragCoord.xy) - 0.5) * 0.0016; // дизеринг проти смуг
          gl_FragColor = vec4(max(c, 0.0), 1.0);
        }`,
    })
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  return backdrop;
};

export const createParallax = shared => {
  const group = new Group();
  const backdrop = createBackdrop(shared);
  const layers = LAYERS.map((layer, i) => createLayer(layer, i, shared));
  group.add(backdrop, ...layers);
  // у кіно вже є справжній фон і розмиті порошинки: лишаємо тільки дрібний пил
  const useFilm = () => {
    backdrop.visible = false;
    layers.at(-1).visible = false;
  };
  return { group, useFilm };
};
