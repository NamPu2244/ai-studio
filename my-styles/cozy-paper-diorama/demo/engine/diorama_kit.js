// Cozy Painted Diorama — 3D matte clay/wood materials, HD-2D-grade two-temperature lighting rigs,
// soft VSM penumbra shadows, organic dappled light, feathered volumetric shafts & StageLayout anti-overlap.
import * as THREE from 'three';
import {
  addDappledLightOverlay,
  configureSoftShadows,
  createFeatheredLightShafts,
  createStageLayout,
} from '/core/three/scene_craft.js';

export { addDappledLightOverlay, configureSoftShadows, createFeatheredLightShafts, createStageLayout };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makePaintedTex(baseHex, accentHex, darkHex, seed = 1, streaks = false) {
  const r = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    g.globalAlpha = 0.04 + r() * 0.075;
    g.fillStyle = r() > 0.48 ? accentHex : darkHex;
    const x = r() * 256, y = r() * 256;
    const rx = streaks ? (18 + r() * 44) : (10 + r() * 30);
    const ry = streaks ? (2 + r() * 5) : (8 + r() * 26);
    g.beginPath();
    g.ellipse(x, y, rx, ry, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 1800; i++) {
    g.globalAlpha = 0.035;
    g.fillStyle = r() > 0.5 ? '#fff8ec' : '#382f2a';
    g.fillRect(r() * 256, r() * 256, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeBumpTex(seed = 1, streaks = false) {
  const r = mulberry32(seed * 7919 + 13);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) {
    const shade = r() > 0.5 ? (150 + Math.floor(r() * 55)) : (70 + Math.floor(r() * 48));
    g.globalAlpha = 0.08 + r() * 0.10;
    g.fillStyle = `rgb(${shade},${shade},${shade})`;
    const x = r() * 256, y = r() * 256;
    const rx = streaks ? (22 + r() * 48) : (10 + r() * 26);
    const ry = streaks ? (2 + r() * 4) : (8 + r() * 22);
    g.beginPath();
    g.ellipse(x, y, rx, ry, streaks ? (r() * 0.12) : (r() * Math.PI), 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function makeMatteMat(baseHex, accentHex, darkHex, seed = 1, opts = {}) {
  const streaks = Boolean(opts.streaks);
  const bump = opts.bump === false ? null : makeBumpTex(seed, streaks);
  return new THREE.MeshStandardMaterial({
    map: makePaintedTex(baseHex, accentHex, darkHex, seed, streaks),
    ...(bump ? { bumpMap: bump, bumpScale: opts.bumpScale ?? (streaks ? 0.055 : 0.038) } : {}),
    roughness: opts.roughness ?? 0.92,
    metalness: opts.metalness ?? 0.0
  });
}

export function makeDefaultMats() {
  return {
    grass: makeMatteMat('#7ba865', '#95be72', '#5b834e', 11),
    path: makeMatteMat('#e2c9a6', '#f0dec0', '#c4a680', 12),
    wood: makeMatteMat('#8c6042', '#a87854', '#63412b', 13, { streaks: true }),
    bark: makeMatteMat('#6e4c38', '#866048', '#4e3425', 14, { streaks: true }),
    stone: makeMatteMat('#bdb7ad', '#d6d1c7', '#948e85', 15),
    darkStone: makeMatteMat('#6d6973', '#84808c', '#4e4b54', 16),
    plaster: makeMatteMat('#f5ead4', '#fff6e6', '#d8cab0', 17),
    roof: makeMatteMat('#c76454', '#dc7c68', '#964539', 18),
    moss: makeMatteMat('#65945c', '#82b071', '#486e44', 19),
    mossLight: makeMatteMat('#89b269', '#a6cc7d', '#688d4e', 20),
    foliage: makeMatteMat('#68995d', '#86b873', '#497343', 24),
    foliageDeep: makeMatteMat('#55844e', '#73a364', '#3b6138', 26),
    foliageLight: makeMatteMat('#8ab56b', '#a8cf80', '#678f4d', 25),
    asphalt: makeMatteMat('#4e5466', '#61687d', '#3a3f4f', 21),
    concrete: makeMatteMat('#c8c5be', '#dad7d0', '#9f9c96', 22),
    brick: makeMatteMat('#b86855', '#cf7e69', '#8e4b3c', 23),
  };
}

export function makeSkyDome(stops) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  for (const [pos, col] of stops) grad.addColorStop(pos, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(58, 24, 24),
    new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false })
  );
}

// Soft radial additive glow texture (for lanterns, embers, moons)
let _glowTex = null;
export function getGlowTex() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 250, 230, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 214, 130, 0.72)');
  grad.addColorStop(0.55, 'rgba(255, 174, 84, 0.24)');
  grad.addColorStop(1.0, 'rgba(255, 150, 60, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

export function addGlowSprite(parent, color = '#ffc870', scale = 1.4, opacity = 0.75) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTex(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(scale, scale, 1);
  sp.userData.isCutout = true;
  parent.add(sp);
  return sp;
}

// Soft feathered volumetric light shafts (view-angle Fresnel + ground fade -> ZERO harsh straight lines!)
export function addLightShafts(scene, shafts = []) {
  return createFeatheredLightShafts(scene, shafts);
}

// HD-2D-grade 7-Mood Two-Temperature Lighting Rigs ('day'|'dawn'|'dusk'|'night'|'mist'|'storm'|'interior')
export const MOOD_PRESETS = {
  day: {
    skyStops: [[0.0, '#5a89ab'], [0.30, '#92b7c7'], [0.54, '#e3d3c0'], [0.72, '#f8ddba'], [1.0, '#dcbe9f']],
    bg: '#dce6ea', fogColor: '#e4d3be', fogDensity: 0.028,
    hemiSky: '#e0ecfa', hemiGround: '#635b82', hemiIntensity: 0.74,
    keyColor: '#ffdda0', keyIntensity: 2.95, keyPos: [8.8, 6.8, 4.2],
    rimColor: '#98bce6', rimIntensity: 0.68, rimPos: [-7.5, 4.2, -5.5],
    frontFillColor: '#ffeed2', frontFillIntensity: 0.36,
    exposure: 1.05, bloomStrength: 0.24, bloomThreshold: 1.15,
    warm: 0.24, vignette: 0.28, contrast: 0.13, sat: 1.09,
    halation: 0.14, splitAmt: 0.16, shadowTint: '#7a75a8', highlightTint: '#fff4de',
    lanternMult: 0.90, shaftColor: '#fff1c8', shaftOpacity: 0.10, dappledOpacity: 0.14
  },
  dawn: {
    skyStops: [[0.0, '#4f628e'], [0.32, '#9e88a8'], [0.58, '#e8a89a'], [0.78, '#ffd4ad'], [1.0, '#d9b5a0']],
    bg: '#b59ba8', fogColor: '#e4b9a8', fogDensity: 0.034,
    hemiSky: '#f4d2cc', hemiGround: '#544a72', hemiIntensity: 0.74,
    keyColor: '#ffc498', keyIntensity: 2.45, keyPos: [10.2, 4.4, 3.2],
    rimColor: '#9fb4e8', rimIntensity: 0.76, rimPos: [-8.0, 4.8, -5.0],
    frontFillColor: '#ffe0cc', frontFillIntensity: 0.40,
    exposure: 1.04, bloomStrength: 0.30, bloomThreshold: 1.08,
    warm: 0.22, vignette: 0.30, contrast: 0.12, sat: 1.08,
    halation: 0.18, splitAmt: 0.20, shadowTint: '#736ea6', highlightTint: '#ffe8d2',
    lanternMult: 1.30, shaftColor: '#ffd9b8', shaftOpacity: 0.11, dappledOpacity: 0.11
  },
  dusk: {
    skyStops: [[0.0, '#3e4269'], [0.34, '#79678a'], [0.58, '#cf8e7d'], [0.76, '#f4ba8c'], [1.0, '#b57b6c']],
    bg: '#6e5e7a', fogColor: '#b3827a', fogDensity: 0.036,
    hemiSky: '#e8b6a4', hemiGround: '#433e66', hemiIntensity: 0.68,
    keyColor: '#ffae6e', keyIntensity: 2.55, keyPos: [9.5, 4.8, 3.8],
    rimColor: '#8d92d1', rimIntensity: 0.80, rimPos: [-7.0, 4.5, -5.0],
    frontFillColor: '#ffd4a6', frontFillIntensity: 0.42,
    exposure: 1.04, bloomStrength: 0.34, bloomThreshold: 1.05,
    warm: 0.26, vignette: 0.34, contrast: 0.14, sat: 1.08,
    halation: 0.22, splitAmt: 0.22, shadowTint: '#68609e', highlightTint: '#ffe4c4',
    lanternMult: 1.60, shaftColor: '#ffd2a0', shaftOpacity: 0.11, dappledOpacity: 0.11
  },
  night: {
    skyStops: [[0.0, '#0a1124'], [0.35, '#14213e'], [0.62, '#22375c'], [0.80, '#324b72'], [1.0, '#18253f']],
    bg: '#101b32', fogColor: '#1a2a49', fogDensity: 0.035,
    hemiSky: '#729cd4', hemiGround: '#292347', hemiIntensity: 0.64,
    keyColor: '#8ebbf2', keyIntensity: 1.30, keyPos: [-7.2, 8.2, -4.2],
    rimColor: '#b8d7ff', rimIntensity: 0.72, rimPos: [6.5, 4.8, -6.0],
    frontFillColor: '#9ebee6', frontFillIntensity: 0.40,
    exposure: 1.05, bloomStrength: 0.36, bloomThreshold: 0.98,
    warm: 0.08, vignette: 0.40, contrast: 0.16, sat: 1.08,
    halation: 0.24, splitAmt: 0.20, shadowTint: '#5966a6', highlightTint: '#ffebd0',
    lanternMult: 2.55, shaftColor: '#b5d6ff', shaftOpacity: 0.085, dappledOpacity: 0.06
  },
  mist: {
    skyStops: [[0.0, '#7c93a8'], [0.35, '#aabbc8'], [0.64, '#cfd8de'], [0.85, '#dde3e6'], [1.0, '#c2ccd4']],
    bg: '#c2ced6', fogColor: '#cbd5dc', fogDensity: 0.056,
    hemiSky: '#dbe7f2', hemiGround: '#6c7388', hemiIntensity: 0.88,
    keyColor: '#e8eff7', keyIntensity: 1.85, keyPos: [6.0, 9.5, 4.5],
    rimColor: '#b8d0e8', rimIntensity: 0.60, rimPos: [-6.5, 5.0, -4.5],
    frontFillColor: '#e8eef5', frontFillIntensity: 0.44,
    exposure: 1.03, bloomStrength: 0.26, bloomThreshold: 1.06,
    warm: 0.06, vignette: 0.32, contrast: 0.10, sat: 0.94,
    halation: 0.16, splitAmt: 0.15, shadowTint: '#6c7ea6', highlightTint: '#f5f8fc',
    lanternMult: 1.65, shaftColor: '#e8f2ff', shaftOpacity: 0.12, dappledOpacity: 0.07
  },
  storm: {
    skyStops: [[0.0, '#121a2a'], [0.35, '#222f46'], [0.64, '#36465e'], [0.85, '#465870'], [1.0, '#222e42']],
    bg: '#1c2638', fogColor: '#2a3950', fogDensity: 0.044,
    hemiSky: '#7c96b8', hemiGround: '#242538', hemiIntensity: 0.58,
    keyColor: '#9eb8db', keyIntensity: 1.25, keyPos: [-6.0, 8.8, 3.5],
    rimColor: '#a8d0f8', rimIntensity: 0.86, rimPos: [7.0, 5.2, -5.5],
    frontFillColor: '#8ba4c4', frontFillIntensity: 0.36,
    exposure: 1.04, bloomStrength: 0.34, bloomThreshold: 1.00,
    warm: 0.04, vignette: 0.44, contrast: 0.18, sat: 0.96,
    halation: 0.22, splitAmt: 0.22, shadowTint: '#4f5e94', highlightTint: '#d8e8ff',
    lanternMult: 2.35, shaftColor: '#a8c8f0', shaftOpacity: 0.075, dappledOpacity: 0.05
  },
  interior: {
    skyStops: [[0.0, '#221a28'], [0.45, '#322634'], [0.78, '#46343c'], [1.0, '#281e26']],
    bg: '#241b26', fogColor: '#302430', fogDensity: 0.024,
    hemiSky: '#f2d4b0', hemiGround: '#3d2c42', hemiIntensity: 0.62,
    keyColor: '#ffcb88', keyIntensity: 2.15, keyPos: [5.5, 5.8, 4.0],
    rimColor: '#9eaad8', rimIntensity: 0.58, rimPos: [-6.0, 3.8, -4.5],
    frontFillColor: '#ffdcb2', frontFillIntensity: 0.42,
    exposure: 1.05, bloomStrength: 0.32, bloomThreshold: 1.02,
    warm: 0.28, vignette: 0.38, contrast: 0.15, sat: 1.08,
    halation: 0.26, splitAmt: 0.20, shadowTint: '#66548a', highlightTint: '#ffe8c2',
    lanternMult: 2.05, shaftColor: '#ffdfa8', shaftOpacity: 0.11, dappledOpacity: 0.0
  }
};

export function createMoodRig(scene, renderer, post) {
  const skyDome = makeSkyDome(MOOD_PRESETS.day.skyStops);
  scene.add(skyDome);

  const hemi = new THREE.HemisphereLight('#e4eef9', '#6f6488', 0.92);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#ffe0a8', 2.75);
  configureSoftShadows(renderer, key, { mode: 'pcf', extent: 20, mapSize: 2048, radius: 5.4, shadowIntensity: 0.72 });
  scene.add(key);

  // Subtle organic dappled outdoor canopy/cloud light breakup (no rigid straight shadow edges!)
  const dappled = addDappledLightOverlay(scene, { size: 32, y: 0.008, opacity: 0.14, color: '#2b2442', seed: 19 });

  const rim = new THREE.DirectionalLight('#9ec0e6', 0.72);
  scene.add(rim);

  // Gentle front fill so backlit 2D Chibi standees never turn black
  const frontFill = new THREE.DirectionalLight('#ffeed2', 0.42);
  frontFill.position.set(0.5, 2.2, 7.5);
  scene.add(frontFill);

  function apply(moodName = 'day') {
    const p = MOOD_PRESETS[moodName] || MOOD_PRESETS.day;
    skyDome.material.map.dispose();
    const tmp = makeSkyDome(p.skyStops);
    skyDome.material.map = tmp.material.map;
    skyDome.material.needsUpdate = true;
    tmp.geometry.dispose(); tmp.material.dispose();

    scene.background = new THREE.Color(p.bg);
    scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiIntensity;
    key.color.set(p.keyColor);
    key.intensity = p.keyIntensity;
    key.position.set(...p.keyPos);
    rim.color.set(p.rimColor);
    rim.intensity = p.rimIntensity;
    rim.position.set(...p.rimPos);
    frontFill.color.set(p.frontFillColor);
    frontFill.intensity = p.frontFillIntensity;
    renderer.toneMappingExposure = p.exposure;
    if (post) {
      post.bloom.strength = p.bloomStrength;
      post.bloom.threshold = p.bloomThreshold;
      post.vig.uniforms.warm.value = p.warm;
      post.vig.uniforms.amt.value = p.vignette;
      post.vig.uniforms.contrast.value = p.contrast;
      post.vig.uniforms.sat.value = p.sat;
      if (post.vig.uniforms.halation && p.halation != null) post.vig.uniforms.halation.value = p.halation;
      if (post.vig.uniforms.splitAmt && p.splitAmt != null) post.vig.uniforms.splitAmt.value = p.splitAmt;
      if (post.vig.uniforms.shadowTint && p.shadowTint) post.vig.uniforms.shadowTint.value.set(p.shadowTint);
      if (post.vig.uniforms.highlightTint && p.highlightTint) post.vig.uniforms.highlightTint.value.set(p.highlightTint);
    }
    if (dappled) {
      dappled.material.opacity = p.dappledOpacity ?? 0.10;
      dappled.visible = dappled.material.opacity > 0.005;
      dappled.material.color.set(moodName === 'night' || moodName === 'storm' ? '#090e1d' : moodName === 'dusk' ? '#2c1e34' : '#2b2442');
    }
    return p;
  }

  return { skyDome, hemi, key, rim, frontFill, dappled, apply };
}

// Shadow-casting practical lantern post (HD-2D signature: every lamp throws real shadows!)
export function addLanternPost(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  const castLightShadow = opts.castShadow ?? true;

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.36, 8), mats.darkStone);
  base.position.y = 0.18; base.castShadow = true; base.receiveShadow = true;
  // Keep lantern's own thin pole/arm/cap from throwing a giant razor-straight PointLight shadow band across hills!
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 2.2, 8), mats.wood);
  pole.position.y = 1.24; pole.castShadow = false; pole.receiveShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.075, 0.075), mats.wood);
  arm.position.set(-0.26, 2.24, 0); arm.castShadow = false;

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(-0.56, 2.20, 0);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), mats.darkStone);
  chain.position.y = -0.08;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.19, 6), mats.darkStone);
  roof.position.y = -0.22; roof.castShadow = false;
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffebba',
    emissive: '#ffb248',
    emissiveIntensity: 2.1,
    roughness: 0.35
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), lanternGlowMat);
  core.position.y = -0.40;
  const bottomCap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.10, 6), mats.darkStone);
  bottomCap.rotation.x = Math.PI;
  bottomCap.position.y = -0.54;

  const light = new THREE.PointLight('#ffba5a', opts.intensity ?? 4.5, opts.distance ?? 8.5, 1.5);
  light.position.set(0, -0.40, 0.14);
  if (castLightShadow) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.0012;
    light.shadow.normalBias = 0.035;
    light.shadow.radius = 6.2;
    if ('intensity' in light.shadow) light.shadow.intensity = 0.50;
  }
  const halo = addGlowSprite(lanternPivot, '#ffbe60', 1.55, 0.65);
  halo.position.set(0, -0.40, 0.06);

  lanternPivot.add(chain, roof, core, bottomCap, light);
  g.add(base, pole, arm, lanternPivot);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  g.scale.setScalar(scale);
  scene.add(g);

  return {
    group: g,
    pivot: lanternPivot,
    light,
    halo,
    coreMat: lanternGlowMat,
    baseIntensity: opts.intensity ?? 4.5,
    update(t, mult = 1.0) {
      const flicker = 1.0 + 0.11 * Math.sin(t * 6.7 + x) * Math.sin(t * 2.9 + z);
      light.intensity = this.baseIntensity * mult * flicker;
      lanternGlowMat.emissiveIntensity = Math.min(2.4, 1.55 + 0.55 * mult * flicker);
      halo.material.opacity = Math.min(0.92, 0.38 * mult * flicker);
      const hs = (1.15 + 0.32 * mult) * (0.96 + 0.04 * flicker);
      halo.scale.set(hs, hs, 1);
      lanternPivot.rotation.z = 0.045 * Math.sin(t * 1.6 + x);
    }
  };
}

