---
name: motion-craft-canvas
description: Build showreel-grade deterministic HTML5 Canvas 2D, SVG, and Generative Art animations for Lemo-Opuscar films using /core/lib.js, /core/vendor/ (GSAP, Rough.js, p5.brush), Thai Intl.Segmenter wrapping, and synchronized window.EV / window.TEXTS exports.
---

# Motion Craft & Generative Canvas Skill (Lemo-Opuscar)

Inspired by `iart-ai/motion-skills`, `frontend-design`, and `better-motion` / `better-typography`.

## 1. Non-Negotiable Determinism & Timing Rules
- `window.render(t)` MUST be **100% pure & deterministic** for any `t` in `[0, window.DUR]` (frames render out of order across parallel Chromium workers!).
- **NEVER** use `Math.random()`, `Date.now()`, `performance.now()`, or `requestAnimationFrame` state accumulation inside `render(t)`. Always use seeded `mulberry(seed)` or `hash(n)` from `/core/lib.js`.
- Lock `window.DUR` to `timeline.totalDuration` exactly, and align every shot to `[shot.start, shot.end]`.

## 2. Anti-"AI Slop" Motion Design Rules
1. **Never use linear interpolation for UI/camera/props:** Use `eo`, `eio`, `ss`, `back`, `spring`, `monotone`, or `track` from `/core/lib.js`, or GSAP timelines scrubbed deterministically via `tl.time(t)`.
2. **Staggered Choreography:** Offset secondary elements by `0.06–0.14s` so scenes breathe with organic hierarchy instead of popping in simultaneously.
3. **Always-Alive Camera & Outro:** Maintain subtle parallax, breathing drift, or ambient particles even during dialogue and the `1.25s` closing hold.
4. **Medium-Native Transitions:** Match transitions to the style (e.g., brush wipe for watercolor/impasto, ink bleed for ink-wash, hard cut + impact frame for manga, slide/mask wipe for Swiss/keynote) — never insert dead black gaps between shots.

## 3. Offline Creative Coding Toolkit (`/core/vendor/` & `/core/lib.js`)
Use bundled offline libraries instead of rewriting giant engines from scratch:
- **`/core/lib.js`**: `clamp`, `lerp`, `seg`, `ss`, `eio`, `eo`, `back`, `spring`, `mulberry`, `track`, `env`, **`wrapThaiText`**, **`safeZone`**, **`drawSafeSubtitle`**.
- **`/core/vendor/gsap.min.js`**: Create a paused `gsap.timeline({ paused: true })` at init and scrub with `tl.time(t)` inside `window.render(t)`.
- **`/core/vendor/rough.esm.js`**: Hand-drawn sketchy lines, hachure fills, and organic strokes for Whiteboard, Sketchnote, Stick-Figure, Marker, and Cartoon styles.
- **`/core/vendor/p5.min.js` + `/core/vendor/p5.brush.min.js`**: GPU watercolor, oil, charcoal, pencil, and pastel brush strokes.
- **Pre-staged `./engine/*.js`**: Whenever Studio stages a style's native engine in `./engine/`, import it directly!

## 4. Thai Typography & Safe-Zone Discipline
- Load `/core/fonts/fonts.css` and `await document.fonts.ready` BEFORE setting `window.READY = true`.
- Available offline Thai OFL families:
  - Sans: `'Prompt'`, `'IBM Plex Sans Thai'`, `'Noto Sans Thai'`
  - Serif (cinema/literary/oil): `'Noto Serif Thai'`
  - Handwritten / Brush (picture book/sketch/calligraphy): `'Charm'`, `'Sriracha'`
  - Display / Tech / Headlines: `'Kanit'`, `'Chakra Petch'`
- **NEVER** draw long Thai subtitles with bare single-line `ctx.fillText()`. Always call `drawSafeSubtitle(ctx, text, opts)` or `wrapThaiText(ctx, text, maxWidth)` from `/core/lib.js`.
- Design natively for `innerWidth × innerHeight` (zero 1280×720 letterboxing on 9:16 or 1:1).

## 5. Mandatory QA & Sound Hooks
- Export `window.TEXTS = (t) => [...]` returning active visible `{ id, text, x0, y0, x1, y1 }` boxes (in viewport px; omit spoken subtitle bars or mark them `pass: true`) so `readcheck.mjs` verifies zero clipping and readable Thai CPS.
- Export `window.EV = [{ t, type, gain, pan }]` (`whoosh`, `click`, `pop`, `thump`, `crash`, `creak`, `ding`, `step`, `ignite`, `rumble`, `heartbeat`) on major motion hits and shot transitions so Lemo Studio layers real frame-synced Foley SFX automatically.
