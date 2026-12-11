/**
 * Shared HD-2D / Three.js Studio Runtime Helper (/core/three/hd2d_boot.js)
 * Eliminates repeated renderer/post/timeline/caption/window-hook boilerplate in generated films
 * while keeping full creative freedom inside bespoke art.js and scenes.js modules.
 */
import * as THREE from 'three';
import { clamp, drawKineticCaption, drawSafeSubtitle } from '/core/lib.js';

export async function bootHd2d({
  makePost,
  timelineUrl = './timeline.json',
  ratio = '16:9',
  captions = true,
  captionStyle = 'kinetic',
  ssaa = 1,
  fov = 34,
  near = 0.2,
  far = 420,
  bloom = {},
  dof = {},
  vig = {},
  buildScenes,
  drawOverlay = null,
  events = [],
}) {
  const TL = await fetch(timelineUrl).then(r => r.json());
  const shots = Array.isArray(TL.shots) ? TL.shots : [];
  const totalDur = Number(TL.totalDuration) || (shots.length ? shots[shots.length - 1].end : 10);

  const W = Math.max(320, Math.round(window.innerWidth || 1920));
  const H = Math.max(320, Math.round(window.innerHeight || 1080));

  document.documentElement.style.cssText = 'margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#05070d';
  document.body.style.cssText = 'margin:0;padding:0;width:100%;height:100%;overflow:hidden;position:relative;background:#05070d';

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const ov = document.createElement('canvas');
  ov.id = 'ov';
  ov.width = W;
  ov.height = H;
  ov.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
  document.body.appendChild(ov);
  const ovCtx = ov.getContext('2d');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, W / H, near, far);
  camera.position.set(0, 6.5, 16);
  camera.lookAt(0, 1.5, 0);
  window.__LEMO_SCENE = scene;
  window.__LEMO_CAMERA = camera;

  const post = makePost(renderer, scene, camera, W, H, { ssaa: Math.min(2, Math.max(1, ssaa)) });
  // Safe anti-whiteout filmic bloom & tilt-shift defaults (can be overridden per scene)
  post.dof.focus = dof.focus ?? 18;
  post.dof.aper = dof.aper ?? 4.5;
  post.dof.tiltAmt = dof.tiltAmt ?? 14;
  post.dof.tiltC = dof.tiltC ?? 0.48;
  post.dof.tiltW = dof.tiltW ?? 0.09;
  post.dof.tiltF = dof.tiltF ?? 0.28;
  post.dof.maxCoc = dof.maxCoc ?? 20;
  post.bloom.strength = clamp(bloom.strength ?? 0.30, 0, 0.50);
  post.bloom.radius = bloom.radius ?? 0.45;
  post.bloom.threshold = Math.max(1.25, bloom.threshold ?? 1.38);
  post.vig.uniforms.amt.value = vig.amt ?? 0.48;

  const built = await buildScenes({ THREE, scene, camera, renderer, post, TL, shots, W, H });
  const sceneMap = built?.scenes || {};
  const sceneEntries = Object.values(sceneMap);
  for (const sc of sceneEntries) {
    if (sc?.group && !sc.group.parent) scene.add(sc.group);
    if (sc?.group) sc.group.visible = false;
  }

  function findShot(t) {
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (t >= sh.start && (t < sh.end || i === shots.length - 1)) {
        return { shot: sh, idx: i };
      }
    }
    return shots.length ? { shot: shots[0], idx: 0 } : { shot: null, idx: 0 };
  }

  let lastTexts = [];

  function renderFrame(rawT) {
    const t = clamp(Number(rawT) || 0, 0, totalDur);
    const { shot, idx } = findShot(t);
    const localT = shot ? Math.max(0, t - shot.start) : t;
    const dur = shot ? Math.max(0.1, shot.end - shot.start) : Math.max(0.1, totalDur);
    const frac = clamp(localT / dur, 0, 1);

    if (typeof built?.render === 'function') {
      built.render({ t, shot, idx, localT, frac, scene, camera, post, renderer, TL, W, H });
    } else if (typeof built?.selectScene === 'function') {
      const activeKey = built.selectScene(shot, idx);
      for (const [k, sc] of Object.entries(sceneMap)) {
        if (sc?.group) sc.group.visible = (k === activeKey);
      }
      const active = sceneMap[activeKey];
      if (active?.update) active.update({ t, shot, idx, localT, frac, camera, post, scene, W, H });
    }

    // Clamp bloom strength gently at render time so character faces never clip to pure white
    if (post.bloom.strength > 0.52) post.bloom.strength = 0.52;
    if (post.bloom.threshold < 1.15) post.bloom.threshold = 1.15;

    post.composer.render();

    ovCtx.clearRect(0, 0, W, H);
    const texts = [];
    if (typeof drawOverlay === 'function') {
      const extra = drawOverlay(ovCtx, { t, shot, idx, localT, frac, W, H, TL });
      if (Array.isArray(extra)) texts.push(...extra.filter(Boolean));
    }
    if (captions && shot && shot.voice) {
      const box = captionStyle === 'clean'
        ? (t >= (shot.voiceStart ?? shot.start) - 0.04 && t <= Math.min(shot.end - 0.08, (shot.voiceEnd ?? shot.end) + 0.30)
            ? drawSafeSubtitle(ovCtx, shot.voice, { width: W, height: H, ratio })
            : null)
        : drawKineticCaption(ovCtx, shot, t, { width: W, height: H, ratio });
      if (box) texts.push(box);
    }
    lastTexts = texts;
  }

  await document.fonts.ready;

  const autoEvents = Array.isArray(built?.events) && built.events.length
    ? built.events
    : (events.length ? events : shots.slice(1).map(sh => ({ t: Math.max(0, Number(sh.start) - 0.06), type: 'whoosh', gain: 0.22, autoTransition: true })));

  window.DUR = totalDur;
  window.EV = autoEvents;
  window.TEXTS = t => {
    if (typeof t === 'number') renderFrame(t);
    return lastTexts;
  };
  window.render = renderFrame;

  renderFrame(0);
  window.READY = true;
  return { TL, shots, renderer, scene, camera, post, ov, ovCtx, renderFrame };
}
