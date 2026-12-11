#!/usr/bin/env node
/**
 * 2.5D AI Cinema HTML5 Canvas Builder for Lemo Studio.
 * Turns a locked timeline.json + AI-generated high-res shot images (art/shot_01.png ...)
 * into a butter-smooth, deterministic 30fps HTML5 Canvas film with:
 * - Sub-pixel GPU-interpolated camera choreography (push-in, snap-hook, pan, crane, crash-zoom, settle)
 * - Pro shot transitions (whip-pan with motion blur, zoom-cut, flash-impact, silky dissolve)
 * - Living 2.5D parallax atmosphere (foreground/background drifting bokeh/dust motes, light leaks, film grain)
 * - Unified lookPreset color grading + subtle vignette
 * - Synced Thai Kinetic Captions (drawKineticCaption / drawSafeSubtitle from /core/lib.js)
 * - Exported window.EV Foley cues (whoosh on transitions, thump on climax impacts) & window.TEXTS
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export function buildCinema25dHtml({ timeline, shots, artFiles, title = '', ratio = '16:9', captions = true, captionStyle = 'kinetic', lookPreset = 'auto' }) {
  const safeShots = (timeline.shots || []).map((tShot, idx) => {
    const srcShot = shots?.[idx] || {};
    const art = artFiles?.[idx] || '';
    const isFirst = idx === 0;
    const isLast = idx === (timeline.shots.length - 1);
    const mood = String(srcShot.mood || tShot.mood || '').toLowerCase();
    const cam = String(srcShot.camera || tShot.camera || '').toLowerCase();

    let move = 'push-in';
    if (isFirst) move = 'snap-hook';
    else if (isLast) move = 'pull-out';
    else if (/crash|impact|shock|climax|urgent|tense|dramatic/.test(cam + ' ' + mood)) move = 'crash-zoom';
    else if (/pan\s*left|left/.test(cam)) move = 'pan-left';
    else if (/pan\s*right|right|track/.test(cam)) move = 'pan-right';
    else if (/pull|wide|reveal/.test(cam)) move = 'pull-out';
    else {
      const cycle = ['push-in', 'pan-right', 'diagonal-crane', 'pan-left', 'push-in'];
      move = cycle[idx % cycle.length];
    }

    let trans = 'whip-right';
    if (isFirst) trans = 'none';
    else if (/climax|shock|twist|dramatic|tense|impact/.test(mood)) trans = 'flash-zoom';
    else if (/warm|calm|sad|emotional|peace|ending/.test(mood) || isLast) trans = 'dissolve';
    else trans = idx % 2 === 1 ? 'whip-right' : 'zoom-cut';

    let atmosphere = 'dust';
    if (/night|neon|cyber|mystery|dark|noir|space/.test(mood) || lookPreset === 'netflix-dark') atmosphere = 'noir-dust';
    else if (/rain|sad|storm|melancholy/.test(mood)) atmosphere = 'rain';
    else if (/fire|epic|angry|battle|chaos|climax/.test(mood)) atmosphere = 'embers';
    else if (/warm|happy|comedy|bright|vibrant/.test(mood) || lookPreset === 'vibrant-toon') atmosphere = 'sparkle';

    return {
      ...tShot,
      art,
      move,
      trans,
      atmosphere,
      mood,
    };
  });

  const payload = {
    title: String(title || '').slice(0, 90),
    totalDuration: Number(timeline.totalDuration) || 10,
    outroHold: Number(timeline.outroHold) || 1.2,
    ratio,
    captions: captions !== false,
    captionStyle: captionStyle || 'kinetic',
    lookPreset: lookPreset || 'auto',
    shots: safeShots,
  };

  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<title>${String(title || 'Lemo 2.5D AI Cinema').replace(/[<>&]/g, '')}</title>
<link rel="stylesheet" href="/core/fonts/fonts.css">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #090b10; }
  canvas { display: block; width: 100vw; height: 100vh; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script type="module">
import { drawKineticCaption, drawSafeSubtitle, safeZone } from '/core/lib.js';

const DATA = ${JSON.stringify(payload)};
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d', { alpha: false });

const W = Math.max(320, window.innerWidth || 1280);
const H = Math.max(320, window.innerHeight || 720);
const DPR = Math.min(2, window.devicePixelRatio || 1);
canvas.width = Math.round(W * DPR);
canvas.height = Math.round(H * DPR);
ctx.scale(DPR, DPR);
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';

// Deterministic PRNG (Mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261208);

// Precompute 2.5D parallax particles (background slow + foreground bokeh fast)
const PARTICLES = Array.from({ length: 48 }, (_, i) => {
  const depth = i < 16 ? 0.35 + rand() * 0.35 : (i < 38 ? 0.7 + rand() * 0.45 : 1.25 + rand() * 0.65);
  return {
    x: rand(),
    y: rand(),
    r: (depth > 1.2 ? 3.2 + rand() * 5.2 : 1.2 + rand() * 2.4) * (W / 1280),
    vx: (rand() - 0.5) * 0.018 * depth,
    vy: -(0.008 + rand() * 0.022) * depth,
    phase: rand() * Math.PI * 2,
    depth,
    alpha: depth > 1.2 ? 0.14 + rand() * 0.14 : 0.22 + rand() * 0.32,
  };
});

// Precompute subtle grain tile for cinematic texture
const grainCanvas = document.createElement('canvas');
grainCanvas.width = 160; grainCanvas.height = 160;
const gctx = grainCanvas.getContext('2d');
const gimg = gctx.createImageData(160, 160);
for (let i = 0; i < gimg.data.length; i += 4) {
  const v = rand() > 0.5 ? 255 : 0;
  gimg.data[i] = v; gimg.data[i + 1] = v; gimg.data[i + 2] = v;
  gimg.data[i + 3] = Math.floor(rand() * 16);
}
gctx.putImageData(gimg, 0, 0);

// The classic mix can use these editorial effects. The Studio story mix uses directed Foley.
const EV = [];
DATA.shots.forEach((sh, i) => {
  if (i === 0) {
    EV.push({ t: 0.04, type: 'thump', gain: 0.38, autoCue: true });
  } else {
    const flash = sh.trans === 'flash-zoom';
    EV.push({ t: Math.max(0.05, sh.start - 0.08), type: flash ? 'thump' : 'whoosh', gain: flash ? 0.52 : 0.34, autoCue: true });
  }
  if (sh.move === 'crash-zoom') {
    EV.push({ t: sh.start + 0.25, type: 'pop', gain: 0.36, autoCue: true });
  }
});
window.EV = EV;
window.DUR = DATA.totalDuration;
window.TEXTS = () => [];

// Load all shot artworks before READY = true
const images = new Map();
async function loadImages() {
  const unique = [...new Set(DATA.shots.map(s => s.art).filter(Boolean))];
  await Promise.all(unique.map(src => new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { images.set(src, img); resolve(); };
    img.onerror = () => resolve();
    img.src = src;
  })));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutCubic = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const easeInOutCubic = x => {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeOutBack = x => {
  const t = clamp(x, 0, 1);
  const c1 = 1.15, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function lookFilter(preset) {
  switch (preset) {
    case 'netflix-dark': return 'contrast(1.10) saturate(0.88) brightness(0.95)';
    case 'warm-cinema': return 'contrast(1.05) saturate(1.08) sepia(0.08)';
    case 'vibrant-toon': return 'contrast(1.06) saturate(1.14) brightness(1.02)';
    case 'clean-editorial': return 'contrast(1.04) saturate(1.02)';
    default: return 'contrast(1.05) saturate(1.06)';
  }
}

function drawCoverImage(img, scale, dxPx, dyPx, rotRad = 0, alpha = 1) {
  if (!img || !img.naturalWidth) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const baseScale = Math.max(W / iw, H / ih);
  const dw = iw * baseScale * scale;
  const dh = ih * baseScale * scale;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(W * 0.5 + dxPx, H * 0.5 + dyPx);
  if (rotRad) ctx.rotate(rotRad);
  ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
  ctx.restore();
}

function cameraForShot(sh, localT, dur) {
  const u = clamp(localT / Math.max(0.2, dur), 0, 1);
  const eu = easeInOutCubic(u);
  // Subtle organic handheld breathing drift so image never feels static
  const breathX = Math.sin(localT * 1.15 + sh.start) * (W * 0.0045);
  const breathY = Math.cos(localT * 0.85 + sh.start * 1.3) * (H * 0.0045);
  const breathRot = Math.sin(localT * 0.65 + sh.start) * 0.0032;

  let scale = 1.08;
  let dx = breathX;
  let dy = breathY;
  let rot = breathRot;

  switch (sh.move) {
    case 'snap-hook': {
      // Energetic punch-in on the opening 0.45s then smooth slow push
      const punch = easeOutBack(clamp(localT / 0.45, 0, 1));
      const shakeDecay = Math.exp(-localT * 7.5);
      scale = 1.24 - 0.14 * punch + 0.06 * eu;
      dx += Math.sin(localT * 42) * W * 0.006 * shakeDecay;
      dy += Math.cos(localT * 36) * H * 0.005 * shakeDecay;
      rot += Math.sin(localT * 28) * 0.006 * shakeDecay;
      break;
    }
    case 'crash-zoom': {
      const punch = easeOutCubic(clamp(localT / 0.38, 0, 1));
      const shakeDecay = Math.exp(-localT * 6.5);
      scale = 1.06 + 0.14 * punch + 0.04 * u;
      dx += Math.sin(localT * 48) * W * 0.008 * shakeDecay;
      dy += Math.cos(localT * 40) * H * 0.006 * shakeDecay;
      break;
    }
    case 'pan-right':
      scale = 1.15 + 0.04 * eu;
      dx += (0.042 - 0.084 * eu) * W;
      break;
    case 'pan-left':
      scale = 1.15 + 0.04 * eu;
      dx += (-0.042 + 0.084 * eu) * W;
      break;
    case 'diagonal-crane':
      scale = 1.12 + 0.08 * eu;
      dx += (-0.025 + 0.05 * eu) * W;
      dy += (0.022 - 0.044 * eu) * H;
      break;
    case 'pull-out':
      scale = 1.20 - 0.12 * eu;
      break;
    default: // push-in
      scale = 1.06 + 0.11 * eu;
      dy += (0.01 - 0.02 * eu) * H;
      break;
  }
  return { scale, dx, dy, rot };
}

function renderShotLayer(sh, t, extraDx = 0, extraScale = 1, alpha = 1) {
  const localT = Math.max(0, t - sh.start);
  const dur = Math.max(0.2, sh.end - sh.start);
  const img = images.get(sh.art);
  if (!img) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#141926');
    g.addColorStop(1, '#090c14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }
  const c = cameraForShot(sh, localT, dur);
  ctx.save();
  ctx.filter = lookFilter(DATA.lookPreset);
  drawCoverImage(img, c.scale * extraScale, c.dx + extraDx, c.dy, c.rot, alpha);
  ctx.restore();
}

function drawAtmosphere(sh, t) {
  const mode = sh.atmosphere || 'dust';
  ctx.save();
  if (mode === 'rain') {
    ctx.strokeStyle = 'rgba(205, 228, 255, 0.24)';
    ctx.lineWidth = Math.max(1, W / 1100);
    for (let i = 0; i < PARTICLES.length; i++) {
      const p = PARTICLES[i];
      const px = ((p.x + t * 0.14 * p.depth) % 1 + 1) % 1 * W;
      const py = ((p.y + t * 0.95 * p.depth) % 1 + 1) % 1 * H;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 6 * p.depth, py + 24 * p.depth);
      ctx.stroke();
    }
  } else {
    const color = mode === 'embers'
      ? [255, 162, 66]
      : mode === 'noir-dust'
        ? [170, 210, 255]
        : mode === 'sparkle'
          ? [255, 245, 200]
          : [255, 248, 232];
    ctx.globalCompositeOperation = 'screen';
    for (const p of PARTICLES) {
      const px = ((p.x + t * p.vx) % 1 + 1) % 1 * W;
      const py = ((p.y + t * p.vy) % 1 + 1) % 1 * H;
      const pulse = 0.65 + 0.35 * Math.sin(t * 2.4 + p.phase);
      const a = p.alpha * pulse;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, p.r * 2.2);
      grad.addColorStop(0, \`rgba(\${color[0]},\${color[1]},\${color[2]},\${a.toFixed(3)})\`);
      grad.addColorStop(1, \`rgba(\${color[0]},\${color[1]},\${color[2]},0)\`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, p.r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle moving volumetric rim/light leak
  ctx.globalCompositeOperation = 'screen';
  const lx = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.38)));
  const ly = H * 0.12;
  const leak = ctx.createRadialGradient(lx, ly, 0, lx, ly, W * 0.55);
  const leakRgb = mode === 'noir-dust' ? '64,148,255' : mode === 'embers' ? '255,120,40' : '255,214,148';
  leak.addColorStop(0, \`rgba(\${leakRgb},0.11)\`);
  leak.addColorStop(1, \`rgba(\${leakRgb},0)\`);
  ctx.fillStyle = leak;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawVignetteAndGrain(t) {
  ctx.save();
  // Subtle filmic vignette
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, W * 0.34, W * 0.5, H * 0.5, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, DATA.lookPreset === 'netflix-dark' ? 'rgba(0,0,0,0.46)' : 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Subtle bottom gradient scrim so subtitles always pop cleanly
  if (DATA.captions) {
    const scrim = ctx.createLinearGradient(0, H * 0.72, 0, H);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);
  }

  // Subtle animated grain
  const ox = -Math.floor((Math.sin(t * 97.3) * 0.5 + 0.5) * 80);
  const oy = -Math.floor((Math.cos(t * 63.1) * 0.5 + 0.5) * 80);
  ctx.globalAlpha = 0.24;
  ctx.drawImage(grainCanvas, ox, oy, W + 160, H + 160);
  ctx.restore();
}

function findActiveShot(t) {
  const shots = DATA.shots;
  if (!shots.length) return { idx: 0, sh: null };
  for (let i = 0; i < shots.length; i++) {
    if (t >= shots[i].start && t < shots[i].end) return { idx: i, sh: shots[i] };
  }
  return { idx: shots.length - 1, sh: shots[shots.length - 1] };
}

window.render = function render(t) {
  const clampedT = clamp(Number(t) || 0, 0, DATA.totalDuration);
  ctx.fillStyle = '#080a0f';
  ctx.fillRect(0, 0, W, H);

  const { idx, sh } = findActiveShot(clampedT);
  if (!sh) return;

  const prev = idx > 0 ? DATA.shots[idx - 1] : null;
  const localT = clampedT - sh.start;
  const transDur = sh.trans === 'dissolve' ? 0.42 : (sh.trans === 'flash-zoom' ? 0.28 : 0.30);

  if (prev && sh.trans !== 'none' && localT < transDur) {
    const p = clamp(localT / transDur, 0, 1);
    const ep = easeInOutCubic(p);

    if (sh.trans === 'whip-right') {
      // Smooth whip-pan with 3-sample directional motion blur
      const outX = -ep * W;
      const inX = (1 - ep) * W;
      const blurAmp = Math.sin(p * Math.PI) * (W * 0.032);
      renderShotLayer(prev, sh.start, outX, 1.03, 1);
      if (blurAmp > 2) {
        renderShotLayer(prev, sh.start, outX - blurAmp, 1.03, 0.28);
        renderShotLayer(sh, clampedT, inX + blurAmp, 1.03, 0.28);
      }
      renderShotLayer(sh, clampedT, inX, 1.02 - 0.02 * ep, 1);
    } else if (sh.trans === 'zoom-cut') {
      renderShotLayer(prev, sh.start, 0, 1 + 0.18 * ep, 1 - ep);
      renderShotLayer(sh, clampedT, 0, 1.14 - 0.14 * ep, ep);
    } else if (sh.trans === 'flash-zoom') {
      renderShotLayer(prev, sh.start, 0, 1 + 0.12 * ep, 1 - ep);
      renderShotLayer(sh, clampedT, 0, 1.18 - 0.18 * ep, ep);
      const flash = Math.sin(p * Math.PI) * 0.42;
      ctx.save();
      ctx.fillStyle = \`rgba(255,250,235,\${flash.toFixed(3)})\`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else {
      // Silky dissolve
      renderShotLayer(prev, sh.start, 0, 1.02, 1);
      renderShotLayer(sh, clampedT, 0, 1, ep);
    }
  } else {
    renderShotLayer(sh, clampedT, 0, 1, 1);
  }

  drawAtmosphere(sh, clampedT);
  drawVignetteAndGrain(clampedT);

  // Synced Thai Kinetic / Clean Captions via /core/lib.js
  if (DATA.captions && sh.voice) {
    if (DATA.captionStyle === 'clean') {
      const active = clampedT >= (sh.voiceStart ?? sh.start) && clampedT <= Math.min(sh.end - 0.08, (sh.voiceEnd ?? sh.end) + 0.28);
      if (active) {
        drawSafeSubtitle(ctx, sh.voice, {
          width: W,
          height: H,
          ratio: DATA.ratio,
          fontFamily: '"Kanit", "Prompt", "IBM Plex Sans Thai", sans-serif',
        });
      }
    } else {
      drawKineticCaption(ctx, sh, clampedT, {
        width: W,
        height: H,
        ratio: DATA.ratio,
        fontFamily: '"Kanit", "Prompt", "IBM Plex Sans Thai", sans-serif',
        highlightBg: '#FFE047',
        highlightColor: '#0f172a',
      });
    }
  }
};

await Promise.all([document.fonts.ready, loadImages()]);
window.render(0);
window.READY = true;
</script>
</body>
</html>
`;
}

export async function writeCinema25dIndex(outDir, opts) {
  const html = buildCinema25dHtml(opts);
  const outPath = path.join(outDir, 'index.html');
  await writeFile(outPath, html, 'utf8');
  return outPath;
}