export function addSculptedTree(scene, x, z, mats, opts = {}) {
  const scale = opts.scale ?? 1.0;
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.26 * scale, 1.85 * scale, 10), mats.wood);
  trunk.position.y = 0.88 * scale;
  trunk.castShadow = true; trunk.receiveShadow = true;
  g.add(trunk);

  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.11 * scale, 0.92 * scale, 8), mats.wood);
  branch.position.set(0.28 * scale, 1.48 * scale, 0);
  branch.rotation.z = -0.65;
  branch.castShadow = true;
  g.add(branch);

  const crown = new THREE.Group();
  crown.position.y = 1.9 * scale;
  const fMat = opts.mat || mats?.foliageDeep || mats?.foliage || mats?.moss || makeMatteMat('#55844e', '#73a364', '#3b6138', 26);
  const lobes = [
    [0, 0.30, 0, 1.08, 0.90, 1.00],
    [-0.60, 0.00, 0.24, 0.74, 0.66, 0.72],
    [0.64, 0.06, -0.16, 0.78, 0.70, 0.74],
    [0.14, 0.78, -0.18, 0.70, 0.58, 0.66],
    [-0.26, 0.52, 0.44, 0.60, 0.54, 0.58]
  ];
  for (const [lx, ly, lz, sx, sy, sz] of lobes) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), fMat);
    c.scale.set(sx * scale, sy * scale, sz * scale);
    c.position.set(lx * scale, ly * scale, lz * scale);
    c.castShadow = true; c.receiveShadow = true;
    crown.add(c);
  }
  g.add(crown);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  scene.add(g);
  const seed = x * 1.7 + z * 2.3;
  return {
    group: g,
    crown,
    update(t, wind = 1.0) {
      crown.rotation.z = Math.sin(t * 1.35 + seed) * 0.032 * wind;
      crown.rotation.x = Math.cos(t * 1.05 + seed) * 0.022 * wind;
    }
  };
}

