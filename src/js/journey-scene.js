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
import { STACKED_ASPECT, STATIONS, isReduced, isTouch, smooth, state } from './journey-state';
import { createFilm, loadFilm } from './intro-film';
import { createNeuralSpace } from './neural-space';
import { createParallax } from './parallax-layers';
import { loadFirstTextures, loadLaterTextures } from './scene-textures';
import { createTitle } from './title-letters';

const FOV = 45;
const MAX_RATIO = 1.5;
const MIN_RATIO = isTouch ? 0.8 : 0.65;
const FILM_MIN_RATIO = isTouch ? 1 : 0.85; // кіно має лишатися чітким: нижче не опускаємось
const SLOW_FRAME = 0.0205; // середній кадр довший — відеокарта не встигає, с
const FAST_FRAME = 0.0176; // коротший — є запас

const homePinRef = document.querySelector('#home .stage-pin');

// «Лінза»: код спільний для окремого проходу й для фінального кадру кіно
const LENS = `
    uniform sampler2D tDiffuse; uniform float uWarp, uAspect, uMenu, uRush; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    // дзеркалимо краї, щоб вигин не тягнув смуги з-за меж кадру
    vec3 read(vec2 uv) { return texture2D(tDiffuse, 1.0 - abs(1.0 - abs(uv))).rgb; }
    vec3 throughLens(vec2 vUv) {
      vec2 p = vUv - 0.5; float r = length(p * vec2(uAspect, 1.0));
      vec2 bend = p * uWarp * (r * r * 1.5 - 0.38 + sin(r * 26.0 - uWarp * 8.0) * 0.05);
      vec2 split = p * uWarp * r * 0.06;
      vec2 uv = vUv - bend;
      vec3 c = read(uv);
      if (uMenu > 0.01) {
        vec3 sum = c;
        for (int i = 1; i < 16; i++) {
          float k = float(i), a = k * 2.39996;
          sum += read(uv + vec2(cos(a) / uAspect, sin(a)) * sqrt(k / 15.0) * 0.011 * uMenu);
        }
        c = sum / 16.0 * (1.0 - uMenu * 0.62);
      }
      if (uWarp > 0.005) {
        vec3 fringe = max(read(uv - split) - c, 0.0) + max(read(uv + split) - c, 0.0);
        c += dot(fringe, vec3(0.33)) * vec3(0.9, 0.42, 0.1);
      }
      // політ між слайдами: світло тягнеться від центра до країв, як у русі
      if (uRush > 0.01) {
        vec2 reach = p * uRush * smoothstep(0.05, 0.7, r) * 0.3;
        float jitter = hash(gl_FragCoord.xy);
        vec3 sum = c, total = vec3(1.0);
        const float STEPS = ${isTouch ? '6.0' : '9.0'};
        for (float i = 0.0; i < STEPS; i++) {
          float k = (i + jitter) / STEPS;
          // ближчі кроки тепліші, дальші холодніші: легка кольорова облямівка без зайвих вибірок
          vec3 weight = vec3(1.15 - k * 0.8, 1.0 - k * 0.6, 0.85 - k * 0.4);
          sum += read(uv - reach * k) * weight;
          total += weight;
        }
        c = sum / total * (1.0 + uRush * r * 0.5);
      }
      return c;
    }`;

// «Лінза» перед камерою: вигин скла в момент проходу,
// розмиття й темрява, коли відкрите меню
const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uMenu: { value: 0 },
    uWarp: { value: 0 },
    uRush: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `${LENS}
    void main() { gl_FragColor = vec4(throughLens(vUv), 1.0); }`,
};

// Віддаємо керування браузеру, щоб підготовка сцени не заморожувала сторінку
const pause = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

// Дрібний крок для екрана завантаження: part — яка частина етапу вже готова (0…1)
const report = (stage, part) => document.dispatchEvent(new CustomEvent('scenestep', { detail: { stage, part } }));

