import { LinearFilter, Matrix3, Mesh, PlaneGeometry, ShaderMaterial, Texture, Vector2, Vector3, VideoTexture } from 'three';
import diveUrl from '../video/dive.h264?url';
import diveSmallUrl from '../video/dive-small.h264?url';
import diveTallUrl from '../video/dive-tall.h264?url';
import diveVideoUrl from '../video/dive-small.mp4';
import diveTallVideoUrl from '../video/dive-tall.mp4';
import neuronsUrl from '../video/neurons.h264?url';
import neuronsSmallUrl from '../video/neurons-small.h264?url';
import neuronsLiteUrl from '../video/neurons-lite.h264?url';
import neuronsVideoUrl from '../video/neurons-small.mp4';
import { canDecodeFrames, createFrameReader, createLoopPlayer, hasFastDecoder } from './film-frames';
import { STACKED_ASPECT, STATIONS, smooth } from './journey-state';

// Кіно всередині 3D-сцени (Seedance 2.6 у kie.ai, 1080p).
// dive — політ крізь лампу: кадр вибирає прокрутка, а не час.
// neurons — живий нейронний простір, що безперервно грає за текстами.
// Останній кадр польоту збігається з першим кадром нейронів, тому стику не видно.
const FPS = 24;
const NEURONS_FPS = 30;
const LITE_FPS = 15; // комп'ютер без апаратного декодера: рідші кадри, проміжні домальовує відеокарта
const FILM_ASPECT = 16 / 9;
const TALL_ASPECT = 800 / 1080; // вертикальна версія польоту: лампа завжди в центрі кадру
// де нитка лампи по ширині широкого кадру; крок — 1/12 польоту
const BULB_PATH = [0.732, 0.722, 0.709, 0.692, 0.67, 0.641, 0.605, 0.553, 0.5, 0.5, 0.5, 0.5, 0.5];
const PORTRAIT_ZOOM = 1.6; // на телефоні перший кадр віддалений: лампа вгорі, назва під нею
const LOAD_MS = 12000; // довше відео не чекаємо — тоді показуємо 3D-лампу
const DECODER_MS = 3000; // декодер мовчить довше — беремо звичайне відео

// Кожен слайд бачить нейрони з іншого боку: віддзеркалення, зсув і темна пляма під текстом
const VIEWS = [
  { flip: [1, 1], pan: [0, 0], shade: [0.5, 0.5, 0.82] }, // vision — текст по центру
  { flip: [-1, 1], pan: [0.02, 0], shade: [0.3, 0.5, 0.62] },
  { flip: [1, -1], pan: [-0.02, 0], shade: [0.7, 0.5, 0.62] },
  { flip: [-1, -1], pan: [0.02, 0], shade: [0.3, 0.5, 0.62] },
  { flip: [1, 1], pan: [0, 0.02], shade: [0.3, 0.5, 0.5] },
  { flip: [-1, 1], pan: [0, 0], shade: [0.5, 0.5, 0.5] },
];

// Сцену наприкінці обробляє ACES (кіношна крива). Фільм уже має готові кольори,
// тому віддаємо його через обернену криву: на екрані він виглядає так, як знятий,
// а яскраві місця стають по-справжньому яскравими й світяться.
const toGlsl = matrix => `mat3(${matrix.elements.map(n => n.toFixed(6)).join(', ')})`;
const ACES_IN = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const ACES_OUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const INVERSE_TONE = `
  vec3 untone(vec3 screen) {
    vec3 y = screen * (screen * (screen * 0.305306011 + 0.682171111) + 0.012522878); // sRGB → лінійний
    y = clamp(${toGlsl(ACES_OUT.clone().invert())} * min(y, 0.96), 0.0, 0.95);
    vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -0.000090537 - 0.238081 * y;
    vec3 v = (-b + sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);
    return max(${toGlsl(ACES_IN.clone().invert())} * v * 0.6, 0.0);
  }`;

const CODEC = { codec: 'avc1.640028', optimizeForLatency: true };

