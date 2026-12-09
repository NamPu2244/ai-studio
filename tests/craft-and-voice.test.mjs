import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createStageLayout } from '../core/three/scene_craft.js';
import { createCanvasLayout } from '../core/lib.js';
import { root } from '../studio/store.mjs';

test('createStageLayout auto-nudges overlapping actors/props and clears camera sightline', () => {
  const layout = createStageLayout({ minActorGap: 1.2, minPropGap: 0.7 });
  const cam = { position: { x: 0, y: 4, z: 10 } };
  layout.reserveSightline(cam.position, { x: 0, z: 0 }, 1.1, 'hero');

  const a1 = layout.placeActor('claus', 0, 0, 0.55);
  assert.equal(a1.nudged, false);

  // Request second actor right on top of Claus -> MUST auto-nudge away!
  const a2 = layout.placeActor('lira', 0.1, 0.05, 0.55);
  assert.equal(a2.nudged, true);
  assert.ok(Math.hypot(a2.x - a1.x, a2.z - a1.z) >= 1.1, 'Actors must be separated cleanly');

  // Request a tall foreground tree directly between camera (0,10) and hero (0,0) -> MUST nudge out of sightline!
  const tree = layout.placeProp('tree_fg', 0, 5.0, 0.9, { height: 3.2 });
  assert.equal(tree.nudged, true, 'Foreground prop in sightline must be auto-nudged aside');

  const report = layout.audit(cam);
  assert.equal(report.overlaps.length, 0, 'Resolved layout must have 0 overlaps');
  assert.equal(report.sightlineBlocked.length, 0, 'Resolved layout must have 0 sightline blocks');

  // Manually move prop back into sightline -> audit() MUST catch it for preflight QA!
  tree.entry.x = 0;
  tree.entry.z = 5.0;
  const badReport = layout.audit(cam);
  assert.ok(badReport.sightlineBlocked.length >= 1, 'Sightline block must be detected');
  assert.ok(badReport.sightlineBlocked.some(b => b.prop === 'tree_fg' && b.actor === 'claus'));
});

test('createCanvasLayout prevents 2D element stacking and subtitle-zone collisions', () => {
  const layout = createCanvasLayout(1920, 1080, '16:9');
  const b1 = layout.placeRect('card1', 400, 300, 320, 140);
  const b2 = layout.placeRect('card2', 410, 310, 320, 140);
  assert.equal(b2.nudged, true, 'Overlapping 2D card must be nudged');

  // Verify zero intersection between b1 and b2
  const overlapX = Math.max(0, Math.min(b1.x + b1.w, b2.x + b2.w) - Math.max(b1.x, b2.x));
  const overlapY = Math.max(0, Math.min(b1.y + b1.h, b2.y + b2.h) - Math.max(b1.y, b2.y));
  assert.equal(overlapX * overlapY, 0, 'Resolved 2D rects must not intersect');

  // Request box inside bottom subtitle safe zone -> must nudge upward out of subtitle bar
  const sub = layout.placeRect('badge', 600, 960, 300, 90);
  assert.equal(sub.nudged, true);
  assert.ok(sub.y + sub.h <= 1080 - Math.round(1080 * 0.18), 'Element must stay clear of subtitle zone');
});

test('voice pipeline enforces uniform fallback, 1.12x tempo cap, per-shot RMS leveling, and low-temp Gemini continuity', async () => {
  const voiceJs = await readFile(path.join(root, 'studio', 'jobs', 'voice.mjs'), 'utf8');
  assert.match(voiceJs, /level_shot_rms/, 'voice.mjs must run per-shot RMS leveling before Pedalboard');
  assert.match(voiceJs, /min\(1\.12,\s*cur_dur/, 'voice.mjs must cap atempo at 1.12x');
  assert.match(voiceJs, /uniformRows\s*=\s*geminiRows/, 'voice.mjs must re-synthesize all geminiRows on local fallback (no mid-film voice swap)');

  const gmPy = await readFile(path.join(root, 'core', 'tts', 'tts_gemini.py'), 'utf8');
  assert.match(gmPy, /'temperature':\s*0\.35/, 'tts_gemini.py must pin low temperature for steady cadence');
  assert.match(gmPy, /_LOCKED_MODEL/, 'tts_gemini.py must lock first working model across the film');
  assert.match(gmPy, /Voice Continuity Anchor/, 'tts_gemini.py must embed Voice Continuity Anchor');

  const clonePy = await readFile(path.join(root, 'core', 'tts', 'tts_clone.py'), 'utf8');
  assert.match(clonePy, /_level_active_rms/, 'tts_clone.py must level active speech RMS per segment');
  assert.match(clonePy, /torch\.manual_seed\(voice_seed\)/, 'tts_clone.py must pin deterministic per-voice seed');
});
