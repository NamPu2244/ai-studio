/**
 * Shared 3D Scene Craft Toolkit for Lemo Studio & Personal Styles:
 *  1) configureSoftShadows(renderer, keyLight, opts) — True Gaussian soft penumbra (VSMShadowMap) + wide frustum (ZERO sharp shadow cutoff lines!)
 *  2) addDappledLightOverlay(scene, opts) — Organic foliage/cloud shadow breakup on ground (no rigid straight-line shadows)
 *  3) createFeatheredLightShafts(scene, shafts) — View-angle Fresnel + ground-proximity fade + wispy noise volumetric shafts (ZERO hard beam planes!)
 *  4) createStageLayout(opts) — Deterministic 3D spatial collision guard + camera sightline corridor + window.SCENE_AUDIT hook
 */
import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Configure true soft-penumbra shadows with wide frustum so shadows NEVER show
 * hard polygon edges or cut off in a sharp straight line across the ground.
 */
export function configureSoftShadows(renderer, keyLight, opts = {}) {
  // PCFShadowMap honors shadow.radius on BOTH DirectionalLight & PointLight AND stays 100% compatible
  // with alphaTest RGBADepthPacking customDepthMaterial on 2D cutout standees & pixel sprites (zero VSM bleeding!).
  const mode = opts.mode || 'pcf';
  const extent = opts.extent ?? 20;
  const mapSize = opts.mapSize ?? 2048;
  const radius = opts.radius ?? 5.2;
  const blurSamples = opts.blurSamples ?? 14;

  if (renderer) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = mode === 'vsm' ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  }
  if (keyLight) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(mapSize, mapSize);
    keyLight.shadow.camera.near = opts.near ?? 0.5;
    keyLight.shadow.camera.far = opts.far ?? 56;
    keyLight.shadow.camera.left = -extent;
    keyLight.shadow.camera.right = extent;
    keyLight.shadow.camera.top = extent;
    keyLight.shadow.camera.bottom = -extent;
    keyLight.shadow.bias = opts.bias ?? (mode === 'vsm' ? -0.00025 : -0.00045);
    keyLight.shadow.normalBias = opts.normalBias ?? 0.032;
    keyLight.shadow.radius = radius;
    if ('intensity' in keyLight.shadow && opts.shadowIntensity !== undefined) {
      keyLight.shadow.intensity = opts.shadowIntensity;
    }
    if ('blurSamples' in keyLight.shadow) keyLight.shadow.blurSamples = blurSamples;
    keyLight.shadow.camera.updateProjectionMatrix();
  }
}

/**
 * Organic dappled foliage / cloud shadow overlay on the ground so outdoor
 * sunlight & moonlight feel natural instead of a flat geometric gradient.
 */
