#!/usr/bin/env node
/**
 * 2.5D Pixel Art (HD-2D) Data-Driven 3D Director Engine Builder.
 * Compiles a Director JSON plan + locked timeline.json into a guaranteed showreel-grade
 * Three.js HD-2D film using the staged ./engine/ modules (px.js, kit.js, fx.js, chars.js, post_ts.js, forest_art.js).
 *
 * Supports 6 real 3D biomes:
 *   canal-town | night-market | mist-forest | storm-cliff | shrine-bonfire | snow-village
 * Supports 6 hero cloak themes:
 *   crimson | cobalt | emerald | amber | violet | teal
 * Supports authentic Thai Gold-Framed RPG Typewriter Dialogue Boxes, Thai Serif Subtitles,
 * metallic gold Title Card, 96-tap Physical Tilt-Shift DOF, UnrealBloom, and synced Foley SFX.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export const HD2D_BIOMES = ['canal-town', 'night-market', 'mist-forest', 'storm-cliff', 'shrine-bonfire', 'snow-village'];
export const HD2D_HERO_COLORS = ['crimson', 'cobalt', 'emerald', 'amber', 'violet', 'teal'];

function inferBiome(shot, idx, total) {
  const txt = `${shot.biome || ''} ${shot.visual || ''} ${shot.title || ''} ${shot.mood || ''}`.toLowerCase();
  if (HD2D_BIOMES.includes(shot.biome)) return shot.biome;
  if (/ตลาด|โคม|ตรอก|market|alley|lantern|street|shop|ร้าน/.test(txt)) return 'night-market';
  if (/พายุ|ฝน|หน้าผา|ฟ้าผ่า|storm|rain|cliff|thunder|angry|โกรธ|ร้องไห้/.test(txt)) return 'storm-cliff';
  if (/หิมะ|หนาว|snow|winter|ice/.test(txt)) return 'snow-village';
  if (/ป่า|ต้นไม้|เห็ด|forest|woods|path|เดินป่า/.test(txt)) return 'mist-forest';
  if (/แท่น|กองไฟ|ศาลเจ้า|ชูไฟ|จุดไฟ|shrine|bonfire|altar|climax|victory|จบ|เปลี่ยนใจ|แสงแรก/.test(txt)) return 'shrine-bonfire';
  if (/คลอง|ท่าเรือ|เมือง|บ้าน|canal|town|harbor|pier|village|โรงเรียน/.test(txt)) return 'canal-town';
  if (idx === 0) return 'canal-town';
  if (idx === total - 1) return 'shrine-bonfire';
  return ['night-market', 'mist-forest', 'storm-cliff', 'snow-village'][idx % 4];
}

function inferCamera(shot, biome, idx, total) {
  if (['wide-push', 'dialogue', 'track-walk', 'low-dive', 'rising-reveal'].includes(shot.cameraMove)) return shot.cameraMove;
  if (shot.dialogueBox) return 'dialogue';
  if (idx === 0) return 'wide-push';
  if (idx === total - 1) return 'rising-reveal';
  if (biome === 'mist-forest' || biome === 'night-market') return 'track-walk';
  if (biome === 'storm-cliff') return 'low-dive';
  return 'wide-push';
}

export function normalizeHd2dPlan(timeline, shots = [], directorPlan = {}, projectTitle = '') {
  const tShots = timeline?.shots || [];
  const dShots = Array.isArray(directorPlan?.shots) ? directorPlan.shots : [];
  const heroColor = HD2D_HERO_COLORS.includes(directorPlan?.heroColor) ? directorPlan.heroColor : 'crimson';
  const titleText = String(directorPlan?.titleCard || projectTitle || '').trim().slice(0, 60);
  const subtitleTagline = String(directorPlan?.tagline || '').trim().slice(0, 80);

  const compiledShots = tShots.map((tSh, i) => {
    const src = shots[i] || {};
    const dir = dShots[i] || {};
    const merged = { ...src, ...dir };
    const biome = inferBiome(merged, i, tShots.length);
    const hasDialogue = Boolean(dir.dialogueBox) || Boolean(dir.speakerName && String(dir.speakerName).trim()) ||
      (i === 1 && !dShots.length && /บอก|พูด|เตือน|ถาม|ว่า/.test(String(tSh.voice || '')));
    const speakerName = String(dir.speakerName || (hasDialogue ? 'ผู้เฒ่า' : '')).trim().slice(0, 36);
    const cameraMove = inferCamera({ ...merged, dialogueBox: hasDialogue }, biome, i, tShots.length);

    let action = dir.action || '';
    if (!['idle', 'walk', 'talk', 'kneel', 'ignite', 'storm-walk'].includes(action)) {
      if (biome === 'shrine-bonfire' && i === tShots.length - 1) action = 'ignite';
      else if (biome === 'storm-cliff') action = cameraMove === 'low-dive' ? 'kneel' : 'storm-walk';
      else if (cameraMove === 'track-walk') action = 'walk';
      else if (hasDialogue) action = 'talk';
      else action = 'idle';
    }

    const showNpc = typeof dir.showNpc === 'boolean'
      ? dir.showNpc
      : (hasDialogue || biome === 'canal-town' || biome === 'night-market');
    const weather = ['auto', 'clear', 'rain', 'snow', 'embers', 'fireflies'].includes(dir.weather) ? dir.weather : 'auto';

    return {
      id: tSh.id || `s${i + 1}`,
      voice: tSh.voice || src.voice || '',
      start: Number(tSh.start) || 0,
      end: Number(tSh.end) || 4,
      voiceStart: Number(tSh.voiceStart ?? tSh.start) || 0,
      voiceEnd: Number(tSh.voiceEnd ?? tSh.end) || 4,
      biome,
      cameraMove,
      action,
      showNpc,
      dialogueBox: hasDialogue,
      speakerName,
      weather,
      lantern: dir.lantern !== false,
    };
  });

  return {
    titleCard: titleText,
    tagline: subtitleTagline,
    heroColor,
    totalDuration: Number(timeline?.totalDuration) || 20,
    outroHold: Number(timeline?.outroHold) || 1.5,
    shots: compiledShots,
  };
}

export function buildHd2dHtml({ timeline, shots = [], directorPlan = {}, title = '', captions = true }) {
  const plan = normalizeHd2dPlan(timeline, shots, directorPlan, title);
  const config = { ...plan, captions: captions !== false };

  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<title>${String(plan.titleCard || '2.5D Pixel Art').replace(/[<>&]/g, '')}</title>
<link rel="stylesheet" href="/core/fonts/fonts.css">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #04060d; }
  #stage, #ov { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; display: block; }
  canvas { display: block; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/node_modules/three/build/three.module.js",
    "three/addons/": "/node_modules/three/examples/jsm/"
  }
}
</script>
</head>
<body>
<div id="stage"></div>
<canvas id="ov"></canvas>
<script type="module">
import * as THREE from 'three';
import { PPM, cobbles, rock, ground, texOf, spriteMats, billboard, glow, radialTex, mulberry } from './engine/px.js';
import { mat, mesh, box, mats, house, crate, barrel, fire } from './engine/kit.js';
import { sky, stars, sea, particles, rain, beamCard, flick } from './engine/fx.js';
import { makeChar } from './engine/chars.js';
import { pathZ, bark, canopy, fern, grassTuft, mushroom, forestGround, treeline } from './engine/forest_art.js';
import { makePost } from './engine/post_ts.js';
import { clamp, ss, lerp } from '/core/lib.js';

const CFG = ${JSON.stringify(config)};
const SHOTS = CFG.shots;
const W = window.innerWidth || 1280;
const H = window.innerHeight || 720;
const IS_PORTRAIT = H > W;

window.DUR = CFG.totalDuration;
window.TEXTS = () => [];

// Export synced Foley SFX cues for core/audio/sfx.py
const EV = [];
SHOTS.forEach((sh, i) => {
  if (i > 0 && sh.biome !== SHOTS[i - 1].biome) {
    EV.push({ t: Math.max(0.05, sh.start - 0.06), type: 'whoosh', gain: 0.26, autoTransition: true });
  }
  if (sh.dialogueBox) {
    EV.push({ t: Math.max(0.05, sh.voiceStart), type: 'ding', gain: 0.36 });
  }
  if (sh.action === 'walk' || sh.action === 'storm-walk') {
    for (let st = sh.start + 0.35; st < sh.end - 0.25; st += 0.45) {
      EV.push({ t: Math.round(st * 1000) / 1000, type: 'step', gain: 0.20 });
    }
  }
  if (sh.action === 'ignite') {
    const it = Math.min(sh.end - 0.6, sh.start + 1.25);
    EV.push({ t: Math.round(it * 1000) / 1000, type: 'ignite', gain: 0.48 });
    EV.push({ t: Math.round((it + 0.04) * 1000) / 1000, type: 'thump', gain: 0.44 });
  }
  if (sh.biome === 'storm-cliff' || sh.weather === 'rain') {
    const lt = Math.min(sh.end - 0.4, sh.start + 1.4);
    EV.push({ t: Math.round(lt * 1000) / 1000, type: 'crash', gain: 0.34 });
  }
});
window.EV = EV;

// Recolor Wren's crimson cloak ramp pixels into any chosen heroColor palette
const CLOAK_THEMES = {
  crimson: null,
  cobalt:  [[14, 24, 58], [26, 46, 98], [42, 74, 146], [64, 110, 196], [96, 152, 238]],
  emerald: [[10, 42, 32], [18, 72, 54], [28, 108, 78], [44, 150, 106], [76, 196, 142]],
  amber:   [[56, 32, 10], [98, 56, 16], [146, 88, 22], [198, 128, 34], [240, 174, 62]],
  violet:  [[34, 14, 56], [62, 26, 98], [94, 42, 148], [134, 64, 196], [176, 102, 236]],
  teal:    [[10, 40, 48], [18, 72, 84], [28, 110, 124], [44, 152, 168], [76, 198, 212]],
};

function makeStyledHero(colorName) {
  const ch = makeChar('wren');
  const pal = CLOAK_THEMES[colorName];
  if (!pal || !ch.atlas?.canvas) return ch;
  const c = ch.atlas.canvas;
  const g = c.getContext('2d');
  const id = g.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], gr = d[i + 1], b = d[i + 2];
    // Detect Wren's signature crimson cloak swatches (strongly red-dominant, darker than skin)
    if (r > gr * 1.48 && r > b * 1.35 && gr < 92 && b < 80) {
      const lum = clamp((r - 40) / 165, 0, 0.999);
      const sw = pal[Math.min(pal.length - 1, Math.floor(lum * pal.length))];
      d[i] = sw[0]; d[i + 1] = sw[1]; d[i + 2] = sw[2];
    }
  }
  g.putImageData(id, 0, 0);
  ch.atlas.tex.needsUpdate = true;
  return ch;
}

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('stage').appendChild(renderer.domElement);
renderer.domElement.style.width = W + 'px';
renderer.domElement.style.height = H + 'px';

const ov = document.getElementById('ov');
ov.width = W; ov.height = H;
const ctx = ov.getContext('2d');
const camera = new THREE.PerspectiveCamera(32, W / H, 0.3, 1800);

// ================= SHARED WEATHER HELPER =================
function makeWeatherLayer(scene, kind) {
  if (kind === 'rain') {
    const r = rain(340, [-14, 0, -8, 14, 14, 8], { speed: 15, len: 0.68, opacity: 0.34 });
    scene.add(r);
    return t => r.userData.update(t, [-3.5, 0]);
  }
  if (kind === 'snow') {
    const sn = particles(140, (i, t, o) => {
      o.x = ((i * 5.3 + Math.sin(t * 0.9 + i) * 0.9 + t * 0.3) % 26) - 13;
      o.y = 8 - ((i * 2.1 + t * 1.1) % 8.2);
      o.z = ((i * 4.3) % 14) - 6;
      o.a = 0.65; o.s = 0.085; o.r = 0.92; o.g = 0.96; o.b = 1.0;
    }, { soft: 1 });
    scene.add(sn);
    return t => sn.userData.update(t);
  }
  if (kind === 'fireflies') {
    const ff = particles(95, (i, t, o) => {
      o.x = ((i * 4.7 + t * 0.22) % 24) - 12;
      o.y = 0.45 + Math.sin(t * 1.8 + i) * 0.4 + (i % 4) * 0.7;
      o.z = ((i * 3.1) % 10) - 4;
      o.a = 0.35 + 0.35 * Math.sin(t * 3.2 + i);
      o.s = 0.065; o.r = 0.65; o.g = 0.95; o.b = 1.0;
    }, { soft: 1 });
    scene.add(ff);
    return t => ff.userData.update(t);
  }
  // Default warm golden drifting embers/dust
  const em = particles(90, (i, t, o) => {
    o.x = ((i * 5.7 + t * 0.25) % 24) - 12;
    o.y = 0.4 + ((i * 2.3 + t * 0.35) % 5.8);
    o.z = ((i * 4.1) % 12) - 5.5;
    o.a = 0.28 + 0.2 * Math.sin(t * 2.3 + i);
    o.s = i % 3 === 0 ? 0.08 : 0.05;
    o.r = 1.0; o.g = 0.82; o.b = 0.48;
  }, { soft: 1 });
  scene.add(em);
  return t => em.userData.update(t);
}

// ================= BIOME 1: CANAL TOWN =================
function buildCanalTown() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c172e');
  scene.fog = new THREE.FogExp2('#13223d', 0.026);
  const M = mats();
  const SK = sky({ top: '#050918', mid: '#102042', hor: '#263d60', moonDir: new THREE.Vector3(-0.4, 0.55, -0.72).normalize() });
  scene.add(SK.mesh, stars(460, 7));

  const moon = new THREE.DirectionalLight('#92b0e8', 1.15);
  moon.position.set(-16, 26, 14); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 20, bottom: -20, near: 1, far: 70 });
  moon.shadow.bias = -0.0008;
  scene.add(moon, new THREE.HemisphereLight('#3b5182', '#0a0b14', 1.0));

  const water = sea(220, { ppm: 14, deep: '#071326', shallow: '#122c4d', crest: '#3d6391' });
  water.mesh.position.y = -0.55; scene.add(water.mesh);

  scene.add(mesh(new THREE.BoxGeometry(28, 1.2, 14).translate(0, -0.6, -7.5), mat(cobbles(96, 96, { seed: 5 }), { rough: 0.9 })));
  scene.add(mesh(new THREE.BoxGeometry(8.5, 0.25, 5.2).translate(1.5, -0.125, 1.8), M.plank));
  for (const [px, pz] of [[-2.2, 4.1], [1.5, 4.1], [5.2, 4.1], [-2.2, -0.3], [5.2, -0.3]]) {
    scene.add(mesh(new THREE.CylinderGeometry(0.16, 0.19, 2.2, 8).translate(px, -0.8, pz), M.plankDark));
  }

  scene.add(
    house({ x: -7.5, z: -5.2, w: 5.8, d: 4.8, h: 4.8, wall: 'wall', roof: 'roof', door: 1.2, upper: [[-1.5, 3.6], [1.5, 3.6]], chimney: true, ry: 0.08 }),
    house({ x: -1.4, z: -6.0, w: 5.2, d: 4.5, h: 5.5, wall: 'wall2', roof: 'roof2', door: -1.0, upper: [[-1.3, 4.1], [1.3, 4.1]], ry: -0.04 }),
    house({ x: 4.8, z: -5.5, w: 5.6, d: 4.6, h: 4.6, wall: 'wall3', roof: 'roof3', door: 1.1, upper: [[0, 3.4]], chimney: true, ry: -0.1 }),
    house({ x: 10.6, z: -4.2, w: 4.8, d: 4.4, h: 4.2, wall: 'wall', roof: 'roof2', ry: -0.25 })
  );
  for (const [obj, x, z, ry] of [[crate(0.85), -3.2, -1.6, 0.2], [barrel(0.36, 0.92), -2.3, -1.3, 0], [crate(0.72), 4.6, 0.3, -0.35], [barrel(0.34, 0.88), 5.3, 0.7, 0]]) {
    obj.position.set(x, 0, z); obj.rotation.y = ry; scene.add(obj);
  }

  const lampLights = [], waterLights = [];
  for (const [lx, ly, lz, inten] of [[-5.0, 2.8, -2.5, 11], [2.4, 2.9, -2.6, 12], [7.8, 2.6, -2.5, 10]]) {
    const pole = box(0.14, ly, 0.14, M.plankDark); pole.position.set(lx, 0, lz); scene.add(pole);
    const pt = new THREE.PointLight('#ff9f48', inten, 14, 1.8); pt.position.set(lx, ly + 0.1, lz + 0.25); scene.add(pt);
    const g = glow('#ffbb66', 1.4, 1.15); g.position.copy(pt.position); scene.add(g);
    lampLights.push({ pt, g, base: inten, seed: lx * 3 });
    waterLights.push({ p: new THREE.Vector3(lx, ly, lz), c: new THREE.Color('#ffaa55'), i: 1.2 });
  }

  scene.add(mesh(new THREE.CylinderGeometry(0.45, 0.24, 0.55, 8).translate(3.15, 0.28, 1.9), mat(rock(32, 32))));
  const bFire = fire(1.05, { seed: 4, i: 1.3 }); bFire.position.set(3.15, 0.52, 1.9); scene.add(bFire);
  const bPt = new THREE.PointLight('#ff9438', 18, 16, 1.8); bPt.position.set(3.15, 1.15, 2.15); bPt.castShadow = true; bPt.shadow.mapSize.set(1024, 1024); bPt.shadow.bias = -0.003; scene.add(bPt);
  const bGlow = glow('#ffad52', 2.0, 1.3); bGlow.position.set(3.15, 1.0, 1.9); scene.add(bGlow);
  waterLights.push({ p: new THREE.Vector3(3.15, 1.1, 1.9), c: new THREE.Color('#ff9840'), i: 2.0 });

  const hero = makeStyledHero(CFG.heroColor); scene.add(hero.root);
  const npc = makeChar('keeper'); npc.root.position.set(2.05, 0, 1.85); scene.add(npc.root);
  const heroLamp = new THREE.PointLight('#ffb85c', 6.5, 10, 2); heroLamp.castShadow = true; heroLamp.shadow.bias = -0.004; scene.add(heroLamp);
  const heroGlow = glow('#ffd288', 1.25, 1.35); scene.add(heroGlow);
  const frontFill = new THREE.PointLight('#9ab4ee', 1.8, 9, 2); scene.add(frontFill);
  const weatherUp = makeWeatherLayer(scene, 'embers');

  function update(t, sh, cam, post) {
    const u = clamp((t - sh.start) / Math.max(0.1, sh.end - sh.start), 0, 1);
    const walking = sh.action === 'walk';
    const hx = walking ? lerp(-1.2, 1.6, u) : 0.75;
    hero.root.position.set(hx, 0, 1.95);
    npc.root.visible = sh.showNpc;
    const hf = walking ? ['w0', 'w1', 'w2', 'w3'][Math.floor(t * 8.5) % 4] : (sh.action === 'kneel' ? 'kneel' : (sh.action === 'talk' && u > 0.45 ? 'up' : (Math.floor(t * 1.5) % 2 ? 'idle1' : 'idle0')));
    hero.frame(hf);
    npc.frame(sh.action === 'talk' && u < 0.35 ? 'give' : (Math.floor(t * 1.8) % 2 ? 'look1' : 'look'));

    const fovBase = IS_PORTRAIT ? 44 : 32;
    if (sh.cameraMove === 'dialogue') {
      cam.position.set(lerp(1.0, 1.7, ss(u)), lerp(4.7, 4.35, ss(u)), lerp(9.4, 8.6, ss(u)));
      cam.fov = fovBase - 2; cam.updateProjectionMatrix();
      cam.lookAt(1.5, 0.95, 1.85);
      post.dof.aper = 280; post.dof.tiltC = 0.46;
    } else if (sh.cameraMove === 'rising-reveal') {
      cam.position.set(lerp(-3.5, -10.5, ss(u)), lerp(6.2, 12.2, ss(u)), lerp(12.5, 22.5, ss(u)));
      cam.fov = fovBase + 4; cam.updateProjectionMatrix();
      cam.lookAt(1.2, 1.0, 0.4);
      post.dof.aper = 420; post.dof.tiltC = 0.40;
    } else {
      cam.position.set(lerp(-10.2, -5.6, ss(u)), lerp(10.5, 7.4, ss(u)), lerp(21.0, 14.5, ss(u)));
      cam.fov = fovBase + 2; cam.updateProjectionMatrix();
      cam.lookAt(lerp(0.2, 1.3, ss(u)), 1.0, lerp(-1.0, 0.6, ss(u)));
      post.dof.aper = 410; post.dof.tiltC = 0.42;
    }
    post.dof.focus = cam.position.distanceTo(new THREE.Vector3(hx + 0.4, 0.9, 1.9));

    hero.face(cam, false); npc.face(cam, true);
    const fl = flick(t, 4);
    bFire.userData.update(t, cam, 1.0); bPt.intensity = 18 * fl; bGlow.scale.setScalar(2.0 * (0.92 + 0.08 * fl));
    const lp = hero.lanternPos(hf, false);
    const toCam = cam.position.clone().sub(lp).setY(0).normalize();
    heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
    heroLamp.intensity = sh.lantern ? 6.5 * flick(t, 9) : 0;
    heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    frontFill.position.set(hx + 0.5, 1.7, 4.4);
    for (const L of lampLights) { const f = flick(t, L.seed); L.pt.intensity = L.base * f; L.g.scale.setScalar(1.4 * (0.94 + 0.06 * f)); }
    water.u.t.value = t; water.u.camPos.value.copy(cam.position); water.setLights(waterLights);
    weatherUp(t);
  }
  return { scene, update };
}

// ================= BIOME 2: NIGHT MARKET ALLEY =================
function buildNightMarket() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#191026');
  scene.fog = new THREE.FogExp2('#241536', 0.032);
  const M = mats();
  scene.add(sky({ top: '#0c0718', mid: '#211338', hor: '#42224a' }).mesh, stars(300, 19));
  const key = new THREE.DirectionalLight('#b598e6', 0.95);
  key.position.set(-10, 22, 12); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 18, bottom: -18, near: 1, far: 60 });
  scene.add(key, new THREE.HemisphereLight('#5c3878', '#140c18', 1.05));

  scene.add(mesh(new THREE.BoxGeometry(36, 0.5, 16).translate(0, -0.25, 0), mat(cobbles(96, 96, { seed: 12 }), { rough: 0.88 })));
  for (let x = -11; x <= 11; x += 5.4) {
    scene.add(house({ x, z: -4.8, w: 4.8, d: 4.2, h: 4.6 + (Math.abs(x) % 2) * 0.8, wall: x % 2 ? 'wall2' : 'wall', roof: 'roof2', door: 0.8, upper: [[-1.2, 3.4], [1.2, 3.4]] }));
  }
  // Market crates, barrels, stalls & warm crimson-amber paper lanterns
  const lanterns = [];
  for (let i = -3; i <= 3; i++) {
    const lx = i * 3.1;
    const pole = box(0.12, 3.3, 0.12, M.plankDark); pole.position.set(lx, 0, -1.9); scene.add(pole);
    const col = i % 2 === 0 ? '#ff6a45' : '#ffaa44';
    const pt = new THREE.PointLight(col, 13, 12, 1.8); pt.position.set(lx, 3.1, -1.5); scene.add(pt);
    const g = glow(col, 1.55, 1.3); g.position.copy(pt.position); scene.add(g);
    lanterns.push({ pt, g, seed: i * 4.3 });
    if (i % 2 === 0) { const c = crate(0.78); c.position.set(lx + 0.8, 0, -2.0); scene.add(c); }
    else { const b = barrel(0.35, 0.9); b.position.set(lx - 0.7, 0, -1.8); scene.add(b); }
  }
  const hero = makeStyledHero(CFG.heroColor); scene.add(hero.root);
  const npc = makeChar('keeper'); npc.root.position.set(2.4, 0, 0.2); scene.add(npc.root);
  const heroLamp = new THREE.PointLight('#ffb85c', 7, 10, 2); heroLamp.castShadow = true; heroLamp.shadow.bias = -0.004; scene.add(heroLamp);
  const heroGlow = glow('#ffd288', 1.2, 1.3); scene.add(heroGlow);
  const frontFill = new THREE.PointLight('#d8b4fe', 1.7, 9, 2); scene.add(frontFill);
  const weatherUp = makeWeatherLayer(scene, 'embers');

  function update(t, sh, cam, post) {
    const u = clamp((t - sh.start) / Math.max(0.1, sh.end - sh.start), 0, 1);
    const walking = sh.action === 'walk';
    const hx = walking ? lerp(-4.5, 3.2, u) : 0.6;
    hero.root.position.set(hx, 0, 0.3);
    npc.root.visible = sh.showNpc;
    const hf = walking ? ['w0', 'w1', 'w2', 'w3'][Math.floor(t * 8.5) % 4] : (sh.action === 'kneel' ? 'kneel' : (Math.floor(t * 1.5) % 2 ? 'idle1' : 'idle0'));
    hero.frame(hf); npc.frame(Math.floor(t * 1.7) % 2 ? 'look1' : 'give');

    const fovBase = IS_PORTRAIT ? 44 : 30;
    if (sh.cameraMove === 'dialogue') {
      cam.position.set(lerp(1.0, 1.8, ss(u)), 4.6, 8.8);
      cam.fov = fovBase; cam.updateProjectionMatrix(); cam.lookAt(1.5, 0.95, 0.2);
      post.dof.aper = 290; post.dof.tiltC = 0.45;
    } else {
      cam.position.set(hx + 1.1, 5.4, 10.6);
      cam.fov = fovBase + 1; cam.updateProjectionMatrix(); cam.lookAt(hx + 0.5, 1.0, -0.5);
      post.dof.aper = 360; post.dof.tiltC = 0.46;
    }
    post.dof.focus = cam.position.distanceTo(new THREE.Vector3(hx, 0.85, 0.3));
    hero.face(cam, false); npc.face(cam, true);
    const lp = hero.lanternPos(hf, false);
    const toCam = cam.position.clone().sub(lp).setY(0).normalize();
    heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
    heroLamp.intensity = sh.lantern ? 7 * flick(t, 3) : 0;
    heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    frontFill.position.set(hx + 0.4, 1.65, 2.8);
    for (const L of lanterns) { const f = flick(t, L.seed); L.pt.intensity = 13 * f; L.g.scale.setScalar(1.55 * (0.94 + 0.06 * f)); }
    weatherUp(t);
  }
  return { scene, update };
}

// ================= BIOME 3 & 5: MIST FOREST + ANCIENT SHRINE BONFIRE =================
function buildForestAndShrine() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#10203a');
  scene.fog = new THREE.FogExp2('#132846', 0.036);
  const R = mulberry(47);

  const moon = new THREE.DirectionalLight('#8caae6', 1.25);
  moon.position.set(-8, 22, 8); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 18, bottom: -18, near: 1, far: 60 });
  moon.shadow.bias = -0.0008;
  scene.add(moon, new THREE.HemisphereLight('#375588', '#080a10', 1.05));

  const GW = 52, GD = 32, GZ = -2;
  const gc = forestGround(GW * PPM, GD * PPM, (u, v) => [-GW / 2 + u * GW, GZ - GD / 2 + v * GD], 33);
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), new THREE.MeshStandardMaterial({ map: texOf(gc), roughness: 0.94 }));
  gnd.rotation.x = -Math.PI / 2; gnd.position.z = GZ; gnd.receiveShadow = true; scene.add(gnd);

  const barkM = [bark(48, 48, 3), bark(48, 48, 9)].map(c => mat(c, { rough: 0.95 }));
  const canopyTex = [0, 1, 2, 3].map(i => texOf(canopy(150, 104, 15 + i * 7, { n: 8 + i })));
  function tree(x, z, r, hgt, o = {}) {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(r * 0.82, r * 1.06, hgt, 10, 3); geo.translate(0, hgt / 2, 0);
    g.add(mesh(geo, barkM[o.b ?? 0]));
    for (let k = 0; k < (o.canopy ?? 3); k++) {
      const s = (o.cs ?? 5.4) * (0.75 + R() * 0.45);
      const c = billboard(canopyTex[(k + (o.b ?? 0)) % 4], s, s * 0.69, { ay: 0.5, shadow: true });
      c.position.set((R() - 0.5) * s * 0.45, hgt * (o.ch ?? 0.78) + (R() - 0.3) * 1.4, (R() - 0.5) * 1.1);
      g.add(c);
    }
    g.position.set(x, 0, z); scene.add(g);
  }
  for (let x = -16; x < 18; x += 2.7 + R() * 1.4) {
    if (Math.abs(x - 6.8) < 3.4) continue;
    tree(x + R() * 0.5, -3.4 - R() * 2.5, 0.38 + R() * 0.28, 12, { b: Math.abs(Math.floor(x)) & 1, cs: 6, ch: 0.58 });
  }
  [[-6.5, -1.7], [-1.5, -1.8], [2.4, -1.6], [11.2, -1.9]].forEach(([x, z], i) => tree(x, z, 0.24, 9, { b: i & 1, cs: 3.6, ch: 0.52, canopy: 2 }));
  [[-7.8, 3.6, 0.40], [1.4, 3.4, 0.42]].forEach(([x, z, r], i) => tree(x, z, r, 13, { b: i & 1, canopy: 0 }));

  function scatter(canvas, wM, hM, n, place) {
    const tex = texOf(canvas), M = spriteMats(tex, null);
    const geo = new THREE.PlaneGeometry(wM, hM).translate(0, hM / 2, 0);
    const im = new THREE.InstancedMesh(geo, M.m, n);
    im.castShadow = true; im.customDepthMaterial = M.depth; im.customDistanceMaterial = M.dist;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const [x, z, s] = place(i);
      o.position.set(x, 0, z); o.rotation.set(0, (R() - 0.5) * 0.5, 0);
      o.scale.set(s * (R() > 0.5 ? 1 : -1), s, s); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    }
    scene.add(im);
  }
  const offPath = (minD = 1.1) => {
    for (;;) {
      const x = -14 + R() * 28, z = -5.5 + R() * 9.5;
      if (Math.abs(z - pathZ(x)) > minD && Math.hypot(x - 7.0, z) > 2.5) return [x, z];
    }
  };
  [grassTuft(18, 12, 4), grassTuft(20, 14, 9)].forEach(c => scatter(c, 0.78, 0.52, 75, () => [...offPath(0.85), 0.8 + R() * 0.7]));
  scatter(fern(44, 26, 2), 1.65, 1.0, 28, () => [...offPath(1.35), 0.8 + R() * 0.6]);
  scatter(fern(44, 26, 17), 2.6, 1.55, 10, i => [-12 + i * 2.9 + R() * 1.1, 4.6 + R() * 1.4, 1 + R() * 0.45]);

  [[-5.2, -1.6], [-2.1, 1.3], [0.8, -1.7], [3.2, 1.35], [4.6, -1.6], [9.4, 1.1]].forEach(([x, z], i) => {
    const m = mushroom(6 + i);
    const b = billboard(texOf(m.c), 0.52, 0.44, { em: texOf(m.e), emCol: '#8ef5ff', emI: 1.5, shadow: false });
    b.position.set(x, 0, z); scene.add(b);
    const g = glow('#5ce6ff', 1.0, 0.58); g.position.set(x, 0.22, z + 0.05); scene.add(g);
  });

  const tlMesh = new THREE.Mesh(new THREE.PlaneGeometry(76, 13).translate(0, 6.5, 0), new THREE.MeshBasicMaterial({ map: texOf(treeline(210, 36)), transparent: true, alphaTest: 0.5, fog: true }));
  tlMesh.position.set(0, 0, -15); scene.add(tlMesh);

  const moonDir = new THREE.Vector3(0.36, -1, -0.28).normalize();
  const shafts = [];
  [[-4.2, -0.4, 1.05], [0.4, -0.2, 0.95], [7.0, -0.1, 1.15]].forEach(([x, z, k]) => {
    const top = new THREE.Vector3(x, 0, z).addScaledVector(moonDir, -16);
    const b = beamCard(16.5, 1.35, 2.5, '#a8c6ff', { k: 0.34 * k, fall: 0.35 }); scene.add(b);
    shafts.push({ b, top });
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.8), new THREE.MeshBasicMaterial({
      map: radialTex('spot', [[0, 'rgba(255,255,255,.9)'], [0.5, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]),
      color: new THREE.Color('#80a4f0').multiplyScalar(0.24 * k), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    sp.rotation.x = -Math.PI / 2; sp.position.set(x, 0.02, z); scene.add(sp);
  });

  // Stone Shrine Altar at x = 7.2
  const stoneM = mat(rock(64, 64, { seed: 9, cols: ['#1a1e2a', '#2c3345', '#424b60', '#5e6a82'] }));
  scene.add(
    mesh(new THREE.CylinderGeometry(1.75, 2.0, 0.28, 12).translate(7.2, 0.14, 0), stoneM),
    mesh(new THREE.CylinderGeometry(0.68, 0.42, 0.72, 10).translate(7.2, 0.62, 0), stoneM)
  );
  for (const [sx, sz, sh] of [[5.6, -2.1, 2.8], [8.8, -2.0, 3.1], [9.6, -0.4, 2.2]]) {
    const st = mesh(new THREE.BoxGeometry(0.75, sh, 0.55).translate(sx, sh / 2, sz), stoneM);
    st.rotation.y = (sx - 7) * 0.15; scene.add(st);
  }
  const shrineFire = fire(1.85, { seed: 12, i: 1.5 }); shrineFire.position.set(7.2, 0.92, 0); scene.add(shrineFire);
  const shrinePt = new THREE.PointLight('#ff9d42', 0, 26, 1.5); shrinePt.position.set(7.2, 1.8, 0.4); shrinePt.castShadow = true; shrinePt.shadow.mapSize.set(1024, 1024); scene.add(shrinePt);
  const shrineGlow = glow('#ffc66d', 4.5, 1.4); shrineGlow.position.set(7.2, 1.5, 0); scene.add(shrineGlow);

  const hero = makeStyledHero(CFG.heroColor); scene.add(hero.root);
  const npc = makeChar('keeper'); scene.add(npc.root);
  const heroLamp = new THREE.PointLight('#ffb04c', 12, 14, 1.8); heroLamp.castShadow = true; heroLamp.shadow.bias = -0.004; scene.add(heroLamp);
  const heroGlow = glow('#ffd288', 1.35, 1.45); scene.add(heroGlow);
  const frontFill = new THREE.PointLight('#9ab4ee', 1.6, 8, 2); scene.add(frontFill);
  const weatherUp = makeWeatherLayer(scene, 'fireflies');

  function update(t, sh, cam, post, ren) {
    const lt = t - sh.start;
    const dur = Math.max(0.1, sh.end - sh.start);
    const u = clamp(lt / dur, 0, 1);
    const fovBase = IS_PORTRAIT ? 44 : 30;
    const isShrine = sh.biome === 'shrine-bonfire';

    if (isShrine) {
      const ignited = sh.action === 'ignite' ? lt >= 1.25 : true;
      const ignU = sh.action === 'ignite' ? clamp((lt - 1.25) / 0.55, 0, 1) : 1;
      const burst = (sh.action === 'ignite' && ignited) ? Math.exp(-(lt - 1.25) / 0.28) : 0;

      const hx = lerp(5.2, 5.9, ss(clamp(lt / 1.1, 0, 1)));
      hero.root.position.set(hx, 0, 0.25);
      npc.root.visible = sh.showNpc; npc.root.position.set(8.3, 0, 0.35);
      const hf = (sh.action === 'ignite' && lt < 1.1) ? ['w0', 'w1', 'w2', 'w3'][Math.floor(t * 8.5) % 4] : (ignited ? 'up' : 'pour');
      hero.frame(hf); npc.frame('look');

      const pull = ss(clamp((lt - 1.25) / Math.max(1.5, dur - 1.4), 0, 1));
      cam.position.set(lerp(5.8, 4.6, pull), lerp(4.2, 9.2, pull), lerp(8.4, 17.5, pull));
      cam.fov = lerp(fovBase, fovBase + 8, pull); cam.updateProjectionMatrix();
      cam.lookAt(lerp(6.5, 6.8, pull), lerp(1.0, 1.6, pull), 0);

      shrineFire.visible = ignited; shrineGlow.visible = ignited;
      if (ignited) {
        const fl = flick(t, 12);
        shrineFire.userData.update(t, cam, 0.45 + 0.8 * ignU);
        shrinePt.intensity = (28 + 30 * burst) * ignU * fl;
        shrineGlow.scale.setScalar((3.8 + 2.6 * burst) * ignU);
        post.bloom.strength = 0.58 + 0.55 * burst;
        ren.toneMappingExposure = 1.18 + 0.55 * burst;
      } else shrinePt.intensity = 0;

      post.dof.focus = cam.position.distanceTo(new THREE.Vector3(6.8, 1.1, 0));
      post.dof.aper = lerp(240, 380, pull); post.dof.tiltC = lerp(0.46, 0.40, pull);
      hero.face(cam, false); npc.face(cam, true);
      const lp = hero.lanternPos(hf, false);
      const toCam = cam.position.clone().sub(lp).setY(0).normalize();
      heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
      heroLamp.intensity = sh.lantern ? 11 * flick(t, 5) : 0;
      heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    } else {
      const hx = sh.action === 'kneel' ? -1.5 : lerp(-5.8, 3.0, u);
      const hz = pathZ(hx);
      hero.root.position.set(hx, 0, hz);
      npc.root.visible = sh.showNpc; npc.root.position.set(hx + 1.4, 0, hz + 0.1);
      const hf = sh.action === 'kneel' ? 'kneel' : ['w0', 'w1', 'w2', 'w3'][Math.floor(t * 8.5) % 4];
      hero.frame(hf); npc.frame('idle0');
      hero.face(cam, false); npc.face(cam, true);

      cam.position.set(hx + 1.35, sh.cameraMove === 'low-dive' ? 3.4 : 5.4, hz + (sh.cameraMove === 'low-dive' ? 7.2 : 10.6));
      cam.fov = fovBase; cam.updateProjectionMatrix();
      cam.lookAt(hx + 0.55, 0.95, hz - 0.3);
      post.dof.focus = cam.position.distanceTo(new THREE.Vector3(hx, 0.8, hz));
      post.dof.aper = sh.cameraMove === 'low-dive' ? 210 : 370; post.dof.tiltC = 0.46;

      shrineFire.visible = false; shrineGlow.visible = false; shrinePt.intensity = 0;
      const lp = hero.lanternPos(hf, false);
      const toCam = cam.position.clone().sub(lp).setY(0).normalize();
      heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
      heroLamp.intensity = sh.lantern ? 11.5 * flick(t, 5) : 0;
      heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    }
    frontFill.position.set(hero.root.position.x + 0.5, 1.65, hero.root.position.z + 2.4);
    for (const s of shafts) s.b.userData.aim(s.top, moonDir, cam);
    weatherUp(t);
  }
  return { scene, update };
}

// ================= BIOME 4: STORM CLIFF =================
function buildStormCliff() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#141c2c');
  scene.fog = new THREE.FogExp2('#1a2335', 0.032);
  scene.add(sky({ top: '#070a14', mid: '#161f33', hor: '#2b364d' }).mesh);
  const sun = new THREE.DirectionalLight('#9ab2dd', 1.4);
  sun.position.set(-10, 22, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 18, bottom: -18, near: 1, far: 60 });
  const hemi = new THREE.HemisphereLight('#4c6088', '#0c1018', 1.2);
  const bolt = new THREE.DirectionalLight('#dceeff', 0); bolt.position.set(8, 25, -8);
  scene.add(sun, hemi, bolt);

  const water = sea(240, { ppm: 12, deep: '#060c18', shallow: '#0f1e35', crest: '#4a6890' });
  water.mesh.position.y = -3.8; scene.add(water.mesh);

  const rockM = mat(rock(64, 64, { seed: 18, cols: ['#10131a', '#1d222e', '#2d3445', '#424b60'] }));
  scene.add(mesh(new THREE.BoxGeometry(26, 4.2, 6.2).translate(0, -2.1, 0), rockM));
  for (let i = 0; i < 6; i++) {
    const r = mesh(new THREE.BoxGeometry(2.2, 1.0 + (i % 3) * 0.7, 2.0).translate(-9 + i * 3.8, 0.5, -2.6), rockM);
    scene.add(r);
  }

  const hero = makeStyledHero(CFG.heroColor); scene.add(hero.root);
  const heroLamp = new THREE.PointLight('#ffaa45', 9, 12, 1.9); heroLamp.castShadow = true; heroLamp.shadow.bias = -0.004; scene.add(heroLamp);
  const heroGlow = glow('#ffc974', 1.2, 1.25); scene.add(heroGlow);
  const frontFill = new THREE.PointLight('#9ab4ee', 1.8, 9, 2); scene.add(frontFill);
  const rainUp = makeWeatherLayer(scene, 'rain');

  function update(t, sh, cam, post, ren) {
    const lt = t - sh.start;
    const dur = Math.max(0.1, sh.end - sh.start);
    const u = clamp(lt / dur, 0, 1);
    const fovBase = IS_PORTRAIT ? 44 : 30;
    const isKneel = sh.action === 'kneel';
    const hx = isKneel ? 0.2 : lerp(-5.5, 3.8, u);
    hero.root.position.set(hx, 0, 0.2);
    const hf = isKneel ? (u > 0.55 ? 'kneelOpen' : 'kneelDim') : ['g0', 'g1', 'g2', 'g3'][Math.floor(t * 9) % 4];
    hero.frame(hf); hero.face(cam, false);

    // Scripted dramatic lightning flash at 1.4s into shot
    const flTime = lt - 1.4;
    const flash = (flTime >= 0 && flTime < 0.75) ? (flTime < 0.14 ? 1.0 : (flTime < 0.24 ? 0.25 : Math.exp(-(flTime - 0.24) * 5.5))) : 0;
    bolt.intensity = 6.5 * flash;
    hemi.intensity = 1.2 + 2.2 * flash;
    ren.toneMappingExposure = 1.18 + 0.42 * flash;

    if (sh.cameraMove === 'low-dive' || isKneel) {
      cam.position.set(hx + 0.8, lerp(5.4, 2.7, ss(u)), lerp(10.8, 6.4, ss(u)));
      cam.fov = fovBase; cam.updateProjectionMatrix(); cam.lookAt(hx, 0.8, 0.2);
      post.dof.aper = 180; post.dof.tiltC = 0.46;
    } else {
      cam.position.set(hx + 1.2, 5.2, 10.2);
      cam.fov = fovBase + 1; cam.updateProjectionMatrix(); cam.lookAt(hx + 0.4, 0.9, 0);
      post.dof.aper = 340; post.dof.tiltC = 0.45;
    }
    post.dof.focus = cam.position.distanceTo(new THREE.Vector3(hx, 0.8, 0.2));

    const lp = hero.lanternPos(hf, false);
    const toCam = cam.position.clone().sub(lp).setY(0).normalize();
    heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
    heroLamp.intensity = sh.lantern ? (isKneel ? 4.5 : 9.5) * flick(t, 7) : 0;
    heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    frontFill.position.set(hx + 0.4, 1.5, 2.6);
    water.u.t.value = t; water.u.camPos.value.copy(cam.position);
    rainUp(t);
  }
  return { scene, update };
}

// ================= BIOME 6: SNOW VILLAGE =================
function buildSnowVillage() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#16233a');
  scene.fog = new THREE.FogExp2('#1f3250', 0.025);
  const M = mats();
  scene.add(sky({ top: '#0c162b', mid: '#1f3354', hor: '#3c5578' }).mesh, stars(420, 29));
  const moon = new THREE.DirectionalLight('#c4daf8', 1.35);
  moon.position.set(-14, 24, 12); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 20, bottom: -20, near: 1, far: 70 });
  scene.add(moon, new THREE.HemisphereLight('#627ea8', '#141c2b', 1.15));

  const snowMat = mat(rock(96, 96, { seed: 22, cols: ['#6e82a3', '#96adc9', '#c2d4e8', '#e6effa'] }), { rough: 0.90 });
  scene.add(mesh(new THREE.BoxGeometry(36, 0.5, 24).translate(0, -0.25, -2), snowMat));
  scene.add(
    house({ x: -6.2, z: -4.8, w: 5.2, d: 4.5, h: 4.4, wall: 'wall', roof: 'roof3', door: 1.0, upper: [[-1.3, 3.3], [1.3, 3.3]], chimney: true }),
    house({ x: 0.4, z: -5.4, w: 5.6, d: 4.6, h: 5.0, wall: 'wall3', roof: 'roof2', door: -1.0, upper: [[0, 3.7]], chimney: true }),
    house({ x: 6.8, z: -4.5, w: 4.9, d: 4.3, h: 4.3, wall: 'wall2', roof: 'roof', ry: -0.15 })
  );
  const lamps = [];
  for (const lx of [-3.4, 3.6]) {
    const p = box(0.14, 2.8, 0.14, M.plankDark); p.position.set(lx, 0, -1.8); scene.add(p);
    const pt = new THREE.PointLight('#ffaa4c', 13, 14, 1.8); pt.position.set(lx, 2.9, -1.5); scene.add(pt);
    const g = glow('#ffcb78', 1.6, 1.3); g.position.copy(pt.position); scene.add(g);
    lamps.push({ pt, g, seed: lx * 5 });
  }
  const hero = makeStyledHero(CFG.heroColor); scene.add(hero.root);
  const npc = makeChar('keeper'); npc.root.position.set(2.2, 0, 0.5); scene.add(npc.root);
  const heroLamp = new THREE.PointLight('#ffb85c', 8, 12, 2); heroLamp.castShadow = true; heroLamp.shadow.bias = -0.004; scene.add(heroLamp);
  const heroGlow = glow('#ffd288', 1.3, 1.35); scene.add(heroGlow);
  const frontFill = new THREE.PointLight('#b8d0f8', 1.8, 9, 2); scene.add(frontFill);
  const snowUp = makeWeatherLayer(scene, 'snow');

  function update(t, sh, cam, post) {
    const u = clamp((t - sh.start) / Math.max(0.1, sh.end - sh.start), 0, 1);
    const walking = sh.action === 'walk';
    const hx = walking ? lerp(-4.2, 2.4, u) : 0.4;
    hero.root.position.set(hx, 0, 0.6);
    npc.root.visible = sh.showNpc;
    const hf = walking ? ['w0', 'w1', 'w2', 'w3'][Math.floor(t * 8) % 4] : (sh.action === 'kneel' ? 'kneel' : (Math.floor(t * 1.5) % 2 ? 'idle1' : 'idle0'));
    hero.frame(hf); npc.frame(Math.floor(t * 1.7) % 2 ? 'look1' : 'idle0');
    const fovBase = IS_PORTRAIT ? 44 : 32;
    cam.position.set(lerp(hx - 2.4, hx + 1.2, ss(u)), 5.8, 11.4);
    cam.fov = fovBase; cam.updateProjectionMatrix(); cam.lookAt(hx + 0.4, 1.0, -0.5);
    post.dof.focus = cam.position.distanceTo(new THREE.Vector3(hx, 0.9, 0.6));
    post.dof.aper = 340; post.dof.tiltC = 0.44;
    hero.face(cam, false); npc.face(cam, true);
    const lp = hero.lanternPos(hf, false);
    const toCam = cam.position.clone().sub(lp).setY(0).normalize();
    heroLamp.position.copy(lp).addScaledVector(toCam, 0.45);
    heroLamp.intensity = sh.lantern ? 8 * flick(t, 4) : 0;
    heroGlow.visible = sh.lantern; heroGlow.position.copy(lp);
    frontFill.position.set(hx + 0.5, 1.7, 3.0);
    for (const L of lamps) { const f = flick(t, L.seed); L.pt.intensity = 13 * f; L.g.scale.setScalar(1.6 * (0.94 + 0.06 * f)); }
    snowUp(t);
  }
  return { scene, update };
}

// Build ONLY the biomes actually used by this film's shots (fast startup & low VRAM!)
const usedBiomes = new Set(SHOTS.map(s => s.biome));
const sets = {};
if (usedBiomes.has('canal-town')) sets['canal-town'] = buildCanalTown();
if (usedBiomes.has('night-market')) sets['night-market'] = buildNightMarket();
if (usedBiomes.has('mist-forest') || usedBiomes.has('shrine-bonfire')) {
  const fs = buildForestAndShrine();
  sets['mist-forest'] = fs;
  sets['shrine-bonfire'] = fs;
}
if (usedBiomes.has('storm-cliff')) sets['storm-cliff'] = buildStormCliff();
if (usedBiomes.has('snow-village')) sets['snow-village'] = buildSnowVillage();

const firstSet = Object.values(sets)[0] || buildCanalTown();
const post = makePost(renderer, firstSet.scene, camera, W, H, { ssaa: 2 });
post.bloom.strength = 0.56; post.bloom.radius = 0.78; post.bloom.threshold = 0.82;
const V = post.vig.uniforms;

// ================= THAI HD-2D RPG OVERLAY (DIALOGUE BOX + SERIF SUBTITLES + TITLE) =================
const thSeg = new Intl.Segmenter('th', { granularity: 'word' });

function wrapThai(text, maxW) {
  const words = [...thSeg.segment(text)].map(s => s.segment);
  const lines = [''];
  for (const w of words) {
    const test = lines[lines.length - 1] + w;
    if (ctx.measureText(test).width > maxW && lines[lines.length - 1]) lines.push(w.trimStart());
    else lines[lines.length - 1] = test;
  }
  return lines;
}

function drawDialogueBox(speaker, text, progress, alpha, t) {
  if (!text || alpha <= 0.01) return;
  const bw = Math.round(W * (IS_PORTRAIT ? 0.88 : 0.74));
  const bh = Math.round(H * (IS_PORTRAIT ? 0.165 : 0.195));
  const bx = Math.round((W - bw) / 2);
  const by = Math.round(H - bh - H * (IS_PORTRAIT ? 0.14 : 0.065) + (1 - alpha) * 14);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  const g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, 'rgba(13, 18, 35, 0.90)');
  g.addColorStop(1, 'rgba(6, 9, 19, 0.95)');
  ctx.fillStyle = g;
  ctx.fillRect(bx, by, bw, bh);

  ctx.strokeStyle = 'rgba(218, 192, 130, 0.92)'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
  ctx.strokeStyle = 'rgba(218, 192, 130, 0.35)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 6, by + 6, bw - 12, bh - 12);
  ctx.fillStyle = '#e6ca86';
  for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) {
    ctx.beginPath(); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 5, cy); ctx.closePath(); ctx.fill();
  }

  if (speaker) {
    const nf = Math.round(Math.min(W, H) * 0.030);
    ctx.font = \`600 \${nf}px "Prompt", "IBM Plex Sans Thai", sans-serif\`;
    const nw = Math.ceil(ctx.measureText(speaker).width) + 34;
    const nh = Math.round(nf * 1.65);
    const nx = bx + 24, ny = by - Math.round(nh * 0.55);
    ctx.fillStyle = '#11182d'; ctx.fillRect(nx, ny, nw, nh);
    ctx.strokeStyle = '#dfc07c'; ctx.lineWidth = 1.6; ctx.strokeRect(nx, ny, nw, nh);
    ctx.fillStyle = '#f3d896'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(speaker, nx + 17, ny + nh / 2 + 1);
  }

  const bf = Math.round(Math.min(W, H) * (IS_PORTRAIT ? 0.036 : 0.036));
  ctx.font = \`500 \${bf}px "Noto Serif Thai", "Prompt", sans-serif\`;
  ctx.fillStyle = '#f7f1e3';
  const chars = [...text];
  const visible = chars.slice(0, Math.max(1, Math.floor(chars.length * clamp(progress, 0, 1)))).join('');
  const lines = wrapThai(visible, bw - 56);
  lines.slice(0, 3).forEach((ln, li) => {
    ctx.fillText(ln, bx + 28, by + Math.round(bh * 0.36) + li * Math.round(bf * 1.42));
  });

  if (progress >= 0.98 && Math.floor(t * 2.6) % 2 === 0) {
    ctx.fillStyle = '#e8ca82'; ctx.font = \`700 \${Math.round(bf * 0.65)}px sans-serif\`;
    ctx.textAlign = 'right'; ctx.fillText('▼', bx + bw - 20, by + bh - 18);
  }
  ctx.restore();
}

function drawNarrationSub(text, alpha) {
  if (!text || alpha <= 0.01) return;
  const fs = Math.round(Math.min(W, H) * (IS_PORTRAIT ? 0.042 : 0.038));
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  const bh = Math.round(H * (IS_PORTRAIT ? 0.22 : 0.15));
  const g = ctx.createLinearGradient(0, H - bh, 0, H);
  g.addColorStop(0, 'rgba(4, 7, 15, 0)');
  g.addColorStop(0.45, 'rgba(4, 7, 15, 0.52)');
  g.addColorStop(1, 'rgba(4, 7, 15, 0.78)');
  ctx.fillStyle = g; ctx.fillRect(0, H - bh, W, bh);

  ctx.font = \`500 \${fs}px "Noto Serif Thai", "Prompt", sans-serif\`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 12;
  ctx.fillStyle = '#f8f2e4';
  const lines = wrapThai(text, W * 0.84).slice(0, 2);
  const baseY = H - Math.round(H * (IS_PORTRAIT ? 0.15 : 0.072));
  lines.forEach((ln, li) => {
    const offset = (li - (lines.length - 1) / 2) * Math.round(fs * 1.38);
    ctx.fillText(ln, W / 2, baseY + offset, W * 0.86);
  });
  ctx.restore();
}

function drawEndingTitle(alpha) {
  if (!CFG.titleCard || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  const fs = Math.round(Math.min(W, H) * (IS_PORTRAIT ? 0.072 : 0.066));
  ctx.font = \`700 \${fs}px "Noto Serif Thai", "Prompt", sans-serif\`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const grad = ctx.createLinearGradient(0, H * 0.28, 0, H * 0.38);
  grad.addColorStop(0, '#fff7dc'); grad.addColorStop(0.55, '#e7c67d'); grad.addColorStop(1, '#ab813b');
  ctx.shadowColor = 'rgba(255, 195, 92, 0.55)'; ctx.shadowBlur = 22;
  ctx.fillStyle = grad;
  ctx.fillText(CFG.titleCard, W / 2, H * 0.32, W * 0.86);

  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(224, 194, 126, 0.78)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(W * 0.32, H * 0.39); ctx.lineTo(W * 0.68, H * 0.39); ctx.stroke();
  ctx.fillStyle = '#ecd088';
  ctx.beginPath(); ctx.moveTo(W / 2, H * 0.39 - 5); ctx.lineTo(W / 2 + 5, H * 0.39); ctx.lineTo(W / 2, H * 0.39 + 5); ctx.lineTo(W / 2 - 5, H * 0.39); ctx.closePath(); ctx.fill();

  if (CFG.tagline) {
    ctx.font = \`500 \${Math.round(fs * 0.44)}px "Noto Serif Thai", "Prompt", sans-serif\`;
    ctx.fillStyle = 'rgba(246, 238, 220, 0.90)';
    ctx.fillText(CFG.tagline, W / 2, H * 0.445, W * 0.84);
  }
  ctx.restore();
}

function activeShot(t) {
  for (let i = 0; i < SHOTS.length; i++) {
    if (t >= SHOTS[i].start && t < SHOTS[i].end) return { idx: i, shot: SHOTS[i] };
  }
  return { idx: SHOTS.length - 1, shot: SHOTS[SHOTS.length - 1] };
}

window.render = function render(t) {
  const ct = clamp(Number(t) || 0, 0, window.DUR);
  const { idx, shot } = activeShot(ct);
  const S = sets[shot.biome] || firstSet;

  post.dof.scene = S.scene;
  post.bloom.strength = 0.56; post.bloom.threshold = 0.82;
  renderer.toneMappingExposure = 1.18;
  V.warm.value = 0.12; V.sat.value = 1.18; V.contrast.value = 0.26; V.amt.value = 0.62;

  let fade = 1;
  if (ct < 0.42) fade = ss(ct / 0.42);
  if (ct > window.DUR - 0.65) fade = Math.min(fade, ss((window.DUR - ct) / 0.65));
  if (idx > 0 && shot.biome !== SHOTS[idx - 1].biome) {
    const dIn = ct - shot.start;
    if (dIn < 0.24) fade = Math.min(fade, ss(dIn / 0.24));
  }
  if (idx < SHOTS.length - 1 && shot.biome !== SHOTS[idx + 1].biome) {
    const dOut = shot.end - ct;
    if (dOut < 0.22) fade = Math.min(fade, ss(dOut / 0.22));
  }
  V.fade.value = fade;

  S.update(ct, shot, camera, post, renderer);
  post.dof.tiltAmt = 17; post.dof.tiltW = 0.08; post.dof.tiltF = 0.30; post.dof.maxCoc = 24;
  post.composer.render();

  ctx.clearRect(0, 0, W, H);
  if (CFG.captions) {
    const subIn = ss(clamp((ct - (shot.voiceStart - 0.25)) / 0.25, 0, 1));
    const subOut = 1 - ss(clamp((ct - (shot.voiceEnd + 0.15)) / 0.35, 0, 1));
    const subAlpha = subIn * subOut * fade;
    if (shot.dialogueBox) {
      const prog = clamp((ct - shot.voiceStart) / Math.max(0.4, (shot.voiceEnd - shot.voiceStart) * 0.90), 0, 1);
      drawDialogueBox(shot.speakerName, shot.voice, prog, subAlpha, ct);
    } else {
      drawNarrationSub(shot.voice, subAlpha);
    }
  }
  if (idx === SHOTS.length - 1) {
    const tStart = Math.max(shot.start + 1.8, window.DUR - 3.2);
    if (ct >= tStart) drawEndingTitle(ss(clamp((ct - tStart) / 0.6, 0, 1)) * fade);
  }
};

await document.fonts.ready;
window.render(0);
window.READY = true;
</script>
</body>
</html>
`;
}

export async function writeHd2dIndex(outDir, opts) {
  const html = buildHd2dHtml(opts);
  const outPath = path.join(outDir, 'index.html');
  await writeFile(outPath, html, 'utf8');
  return outPath;
}
