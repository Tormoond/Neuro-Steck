import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createBulb } from './bulb-model';
import { START_DISTANCE, getPose } from './camera-path';
import { STATIONS, isReduced, smooth, state } from './journey-state';
import { createNeuralSpace } from './neural-space';
import { createParallax } from './parallax-layers';
import { createTitle } from './title-letters';

const FOV = 45;
const FINALE_DISTANCE = 8.5;
const MAX_RATIO = 1.5;
const MIN_RATIO = 0.65;

const canvasRef = document.querySelector('.js-scene');

// Прохід крізь скло: опуклий вигин і теплий ореол по контурах
const RefractionShader = {
  uniforms: { tDiffuse: { value: null }, uWarp: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uWarp, uAspect; varying vec2 vUv;
    // дзеркалимо краї, щоб вигин не тягнув смуги з-за меж кадру
    vec3 read(vec2 uv) { return texture2D(tDiffuse, 1.0 - abs(1.0 - abs(uv))).rgb; }
    void main() {
      vec2 p = vUv - 0.5; float r = length(p * vec2(uAspect, 1.0));
      vec2 bend = p * uWarp * (r * r * 1.5 - 0.38 + sin(r * 26.0 - uWarp * 8.0) * 0.05);
      vec2 split = p * uWarp * r * 0.06;
      vec3 c = read(vUv - bend);
      vec3 fringe = max(read(vUv - bend - split) - c, 0.0);
      fringe += max(read(vUv - bend + split) - c, 0.0);
      gl_FragColor = vec4(c + dot(fringe, vec3(0.33)) * vec3(0.9, 0.42, 0.1), 1.0);
    }`,
};

// Теплі студійні панелі, що відбиваються в металі цоколя й кілець
const createEnvironment = renderer => {
  const room = new Scene();
  [
    { position: [-6, 2, 3], size: [0.4, 7, 4], color: 0xffc98a, power: 6 },
    { position: [6, 1, 1], size: [0.4, 6, 2], color: 0xd97a2a, power: 4 },
    { position: [0, 7, 0], size: [6, 0.4, 3], color: 0xffe2b8, power: 2.5 },
    { position: [0, -6, 2], size: [8, 0.4, 2], color: 0x7a3a10, power: 1.5 },
  ].forEach(({ position, size, color, power }) => {
    const material = new MeshBasicMaterial({ color });
    material.color.multiplyScalar(power);
    const panel = new Mesh(new BoxGeometry(...size), material);
    panel.position.set(...position);
    room.add(panel);
  });
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.03);
  generator.dispose();
  return texture;
};

const initScene = () => {
  const renderer = new WebGLRenderer({ canvas: canvasRef, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  let ratio = Math.min(window.devicePixelRatio, MAX_RATIO);

  const scene = new Scene();
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.55;
  const camera = new PerspectiveCamera(FOV, 1, 0.02, 160);
  scene.add(camera, new AmbientLight(0xffe2bd, 0.16));

  // Значення, спільні для всіх шейдерів сцени
  const shared = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    uAspect: { value: 1 },
    uInside: { value: 0 },
    uCam: { value: new Vector3() },
    uPointer: { value: new Vector2() },
  };
  const bulb = createBulb(shared);
  const title = createTitle();
  const space = createNeuralSpace(shared);
  scene.add(createParallax(shared), bulb.group, title.group, space.group);

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.55, 0.65, 0.9);
  const refraction = new ShaderPass(RefractionShader);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(refraction);
  composer.addPass(new OutputPass());

  const startOffset = new Vector3();
  const finalePosition = new Vector3();
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  const layout = () => {
    const width = canvasRef.clientWidth;
    const height = canvasRef.clientHeight;
    const aspect = width / height;
    const portrait = aspect < 1.1;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    bloom.setSize((width * ratio) / 2, (height * ratio) / 2); // світіння рахуємо в пів роздільності
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    shared.uScale.value = height * ratio;
    shared.uAspect.value = aspect;
    refraction.uniforms.uAspect.value = aspect;

    // Стартовий кадр: лампа праворуч і назва ліворуч; на телефоні лампа вгорі, назва знизу
    const viewHeight = 2 * Math.tan((FOV * Math.PI) / 360);
    const extra = portrait ? 1.5 : 0;
    const worldH = viewHeight * (START_DISTANCE + extra);
    const worldW = worldH * aspect;
    if (portrait) {
      startOffset.set(0, -worldH * 0.1, extra);
      title.layout({ left: -worldW * 0.4, top: -worldH * 0.255, width: worldW * 0.7, portrait });
    } else {
      startOffset.set(-worldW * 0.23, 0.35, 0);
      title.layout({
        left: -worldW * 0.67,
        top: 0.12,
        width: Math.min(worldW * 0.49, worldW * 0.67 - 1.9),
        portrait,
      });
    }

    space.layout(viewHeight, aspect);

    const { position, quaternion } = getPose(STATIONS.contact);
    const finaleDistance = FINALE_DISTANCE * (portrait ? 1.3 : 1);
    const finaleH = viewHeight * finaleDistance;
    finalePosition
      .set(portrait ? 0 : finaleH * aspect * 0.24, portrait ? finaleH * 0.17 : 0, -finaleDistance)
      .applyQuaternion(quaternion)
      .add(position);
  };

  const draw = (time, dt) => {
    const { u } = state;
    getPose(u, camera.position, camera.quaternion);
    const away = 1 - smooth(0, 1.9, u);
    camera.position.addScaledVector(startOffset, away);

    // Паралакс від курсора; у мить проходу крізь нитку камера йде рівно
    const free = u < 4 ? 1 - smooth(1.2, 2, u) + smooth(3.4, 4, u) : 1;
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
    camera.translateX((pointer.sx * 0.35 + Math.sin(time * 0.31) * 0.06) * free);
    camera.translateY((-pointer.sy * 0.22 + Math.cos(time * 0.27) * 0.05) * free);
    camera.rotateY(-pointer.sx * 0.025 * free);
    camera.rotateX(-pointer.sy * 0.018 * free);

    shared.uTime.value = time;
    shared.uInside.value = state.inside;
    shared.uCam.value.copy(camera.position);
    shared.uPointer.value.set(pointer.sx, -pointer.sy);

    // Та сама лампа чекає наприкінці маршруту і вмикається, коли камера долітає
    const isFinale = u > 7;
    if (isFinale) {
      bulb.group.position.copy(finalePosition);
      bulb.update({ heat: 0.1 + state.finale * 0.85, alpha: smooth(9.2, 10.6, u), sparks: state.finale * 0.25 });
    } else {
      bulb.group.position.set(0, 0, 0);
      const ember = 0.1 + 0.03 * Math.sin(time * 2.1); // тліє, поки не почали гортати
      bulb.update({ heat: Math.max(ember, state.heat), alpha: 1 - state.inside, sparks: state.sparks });
    }
    bulb.group.rotation.z = isFinale ? 0 : Math.sin(time * 0.5) * 0.006 * away;

    // Біля нитки «прикриваємо діафрагму»: видно дріт та іскри, а не білу пляму
    const close = smooth(0.6, 1.8, u) * (1 - smooth(3.2, 4, u));
    bloom.strength = 0.5 - close * 0.3;
    renderer.toneMappingExposure = 1 - close * 0.3;

    title.update(time, state.heat, 1 - smooth(0.8, 1.6, u));
    space.update(time, state, smooth(2.75, 4.3, u), { x: pointer.sx, y: pointer.sy });

    refraction.enabled = state.warp > 0.005;
    refraction.uniforms.uWarp.value = state.warp;
    composer.render(dt);
  };

  layout();

  // Прогрів: компілюємо всі шейдери до першого скролу, щоб не було ривків
  const initial = { ...state };
  [
    { u: 0.5, heat: 1 },
    { u: 4.5, inside: 0.5, heat: 1, sparks: 1, warp: 1 },
    { u: STATIONS.work2, inside: 1, heat: 1 },
    { u: STATIONS.services, inside: 1, heat: 1 },
    { u: STATIONS.contact, inside: 1, finale: 1 },
  ].forEach(preset => {
    Object.assign(state, initial, preset);
    draw(2, 0.016);
  });
  Object.assign(state, initial);

  // Менше руху: один спокійний кадр нейронного простору за текстом
  if (isReduced) {
    const drawStill = () => {
      Object.assign(state, { u: 4.6, inside: 1 });
      draw(8, 0.016);
    };
    drawStill();
    canvasRef.classList.add('is-ready');
    window.addEventListener('resize', () => {
      layout();
      drawStill();
    });
    return;
  }

  let { innerWidth } = window;
  window.addEventListener('resize', () => {
    // адресний рядок телефона змінює лише висоту — сцену не чіпаємо
    if (window.innerWidth === innerWidth && window.matchMedia('(pointer: coarse)').matches) return;
    innerWidth = window.innerWidth;
    layout();
  });
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  });

  let time = 0;
  let last = performance.now();
  let frames = 0;
  let spent = 0;
  const tick = now => {
    requestAnimationFrame(tick);
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(0.05, Math.max(0.001, raw));
    time += dt;
    draw(time, dt);

    // Адаптивна якість: якщо відеокарта не встигає, зменшуємо роздільність
    if (raw < 0.25) {
      frames += 1;
      spent += raw;
    }
    if (frames >= 45) {
      if (spent / frames > 0.0205 && ratio > MIN_RATIO) {
        ratio = Math.max(MIN_RATIO, ratio * 0.84);
        layout();
      }
      frames = 0;
      spent = 0;
    }
  };
  requestAnimationFrame(tick);
  canvasRef.classList.add('is-ready');
};

if (canvasRef) {
  if (isReduced) document.documentElement.classList.add('is-static', 'no-webgl');
  try {
    initScene();
  } catch (error) {
    // Без WebGL лишається звичайна сторінка з текстом
    document.documentElement.classList.add('is-static', 'no-webgl');
    console.warn('3D scene disabled:', error);
  }
}
