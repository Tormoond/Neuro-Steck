import { defineConfig } from 'vite';
import glob from 'glob';
import injectHTML from 'vite-plugin-html-inject';
import FullReload from 'vite-plugin-full-reload';

// 3D-сцена — окремий файл, який підключає JS. Підказуємо браузеру завантажувати
// його одразу, паралельно з основним кодом (якщо подорож не вимкнена).
const preloadScene = () => {
  let base = '/';
  return {
    name: 'preload-scene',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      enforce: 'post',
      transform(html, { bundle }) {
        const files = name =>
          Object.values(bundle)
            .filter(chunk => chunk.name === name)
            .map(({ fileName }) => base + fileName);
        // 3D (найважче) — лише якщо подорож увімкнена і рух у системі не вимкнено
        const scene = JSON.stringify([...files('journey-scene'), ...files('three')]);
        // текстури першого кадру 3D (студія й латунь) — паралельно зі скриптами
        const images = JSON.stringify(
          Object.values(bundle)
            .filter(({ type, name }) => type === 'asset' && ['studio-env.webp', 'brass.webp'].includes(name))
            .map(({ fileName }) => base + fileName)
        );
        // кінополіт під форму екрана (так само вибирає js/intro-film.js): качається одразу, а не після 3D
        const film = name => base + Object.values(bundle).find(file => file.type === 'asset' && file.name === name)?.fileName;
        const films = JSON.stringify(['dive-tall.h264', 'dive-small.h264', 'dive.h264'].map(film));
        return [
          ...files('journey').map(href => ({
            tag: 'link',
            attrs: { rel: 'modulepreload', crossorigin: true, href },
            injectTo: 'head',
          })),
          {
            tag: 'script',
            children: `if (!document.documentElement.classList.contains('is-intro-off') && !matchMedia('(prefers-reduced-motion: reduce)').matches) ${scene}.forEach(href => { const link = document.createElement('link'); link.rel = 'modulepreload'; link.crossOrigin = ''; link.href = href; document.head.append(link); }), ${images}.forEach(href => { const link = document.createElement('link'); link.rel = 'preload'; link.as = 'image'; link.crossOrigin = 'anonymous'; link.href = href; document.head.append(link); }), (() => {
  const { saveData, effectiveType = '' } = navigator.connection ?? {};
  if (saveData || effectiveType.includes('2g') || !('VideoDecoder' in window)) return;
  const [tall, small, wide] = ${films};
  const load = isFast => {
  const link = document.createElement('link');
  link.rel = 'preload'; link.as = 'fetch'; link.crossOrigin = 'anonymous';
  link.href = innerWidth / innerHeight < 1.1 ? tall : Math.min(innerWidth, innerHeight) * Math.min(2, devicePixelRatio) < 900 || !isFast ? small : wide;
  document.head.append(link);
  };
  VideoDecoder.isConfigSupported({ codec: 'avc1.640028', optimizeForLatency: true, hardwareAcceleration: 'prefer-hardware' }).then(({ supported }) => load(supported), () => load(false));
})();`,
            injectTo: 'head',
          },
        ];
      },
    },
  };
};

// Сайт відкриваємо саме в Google Chrome — окремим вікном, а не всередині редактора
const CHROME = { win32: 'chrome', darwin: 'google chrome' }[process.platform] ?? 'google-chrome';

export default defineConfig(({ command }) => {
  if (command === 'serve') process.env.BROWSER = CHROME;
  return {
    define: {
      [command === 'serve' ? 'global' : '_global']: {},
    },
    root: 'src',
    server: { open: true }, // npm run dev одразу відкриває сайт
    preview: { open: true },
    json: { stringify: true },
    build: {
      sourcemap: false, // карти коду не потрібні на сайті: збірка на ~3.7 МБ менша
      emptyOutDir: true, // старі файли не лишаються в збірці
      rollupOptions: {
        input: glob.sync('./src/*.html'),
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three')) {
              return 'three';
            }
            if (id.includes('node_modules')) {
              return 'vendor';
            }
          },
          entryFileNames: 'commonHelpers.js',
        },
      },
      outDir: '../dist',
    },
    plugins: [injectHTML(), FullReload(['./src/**/**.html']), preloadScene()],
  };
});
