import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { catalog, findStyle } from '../studio/store.mjs';
import {
  cleanCoverUi, coverDefaults, coverFontKey, isImageFile, makeCoverArtPrompt, pickArt, COVER_SCALES, COVER_BASE, cleanComp, cleanPatch, applyPatchToUi, parseChatReply, lookPhrase, COVER_LAYOUTS,
} from '../studio/cover.mjs';
import { LAYOUTS, normalizeComp } from '../studio/public/js/cover-layout.js';

const project = (over = {}) => ({
  id: 'p-test', type: 'standalone', title: 'Test', treatment: 'ผีในโรงเรียนกลัวเด็ก — หนังสั้นคอมเมดี้อบอุ่น ความยาว 90 วินาที',
  style: 'ukiyoe', shots: [{ title: 'ผีใหม่สายขี้ขลาด', visual: 'a tiny translucent mint-cyan ghost with a cracked eye in a Thai school corridor' }],
  series: { characters: [] }, ...over,
});

test('cover title starts from the treatment lead clause, not the placeholder project title', () => {
  const p = project();
  assert.equal(coverDefaults(p, p).title, 'ผีในโรงเรียนกลัวเด็ก');
  const q = project({ treatment: '', title: 'วิวัฒนาการของโลก' });
  assert.equal(coverDefaults(q, q).title, 'วิวัฒนาการของโลก');
});

test('series cover gets an EP kicker', () => {
  const ep = { id: 'e1', number: 3, title: 'ตอนสาม', treatment: '', shots: [] };
  const p = project({ type: 'series', episodes: [ep] });
  assert.equal(coverDefaults(p, ep).kicker, 'EP 03');
});

test('cleanCoverUi keeps only valid choices', () => {
  const ui = cleanCoverUi({ layout: 'Z', ratio: '1:1', scale: 8, title: 'x'.repeat(500), artStyle: '../evil', selected: { '16:9': 'c1a2b3c4d5', '9:16': '../x' } });
  assert.equal(ui.layout, undefined);
  assert.equal(ui.ratio, undefined);
  assert.equal(ui.scale, undefined);
  assert.equal(ui.title.length, 120);
  assert.equal(ui.artStyle, undefined);
  assert.deepEqual(ui.selected, { '16:9': 'c1a2b3c4d5' });
  assert.deepEqual(cleanCoverUi({ layout: 'B', ratio: '9:16', scale: '4', artStyle: 'my-sketch' }), { layout: 'B', ratio: '9:16', scale: 4, artStyle: 'my-sketch' });
});

test('export sizes: 16:9 -> 1280/1920/3840 wide, 9:16 -> 720/1080/2160 wide', () => {
  for (const [ratio, widths] of [['16:9', [1280, 1920, 3840]], ['9:16', [720, 1080, 2160]]]) {
    const got = [1, 2, 4].map(s => Math.round(COVER_BASE[ratio].w * COVER_SCALES[s].dpr));
    assert.deepEqual(got, widths);
  }
});

test('pickArt prefers the user pick, then the newest of that ratio', () => {
  const state = { art: [{ id: 'a', ratio: '16:9' }, { id: 'b', ratio: '16:9' }, { id: 'c', ratio: '9:16' }], ui: { selected: { '16:9': 'a' } } };
  assert.equal(pickArt(state, '16:9').id, 'a');
  assert.equal(pickArt(state, '16:9', 'b').id, 'b');
  assert.equal(pickArt(state, '9:16').id, 'c');
  assert.equal(pickArt({ art: [], ui: {} }, '16:9'), null);
});

test('serif-led styles get a serif cover face', async () => {
  const styles = await catalog();
  assert.equal(await coverFontKey(findStyle(styles, 'ukiyoe')), 'serif');
});

