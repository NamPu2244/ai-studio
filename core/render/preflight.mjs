// Unified Single-Browser Pre-Flight QA + Stills + Readcheck + Events Extractor for Lemo Studio.
// Replaces 3 separate headless Chromium launches (still.mjs + readcheck.mjs + events.mjs) with ONE browser pass!
// Usage:
//   node core/render/preflight.mjs <demoDir> [--size 1920x1080] [--stills-dir <dir>] [--events-out <file>]
//     [--times 1.2,4.5,8.9] [--thai-cps 12] [--latin-cps 15] [--cjk-cps 4.5] [--step 0.04] [--json-out <file>]
import fs from 'node:fs';
import path from 'node:path';
import { openDemo, closeServer, requireDemo, takeSize, GL_LOST_HELP, glLost } from './page.mjs';

const args = process.argv.slice(2);
const { w: W, h: H } = takeSize(args);
const take = (k, d = '') => {
  const i = args.indexOf(k);
  if (i < 0) return d;
  const val = args[i + 1];
  args.splice(i, 2);
  return val ?? d;
};

const stillsDir = take('--stills-dir', '');
const eventsOut = take('--events-out', '');
const jsonOut = take('--json-out', '');
const timesRaw = take('--times', '');
const prefix = take('--prefix', 't_');
const Q = take('--q', '');
const STEP = Number(take('--step', '0.04')) || 0.04;
const LATIN = Number(take('--latin-cps', '15')) || 15;
const CJK = Number(take('--cjk-cps', '4.5')) || 4.5;
const THAI = Number(take('--thai-cps', '12')) || 12;
const PAD = Number(take('--pad', '1.5')) || 1.5;
const MIN = Number(take('--min', '1.5')) || 1.5;

const dir = args[0];
requireDemo(dir);

const times = timesRaw
  ? timesRaw.split(',').map(s => s.trim()).filter(Boolean).filter(s => Number.isFinite(Number(s)) && Number(s) >= 0)
  : ['0.5'];

if (stillsDir) fs.mkdirSync(stillsDir, { recursive: true });

const { browser, page } = await openDemo(dir, { w: W, h: H, q: Q, warnings: true, gl: true });

const result = {
  dur: 0,
  stills: [],
  eventsCount: 0,
  hasTexts: false,
  hasEv: false,
  glLost: null,
  readcheck: { checked: false, passed: true, bad: [] },
  layoutAudit: { overlaps: [], sightlineBlocked: [], textOverlaps: [] },
};

