import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCastVoiceBindings,
  applyCharacterUpdates,
  buildCastContextForEpisode,
  findMatchingCharacter,
  parseCastRigSlugs,
  resolveCharacterAtEpisode,
} from '../studio/cast-engine.mjs';
import { catalog, createProject, deleteProject, isSynthVoiceId, updateProject } from '../studio/store.mjs';
import { makeGenerateCastPrompt, makePlanPrompt, makeSyncCastPrompt, makeVisualPrompt } from '../studio/prompts.mjs';
import { seriesCastDir } from '../studio/jobs/qa.mjs';

test('cast-engine: creates new characters, deduplicates across Thai/English aliases & honorifics, skips generic extras', () => {
  const series = { premise: 'โลกหลับใหล', characters: [], castHistory: [] };

  // EP 1 introduces Claus + Guard Uncle + unnamed extra
  const r1 = applyCharacterUpdates(series, [
    {
      name: 'คลอส',
      aliases: ['Claus', 'ผู้ตื่น'],
      role: 'ตัวเอก',
      importance: 'main',
      appearance: 'ชายหนุ่มผมดำสั้น เสื้อแจ็คเก็ตสีกรมท่า',
      voiceId: 'clone-him',
      voiceNote: 'สุขุม ชัดเจน',
      status: 'alive',
    },
    {
      name: 'ลุงยาม',
      aliases: ['Guard Uncle'],
      role: 'ยามประจำตึก',
      importance: 'supporting',
      appearance: 'ชายสูงวัยชุด รปภ. สีเทา ถือไฟฉาย',
      status: 'alive',
    },
    {
      name: 'ชาวบ้าน',
      importance: 'minor',
      role: 'คนเดินถนน',
    },
  ], { epNumber: 1, isValidVoiceId: isSynthVoiceId });

  assert.equal(r1.changed, true);
  assert.equal(r1.characters.length, 2, 'Generic extra "ชาวบ้าน" must be skipped');
  assert.equal(r1.report.skippedExtras.length, 1);
  assert.equal(r1.characters[0].slug, 'claus');
  assert.equal(r1.castHistory.length, 1, 'Snapshot must be pushed for 1-click undo');

  // EP 2 references Claus by English alias "Claus" and Thai honorific "คุณคลอส" -> MUST NOT duplicate!
  const r2 = applyCharacterUpdates(
    { ...series, characters: r1.characters, castHistory: r1.castHistory },
    [
      { name: 'Claus', eventSummary: 'ออกตามหาผู้ตื่นคนอื่นในห้างร้าง' },
      { name: 'คุณคลอส', aliases: ['ชายชุดกรม'], faction: 'ผู้ตื่นรุ่นแรก' },
    ],
    { epNumber: 2, isValidVoiceId: isSynthVoiceId }
  );

  assert.equal(r2.characters.length, 2, 'Aliases/honorifics must match existing Claus without creating duplicates');
  const claus = findMatchingCharacter(r2.characters, 'ผู้ตื่น');
  assert.ok(claus);
  assert.equal(claus.faction, 'ผู้ตื่นรุ่นแรก');
  assert.ok(claus.aliases.includes('ชายชุดกรม'));
  assert.equal(claus.lastSeenEp, 2);
});

