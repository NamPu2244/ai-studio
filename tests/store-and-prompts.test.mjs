import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import {
  cleanShots,
  createProject,
  deleteProject,
  catalog,
  normalizeGeminiKeys,
  root,
  updateProject,
} from '../studio/store.mjs';
import {
  clearStyleDigestCache,
  extractEngineApiDigest,
  extractStyleDigest,
  getStyleDigest,
  parseJsExports,
} from '../studio/style-digest.mjs';
import {
  compactChatHistory,
  compactTimelineForPrompt,
  estimateTokens,
  makeDiscussPrompt,
  makePlanPrompt,
  makeRepairPrompt,
  makeShotRevisePrompt,
  makeVisualPrompt,
  parseStreamEvents,
} from '../studio/prompts.mjs';
import { alignScriptWords } from '../core/lib.js';
import {
  emitJobEvent,
  pickDefaultModel,
  resolveEffort,
  subscribeJob,
} from '../studio/jobs/runner.mjs';

test('style-digest extracts compact non-empty digests across all 99 styles', async () => {
  clearStyleDigestCache();
  const styles = await catalog();
  assert.ok(styles.length >= 90, `Expected >= 90 styles, got ${styles.length}`);

  let totalRaw = 0;
  let totalPlan = 0;
  let totalVisual = 0;
  for (const s of styles) {
    const plan = await getStyleDigest(s, 'plan');
    const vis = await getStyleDigest(s, 'visual');
    assert.ok(plan.rawMd.length > 500, `${s.slug}: raw STYLE.md unexpectedly short`);
    assert.ok(plan.digest.length > 80 && plan.digest.length < 2200, `${s.slug}: plan digest out of range (${plan.digest.length})`);
    assert.ok(vis.digest.length > 200 && vis.digest.length < 4800, `${s.slug}: visual digest out of range (${vis.digest.length})`);
    totalRaw += Buffer.byteLength(plan.rawMd, 'utf8');
    totalPlan += Buffer.byteLength(plan.digest, 'utf8');
    totalVisual += Buffer.byteLength(vis.digest, 'utf8');
  }
  const planReduction = 1 - totalPlan / totalRaw;
  const visReduction = 1 - totalVisual / totalRaw;
  assert.ok(planReduction >= 0.85, `Expected >=85% plan digest reduction, got ${(planReduction * 100).toFixed(1)}%`);
  assert.ok(visReduction >= 0.70, `Expected >=70% visual digest reduction, got ${(visReduction * 100).toFixed(1)}%`);
});

test('AGENTS.md no longer embeds the 99-style 5.5KB inline catalog', async () => {
  const agentsMd = await readFile(path.join(root, 'AGENTS.md'), 'utf8');
  const bytes = Buffer.byteLength(agentsMd, 'utf8');
  assert.ok(bytes < 11000, `AGENTS.md should be trimmed (<11KB), got ${bytes} bytes`);
  assert.match(agentsMd, /styles\/README\.md/);
});

