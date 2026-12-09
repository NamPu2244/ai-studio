# Cozy Painted Diorama — Demo Notes

One example among many. Don't reuse its story, arc, shots, props or timings.

## What the demo shows
- `demo/index.html` renders two full-HD 1920×1080 style frames demonstrating the style's signature dynamic lighting range:
  - `t = 0`: **Golden Storybook Daylight** — warm afternoon sun sweeping long shadows across sculpted moss hills, stepping stones, mossy stone arch, fairy cottage, and two 2.5-head Chibi cutout characters casting exact silhouette shadows, paired with warm Thai kinetic captions.
  - `t = 1`: **Indigo Lantern Night** — cool velvety midnight-indigo moonlight contrasted with two shadow-casting amber practical lanterns, glowing cottage windows, drifting fireflies, and HD-2D tilt-shift depth of field.

## Reusable Engine (`demo/engine/`)
- `demo/engine/post_cozy.js` — `makeCozyPost(renderer, scene, camera, w, h, opts)`: SSAA, cutout-safe GTAO (hides `userData.isCutout` during the AO pass to eliminate quad borders around 2D standees), HD-2D signed tilt-shift + physical DoF, anti-whiteout HDR highlight knee, warm vignette, and subtle static paper tooth.
- `demo/engine/diorama_kit.js` — `makePaintedTex`, `makeMatteMat`, `createMoodRig` (`'day' | 'dusk' | 'night'`), `addLanternPost`, `addSculptedTree`, `addStoneArch`, `addCozyCottage`, `addLightShafts`, `addFloatingMotes`, `addGlowSprite`.
- `demo/engine/chibi_actor.js` — `createChibiActor(scene, opts)`: 2.5-head Chibi standee generator with warm chocolate ink, pastel gouache fills, cream cutout border, exact silhouette `MeshDepthMaterial`, soft ground contact shadow, hop-walk, breathing, blinking, and `scale.x` paper-flip turns.