test('cast-engine: episode-aware death, visual evolution variants (base locked), and time-safe earlier EP edits', () => {
  let series = { premise: '', characters: [], castHistory: [] };

  // EP 1: both alive
  let res = applyCharacterUpdates(series, [
    { name: 'คลอส', aliases: ['Claus'], importance: 'main', appearance: 'แจ็คเก็ตกรมท่า กางเกงดำ', status: 'alive' },
    { name: 'ลุงยาม', aliases: ['Uncle Som'], importance: 'supporting', appearance: 'ชุดยามสีเทา', status: 'alive' },
  ], { epNumber: 1 });
  series = { ...series, characters: res.characters, castHistory: res.castHistory };

  // EP 4: Guard Uncle dies + Claus gets a black rune mark visual evolution
  res = applyCharacterUpdates(series, [
    {
      name: 'ลุงยาม',
      status: 'dead',
      cause: 'ถูกเงามืดกลืนกิน',
      location: 'ลานจอดรถชั้นใต้ดิน',
      how: 'เงาของลุงยามแยกตัวออกจากร่างและโจมตีลุงยามในความมืด',
      killerOrSource: 'เงามืดโนคเทรีย',
    },
    {
      name: 'คลอส',
      visualChange: 'รอยอักขระรูนสีดำเรืองแสงที่อกซ้าย',
      appearance: 'ข้อความใหม่ที่ไม่ควรไปลบชุดต้นแบบ',
      eventSummary: 'ปลุกรอยรูนบนอกซ้ายครั้งแรก',
    },
  ], { epNumber: 4 });
  series = { ...series, characters: res.characters, castHistory: res.castHistory };

  const uncle = findMatchingCharacter(series.characters, 'ลุงยาม');
  const claus = findMatchingCharacter(series.characters, 'คลอส');

  // Latest status overwritten clearly
  assert.equal(uncle.status, 'dead');
  assert.equal(uncle.fate.ep, 4);
  assert.equal(uncle.fate.cause, 'ถูกเงามืดกลืนกิน');
  assert.equal(uncle.fate.location, 'ลานจอดรถชั้นใต้ดิน');

  // Base appearance stays locked; visual evolution recorded as variant!
  assert.equal(claus.appearance, 'แจ็คเก็ตกรมท่า กางเกงดำ');
  assert.equal(claus.variants.length, 1);
  assert.equal(claus.variants[0].sinceEp, 4);
  assert.match(claus.variants[0].label, /รอยอักขระรูนสีดำ/);

  // Time-safe resolution: EP 2 still sees Uncle ALIVE and Claus WITHOUT EP 4 rune!
  const uncleAtEp2 = resolveCharacterAtEpisode(uncle, 2);
  assert.equal(uncleAtEp2.status, 'alive');
  assert.equal(uncleAtEp2.fate, null);
  const clausAtEp2 = resolveCharacterAtEpisode(claus, 2);
  assert.equal(clausAtEp2.activeVariants.length, 0);

  // EP 5 sees Uncle DEAD (with continuity warning) and Claus WITH rune variant!
  const uncleAtEp5 = resolveCharacterAtEpisode(uncle, 5);
  assert.equal(uncleAtEp5.status, 'dead');
  assert.equal(uncleAtEp5.fate.ep, 4);
  const clausAtEp5 = resolveCharacterAtEpisode(claus, 5);
  assert.equal(clausAtEp5.activeVariants.length, 1);

  const ctxEp5 = buildCastContextForEpisode(series.characters, 5, { focusText: 'คลอสเดินผ่านลานจอดรถนึกถึงลุงยาม' });
  const ctxUncle = ctxEp5.activeCast.find(c => c.slug === uncle.slug);
  assert.ok(ctxUncle?.continuityWarning?.includes('DECEASED'));

  // Re-editing EP 2 with an alive event MUST NOT accidentally resurrect Uncle's EP 4 death!
  const resReEdit = applyCharacterUpdates(series, [
    { name: 'ลุงยาม', status: 'alive', eventSummary: 'ยืนเฝ้าหน้าตึกตอนเช้า' },
  ], { epNumber: 2 });
  const uncleAfter = findMatchingCharacter(resReEdit.characters, 'ลุงยาม');
  assert.equal(uncleAfter.status, 'dead', 'Editing EP 2 must NOT erase death in EP 4');
  assert.equal(uncleAfter.fate.ep, 4);
});