test('cover art prompt is built from the story and cast, forbids text, and does not ask for film frames', async () => {
  const styles = await catalog();
  const style = findStyle(styles, 'ukiyoe');
  const p = project();
  const prompt = makeCoverArtPrompt({ project: p, target: p, style, styleDigest: 'Essence: woodblock', ratio: '9:16', outPath: 'D:/x/art-1.png', note: 'เน้นผีตัวเล็ก', variant: 2 });
  assert.match(prompt, /D:\/x\/art-1\.png/);
  assert.match(prompt, /9:16 vertical portrait/);
  assert.match(prompt, /NO text/);
  assert.match(prompt, /cracked eye/);          // character detail comes from the storyboard visuals
  assert.match(prompt, /เน้นผีตัวเล็ก/);        // user direction is passed through
  assert.match(prompt, /Variation #2/);
  assert.doesNotMatch(prompt, /poster\.jpg|stills|film\.mp4/);
});

test('isImageFile accepts real PNG/JPEG bytes only', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cover-test-'));
  try {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(9000)]);
    await writeFile(path.join(dir, 'a.png'), png);
    await writeFile(path.join(dir, 'b.png'), Buffer.alloc(9000, 65));
    await writeFile(path.join(dir, 'c.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    assert.equal(await isImageFile(path.join(dir, 'a.png')), true);
    assert.equal(await isImageFile(path.join(dir, 'b.png')), false);
    assert.equal(await isImageFile(path.join(dir, 'c.png')), false);
    assert.equal(await isImageFile(path.join(dir, 'missing.png')), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('cleanComp clamps numbers, rejects bad enums and bad colours', () => {
  const c = cleanComp({ anchorX: 'up', anchorY: 'top', zoom: 9, titleScale: 0.1, scrim: '0.5', flip: 'yes', accent: '#ABCDEF', ink: 'red', paper: '' });
  assert.deepEqual(c, { anchorY: 'top', zoom: 2, titleScale: 0.6, scrim: 0.5, accent: '#abcdef', paper: '' });
});

test('cleanPatch drops anything that is not composition (no way to ask for a new picture)', () => {
  const p = cleanPatch({ layout: 'Z', fontKey: 'hand', title: 'ผีใหม่', prompt: 'draw a dragon', image: 'x.png', artPick: 'newest', comp: { flip: true, evil: 1 } });
  assert.deepEqual(p, { fontKey: 'hand', title: 'ผีใหม่', artPick: 'newest', comp: { flip: true } });
});

test('applyPatchToUi writes comp to the viewed ratio only, or both when asked', () => {
  const ui = { layout: 'A', comp: { '16:9': { zoom: 1.2 } } };
  const one = applyPatchToUi(ui, { comp: { flip: true } }, '9:16');
  assert.deepEqual(one.comp, { '16:9': { zoom: 1.2 }, '9:16': { flip: true } });
  const both = applyPatchToUi(ui, { comp: { flip: true }, both: true, layout: 'C' }, '9:16');
  assert.equal(both.layout, 'C');
  assert.deepEqual(both.comp['16:9'], { zoom: 1.2, flip: true });
  assert.equal(ui.comp['9:16'], undefined);
});

test('parseChatReply reads fenced or chatty JSON, flags needsNewArt, and rejects garbage', () => {
  const r = parseChatReply(['ได้เลย', '```json', '{"reply":"ย้ายข้อความขึ้นบน","patch":{"comp":{"anchorY":"top"}},"needsNewArt":false}', '```'].join('\n'));
  assert.equal(r.reply, 'ย้ายข้อความขึ้นบน');
  assert.deepEqual(r.patch, { comp: { anchorY: 'top' } });
  const n = parseChatReply('{"reply":"ต้องวาดใหม่","patch":{},"needsNewArt":true,"artNote":"night scene"}');
  assert.equal(n.needsNewArt, true);
  assert.equal(n.artNote, 'night scene');
  assert.equal(parseChatReply('no json here'), null);
  assert.equal(parseChatReply('{broken'), null);
});

test('the cover art prompt locks the look the treatment names and lists the clip frames as references', async () => {
  const st = findStyle(await catalog(), 'ukiyoe');
  const treatment = 'ผีในโรงเรียนกลัวเด็ก — หนังสั้นคอมเมดี้อบอุ่นสไตล์ 2.5D Pixel Art (HD-2D) ความยาว 90 วินาที';
  assert.equal(lookPhrase(treatment), '2.5D Pixel Art (HD-2D)');
  const prompt = makeCoverArtPrompt({ project: project({ treatment }), target: project({ treatment }), style: st, styleDigest: 'ink wash', ratio: '16:9', outPath: '/w/a.png', refs: ['/w/refs/look-1.jpg'], clipLook: true });
  assert.match(prompt, /LOOK LOCK[^\n]*"2\.5D Pixel Art \(HD-2D\)"/);
  assert.match(prompt, /\/w\/refs\/look-1\.jpg/);
  assert.doesNotMatch(prompt, /ink wash/);
  const other = makeCoverArtPrompt({ project: project(), target: project(), style: st, styleDigest: 'ink wash', ratio: '16:9', outPath: '/w/a.png', refs: [], clipLook: false });
  assert.match(other, /ink wash/);
  assert.doesNotMatch(other, /LOOK LOCK/);
});

test('the layouts the UI offers and the layouts the server accepts are the same list', () => {
  assert.deepEqual(LAYOUTS.map(l => l.id), COVER_LAYOUTS);
  assert.equal(COVER_LAYOUTS.length, 7);
  assert.deepEqual(cleanCoverUi({ layout: 'G' }), { layout: 'G' });
  assert.deepEqual(cleanCoverUi({ layout: 'H' }), {});
});

test('title position (titleX / titleY) is clamped the same on the server and in the layout engine', () => {
  assert.deepEqual(cleanComp({ titleX: 12.5, titleY: -99 }), { titleX: 12.5, titleY: -60 });
  assert.deepEqual(cleanComp({ titleX: 'abc', titleY: '' }), {});
  const c = normalizeComp({ titleX: 99, titleY: -3 });
  assert.equal(c.titleX, 60);
  assert.equal(c.titleY, -3);
  assert.deepEqual([normalizeComp({}).titleX, normalizeComp({}).titleY], [0, 0]); // unset = the layout's own anchor position
  assert.deepEqual(cleanPatch({ comp: { titleX: 5, titleY: 0 } }).comp, { titleX: 5, titleY: 0 });
});