export function addStoneArch(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const s = opts.scale ?? 1.0;
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.65, 0.62), mats.stone);
  pillarL.position.set(-1.38, 1.32, 0); pillarL.castShadow = true; pillarL.receiveShadow = true;
  const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.65, 0.62), mats.stone);
  pillarR.position.set(1.38, 1.32, 0); pillarR.castShadow = true; pillarR.receiveShadow = true;
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.31, 10, 26, Math.PI), mats.stone);
  archTop.position.set(0, 2.48, 0); archTop.castShadow = true; archTop.receiveShadow = true;
  const capL = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.84), mats.mossLight);
  capL.position.set(-1.38, 2.58, 0); capL.castShadow = true;
  const capR = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.84), mats.mossLight);
  capR.position.set(1.38, 2.58, 0); capR.castShadow = true;
  // Hanging rune crystal under center of arch
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b8', emissive: '#ffbe66', emissiveIntensity: 1.6, roughness: 0.3
  });
  const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), runeMat);
  rune.position.set(0, 3.18, 0);
  const runeGlow = addGlowSprite(g, '#ffd080', 0.95, 0.55);
  runeGlow.position.set(0, 3.18, 0.1);
  g.add(pillarL, pillarR, archTop, capL, capR, rune);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  g.scale.setScalar(s);
  scene.add(g);
  return { group: g, rune, runeMat, runeGlow };
}