try {
  // 1. Inspect runtime exports (window.DUR, window.EV, window.TEXTS)
  const meta = await page.evaluate(() => {
    const rawEv = Array.isArray(window.EV) ? window.EV : [];
    const safeEv = rawEv.filter(x => x && typeof x === 'object').map(x => ({
      t: Number(x.t),
      type: String(x.type ?? x.kind ?? x.name ?? x.sfx ?? 'whoosh'),
      ...(x.gain !== undefined ? { gain: Number(x.gain) } : {}),
      ...(x.pan !== undefined ? { pan: Number(x.pan) } : {}),
    })).filter(x => Number.isFinite(x.t));
    return {
      dur: Number.isFinite(Number(window.DUR)) ? Number(window.DUR) : 0,
      hasTexts: typeof window.TEXTS === 'function',
      hasEv: Array.isArray(window.EV),
      ev: safeEv,
    };
  });

  result.dur = meta.dur;
  result.hasTexts = meta.hasTexts;
  result.hasEv = meta.hasEv;
  result.eventsCount = meta.ev.length;

  if (eventsOut && meta.ev.length) {
    fs.mkdirSync(path.dirname(path.resolve(eventsOut)), { recursive: true });
    fs.writeFileSync(eventsOut, JSON.stringify({ dur: meta.dur, ev: meta.ev }));
  }

  // 2. Capture midpoint stills + live 3D/2D overlap & sightline audit (and verify WebGL stays alive)
  const seenOverlapKeys = new Set();
  const seenSightKeys = new Set();
  const seenTextOvKeys = new Set();
  if (stillsDir) {
    for (const ts of times) {
      const tNum = Number(ts);
      const frameAudit = await page.evaluate(async t => {
        await window.render(t);
        const out = { overlaps: [], sightlineBlocked: [], textOverlaps: [] };
        if (typeof window.SCENE_AUDIT === 'function') {
          try {
            const a = window.SCENE_AUDIT(t) || {};
            if (Array.isArray(a.overlaps)) out.overlaps = a.overlaps.slice(0, 6);
            if (Array.isArray(a.sightlineBlocked)) out.sightlineBlocked = a.sightlineBlocked.slice(0, 6);
          } catch {}
        }
        if (typeof window.TEXTS === 'function') {
          try {
            const rawBoxes = (window.TEXTS(t) || []).filter(b => b && Number.isFinite(b.x0) && Number.isFinite(b.y0) && Number.isFinite(b.x1) && Number.isFinite(b.y1) && b.x1 > b.x0 && b.y1 > b.y0);
            for (let i = 0; i < rawBoxes.length; i++) {
              const a = rawBoxes[i];
              for (let j = i + 1; j < rawBoxes.length; j++) {
                const b = rawBoxes[j];
                if (a.id && b.id && a.id === b.id) continue;
                const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
                const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
                const inter = ix * iy;
                if (inter <= 0) continue;
                const minArea = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
                if (minArea > 0 && inter / minArea >= 0.20) {
                  out.textOverlaps.push({ a: a.id || a.text?.slice(0, 18) || 'boxA', b: b.id || b.text?.slice(0, 18) || 'boxB', pct: Math.round((inter / minArea) * 100) });
                }
              }
            }
          } catch {}
        }
        return out;
      }, tNum);

      for (const ov of frameAudit.overlaps || []) {
        const k = `${ov.a}|${ov.b}`;
        if (!seenOverlapKeys.has(k) && result.layoutAudit.overlaps.length < 6) {
          seenOverlapKeys.add(k);
          result.layoutAudit.overlaps.push({ t: tNum, ...ov });
        }
      }
      for (const sb of frameAudit.sightlineBlocked || []) {
        const k = `${sb.prop}|${sb.actor}`;
        if (!seenSightKeys.has(k) && result.layoutAudit.sightlineBlocked.length < 6) {
          seenSightKeys.add(k);
          result.layoutAudit.sightlineBlocked.push({ t: tNum, ...sb });
        }
      }
      for (const to of frameAudit.textOverlaps || []) {
        const k = `${to.a}|${to.b}`;
        if (!seenTextOvKeys.has(k) && result.layoutAudit.textOverlaps.length < 6) {
          seenTextOvKeys.add(k);
          result.layoutAudit.textOverlaps.push({ t: tNum, ...to });
        }
      }

      const fname = `${prefix}${ts}.jpg`;
      const fpath = path.join(stillsDir, fname);
      await page.screenshot({ path: fpath, type: 'jpeg', quality: 92, timeout: 60000 });
      const lost = await glLost(page);
      if (lost) {
        fs.rmSync(fpath, { force: true });
        result.glLost = `the WebGL context (${lost}) was lost by t = ${ts} s: ${GL_LOST_HELP}`;
        break;
      }
      result.stills.push(fname);
    }
  }

  // 3. Run integrated readcheck if page exports window.TEXTS (same Chromium, zero extra boot!)
  if (meta.hasTexts && meta.dur > 0 && !result.glLost) {
    const rcRaw = await page.evaluate(async ({ STEP }) => {
      const VW = innerWidth, VH = innerHeight, seen = {}, partial = {}, passing = {};
      const effStep = window.DUR / STEP > 1400 ? window.DUR / 1400 : STEP;
      for (let t = 0; t <= window.DUR; t += effStep) {
        await window.render(t);
        const vis = new Set();
        for (const b of window.TEXTS(t) || []) {
          if (!b || typeof b !== 'object') continue;
          const id = String(b.id ?? '');
          const txt = String(b.text ?? '');
          const key = id + '\u0000' + txt;
          if (b.pass) { passing[key] ??= { id, text: txt, t0: t }; continue; }
          const padY = /[\u0E00-\u0E7F]/.test(txt) ? 4 : 0;
          const validBox = Number.isFinite(b.x0) && Number.isFinite(b.y0) && Number.isFinite(b.x1) && Number.isFinite(b.y1) && b.x1 > b.x0 && b.y1 > b.y0;
          if (!validBox || !(b.x0 >= 0 && b.y0 >= padY && b.x1 <= VW && b.y1 <= VH - padY)) {
            partial[key] ??= { id, text: txt, t0: t };
            continue;
          }
          vis.add(key);
          const s = seen[key] ??= { id, text: txt, t0: t, run: 0, done: false };
          if (!s.done) s.run = Math.min(t + effStep, window.DUR) - s.t0;
        }
        for (const k in seen) if (!vis.has(k)) seen[k].done = true;
      }
      for (const k in partial) if (seen[k]) delete partial[k];
      return { seen: Object.values(seen), partial: Object.values(partial), passing: Object.values(passing) };
    }, { STEP });

    const isCJK = ch => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(ch);
    const isThai = ch => /\p{Script=Thai}/u.test(ch);
    const isMark = ch => /\p{M}/u.test(ch);
    const need = text => {
      let cjk = 0, thai = 0, other = 0;
      for (const ch of text) {
        if (/\s/.test(ch) || isMark(ch)) continue;
        if (isCJK(ch)) cjk++;
        else if (isThai(ch)) thai++;
        else other++;
      }
      return Math.max(MIN, cjk / CJK + thai / THAI + other / LATIN + PAD);
    };

    const totalTextBlocks = rcRaw.seen.length + rcRaw.partial.length + rcRaw.passing.length;
    result.readcheck.checked = totalTextBlocks > 0;
    const bad = [];
    for (const s of rcRaw.seen) {
      const n = need(s.text);
      if (s.run < n - 1e-6) {
        bad.push(`BAD ${s.id} at ${s.t0.toFixed(2)}s need ${n.toFixed(2)}s got ${s.run.toFixed(2)}s ${JSON.stringify(s.text.slice(0, 24))}`);
      }
    }
    for (const s of rcRaw.partial) {
      bad.push(`BAD ${s.id} at ${s.t0.toFixed(2)}s outside frame/clipped ${JSON.stringify(s.text.slice(0, 24))}`);
    }
    result.readcheck.bad = bad;
    result.readcheck.passed = bad.length === 0;
  }
} finally {
  await browser.close().catch(() => {});
  closeServer();
}

const serialized = JSON.stringify(result);
if (jsonOut) {
  fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
  fs.writeFileSync(jsonOut, serialized);
}
console.log(serialized);
if (result.glLost) process.exit(1);