export function addDappledLightOverlay(scene, opts = {}) {
  const size = opts.size ?? 34;
  const seed = opts.seed ?? 42;
  const opacity = opts.opacity ?? 0.16;
  const color = opts.color ?? '#221c38';
  const r = mulberry32(seed);

  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);

  // Soft overlapping organic canopy/cloud shadow patches (no straight grid edges!)
  for (let i = 0; i < 65; i++) {
    const cx = r() * 512;
    const cy = r() * 512;
    const rx = 26 + r() * 72;
    const ry = 20 + r() * 58;
    const a = 0.08 + r() * 0.16;
    // Tile-wrap around edges for seamless scrolling
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const px = cx + ox, py = cy + oy;
        if (px + rx < 0 || px - rx > 512 || py + ry < 0 || py - ry > 512) continue;
        const grad = g.createRadialGradient(px, py, rx * 0.12, px, py, Math.max(rx, ry));
        grad.addColorStop(0.0, `rgba(255,255,255,${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(255,255,255,${(a * 0.45).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(255,255,255,0)');
        g.save();
        g.translate(px, py);
        g.rotate(r() * Math.PI);
        g.scale(1, ry / rx);
        g.translate(-px, -py);
        g.fillStyle = grad;
        g.beginPath();
        g.arc(px, py, rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  // Radial outer mask so the overlay plane edge itself is 100% invisible
  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(256, 256, 90, 256, 256, 250);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.65, 'rgba(255,255,255,0.75)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;

  const mat = new THREE.MeshBasicMaterial({
    color,
    alphaMap: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(opts.x ?? 0, opts.y ?? 0.008, opts.z ?? 0);
  mesh.userData.isCutout = true; // Skip GTAO pass
  mesh.userData.baseOpacity = opacity;
  mesh.userData.update = t => {
    mesh.position.x = (opts.x ?? 0) + Math.sin(t * 0.22) * 0.28;
    mesh.position.z = (opts.z ?? 0) + Math.cos(t * 0.17) * 0.22;
  };
  if (scene) scene.add(mesh);
  return mesh;
}

/**
 * Feathered Volumetric Light Shafts (GLSL ShaderMaterial on open tapered cones):
 *  - View-angle Fresnel edge softening (zero sharp borders from any camera angle)
 *  - Ground-proximity smooth fade (dissolves cleanly BEFORE touching y=0 -> ZERO hard floor line!)
 *  - Subtle multi-frequency dust/mist breakup
 */
export function createFeatheredLightShafts(scene, shafts = []) {
  const meshes = [];
  for (const s of shafts) {
    const h = s.height ?? 10.0;
    const rTop = s.rTop ?? (s.width ? s.width * 0.22 : 0.45);
    const rBot = s.rBot ?? (s.width ? s.width * 0.56 : 1.55);
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, 28, 8, true);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(s.color || '#fff0c4') },
        uOpacity: { value: s.opacity ?? 0.12 },
        uTime: { value: 0 },
        uGroundY: { value: s.groundY ?? 0.0 },
        uSeed: { value: (s.x || 0) * 1.37 + (s.z || 0) * 2.11 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        uniform float uGroundY;
        uniform float uSeed;
        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Smooth view-angle Fresnel falloff -> edges dissolve organically
          float ndv = abs(dot(normalize(vNormalW), V));
          float edge = pow(max(ndv, 0.0), 2.35);
          // Soft longitudinal fade at both top and bottom of cone
          float topFade = smoothstep(1.0, 0.72, vUv.y);
          float botFade = smoothstep(0.0, 0.34, vUv.y);
          // Ground-proximity fade so shaft NEVER draws a hard line where it intersects the floor
          float floorFade = smoothstep(uGroundY + 0.15, uGroundY + 1.45, vWorldPos.y);
          // Gentle wispy atmospheric dust breakup
          float mist = 0.78 + 0.22 * sin(vUv.x * 18.8495 + uTime * 0.25 + uSeed) * sin(vUv.y * 9.0 - uTime * 0.18 + uSeed * 0.7);
          float alpha = uOpacity * edge * topFade * botFade * floorFade * mist;
          if (alpha < 0.001) discard;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
    });
    // Drop-in MeshBasicMaterial compatibility so callers can mutate sh.material.color / sh.material.opacity directly
    mat.color = mat.uniforms.uColor.value;
    Object.defineProperty(mat, 'opacity', {
      get() { return mat.uniforms.uOpacity.value; },
      set(v) { mat.uniforms.uOpacity.value = Number(v) || 0; },
      configurable: true,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s.x || 0, s.y ?? 4.2, s.z ?? -1.5);
    m.rotation.z = s.tilt ?? -0.38;
    m.rotation.y = s.yaw ?? 0.10;
    m.userData.isCutout = true;
    m.userData.baseOpacity = s.opacity ?? 0.12;
    m.userData.setOpacity = val => { mat.uniforms.uOpacity.value = val; };
    m.userData.setColor = col => { mat.uniforms.uColor.value.set(col); };
    m.userData.update = t => {
      mat.uniforms.uTime.value = t;
    };
    if (scene) scene.add(m);
    meshes.push(m);
  }
  return meshes;
}

/**
 * Deterministic 3D Spatial Anti-Overlap & Camera Sightline Layout Guard.
 * Tracks footprints (x, z, radius) for actors and solid props, automatically nudging
 * colliding objects apart and keeping the camera-to-hero sightline corridor clear.
 */
export function createStageLayout(opts = {}) {
  const minActorGap = opts.minActorGap ?? 1.10;
  const minPropGap = opts.minPropGap ?? 0.55;
  const items = [];       // { id, kind: 'actor'|'prop', x, z, radius, y, height, obj, solid }
  const corridors = [];   // { camX, camZ, tgtX, tgtZ, halfWidth, label }

  function distToSegment2D(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) return { dist: Math.hypot(px - ax, pz - az), t: 0 };
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    const cx = ax + abx * t, cz = az + abz * t;
    return { dist: Math.hypot(px - cx, pz - cz), t };
  }

  function hasConflict(x, z, radius, kind, ignoreId = '') {
    for (const it of items) {
      if (it.id === ignoreId || it.solid === false) continue;
      const extraGap = (kind === 'actor' && it.kind === 'actor')
        ? minActorGap * 0.45
        : (kind === 'actor' || it.kind === 'actor')
          ? minPropGap * 0.65
          : minPropGap * 0.30;
      const minD = radius + it.radius + extraGap;
      if (Math.hypot(x - it.x, z - it.z) < minD) return true;
    }
    if (kind === 'prop') {
      for (const cor of corridors) {
        const { dist, t } = distToSegment2D(x, z, cor.camX, cor.camZ, cor.tgtX, cor.tgtZ);
        // Only block the foreground cone between camera (t=0) and just in front of target (t=0.92)
        if (t > 0.05 && t < 0.92 && dist < cor.halfWidth + radius) return true;
      }
    }
    return false;
  }

  function resolvePosition(x, z, radius, kind, ignoreId = '') {
    if (!hasConflict(x, z, radius, kind, ignoreId)) {
      return { x, z, nudged: false };
    }
    // Deterministic golden-angle spiral search for nearest clean slot
    const golden = 2.399963229728653;
    for (let step = 1; step <= 48; step++) {
      const r = 0.35 + step * 0.24;
      const ang = step * golden;
      const cx = x + Math.cos(ang) * r;
      const cz = z + Math.sin(ang) * r;
      if (!hasConflict(cx, cz, radius, kind, ignoreId)) {
        return { x: Math.round(cx * 1000) / 1000, z: Math.round(cz * 1000) / 1000, nudged: true };
      }
    }
    return { x, z, nudged: false };
  }

  function reserveSightline(camPos, targetPos, halfWidth = 1.05, label = 'hero') {
    const cx = Array.isArray(camPos) ? camPos[0] : (camPos?.x ?? 0);
    const cz = Array.isArray(camPos) ? camPos[2] : (camPos?.z ?? 8);
    const tx = Array.isArray(targetPos) ? targetPos[0] : (targetPos?.x ?? 0);
    const tz = Array.isArray(targetPos) ? targetPos[2] : (targetPos?.z ?? 0);
    corridors.push({ camX: cx, camZ: cz, tgtX: tx, tgtZ: tz, halfWidth, label });
  }

  function place(kind, id, x, z, radius, extra = {}) {
    const solid = extra.solid !== false;
    const pos = solid ? resolvePosition(x, z, radius, kind, id) : { x, z, nudged: false };
    const existingIdx = items.findIndex(it => it.id === id);
    const entry = {
      id,
      kind,
      x: pos.x,
      z: pos.z,
      y: extra.y ?? 0,
      radius,
      height: extra.height ?? (kind === 'actor' ? 1.6 : 2.2),
      solid,
      obj: extra.obj || null,
    };
    if (existingIdx >= 0) items[existingIdx] = entry;
    else items.push(entry);
    if (entry.obj?.position) {
      entry.obj.position.x = pos.x;
      entry.obj.position.z = pos.z;
    }
    return { ...pos, radius, entry };
  }

  function placeActor(id, x, z, radius = 0.52, extra = {}) {
    return place('actor', id, x, z, radius, extra);
  }

  function placeProp(id, x, z, radius = 0.80, extra = {}) {
    return place('prop', id, x, z, radius, extra);
  }

  function syncFromObjects() {
    for (const it of items) {
      if (it.obj?.position) {
        it.x = it.obj.position.x;
        it.z = it.obj.position.z;
        it.y = it.obj.position.y;
      }
    }
  }

  function audit(camera = null) {
    syncFromObjects();
    const visibleItems = items.filter(it => !it.obj || it.obj.visible !== false);
    const overlaps = [];
    const sightlineBlocked = [];

    for (let i = 0; i < visibleItems.length; i++) {
      const a = visibleItems[i];
      if (!a.solid) continue;
      for (let j = i + 1; j < visibleItems.length; j++) {
        const b = visibleItems[j];
        if (!b.solid) continue;
        if (a.kind === 'prop' && b.kind === 'prop') continue; // Props like forest clusters can gently touch
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        const minD = (a.radius + b.radius) * 0.82;
        if (d < minD) {
          overlaps.push({
            a: a.id,
            b: b.id,
            kind: `${a.kind}-${b.kind}`,
            dist: Math.round(d * 100) / 100,
            minDist: Math.round(minD * 100) / 100,
            pos: [Math.round(a.x * 100) / 100, Math.round(a.z * 100) / 100],
          });
        }
      }
    }

    if (camera?.position) {
      const actors = visibleItems.filter(it => it.kind === 'actor');
      const props = visibleItems.filter(it => it.kind === 'prop' && it.solid && it.height >= 1.2);
      for (const act of actors) {
        for (const pr of props) {
          const { dist, t } = distToSegment2D(pr.x, pr.z, camera.position.x, camera.position.z, act.x, act.z);
          if (t > 0.08 && t < 0.88 && dist < pr.radius * 0.72 + 0.25) {
            sightlineBlocked.push({
              prop: pr.id,
              actor: act.id,
              dist: Math.round(dist * 100) / 100,
              propPos: [Math.round(pr.x * 100) / 100, Math.round(pr.z * 100) / 100],
            });
          }
        }
      }
    }
    return { overlaps, sightlineBlocked, count: visibleItems.length };
  }

  function attachGlobalAudit(camera) {
    if (typeof window !== 'undefined') {
      window.SCENE_AUDIT = () => audit(camera);
    }
  }

  return {
    items,
    corridors,
    reserveSightline,
    placeActor,
    placeProp,
    resolvePosition,
    audit,
    attachGlobalAudit,
  };
}