// Репетиція: проганяємо work(), але замість малювання лише віддаємо шейдери на
// компіляцію. Відеодрайвер збирає їх паралельно, а сторінка тим часом жива.
const rehearse = (renderer, work) => {
  const { render } = renderer;
  renderer.render = (scene, camera) => renderer.compile(scene, camera);
  try {
    work();
  } finally {
    renderer.render = render;
  }
};
const whenCompiled = async renderer => {
  while (!renderer.info.programs.every(program => program.isReady())) await pause(10);
};

// Фінальна обробка кадру, як у кіно: промені від розжареної нитки,
// віньєтка (кути темніші) і ледь помітне плівкове зерно
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRays: { value: 0 },
    uCenter: { value: new Vector2(0.5, 0.5) },
    uAspect: { value: 1 },
    uTime: { value: 0 },
  },
  vertexShader: LensShader.vertexShader,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uRays, uAspect, uTime; uniform vec2 uCenter; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (uRays > 0.01) {
        vec2 step = (vUv - uCenter) * 0.032;
        vec2 uv = vUv;
        vec3 rays = vec3(0.0);
        float weight = 1.0;
        for (int i = 0; i < 24; i++) {
          uv -= step;
          rays += max(texture2D(tDiffuse, uv).rgb - 0.75, 0.0) * weight;
          weight *= 0.93;
        }
        c += rays * vec3(1.0, 0.8, 0.55) * uRays * 0.07;
      }
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      c *= 1.0 - 0.42 * smoothstep(0.38, 1.15, length(p) / max(1.0, uAspect * 0.62));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) * 0.006;
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

