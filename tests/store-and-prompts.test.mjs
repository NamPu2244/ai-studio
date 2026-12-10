import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  addEpisode,
  cleanCharacters,
  cleanOpenLoops,
  cleanShots,
  createProject,
  deleteProject,
  catalog,
  makeEpisode,
  normalizeGeminiKeys,
  projectDir,
  root,
  updateEpisode,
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
  buildSeriesMemory,
  compactChatHistory,
  compactTimelineForPrompt,
  estimateTokens,
  makeAiCinemaArtPrompt,
  makeDiscussPrompt,
  makePlanPrompt,
  makeRepairPrompt,
  makeShotRevisePrompt,
  makeSplitChapterPrompt,
  makeVisualPrompt,
  parseStreamEvents,
} from '../studio/prompts.mjs';
import {
  persistSeriesCharacterSheet,
  stageSeriesCharacterSheet,
} from '../studio/jobs/qa.mjs';
import { applySeriesMemoryUpdates } from '../studio/jobs/orchestrator.mjs';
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

test('parseJsExports and extractEngineApiDigest summarize engine exports compactly and respect skipFiles', async () => {
  const sigs = parseJsExports('export function makePost(renderer, scene, camera) {}\nexport const clamp = (x, a, b) => x;\nexport class PX {}');
  assert.ok(sigs.some(s => s.startsWith('makePost(')));
  assert.ok(sigs.some(s => s.startsWith('clamp(')));
  assert.ok(sigs.includes('class PX'));

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lemo-engine-digest-'));
  try {
    await writeFile(path.join(tmpDir, 'px.js'), 'export class PX {}\nexport function texOf(canvas) {}\nexport const ramp = (cols, d) => cols;\n');
    await writeFile(path.join(tmpDir, 'fx.js'), 'export function sky(opts) {}\nexport async function particles(n, cb) {}\nexport { sky as defaultSky };\n');
    await writeFile(path.join(tmpDir, 'chars.js'), 'export function buildWren() {}\n');

    const digest = await extractEngineApiDigest(
      tmpDir,
      ['./px.js', './fx.js', './chars.js'],
      { skipFiles: ['chars.js'] }
    );
    assert.ok(digest.includes('./px.js:'));
    assert.ok(digest.includes('texOf(canvas)'));
    assert.ok(digest.includes('class PX'));
    assert.ok(digest.includes('./fx.js:'));
    assert.ok(digest.includes('sky(opts)'));
    assert.ok(!digest.includes('./chars.js:'), 'Must skip demo character rig file');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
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

test('series store validates character voice lock, openLoops, and episode endingHook updates', async () => {
  const styles = await catalog();
  const chars = cleanCharacters([
    { name: 'ไค', role: 'ตัวเอก', appearance: 'เสื้อคลุมสีกรม', voice: 'gemini-Orus', voiceNote: 'ทุ้มนิ่ง' },
    { name: 'ลิน', role: 'คู่หู', appearance: 'ผมสั้นแดง', voice: 'none', voiceNote: 'สดใส' },
    { name: 'ผู้บรรยาย', role: 'ตัวรอง', appearance: '', voice: 'upload', voiceNote: '' },
  ]);
  assert.equal(chars[0].voice, 'gemini-Orus');
  assert.equal(chars[1].voice, '', 'Non-synth voice "none" must be rejected on characters');
  assert.equal(chars[2].voice, '', 'Non-synth voice "upload" must be rejected on characters');

  const loops = cleanOpenLoops([' ปมกุญแจทอง ', 'ปมกุญแจทอง', '', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
  assert.equal(loops.length, 8);
  assert.equal(loops[0], 'ปมกุญแจทอง');

  const created = await createProject({
    title: '__unit_test_series__',
    type: 'series-continuity',
    series: { premise: 'เมืองลอยฟ้า', characters: chars },
  }, styles);
  try {
    const ep1 = created.episodes[0];
    const withHook = updateEpisode(created, ep1.id, {
      summary: 'ไคพบกุญแจปริศนา',
      endingHook: 'ประตูลับเปิดออกกลางพายุ',
      openLoops: ['ใครสร้างกุญแจนี้'],
    });
    assert.equal(withHook.episodes[0].endingHook, 'ประตูลับเปิดออกกลางพายุ');
    assert.deepEqual(withHook.episodes[0].openLoops, ['ใครสร้างกุญแจนี้']);

    const withEp2 = addEpisode(withHook, { title: 'ตอนที่ 2', endingHook: 'พบเงาในหมอก' });
    assert.equal(withEp2.episodes.length, 2);
    assert.equal(withEp2.episodes[1].endingHook, 'พบเงาในหมอก');
  } finally {
    await deleteProject(created.id);
  }
});

test('buildSeriesMemory enforces tiered budget, keeps recent full + lastShot, and prompts inject continuity rules', async () => {
  const styles = await catalog();
  const watercolor = styles.find(s => s.slug === 'watercolor') || styles[0];
  const { digest: visDigest } = await getStyleDigest(watercolor, 'visual');

  const episodes = Array.from({ length: 18 }, (_, i) => ({
    id: `ep-${i + 1}`,
    number: i + 1,
    title: `ตอนที่ ${i + 1}`,
    summary: `สรุปเหตุการณ์สำคัญของตอนที่ ${i + 1} `.repeat(18),
    endingHook: `ปมค้างจากตอนที่ ${i + 1}`,
    openLoops: [`ปมหลัก-${i + 1}`, 'ปมร่วม'],
    shots: [
      { id: 's01', title: 'เปิดฉาก', seconds: 4, visual: 'มุมกว้าง', voice: 'เริ่มเรื่อง' },
      { id: 's02', title: `ฉากจบ EP ${i + 1}`, seconds: 5, visual: `ภาพค้างตอนจบ ${i + 1}`, voice: `ประโยคปิดตอน ${i + 1}`, speaker: 'gemini-Orus' },
    ],
  }));
  const target = { id: 'ep-19', number: 19, title: 'ตอนที่ 19', summary: '', shots: [], messages: [{ role: 'user', text: 'ต่อเรื่องเลย' }] };
  const project = {
    id: 'p-mem',
    title: 'ซีรีส์ยาว',
    type: 'series-continuity',
    style: watercolor.key,
    language: 'ไทย',
    ratio: '16:9',
    quality: 'fhd',
    fps: 24,
    voice: 'clone-him',
    captions: true,
    assets: [],
    series: {
      premise: 'โลกใต้บาดาล',
      characters: [{ id: 'c1', name: 'ไค', role: 'ตัวเอก', appearance: 'เสื้อคลุมกรม', voice: 'gemini-Orus', voiceNote: 'นิ่งลึก' }],
    },
    episodes: [...episodes, target],
  };

  const mem = buildSeriesMemory(project, target, { maxTotalChars: 2400, recentFullCount: 2 });
  assert.ok(JSON.stringify(mem.previousEpisodes).length <= 2600, 'Series memory must stay within rolling budget');
  const lastPrev = mem.previousEpisodes[mem.previousEpisodes.length - 1];
  const secondLast = mem.previousEpisodes[mem.previousEpisodes.length - 2];
  assert.equal(lastPrev.number, 18, 'Immediate previous episode must never be dropped');
  assert.equal(lastPrev.endingHook, 'ปมค้างจากตอนที่ 18');
  assert.equal(lastPrev.lastShot?.voice, 'ประโยคปิดตอน 18');
  assert.equal(lastPrev.lastShot?.speaker, 'gemini-Orus');
  assert.equal(secondLast.number, 17);
  assert.equal(secondLast.lastShot, undefined, 'Only immediate previous episode carries lastShot');
  const older = mem.previousEpisodes.find(e => e.number <= 16);
  if (older) {
    assert.ok(older.summary.length <= 180, 'Older episodes must compact summary to <= 180 chars');
    assert.equal(older.endingHook, undefined);
  }
  assert.ok(mem.openLoops.length <= 8 && mem.openLoops.includes('ปมหลัก-18'));
  assert.equal(mem.characters[0].voice, 'gemini-Orus');

  const planPrompt = makePlanPrompt(project, target, watercolor, '/tmp/run', { styleDigest: 'Watercolor digest' });
  assert.match(planPrompt, /SERIES CONTINUITY RULES \(EPISODE 19\)/);
  assert.match(planPrompt, /endingHook.*lastShot/);
  assert.match(planPrompt, /shot\.speaker/);

  const discussPrompt = makeDiscussPrompt(project, target, watercolor, { styleDigest: 'Watercolor digest' });
  assert.match(discussPrompt, /SERIES CONTINUITY RULES \(EPISODE 19\)/);

  const tl = { totalDuration: 10, outroHold: 1, shots: [{ id: 's01', start: 0, end: 10, seconds: 10, title: 'S1', visual: 'ฉากเปิด', voice: 'สวัสดี' }] };
  const visEp1 = makeVisualPrompt(project, target, watercolor, '/tmp/run-ep1', tl, { hasCastRig: false, styleDigest: visDigest });
  assert.match(visEp1, /into `\.\/cast\.js`/);

  const artEp1 = makeAiCinemaArtPrompt(project, target, watercolor, '/tmp/run-ep1', tl, { styleDigest: visDigest, hasSeriesSheet: false });
  assert.ok(artEp1.includes(visDigest), 'AI Cinema prompt must inline styleDigest');
  assert.doesNotMatch(artEp1, /read .*STYLE\.md/i, 'AI Cinema prompt must skip reading STYLE.md when styleDigest is provided');
  assert.match(artEp1, /First generate 1 Character & Style Reference Sheet/);

  const artEp2 = makeAiCinemaArtPrompt(project, target, watercolor, '/tmp/run-ep2', tl, { styleDigest: visDigest, hasSeriesSheet: true });
  assert.match(artEp2, /DO NOT regenerate `character_sheet\.png`/);
});

test('applySeriesMemoryUpdates refreshes stale summaries, backfills character voices, and merges glossary', () => {
  const working = {
    type: 'series-continuity',
    series: {
      premise: 'โลกเวทมนตร์',
      characters: [{ id: 'c1', name: 'ไค', role: 'ตัวเอก', appearance: 'เสื้อคลุม', voice: '', voiceNote: '' }],
    },
    glossary: [{ from: 'Aeon', to: 'อีออน' }],
  };
  const target = {
    number: 1,
    title: 'ตอนที่ 1',
    summary: 'สรุปเก่าที่ล้าสมัย',
    endingHook: 'ปมเก่า',
    openLoops: ['ปมเก่า'],
  };

  applySeriesMemoryUpdates(working, target, {
    episodeSummary: 'สรุปใหม่หลังแก้สตอรีบอร์ด',
    endingHook: 'ประตูมิติเปิดกลางห้องเรียน',
    openLoops: ['ประตูมิติเปิดได้ยังไง', 'ประตูมิติเปิดได้ยังไง'],
    characters: [
      { name: 'ไค', role: 'ตัวเอก', appearance: 'เสื้อคลุม', voice: 'gemini-Orus' },
      { name: 'ลิน', role: 'เพื่อนสนิท', appearance: 'ผมสั้น', voice: 'gemini-Zephyr' },
    ],
    glossary: [
      { from: 'Aeon', to: 'อีออนซ้ำ' },
      { from: 'Arcanos', to: 'อาคานอส' },
    ],
  });

  assert.equal(target.summary, 'สรุปใหม่หลังแก้สตอรีบอร์ด');
  assert.equal(target.endingHook, 'ประตูมิติเปิดกลางห้องเรียน');
  assert.deepEqual(target.openLoops, ['ประตูมิติเปิดได้ยังไง']);
  assert.equal(working.series.characters.length, 2);
  assert.equal(working.series.characters[0].voice, 'gemini-Orus', 'Empty voice on existing character must be backfilled');
  assert.equal(working.series.characters[1].name, 'ลิน');
  assert.equal(working.series.characters[1].voice, 'gemini-Zephyr');
  assert.deepEqual(working.glossary, [{ from: 'Aeon', to: 'อีออน' }, { from: 'Arcanos', to: 'อาคานอส' }]);
});

test('series character_sheet.png persists across episodes with style guard and engineDigestCache hits across run dirs', async () => {
  const styles = await catalog();
  const created = await createProject({ title: '__unit_test_sheet__', type: 'series-continuity' }, styles);
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'lemo-set-a-'));
  try {
    const ep1Art = path.join(tmpRoot, 'ep1-art');
    const ep2Art = path.join(tmpRoot, 'ep2-art');
    const ep3Art = path.join(tmpRoot, 'ep3-art');
    const tinyArt = path.join(tmpRoot, 'tiny-art');

    // Tiny corrupt file (<= 1000 bytes) must NOT persist
    await mkdir(tinyArt, { recursive: true });
    await writeFile(path.join(tinyArt, 'character_sheet.png'), Buffer.alloc(100, 1));
    await persistSeriesCharacterSheet(created, tinyArt, 'watercolor');
    assert.equal(await stageSeriesCharacterSheet(created, ep2Art, 'watercolor'), false);

    // Valid >1000 byte sheet persists, stages on matching style, refuses mismatched style
    await mkdir(ep1Art, { recursive: true });
    const fakePng = Buffer.alloc(2048, 0x42);
    await writeFile(path.join(ep1Art, 'character_sheet.png'), fakePng);
    await persistSeriesCharacterSheet(created, ep1Art, 'watercolor');

    assert.equal(await stageSeriesCharacterSheet(created, ep2Art, 'watercolor'), true);
    const staged = await readFile(path.join(ep2Art, 'character_sheet.png'));
    assert.equal(staged.length, 2048);

    assert.equal(await stageSeriesCharacterSheet(created, ep3Art, 'hd-2d'), false, 'Mismatched style must not reuse sheet');

    // LookPreset switch (vibrant-toon Stickman <-> warm-cinema) must invalidate sheet
    const stickProj = { ...created, lookPreset: 'vibrant-toon' };
    await persistSeriesCharacterSheet(stickProj, ep1Art, 'watercolor');
    assert.equal(await stageSeriesCharacterSheet({ ...created, lookPreset: 'warm-cinema' }, path.join(tmpRoot, 'ep4-art'), 'watercolor'), false);
    assert.equal(await stageSeriesCharacterSheet(stickProj, path.join(tmpRoot, 'ep5-art'), 'watercolor'), true);

    // Missing .style marker fails closed when styleKey is provided; empty styleKey clears stale marker
    await persistSeriesCharacterSheet(created, ep1Art, '');
    assert.equal(await stageSeriesCharacterSheet(created, path.join(tmpRoot, 'ep6-art'), 'watercolor'), false);
    await rm(path.join(projectDir(created.id), 'character_sheet.style'), { force: true });
    assert.equal(await stageSeriesCharacterSheet(created, path.join(tmpRoot, 'ep7-art'), 'watercolor'), false);

    // engineDigestCache hits across run dirs with identical mtime+size and invalidates when edited
    clearStyleDigestCache();
    const runA = path.join(tmpRoot, 'run-a');
    const runB = path.join(tmpRoot, 'run-b');
    const runC = path.join(tmpRoot, 'run-c');
    await mkdir(runA, { recursive: true });
    await mkdir(runB, { recursive: true });
    await mkdir(runC, { recursive: true });
    const srcA = path.join(runA, 'eng.js');
    const srcB = path.join(runB, 'eng.js');
    const srcC = path.join(runC, 'eng.js');
    await writeFile(srcA, 'export function buildHero(scene, x) { return x; }\nexport class Rig {}\n');
    const stA = await stat(srcA);
    // Same byte size & preserved mtime (as staged by preserveTimestamps/utimes) hits cache
    await writeFile(srcB, 'export function DIFFERENT_IGNORED(a) { return a; }\nexport class X {}\n'.padEnd(stA.size, ' '));
    await utimes(srcB, stA.atime, stA.mtime);
    const first = await extractEngineApiDigest(runA, ['./eng.js'], { cacheNamespace: 'custom-style-ns' });
    assert.ok(first.includes('buildHero(scene, x)'));
    const cachedHit = await extractEngineApiDigest(runB, ['./eng.js'], { cacheNamespace: 'custom-style-ns' });
    assert.equal(cachedHit, first, 'Matching mtime+size under same cacheNamespace must hit cache');
    // Edited engine file with different size/mtime must invalidate cache immediately
    await writeFile(srcC, 'export function buildHeroV2(scene, x, y) { return x + y; }\n');
    const refreshed = await extractEngineApiDigest(runC, ['./eng.js'], { cacheNamespace: 'custom-style-ns' });
    assert.ok(refreshed.includes('buildHeroV2(scene, x, y)'));
    assert.notEqual(refreshed, first);
  } finally {
    await deleteProject(created.id);
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('review regressions: voice-lock survival, active openLoops, split-chapter continuity, and applySeriesMemoryUpdates edge cases', async () => {
  const styles = await catalog();
  const watercolor = styles.find(s => s.slug === 'watercolor') || styles[0];

  // 1) updateProject main voice switch preserves Cast Bible locked character speakers
  const created = await createProject({
    title: '__unit_test_voice_lock__',
    type: 'series-continuity',
    voice: 'clone-him',
    series: {
      premise: 'P',
      characters: [
        { name: 'Bob', role: 'Hero', appearance: 'Blue', voice: 'clone-him', voiceNote: '' },
        { name: 'Alice', role: 'Lead', appearance: 'Red', voice: 'clone-she', voiceNote: '' },
      ],
    },
  }, styles);
  try {
    let p = updateEpisode(created, created.episodes[0].id, {
      shots: [
        { id: 's1', title: 'Bob', seconds: 4, visual: 'V', voice: 'สวัสดี', speaker: 'clone-him' },
        { id: 's2', title: 'Alice', seconds: 4, visual: 'V', voice: 'หวัดดี', speaker: 'clone-she' },
      ],
    });
    p = addEpisode(p, { title: 'Alice solo' });
    p = updateEpisode(p, p.episodes[1].id, {
      shots: [
        { id: 's3', title: 'A1', seconds: 4, visual: 'V', voice: 'อยู่คนเดียว', speaker: 'clone-she' },
        { id: 's4', title: 'A2', seconds: 4, visual: 'V', voice: 'ไปต่อ', speaker: 'clone-she' },
      ],
    });
    const switched = updateProject(p, { voice: 'gemini-Orus' }, styles);
    assert.deepEqual(switched.episodes[0].shots.map(s => s.speaker), ['clone-him', 'clone-she']);
    assert.deepEqual(switched.episodes[1].shots.map(s => s.speaker), ['clone-she', 'clone-she']);
  } finally {
    await deleteProject(created.id);
  }

  // 2) buildSeriesMemory does not resurrect resolved openLoops from earlier episodes
  const ep1 = makeEpisode(1, { title: 'EP1', summary: 'Key stolen', openLoops: ['Who stole key?', 'Where is vault?'] });
  const ep2 = makeEpisode(2, { title: 'EP2', summary: 'Key found', openLoops: ['Where is vault?'] });
  const ep3 = makeEpisode(3, { title: 'EP3', summary: 'Vault found', openLoops: [] });
  const ep4 = makeEpisode(4, { title: 'EP4' });
  const mem3 = buildSeriesMemory({ type: 'series-continuity', series: { premise: '', characters: [] }, episodes: [ep1, ep2, ep3, ep4] }, ep3);
  const mem4 = buildSeriesMemory({ type: 'series-continuity', series: { premise: '', characters: [] }, episodes: [ep1, ep2, ep3, ep4] }, ep4);
  assert.deepEqual(mem3.openLoops, ['Where is vault?']);
  assert.deepEqual(mem4.openLoops, []);

  // 3) makeSplitChapterPrompt includes continuity rules and includes active populated EP when appending
  const spEp1 = makeEpisode(1, { title: 'EP1', summary: 'S1', endingHook: 'H1', openLoops: ['L1'], shots: [{ id: 's1', title: 'Sh1', seconds: 4, visual: 'V1', voice: 'Hi' }] });
  const spEp2 = makeEpisode(2, { title: 'EP2', summary: 'S2', endingHook: 'H2', openLoops: ['L2'], shots: [{ id: 's2', title: 'Rooftop', seconds: 4, visual: 'V2', voice: 'Bye', speaker: 'gemini-Orus' }], messages: [{ role: 'user', text: 'Ch2' }] });
  const spProj = {
    id: 'p-sp-reg', title: 'Sp', type: 'series-continuity', style: watercolor.key, language: 'ไทย', ratio: '16:9', quality: 'fhd', fps: 24, voice: 'clone-him', captions: true,
    series: { premise: 'P', characters: [{ name: 'Kai', role: 'Hero', appearance: 'Blue', voice: 'gemini-Orus' }] },
    episodes: [spEp1, spEp2], activeEpisodeId: spEp2.id,
  };
  const spPrompt = makeSplitChapterPrompt(spProj, spEp2, watercolor, '/tmp/sp', { styleDigest: 'W' });
  const spInstr = spPrompt.split('Project Context JSON:')[0];
  const spCtx = JSON.parse(spPrompt.match(/Project Context JSON:\n([^\n]+)/)[1]);
  assert.match(spInstr, /SERIES CONTINUITY RULES \(STARTING AT EPISODE 3\)/);
  assert.match(spInstr, /\bendingHook\b/);
  assert.match(spInstr, /\bopenLoops\b/);
  assert.deepEqual(spCtx.series.previousEpisodes.map(e => e.number), [1, 2]);
  assert.equal(spCtx.series.previousEpisodes.at(-1)?.lastShot?.title, 'Rooftop');
  assert.deepEqual(spCtx.series.openLoops, ['L2']);

  // 4) applySeriesMemoryUpdates trims before fallback, clears explicit empty endingHook, skips blank-name chars
  const epRev = makeEpisode(2, { title: 'EP2', summary: 'OLD', endingHook: 'OLD_HOOK', openLoops: ['L'] });
  const wRev = { type: 'series-continuity', series: { premise: '', characters: [] }, glossary: [], episodes: [epRev] };
  applySeriesMemoryUpdates(wRev, epRev, {
    episodeSummary: '   ', concept: 'NEW_CONCEPT', endingHook: '', openLoops: [],
    characters: [{ name: '   ', role: 'Guard', appearance: 'Armor', voice: 'clone-him' }],
  });
  assert.equal(epRev.summary, 'NEW_CONCEPT');
  assert.equal(epRev.endingHook, '');
  assert.deepEqual(epRev.openLoops, []);
  assert.equal(wRev.series.characters.length, 0);
});

test('legacy series type stays isolated from series-continuity memory, prompts, sheet persistence, and voice-lock rules', async () => {
  const styles = await catalog();
  const watercolor = styles.find(s => s.slug === 'watercolor') || styles[0];
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'lemo-legacy-series-'));
  const legacy = await createProject({
    title: '__unit_test_legacy_series__',
    type: 'series',
    voice: 'clone-him',
    series: {
      premise: 'Classic world',
      characters: [{ name: 'Bob', role: 'Hero', appearance: 'Blue', voice: 'clone-him', voiceNote: 'Deep' }],
    },
  }, styles);
  try {
    let p = updateEpisode(legacy, legacy.episodes[0].id, {
      summary: 'EP 1 summary',
      endingHook: 'Legacy hook',
      shots: [{ id: 's1', title: 'S1', seconds: 4, visual: 'V1', voice: 'สวัสดี', speaker: 'clone-him' }],
    });
    p = addEpisode(p, { title: 'EP 2' });
    const ep2 = { ...p.episodes[1], messages: [{ role: 'user', text: 'ทำตอนที่ 2' }] };

    // Prompts: NO SERIES CONTINUITY RULES, NO lastShot, original castHint, original split prompt
    const planPrompt = makePlanPrompt(p, ep2, watercolor, tmpRoot, { styleDigest: 'W' });
    assert.doesNotMatch(planPrompt, /SERIES CONTINUITY RULES/);
    assert.doesNotMatch(planPrompt, /"lastShot":/);

    const discussPrompt = makeDiscussPrompt(p, ep2, watercolor, { styleDigest: 'W' });
    assert.doesNotMatch(discussPrompt, /SERIES CONTINUITY RULES/);

    const splitPrompt = makeSplitChapterPrompt(p, ep2, watercolor, tmpRoot, { styleDigest: 'W' });
    assert.doesNotMatch(splitPrompt, /SERIES CONTINUITY RULES/);

    const tl = { totalDuration: 4, outroHold: 1, shots: [{ id: 's1', start: 0, end: 4, seconds: 4, title: 'S1', visual: 'V', voice: 'Hi' }] };
    const visPrompt = makeVisualPrompt(p, ep2, watercolor, tmpRoot, tl, { hasCastRig: false, styleDigest: 'W' });
    assert.doesNotMatch(visPrompt, /into `\.\/cast\.js`/);
    assert.match(visPrompt, /grouped at the top of the script/);

    // applySeriesMemoryUpdates is a no-op on legacy series
    const snapSummary = p.episodes[0].summary;
    applySeriesMemoryUpdates(p, p.episodes[0], { episodeSummary: 'SHOULD_NOT_OVERWRITE', characters: [{ name: 'NewChar', role: 'X', appearance: 'Y' }] });
    assert.equal(p.episodes[0].summary, snapSummary);
    assert.equal(p.series.characters.length, 1);

    // character_sheet.png persistence is disabled on legacy series
    const art1 = path.join(tmpRoot, 'art1');
    await mkdir(art1, { recursive: true });
    await writeFile(path.join(art1, 'character_sheet.png'), Buffer.alloc(2048, 0x55));
    await persistSeriesCharacterSheet(p, art1, 'watercolor');
    assert.equal(await stageSeriesCharacterSheet(p, path.join(tmpRoot, 'art2'), 'watercolor'), false);

    // updateProject voice switch keeps legacy syncList behavior on legacy series
    const switched = updateProject(p, { voice: 'gemini-Orus' }, styles);
    assert.equal(switched.episodes[0].shots[0].speaker, undefined);
  } finally {
    await deleteProject(legacy.id);
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