export function addCozyCottage(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const s = opts.scale ?? 1.0;
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.55, 1.85), mats.plaster);
  body.position.y = 0.78; body.castShadow = true; body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.35, 4), mats.roof);
  roof.position.y = 2.15; roof.rotation.y = Math.PI / 4;
  roof.castShadow = true; roof.receiveShadow = true;
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 0.32), mats.stone);
  chimney.position.set(0.62, 2.25, -0.22); chimney.castShadow = true;

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.86, 0.08), mats.wood);
  door.position.set(0, 0.43, 0.92);

  // Warm glowing cottage windows (react dramatically in dusk & night!)
  const winMat = new THREE.MeshStandardMaterial({
    color: '#ffefc2', emissive: '#ffae44', emissiveIntensity: 1.85, roughness: 0.35
  });
  const winL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.08), winMat);
  winL.position.set(-0.66, 0.88, 0.92);
  const winR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.08), winMat);
  winR.position.set(0.66, 0.88, 0.92);

  const spill = new THREE.PointLight('#ffae48', 2.6, 5.5, 1.6);
  spill.position.set(0, 0.85, 1.45);
  const haloL = addGlowSprite(g, '#ffc266', 0.95, 0.48); haloL.position.set(-0.66, 0.88, 1.02);
  const haloR = addGlowSprite(g, '#ffc266', 0.95, 0.48); haloR.position.set(0.66, 0.88, 1.02);

  // Chimney smoke puffs rising deterministically
  const smokePuffs = [];
  const smokeMat = new THREE.MeshStandardMaterial({ color: '#ece6df', roughness: 0.98, transparent: true, opacity: 0.42 });
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), smokeMat.clone());
    puff.position.set(0.62, 2.85 + i * 0.35, -0.22);
    puff.userData.isCutout = true;
    g.add(puff);
    smokePuffs.push(puff);
  }

  g.add(body, roof, chimney, door, winL, winR, spill);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  g.scale.setScalar(s);
  scene.add(g);
  return {
    group: g,
    winMat,
    spill,
    halos: [haloL, haloR],
    update(t) {
      smokePuffs.forEach((pf, idx) => {
        const ph = ((t * 0.42 + idx * 0.25) % 1.0);
        pf.position.set(0.62 + Math.sin(ph * 4 + idx) * 0.18 + ph * 0.38, 2.75 + ph * 1.65, -0.22 + Math.cos(ph * 3) * 0.10);
        const sc = 0.55 + ph * 1.35;
        pf.scale.setScalar(sc);
        pf.material.opacity = Math.sin(ph * Math.PI) * 0.36;
      });
    }
  };
}

