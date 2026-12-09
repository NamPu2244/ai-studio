---
name: threejs-cinematic-3d
description: Build reliable, studio-lit Three.js and WebGL2 scenes for Lemo-Opuscar 3D and retro-shader styles with proper importmaps, /core/three/post.js (DoF/GTAO/Bloom/SSAA), Poly Haven 2K HDRI lighting, and /core/post/crt.js.
---

# Cinematic 3D & WebGL Skill (Lemo-Opuscar)

Inspired by `CloudAI-X/threejs-skills` and `TECHNIQUE.md`.

## 1. Mandatory Importmap (Prevents Module Resolution Crash)
Before any `<script type="module">` importing `three` or `/core/three/post.js`, ALWAYS include:
```html
<script type="importmap">
{
  "imports": {
    "three": "/node_modules/three/build/three.module.js",
    "three/addons/": "/node_modules/three/examples/jsm/"
  }
}
</script>
```

## 2. Studio Lighting & Post-Processing
- **Environment HDRIs (already local & offline):**
  - Warm interior / miniature: `/core/assets/polyhaven/lythwood_lounge_2k.hdr`
  - Clean studio / glass / white-model: `/core/assets/polyhaven/photo_studio_loft_hall_2k.hdr`
  Load via `RGBELoader` from `three/addons/loaders/RGBELoader.js` + `PMREMGenerator` before setting `window.READY = true`.
- **Optical Post-Processing (`/core/three/post.js`):** Gives physical Depth-of-Field, GTAO ambient occlusion, UnrealBloom, and 2× SSAA. For orthographic cameras (`lowpoly-island`, `memphis-diorama`), disable perspective DoF or render cleanly with `EffectComposer` + `UnrealBloomPass`.
- **Retro / CRT / VHS Post-Processing (`/core/post/crt.js`):** Use for CRT ASCII, 1920s Tape, Liminal Found Footage, and 80s Anime styles.

## 3. Deterministic Camera & GPU Safety
- Drive camera position, lookAt, FOV, lights, and object transforms purely as functions of `t` (using `track()` / `monotone()` from `/core/lib.js`).
- Keep WebGLRenderer single-instance (`preserveDrawingBuffer: false`, `antialias: true`, `powerPreference: 'high-performance'`, pixelRatio clamped to `Math.min(devicePixelRatio, 2)`).
- Dispose temporary geometries/textures outside `render(t)` — NEVER allocate new GPU buffers or textures inside `window.render(t)` (prevents Metal WebGL context loss across 1,000+ frames!).
- Render frame `0` cleanly, wait for HDRI + `document.fonts.ready`, then set `window.READY = true`.