// Те саме для кіно, але за один прохід: лінза, віньєтка, зерно й вивід на екран.
// Сяйво вже зняте у фільмі, тож bloom не потрібен. Удвічі легше для відеокарти,
// тому картинка лишається в повній роздільності.
const FilmOutputShader = {
  uniforms: { ...LensShader.uniforms, uTime: { value: 0 } },
  vertexShader: LensShader.vertexShader,
  fragmentShader: `${LENS}
    uniform float uTime;
    void main() {
      vec3 c = throughLens(vUv);
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      c *= 1.0 - 0.3 * smoothstep(0.38, 1.15, length(p) / max(1.0, uAspect * 0.62));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) * 0.006;
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

// Теплі студійні панелі, що відбиваються в металі цоколя й кілець
const createRoom = () => {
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
  return room;
};

export const initScene = async (canvasRef, context) => {
  const texturesLoading = loadFirstTextures(); // качаються, поки будуємо моделі
  let isWaitingFilm = false; // усе інше готове — на екрані завантаження видно, як качається фільм
  const filmLoading = loadFilm(part => {
    if (isWaitingFilm) report('sceneready', 0.6 + part * 0.2);
  }).catch(error => {
    console.warn('Intro film not loaded, 3D bulb instead:', error);
    return null;
  });
  const renderer = new WebGLRenderer({ canvas: canvasRef, context });
  // перевірка шейдерів щоразу чекає на відеокарту; вона потрібна лише під час розробки
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.toneMapping = ACESFilmicToneMapping;
  let ratio = Math.min(window.devicePixelRatio, MAX_RATIO);

  const scene = new Scene();
  // Карту відблисків віддаємо на компіляцію першою: вона готується, поки будуємо моделі
  const room = createRoom();
  const generator = new PMREMGenerator(renderer);
  let draft = null;
  rehearse(renderer, () => {
    draft = generator.fromScene(room, 0.03);
  });
  scene.environment = draft.texture;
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
    // текстури з kie.ai (підставляються, щойно завантажаться)
    uEnvMap: { value: null },
    uSmudge: { value: null },
    uNeurons: { value: null },
    uNebula: { value: null },
  };
  const bulb = createBulb(shared);
  report('sceneready', 0.2);
  await pause();
  const title = await createTitle();
  report('sceneready', 0.35);
  await pause();
  const space = createNeuralSpace(shared);
  report('sceneready', 0.5);
  await pause();
  const parallax = createParallax(shared);
  let film = null;
  let rush = 0; // розмиття руху між слайдами 0…1
  let lastU = 0;
  scene.add(parallax.group, bulb.group, title.group); // space додаємо пізніше, див. «Прогрів»

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: isTouch ? 2 : 4 }));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.55, 0.65, 0.9);
  let lens = new ShaderPass(LensShader);
  const world = new RenderPass(scene, camera);
  composer.addPass(world);
  composer.addPass(bloom);
  composer.addPass(lens);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  const startOffset = new Vector3();
  const bulbCenter = new Vector3();
  let brightFrom = 1.2; // з якої точки маршруту фон під логотипом світлий
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  const layout = () => {
    const width = canvasRef.clientWidth;
    const height = canvasRef.clientHeight;
    const aspect = width / height;
    const portrait = aspect < STACKED_ASPECT;
    brightFrom = portrait ? 1.15 : 1.8;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    bloom.setSize((width * ratio) / 2, (height * ratio) / 2); // світіння рахуємо в пів роздільності
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    shared.uScale.value = height * ratio;
    shared.uAspect.value = aspect;
    lens.uniforms.uAspect.value = aspect;
    grade.uniforms.uAspect.value = aspect;

    // Стартовий кадр: лампа праворуч і назва ліворуч; на телефоні лампа вгорі, назва знизу
    const viewHeight = 2 * Math.tan((FOV * Math.PI) / 360);
    // поки видно адресний рядок, екран нижчий за полотно: рахуємо від видимої частини
    const visible = Math.min(1, homePinRef.clientHeight / height) || 1; // 0, якщо подорож вимкнена
    const extra = portrait ? (START_DISTANCE + 1.5) / visible - START_DISTANCE : 0;
    const worldH = viewHeight * (START_DISTANCE + extra);
    const worldW = worldH * aspect;
    if (portrait) {
      const cameraY = (0.4 * visible - 0.5) * worldH;
      const titleWidth = Math.min(worldW * 0.72, worldH * 0.4);
      startOffset.set(0, cameraY, extra);
      title.layout({
        left: -titleWidth / 2,
        top: cameraY + (0.5 - 0.63 * visible) * worldH,
        width: titleWidth,
        portrait,
      });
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
    film?.layout(aspect);
  };

  const draw = (time, dt, isRehearsal) => {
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

    const ember = 0.1 + 0.03 * Math.sin(time * 2.1); // тліє, поки не почали гортати
    bulb.update({ heat: Math.max(ember, state.heat), alpha: 1 - state.inside, sparks: state.sparks });
    bulb.group.rotation.z = Math.sin(time * 0.5) * 0.006 * away;
    if (film && !isRehearsal) film.update(state.film, u);
    // швидкість польоту між станціями; біля самого тексту картинка завжди різка
    const between = u > STATIONS.vision ? Math.sin(Math.PI * (u - Math.floor(u))) ** 2 : 0;
    const speed = Math.min(1, Math.abs(u - lastU) / dt / 1.1) * between;
    lastU = u;
    rush += (speed - rush) * Math.min(1, dt * 9);

    // Біля нитки «прикриваємо діафрагму»: видно дріт та іскри, а не білу пляму
    const close = smooth(0.6, 1.8, u) * (1 - smooth(3.2, 4, u));
    bloom.strength = 0.5 - close * 0.3;
    renderer.toneMappingExposure = film ? 1 : 1 - close * 0.3;

    title.update(time, state.heat, 1 - smooth(0.8, 1.6, u));
    space.update(time, state, smooth(2.75, 4.3, u), { x: pointer.sx, y: pointer.sy }, Boolean(film));

    // світлий кадр біля нитки — логотип у шапці стає темним
    document.documentElement.classList.toggle('is-bright', !film && u > brightFrom && state.inside < 0.45);

    // промені — лише поки лампа зовні й розжарена
    bulbCenter.setFromMatrixPosition(bulb.group.matrixWorld).project(camera);
    grade.uniforms.uCenter.value.set(bulbCenter.x * 0.5 + 0.5, bulbCenter.y * 0.5 + 0.5);
    grade.uniforms.uRays.value = !film && bulbCenter.z < 1 ? state.heat * (1 - state.inside) * (1 - close * 0.4) : 0;
    grade.uniforms.uTime.value = time;
    lens.enabled = Boolean(film) || state.warp > 0.005 || state.menu > 0.01 || rush > 0.01;
    if (film) lens.uniforms.uTime.value = time;
    lens.uniforms.uRush.value = rush;
    lens.uniforms.uMenu.value = state.menu;
    lens.uniforms.uWarp.value = state.warp * (film ? 0.2 : 1); // у кіно скло вже справжнє
    composer.render(dt);
  };

  layout();

  // Прогрів у два кроки. Спершу лише перший екран (лампа й назва), щоб показати
  // його якнайшвидше; решту готуємо, поки його роздивляються.
  const drawAs = preset => {
    const current = { ...state };
    Object.assign(state, { u: 0, heat: 0, sparks: 0, warp: 0, inside: 0, menu: 0 }, preset);
    draw(2, 0.016, true);
    Object.assign(state, current);
  };
  const firstView = isReduced ? { u: 4.1, inside: 1 } : {};
  const nextViews = [
    { u: 0.5, heat: 1 },
    { u: 4.5, inside: 0.5, heat: 1, sparks: 1, warp: 1 },
    { u: STATIONS.vision, inside: 1, heat: 1, menu: 1 },
    { u: STATIONS.work2, inside: 1, heat: 1 },
    { u: STATIONS.services, inside: 1, heat: 1 },
  ];
  if (isReduced) scene.add(space.group);

  const textures = await texturesLoading;
  report('sceneready', 0.6);
  shared.uEnvMap.value = textures.env;
  bulb.setTextures(textures);
  isWaitingFilm = true;
  const video = await filmLoading;
  isWaitingFilm = false;
  if (video) {
    film = createFilm(video, shared);
    film.layout(canvasRef.clientWidth / canvasRef.clientHeight);
    scene.add(film.mesh);
    bulb.hideModel();
    parallax.useFilm();
    composer.passes.length = 0;
    lens = new ShaderPass(FilmOutputShader);
    lens.uniforms.uAspect.value = canvasRef.clientWidth / canvasRef.clientHeight;
    composer.addPass(world);
    composer.addPass(lens);
  }
  const laterLoading = loadLaterTextures().then(later => {
    shared.uSmudge.value = later.smudge;
    shared.uNeurons.value = later.neurons;
    shared.uNebula.value = later.nebula;
    // завантажуємо у відеокарту одразу, а не на першому кадрі з нейронами
    Object.values(later).forEach(texture => texture.image && renderer.initTexture(texture));
  });
  rehearse(renderer, () => drawAs(firstView));
  await whenCompiled(renderer);
  report('sceneready', 0.85);
  draft.dispose();
  scene.environment = textures.env.image
    ? generator.fromEquirectangular(textures.env).texture
    : generator.fromScene(room, 0.03).texture;
  generator.dispose();
  await pause();
  drawAs(firstView);
  await pause();

  // Менше руху: один спокійний кадр нейронного простору за текстом
  if (isReduced) {
    const drawStill = () => {
      Object.assign(state, { u: 4.1, inside: 1 });
      draw(8, 0.016);
    };
    drawStill();
    canvasRef.classList.add('is-ready');
    document.dispatchEvent(new Event('sceneready'));
    document.dispatchEvent(new Event('scenewarm'));
    window.addEventListener('resize', () => {
      layout();
      drawStill();
    });
    return;
  }

  let { innerWidth } = window;
  window.addEventListener('resize', () => {
    // адресний рядок телефона змінює лише висоту — сцену не чіпаємо
    if (window.innerWidth === innerWidth && isTouch) return;
    innerWidth = window.innerWidth;
    layout();
    // нові розміри очищають полотно — малюємо одразу, щоб не блимнуло порожнім кадром
    if (state.shown) draw(time, 0.016);
  });
  // подорож знову ввімкнули — перший екран рахуємо наново
  document.addEventListener('introchange', layout);
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  });

  let time = 0;
  // До 100% сцену повністю закриває екран завантаження: не малюємо її щокадру,
  // щоб відеокарта встигала плавно показувати лічильник
  let isCovered = document.documentElement.classList.contains('has-loader');
  document.addEventListener('loaderfull', () => {
    isCovered = false;
  });
  // екран завантаження зник — заголовок злітається вже на очах
  let isOpen = !document.documentElement.classList.contains('has-loader');
  let isTitleDone = false;
  document.addEventListener('loaderdone', () => {
    time = 0;
    isOpen = true;
  });
  let warmUp = null; // вигляд, який треба один раз намалювати непомітно, перед справжнім кадром
  let isWarm = false;
  let last = performance.now();
  let frames = 0;
  let spent = 0;
  let slowRounds = 0;
  let fastRounds = 0;
  let canRaise = true; // повертаємо роздільність лише раз, щоб вона не гойдалась
  const tick = now => {
    requestAnimationFrame(tick);
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(0.05, Math.max(0.001, raw));
    time += dt;
    if (isOpen && !isTitleDone && time >= title.getEnd()) {
      isTitleDone = true;
      document.dispatchEvent(new Event('titledone')); // для кнопки RUN
    }
    if (warmUp) {
      drawAs(warmUp.view);
      warmUp.resolve();
      warmUp = null;
    }
    // подорож прокручена або вимкнена — полотно сховане, не малюємо
    if (!state.shown) {
      film?.pause();
      return;
    }
    if (isCovered && document.documentElement.classList.contains('has-loader')) return;

    // Адаптивна якість: якщо відеокарта не встигає, зменшуємо роздільність.
    // До малювання: нова роздільність очищає полотно, і кадр одразу малюється наново
    // (інакше браузер показав би порожній кадр — помітне блимання)
    // перші секунди після завантаження не рахуємо: там важить ще сам старт сторінки
    if (isWarm && isTitleDone && raw < 0.1) {
      frames += 1;
      spent += raw;
    }
    if (frames >= 45) {
      const average = spent / frames;
      const lowest = film ? Math.min(FILM_MIN_RATIO, window.devicePixelRatio) : MIN_RATIO;
      const highest = Math.min(window.devicePixelRatio, MAX_RATIO);
      slowRounds = average > SLOW_FRAME ? slowRounds + 1 : 0;
      fastRounds = average < FAST_FRAME ? fastRounds + 1 : 0;
      if (slowRounds >= 2 && ratio > lowest) {
        canRaise = canRaise && ratio === highest;
        ratio = Math.max(lowest, ratio * 0.84);
        slowRounds = 0;
        layout();
      } else if (fastRounds >= 6 && ratio < highest && canRaise) {
        canRaise = false;
        ratio = Math.min(highest, ratio / 0.84);
        layout();
      }
      frames = 0;
      spent = 0;
    }
    draw(time, dt);
  };
  requestAnimationFrame(tick);
  canvasRef.classList.add('is-ready');
  document.dispatchEvent(new Event('sceneready'));

  scene.add(space.group);
  for (const [index, view] of nextViews.entries()) {
    rehearse(renderer, () => drawAs(view));
    await whenCompiled(renderer);
    await new Promise(resolve => {
      warmUp = { view, resolve };
    });
    report('scenewarm', (index + 1) / (nextViews.length + 1));
  }
  isWarm = true;
  await laterLoading;
  // ще один непомітний кадр нейронного простору — уже з усіма текстурами
  await new Promise(resolve => {
    warmUp = { view: nextViews[0], resolve };
  });
  document.dispatchEvent(new Event('scenewarm')); // усі вигляди подорожі готові
};
