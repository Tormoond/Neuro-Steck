# Архітектура проєкту (шаблон)

Цей файл описує, як розподіляти код і матеріали в проєкті. Він зроблений за
зразком проєкту **Watch-Shop** (Vite + HTML partials + чистий CSS + чистий
JavaScript).

> **Для ШІ-асистента:** коли створюєш новий проєкт або нову секцію, дотримуйся
> цієї структури, правил іменування та порядку підключення файлів. Не створюй
> файли поза описаними папками без потреби.

---

## 1. Дерево проєкту

```
project-name/
├── .github/
│   └── workflows/
│       └── deploy.yml          # автодеплой на GitHub Pages
├── src/                        # УВЕСЬ вихідний код (root для Vite)
│   ├── index.html              # головна сторінка — тільки каркас + <load>
│   ├── main.js                 # точка входу JS — тільки import-и
│   ├── partials/               # HTML-секції сторінки
│   │   ├── header.html
│   │   ├── hero.html
│   │   ├── about.html
│   │   ├── catalog.html
│   │   ├── ...
│   │   └── footer.html
│   ├── css/
│   │   ├── styles.css          # головний CSS — тільки @import
│   │   ├── utils/              # змінні, шрифти, допоміжні класи
│   │   │   ├── variables.css
│   │   │   ├── font.css
│   │   │   └── visually-hidden.css
│   │   ├── base/               # базові стилі для всіх сторінок
│   │   │   ├── reset.css
│   │   │   ├── common.css
│   │   │   ├── container.css
│   │   │   └── section.css
│   │   ├── header.css          # один файл = одна секція
│   │   ├── hero.css
│   │   ├── ...
│   │   └── footer.css
│   ├── js/                     # один файл = одна функція/поведінка
│   │   ├── scroll.js           # спільні хелпери (export)
│   │   ├── open-close-mobile-menu.js
│   │   ├── header-scroll-handler.js
│   │   ├── current-year.js
│   │   └── ...
│   ├── img/                    # зображення, розкладені по секціях
│   │   ├── icons.svg           # SVG-спрайт усіх іконок
│   │   ├── favicon.png
│   │   ├── hero/
│   │   ├── about/
│   │   ├── catalog/
│   │   │   ├── mobile/
│   │   │   ├── tablet/
│   │   │   └── desktop/
│   │   └── ...
│   ├── fonts/
│   │   └── ttf/                # локальні шрифти
│   └── public/                 # файли, що копіюються без обробки
├── .editorconfig               # відступи, кодування
├── .gitignore
├── .prettierrc.json            # форматування коду
├── package.json
├── vite.config.js
└── structure.md                # цей файл
```

Папки `node_modules/` і `dist/` генеруються автоматично й не комітяться.

`README.md` навмисно немає: за публічною адресою має відкриватися сайт, а не опис
(див. розділ 9).

---

## 2. HTML

### `src/index.html`

Містить **лише** `<head>` і список секцій. Жодної верстки секцій усередині.

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/x-icon" href="./img/favicon.png" />
    <link
      rel="stylesheet"
      href="https://cdnjs.cloudflare.com/ajax/libs/modern-normalize/2.0.0/modern-normalize.min.css"
    />
    <title>PROJECT NAME</title>
    <link rel="stylesheet" href="./css/styles.css" />
  </head>
  <body>
    <load src="partials/header.html" />
    <load src="partials/hero.html" />
    <load src="partials/about.html" />
    <load src="partials/footer.html" />

    <script type="module" src="./main.js"></script>
  </body>
</html>
```

### `src/partials/*.html`

- Одна секція сторінки = один файл.
- Підключається тегом `<load src="partials/назва.html" />` (плагін
  `vite-plugin-html-inject`).
- Кожна секція має однакову обгортку:

```html
<section class="section hero-section" id="hero">
  <div class="container">
    <!-- вміст секції -->
  </div>
</section>
```

- Адаптивні зображення — через `<picture>` + `srcset` з варіантами `1x`/`2x` і
  `mobile`/`tablet`/`desktop`.
- Іконки — з SVG-спрайту: `<svg><use href="./img/icons.svg#icon-name"></use></svg>`.

---

## 3. CSS

### Принцип

Один файл стилів на одну секцію + спільні файли в `utils/` і `base/`. Усе
збирається в `styles.css` через `@import`.

### `src/css/styles.css` — порядок підключення важливий

```css
/* 1. Утиліти: змінні, шрифти, допоміжні класи */
@import url('./utils/variables.css');
@import url('./utils/visually-hidden.css');
@import url('./utils/font.css');