export function addFloatingMotes(scene, count = 80, opts = {}) {
  const rand = mulberry32(opts.seed ?? 4209);
  const geo = new THREE.BufferGeometry();
  const base = [];
  for (let i = 0; i < count; i++) {
    base.push(
      (rand() - 0.5) * (opts.spreadX ?? 10),
      0.35 + rand() * (opts.height ?? 3.8),
      (rand() - 0.5) * (opts.spreadZ ?? 8) - 0.6
    );
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(base.slice(), 3));
  const mat = new THREE.PointsMaterial({
    map: getGlowTex(),
    color: opts.color || '#ffe9a8',
    size: opts.size ?? 0.16,
    transparent: true,
    opacity: opts.opacity ?? 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.isCutout = true;
  scene.add(pts);

  return {
    points: pts,
    material: mat,
    update(t) {
      const pos = geo.attributes.position;
      for (let i = 0; i < count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        pos.setXYZ(
          i,
          bx + Math.sin(t * 0.65 + i * 1.3) * 0.24,
          0.35 + ((by + t * 0.18 + i * 0.11) % (opts.height ?? 3.8)),
          bz + Math.cos(t * 0.55 + i * 0.9) * 0.20
        );
      }
      pos.needsUpdate = true;
    }
  };
}

// Stylized Reflective Water Plane (gentle ripples, sky reflection, lantern/sun shimmer, soft shore foam)
export function addStylizedWater(scene, opts = {}) {
  const w = opts.width ?? 14;
  const d = opts.depth ?? 10;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(opts.shallow || '#67a9b8') },
      uDeep: { value: new THREE.Color(opts.deep || '#2c5878') },
      uSky: { value: new THREE.Color(opts.sky || '#d8e8f2') },
      uSpec: { value: new THREE.Color(opts.spec || '#ffe8b8') },
      uOpacity: { value: opts.opacity ?? 0.88 },
    },
    transparent: true,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(p.x * 1.6 + uTime * 1.4) * 0.03 + cos(p.y * 1.9 - uTime * 1.1) * 0.025;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime, uOpacity;
      uniform vec3 uShallow, uDeep, uSky, uSpec;
      void main() {
        float w1 = sin(vWorldPos.x * 2.4 + uTime * 1.5 + sin(vWorldPos.z * 1.8) * 0.8);
        float w2 = cos(vWorldPos.z * 3.1 - uTime * 1.2 + vWorldPos.x * 0.9);
        float ripple = (w1 + w2) * 0.25 + 0.5;
        vec2 edgeD = min(vUv, 1.0 - vUv);
        float shore = 1.0 - smoothstep(0.0, 0.14, min(edgeD.x, edgeD.y));
        vec3 col = mix(uDeep, uShallow, clamp(ripple * 0.55 + shore * 0.55, 0.0, 1.0));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.5);
        col = mix(col, uSky, fresnel * 0.42);
        float sparkle = smoothstep(0.84, 0.98, ripple) * 0.45;
        col += uSpec * sparkle;
        col = mix(col, vec3(0.95, 0.97, 0.98), smoothstep(0.55, 0.92, shore + ripple * 0.22) * 0.35);
        gl_FragColor = vec4(col, uOpacity * smoothstep(0.0, 0.03, min(edgeD.x, edgeD.y)));
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 32, 24), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(opts.x ?? 0, opts.y ?? 0.08, opts.z ?? 0);
  mesh.userData.isCutout = true;
  if (scene) scene.add(mesh);
  return {
    mesh,
    material: mat,
    update(t) { mat.uniforms.uTime.value = t; },
    setMood(mood) {
      if (mood === 'night' || mood === 'storm') {
        mat.uniforms.uShallow.value.set('#284c6e');
        mat.uniforms.uDeep.value.set('#10203a');
        mat.uniforms.uSky.value.set('#5e86b8');
        mat.uniforms.uSpec.value.set('#ffcf80');
      } else if (mood === 'dusk' || mood === 'dawn') {
        mat.uniforms.uShallow.value.set('#7a7e9e');
        mat.uniforms.uDeep.value.set('#3c3e64');
        mat.uniforms.uSky.value.set('#f2b698');
        mat.uniforms.uSpec.value.set('#ffd294');
      } else {
        mat.uniforms.uShallow.value.set('#67a9b8');
        mat.uniforms.uDeep.value.set('#2c5878');
        mat.uniforms.uSky.value.set('#d8e8f2');
        mat.uniforms.uSpec.value.set('#fff0c4');
      }
    }
  };
}