test('cast-engine: lock protection prevents AI overwrite & voice binding maps shots automatically', () => {
  const lockedChar = {
    id: 'ch-1',
    slug: 'lira',
    name: 'ลีร่า',
    aliases: ['Lira'],
    importance: 'main',
    appearance: 'ชุดคลุมสีฟ้า',
    voiceId: 'gemini-Kore',
    status: 'alive',
    locked: true,
    events: [],
  };

  const res = applyCharacterUpdates(
    { premise: '', characters: [lockedChar], castHistory: [] },
    [{ name: 'ลีร่า', status: 'dead', cause: 'อุบัติเหตุ', faction: 'ฝ่ายร้าย' }],
    { epNumber: 3, isValidVoiceId: isSynthVoiceId }
  );

  assert.equal(res.changed, false);
  assert.deepEqual(res.report.skippedLocked, ['ลีร่า']);
  assert.equal(res.characters[0].status, 'alive', 'Locked character must not be overwritten by AI');

  // Auto voice binding on shots
  const bound = applyCastVoiceBindings([
    { title: 'S1', voice: 'สวัสดี', speaker: 'ลีร่า' },
    { title: 'S2', voice: 'ไปกันเถอะ', speaker: '', character: 'lira' },
    { title: 'S3', voice: 'ผู้บรรยายเล่า', speaker: '' },
    { title: 'S4', voice: 'เสียงระบุเอง', speaker: 'clone-him' },
  ], res.characters, { isValidVoiceId: isSynthVoiceId });

  assert.equal(bound[0].speaker, 'gemini-Kore');
  assert.equal(bound[1].speaker, 'gemini-Kore');
  assert.equal(bound[2].speaker, '');
  assert.equal(bound[3].speaker, 'clone-him');
});

test('cast-engine: parseCastRigSlugs, per-style cast isolation, and series prompts include append-only rules', async () => {
  const sampleCastJs = `
    export const CAST_MANIFEST = {
      claus: { name: 'คลอส', variants: ['default', 'rune_mark'] },
      guard_uncle: { name: 'ลุงยาม', variants: ['default'] },
    };
    export function createCastActor(scene, slug, opts) {
      switch (slug) {
        case 'claus': return null;
        case 'guard_uncle': return null;
      }
    }
  `;
  const slugs = parseCastRigSlugs(sampleCastJs);
  assert.deepEqual(slugs.sort(), ['claus', 'guard_uncle']);

  // Per-style cast directory isolation
  const d1 = seriesCastDir('p-1234', 'hd-2d');
  const d2 = seriesCastDir('p-1234', 'my-cozy-diorama');
  assert.notEqual(d1, d2);

  // Prompt builders include living cast rules & append-only contract
  const styles = await catalog();
  const cozy = styles.find(s => s.slug === 'cozy-diorama') || styles[0];
  const proj = await createProject({ title: '__cast_unit_test__', type: 'series', style: cozy.key }, styles);
  try {
    const updated = updateProject(proj, {
      series: {
        premise: 'โลกที่ทุกคนหลับ',
        characters: [
          { slug: 'claus', name: 'คลอส', importance: 'main', appearance: 'แจ็คเก็ตกรม', status: 'alive', voiceId: 'clone-him' },
          { slug: 'lira', name: 'ลีร่า', importance: 'main', appearance: 'ผ้าคลุมฟ้า', status: 'alive' },
        ],
      },
    }, styles);
    const ep = updated.episodes[0];

    const planP = makePlanPrompt(updated, ep, cozy, '/tmp/run');
    assert.match(planP, /LIVING CAST CONTINUITY/);
    assert.match(planP, /characterUpdates/);

    const visP = makeVisualPrompt(updated, ep, cozy, '/tmp/run', { totalDuration: 10, outroHold: 1, shots: [] }, {
      hasCastRig: true,
      existingRigSlugs: ['claus'],
    });
    assert.match(visP, /APPEND-ONLY CAST CONTRACT/);
    assert.match(visP, /NEW CHARACTERS TO APPEND TO \.\/cast\.js: \[lira\]/);

    const genCastP = makeGenerateCastPrompt(updated, cozy, '/tmp/run', {
      existingRigSlugs: ['claus'],
      targetChars: updated.series.characters,
    });
    assert.match(genCastP, /APPEND-ONLY RULE/);
    assert.match(genCastP, /lira/);

    const syncP = makeSyncCastPrompt(updated, cozy);
    assert.match(syncP, /RETROACTIVE SCAN MODE/);
  } finally {
    await deleteProject(proj.id);
  }
});