/* 2. Скидання стилів */
@import url('./base/reset.css');

/* 3. Базові спільні стилі */
@import url('./base/common.css');
@import url('./base/container.css');
@import url('./base/section.css');

/* 4. Секції — у тому ж порядку, що й на сторінці */
@import url('./header.css');
@import url('./hero.css');
@import url('./about.css');
@import url('./footer.css');
```

### Що де лежить

| Файл                        | Призначення                                              |
| --------------------------- | -------------------------------------------------------- |
| `utils/variables.css`       | CSS-змінні в `:root` (кольори, шрифт за замовчуванням)   |
| `utils/font.css`            | `@font-face` для локальних шрифтів                       |
| `utils/visually-hidden.css` | клас `.visually-hidden` для доступності                  |
| `base/reset.css`            | скидання відступів, списків, посилань, `img`             |
| `base/common.css`           | стилі `body`, загальні кнопки, посилання                 |
| `base/container.css`        | `.container` з брейкпоінтами                             |
| `base/section.css`          | `.section` — вертикальні відступи секцій                 |
| `назва-секції.css`          | стилі лише однієї секції                                 |

### Правила

- **Mobile first**: спочатку стилі для мобільних, далі `@media (min-width)`.
- Брейкпоінти: `375px`, `768px`, `1280px`.
- Кольори — тільки через змінні: `color: var(--main);`.
- Імена класів починаються з назви секції: `.hero-title`, `.hero-text`,
  `.catalog-list`, `.catalog-item`.
- Стани — класами `is-*`: `.is-open`, `.is-active`.
- Класи для JS — з префіксом `js-`: `.js-mobile-menu` (тільки для пошуку в JS,
  без стилів).

```css
/* utils/variables.css */
:root {
  --background: #fbfbfb;
  --main: #0c0c0c;
  --accent: #3350e9;
  --hover-color: #1f3cd4;
  --cards-color: #f3f3f3;

  font-family: 'Gilroy', sans-serif;
  font-weight: 400;
}
```

---

## 4. JavaScript

### `src/main.js` — тільки import-и, згруповані за призначенням

```js
// Mobile menu
import './js/open-close-mobile-menu';

// Utilities
import './js/current-year';

// Scroll handlers
import './js/header-scroll-handler';
import './js/hero-scroll-handler';
import './js/footer-scroll-handler';
import './js/mobile-menu-handler';

// Animation
import './js/sale-animation';
```

### `src/js/*.js`

- Один файл = одна поведінка (меню, скрол, анімація, рік у футері).
- Назви файлів у `kebab-case`, з дієсловом/суфіксом: `*-handler.js`,
  `open-close-*.js`, `*-animation.js`.
- Спільні функції виносяться в окремий модуль і експортуються:

```js
// js/scroll.js
export const onScrollToElement = elementId => {
  const element = document.getElementById(elementId);
  if (element) {
    const offsetTop = element.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: offsetTop - 60, behavior: 'smooth' });
  }
};
```

```js
// js/mobile-menu-handler.js
import { onScrollToElement } from './scroll';

const mobileMenuRef = document.querySelector('.js-mobile-menu');
```

- Посилання на DOM-елементи називати з суфіксом `Ref`: `mobileMenuRef`.
- Перед роботою з елементом перевіряти, що він існує.

---

## 5. Зображення і шрифти

- `src/img/<назва-секції>/` — кожна секція має свою папку.
- Якщо варіантів багато — підпапки `mobile/`, `tablet/`, `desktop/`.
- Іменування: `секція-пристрій-назва@1x.webp` / `@2x.webp`.
  Приклад: `hero-desktop-photo1@2x.jpg`.
- Перевага формату `.webp`; `.jpg`/`.png` — як запасний варіант.
- Усі іконки — в одному спрайті `img/icons.svg`.
- Шрифти — у `src/fonts/ttf/`, підключаються в `css/utils/font.css`.

---

## 6. Конфігураційні файли

### `.prettierrc.json`

```json
{
  "printWidth": 80,
  "useTabs": false,
  "semi": true,
  "singleQuote": true,
  "trailingComma": "es5",
  "bracketSpacing": true,
  "arrowParens": "avoid",
  "proseWrap": "always"
}
```

### `.editorconfig`

```ini
root = true

[*]
indent_style = space
indent_size = 2
charset = utf-8
trim_trailing_whitespace = true
insert_final_newline = false

[*.{json,md,yaml}]
indent_size = 2
```

### `package.json`

```json
{
  "name": "project-name",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build --base=/REPO-NAME/",
    "preview": "vite preview --base=/REPO-NAME/"
  },
  "devDependencies": {
    "vite": "^4.5.2",
    "glob": "^8.1.0"
  },
  "dependencies": {
    "vite-plugin-full-reload": "^1.0.5",
    "vite-plugin-html-inject": "^1.0.1"
  }
}
```

`--base=/REPO-NAME/` має збігатися з назвою репозиторію на GitHub — і в `build`, і
в `preview`. Інакше сайт відкриється без стилів і скриптів.

### `vite.config.js`

```js
import { defineConfig } from 'vite';
import glob from 'glob';
import injectHTML from 'vite-plugin-html-inject';
import FullReload from 'vite-plugin-full-reload';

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
    build: {
      sourcemap: true,
      rollupOptions: {
        input: glob.sync('./src/*.html'),
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              return 'vendor';
            }
          },
          entryFileNames: 'commonHelpers.js',
        },
      },
      outDir: '../dist',
    },
    plugins: [injectHTML(), FullReload(['./src/**/**.html'])],
  };
});
```

### `.github/workflows/deploy.yml`

```yaml
name: Build and deploy to GitHub Pages