// Weather & Atmosphere FX ('rain' | 'snow' | 'petals' | 'groundMist')
export function addWeatherFX(scene, type = 'rain', opts = {}) {
  const rand = mulberry32(opts.seed ?? 9103);
  if (type === 'rain') {
    const n = opts.count ?? 260;
    const spreadX = opts.spreadX ?? 16, spreadZ = opts.spreadZ ?? 12, height = opts.height ?? 10;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 6);
    const seeds = [];
    for (let i = 0; i < n; i++) seeds.push([rand(), rand(), rand(), 0.75 + rand() * 0.5]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: opts.color || '#b8d0ee', transparent: true, opacity: opts.opacity ?? 0.34, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.userData.isCutout = true;
    if (scene) scene.add(lines);
    return {
      object: lines,
      update(t) {
        const sp = opts.speed ?? 12.5, len = opts.len ?? 0.48, windX = opts.windX ?? -1.4;
        for (let i = 0; i < n; i++) {
          const s = seeds[i];
          const y = ((s[1] * height - t * sp * s[3]) % height + height) % height;
          const x = (s[0] - 0.5) * spreadX + (height - y) * (windX / sp);
          const z = (s[2] - 0.5) * spreadZ;
          pos.set([x, y, z, x - windX * 0.04, y + len, z], i * 6);
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }
  if (type === 'groundMist') {
    const group = new THREE.Group();
    const layers = [];
    const count = opts.count ?? 6;
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTex(),
        color: opts.color || '#dce6f2',
        transparent: true,
        opacity: opts.opacity ?? 0.16,
        depthWrite: false,
      }));
      const sx = 5.5 + rand() * 4.0, sy = 1.6 + rand() * 0.9;
      sp.scale.set(sx, sy, 1);
      const bx = (rand() - 0.5) * 12, by = 0.55 + rand() * 0.65, bz = -1.5 + (rand() - 0.5) * 7;
      sp.position.set(bx, by, bz);
      sp.userData.isCutout = true;
      group.add(sp);
      layers.push({ sp, bx, by, bz, ph: rand() * 6.28 });
    }
    if (scene) scene.add(group);
    return {
      object: group,
      update(t) {
        for (const L of layers) {
          L.sp.position.x = L.bx + Math.sin(t * 0.22 + L.ph) * 1.25;
          L.sp.position.y = L.by + Math.cos(t * 0.35 + L.ph) * 0.10;
        }
      }
    };
  }
  // 'snow' or 'petals'
  const isPetals = type === 'petals';
  const n = opts.count ?? (isPetals ? 90 : 180);
  const spreadX = opts.spreadX ?? 14, spreadZ = opts.spreadZ ?? 10, height = opts.height ?? 7.5;
  const geo = new THREE.BufferGeometry();
  const base = [];
  for (let i = 0; i < n; i++) base.push((rand() - 0.5) * spreadX, rand() * height, (rand() - 0.5) * spreadZ);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(base.slice(), 3));
  const mat = new THREE.PointsMaterial({
    map: getGlowTex(),
    color: opts.color || (isPetals ? '#ffb8c6' : '#f4f8ff'),
    size: opts.size ?? (isPetals ? 0.22 : 0.15),
    transparent: true,
    opacity: opts.opacity ?? 0.85,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.isCutout = true;
  if (scene) scene.add(pts);
  return {
    object: pts,
    update(t) {
      const pos = geo.attributes.position;
      const fall = isPetals ? 0.65 : 1.05;
      for (let i = 0; i < n; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        const y = ((by - t * fall - i * 0.13) % height + height) % height;
        pos.setXYZ(i, bx + Math.sin(t * 0.9 + i) * 0.45, y, bz + Math.cos(t * 0.7 + i * 1.3) * 0.35);
      }
      pos.needsUpdate = true;
    }
  };
}

// Swaying Grass & Wildflower Cluster
export function addGrassCluster(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const blades = opts.count ?? 5;
  const r = mulberry32(Math.abs(Math.round(x * 97 + z * 131)) + 7);
  const mat = opts.mat || mats?.grass || makeMatteMat('#7ba865', '#99c275', '#587d4b', 31);
  for (let i = 0; i < blades; i++) {
    const h = 0.26 + r() * 0.22;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.06, h, 5), mat);
    cone.position.set((r() - 0.5) * 0.28, h * 0.45, (r() - 0.5) * 0.28);
    cone.rotation.z = (r() - 0.5) * 0.35;
    cone.castShadow = false; cone.receiveShadow = true;
    g.add(cone);
  }
  g.position.set(x, 0, z);
  if (scene) scene.add(g);
  return { group: g, update(t) { g.rotation.z = Math.sin(t * 2.1 + x * 1.3) * 0.08; } };
}