test('prompts token diet: strips words[], omits duplicate storyboard, enforces fetch(./timeline.json) & edit_file', async () => {
  const styles = await catalog();
  const hd2d = styles.find(s => s.slug === 'hd-2d') || styles[0];
  const { digest: planDigest } = await getStyleDigest(hd2d, 'plan');
  const { digest: visDigest } = await getStyleDigest(hd2d, 'visual');

  const shots = Array.from({ length: 10 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `ฉาก ${i + 1}: เมืองพิกเซลในอนาคต`,
    seconds: 5.5,
    start: i * 5.5,
    end: (i + 1) * 5.5,
    voiceStart: i * 5.5 + 0.2,
    voiceEnd: (i + 1) * 5.5 - 0.3,
    visual: `ฉาก 2.5D พิกเซลอาร์ตมุมสูง มีแสงนีออนสะท้อนน้ำและตัวละครกำลังเดินผ่านถนนสายหลักของเรื่อง ฉากที่ ${i + 1}`,
    voice: `นี่คือบทพากย์ภาษาไทยตัวอย่างสำหรับฉากที่ ${i + 1} เพื่อทดสอบขนาดพรอมต์และคำต่อคำจากวิสเปอร์`,
    say: '',
    camera: 'slow push-in',
    mood: 'cinematic',
    sfx: 'whoosh',
    words: Array.from({ length: 24 }, (_, w) => ({
      word: `คำที่${w}`,
      start: i * 5.5 + w * 0.18,
      end: i * 5.5 + (w + 1) * 0.18,
    })),
  }));

  const project = {
    id: 'test-tok',
    title: 'Token Diet Test',
    type: 'standalone',
    style: hd2d.key,
    language: 'ไทย',
    ratio: '16:9',
    quality: 'fhd',
    fps: 24,
    voice: 'clone-him',
    captions: true,
    assets: [],
    shots,
    messages: Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      text: `ข้อความแชทลำดับที่ ${i + 1} `.repeat(45),
    })),
  };
  const timeline = { totalDuration: 55, outroHold: 1.0, shots };

  const compactTl = compactTimelineForPrompt(timeline);
  assert.equal(compactTl.shots.length, 10);
  assert.equal('words' in compactTl.shots[0], false, 'compactTimelineForPrompt must strip words[]');

  const visPrompt = makeVisualPrompt(project, project, hd2d, '/tmp/run', timeline, {
    styleDigest: visDigest,
    isRevision: false,
  });
  assert.doesNotMatch(visPrompt, /"words":/, 'makeVisualPrompt must NOT embed words[]');
  assert.doesNotMatch(visPrompt, /"currentStoryboard":/, 'makeVisualPrompt must NOT duplicate currentStoryboard');
  assert.match(visPrompt, /fetch\(["']\.\/timeline\.json["']\)/, 'makeVisualPrompt must instruct runtime fetch("./timeline.json")');
  assert.match(visPrompt, /Style Craft Digest/i, 'makeVisualPrompt must inject compact Style Craft Digest');
  const visBytes = Buffer.byteLength(visPrompt, 'utf8');
  assert.ok(visBytes < 26000, `Expected makeVisualPrompt < 26KB (was ~74.6KB), got ${visBytes} bytes`);

  const planPrompt = makePlanPrompt(project, project, hd2d, '/tmp/run', { styleDigest: planDigest });
  assert.match(planPrompt, /Style (Craft|Grammar) Digest/i);
  const discussPrompt = makeDiscussPrompt(project, project, hd2d, { styleDigest: planDigest });
  assert.match(discussPrompt, /Style Digest/i);

  const hist = compactChatHistory(project.messages, { maxItems: 10, maxTotalChars: 3000, latestMaxChars: 1200, olderItemMaxChars: 200 });
  assert.ok(hist.length <= 10 && hist.length >= 2);
  assert.ok(hist.reduce((s, m) => s + m.text.length, 0) <= 3200);

  const repairPrompt = makeRepairPrompt('/tmp/run/index.html', timeline, ['window.DUR is 0'], ['index.html', 'art.js']);
  assert.match(repairPrompt, /edit_file/, 'makeRepairPrompt must instruct targeted edit_file');
  assert.ok(estimateTokens(visPrompt) < 8500);
});

test('parseStreamEvents extracts response and actual token usage metadata', () => {
  const ndjson = [
    JSON.stringify({ event: 'step_update', step_update: { step_type: 'edit_file', text_delta: '' } }),
    JSON.stringify({
      event: 'result',
      result: {
        status: 'SUCCESS',
        response: 'Done updating index.html',
        usage: { input_tokens: 4200, output_tokens: 1850, cache_read_input_tokens: 3100 },
      },
    }),
  ].join('\n');
  const parsed = parseStreamEvents(ndjson);
  assert.equal(parsed.status, 'SUCCESS');
  assert.equal(parsed.response, 'Done updating index.html');
  assert.deepEqual(parsed.usage, { input: 4200, output: 1850, cached: 3100 });
});

test('Auto Smart effort routing keeps high default while tiering auto mode', () => {
  const models = [
    { id: 'gemini-4-neon-high', name: 'Gemini 4 High' },
    { id: 'gemini-4-neon-medium', name: 'Gemini 4 Medium' },
    { id: 'gemini-4-neon-low', name: 'Gemini 4 Low' },
  ];
  assert.equal(resolveEffort({ aiEffort: 'high' }, 'discuss', ''), 'high');
  assert.equal(resolveEffort({ aiEffort: 'high' }, 'visual', ''), 'high');
  assert.equal(resolveEffort({ aiEffort: 'auto' }, 'visual', ''), 'high');
  assert.equal(resolveEffort({ aiEffort: 'auto' }, 'discuss', ''), 'medium');
  assert.equal(resolveEffort({ aiEffort: 'auto' }, 'plan', ''), 'medium');
  assert.equal(resolveEffort({ aiEffort: 'auto' }, 'repair', ''), 'medium');
  assert.equal(pickDefaultModel(models, 'visual', 'auto'), 'gemini-4-neon-high');
  assert.equal(pickDefaultModel(models, 'discuss', 'auto'), 'gemini-4-neon-medium');
  assert.equal(pickDefaultModel(models, 'plan', 'high'), 'gemini-4-neon-high');
});

test('store CRUD supports aiEffort=auto, keeps high default, and preserves guest speakers', async () => {
  const styles = await catalog();
  const created = await createProject({ title: '__unit_test_project__', type: 'standalone' }, styles);
  try {
    assert.equal(created.aiEffort, 'high', 'Default aiEffort must remain high');
    const updated = updateProject(created, { aiEffort: 'auto' }, styles);
    assert.equal(updated.aiEffort, 'auto', 'store must accept aiEffort=auto');

    const cleaned = cleanShots([
      { title: 'S1', seconds: 4, voice: 'สวัสดี', speaker: 'eleven-abc12345' },
      { title: 'S2', seconds: 4, voice: 'ครับ', speaker: 'clone-custom-narrator' },
      { title: 'S3', seconds: 4, voice: 'ค่ะ', speaker: 'gemini-Kore' },
    ]);
    assert.equal(cleaned[0].speaker, 'eleven-abc12345');
    assert.equal(cleaned[1].speaker, 'clone-custom-narrator');
    assert.equal(cleaned[2].speaker, 'gemini-Kore');
  } finally {
    await deleteProject(created.id);
  }
});

test('emitJobEvent throttle delivers latest payload (not stale first payload)', async () => {
  const received = [];
  const unsub = subscribeJob('proj-throttle-test', ev => received.push(ev));
  try {
    emitJobEvent('proj-throttle-test', { type: 'job', seq: 1 }, false);
    emitJobEvent('proj-throttle-test', { type: 'job', seq: 2 }, false);
    emitJobEvent('proj-throttle-test', { type: 'job', seq: 3 }, false);
    await new Promise(r => setTimeout(r, 220));
    assert.equal(received.length, 1);
    assert.equal(received[0].seq, 3, 'Throttled flush must send latest payload');

    emitJobEvent('proj-throttle-test', { type: 'done', seq: 4 }, true);
    assert.equal(received.length, 2);
    assert.equal(received[1].seq, 4);
  } finally {
    unsub();
  }
});

test('extractStyleDigest fallback handles unstructured markdown cleanly', () => {
  const d = extractStyleDigest('# Custom Style\nA bold minimal graphic style with crisp lines.', 'plan');
  assert.ok(d.includes('Custom Style'));
});

test('alignScriptWords preserves clean Thai script, natural spacing, and Whisper timing', () => {
  const script = 'ในโลกที่โหดร้าย มีแค่ผู้รอดชีวิตที่ยอมทำลายลูปการสังหาร!';
  const whisper = [
    { word: 'ใน', start: 0.2, end: 0.4 },
    { word: 'โลกที่โหดร้าย', start: 0.4, end: 1.5 },
    { word: 'มีแค่ผู้รอดชีวิต', start: 1.9, end: 3.1 },
    { word: 'ลู', start: 3.1, end: 3.3 },
    { word: 'ปการ', start: 3.3, end: 3.8 },
    { word: 'สังหาร', start: 3.8, end: 4.4 },
  ];
  const aligned = alignScriptWords(script, whisper, 0.15, 4.5);
  assert.ok(aligned.length >= 6);
  // Reconstruct full text using only real spaceBefore flags: MUST equal exact script (no fake Thai spaces, no Whisper typos!)
  const rebuilt = aligned.map((t, i) => (i && t.spaceBefore ? ' ' : '') + t.w).join('');
  assert.equal(rebuilt, script);
  // Ensure there is only 1 spaceBefore=true (between "ร้าย" and "มี")
  assert.equal(aligned.filter(t => t.spaceBefore).length, 1);
  // Monotonic non-decreasing start times within bounds
  for (let i = 1; i < aligned.length; i++) {
    assert.ok(aligned[i].s >= aligned[i - 1].s - 1e-6);
    assert.ok(aligned[i].e > aligned[i].s);
  }
});

test('normalizeGeminiKeys splits, dedupes, and caps multi-key inputs', () => {
  const keys = normalizeGeminiKeys('AIzaKey1\nAIzaKey2, AIzaKey1\r\n  AIzaKey3  ');
  assert.deepEqual(keys, ['AIzaKey1', 'AIzaKey2', 'AIzaKey3']);
  assert.deepEqual(normalizeGeminiKeys([], 'AIzaFallback'), ['AIzaFallback']);
  assert.equal(normalizeGeminiKeys(Array.from({ length: 20 }, (_, i) => 'AIzaK' + i)).length, 12);
});

test('parseJsExports and extractEngineApiDigest summarize real engine exports compactly', async () => {
  const sigs = parseJsExports('export function makePost(renderer, scene, camera) {}\nexport const clamp = (x, a, b) => x;\nexport class PX {}');
  assert.ok(sigs.some(s => s.startsWith('makePost(')));
  assert.ok(sigs.some(s => s.startsWith('clamp(')));
  assert.ok(sigs.includes('class PX'));

  const digest = await extractEngineApiDigest(
    path.join(root, 'styles', 'hd-2d', 'demo'),
    ['./px.js', './fx.js', './chars.js'],
    { skipFiles: ['chars.js'] }
  );
  assert.ok(digest.includes('./px.js:'));
  assert.ok(digest.includes('./fx.js:'));
  assert.ok(!digest.includes('./chars.js:'), 'Must skip demo character rig file');
});

test('makeVisualPrompt includes zero-waste guard, sightline rule, anti-whiteout, and makeShotRevisePrompt targets 1 shot', async () => {
  const styles = await catalog();
  const hd2d = styles.find(s => s.slug === 'hd-2d');
  const tl = {
    totalDuration: 12,
    outroHold: 1.1,
    shots: [
      { id: 's01', start: 0, end: 6, seconds: 6, title: 'เปิดเรื่อง', visual: 'ซานส์ยืนกลางหิมะ', voice: 'ในโลกที่โหดร้าย' },
      { id: 's02', start: 6, end: 12, seconds: 6, title: 'ปะทะ', visual: 'ห้องโถงสีทอง', voice: 'ไม่มีใครรอด' },
    ],
  };
  const vp = makeVisualPrompt(
    { title: 'Test', ratio: '16:9', language: 'ไทย', captions: true, captionStyle: 'kinetic', assets: [] },
    { shots: tl.shots, messages: [] },
    hd2d,
    '/tmp/run',
    tl,
    { isRevision: false, imageAllowed: true, engineFiles: ['./engine/post_ts.js', './engine/px.js'], styleMd: 'Three.js' }
  );
  assert.ok(vp.includes('ZERO-WASTE TOKEN RULE'));
  assert.ok(vp.includes('CAMERA SIGHTLINE CLEARANCE'));
  assert.ok(vp.includes('/core/three/hd2d_boot.js'));

  const sp = makeShotRevisePrompt({}, { shots: tl.shots }, hd2d, '/tmp/run', tl, 1, 'ขยับเสาออกไม่ให้บังหน้า', ['index.html', 'scenes.js']);
  assert.ok(sp.includes('Shot #2 (s02'));
  assert.ok(sp.includes('ขยับเสาออกไม่ให้บังหน้า'));
  assert.ok(sp.includes('window.DUR = 12'));
});