const loadVideo = async (url, isLoop) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Video ${response.status}`);
  const video = document.createElement('video');
  Object.assign(video, { muted: true, playsInline: true, loop: isLoop, preload: 'auto', disableRemotePlayback: true });
  video.setAttribute('playsinline', ''); // iPhone: не відкривати на весь екран
  // увесь файл у пам'яті: перехід на будь-який кадр не чекає мережі
  video.src = URL.createObjectURL(await response.blob());
  await new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', resolve, { once: true });
    video.addEventListener('error', () => reject(new Error('Video not supported')), { once: true });
    video.load();
  });
  return video;
};
const inTime = promise =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('Video too slow')), LOAD_MS))]);

const prepare = texture => {
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
};
const createTexture = video => {
  const texture = prepare(new VideoTexture(video));
  video.addEventListener('seeked', () => {
    texture.needsUpdate = true; // на паузі не всі браузери самі повідомляють про новий кадр
  });
  texture.needsUpdate = true; // перший кадр показуємо одразу, не чекаючи прокрутки
  return texture;
};

// Завантаження частинами: екран завантаження бачить справжній прогрес
const download = async (url, onPart) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Film ${response.status}`);
  const size = Number(response.headers.get('content-length'));
  if (!size || !response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const parts = [];
  let loaded = 0;
  for (let { done, value } = await reader.read(); !done; { done, value } = await reader.read()) {
    parts.push(value);
    loaded += value.length;
    onPart(Math.min(1, loaded / size));
  }
  return new Blob(parts).arrayBuffer();
};

const decodeDive = async (url, onPart) => {
  const buffer = await download(url, onPart);
  const texture = prepare(new Texture());
  let reader = null;
  await new Promise((resolve, reject) => {
    reader = createFrameReader(buffer, CODEC, {
      onFrame: frame => {
        texture.image = frame;
        texture.needsUpdate = true;
        resolve();
      },
      onError: reject,
    });
    reader.show(0);
    setTimeout(() => reject(new Error('Decoder is silent')), DECODER_MS);
  }).catch(error => {
    reader.close();
    throw error;
  });
  return {
    texture,
    show: progress => reader.show(Math.round(progress * (reader.count - 1))),
    close: () => {
      reader.close();
      texture.dispose();
    },
  };
};

// Старий браузер: перемотуємо звичайне відео
const seekDive = async url => {
  const video = await loadVideo(url, false);
  const texture = createTexture(video);
  return {
    texture,
    show: progress => {
      const time = progress * (video.duration - 1 / FPS) + 0.5 / FPS;
      // новий кадр просимо, лише коли готовий попередній: черга не росте
      if (!video.seeking && Math.abs(video.currentTime - time) > 0.6 / FPS) video.currentTime = time;
    },
    close: () => {
      URL.revokeObjectURL(video.src);
      video.removeAttribute('src');
      video.load();
      texture.dispose();
    },
  };
};

// Нейрони: { textures: [попередній, поточний], play(now) → перелив 0…1, pause(), rewind() }
const decodeNeurons = async (url, fps) => {
  const buffer = await download(url, () => {});
  const textures = [prepare(new Texture()), prepare(new Texture())];
  let player = null;
  await new Promise((resolve, reject) => {
    player = createLoopPlayer(buffer, CODEC, {
      fps,
      onFrame: frame => {
        // новий кадр лягає на місце старішого, і текстури міняються ролями
        textures.reverse();
        textures[1].image = frame;
        textures[1].needsUpdate = true;
        resolve();
      },
      onError: reject,
    });
    player.feed();
    setTimeout(() => reject(new Error('Decoder is silent')), DECODER_MS);
  }).catch(error => {
    player.close();
    throw error;
  });
  return { textures, play: player.play, pause: () => {}, rewind: player.rewind };
};

// Старий браузер: звичайне відео по колу
const playNeurons = async url => {
  const video = await loadVideo(url, true);
  let isBlocked = false;
  // енергозбереження на iPhone не дає відео стартувати самому — пробуємо ще раз після дотику
  window.addEventListener('touchend', () => {
    isBlocked = false;
  }, { passive: true });
  const texture = createTexture(video);
  return {
    textures: [texture, texture],
    play: () => {
      if (video.paused && !isBlocked) {
        video.play().catch(({ name }) => {
          isBlocked = name === 'NotAllowedError';
        });
      }
      return 1;
    },
    pause: () => {
      if (!video.paused) video.pause();
    },
    rewind: () => {
      video.currentTime = 0;
    },
  };
};

const loadNeurons = async () => {
  if (await canDecodeFrames(CODEC)) {
    const isFast = await hasFastDecoder(CODEC);
    const fastUrl = (await needsSmall()) ? neuronsSmallUrl : neuronsUrl;
    const neurons = await decodeNeurons(isFast ? fastUrl : neuronsLiteUrl, isFast ? NEURONS_FPS : LITE_FPS).catch(() => null);
    if (neurons) return neurons;
  }
  return playNeurons(neuronsVideoUrl);
};

const isTallScreen = aspect => aspect < STACKED_ASPECT;
// 720p — для телефонів і для комп'ютерів, де відео декодує процесор (так само вибирає vite.config.js)
const needsSmall = async () =>
  Math.min(window.innerWidth, window.innerHeight) * Math.min(2, window.devicePixelRatio) < 900 || !(await hasFastDecoder(CODEC));