on:
  push:
    branches: [main]

permissions:
  contents: write # дозвіл записати зібраний сайт у гілку gh-pages

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Install and build
        run: |
          npm install
          npm run build

      - name: Deploy
        uses: JamesIves/github-pages-deploy-action@v4
        with:
          branch: gh-pages
          folder: dist
```

### `.gitignore` (мінімум)

```
node_modules
dist
dist-ssr
*.local
*.log
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
```

---

## 7. Як додати нову секцію (чек-лист)

1. `src/partials/назва.html` — розмітка з обгорткою `section` + `container`.
2. `src/index.html` — додати `<load src="partials/назва.html" />` у потрібне
   місце.
3. `src/css/назва.css` — стилі секції (mobile first).
4. `src/css/styles.css` — додати `@import url('./назва.css');` у тому ж порядку,
   що й на сторінці.
5. `src/img/назва/` — зображення секції (`@1x`/`@2x`, за потреби
   `mobile/tablet/desktop`).
6. Якщо потрібна поведінка — `src/js/назва-handler.js` + `import` у
   `src/main.js`.

---

## 8. Команди

```bash
npm install       # встановити залежності
npm run dev       # запускає сайт і одразу відкриває його в Google Chrome
npm run build     # збірка в dist/
npm run preview   # відкриває в Chrome зібрану версію (спершу npm run build)
```

- `npm run dev` відкриває `http://localhost:5173/`. Якщо порт зайнятий, Vite бере
  наступний вільний. Після збереження файлу сторінка оновлюється сама.
- Зупинити сервер — `Ctrl + C` у терміналі.
- Google Chrome має бути встановлений. Інший браузер — константа `CHROME` у
  `vite.config.js`.

---

## 9. Публікація: одразу сайт, а не опис

Після `git push` у `main` файл `.github/workflows/deploy.yml` сам збирає проєкт і
кладе готовий сайт із `dist/` у гілку `gh-pages`.

Одноразове налаштування на GitHub:

1. **Settings → Pages → Source:** `Deploy from a branch`, гілка `gh-pages`, папка
   `/ (root)`. Не `main`: там вихідний код, і GitHub може показати замість сайту
   опис.
2. **Головна сторінка репозиторію → About (шестерня) → Website:** позначити
   `Use your GitHub Pages website`. Посилання на сайт з'явиться вгорі праворуч.

Адреси:

| Адреса                              | Що відкриється                 |
| ----------------------------------- | ------------------------------ |
| `https://USERNAME.github.io/REPO-NAME/` | **сайт** — цю адресу давати людям |
| `https://github.com/USERNAME/REPO-NAME` | код проєкту, сайту тут не буде  |

Для Neuro-Steck: <https://tormoond.github.io/Neuro-Steck/>.

Перевірка після публікації: дочекатися зеленої позначки у вкладці **Actions** і
відкрити адресу сайту. Якщо видно стару версію — `Ctrl + F5`.
