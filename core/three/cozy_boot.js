/**
 * Shared Cozy Painted Diorama Studio Runtime Shell (/core/three/cozy_boot.js)
 * Eliminates ~160 lines of boilerplate per film while enforcing:
 *  - Cutout-safe GTAO + HD-2D tilt-shift + Ghibli split-toning + warm halation (makeCozyPost)
 *  - 7-Mood Two-Temperature Lighting Rig (createMoodRig) + Soft PCF Shadows + Organic Dappled Light
 *  - Deterministic StageLayout anti-overlap & window.SCENE_AUDIT
 *  - Smooth shot-switch transitions (never fades from black on frame 0!)
 *  - Live `isSpeaking(t)` helper for Chibi Lip-Sync + Warm Storybook Thai Kinetic Captions
 */
import * as THREE from 'three';
import { clamp, drawKineticCaption, drawSafeSubtitle } from '/core/lib.js';
import { createStageLayout } from '/core/three/scene_craft.js';

export function resolveMoodFromShot(shot, fallback = 'day') {
  const m = String(shot?.mood || '').toLowerCase();
  const v = String(shot?.visual || '').toLowerCase();
  const s = `${m} ${v}`;
  if (/storm|rain|thunder|พายุ|ฝนตก/.test(s)) return 'storm';
  if (/interior|indoor|room|tavern|office|bedroom|ในห้อง|ออฟฟิศ|ห้องนอน|ร้านกาแฟ/.test(s)) return 'interior';
  if (/mist|fog|หมอก/.test(s)) return 'mist';
  if (/night|midnight|moon|dark|มืด|กลางคืน|เที่ยงคืน|ราตรี/.test(s)) return 'night';
  if (/dawn|sunrise|morning|รุ่งอรุณ|เช้าตรู่/.test(s)) return 'dawn';
  if (/dusk|sunset|twilight|evening|ยามเย็น|สนธยา|อาทิตย์ตก/.test(s)) return 'dusk';
  return fallback;
}