// Політ під форму екрана: { isTall, texture, show(progress), close() }
const loadDive = async (isTall, onPart = () => {}) => {
  let dive = null;
  if (await canDecodeFrames(CODEC)) {
    const wideUrl = (await needsSmall()) ? diveSmallUrl : diveUrl;
    dive = await decodeDive(isTall ? diveTallUrl : wideUrl, onPart).catch(() => null);
  }
  dive ??= await seekDive(isTall ? diveTallVideoUrl : diveVideoUrl);
  return { isTall, ...dive };
};

export const loadFilm = async onPart => {
  const { saveData, effectiveType = '' } = navigator.connection ?? {};
  if (saveData || effectiveType.includes('2g')) throw new Error('Slow or limited connection');
  const dive = await inTime(loadDive(isTallScreen(window.innerWidth / window.innerHeight), onPart));
  // нейрони потрібні пізніше: качаємо після польоту, щоб не забирати в нього швидкість
  const neuronsLoading = loadNeurons().catch(() => null);
  return { dive, neuronsLoading };
};

export const createFilm = ({ dive: firstDive, neuronsLoading }, shared) => {
  let dive = firstDive;
  const uniforms = {
    uPointer: shared.uPointer,
    uDive: { value: dive.texture },
    uNeuronsA: { value: new Texture() }, // попередній кадр циклу
    uNeuronsB: { value: new Texture() }, // поточний
    uBlend: { value: 1 },
    uCrop: { value: new Vector2(1, 1) },
    uCenter: { value: new Vector2(0.5, 0.5) },
    uCover: { value: new Vector2(1, 1) },
    uFade: { value: 0 }, // 1 — навколо кадру видно темряву (портретні екрани)
    uTurn: { value: 0 }, // 1 — нейрони повернуті на 90°: на вертикальному екрані видно весь кадр
    uMix: { value: 0 }, // 0 — політ, 1 — нейрони
    uLeg: { value: 0 }, // шлях між двома слайдами 0…1
    uFlipA: { value: new Vector2(1, 1) },
    uFlipB: { value: new Vector2(1, 1) },
    uPanA: { value: new Vector2() },
    uPanB: { value: new Vector2() },
    uShade: { value: new Vector3(0.5, 0.5, 0) },
  };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D uDive, uNeuronsA, uNeuronsB; uniform float uBlend;
        uniform vec2 uPointer, uCrop, uCenter, uCover, uFlipA, uFlipB, uPanA, uPanB;
        uniform vec3 uShade; uniform float uMix, uLeg, uFade, uTurn;
        varying vec2 vUv;
        ${INVERSE_TONE}
        vec2 mirror(vec2 uv) { return 1.0 - abs(1.0 - abs(uv)); }
        vec3 plan(vec2 flip, vec2 pan, float zoom) {
          vec2 p = (vUv - 0.5) * uCover / zoom * 0.95 + uPointer * 0.008;
          p = mix(p, vec2(p.y, -p.x), uTurn) + pan;
          vec2 at = mirror(p * flip + 0.5);
          return mix(texture2D(uNeuronsA, at).rgb, texture2D(uNeuronsB, at).rgb, uBlend);
        }
        void main() {
          vec3 c = vec3(0.0);
          if (uMix < 1.0) {
            vec2 uv = (vUv - 0.5) * uCrop + uCenter + uPointer * 0.006;
            c = texture2D(uDive, uv).rgb;
            vec2 side = smoothstep(vec2(0.0), vec2(0.12), vec2(uv.y, min(uv.x, 1.0 - uv.x)));
            c *= mix(1.0, side.x * side.y, uFade); // за межами кадру — темрява
          }
          if (uMix > 0.0) {
            // крізь один план пролітаємо, з глибини випливає наступний
            float leave = smoothstep(0.12, 0.72, uLeg);
            vec3 n = vec3(0.0);
            if (leave < 1.0) n += plan(uFlipA, uPanA, (1.0 + uLeg * uLeg * 2.4) * mix(1.0, 0.7 + 0.3 * uMix, uTurn)) * (1.0 - leave);
            if (leave > 0.0) n += plan(uFlipB, uPanB, 1.0 - 0.34 * pow(1.0 - uLeg, 2.0)) * leave;
            c = mix(c, n, uMix);
          }
          vec2 q = (vUv - uShade.xy) * vec2(1.3, 1.3);
          float shade = uShade.z * exp(-dot(q, q) * dot(q, q) * 18.0);
          // у тіні спалахи нейронів стають бурштиновими, а не сірими: текст поверх них читається
          c *= mix(vec3(1.0), vec3(0.95, 0.66, 0.36), min(1.0, shade * 1.8)) * (1.0 - shade);
          gl_FragColor = vec4(untone(c), 1.0);
        }`,
    })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -9;

  let neurons = null;
  let isPlaying = false;
  neuronsLoading.then(loaded => {
    if (!loaded) return;
    neurons = loaded;
  });

  let aspect = FILM_ASPECT;
  let wanted = dive.isTall;
  const layout = value => {
    aspect = value;
    const isTall = isTallScreen(aspect);
    const shape = isTall ? 1 / FILM_ASPECT : FILM_ASPECT;
    uniforms.uTurn.value = isTall ? 1 : 0;
    uniforms.uCover.value.set(Math.min(1, aspect / shape), Math.min(1, shape / aspect));
    // телефон повернули: беремо версію польоту під нову форму екрана, стара поки що лишається
    if (isTall === wanted) return;
    wanted = isTall;
    loadDive(isTall)
      .then(next => {
        if (wanted !== next.isTall || dive.isTall === next.isTall) {
          next.close();
          return;
        }
        dive.close();
        dive = next;
        uniforms.uDive.value = next.texture;
      })
      .catch(() => {});
  };

  const bulbAt = progress => {
    const at = progress * (BULB_PATH.length - 1);
    const index = Math.min(BULB_PATH.length - 2, Math.floor(at));
    return BULB_PATH[index] + (BULB_PATH[index + 1] - BULB_PATH[index]) * (at - index);
  };

  const frameAt = (progress, blend) => {
    const shape = dive.isTall ? TALL_ASPECT : FILM_ASPECT;
    const x = Math.min(1, aspect / shape);
    const y = Math.min(1, shape / aspect);
    if (isTallScreen(aspect)) {
      const near = smooth(0.12, 0.55, progress); // наскільки камера вже біля лампи
      // наприкінці кадр ще трохи наближається — і крізь нього видно нейрони
      const zoom = (PORTRAIT_ZOOM + (1 - PORTRAIT_ZOOM) * near) * (1 - 0.3 * blend);
      uniforms.uFade.value = 1 - near;
      uniforms.uCrop.value.set(x * zoom, y * zoom);
      const bulb = dive.isTall ? 0.5 : bulbAt(progress);
      uniforms.uCenter.value.set(bulb, 1 - y * zoom * (0.5 + blend * 0.2));
      return;
    }
    // на вужчих екранах кадр обрізаємо так, щоб лампа лишилася праворуч від назви
    uniforms.uFade.value = 0;
    uniforms.uCrop.value.set(x, y);
    uniforms.uCenter.value.set(0.5 + (dive.isTall ? 0 : (bulbAt(progress) - 0.5) * (1 - x)), 0.5);
  };

  const play = isNeeded => {
    if (isNeeded) {
      uniforms.uBlend.value = neurons.play(performance.now());
      [uniforms.uNeuronsA.value, uniforms.uNeuronsB.value] = neurons.textures;
    } else if (isPlaying) neurons?.pause();
    isPlaying = isNeeded;
  };

  // progress — кадр польоту 0…1, u — точка маршруту камери
  const update = (progress, u) => {
    dive.show(progress);
    const portrait = isTallScreen(aspect);
    const blend = neurons ? smooth(portrait ? 3.4 : 4, portrait ? 4.4 : 4.7, u) : 0;
    frameAt(progress, blend);
    // повернулись до лампи: наступного разу цикл почнеться з кадру, яким закінчується політ
    if (blend === 0 && isPlaying) neurons.rewind();
    play(blend > 0);
    uniforms.uMix.value = blend;

    const route = Math.min(VIEWS.length - 1, Math.max(0, u - STATIONS.vision));
    const index = Math.min(VIEWS.length - 2, Math.floor(route));
    const leg = smooth(0.05, 0.95, route - index);
    const from = VIEWS[index];
    const to = VIEWS[index + 1];
    uniforms.uLeg.value = leg;
    uniforms.uFlipA.value.set(...from.flip);
    uniforms.uFlipB.value.set(...to.flip);
    uniforms.uPanA.value.set(...from.pan);
    uniforms.uPanB.value.set(...to.pan);
    const shown = smooth(4.3, 4.95, u);
    const shade = from.shade.map((value, i) => value + (to.shade[i] - value) * leg);
    // на вертикальному екрані текст першого й останнього слайдів по центру, решти — внизу
    const centred = Math.max(0, 1 - route) + Math.max(0, route - (VIEWS.length - 2));
    if (portrait) uniforms.uShade.value.set(0.5, 0.3 + 0.17 * centred, 0.72 * shown);
    else uniforms.uShade.value.set(shade[0], 1 - shade[1], shade[2] * shown);
  };

  return { mesh, layout, update, pause: () => play(false) };
};
