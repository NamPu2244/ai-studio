// Cozy Painted Diorama — Modular 2.5D Storybook & Chibi Standee Actor Engine v2
// Supports:
//  - 4 Style Presets: 'chibi' (2.5-head default), 'storybook' (taller 3-head ink & gouache),
//    'painterly' (lineless soft watercolor), 'cloaked' (poetic silhouetted figure with glowing eyes)
//  - 6 Outfits ('cloak'|'jacket'|'coat'|'armor'|'robe'|'uniform'), 8 Hairstyles, 6 Hats, 8 Props
//  - 8 Expressions ('happy'|'calm'|'awe'|'worried'|'angry'|'sad'|'smug'|'dead') + Live Lip-Sync + 2-Frame Walk
//  - Floating Emote Bubbles ('!'|'?'|'sweat'|'anger'|'sparkle'|'heart'|'sleep')
//  - Cast Bible Visual Variant Overlays ('rune_mark', 'scar', 'bandage', 'glasses', 'aura')
import * as THREE from 'three';
import { mulberry32, addGlowSprite } from './diorama_kit.js';

function applyPaperTooth(ctx, w, h, alpha = 0.045) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const r = mulberry32(8881);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,248,236,${alpha})` : `rgba(55,38,28,${alpha})`;
    ctx.fillRect(r() * w, r() * h, 2, 2);
  }
  ctx.restore();
}

function addCreamCutoutRim(srcCanvas, borderPx = 11, borderColor = '#fcf5e6', edgeColor = '#d2c5b2') {
  const w = srcCanvas.width, h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d');

  function dilate(radius, color, offY = 0) {
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tg = tmp.getContext('2d');
    const steps = 28;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      tg.drawImage(srcCanvas, Math.cos(a) * radius, Math.sin(a) * radius + offY);
    }
    tg.drawImage(srcCanvas, 0, offY);
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = color;
    tg.fillRect(0, 0, w, h);
    return tmp;
  }

  g.drawImage(dilate(borderPx + 2, edgeColor, 4), 0, 0);
  g.drawImage(dilate(borderPx, borderColor, 0), 0, 0);
  g.drawImage(srcCanvas, 0, 0);
  applyPaperTooth(g, w, h, 0.045);
  return out;
}

function normalizeVariants(cfg) {
  const raw = [];
  if (cfg.variant) raw.push(String(cfg.variant));
  if (Array.isArray(cfg.variants)) raw.push(...cfg.variants.map(v => (typeof v === 'string' ? v : (v?.id || v?.label || ''))));
  return raw.join(' ').toLowerCase();
}

function drawProp(g, prop, ink, lineless, cfg) {
  const strokeIf = (w = 6) => {
    if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); }
  };
  if (prop === 'lanternStaff' || prop === 'lantern') {
    g.strokeStyle = lineless ? '#6b472d' : ink; g.lineWidth = lineless ? 10 : 14;
    g.beginPath(); g.moveTo(360, 272); g.quadraticCurveTo(364, 420, 348, 578); g.stroke();
    g.strokeStyle = '#9e6c47'; g.lineWidth = 8; g.stroke();
    g.strokeStyle = lineless ? '#6b472d' : ink; g.lineWidth = 8;
    g.beginPath(); g.arc(360, 258, 25, Math.PI * 0.9, Math.PI * 2.15); g.stroke();
    g.fillStyle = '#ffe188';
    g.beginPath(); g.arc(364, 266, 22, 0, Math.PI * 2); g.fill(); strokeIf(5);
    g.fillStyle = '#fffbe3'; g.beginPath(); g.arc(357, 259, 8.5, 0, Math.PI * 2); g.fill();
  } else if (prop === 'book') {
    g.fillStyle = '#a8574a';
    g.beginPath(); g.roundRect(318, 434, 62, 52, 8); g.fill(); strokeIf(6);
    g.fillStyle = '#f8efd8';
    g.beginPath(); g.roundRect(326, 442, 46, 36, 4); g.fill(); strokeIf(4);
    g.fillStyle = '#ebb853';
    g.beginPath(); g.arc(349, 460, 7, 0, Math.PI * 2); g.fill();
  } else if (prop === 'sword') {
    g.save();
    g.translate(356, 468); g.rotate(-0.22);
    // Blade
    g.fillStyle = '#d8e3ee';
    g.beginPath(); g.moveTo(-10, -16); g.lineTo(-7, -155); g.lineTo(0, -182); g.lineTo(7, -155); g.lineTo(10, -16); g.closePath();
    g.fill(); strokeIf(5);
    g.fillStyle = '#eef5fb'; g.fillRect(-2, -150, 4, 130);
    // Crossguard & pommel
    g.fillStyle = '#e0ae52';
    g.beginPath(); g.roundRect(-28, -20, 56, 14, 6); g.fill(); strokeIf(5);
    g.fillStyle = '#6c4232';
    g.beginPath(); g.roundRect(-8, -6, 16, 44, 5); g.fill(); strokeIf(5);
    g.fillStyle = '#e0ae52';
    g.beginPath(); g.arc(0, 42, 10, 0, Math.PI * 2); g.fill(); strokeIf(5);
    g.restore();
  } else if (prop === 'flashlight') {
    g.save();
    g.translate(348, 466); g.rotate(-0.18);
    g.fillStyle = '#4c586b';
    g.beginPath(); g.roundRect(-12, -12, 56, 22, 7); g.fill(); strokeIf(5);
    g.fillStyle = '#6b798f';
    g.beginPath(); g.roundRect(36, -16, 18, 30, 5); g.fill(); strokeIf(5);
    g.fillStyle = '#fff5be';
    g.beginPath(); g.ellipse(54, -1, 6, 13, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  } else if (prop === 'coffee') {
    g.fillStyle = '#f6efe3';
    g.beginPath(); g.roundRect(328, 446, 36, 42, 7); g.fill(); strokeIf(5);
    g.fillStyle = '#c48358';
    g.beginPath(); g.roundRect(329, 459, 34, 15, 2); g.fill();
    g.fillStyle = '#5a4033';
    g.beginPath(); g.roundRect(324, 439, 44, 10, 5); g.fill(); strokeIf(4);
  } else if (prop === 'bag') {
    g.fillStyle = '#9e6340';
    g.beginPath(); g.roundRect(320, 460, 56, 54, 12); g.fill(); strokeIf(6);
    g.fillStyle = '#b9774d';
    g.beginPath(); g.roundRect(320, 460, 56, 24, 10); g.fill(); strokeIf(5);
    g.fillStyle = '#ecc05a';
    g.beginPath(); g.arc(348, 484, 6, 0, Math.PI * 2); g.fill();
  } else if (prop === 'scroll') {
    g.save(); g.translate(350, 464); g.rotate(0.28);
    g.fillStyle = '#f3e3be';
    g.beginPath(); g.roundRect(-14, -42, 28, 84, 8); g.fill(); strokeIf(5);
    g.fillStyle = '#c95e4c'; g.fillRect(-14, -5, 28, 10);
    g.restore();
  }
}

function drawBackHair(g, hairStyle, hairColor, ink, lineless) {
  const strokeIf = (w = 6) => { if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); } };
  g.fillStyle = hairColor;
  if (hairStyle === 'long') {
    g.beginPath();
    g.moveTo(166, 314); g.quadraticCurveTo(148, 430, 166, 514);
    g.quadraticCurveTo(254, 536, 342, 514); g.quadraticCurveTo(360, 430, 342, 314);
    g.closePath(); g.fill(); strokeIf(6);
  } else if (hairStyle === 'twintails') {
    for (const dir of [-1, 1]) {
      const bx = 254 + dir * 82;
      g.beginPath();
      g.moveTo(bx, 316);
      g.quadraticCurveTo(bx + dir * 48, 360, bx + dir * 32, 468);
      g.quadraticCurveTo(bx + dir * 6, 456, bx - dir * 2, 380);
      g.closePath(); g.fill(); strokeIf(6);
    }
  } else if (hairStyle === 'ponytail') {
    g.beginPath();
    g.moveTo(318, 290);
    g.quadraticCurveTo(392, 304, 384, 412);
    g.quadraticCurveTo(354, 424, 344, 368);
    g.closePath(); g.fill(); strokeIf(6);
  } else if (hairStyle === 'bob') {
    g.beginPath();
    g.ellipse(254, 356, 98, 76, 0, 0, Math.PI * 2);
    g.fill(); strokeIf(6);
  }
}

function drawOutfit(g, cfg, ink, lineless, preset) {
  const strokeIf = (w = 6) => { if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); } };
  const outfit = cfg.outfit || (preset === 'cloaked' ? 'cloak' : 'cloak');
  const mainCol = cfg.capeColor || cfg.cloak || cfg.outfitColor || '#689e80';
  const innerCol = cfg.tunicColor || cfg.tunic || '#f7e6c2';
  const accentCol = cfg.scarfColor || cfg.scarf || '#df715a';

  if (preset === 'cloaked') {
    // Tall poetic sweeping cloak silhouette
    g.fillStyle = mainCol;
    g.beginPath();
    g.moveTo(190, 378); g.quadraticCurveTo(138, 474, 152, 560);
    g.quadraticCurveTo(254, 584, 356, 560);
    g.quadraticCurveTo(370, 474, 318, 378);
    g.closePath(); g.fill(); strokeIf(6);
    g.fillStyle = 'rgba(20, 18, 38, 0.24)';
    g.beginPath();
    g.moveTo(190, 378); g.quadraticCurveTo(148, 472, 162, 558);
    g.lineTo(222, 566); g.lineTo(234, 392); g.closePath(); g.fill();
    // Glowing trim along cloak hem
    g.strokeStyle = accentCol; g.lineWidth = 7;
    g.beginPath(); g.moveTo(164, 542); g.quadraticCurveTo(254, 562, 344, 542); g.stroke();
    return;
  }

  if (outfit === 'jacket') {
    // Modern casual jacket / hoodie
    g.fillStyle = mainCol;
    g.beginPath();
    g.roundRect(178, 412, 152, 132, 26); g.fill(); strokeIf(6);
    // Inner tee
    g.fillStyle = innerCol;
    g.beginPath(); g.roundRect(228, 418, 52, 122, 8); g.fill(); strokeIf(4);
    // Collar + zipper detail
    g.fillStyle = accentCol;
    g.beginPath(); g.roundRect(196, 408, 116, 22, 10); g.fill(); strokeIf(5);
    // Pockets
    g.fillStyle = 'rgba(38, 32, 56, 0.16)';
    g.beginPath(); g.roundRect(190, 492, 32, 26, 7); g.fill();
    g.beginPath(); g.roundRect(286, 492, 32, 26, 7); g.fill();
  } else if (outfit === 'coat') {
    // Long detective / explorer trench coat
    g.fillStyle = mainCol;
    g.beginPath();
    g.moveTo(188, 410); g.lineTo(166, 550); g.quadraticCurveTo(254, 564, 342, 550); g.lineTo(320, 410);
    g.closePath(); g.fill(); strokeIf(6);
    // Coat lapels
    g.fillStyle = innerCol;
    g.beginPath(); g.moveTo(228, 414); g.lineTo(254, 466); g.lineTo(280, 414); g.closePath(); g.fill(); strokeIf(4);
    // Belt & buckle
    g.fillStyle = accentCol;
    g.beginPath(); g.roundRect(178, 480, 152, 18, 6); g.fill(); strokeIf(4);
    g.fillStyle = '#f0c45e';
    g.beginPath(); g.roundRect(243, 478, 22, 22, 4); g.fill(); strokeIf(4);
  } else if (outfit === 'armor') {
    // Cozy chibi knight plate & pauldrons
    g.fillStyle = mainCol;
    g.beginPath(); g.roundRect(184, 414, 140, 128, 24); g.fill(); strokeIf(6);
    // Shoulder pauldrons
    g.fillStyle = innerCol;
    g.beginPath(); g.ellipse(186, 434, 30, 22, -0.25, 0, Math.PI * 2); g.fill(); strokeIf(5);
    g.beginPath(); g.ellipse(322, 434, 30, 22, 0.25, 0, Math.PI * 2); g.fill(); strokeIf(5);
    // Chest crest
    g.fillStyle = accentCol;
    g.beginPath(); g.moveTo(254, 436); g.lineTo(276, 456); g.lineTo(254, 492); g.lineTo(232, 456); g.closePath();
    g.fill(); strokeIf(4);
  } else if (outfit === 'uniform') {
    // Security guard / school uniform with shirt, tie & badge
    g.fillStyle = mainCol;
    g.beginPath(); g.roundRect(182, 412, 144, 130, 22); g.fill(); strokeIf(6);
    // Tie
    g.fillStyle = accentCol;
    g.beginPath(); g.moveTo(246, 418); g.lineTo(262, 418); g.lineTo(266, 492); g.lineTo(254, 508); g.lineTo(242, 492); g.closePath();
    g.fill(); strokeIf(4);
    // Gold badge on left chest
    g.fillStyle = '#f5cb66';
    g.beginPath(); g.arc(290, 452, 11, 0, Math.PI * 2); g.fill(); strokeIf(4);
  } else if (outfit === 'robe') {
    // Flowing scholar / arcane robe with sash
    g.fillStyle = mainCol;
    g.beginPath();
    g.moveTo(196, 408); g.quadraticCurveTo(160, 480, 168, 554);
    g.quadraticCurveTo(254, 570, 340, 554); g.quadraticCurveTo(348, 480, 312, 408);
    g.closePath(); g.fill(); strokeIf(6);
    // Vertical embroidered stole
    g.fillStyle = accentCol;
    g.beginPath(); g.roundRect(236, 416, 36, 138, 6); g.fill(); strokeIf(4);
    g.fillStyle = innerCol;
    g.beginPath(); g.arc(254, 452, 9, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(254, 492, 9, 0, Math.PI * 2); g.fill();
  } else {
    // Default cozy bell-shaped capelet body
    g.fillStyle = mainCol;
    g.beginPath();
    g.moveTo(198, 410); g.quadraticCurveTo(154, 480, 176, 542);
    g.quadraticCurveTo(254, 566, 328, 540);
    g.quadraticCurveTo(348, 480, 304, 410);
    g.closePath(); g.fill(); strokeIf(6);
    // Soft crescent shade on left side of cape
    g.fillStyle = 'rgba(54, 46, 72, 0.16)';
    g.beginPath();
    g.moveTo(198, 410); g.quadraticCurveTo(154, 480, 176, 542);
    g.quadraticCurveTo(212, 552, 224, 546); g.lineTo(228, 416);
    g.closePath(); g.fill();
    // Cream front bib & golden buttons
    g.fillStyle = innerCol;
    g.beginPath();
    g.moveTo(226, 422); g.lineTo(214, 544); g.quadraticCurveTo(254, 554, 290, 542); g.lineTo(278, 422);
    g.closePath(); g.fill(); strokeIf(6);
    g.fillStyle = '#efba53';
    g.beginPath(); g.arc(254, 466, 8.5, 0, Math.PI * 2); g.fill(); strokeIf(5);
    g.beginPath(); g.arc(254, 502, 7.5, 0, Math.PI * 2); g.fill(); strokeIf(5);
    // Warm accent scarf
    g.fillStyle = accentCol;
    g.beginPath(); g.ellipse(254, 422, 62, 22, 0, 0, Math.PI * 2); g.fill(); strokeIf(6);
    g.beginPath();
    g.moveTo(276, 434); g.quadraticCurveTo(304, 462, 296, 496);
    g.quadraticCurveTo(280, 500, 268, 486); g.quadraticCurveTo(272, 460, 260, 438);
    g.closePath(); g.fill(); strokeIf(6);
  }
}

function drawFrontHair(g, hairStyle, hairColor, ink, lineless) {
  const strokeIf = (w = 6) => { if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); } };
  g.fillStyle = hairColor;
  if (hairStyle === 'messy') {
    g.beginPath();
    g.arc(254, 312, 88, Math.PI * 0.92, Math.PI * 2.08);
    g.lineTo(324, 326); g.lineTo(298, 292); g.lineTo(276, 330);
    g.lineTo(250, 292); g.lineTo(222, 330); g.lineTo(194, 294); g.lineTo(170, 326);
    g.closePath(); g.fill(); strokeIf(6);
  } else if (hairStyle === 'short' || hairStyle === 'elder') {
    g.beginPath();
    g.arc(254, 314, 87, Math.PI * 0.96, Math.PI * 2.04);
    g.quadraticCurveTo(298, 304, 254, 316);
    g.quadraticCurveTo(208, 304, 168, 316);
    g.closePath(); g.fill(); strokeIf(6);
  } else {
    // Fluffy storybook hair bangs (default, long, ponytail, twintails, bob)
    g.beginPath();
    g.arc(254, 314, 88, Math.PI * 0.90, Math.PI * 2.10);
    g.quadraticCurveTo(318, 336, 292, 300);
    g.quadraticCurveTo(254, 338, 212, 302);
    g.quadraticCurveTo(188, 332, 168, 322);
    g.closePath(); g.fill(); strokeIf(6);
  }
}

function drawHat(g, hatStyle, cfg, ink, lineless) {
  const strokeIf = (w = 6) => { if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); } };
  const hatCol = cfg.hatColor || cfg.hat || (hatStyle === 'beret' ? '#c96859' : hatStyle === 'cap' ? '#3d4c68' : '#58826e');

  if (hatStyle === 'wizard') {
    g.fillStyle = hatCol;
    g.beginPath(); g.ellipse(254, 272, 122, 34, -0.05, 0, Math.PI * 2); g.fill(); strokeIf(6);
    g.beginPath();
    g.moveTo(182, 268);
    g.quadraticCurveTo(192, 146, 286, 144);
    g.quadraticCurveTo(354, 150, 366, 206);
    g.quadraticCurveTo(324, 194, 314, 264);
    g.quadraticCurveTo(250, 278, 182, 268);
    g.closePath(); g.fill(); strokeIf(6);
    g.fillStyle = cfg.bandColor || '#de8b55';
    g.beginPath(); g.roundRect(194, 240, 118, 22, 8); g.fill(); strokeIf(5);
    g.fillStyle = '#f5cb66';
    g.beginPath(); g.roundRect(242, 236, 28, 30, 5); g.fill(); strokeIf(5);
  } else if (hatStyle === 'beret') {
    g.fillStyle = hatCol;
    g.beginPath();
    g.moveTo(170, 280); g.quadraticCurveTo(212, 198, 296, 210);
    g.quadraticCurveTo(352, 222, 338, 274); g.quadraticCurveTo(254, 256, 170, 280);
    g.closePath(); g.fill(); strokeIf(6);
    g.fillStyle = '#f2c464';
    g.beginPath(); g.ellipse(294, 246, 16, 8, -0.35, 0, Math.PI * 2); g.fill(); strokeIf(5);
  } else if (hatStyle === 'cap') {
    g.fillStyle = hatCol;
    g.beginPath(); g.arc(254, 284, 88, Math.PI, Math.PI * 2); g.closePath(); g.fill(); strokeIf(6);
    g.fillStyle = '#263248';
    g.beginPath(); g.ellipse(276, 284, 96, 18, -0.05, 0, Math.PI * 2); g.fill(); strokeIf(5);
    g.fillStyle = '#f2c864';
    g.beginPath(); g.arc(254, 248, 10, 0, Math.PI * 2); g.fill();
  } else if (hatStyle === 'hood') {
    g.fillStyle = hatCol;
    g.beginPath();
    g.arc(254, 324, 106, Math.PI * 0.85, Math.PI * 2.15);
    g.quadraticCurveTo(334, 254, 254, 246);
    g.quadraticCurveTo(174, 254, 160, 356);
    g.closePath(); g.fill(); strokeIf(6);
  } else if (hatStyle === 'crown') {
    g.fillStyle = '#f4c85b';
    g.beginPath();
    g.moveTo(198, 266); g.lineTo(206, 210); g.lineTo(234, 240); g.lineTo(254, 196);
    g.lineTo(274, 240); g.lineTo(302, 210); g.lineTo(310, 266); g.closePath();
    g.fill(); strokeIf(5);
    g.fillStyle = '#d95858';
    g.beginPath(); g.arc(254, 246, 8, 0, Math.PI * 2); g.fill();
  }
}

function drawVariantsOverlay(g, variantStr, ink) {
  if (!variantStr) return;
  // Glowing arcane rune mark on left chest (e.g. Noctria Claus!)
  if (/rune|อักขระ|รูน|mark|sigil/.test(variantStr)) {
    g.save();
    g.translate(280, 464);
    const glow = g.createRadialGradient(0, 0, 2, 0, 0, 28);
    glow.addColorStop(0, 'rgba(138, 92, 255, 0.85)');
    glow.addColorStop(0.5, 'rgba(72, 34, 160, 0.45)');
    glow.addColorStop(1, 'rgba(40, 20, 90, 0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(0, 0, 28, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1b112e'; g.lineWidth = 5;
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#d3b8ff'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(0, -13); g.lineTo(0, 13); g.moveTo(-9, -6); g.lineTo(9, 6); g.moveTo(9, -6); g.lineTo(-9, 6); g.stroke();
    g.restore();
  }
  // Scar on cheek/eye
  if (/scar|แผลเป็น|บาดแผล/.test(variantStr)) {
    g.strokeStyle = '#a34f4a'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(286, 326); g.lineTo(302, 358); g.stroke();
  }
  // Bandage patch
  if (/bandage|ผ้าพันแผล|พลาสเตอร์/.test(variantStr)) {
    g.save(); g.translate(206, 360); g.rotate(-0.25);
    g.fillStyle = '#f8f0df'; g.strokeStyle = ink; g.lineWidth = 3.5;
    g.beginPath(); g.roundRect(-14, -7, 28, 14, 5); g.fill(); g.stroke();
    g.restore();
  }
  // Round glasses
  if (/glass|แว่น/.test(variantStr)) {
    g.strokeStyle = '#4f3a2e'; g.lineWidth = 4.5;
    g.beginPath(); g.arc(224, 342, 20, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(284, 342, 20, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(244, 342); g.lineTo(264, 342); g.stroke();
  }
}

function drawChibiCanvas(cfg, pose = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 640;
  const g = c.getContext('2d');
  const preset = cfg.stylePreset || 'chibi';
  const lineless = preset === 'painterly';
  const ink = cfg.inkColor || cfg.ink || '#473026';
  const blink = Boolean(pose.blink);
  const mouthOpen = Boolean(pose.mouthOpen);
  const expr = cfg.status === 'dead' ? 'dead' : (pose.expression || cfg.expression || 'happy');
  const stepPhase = pose.stepPhase || 0;
  const variantStr = normalizeVariants(cfg);
  const strokeIf = (w = 6) => { if (!lineless) { g.strokeStyle = ink; g.lineWidth = w; g.stroke(); } };

  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Slightly taller storybook proportions when stylePreset === 'storybook'
  if (preset === 'storybook') {
    g.save();
    g.translate(256, 580);
    g.scale(0.92, 1.07);
    g.translate(-256, -580);
  }

  // Optional aura glow behind standee for powered-up variant
  if (/aura|พลัง|ออร่า/.test(variantStr)) {
    const ag = g.createRadialGradient(254, 410, 40, 254, 410, 210);
    ag.addColorStop(0, 'rgba(255, 224, 130, 0.35)');
    ag.addColorStop(1, 'rgba(255, 224, 130, 0)');
    g.fillStyle = ag;
    g.fillRect(40, 180, 430, 420);
  }

  const hairStyle = cfg.hairStyle || 'bangs';
  const hairColor = cfg.hairColor || cfg.hair || '#85533a';
  if (preset !== 'cloaked') {
    drawBackHair(g, hairStyle, hairColor, ink, lineless);
  }

  // Carried prop (default 'lanternStaff' ONLY for classic fantasy cloak when prop not explicitly set)
  const defaultProp = cfg.outfit && cfg.outfit !== 'cloak' ? 'none' : 'lanternStaff';
  const prop = cfg.prop ?? defaultProp;
  if (prop && prop !== 'none') drawProp(g, prop, ink, lineless, cfg);

  // Cute boots with alternating walk offset
  const footL = Math.sin(stepPhase) * 12;
  const footR = -Math.sin(stepPhase) * 12;
  g.fillStyle = cfg.bootColor || cfg.boot || '#704634';
  g.beginPath(); g.ellipse(222, 558 + footL, 28, 17, 0, 0, Math.PI * 2); g.fill(); strokeIf(6);
  g.beginPath(); g.ellipse(286, 558 + footR, 28, 17, 0, 0, Math.PI * 2); g.fill(); strokeIf(6);

  // Outfit body
  drawOutfit(g, cfg, ink, lineless, preset);

  // Tiny round hand
  const skinCol = cfg.skinColor || cfg.skin || '#fae0c6';
  if (preset !== 'cloaked') {
    g.fillStyle = skinCol;
    g.beginPath(); g.arc(346, 464, 17, 0, Math.PI * 2); g.fill(); strokeIf(6);
  }

  // Head
  if (preset === 'cloaked') {
    // Deep poetic hooded head with softly glowing eyes
    g.fillStyle = cfg.capeColor || cfg.cloak || '#313954';
    g.beginPath(); g.ellipse(254, 330, 84, 82, 0, 0, Math.PI * 2); g.fill(); strokeIf(6);
    g.fillStyle = '#181828';
    g.beginPath(); g.ellipse(254, 342, 62, 56, 0, 0, Math.PI * 2); g.fill();
    for (const ex of [232, 276]) {
      g.fillStyle = blink ? '#7e8ba8' : (cfg.eyeGlow || '#ffe599');
      g.beginPath(); g.ellipse(ex, 344, 8, blink ? 2.5 : 10, 0, 0, Math.PI * 2); g.fill();
    }
  } else {
    g.fillStyle = skinCol;
    g.beginPath(); g.ellipse(254, 336, 86, 78, 0, 0, Math.PI * 2); g.fill(); strokeIf(6);
    g.fillStyle = 'rgba(145, 95, 86, 0.13)';
    g.beginPath(); g.arc(238, 342, 72, Math.PI * 0.62, Math.PI * 1.38); g.fill();

    // Front hair bangs
    drawFrontHair(g, hairStyle, hairColor, ink, lineless);

    // Hat (modern outfits default to 'none' unless explicitly requested)
    const defaultHat = cfg.outfit && cfg.outfit !== 'cloak' ? 'none' : 'wizard';
    const hatStyle = cfg.hatStyle ?? defaultHat;
    if (hatStyle && hatStyle !== 'none') drawHat(g, hatStyle, cfg, ink, lineless);

    // Rosy cheeks
    g.fillStyle = '#f2988a'; g.globalAlpha = expr === 'dead' ? 0.15 : 0.60;
    g.beginPath(); g.ellipse(204, 360, 18, 11, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(304, 360, 18, 11, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;

    // Expressive eyes (8 emotions!)
    for (const [idx, ex] of [[0, 224], [1, 284]]) {
      if (expr === 'dead') {
        g.strokeStyle = ink; g.lineWidth = 5;
        g.beginPath(); g.moveTo(ex - 9, 334); g.lineTo(ex + 9, 352); g.moveTo(ex + 9, 334); g.lineTo(ex - 9, 352); g.stroke();
      } else if (blink) {
        g.strokeStyle = ink; g.lineWidth = 5;
        g.beginPath(); g.arc(ex, 344, 11, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      } else {
        g.fillStyle = ink;
        const ry = expr === 'awe' ? 16 : (expr === 'smug' || expr === 'calm' ? 11 : 14.5);
        g.beginPath(); g.ellipse(ex, 342, 12, ry, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fffdf8';
        g.beginPath(); g.arc(ex + 4, 336, 5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(ex - 4, 347, 2.5, 0, Math.PI * 2); g.fill();
        // Eyebrows for angry / worried / sad / smug
        g.strokeStyle = ink; g.lineWidth = 4.5;
        if (expr === 'angry') {
          g.beginPath(); g.moveTo(ex - 13, idx === 0 ? 320 : 326); g.lineTo(ex + 13, idx === 0 ? 326 : 320); g.stroke();
        } else if (expr === 'worried' || expr === 'sad') {
          g.beginPath(); g.moveTo(ex - 12, idx === 0 ? 326 : 320); g.lineTo(ex + 12, idx === 0 ? 320 : 326); g.stroke();
        } else if (expr === 'smug') {
          g.beginPath(); g.moveTo(ex - 12, 323); g.lineTo(ex + 12, 321); g.stroke();
        }
      }
    }

    // Mustache for elder style if requested
    if (hairStyle === 'elder' && cfg.mustache !== false) {
      g.fillStyle = hairColor;
      g.beginPath(); g.ellipse(242, 360, 14, 6, -0.15, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(266, 360, 14, 6, 0.15, 0, Math.PI * 2); g.fill();
    }

    // Mouth expression + live Lip-Sync!
    g.strokeStyle = ink; g.lineWidth = 4.5;
    if (mouthOpen && expr !== 'dead') {
      g.fillStyle = '#c46c5c';
      g.beginPath(); g.ellipse(254, 362, 9.5, 10.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    } else if (expr === 'awe' || expr === 'curious') {
      g.fillStyle = '#c46c5c';
      g.beginPath(); g.ellipse(254, 362, 7.5, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    } else if (expr === 'worried' || expr === 'sad' || expr === 'angry') {
      g.beginPath(); g.arc(254, 368, 9, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke();
    } else if (expr === 'dead') {
      g.beginPath(); g.moveTo(244, 364); g.lineTo(264, 364); g.stroke();
    } else if (expr === 'calm') {
      g.beginPath(); g.moveTo(244, 360); g.quadraticCurveTo(254, 365, 264, 360); g.stroke();
    } else if (expr === 'smug') {
      g.beginPath(); g.moveTo(243, 362); g.quadraticCurveTo(258, 366, 268, 355); g.stroke();
    } else {
      g.beginPath(); g.arc(254, 356, 10, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
  }

  // Cast Bible permanent visual variant overlays (rune mark, scar, bandage, glasses)
  drawVariantsOverlay(g, variantStr, ink);

  if (preset === 'storybook') g.restore();

  const rimColor = preset === 'cloaked' ? '#e8dfd4' : '#fcf5e6';
  return addCreamCutoutRim(c, cfg.rimWidth ?? (lineless ? 9 : 11), rimColor, '#d2c5b2');
}

// Soft radial ground contact shadow texture
let _contactTex = null;
function getContactShadowTex() {
  if (_contactTex) return _contactTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(38, 34, 58, 0.44)');
  grad.addColorStop(0.55, 'rgba(42, 38, 64, 0.18)');
  grad.addColorStop(1.0, 'rgba(42, 38, 64, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c);
  return _contactTex;
}

// Floating Emote Bubble texture cache ('!' | '?' | 'sweat' | 'anger' | 'sparkle' | 'heart' | 'sleep')
const _emoteCache = new Map();
function getEmoteTex(kind) {
  if (_emoteCache.has(kind)) return _emoteCache.get(kind);
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d');
  // Warm cream cloud speech bubble
  g.fillStyle = '#fff9ee'; g.strokeStyle = '#473026'; g.lineWidth = 7;
  g.beginPath(); g.roundRect(22, 18, 116, 98, 36); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(68, 114); g.lineTo(80, 140); g.lineTo(96, 114); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff9ee'; g.fillRect(66, 106, 32, 12);

  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === '!') {
    g.fillStyle = '#d95448'; g.font = '900 64px sans-serif'; g.fillText('!', 80, 68);
  } else if (kind === '?') {
    g.fillStyle = '#4c72b8'; g.font = '900 62px sans-serif'; g.fillText('?', 80, 68);
  } else if (kind === 'heart') {
    g.fillStyle = '#e26a7a'; g.font = '700 56px sans-serif'; g.fillText('♥', 80, 70);
  } else if (kind === 'sparkle') {
    g.fillStyle = '#e8a838'; g.font = '700 56px sans-serif'; g.fillText('✦', 80, 68);
  } else if (kind === 'sweat') {
    g.fillStyle = '#5fa8e0';
    g.beginPath(); g.moveTo(80, 36); g.quadraticCurveTo(106, 76, 80, 96); g.quadraticCurveTo(54, 76, 80, 36); g.fill();
  } else if (kind === 'anger') {
    g.strokeStyle = '#d64545'; g.lineWidth = 7;
    for (const [dx, dy] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
      g.beginPath(); g.arc(80 + dx, 67 + dy, 10, 0, Math.PI * 2); g.stroke();
    }
  } else {
    g.fillStyle = '#6c7ba8'; g.font = '800 44px sans-serif'; g.fillText('Zz', 80, 68);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _emoteCache.set(kind, tex);
  return tex;
}

export function createChibiActor(scene, opts = {}) {
  const cfg = {
    stylePreset: opts.stylePreset || 'chibi',
    scale: opts.scale ?? 1.0,
    ...opts
  };

  function makeTex(pose) {
    const t = new THREE.CanvasTexture(drawChibiCanvas(cfg, pose));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  // Pre-build open, blink, talking (lip-sync), and walk-step textures (0 per-frame redraw cost!)
  let texOpen = makeTex({ blink: false, mouthOpen: false, stepPhase: 0 });
  let texBlink = makeTex({ blink: true, mouthOpen: false, stepPhase: 0 });
  let texTalk = makeTex({ blink: false, mouthOpen: true, stepPhase: 0 });
  let texStepA = makeTex({ blink: false, mouthOpen: false, stepPhase: 1.4 });
  let texStepB = makeTex({ blink: false, mouthOpen: false, stepPhase: -1.4 });

  const group = new THREE.Group();
  const cardW = 1.62 * cfg.scale;
  const cardH = 2.02 * cfg.scale;

  const mat = new THREE.MeshStandardMaterial({
    map: texOpen,
    transparent: false,
    alphaTest: 0.48,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide
  });
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texOpen,
    alphaTest: 0.48
  });

  const card = new THREE.Mesh(new THREE.PlaneGeometry(cardW, cardH), mat);
  card.position.y = cardH * 0.43;
  card.castShadow = true;
  card.receiveShadow = true;
  card.customDepthMaterial = depthMat;
  card.userData.isCutout = true;
  group.add(card);

  // Soft contact ground shadow right beneath boots
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15 * cfg.scale, 0.56 * cfg.scale),
    new THREE.MeshBasicMaterial({ map: getContactShadowTex(), transparent: true, depthWrite: false })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.02;
  contact.userData.isCutout = true;
  group.add(contact);

  // Floating Emote Bubble Sprite (hidden unless state.emote is set)
  const emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
  emoteSprite.position.set(0.55 * cfg.scale, cardH * 0.94, 0.14);
  emoteSprite.scale.set(0.62 * cfg.scale, 0.62 * cfg.scale, 1);
  emoteSprite.visible = false;
  emoteSprite.userData.isCutout = true;
  group.add(emoteSprite);
  let activeEmote = '';

  // Optional carried staff/flashlight practical warm glow & light
  let staffLight = null;
  let staffHalo = null;
  const defaultProp = cfg.outfit && cfg.outfit !== 'cloak' ? 'none' : 'lanternStaff';
  const resolvedProp = cfg.prop ?? defaultProp;
  if ((resolvedProp === 'lanternStaff' || resolvedProp === 'lantern' || resolvedProp === 'flashlight') && cfg.carryLight !== false) {
    const isFlash = resolvedProp === 'flashlight';
    staffLight = new THREE.PointLight(isFlash ? '#fff4d4' : '#ffbf62', 1.6, 4.8, 1.7);
    staffLight.position.set((isFlash ? 0.56 : 0.45) * cfg.scale, (isFlash ? 0.62 : 1.15) * cfg.scale, 0.55);
    group.add(staffLight);
    staffHalo = addGlowSprite(card, isFlash ? '#fff7d4' : '#ffcf76', (isFlash ? 0.46 : 0.62) * cfg.scale, isFlash ? 0.45 : 0.55);
    staffHalo.position.set((isFlash ? 0.44 : 0.36) * cfg.scale, (isFlash ? -0.22 : 0.16) * cfg.scale, 0.04);
  }

  group.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  if (scene) scene.add(group);

  function rebuildTextures() {
    for (const [tex, pose] of [
      [texOpen, { blink: false, mouthOpen: false, stepPhase: 0 }],
      [texBlink, { blink: true, mouthOpen: false, stepPhase: 0 }],
      [texTalk, { blink: false, mouthOpen: true, stepPhase: 0 }],
      [texStepA, { blink: false, mouthOpen: false, stepPhase: 1.4 }],
      [texStepB, { blink: false, mouthOpen: false, stepPhase: -1.4 }],
    ]) {
      tex.image = drawChibiCanvas(cfg, pose);
      tex.needsUpdate = true;
    }
  }

  return {
    group,
    card,
    contact,
    emoteSprite,
    staffLight,
    staffHalo,
    setExpression(expr) {
      if (cfg.expression === expr) return;
      cfg.expression = expr;
      rebuildTextures();
    },
    setVariant(variant) {
      cfg.variant = variant;
      rebuildTextures();
    },
    // Animate breathing, periodic blink, live lip-sync, 2-frame walk cycle, emotes & crisp scale.x paper-flip
    update(t, state = {}) {
      const walkAmt = state.walk ?? 0; // 0..1
      const facing = state.facing ?? 1; // +1 right, -1 left
      const lanternMult = state.lanternMult ?? 1.0;
      const speaking = Boolean(state.speaking || (state.talk ?? 0) > 0.35);
      const emote = state.emote || '';

      if (state.expression && state.expression !== cfg.expression) {
        this.setExpression(state.expression);
      }

      const isBlink = ((t + (cfg.blinkOffset || 0)) % 3.4) > 3.24;
      const mouthWave = speaking && Math.sin(t * 17.5 + (cfg.blinkOffset || 0) * 3.1) > -0.1;

      let targetTex = texOpen;
      if (isBlink) {
        targetTex = texBlink;
      } else if (mouthWave) {
        targetTex = texTalk;
      } else if (walkAmt > 0.18) {
        targetTex = Math.sin(t * 7.8) >= 0 ? texStepA : texStepB;
      }

      if (mat.map !== targetTex) {
        mat.map = targetTex;
        depthMat.map = targetTex;
        mat.needsUpdate = true;
        depthMat.needsUpdate = true;
      }

      const hop = walkAmt > 0.01 ? Math.abs(Math.sin(t * 7.8)) * 0.11 * walkAmt : 0;
      const talkBob = speaking ? Math.abs(Math.sin(t * 9.2)) * 0.025 : 0;
      const tilt = walkAmt > 0.01 ? Math.sin(t * 7.8) * 0.065 * walkAmt : Math.sin(t * 1.8) * 0.012;
      const breathe = 1.0 + Math.sin(t * 2.4) * 0.014;
      const flipX = Math.abs(facing) < 0.04 ? (facing >= 0 ? 0.04 : -0.04) : facing;

      card.scale.set(flipX, breathe, 1);
      card.position.y = cardH * 0.43 + hop + talkBob;
      card.rotation.z = tilt;

      const shadowScale = 1.0 - hop * 1.6;
      contact.scale.setScalar(Math.max(0.65, shadowScale));

      if (emote) {
        if (activeEmote !== emote) {
          activeEmote = emote;
          emoteSprite.material.map = getEmoteTex(emote);
          emoteSprite.material.needsUpdate = true;
        }
        emoteSprite.visible = true;
        emoteSprite.material.opacity = 0.96;
        emoteSprite.position.y = cardH * 0.95 + Math.sin(t * 5.2) * 0.06;
        const sc = 0.62 * cfg.scale * (1.0 + Math.sin(t * 6.5) * 0.05);
        emoteSprite.scale.set(sc, sc, 1);
      } else {
        emoteSprite.visible = false;
      }

      if (staffLight && staffHalo) {
        const flick = 1.0 + 0.1 * Math.sin(t * 7.1);
        staffLight.intensity = 1.35 * lanternMult * flick;
        staffHalo.material.opacity = Math.min(0.88, 0.42 * lanternMult * flick);
      }
    }
  };
}
