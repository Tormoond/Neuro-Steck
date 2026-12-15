# Neuro-Steck

Vite + HTML partials + plain CSS + plain JavaScript + three.js. See
`structure.md` for the architecture rules.

## Page sequence

1. **Dark bulb → ignition** (`partials/intro.html`, `img/intro/bulb-intro.mp4`).
   The clip is made from `bulb.mp4`: stabilised, flipped so the bulb hangs,
   hand masked out, regraded to deep amber → gold → warm white, socket and rim light
   added. `js/intro-title-3d.js` flies in the 3D "NEURO-STECK" letters, lit by the
   brightness of the filament in the video.
2. **Dolly and flight** (`js/intro-flight.js`). The camera moves into the
   filament and through the glass. "Skip intro" / Esc jumps to the site.
3. **Neural network** (`js/neural-network-3d.js`). The filament dissolves into
   streams that run along an endless 3D network. It stays as the site
   background and reacts to the pointer and to scrolling.
4. **Assemble-then-type** (`js/assemble-then-type.js`). Skeleton blocks
   (`data-piece="startFrame"`) fly in, then text (`data-type="startFrame"`), at
   30 fps frame numbers.

To replace the bulb clip with another one, swap `bulb-intro.mp4` and set the
filament position in `js/bulb-filament.js`.

3D fonts in `src/fonts/typeface/` contain ASCII characters only.

```bash
npm install       # install dependencies
npm run dev       # local dev server
npm run build     # build into dist/
npm run preview   # preview the build
```
