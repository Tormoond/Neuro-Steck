import {
  EquirectangularReflectionMapping,
  LinearFilter,
  MirroredRepeatWrapping,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';
import brassUrl from '../img/scene/brass.webp';
import envUrl from '../img/scene/studio-env.webp';
import nebulaUrl from '../img/scene/nebula.webp';
import neuronsUrl from '../img/scene/neurons.webp';
import smudgeUrl from '../img/scene/glass-smudge.webp';

// Фотореалістичні текстури сцени (згенеровані в kie.ai, Nano Banana Pro):
// студія для відблисків, латунь цоколя, відбитки на склі, нейрони, туманність.
// Якщо файл не завантажився, сцена працює й без нього.
const loader = new TextureLoader();

const load = (url, setup) =>
  new Promise(resolve => {
    loader.load(
      url,
      texture => {
        setup(texture);
        resolve(texture);
      },
      undefined,
      () => resolve(new Texture())
    );
  });

const srgb = texture => {
  texture.colorSpace = SRGBColorSpace;
};

// Для першого кадру потрібні лише студія й латунь (вони ж змінюють шейдери)
export const loadFirstTextures = async () => {
  const [env, brass] = await Promise.all([
    load(envUrl, texture => {
      srgb(texture);
      texture.mapping = EquirectangularReflectionMapping;
      texture.generateMipmaps = false; // без мипмап на шві панорами немає смуги
      texture.minFilter = LinearFilter;
    }),
    load(brassUrl, texture => {
      srgb(texture);
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      texture.repeat.set(4, 1); // насічки йдуть по колу цоколя
    }),
  ]);
  return { env, brass };
};

// Решта потрібна далі в польоті — догружається, поки видно лампу
export const loadLaterTextures = async () => {
  const [smudge, neurons, nebula] = await Promise.all([
    load(smudgeUrl, texture => {
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
    }),
    load(neuronsUrl, srgb),
    load(nebulaUrl, texture => {
      srgb(texture);
      texture.wrapS = MirroredRepeatWrapping;
      texture.wrapT = MirroredRepeatWrapping;
    }),
  ]);
  return { smudge, neurons, nebula };
};