// Cozy Crackling Campfire with Warm Flickering PointLight
export function addCampfire(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const stoneM = mats?.darkStone || makeMatteMat('#6d6973', '#84808c', '#4e4b54', 16);
  const woodM = mats?.wood || makeMatteMat('#8c6042', '#a87854', '#63412b', 13, { streaks: true });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), stoneM);
    st.position.set(Math.cos(a) * 0.42, 0.08, Math.sin(a) * 0.42);
    st.scale.set(1.1, 0.72, 1.0);
    st.castShadow = true; st.receiveShadow = true;
    g.add(st);
  }
  for (const ry of [0.3, -0.5, 1.4]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.68, 7), woodM);
    log.position.y = 0.10; log.rotation.z = Math.PI / 2 - 0.25; log.rotation.y = ry;
    g.add(log);
  }
  const fOuter = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 7), new THREE.MeshStandardMaterial({ color: '#ff8a38', emissive: '#ff6c1a', emissiveIntensity: 2.0, roughness: 0.4 }));
  fOuter.position.y = 0.36; fOuter.userData.isCutout = true;
  const fInner = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 6), new THREE.MeshStandardMaterial({ color: '#fff1a6', emissive: '#ffda66', emissiveIntensity: 2.4, roughness: 0.3 }));
  fInner.position.y = 0.30; fInner.userData.isCutout = true;
  const light = new THREE.PointLight('#ff9d44', opts.intensity ?? 4.2, opts.distance ?? 8.0, 1.6);
  light.position.set(0, 0.68, 0);
  const halo = addGlowSprite(g, '#ffae48', 1.75, 0.55);
  halo.position.set(0, 0.48, 0);
  g.add(fOuter, fInner, light);
  g.position.set(x, 0, z);
  if (scene) scene.add(g);
  return {
    group: g, light, halo,
    update(t, mult = 1.0) {
      const fl = 1.0 + 0.14 * Math.sin(t * 9.5 + x) * Math.cos(t * 4.3);
      fOuter.scale.set(0.95 + 0.08 * fl, 0.88 + 0.22 * fl, 0.95 + 0.08 * fl);
      fInner.scale.set(0.9 + 0.12 * fl, 0.85 + 0.25 * fl, 0.9 + 0.12 * fl);
      light.intensity = (opts.intensity ?? 4.2) * mult * fl;
      halo.material.opacity = Math.min(0.85, 0.45 * mult * fl);
    }
  };
}

// Arched Storybook Wooden Bridge
export function addWoodenBridge(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const woodM = mats?.wood || makeMatteMat('#8c6042', '#a87854', '#63412b', 13, { streaks: true });
  const len = opts.length ?? 3.6, w = opts.width ?? 1.5;
  const planks = 11;
  for (let i = 0; i < planks; i++) {
    const u = i / (planks - 1) - 0.5;
    const archY = Math.cos(u * Math.PI) * 0.38;
    const p = new THREE.Mesh(new THREE.BoxGeometry(len / planks * 0.88, 0.09, w), woodM);
    p.position.set(u * len, archY + 0.05, 0);
    p.rotation.z = -Math.sin(u * Math.PI) * 0.28;
    p.castShadow = true; p.receiveShadow = true;
    g.add(p);
  }
  for (const side of [-1, 1]) {
    for (const u of [-0.46, 0, 0.46]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.78, 7), woodM);
      post.position.set(u * len, Math.cos(u * Math.PI) * 0.38 + 0.42, side * (w * 0.46));
      post.castShadow = true;
      g.add(post);
    }
  }
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  if (scene) scene.add(g);
  return { group: g };
}

// Modern Matte-Clay City Building / Shop (for urban/modern stories like Noctria!)
export function addCityBuilding(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const w = opts.width ?? 2.8, h = opts.height ?? 4.6, d = opts.depth ?? 2.4;
  const wallM = opts.wallMat || mats?.concrete || makeMatteMat('#c8c5be', '#dad7d0', '#9f9c96', 22);
  const trimM = opts.trimMat || mats?.darkStone || makeMatteMat('#6d6973', '#84808c', '#4e4b54', 16);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM);
  body.position.y = h * 0.5; body.castShadow = true; body.receiveShadow = true;
  const roofLip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.18, d + 0.16), trimM);
  roofLip.position.y = h + 0.09; roofLip.castShadow = true; roofLip.receiveShadow = true;
  g.add(body, roofLip);

  const winMat = new THREE.MeshStandardMaterial({
    color: opts.windowColor || '#ffefc4',
    emissive: opts.windowEmissive || '#ffba5c',
    emissiveIntensity: opts.lit === false ? 0.15 : 1.45,
    roughness: 0.35
  });
  const cols = Math.max(2, Math.floor(w / 0.85));
  const rows = Math.max(2, Math.floor((h - 0.9) / 1.05));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = ((c + 0.5) / cols - 0.5) * (w - 0.5);
      const wy = 1.25 + r * 0.98;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.07), winMat);
      win.position.set(wx, wy, d * 0.5 + 0.01);
      g.add(win);
    }
  }
  if (opts.awningColor) {
    const awn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.14, 0.55), makeMatteMat(opts.awningColor, opts.awningColor, '#443333', 41));
    awn.position.set(0, 0.96, d * 0.5 + 0.25); awn.rotation.x = 0.24; awn.castShadow = true;
    g.add(awn);
  }
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  if (scene) scene.add(g);
  return { group: g, winMat };
}

