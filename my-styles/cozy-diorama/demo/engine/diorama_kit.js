// Cozy Painted Diorama — 3D matte clay/wood materials, HD-2D-grade two-temperature lighting rigs,
// shadow-casting practical lanterns, volumetric billboard light shafts & sculpted storybook props.
import * as THREE from 'three';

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

export function makeMatteMat(baseHex, accentHex, darkHex, seed = 1, opts = {}) {
  return new THREE.MeshStandardMaterial({
    map: makePaintedTex(baseHex, accentHex, darkHex, seed, Boolean(opts.streaks)),
    roughness: opts.roughness ?? 0.93,
    metalness: 0.0
  });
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

// Soft camera-facing volumetric light shaft plane (smooth Gaussian bell falloff -> ZERO harsh borders!)
let _shaftTex = null;
function getShaftTex() {
  if (_shaftTex) return _shaftTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 512);
  const d = img.data;
  for (let y = 0; y < 512; y++) {
    const v = y / 511;
    // Soft fade in at top, gentle fade out toward ground
    const vy = Math.pow(Math.sin(Math.min(1, v * 1.15) * Math.PI), 1.45) * (1.0 - v * 0.45);
    for (let x = 0; x < 256; x++) {
      const u = x / 255;
      const vx = Math.pow(Math.sin(u * Math.PI), 3.0);
      const a = Math.max(0, Math.min(255, Math.round(vx * vy * 255)));
      const idx = (y * 256 + x) * 4;
      d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255; d[idx + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  _shaftTex = new THREE.CanvasTexture(c);
  return _shaftTex;
}

export function addLightShafts(scene, shafts = []) {
  const meshes = [];
  for (const s of shafts) {
    const mat = new THREE.MeshBasicMaterial({
      color: s.color || '#fff0c4',
      alphaMap: getShaftTex(),
      transparent: true,
      opacity: s.opacity ?? 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.width || 2.8, s.height || 9.5), mat);
    m.position.set(s.x || 0, s.y ?? 3.6, s.z ?? -1.5);
    m.rotation.z = s.tilt ?? -0.42;
    m.rotation.y = s.yaw ?? 0.12;
    m.userData.isCutout = true;
    m.userData.baseOpacity = mat.opacity;
    scene.add(m);
    meshes.push(m);
  }
  return meshes;
}

// HD-2D-grade Two-Temperature Mood Rig ('day' | 'dusk' | 'night')
export const MOOD_PRESETS = {
  day: {
    skyStops: [[0.0, '#5a89ab'], [0.30, '#92b7c7'], [0.54, '#e3d3c0'], [0.72, '#f8ddba'], [1.0, '#dcbe9f']],
    bg: '#dce6ea',
    fogColor: '#e4d3be',
    fogDensity: 0.030,
    hemiSky: '#e0ecfa',
    hemiGround: '#635b82',
    hemiIntensity: 0.72,
    keyColor: '#ffdda0',
    keyIntensity: 2.95,
    keyPos: [8.8, 6.8, 4.2],
    rimColor: '#98bce6',
    rimIntensity: 0.68,
    rimPos: [-7.5, 4.2, -5.5],
    frontFillColor: '#ffeed2',
    frontFillIntensity: 0.36,
    exposure: 1.05,
    bloomStrength: 0.24,
    bloomThreshold: 1.15,
    warm: 0.24,
    vignette: 0.28,
    contrast: 0.13,
    sat: 1.09,
    lanternMult: 0.90,
    shaftColor: '#fff1c8',
    shaftOpacity: 0.095
  },
  dusk: {
    skyStops: [[0.0, '#3e4269'], [0.34, '#79678a'], [0.58, '#cf8e7d'], [0.76, '#f4ba8c'], [1.0, '#b57b6c']],
    bg: '#6e5e7a',
    fogColor: '#b3827a',
    fogDensity: 0.036,
    hemiSky: '#e8b6a4',
    hemiGround: '#433e66',
    hemiIntensity: 0.68,
    keyColor: '#ffae6e',
    keyIntensity: 2.55,
    keyPos: [9.5, 4.8, 3.8],
    rimColor: '#8d92d1',
    rimIntensity: 0.80,
    rimPos: [-7.0, 4.5, -5.0],
    frontFillColor: '#ffd4a6',
    frontFillIntensity: 0.42,
    exposure: 1.04,
    bloomStrength: 0.34,
    bloomThreshold: 1.05,
    warm: 0.26,
    vignette: 0.34,
    contrast: 0.14,
    sat: 1.08,
    lanternMult: 1.55,
    shaftColor: '#ffd2a0',
    shaftOpacity: 0.10
  },
  night: {
    skyStops: [[0.0, '#0a1124'], [0.35, '#14213e'], [0.62, '#22375c'], [0.80, '#324b72'], [1.0, '#18253f']],
    bg: '#101b32',
    fogColor: '#1a2a49',
    fogDensity: 0.036,
    hemiSky: '#729cd4',
    hemiGround: '#292347',
    hemiIntensity: 0.64,
    keyColor: '#8ebbf2',
    keyIntensity: 1.28,
    keyPos: [-7.2, 8.2, -4.2],
    rimColor: '#b8d7ff',
    rimIntensity: 0.72,
    rimPos: [6.5, 4.8, -6.0],
    frontFillColor: '#9ebee6',
    frontFillIntensity: 0.40,
    exposure: 1.05,
    bloomStrength: 0.38,
    bloomThreshold: 0.96,
    warm: 0.08,
    vignette: 0.40,
    contrast: 0.16,
    sat: 1.08,
    lanternMult: 2.55,
    shaftColor: '#b5d6ff',
    shaftOpacity: 0.08
  }
};

export function createMoodRig(scene, renderer, post) {
  const skyDome = makeSkyDome(MOOD_PRESETS.day.skyStops);
  scene.add(skyDome);

  const hemi = new THREE.HemisphereLight('#e4eef9', '#6f6488', 0.92);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#ffe0a8', 2.75);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 32;
  const sc = 9.5;
  key.shadow.camera.left = -sc; key.shadow.camera.right = sc;
  key.shadow.camera.top = sc; key.shadow.camera.bottom = -sc;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 4.0;
  scene.add(key);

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
    }
    return p;
  }

  return { skyDome, hemi, key, rim, frontFill, apply };
}

// Shadow-casting practical lantern post (HD-2D signature: every lamp throws real shadows!)
export function addLanternPost(scene, x, z, mats, opts = {}) {
  const g = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  const castLightShadow = opts.castShadow ?? true;

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.36, 8), mats.darkStone);
  base.position.y = 0.18; base.castShadow = true; base.receiveShadow = true;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 2.2, 8), mats.wood);
  pole.position.y = 1.24; pole.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.075, 0.075), mats.wood);
  arm.position.set(-0.26, 2.24, 0); arm.castShadow = true;

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(-0.56, 2.20, 0);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), mats.darkStone);
  chain.position.y = -0.08;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.19, 6), mats.darkStone);
  roof.position.y = -0.22; roof.castShadow = true;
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
    light.shadow.normalBias = 0.03;
    light.shadow.radius = 3.5;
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
  const fMat = opts.mat || mats.foliageDeep;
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
  return { group: g, crown };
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

  g.add(body, roof, chimney, door, winL, winR, spill);
  g.position.set(x, 0, z);
  g.rotation.y = opts.rotY ?? 0;
  g.scale.setScalar(s);
  scene.add(g);
  return { group: g, winMat, spill, halos: [haloL, haloR] };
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
