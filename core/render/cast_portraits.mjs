// Render real code-generated character portraits from a series cast.js + optional style engine.
// Usage: node core/render/cast_portraits.mjs <castJsFile> --out <portraitsDir> --chars <charsJsonPath> [--engine <engineDir>] [--style <styleSlug>] [--size 512x512]
import fs from 'node:fs';
import path from 'node:path';
import { openDemo, closeServer, takeSize } from './page.mjs';

const args = process.argv.slice(2);
const take = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const { w, h } = takeSize(args.includes('--size') ? args : [...args, '--size', '512x512']);
const outDir = take('--out');
const charsFile = take('--chars');
const engineDir = take('--engine') || '';
const styleSlug = take('--style') || '';
const [castJsFile] = args;

if (!castJsFile || !outDir || !charsFile) {
  console.error('usage: node core/render/cast_portraits.mjs <cast.js> --out <dir> --chars <chars.json> [--engine <dir>] [--style <slug>] [--size 512x512]');
  process.exit(2);
}

const chars = JSON.parse(fs.readFileSync(charsFile, 'utf8'));
if (!Array.isArray(chars) || !chars.length) {
  console.log(JSON.stringify({ ok: true, results: [] }));
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
const stageDir = path.join(outDir, '_portrait_stage_' + Date.now());
fs.mkdirSync(stageDir, { recursive: true });

if (fs.existsSync(castJsFile)) {
  fs.copyFileSync(castJsFile, path.join(stageDir, 'cast.js'));
} else {
  fs.writeFileSync(path.join(stageDir, 'cast.js'), 'export const CAST_MANIFEST = {};\n');
}
if (engineDir && fs.existsSync(engineDir)) {
  fs.cpSync(engineDir, path.join(stageDir, 'engine'), { recursive: true });
}

const stageHtml = `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><title>Cast Portrait Stage</title>
<style>
  html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#161b26}
  canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
</head><body>
<canvas id="c3d"></canvas>
<canvas id="c2d"></canvas>
<script type="module">
import * as THREE from 'three';

const STYLE = ${JSON.stringify(styleSlug)};
const W = ${w}, H = ${h};
const c3d = document.getElementById('c3d');
const c2d = document.getElementById('c2d');
c2d.width = W; c2d.height = H;
const ctx = c2d.getContext('2d');

let castMod = {};
let castLoadErr = '';
try {
  castMod = await import('./cast.js');
} catch (e) {
  castLoadErr = String(e?.message || e);
}

// Reusable Three.js Portrait Studio
let renderer = null;
function ensureThree() {
  if (renderer) return renderer;
  renderer = new THREE.WebGLRenderer({ canvas: c3d, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

function drawBackdrop(status, name) {
  const isCozy = /cozy|diorama|storybook|watercolor|gouache/i.test(STYLE);
  const isHd2d = /hd-2d|pixel/i.test(STYLE);
  const g = ctx.createRadialGradient(W * 0.5, H * 0.38, W * 0.05, W * 0.5, H * 0.52, W * 0.72);
  if (status === 'dead') {
    g.addColorStop(0, '#3a3240');
    g.addColorStop(0.6, '#231e29');
    g.addColorStop(1, '#121017');
  } else if (isCozy) {
    g.addColorStop(0, '#fff4df');
    g.addColorStop(0.55, '#ead8bc');
    g.addColorStop(1, '#bfa486');
  } else if (isHd2d) {
    g.addColorStop(0, '#2a3d66');
    g.addColorStop(0.6, '#141e38');
    g.addColorStop(1, '#090d1a');
  } else {
    g.addColorStop(0, '#2e384d');
    g.addColorStop(0.6, '#1c2333');
    g.addColorStop(1, '#10141f');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Subtle soft vignette & studio rim
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.34, W * 0.5, H * 0.5, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function drawFallbackAvatar(ch) {
  drawBackdrop(ch.status, ch.name);
  // Decorative circular badge
  const hash = [...String(ch.slug || ch.name || 'c')].reduce((a, b) => ((a << 5) - a + b.charCodeAt(0)) | 0, 0);
  const hue = Math.abs(hash) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.44, W * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = ch.status === 'dead' ? 'hsl(260, 12%, 34%)' : \`hsl(\${hue}, 48%, 52%)\`;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.stroke();

  const initials = String(ch.name || '?').trim().slice(0, 2).toUpperCase();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 116px "Noto Sans Thai", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, W * 0.5, H * 0.45);
  ctx.restore();
}

function findNamedBuilder(slug) {
  const norm = String(slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!norm) return null;
  for (const [k, fn] of Object.entries(castMod)) {
    if (typeof fn !== 'function') continue;
    const kn = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (kn === norm || kn === 'create' + norm || kn === 'make' + norm || kn === 'draw' + norm || kn === 'build' + norm) {
      return fn;
    }
  }
  return null;
}

function extractThreeObject(res) {
  if (!res) return null;
  if (res.isObject3D) return res;
  if (res.group?.isObject3D) return res.group;
  if (res.mesh?.isObject3D) return res.mesh;
  if (res.sprite?.isObject3D) return res.sprite;
  if (res.root?.isObject3D) return res.root;
  return null;
}

window.renderCharacter = async function(ch) {
  ctx.clearRect(0, 0, W, H);
  c3d.style.display = 'none';
  const opts = {
    variant: ch.variant || 'default',
    variants: ch.variants || [],
    status: ch.status || 'alive',
    appearance: ch.appearance || '',
    name: ch.name || '',
    portrait: true,
    width: W,
    height: H,
  };

  // 1) Dedicated 2D Portrait Renderer in cast.js
  if (typeof castMod.renderCastPortrait === 'function') {
    try {
      drawBackdrop(ch.status, ch.name);
      const ok = await castMod.renderCastPortrait(ctx, ch.slug, opts);
      if (ok !== false) return { source: 'code-2d' };
    } catch (e) { /* try 3D fallback */ }
  }

  // 2) Dedicated 3D / Universal Actor Builder in cast.js
  const builder = castMod.createCastActor || castMod.buildCastActor || castMod.createActor || castMod.makeActor || findNamedBuilder(ch.slug);
  if (typeof builder === 'function') {
    try {
      const r = ensureThree();
      const scene = new THREE.Scene();
      const isCozy = /cozy|diorama|storybook/i.test(STYLE);
      const keyCol = isCozy ? 0xfff1d8 : 0xffe8cc;
      const fillCol = isCozy ? 0xb7d0ee : 0x8ea8d8;

      const hemi = new THREE.HemisphereLight(keyCol, 0x3b3446, 1.05);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(keyCol, 1.55);
      key.position.set(3.2, 5.2, 4.4);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      scene.add(key);
      const rim = new THREE.DirectionalLight(fillCol, 0.75);
      rim.position.set(-3.0, 2.8, -2.6);
      scene.add(rim);

      // Try calling builder(scene, slug, opts) or builder(slug, opts)
      let res = null;
      const arity = builder.length;
      if (builder === castMod.createCastActor || builder === castMod.buildCastActor || builder === castMod.createActor || builder === castMod.makeActor) {
        try { res = await builder(scene, ch.slug, opts); }
        catch { res = await builder(ch.slug, opts); }
      } else {
        try { res = await builder(scene, opts); }
        catch { res = await builder(opts); }
      }

      // Handle returned Canvas2D directly!
      if (res && (res instanceof HTMLCanvasElement || res.canvas instanceof HTMLCanvasElement)) {
        const srcCanvas = res instanceof HTMLCanvasElement ? res : res.canvas;
        drawBackdrop(ch.status, ch.name);
        const pad = W * 0.10;
        const scale = Math.min((W - pad * 2) / srcCanvas.width, (H - pad * 2) / srcCanvas.height);
        const dw = srcCanvas.width * scale, dh = srcCanvas.height * scale;
        ctx.imageSmoothingEnabled = !/hd-2d|pixel/i.test(STYLE);
        ctx.drawImage(srcCanvas, (W - dw) * 0.5, (H - dh) * 0.54, dw, dh);
        return { source: 'code-canvas' };
      }

      const obj = extractThreeObject(res);
      if (obj) {
        if (!obj.parent) scene.add(obj);
        if (typeof res?.update === 'function') {
          try { res.update(0.5); } catch {}
        }
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        if (!box.isEmpty()) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          // Soft circular diorama plinth right under actor feet
          const plinthR = Math.max(size.x, size.z, 0.6) * 0.82;
          const plinth = new THREE.Mesh(
            new THREE.CylinderGeometry(plinthR, plinthR * 1.08, Math.max(0.08, size.y * 0.06), 32),
            new THREE.MeshStandardMaterial({ color: isCozy ? 0xd9c3a5 : 0x2d3548, roughness: 0.92, metalness: 0.0 })
          );
          plinth.position.set(center.x, box.min.y - Math.max(0.04, size.y * 0.03), center.z);
          plinth.receiveShadow = true;
          scene.add(plinth);

          const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 100);
          const maxDim = Math.max(size.y * 1.08, size.x * 1.15, 0.5);
          const dist = (maxDim / 2) / Math.tan(THREE.MathUtils.degToRad(15)) * 1.24;
          cam.position.set(center.x + dist * 0.14, center.y + size.y * 0.10, center.z + dist);
          cam.lookAt(center.x, center.y - size.y * 0.02, center.z);

          r.setClearColor(0x000000, 0);
          r.clear();
          r.render(scene, cam);

          drawBackdrop(ch.status, ch.name);
          ctx.drawImage(c3d, 0, 0, W, H);
          if (ch.status === 'dead') {
            ctx.fillStyle = 'rgba(20, 14, 28, 0.28)';
            ctx.fillRect(0, 0, W, H);
          }
          return { source: 'code-3d' };
        }
      }
    } catch (e) {
      // fall through to clean fallback
    }
  }

  drawFallbackAvatar(ch);
  return { source: 'fallback', err: castLoadErr };
};

window.render = () => {};
window.READY = true;
</script>
</body></html>`;

fs.writeFileSync(path.join(stageDir, 'index.html'), stageHtml);

const results = [];
let browser;
try {
  const opened = await openDemo(stageDir, { w, h, warnings: false, gl: true });
  browser = opened.browser;
  const page = opened.page;
  for (const ch of chars) {
    const safeSlug = String(ch.slug || 'char').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60);
    const outName = safeSlug + '.png';
    const outPath = path.join(outDir, outName);
    const info = await page.evaluate(c => window.renderCharacter(c), ch);
    await page.screenshot({ path: outPath, type: 'png', timeout: 30000 });
    results.push({ slug: ch.slug, file: outName, source: info?.source || 'fallback' });
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  closeServer();
  fs.rmSync(stageDir, { recursive: true, force: true });
}

console.log(JSON.stringify({ ok: true, results }));