// Modern Curved Urban Street Lamp (zero pole self-shadow!)
export function addStreetLamp(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const metalM = mats?.darkStone || makeMatteMat('#555b6b', '#6d7488', '#3c404d', 34);
  const h = opts.height ?? 3.4;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, h, 8), metalM);
  pole.position.y = h * 0.5; pole.castShadow = false;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.07), metalM);
  arm.position.set(0.38, h - 0.08, 0); arm.castShadow = false;
  const bulbCol = opts.color || '#ffd58e';
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshStandardMaterial({ color: '#fff8e2', emissive: bulbCol, emissiveIntensity: 2.2, roughness: 0.25 }));
  bulb.position.set(0.76, h - 0.18, 0);
  const light = new THREE.PointLight(bulbCol, opts.intensity ?? 4.8, opts.distance ?? 10.5, 1.5);
  light.position.set(0.76, h - 0.32, 0);
  if (opts.castShadow) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.radius = 6.0;
    if ('intensity' in light.shadow) light.shadow.intensity = 0.45;
  }
  const halo = addGlowSprite(g, bulbCol, 1.65, 0.58);
  halo.position.set(0.76, h - 0.22, 0.04);
  g.add(pole, arm, bulb, light);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  if (scene) scene.add(g);
  return {
    group: g, light, halo,
    update(t, mult = 1.0) {
      const flick = opts.flicker ? (0.85 + 0.15 * Math.sin(t * 23 + x)) : 1.0;
      light.intensity = (opts.intensity ?? 4.8) * mult * flick;
      halo.material.opacity = Math.min(0.88, 0.42 * mult * flick);
    }
  };
}

// Adorable Matte-Clay Miniature Car
export function addMiniCar(scene, x, z, opts = {}) {
  const g = new THREE.Group();
  const bodyM = makeMatteMat(opts.color || '#d16b5a', '#e68370', '#9c4a3d', 52);
  const glassM = new THREE.MeshStandardMaterial({ color: '#9ab9d4', roughness: 0.25, metalness: 0.1 });
  const tireM = makeMatteMat('#35353d', '#4b4b56', '#222228', 53);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.46, 0.92), bodyM);
  lower.position.y = 0.36; lower.castShadow = true; lower.receiveShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.40, 0.80), bodyM);
  cabin.position.set(-0.08, 0.74, 0); cabin.castShadow = true;
  const wind = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.28, 0.74), glassM);
  wind.position.set(-0.08, 0.75, 0);
  g.add(lower, cabin, wind);
  for (const wx of [-0.52, 0.52]) {
    for (const wz of [-0.46, 0.46]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12), tireM);
      wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.18, wz);
      g.add(wheel);
    }
  }
  if (opts.headlights !== false) {
    const hlMat = new THREE.MeshStandardMaterial({ color: '#fff8d4', emissive: '#ffdf88', emissiveIntensity: 2.0 });
    for (const wz of [-0.28, 0.28]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), hlMat);
      hl.position.set(0.88, 0.38, wz); g.add(hl);
    }
  }
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  if (scene) scene.add(g);
  return { group: g };
}

// Cozy Cutaway Interior Diorama Box (for indoor bedroom/office/tavern/study scenes!)
export function addInteriorRoom(scene, mats, opts = {}) {
  const g = new THREE.Group();
  const w = opts.width ?? 8.0, h = opts.height ?? 4.2, d = opts.depth ?? 6.5;
  const floorM = opts.floorMat || mats?.wood || makeMatteMat('#946848', '#ad7e5a', '#6b4930', 61, { streaks: true });
  const wallM = opts.wallMat || mats?.plaster || makeMatteMat('#e8dcc4', '#f7edd8', '#cbbda4', 62);
  const rugM = makeMatteMat(opts.rugColor || '#b85c52', '#cf7366', '#8a3e38', 63);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), floorM);
  floor.position.y = -0.12; floor.receiveShadow = true;
  const backW = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.22), wallM);
  backW.position.set(0, h * 0.5, -d * 0.5); backW.receiveShadow = true; backW.castShadow = true;
  const leftW = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, d), wallM);
  leftW.position.set(-w * 0.5, h * 0.5, 0); leftW.receiveShadow = true; leftW.castShadow = true;
  const rug = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.03, d * 0.48), rugM);
  rug.position.set(0, 0.015, 0.2); rug.receiveShadow = true;

  // Glowing window frame on back wall
  const winGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.55),
    new THREE.MeshStandardMaterial({ color: opts.windowColor || '#ffe8ba', emissive: opts.windowColor || '#ffcb78', emissiveIntensity: 1.55, roughness: 0.3 })
  );
  winGlow.position.set(1.2, 2.25, -d * 0.5 + 0.13);
  const lamp = new THREE.PointLight('#ffbd68', opts.lampIntensity ?? 4.2, 9.5, 1.5);
  lamp.position.set(-1.6, 2.5, -0.5);
  g.add(floor, backW, leftW, rug, winGlow, lamp);
  g.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  if (scene) scene.add(g);
  return { group: g, lamp, winGlow };
}
