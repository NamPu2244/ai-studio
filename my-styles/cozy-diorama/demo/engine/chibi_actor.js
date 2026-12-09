// Cozy Painted Diorama — Modular 2.5D Chibi Standee Actor Engine
// Default preset: 'chibi' (2.5-head adorable storybook cutout with cream paper rim, warm chocolate ink,
// pastel gouache shading, exact silhouette cast shadow, soft ground contact shadow, hop-walk & paper-flip turns).
// Designed with clean `stylePreset` hook so sibling presets (storybook/painterly/cloaked) can plug in later.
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

function drawChibiCanvas(cfg, pose = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 640;
  const g = c.getContext('2d');
  const ink = cfg.inkColor || '#473026';
  const blink = Boolean(pose.blink);
  const expr = pose.expression || cfg.expression || 'happy';
  const stepPhase = pose.stepPhase || 0;

  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Optional carried prop (lanternStaff / wand / book / none)
  const prop = cfg.prop || 'lanternStaff';
  if (prop === 'lanternStaff') {
    g.strokeStyle = ink; g.lineWidth = 14;
    g.beginPath(); g.moveTo(360, 272); g.quadraticCurveTo(364, 420, 348, 578); g.stroke();
    g.strokeStyle = '#9e6c47'; g.lineWidth = 8; g.stroke();
    // Wooden hook + glowing orb lantern
    g.strokeStyle = ink; g.lineWidth = 8;
    g.beginPath(); g.arc(360, 258, 25, Math.PI * 0.9, Math.PI * 2.15); g.stroke();
    g.fillStyle = '#ffe188'; g.strokeStyle = ink; g.lineWidth = 5;
    g.beginPath(); g.arc(364, 266, 22, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#fffbe3'; g.beginPath(); g.arc(357, 259, 8.5, 0, Math.PI * 2); g.fill();
  } else if (prop === 'book') {
    g.fillStyle = '#a8574a'; g.strokeStyle = ink; g.lineWidth = 6;
    g.beginPath(); g.roundRect(318, 434, 62, 52, 8); g.fill(); g.stroke();
    g.fillStyle = '#f8efd8';
    g.beginPath(); g.roundRect(326, 442, 46, 36, 4); g.fill(); g.stroke();
    g.fillStyle = '#ebb853';
    g.beginPath(); g.arc(349, 460, 7, 0, Math.PI * 2); g.fill();
  }

  // Stubby cute boots with alternating walk offset
  const footL = Math.sin(stepPhase) * 9;
  const footR = -Math.sin(stepPhase) * 9;
  g.fillStyle = cfg.bootColor || '#704634'; g.strokeStyle = ink; g.lineWidth = 6;
  g.beginPath(); g.ellipse(222, 558 + footL, 28, 17, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(286, 558 + footR, 28, 17, 0, 0, Math.PI * 2); g.fill(); g.stroke();

  // Cozy bell-shaped capelet body
  g.fillStyle = cfg.capeColor || '#689e80';
  g.beginPath();
  g.moveTo(198, 410); g.quadraticCurveTo(154, 480, 176, 542);
  g.quadraticCurveTo(254, 566, 328, 540);
  g.quadraticCurveTo(348, 480, 304, 410);
  g.closePath(); g.fill(); g.stroke();

  // Soft crescent shade on left side of cape
  g.fillStyle = 'rgba(54, 46, 72, 0.16)';
  g.beginPath();
  g.moveTo(198, 410); g.quadraticCurveTo(154, 480, 176, 542);
  g.quadraticCurveTo(212, 552, 224, 546); g.lineTo(228, 416);
  g.closePath(); g.fill();

  // Cream front bib & golden buttons
  g.fillStyle = cfg.tunicColor || '#f7e6c2';
  g.beginPath();
  g.moveTo(226, 422); g.lineTo(214, 544); g.quadraticCurveTo(254, 554, 290, 542); g.lineTo(278, 422);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#efba53';
  g.beginPath(); g.arc(254, 466, 8.5, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.arc(254, 502, 7.5, 0, Math.PI * 2); g.fill(); g.stroke();

  // Warm accent scarf
  g.fillStyle = cfg.scarfColor || '#df715a';
  g.beginPath(); g.ellipse(254, 422, 62, 22, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  // Scarf tail
  g.beginPath();
  g.moveTo(276, 434); g.quadraticCurveTo(304, 462, 296, 496);
  g.quadraticCurveTo(280, 500, 268, 486); g.quadraticCurveTo(272, 460, 260, 438);
  g.closePath(); g.fill(); g.stroke();

  // Tiny round hand holding prop
  g.fillStyle = cfg.skinColor || '#fae0c6';
  g.beginPath(); g.arc(346, 464, 17, 0, Math.PI * 2); g.fill(); g.stroke();

  // Big charming 2.5-head Chibi head
  g.fillStyle = cfg.skinColor || '#fae0c6';
  g.beginPath(); g.ellipse(254, 336, 86, 78, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  // Gentle cheek shadow on left side
  g.fillStyle = 'rgba(145, 95, 86, 0.13)';
  g.beginPath(); g.arc(238, 342, 72, Math.PI * 0.62, Math.PI * 1.38); g.fill();

  // Fluffy storybook hair bangs
  g.fillStyle = cfg.hairColor || '#85533a';
  g.beginPath();
  g.arc(254, 314, 88, Math.PI * 0.90, Math.PI * 2.10);
  g.quadraticCurveTo(318, 336, 292, 300);
  g.quadraticCurveTo(254, 338, 212, 302);
  g.quadraticCurveTo(188, 332, 168, 322);
  g.closePath(); g.fill(); g.stroke();

  // Hat styles ('wizard' | 'beret' | 'hood' | 'none')
  const hatStyle = cfg.hatStyle || 'wizard';
  if (hatStyle === 'wizard') {
    g.fillStyle = cfg.hatColor || '#58826e';
    g.beginPath(); g.ellipse(254, 272, 122, 34, -0.05, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(182, 268);
    g.quadraticCurveTo(192, 146, 286, 144);
    g.quadraticCurveTo(354, 150, 366, 206);
    g.quadraticCurveTo(324, 194, 314, 264);
    g.quadraticCurveTo(250, 278, 182, 268);
    g.closePath(); g.fill(); g.stroke();
    // Hat band & gold buckle
    g.fillStyle = cfg.bandColor || '#de8b55';
    g.beginPath(); g.roundRect(194, 240, 118, 22, 8); g.fill(); g.stroke();
    g.fillStyle = '#f5cb66';
    g.beginPath(); g.roundRect(242, 236, 28, 30, 5); g.fill(); g.stroke();
  } else if (hatStyle === 'beret') {
    g.fillStyle = cfg.hatColor || '#c96859';
    g.beginPath();
    g.moveTo(170, 280); g.quadraticCurveTo(212, 198, 296, 210);
    g.quadraticCurveTo(352, 222, 338, 274); g.quadraticCurveTo(254, 256, 170, 280);
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#f2c464';
    g.beginPath(); g.ellipse(294, 246, 16, 8, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  // Rosy cheeks
  g.fillStyle = '#f2988a'; g.globalAlpha = 0.62;
  g.beginPath(); g.ellipse(204, 360, 18, 11, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(304, 360, 18, 11, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;

  // Expressive eyes
  for (const ex of [224, 284]) {
    if (blink) {
      g.strokeStyle = ink; g.lineWidth = 5;
      g.beginPath(); g.arc(ex, 344, 11, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    } else {
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(ex, 342, 12, expr === 'awe' ? 16 : 14.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fffdf8';
      g.beginPath(); g.arc(ex + 4, 336, 5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(ex - 4, 347, 2.5, 0, Math.PI * 2); g.fill();
    }
  }

  // Mouth expression
  g.strokeStyle = ink; g.lineWidth = 4.5;
  if (expr === 'awe' || expr === 'curious') {
    g.fillStyle = '#c46c5c';
    g.beginPath(); g.ellipse(254, 362, 7.5, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (expr === 'worried') {
    g.beginPath(); g.arc(254, 368, 9, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke();
  } else {
    g.beginPath(); g.arc(254, 356, 10, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  }

  return addCreamCutoutRim(c, 11, '#fcf5e6', '#d2c5b2');
}

// Soft radial ground contact shadow texture (grounds the standee cleanly without GTAO box!)
let _contactTex = null;
function getContactShadowTex() {
  if (_contactTex) return _contactTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(38, 34, 58, 0.42)');
  grad.addColorStop(0.55, 'rgba(42, 38, 64, 0.18)');
  grad.addColorStop(1.0, 'rgba(42, 38, 64, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c);
  return _contactTex;
}

export function createChibiActor(scene, opts = {}) {
  const cfg = {
    stylePreset: opts.stylePreset || 'chibi',
    scale: opts.scale ?? 1.0,
    ...opts
  };

  // Pre-build open & blink textures (plus step pose) for deterministic crisp animation
  const texOpen = new THREE.CanvasTexture(drawChibiCanvas(cfg, { blink: false }));
  texOpen.colorSpace = THREE.SRGBColorSpace;
  texOpen.anisotropy = 8;

  const texBlink = new THREE.CanvasTexture(drawChibiCanvas(cfg, { blink: true }));
  texBlink.colorSpace = THREE.SRGBColorSpace;
  texBlink.anisotropy = 8;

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
  // Critical: tag as cutout so post_cozy.js excludes it from GTAO normal pass -> ZERO faint quad box!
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

  // Optional carried staff practical warm glow & light (positioned safely away from face -> never whiteouts!)
  let staffLight = null;
  let staffHalo = null;
  if ((cfg.prop || 'lanternStaff') === 'lanternStaff' && cfg.carryLight !== false) {
    staffLight = new THREE.PointLight('#ffbf62', 1.6, 4.5, 1.7);
    staffLight.position.set(0.45 * cfg.scale, 1.15 * cfg.scale, 0.55);
    group.add(staffLight);
    staffHalo = addGlowSprite(card, '#ffcf76', 0.62 * cfg.scale, 0.55);
    staffHalo.position.set(0.36 * cfg.scale, 0.16 * cfg.scale, 0.04);
  }

  group.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  scene.add(group);

  return {
    group,
    card,
    contact,
    staffLight,
    staffHalo,
    setExpression(expr) {
      cfg.expression = expr;
      const cv = drawChibiCanvas(cfg, { blink: false, expression: expr });
      texOpen.image = cv;
      texOpen.needsUpdate = true;
    },
    // Animate breathing, periodic blink, rhythmic hop-walk, and crisp scale.x paper-flip
    update(t, state = {}) {
      const walkAmt = state.walk ?? 0; // 0..1
      const facing = state.facing ?? 1; // +1 right, -1 left (smoothly pass ease in [-1, 1] for paper-flip!)
      const lanternMult = state.lanternMult ?? 1.0;

      const isBlink = ((t + (cfg.blinkOffset || 0)) % 3.4) > 3.24;
      const targetTex = isBlink ? texBlink : texOpen;
      if (mat.map !== targetTex) {
        mat.map = targetTex;
        depthMat.map = targetTex;
        mat.needsUpdate = true;
        depthMat.needsUpdate = true;
      }

      const hop = walkAmt > 0.01 ? Math.abs(Math.sin(t * 7.8)) * 0.11 * walkAmt : 0;
      const tilt = walkAmt > 0.01 ? Math.sin(t * 7.8) * 0.065 * walkAmt : Math.sin(t * 1.8) * 0.012;
      const breathe = 1.0 + Math.sin(t * 2.4) * 0.014;
      const flipX = Math.abs(facing) < 0.04 ? (facing >= 0 ? 0.04 : -0.04) : facing;

      card.scale.set(flipX, breathe, 1);
      card.position.y = cardH * 0.43 + hop;
      card.rotation.z = tilt;

      const shadowScale = 1.0 - hop * 1.6;
      contact.scale.setScalar(Math.max(0.65, shadowScale));

      if (staffLight && staffHalo) {
        const flick = 1.0 + 0.1 * Math.sin(t * 7.1);
        staffLight.intensity = 1.35 * lanternMult * flick;
        staffHalo.material.opacity = Math.min(0.88, 0.42 * lanternMult * flick);
      }
    }
  };
}