export async function bootCozy({
  makeCozyPost,
  createMoodRig,
  timelineUrl = './timeline.json',
  ratio = '16:9',
  captions = true,
  captionStyle = 'kinetic',
  ssaa = 1.5,
  fov = 34,
  near = 0.2,
  far = 140,
  ao = true,
  tiltAmt = 8.2,
  grainAmt = 0.015,
  defaultMood = 'day',
  transitionDur = 0.16,
  buildScenes,
  drawOverlay = null,
  events = [],
}) {
  const TL = await fetch(timelineUrl).then(r => r.json());
  const shots = Array.isArray(TL.shots) ? TL.shots : [];
  const totalDur = Number(TL.totalDuration) || (shots.length ? shots[shots.length - 1].end : 10);

  const W = Math.max(320, Math.round(window.innerWidth || 1920));
  const H = Math.max(320, Math.round(window.innerHeight || 1080));

  document.documentElement.style.cssText = 'margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#16141d';
  document.body.style.cssText = 'margin:0;padding:0;width:100%;height:100%;overflow:hidden;position:relative;background:#16141d';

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
  camera.position.set(0, 4.4, 10.5);
  camera.lookAt(0, 1.1, 0);
  window.__LEMO_SCENE = scene;
  window.__LEMO_CAMERA = camera;

  const post = makeCozyPost(renderer, scene, camera, W, H, {
    ssaa: Math.min(2, Math.max(1, ssaa)),
    ao,
    tiltAmt,
    grainAmt,
  });
  const moodRig = createMoodRig(scene, renderer, post);
  const layout = createStageLayout({ minActorGap: 1.15, minPropGap: 0.65 });
  layout.attachGlobalAudit(camera);

  let activeMood = '';
  let activePreset = moodRig.apply(defaultMood);
  activeMood = defaultMood;

  function applyMood(moodName) {
    const key = moodName || defaultMood;
    if (key !== activeMood) {
      activeMood = key;
      activePreset = moodRig.apply(key);
    }
    return activePreset;
  }

  const built = await buildScenes({
    THREE, scene, camera, renderer, post, moodRig, applyMood, layout, TL, shots, W, H,
  });

  const sceneMap = built?.scenes || {};
  const sceneEntries = Object.values(sceneMap);
  for (const sc of sceneEntries) {
    if (sc?.group && !sc.group.parent) scene.add(sc.group);
    if (sc?.group) sc.group.visible = false;
  }

  function shotAt(t) {
    if (!shots.length) return { shot: null, idx: 0, localT: t, frac: 0 };
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (t < sh.end || i === shots.length - 1) {
        const localT = clamp(t - sh.start, 0, Math.max(0.01, sh.seconds || (sh.end - sh.start)));
        const frac = clamp(localT / Math.max(0.01, sh.seconds || (sh.end - sh.start)), 0, 1);
        return { shot: sh, idx: i, localT, frac };
      }
    }
    return { shot: shots[shots.length - 1], idx: shots.length - 1, localT: 0, frac: 1 };
  }

  const evList = Array.isArray(built?.events) ? built.events : (Array.isArray(events) ? events : []);
  if (!evList.length && shots.length > 1) {
    for (let i = 1; i < shots.length; i++) {
      evList.push({ t: Number(shots[i].start) || 0, type: 'whoosh', gain: 0.20, autoTransition: true });
    }
  }
  window.DUR = totalDur;
  window.EV = evList;

  let activeTexts = [];
  window.TEXTS = () => activeTexts;

  const focusVec = new THREE.Vector3();

  window.render = function render(rawT) {
    const t = clamp(Number(rawT) || 0, 0, totalDur);
    const { shot, idx, localT, frac } = shotAt(t);

    // Determine speaking state for live Chibi lip-sync!
    const speaking = Boolean(
      shot && Number.isFinite(shot.voiceStart) && Number.isFinite(shot.voiceEnd) &&
      t >= shot.voiceStart && t <= shot.voiceEnd
    );

    const key = typeof built?.sceneForShot === 'function'
      ? built.sceneForShot(shot, idx)
      : (Object.keys(sceneMap)[idx % Math.max(1, Object.keys(sceneMap).length)] || '');
    const activeSc = sceneMap[key] || sceneEntries[0] || null;
    for (const sc of sceneEntries) {
      if (sc?.group) sc.group.visible = (sc === activeSc);
    }

    const desiredMood = activeSc?.mood || resolveMoodFromShot(shot, defaultMood);
    const preset = applyMood(desiredMood);
    if (moodRig.dappled?.userData?.update) moodRig.dappled.userData.update(t);

    // Smooth non-black transition curtain ONLY between scenes (frame 0 is ALWAYS 100% crisp!)
    if (post.setTransition) {
      let trans = 0;
      if (idx > 0 && localT < transitionDur) {
        trans = (1 - localT / transitionDur) * 0.65;
      } else if (idx < shots.length - 1 && shot && (shot.end - t) < transitionDur * 0.7) {
        trans = (1 - (shot.end - t) / (transitionDur * 0.7)) * 0.55;
      }
      const transHex = (desiredMood === 'night' || desiredMood === 'storm' || desiredMood === 'interior') ? '#151220' : '#f2e4ce';
      post.setTransition(trans, transHex);
    }

    let focusTarget = null;
    if (typeof activeSc?.update === 'function') {
      const res = activeSc.update({
        t, shot, idx, localT, frac, speaking, preset, mood: desiredMood,
        camera, post, layout, THREE, W, H,
      });
      if (res?.focusTarget) focusTarget = res.focusTarget;
    }

    // Subtle organic breathing on camera so holds feel alive
    camera.position.y += Math.sin(t * 1.15) * 0.018;
    camera.position.x += Math.cos(t * 0.85) * 0.015;
    camera.updateMatrixWorld();

    if (focusTarget) {
      if (focusTarget.isVector3) focusVec.copy(focusTarget);
      else if (Array.isArray(focusTarget)) focusVec.set(focusTarget[0], focusTarget[1], focusTarget[2]);
      else focusVec.set(focusTarget.x ?? 0, focusTarget.y ?? 1.1, focusTarget.z ?? 0);
      post.focusOn(focusVec);
    }

    post.composer.render();

    // 2D Overlay: warm storybook captions + optional title/emote overlays
    ovCtx.clearRect(0, 0, W, H);
    activeTexts = [];
    if (typeof drawOverlay === 'function') {
      const extra = drawOverlay(ovCtx, { t, shot, idx, localT, frac, speaking, W, H, ratio });
      if (Array.isArray(extra)) activeTexts.push(...extra);
    }

    if (captions && shot?.voice) {
      if (captionStyle === 'kinetic') {
        drawKineticCaption(ovCtx, shot, t, {
          width: W,
          height: H,
          ratio,
          bg: 'rgba(35, 29, 37, 0.84)',
          color: '#fff8ec',
          pastColor: '#e7dac6',
          highlightBg: '#f6c462',
          highlightColor: '#261e1d',
        });
      } else {
        drawSafeSubtitle(ovCtx, shot.voice, {
          width: W,
          height: H,
          ratio,
          bg: 'rgba(35, 29, 37, 0.84)',
          color: '#fff8ec',
        });
      }
    }
  };

  if (document.fonts?.ready) await document.fonts.ready;
  window.render(0);
  window.READY = true;
}
