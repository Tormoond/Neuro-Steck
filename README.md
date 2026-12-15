# Neuro-Steck vol.2

Vite + HTML partials + plain CSS + plain JavaScript + three.js + GSAP
ScrollTrigger. See `structure.md` for the architecture rules.
Vol.1 (video intro) is kept in the history: commit `76544cd`.

## How it works

Scrolling moves a camera through one 3D scene fixed behind the page.

1. The bulb hangs in the dark. Scrolling brings the camera closer and heats the filament.
2. Glow and sparks appear, and the camera passes through the glass and the filament.
3. Inside is a neural space. The camera stops at Vision, three projects,
   Services and About, and ends at Contact, where the bulb switches on again.

| File in `src/js/` | What it does |
| --- | --- |
| `journey-scroll.js` | GSAP timeline: what happens at which scroll position (in vh) |
| `journey-state.js` | Shared state and section heights (keep in sync with `css/base/section.css`) |
| `camera-path.js` | Points of the camera route |
| `journey-scene.js` | Renderer, bloom, glass refraction, adaptive quality |
| `bulb-model.js` | Bulb, filament, sparks |
| `title-letters.js` | 3D title |
| `neural-space.js` | Network and the objects next to each section |
| `parallax-layers.js` | Background and three particle layers with different speeds |
| `panels-animation.js` | Text panels and heading letters |

Without WebGL, or with "reduce motion" enabled, the page is a normal static page.

## Placeholders to replace

Project names and texts (`partials/work.html`), the About text
(`partials/about.html`) and the email address (`partials/contact.html`).
Project screens show generated patterns (`createScreen` in `neural-space.js`).

3D fonts in `src/fonts/typeface/` contain ASCII characters only.

```bash
npm install       # install dependencies
npm run dev       # local dev server
npm run build     # build into dist/
npm run preview   # preview the build
```
