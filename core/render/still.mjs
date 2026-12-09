// Render stills: node core/render/still.mjs <demo> <t> [<t> ...] [--range a:b:step] [--q 'k=v&..'] [--prefix t_] [--out dir] [--size 1920x1080]
// <demo> = the folder that holds index.html (e.g. styles/<slug>/demo, films/<name>); the page must expose window.READY and window.render(t).
// A page error or a 404 on a required file exits immediately (non-zero); giving no time points is a usage error
import fs from 'fs'; import path from 'path';
import { openDemo, closeServer, requireDemo, takeSize, GL_LOST_HELP, glLost } from './page.mjs';
const args = process.argv.slice(2);
const take = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const { w, h } = takeSize(args), out = take('--out'), q = take('--q') || '', prefix = take('--prefix') || 't_', rg = take('--range');
const [dir, ...times] = args;
requireDemo(dir);
if (rg) {
  const [a, b, st] = rg.split(':').map(Number);
  if (![a, b, st].every(Number.isFinite) || !(st > 0) || b < a || a < 0) { console.error(`bad --range "${rg}": use a:b:step with step > 0 (e.g. 0:50:2.5)`); process.exit(2); }
  const prec = st < 0.01 ? 4 : 2;
  const steps = Math.floor((b - a) / st + 1e-9);
  for (let k = 0; k <= steps; k++) times.push((a + k * st).toFixed(prec));
}
if (!times.length || times.some(t => !Number.isFinite(Number(t)) || Number(t) < 0)) { console.error('usage: node core/render/still.mjs <demo> <t> [<t> ...] [--range a:b:step] [--q k=v] [--prefix t_] [--out dir] [--size WxH]'); process.exit(2); }
const outDir = out || path.join(dir, 'stills'); fs.mkdirSync(outDir, { recursive: true });
const { browser, page } = await openDemo(dir, { w, h, q, warnings: true });   // one page, many stills
let failed = false;
try {
  for (const ts of times) {
    const t0 = Date.now();
    await page.evaluate(t => window.render(t), Number(ts));
    const f = path.join(outDir, `${prefix}${ts}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 92, timeout: 60000 }); console.log(f, Date.now() - t0 + 'ms');
    const lost = await glLost(page);   // see WATCH_GL_LOST in browser.mjs
    if (lost) { fs.rmSync(f, { force: true }); console.error(`the WebGL context (${lost}) was lost by t = ${ts} s (that still is not kept): ${GL_LOST_HELP}`); failed = true; break; }
  }
} finally {
  await browser.close().catch(() => {});
  closeServer();
}
if (failed) process.exit(1);
