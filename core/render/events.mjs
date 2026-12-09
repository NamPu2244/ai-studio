// Export sound-effect events: node core/render/events.mjs <demo> [--q 'content=content_alt.json'] [--out <file>] [--size 1920x1080]
// Writes <demo>/events.json by default; with different content, pass parameters to the page with --q and write elsewhere with --out, so the main film's event list isn't overwritten
import fs from 'fs'; import path from 'path';
import { openDemo, closeServer, requireDemo, takeSize } from './page.mjs';
const args = process.argv.slice(2), { w, h } = takeSize(args), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = args[0]; requireDemo(dir);
const Q = opt('--q', '') || '', out = opt('--out', path.join(dir, 'events.json'));
if (!out) { console.error('bad --out: expected a file path'); process.exit(2); }
const { browser, page } = await openDemo(dir, { w, h, q: Q, gl: false });   // reads the timeline, draws nothing
let ev;
try {
  ev = await page.evaluate(() => {
    const raw = Array.isArray(window.EV) ? window.EV : [];
    const safeEv = raw.filter(x => x && typeof x === 'object').map(x => ({
      t: Number(x.t),
      type: String(x.type ?? x.kind ?? x.name ?? x.sfx ?? 'whoosh'),
      ...(x.gain !== undefined ? { gain: Number(x.gain) } : {}),
      ...(x.pan !== undefined ? { pan: Number(x.pan) } : {}),
    })).filter(x => Number.isFinite(x.t));
    return { dur: Number.isFinite(Number(window.DUR)) ? Number(window.DUR) : 0, ev: safeEv };
  });
} finally {
  await browser.close().catch(() => {});
  closeServer();
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, JSON.stringify(ev, null, 0));
console.log('events', ev.ev.length, 'dur', ev.dur, '→', out);
