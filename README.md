# Neuro-Steck vol.2

Vite + HTML partials + plain CSS + plain JavaScript + three.js + GSAP
ScrollTrigger. See `structure.md` for the architecture rules.
Vol.1 (video intro) is kept in the history: commit `76544cd`.

## How it works

Scrolling moves a camera through one 3D scene fixed behind the page.

1. The bulb hangs in the dark. Scrolling brings the camera closer and heats the filament.
2. Glow and sparks appear, and the camera passes through the glass and the filament.
3. Inside is a neural space. The camera stops at Vision, three projects,
   Services, and ends at About.
4. Then a classic website follows (`partials/site-*.html`): hero, services, projects,
   about, contact. The "Intro" switch in the header turns the journey off, so the
   site opens as the classic one straight away.

| File in `src/js/` | What it does |
| --- | --- |
| `journey.js` | Starts the animated part of the site, after the first paint |
| `hero-loader.js` | "Scope" loading screen: the counter tracks the real loading of the 3D scene, locks at 100% and turns into the brand; only with Intro on |
| `scene-loader.js` | Checks WebGL and loads the 3D scene as a separate file |
| `journey-scroll.js` | GSAP timeline: what happens at which scroll position (in vh) |
| `journey-state.js` | Shared state and section heights (keep in sync with `css/base/section.css`) |
| `camera-path.js` | Points of the camera route |
| `journey-scene.js` | Renderer, bloom, glass refraction, adaptive quality |
| `bulb-model.js` | Bulb, filament, sparks |
| `scene-textures.js` | Photo-real textures in `img/scene/` (studio reflections, brass, glass smudges, neurons, nebula), generated with kie.ai |
| `title-letters.js` | 3D title |
| `neural-space.js` | Network and the objects next to each section |
| `nav-dropdown.js` | Header menu with the opening window |
| `logo-sparks.js` | Sparks around the bolt when the logo is hovered |
| `language.js`, `translations.js` | EN / UA / CZ switch; English texts live in the HTML |
| `parallax-layers.js` | Background and three particle layers with different speeds |
| `touch-glide.js` | Phones and tablets: one swipe glides to the next section |
| `intro-toggle.js` | "Intro" switch in the header (remembered in the browser); marks when the journey is scrolled past |
| `site-reveal.js` | Classic site: blocks rise in one after another as they reach the screen; late photos fade in |
| `site-parallax.js` | Classic site parallax: layers marked with `data-parallax`, `data-parallax-x` or `data-parallax-progress` move at their own speed |
| `smooth-scroll.js` | Smooth mouse-wheel scrolling with inertia, eased glide for menu links (desktop; off with reduced motion) |
| `panels-animation.js` | Text panels and heading letters |

Without WebGL, or with "reduce motion" enabled, only the classic website is shown.

## Placeholders to replace

Project names and texts (`partials/work.html`, `partials/site-work.html`), the About text
(`partials/about.html`, `partials/site-about.html`) and the email address
(`partials/site-contact.html`).
Project screens show generated patterns (`createScreen` in `neural-space.js`).

The site always opens in English. To change a Ukrainian or Czech text, edit
`translations.js`; to change an English one, edit the partial with that `data-i18n` key.

3D fonts in `src/fonts/typeface/` contain ASCII characters, plus Ukrainian letters
for the tagline (no Czech diacritics).

```bash
npm install       # install dependencies
npm run dev       # local dev server
npm run build     # build into dist/
npm run preview   # preview the build
```
