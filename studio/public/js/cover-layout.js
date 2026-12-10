/**
 * Cover (thumbnail) layout engine for Lemo Studio.
 *
 * One module, two consumers: the in-app modal preview and the headless export page (cover-export.html).
 * Both call mountCover(host, spec), so the preview and the exported PNG cannot drift apart.
 *
 * Everything is sized in container units (cqw/cqh), so the cover looks the same at any pixel size.
 * Thai is broken into lines by us (Intl.Segmenter + measured widths), never by CSS: `text-wrap: balance`
 * crashes headless Chromium on long Thai inline-block text, and plain wrapping leaves orphans like "ตี / สี่".
 *
 * spec = { layout: 'A'..'G', ratio: '16:9'|'9:16', title, kicker, sub, artUrl,
 *          fontKey: 'serif'|'rounded'|'display'|'hand'|'tech'|'sans', guides: boolean,
 *          + composition fields (see COMP_DEFAULTS): anchorX, anchorY, titleX, titleY, focusX, focusY, zoom, flip, titleScale, scrim, accent, paper, ink }
 */

export const LAYOUTS = [
  { id: 'A', name: 'ป้ายพิมพ์ (Cartouche)', hint: 'ป้ายกระดาษขอบหมึกวางทับภาพ เข้ากับงานสไตล์ศิลป์' },
  { id: 'B', name: 'โปสเตอร์ตัวหนา (Poster)', hint: 'ตัวใหญ่ขอบหนา คอนทราสต์สูง อ่านง่ายในภาพย่อ' },
  { id: 'C', name: 'ภาพบนกระดาษ (Split)', hint: 'ภาพใส่กรอบ ข้อความอยู่บนแผ่นกระดาษ ภาพไม่ถูกบัง' },
  { id: 'D', name: 'ภาพยนตร์ (Cinema)', hint: 'แถบดำบนล่างแบบจอหนัง ชื่อเรื่องสีครีมเรืองแสงนุ่ม' },
  { id: 'E', name: 'กระจกฝ้า (Glass)', hint: 'แผ่นกระจกฝ้าโปร่งแสงวางทับภาพ เห็นภาพด้านหลังเบลอๆ' },
  { id: 'F', name: 'ริบบิ้น (Ribbon)', hint: 'แถบสีเอียงพาดขวางภาพ มีแถบคำโปรยสีเข้มต่อใต้แถบ' },
  { id: 'G', name: 'บรรณาธิการ (Editorial)', hint: 'เส้นสีนำสายตา ตัวอักษรใหญ่สะอาดบนไล่เฉดมืด' },
];

export const RATIOS = { '16:9': { w: 1280, h: 720 }, '9:16': { w: 720, h: 1280 } };

/**
 * Safe areas in % of the cover. 16:9 keeps a 5% margin and the bottom-right corner where YouTube draws the duration badge.
 * 9:16 keeps clear of the top bar, the caption and action rail of Reels / TikTok / Shorts.
 * These are conservative editorial estimates, not an official platform spec.
 */
export const SAFE = {
  '16:9': { l: 5, r: 5, t: 5, b: 5, badge: { x: 85, y: 89, w: 15, h: 11, label: 'ป้ายเวลา' } },
  '9:16': { l: 6, r: 14, t: 14, b: 24 },
};

const FONTS = {
  serif: { family: "'Noto Serif Thai', serif", weight: 800 },
  rounded: { family: 'Prompt, sans-serif', weight: 700 },
  display: { family: 'Kanit, Prompt, sans-serif', weight: 800 },
  hand: { family: 'Sriracha, Prompt, cursive', weight: 400 },
  tech: { family: "'Chakra Petch', Prompt, sans-serif", weight: 700 },
  sans: { family: "'IBM Plex Sans Thai', Prompt, sans-serif", weight: 700 },
};
const UI_FONT = 'Prompt, sans-serif';

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const NO_BREAK_BEFORE = /^[.,!?;:)\]}»”’๏ๆฯ%…]/;
const NO_BREAK_AFTER = /[(\[{«“‘]$/;

/** Words of a Thai/Latin string. Punctuation and number glue stay attached so "ม.3" never splits. */
export function tokenize(str) {
  const raw = seg ? [...seg.segment(String(str))].map(x => x.segment) : String(str).split(/(\s+)/);
  const out = [];
  for (const piece of raw) {
    if (/^\s+$/.test(piece)) { if (out.length) out[out.length - 1].space = true; continue; }
    const prev = out[out.length - 1];
    const glue = prev && !prev.space && (NO_BREAK_BEFORE.test(piece) || NO_BREAK_AFTER.test(prev.text) ||
      (/[0-9A-Za-z]$/.test(prev.text) && /^[0-9A-Za-z]/.test(piece)));
    if (glue) prev.text += piece;
    else out.push({ text: piece, space: false });
  }
  return out;
}

let measureCtx;
function widthOf(font, s) {
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return measureCtx.measureText(s).width;
}

/**
 * Break words into the fewest lines that fit maxW, then pick the break points that make the lines
 * closest in width (minimum sum of squared slack). Returns null when a single word is wider than maxW.
 */
export function breakLines(words, font, maxW) {
  const n = words.length;
  if (!n) return [];
  const w = words.map(t => widthOf(font, t.text));
  const sp = widthOf(font, ' ');
  const span = (i, j) => { // words[i..j)
    let total = 0;
    for (let k = i; k < j; k++) total += w[k] + (k > i && words[k - 1].space ? sp : 0);
    return total;
  };
  if (w.some(x => x > maxW)) return null;
  // dp[k][j] = best cost to place the first j words on k lines
  const INF = 1e18;
  let best = null;
  for (let lines = 1; lines <= n; lines++) {
    const dp = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(INF));
    const from = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(-1));
    dp[0][0] = 0;
    for (let k = 1; k <= lines; k++) {
      for (let j = k; j <= n; j++) {
        for (let i = k - 1; i < j; i++) {
          if (dp[k - 1][i] >= INF) continue;
          const lw = span(i, j);
          if (lw > maxW) continue;
          const slack = maxW - lw;
          const cost = dp[k - 1][i] + slack * slack;
          if (cost < dp[k][j]) { dp[k][j] = cost; from[k][j] = i; }
        }
      }
    }
    if (dp[lines][n] < INF) {
      const out = [];
      let j = n;
      for (let k = lines; k >= 1; k--) { const i = from[k][j]; out.unshift(words.slice(i, j)); j = i; }
      best = out.map(ws => ws.map((t, idx) => t.text + (idx < ws.length - 1 && t.space ? ' ' : '')).join(''));
      break;
    }
  }
  return best;
}

/** Largest font size (px) at which `text` fits in w x h, plus its lines. Falls back to the minimum size. */
export function fitText(str, { family, weight, w, h, max, min, lh = 1.28 }) {
  const words = tokenize(str);
  if (!words.length) return { size: 0, lines: [], height: 0, overflow: false };
  let size = max;
  while (size >= min) {
    const lines = breakLines(words, `${weight} ${size}px ${family}`, w);
    if (lines && lines.length * size * lh <= h) return { size, lines, height: lines.length * size * lh, overflow: false };
    size = Math.floor(size * 0.94 * 10) / 10;
  }
  // below the readable minimum: keep shrinking so nothing leaves the box, and flag it so the UI can warn
  for (let sz = min; sz >= Math.max(8, min * 0.45); sz = Math.floor(sz * 0.94 * 10) / 10) {
    const ls = breakLines(words, `${weight} ${sz}px ${family}`, w);
    if (ls && ls.length * sz * lh <= h) return { size: sz, lines: ls, height: ls.length * sz * lh, overflow: true };
  }
  const sz = Math.max(8, min * 0.45);
  const ls = breakLines(words, `${weight} ${sz}px ${family}`, w) || [String(str)];
  return { size: sz, lines: ls, height: ls.length * sz * lh, overflow: true };
}

/** Palette from the art itself: the cover always matches the picture it sits on. */
export function paletteFrom(img) {
  const S = 40;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S);
  const px = g.getImageData(0, 0, S, S).data;
  const buckets = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const k = (px[i] >> 5) << 6 | (px[i + 1] >> 5) << 3 | (px[i + 2] >> 5);
    const b = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    b.n++; b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2];
    buckets.set(k, b);
  }
  const list = [...buckets.values()].map(b => {
    const r = b.r / b.n, gg = b.g / b.n, bb = b.b / b.n;
    const mx = Math.max(r, gg, bb), mn = Math.min(r, gg, bb);
    return { r, g: gg, b: bb, n: b.n, l: (0.2126 * r + 0.7152 * gg + 0.0722 * bb) / 255, s: mx ? (mx - mn) / mx : 0 };
  });
  const rgb = o => `rgb(${Math.round(o.r)},${Math.round(o.g)},${Math.round(o.b)})`;
  const mix = (o, t, to) => `rgb(${[o.r, o.g, o.b].map((v, i) => Math.round(v + (to[i] - v) * t)).join(',')})`;
  const dark = [...list].filter(o => o.l < 0.3).sort((a, b) => b.n - a.n)[0] || { r: 24, g: 22, b: 20 };
  const light = [...list].filter(o => o.l > 0.6).sort((a, b) => b.n - a.n)[0] || { r: 240, g: 232, b: 210 };
  const accent = [...list].filter(o => o.s > 0.35 && o.l > 0.25 && o.l < 0.75).sort((a, b) => (b.s * Math.sqrt(b.n)) - (a.s * Math.sqrt(a.n)))[0] || { r: 200, g: 60, b: 48 };
  const mid = [...list].filter(o => o.l >= 0.15 && o.l <= 0.45).sort((a, b) => b.n - a.n)[0] || dark;
  return {
    ink: mix(dark, 0.55, [10, 10, 12]),
    paper: mix(light, 0.55, [250, 246, 232]),
    paper2: mix(light, 0.25, [225, 210, 175]),
    accent: rgb(accent),
    mid: mix(mid, 0.2, [20, 28, 40]),
  };
}

const CSS = `
.cv .stage{container-type:size}
.cv{position:relative;overflow:hidden;width:100%;background:#222;color:var(--ink)}
.cv[data-ratio="16:9"]{aspect-ratio:16/9}.cv[data-ratio="9:16"]{aspect-ratio:9/16}
.cv .bg{position:absolute;inset:0;background-size:cover;background-repeat:no-repeat}
.cv .ln{display:block;white-space:nowrap}
.cv .abs{position:absolute}
.cv .guide{position:absolute;border:.3cqw dashed rgba(0,255,200,.95);background:rgba(0,255,200,.06);pointer-events:none;z-index:60}
.cv .guide.bad{border-color:rgba(255,70,70,.95);background:rgba(255,70,70,.26)}
.cv .guide i{position:absolute;left:.6cqw;top:.4cqw;font:700 1.6cqw/1 Prompt,sans-serif;color:#fff;background:#000a;padding:.2cqw .5cqw;font-style:normal}
.cv .scrim{position:absolute;inset:0}
.cv .slip{box-sizing:border-box;position:absolute;background:var(--paper);border:.5cqw solid var(--ink);box-shadow:0 0 0 .5cqw var(--paper),0 0 0 .75cqw var(--ink),0 1.2cqw 2.4cqw #0007}
.cv .tab{position:absolute;left:0;top:0;bottom:0;background:var(--mid);border-right:.3cqw solid var(--ink)}
.cv .seal{position:absolute;background:var(--accent);color:var(--paper);text-align:center;border:.25cqw solid var(--ink);transform:rotate(-4deg)}
.cv .chip{position:absolute;background:var(--accent);color:var(--paper);border:.28cqw solid var(--ink);transform:rotate(-2deg);box-shadow:.5cqw .5cqw 0 var(--ink);white-space:nowrap}
.cv .print{position:absolute;border:.45cqw solid var(--ink);outline:.45cqw solid var(--paper);box-shadow:0 0 0 .9cqw var(--ink),0 1.4cqw 2.8cqw #0006;overflow:hidden}
.cv .glass{position:absolute;border-radius:2cqw;background:linear-gradient(135deg,rgba(255,255,255,.2),rgba(12,16,28,.46));backdrop-filter:blur(16px) saturate(1.25);-webkit-backdrop-filter:blur(16px) saturate(1.25);border:.25cqw solid rgba(255,255,255,.5);box-shadow:0 1.2cqw 3cqw #0006}
.cv .mv{position:absolute;inset:0}
.cv .paperbg{position:absolute;inset:0;background:radial-gradient(circle at 30% 20%,#fff4 0,#0000 60%),repeating-linear-gradient(100deg,#0000 0 6px,#00000010 6px 7px),var(--paper)}
`;

function ensureStyle() {
  if (document.getElementById('cover-layout-css')) return;
  const s = document.createElement('style');
  s.id = 'cover-layout-css';
  s.textContent = CSS;
  document.head.appendChild(s);
  if (!document.getElementById('cover-fonts-css')) {
    const l = document.createElement('link');
    l.id = 'cover-fonts-css'; l.rel = 'stylesheet'; l.href = '/core/fonts/fonts.css';
    document.head.appendChild(l);
  }
}

async function loadFonts(fontKey, text) {
  const f = FONTS[fontKey] || FONTS.display;
  const sample = String(text || 'ก');
  await Promise.all([
    document.fonts.load(`${f.weight} 40px ${f.family}`, sample),
    document.fonts.load('600 20px Prompt', sample),
    document.fonts.load('400 20px Prompt', sample),
  ]).catch(() => {});
  await document.fonts.ready;
}

function loadImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lines = (arr, size, lh, extra = '') => arr.map(l => `<span class="ln" style="font-size:${size}px;line-height:${lh}${extra}">${esc(l)}</span>`).join('');

/** Composition: everything about how the cover is arranged that does not need a new picture. Chat and UI both edit this. */
export const COMP_DEFAULTS = { anchorX: 'left', anchorY: 'bottom', titleX: 0, titleY: 0, focusX: 50, focusY: 50, zoom: 1, flip: false, titleScale: 1, scrim: 0.82, accent: '', paper: '', ink: '' };
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const color = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : '');
export function normalizeComp(c = {}) {
  return {
    anchorX: ['left', 'center', 'right'].includes(c.anchorX) ? c.anchorX : 'left',
    anchorY: c.anchorY === 'top' ? 'top' : 'bottom',
    titleX: num(c.titleX, -60, 60, 0), titleY: num(c.titleY, -60, 60, 0),
    focusX: num(c.focusX ?? c.focus, 0, 100, 50), focusY: num(c.focusY, 0, 100, 50),
    zoom: num(c.zoom, 1, 2, 1), flip: c.flip === true, titleScale: num(c.titleScale, 0.6, 1.3, 1),
    scrim: num(c.scrim, 0, 1, 0.82), accent: color(c.accent), paper: color(c.paper), ink: color(c.ink),
  };
}
// flip mirrors the whole picture about its centre (outer layer); zoom and focus then work on the mirrored picture (inner layer)
const artDiv = (spec, c, extra = '') => `<div class="bg" style="${extra}${c.flip ? 'transform:scaleX(-1);' : ''}"><div class="bg" style="background-image:url('${spec.artUrl || ''}');background-position:${c.focusX}% ${c.focusY}%;transform-origin:${c.focusX}% ${c.focusY}%;transform:scale(${c.zoom})"></div></div>`;
const EMPTY = { lines: [], size: 0, height: 0 };
const kickerRow = (k, x, y, size, align) => `<div class="abs" style="left:${x.l}px;width:${x.w}px;top:${y}px;display:flex;justify-content:${align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'}"><div style="font:700 ${size}px/1 ${UI_FONT};letter-spacing:.08em;color:var(--accent);display:flex;gap:${size * 0.5}px;align-items:center;white-space:nowrap"><span style="width:${size * 1.3}px;height:${size * 1.3}px;background:var(--accent);border:2px solid var(--ink);display:inline-block"></span>${esc(k)}</div></div>`;

/** Layout builders. Each gets pixel geometry (W, H) and returns { html, overflow }. Units: px of the base cover. */
function build(spec, W, H, font, c) {
  const R = spec.ratio, p = n => n / 100;
  const safe = SAFE[R];
  const wide = R === '16:9';
  const title = String(spec.title || '').trim();
  const kicker = String(spec.kicker || '').trim();
  const sub = String(spec.sub || '').trim();
  const seal = (title.match(/[ก-ฮA-Za-z0-9]/) || [''])[0];
  const sx = p(safe.l) * W, sr = W - p(safe.r) * W, st = p(safe.t) * H, sb = H - p(safe.b) * H;
  const ts = c.titleScale, top = c.anchorY === 'top', ax = c.anchorX;
  const place = (boxW, inset = 0) => (ax === 'right' ? sr - boxW - inset : ax === 'center' ? sx + (sr - sx - boxW) / 2 : sx + inset);
  let html = '', mv = '', overflow = false; // html: fixed picture-level layers; mv: the text group the user can move (titleX / titleY)
  const L = spec.layout;

  if (L === 'A') {
    const sealOver = p(1.6) * W;
    const slipW = wide ? p(44) * W : sr - sx - (ax === 'right' ? sealOver : 0);
    const padL = (wide ? p(6.2) : p(10.6)) * W, padR = (wide ? p(2.6) : p(4)) * W, padV = (wide ? p(1.8) : p(4)) * W;
    const innerW = slipW - padL - padR - p(1) * W;
    const maxSlipH = wide ? (sb - st) * 0.82 : (sb - st) * 0.62;
    const kSize = wide ? p(1.9) * W : p(3.6) * W;
    const sSize = wide ? p(1.9) * W : p(4) * W;
    const kH = kicker ? kSize * 1.7 : 0;
    const subFit = sub ? fitText(sub, { family: UI_FONT, weight: 400, w: innerW, h: maxSlipH * 0.2, max: sSize, min: sSize * 0.7, lh: 1.35 }) : EMPTY;
    const subBlock = sub ? subFit.height + sSize * 0.7 : 0;
    const titleFit = fitText(title, { ...font, w: innerW, h: maxSlipH - 2 * padV - kH - subBlock, max: (wide ? p(4.6) * W : p(9.6) * W) * ts, min: wide ? p(2.6) * W : p(5.2) * W });
    overflow = titleFit.overflow;
    const slipH = 2 * padV + kH + titleFit.height + subBlock;
    const left = ax === 'right' ? sr - slipW - sealOver : ax === 'center' ? sx + (sr - sx - slipW) / 2 : sx;
    const y = top ? st : sb - slipH - p(1.8) * W;
    const sealSz = wide ? p(5.2) * W : p(10) * W;
    mv += `<div class="slip" style="left:${left}px;top:${y}px;width:${slipW}px;height:${slipH}px">
      <div class="tab" style="width:${padL - p(1.6) * W}px"></div>
      <div class="abs" style="left:${padL}px;top:${padV}px;width:${innerW}px">
        ${kicker ? `<div style="font:700 ${kSize}px/1 ${UI_FONT};letter-spacing:.06em;color:var(--accent);margin-bottom:${kSize * 0.7}px;white-space:nowrap">${esc(kicker)}</div>` : ''}
        <div style="font-family:${font.family};font-weight:${font.weight};color:var(--ink)">${lines(titleFit.lines, titleFit.size, 1.28)}</div>
        ${sub ? `<div style="margin-top:${sSize * 0.7}px;font-family:${UI_FONT};font-weight:400;color:#3b342c">${lines(subFit.lines, subFit.size, 1.35)}</div>` : ''}
      </div>
      ${seal ? `<div class="seal" style="right:${-p(1.4) * W}px;bottom:${-p(1.6) * W}px;width:${sealSz}px;height:${sealSz}px;font:800 ${sealSz * 0.62}px/${sealSz}px ${font.family}">${esc(seal)}</div>` : ''}
    </div>`;
  }

  if (L === 'B') {
    const boxW = wide ? p(62) * W : sr - sx;
    const left = place(boxW);
    const subSize = wide ? p(2.4) * W : p(4.4) * W;
    const kSize = wide ? p(2) * W : p(3.8) * W;
    const chipH = kSize + (wide ? p(1.8) * W : p(3.4) * W);
    const subFit = sub ? fitText(sub, { family: UI_FONT, weight: 600, w: boxW, h: subSize * 3, max: subSize, min: subSize * 0.7, lh: 1.3 }) : EMPTY;
    const subGap = sub ? subSize * 0.5 : 0;
    const chipSpace = kicker ? chipH + kSize * 0.6 : 0;
    let titleTop, titleFit, subTop;
    if (top) {
      titleTop = st + chipSpace;
      titleFit = fitText(title, { family: 'Kanit, Prompt, sans-serif', weight: 800, w: boxW, h: Math.max(40, Math.min((sb - st) * 0.62, sb - titleTop - subFit.height - subGap)), max: (wide ? p(8.6) * W : p(14) * W) * ts, min: wide ? p(4) * W : p(6.5) * W, lh: 1.12 });
      subTop = titleTop + titleFit.height + subGap;
    } else {
      const subBottom = wide ? H - p(6.5) * H : sb;
      subTop = subBottom - subFit.height;
      const titleBottom = subTop - subGap;
      titleFit = fitText(title, { family: 'Kanit, Prompt, sans-serif', weight: 800, w: boxW, h: Math.max(40, titleBottom - (st + chipSpace)), max: (wide ? p(8.6) * W : p(14) * W) * ts, min: wide ? p(4) * W : p(6.5) * W, lh: 1.12 });
      titleTop = titleBottom - titleFit.height;
    }
    overflow = titleFit.overflow;
    const stroke = titleFit.size * 0.07;
    const a = c.scrim;
    const grad = `linear-gradient(to ${top ? 'bottom' : 'top'},rgba(8,10,16,${a}) 0%,rgba(8,10,16,${a * 0.49}) 38%,transparent 68%)`;
    const chipY = st + p(1) * W;
    html += `<div class="scrim" style="background:${grad}"></div>`;
    mv += `${kicker ? `<div class="abs" style="left:${sx + p(1) * W}px;width:${sr - sx - p(2) * W}px;top:${chipY}px;display:flex;justify-content:${ax === 'center' ? 'center' : ax === 'right' ? 'flex-end' : 'flex-start'}"><div class="chip" style="position:relative;font:800 ${kSize}px/1 Kanit,Prompt,sans-serif;padding:${kSize * 0.45}px ${kSize * 0.9}px">${esc(kicker)}</div></div>` : ''}
      <div class="abs" style="left:${left}px;top:${titleTop}px;width:${boxW}px;text-align:${ax};font-family:Kanit,Prompt,sans-serif;font-weight:800;color:#fff7e0;-webkit-text-stroke:${stroke}px var(--ink);paint-order:stroke fill;text-shadow:${stroke}px ${stroke}px 0 var(--ink),${stroke * 1.8}px ${stroke * 1.8}px 0 var(--accent)">${lines(titleFit.lines, titleFit.size, 1.12)}</div>
      ${sub ? `<div class="abs" style="left:${left}px;top:${subTop}px;width:${boxW}px;text-align:${ax};font-family:${UI_FONT};font-weight:600;color:#fff7e0;text-shadow:0 2px 8px #000">${lines(subFit.lines, subFit.size, 1.3)}</div>` : ''}`;
  }

  if (L === 'C') {
    html += '<div class="paperbg"></div>';
    const kSize = wide ? p(1.9) * W : p(3.6) * W, subSize = wide ? p(2.2) * W : p(3.8) * W;
    let pr, tx, tw, ty, zoneH;
    if (wide) {
      tw = p(32) * W;
      const printW = p(54) * W;
      const textRight = ax === 'right';
      pr = { x: textRight ? sx : sr - printW, y: st + p(1) * H, w: printW, h: sb - st - p(2) * H };
      tx = textRight ? sr - tw : sx;
      ty = top ? st + p(4) * H : st + p(14) * H;
      zoneH = sb - ty;
    } else {
      tw = sr - sx; tx = sx;
      if (top) { ty = st + p(1) * H; pr = { x: sx, y: st + p(24) * H, w: tw, h: sb - st - p(24) * H }; zoneH = p(22) * H; }
      else { pr = { x: sx, y: st + p(1) * H, w: tw, h: p(38) * H }; ty = pr.y + pr.h + p(3) * H; zoneH = sb - ty; }
    }
    const subFit = sub ? fitText(sub, { family: UI_FONT, weight: 400, w: tw, h: zoneH * 0.3, max: subSize, min: subSize * 0.7, lh: 1.4 }) : EMPTY;
    const subBlock = sub ? subFit.height + subSize * 0.6 : 0;
    const kBlock = kicker ? kSize * 2 : 0;
    const titleFit = fitText(title, { ...font, w: tw, h: Math.max(30, zoneH - kBlock - subBlock), max: (wide ? p(5.8) * W : p(10) * W) * ts, min: wide ? p(2.8) * W : p(5.2) * W });
    overflow = titleFit.overflow;
    const titleTop = ty + kBlock;
    const subTop = titleTop + titleFit.height + subSize * 0.6;
    const wideSide = wide && ax === 'right';
    html += `${wide ? `<div class="abs" style="left:${tx}px;top:${st}px;width:${p(12) * W}px;height:${p(1) * H}px;background:var(--mid)"></div>` : ''}
      <div class="print" style="left:${pr.x}px;top:${pr.y}px;width:${pr.w}px;height:${pr.h}px">${artDiv(spec, c)}</div>`;
    mv += `${kicker ? kickerRow(kicker, { l: tx, w: tw }, ty, kSize, wideSide ? 'left' : ax === 'center' && !wide ? 'center' : 'left') : ''}
      <div class="abs" style="left:${tx}px;top:${titleTop}px;width:${tw}px;text-align:${!wide && ax !== 'left' ? ax : 'left'};font-family:${font.family};font-weight:${font.weight};color:var(--ink)">${lines(titleFit.lines, titleFit.size, 1.28)}</div>
      ${sub ? `<div class="abs" style="left:${tx}px;top:${subTop}px;width:${tw}px;text-align:${!wide && ax !== 'left' ? ax : 'left'};font-family:${UI_FONT};font-weight:400;color:#3b342c">${lines(subFit.lines, subFit.size, 1.4)}</div>` : ''}`;
  }

  if (L === 'D' || L === 'E' || L === 'F' || L === 'G') {
    // Free-standing layouts: measure kicker + title + sub once, then stack them at the top or bottom of the safe area.
    const kSize = wide ? p(1.9) * W : p(3.6) * W, sSize = wide ? p(2.3) * W : p(4.2) * W;
    const measure = (innerW, maxH, tMax, tMin, { withSub = true, lh = 1.22, f = font } = {}) => {
      const subFit = sub && withSub ? fitText(sub, { family: UI_FONT, weight: 500, w: innerW, h: maxH * 0.22, max: sSize, min: sSize * 0.7, lh: 1.35 }) : EMPTY;
      const kH = kicker ? kSize * 1.9 : 0;
      const subBlock = subFit.lines.length ? subFit.height + sSize * 0.6 : 0;
      const titleFit = fitText(title, { ...f, w: innerW, h: Math.max(40, maxH - kH - subBlock), max: tMax * ts, min: tMin, lh });
      return { subFit, kH, subBlock, titleFit, total: kH + titleFit.height + subBlock };
    };
    // light text on a dark scrim never loses contrast; the accent colour rides on a small marker instead of the letters
    const marker = `<span style="display:inline-block;width:${kSize * 0.9}px;height:${kSize * 0.9}px;margin-right:${kSize * 0.5}px;background:var(--accent);border:2px solid #fff3d6;vertical-align:middle"></span>`;
    const kickerHtml = (style, mb, mark = false) => (kicker ? `<div style="font:700 ${kSize}px/1 ${UI_FONT};white-space:nowrap;margin-bottom:${mb}px;${style}">${mark ? marker : ''}${esc(kicker)}</div>` : '');
    const subHtml = (m, style) => (m.subFit.lines.length ? `<div style="margin-top:${sSize * 0.6}px;font-family:${UI_FONT};font-weight:500;${style}">${lines(m.subFit.lines, m.subFit.size, 1.35)}</div>` : '');
    const tStyle = `font-family:${font.family};font-weight:${font.weight}`;

    if (L === 'D') {
      const barH = p(wide ? 8.5 : 6) * H, gapY = p(2) * H;
      const boxW = wide ? p(70) * W : sr - sx;
      const m = measure(boxW, (sb - st) * 0.7, wide ? p(6.6) * W : p(11) * W, wide ? p(3) * W : p(5.5) * W);
      overflow = m.titleFit.overflow;
      const y = top ? Math.max(st, barH + gapY) : Math.min(sb, H - barH - gapY) - m.total;
      const a = c.scrim;
      html += `<div class="scrim" style="background:linear-gradient(to ${top ? 'bottom' : 'top'},rgba(6,8,14,${a * 0.85}) 0%,rgba(6,8,14,${a * 0.3}) 45%,transparent 75%)"></div>
        <div class="abs" style="left:0;top:0;width:${W}px;height:${barH}px;background:#05060a"></div>
        <div class="abs" style="left:0;bottom:0;width:${W}px;height:${barH}px;background:#05060a"></div>`;
      mv += `<div class="abs" style="left:${place(boxW)}px;top:${y}px;width:${boxW}px;text-align:${ax}">
        ${kickerHtml('letter-spacing:.14em;text-transform:uppercase;color:#fff3d6;text-shadow:0 2px 8px #000c', kSize * 0.9, true)}
        <div style="${tStyle};color:#fff3d6;text-shadow:0 0 ${m.titleFit.size * 0.5}px rgba(255,214,150,.38),0 ${m.titleFit.size * 0.06}px ${m.titleFit.size * 0.25}px #000c">${lines(m.titleFit.lines, m.titleFit.size, 1.22)}</div>
        ${subHtml(m, 'color:#eadfca;text-shadow:0 2px 8px #000c')}
      </div>`;
    }

    if (L === 'E') {
      const padX = p(wide ? 2.6 : 5) * W, padY = p(wide ? 2.2 : 4.2) * W;
      const panelW = wide ? p(52) * W : sr - sx;
      const m = measure(panelW - 2 * padX, (sb - st) * 0.78 - 2 * padY, wide ? p(5.2) * W : p(9.6) * W, wide ? p(2.6) * W : p(5.2) * W, { lh: 1.25 });
      overflow = m.titleFit.overflow;
      const panelH = m.total + 2 * padY, left = place(panelW), y = top ? st : sb - panelH;
      mv += `<div class="glass" style="left:${left}px;top:${y}px;width:${panelW}px;height:${panelH}px"></div>
        <div class="abs" style="left:${left + padX}px;top:${y + padY}px;width:${panelW - 2 * padX}px;text-align:${ax}">
          ${kicker ? `<div style="margin-bottom:${kSize * 0.5}px;line-height:1"><span style="display:inline-block;background:var(--accent);color:var(--paper);font:700 ${kSize}px/1 ${UI_FONT};padding:${kSize * 0.32}px ${kSize * 0.8}px;border-radius:99px;white-space:nowrap">${esc(kicker)}</span></div>` : ''}
          <div style="${tStyle};color:#fff;text-shadow:0 2px 12px #0009">${lines(m.titleFit.lines, m.titleFit.size, 1.25)}</div>
          ${subHtml(m, 'color:#f1ecdf;text-shadow:0 2px 8px #0009')}
        </div>`;
    }

    if (L === 'F') {
      const bandPad = p(wide ? 1.8 : 3.2) * W;
      const innerW = wide ? p(66) * W : sr - sx;
      const m = measure(innerW, (sb - st) * 0.55 - 2 * bandPad, wide ? p(6.6) * W : p(11) * W, wide ? p(3.2) * W : p(5.6) * W, { withSub: false, lh: 1.2 });
      const strip = sub ? fitText(sub, { family: UI_FONT, weight: 600, w: innerW, h: sSize * 3, max: sSize, min: sSize * 0.7, lh: 1.3 }) : EMPTY;
      overflow = m.titleFit.overflow;
      const stripH = strip.lines.length ? strip.height + sSize * 0.9 : 0;
      const bandH = m.total + 2 * bandPad, total = bandH + stripH;
      const left = place(innerW), y = top ? st + p(2) * H : sb - total - p(2) * H;
      const stroke = m.titleFit.size * 0.05;
      mv += `<div class="abs" style="left:0;top:${y}px;width:${W}px;height:${total}px;transform:rotate(-2.5deg);transform-origin:50% 50%">
          <div class="abs" style="left:-5%;width:110%;top:0;height:${bandH}px;background:var(--accent);border-top:.4cqw solid var(--ink);border-bottom:.4cqw solid var(--ink);box-shadow:0 1cqw 2.2cqw #0006"></div>
          ${stripH ? `<div class="abs" style="left:-5%;width:110%;top:${bandH}px;height:${stripH}px;background:var(--ink)"></div>` : ''}
          <div class="abs" style="left:${left}px;top:${bandPad}px;width:${innerW}px;text-align:${ax}">
            ${kickerHtml('letter-spacing:.1em;color:var(--ink)', kSize * 0.6)}
            <div style="${tStyle};color:var(--paper);-webkit-text-stroke:${stroke}px var(--ink);paint-order:stroke fill;text-shadow:${stroke * 1.6}px ${stroke * 1.6}px 0 var(--ink)">${lines(m.titleFit.lines, m.titleFit.size, 1.2)}</div>
          </div>
          ${stripH ? `<div class="abs" style="left:${left}px;top:${bandH + sSize * 0.45}px;width:${innerW}px;text-align:${ax};font-family:${UI_FONT};font-weight:600;color:var(--paper)">${lines(strip.lines, strip.size, 1.3)}</div>` : ''}
        </div>`;
    }

    if (L === 'G') {
      const boxW = wide ? p(58) * W : sr - sx;
      const m = measure(boxW, (sb - st) * 0.7, wide ? p(7.2) * W : p(12) * W, wide ? p(3.4) * W : p(6) * W, { lh: 1.18 });
      overflow = m.titleFit.overflow;
      const ruleW = p(wide ? 9 : 18) * W, ruleH = p(wide ? 0.8 : 1.4) * W, ruleGap = p(wide ? 1.8 : 3) * W;
      const total = ruleH + ruleGap + m.total, y = top ? st : sb - total;
      const left = place(boxW), ruleX = ax === 'right' ? left + boxW - ruleW : ax === 'center' ? left + (boxW - ruleW) / 2 : left;
      const a = c.scrim, side = ax === 'right' ? 'left' : 'right';
      html += `<div class="scrim" style="background:linear-gradient(to ${ax === 'center' ? (top ? 'bottom' : 'top') : side},rgba(8,10,16,${a * 0.85}) 0%,rgba(8,10,16,${a * 0.38}) 42%,transparent 72%)"></div>`;
      mv += `<div class="abs" style="left:${ruleX}px;top:${y}px;width:${ruleW}px;height:${ruleH}px;background:var(--accent)"></div>
        <div class="abs" style="left:${left}px;top:${y + ruleH + ruleGap}px;width:${boxW}px;text-align:${ax}">
          ${kickerHtml('letter-spacing:.12em;color:#fffaf0;text-shadow:0 2px 8px #000c', kSize * 0.8, true)}
          <div style="${tStyle};color:#fffaf0;text-shadow:0 3px 18px #000a">${lines(m.titleFit.lines, m.titleFit.size, 1.18)}</div>
          ${subHtml(m, 'color:#ece5d4;text-shadow:0 2px 10px #000b')}
        </div>`;
    }
  }

  if (mv) html += `<div class="mv" style="transform:translate(${p(c.titleX) * W}px,${p(c.titleY) * H}px)">${mv}</div>`;

  if (spec.guides) {
    if (wide) {
      const b = safe.badge;
      html += `<div class="guide" style="left:${p(safe.l) * W}px;top:${p(safe.t) * H}px;right:${p(safe.r) * W}px;bottom:${p(safe.b) * H}px"><i>พื้นที่ปลอดภัย</i></div>
        <div class="guide bad" style="left:${p(b.x) * W}px;top:${p(b.y) * H}px;width:${p(b.w) * W}px;height:${p(b.h) * H}px"><i>${b.label}</i></div>`;
    } else {
      html += `<div class="guide bad" style="left:0;right:0;top:0;height:${p(safe.t) * H}px"><i>แถบบนของแอป</i></div>
        <div class="guide bad" style="left:0;right:0;bottom:0;height:${p(safe.b) * H}px"><i>แคปชัน/ปุ่มล่าง</i></div>
        <div class="guide bad" style="right:0;top:${p(safe.t) * H}px;bottom:${p(safe.b) * H}px;width:${p(safe.r) * W}px"><i>ปุ่มด้านข้าง</i></div>
        <div class="guide" style="left:${p(safe.l) * W}px;right:${p(safe.r) * W}px;top:${p(safe.t) * H}px;bottom:${p(safe.b) * H}px"><i>พื้นที่ปลอดภัย</i></div>`;
    }
  }
  return { html, overflow };
}

/**
 * Draw the cover into `host`. The host decides the on-screen size (any width); the cover keeps its ratio.
 * Resolves with { palette, overflow } once fonts and art are ready.
 */
export async function mountCover(host, spec) {
  ensureStyle();
  const R = RATIOS[spec.ratio] ? spec.ratio : '16:9';
  const { w: W, h: H } = RATIOS[R];
  const font = FONTS[spec.fontKey] || FONTS.display;
  const c = normalizeComp(spec);
  await loadFonts(spec.fontKey, [spec.title, spec.kicker, spec.sub].join(''));
  const img = await loadImage(spec.artUrl);
  const base = img ? paletteFrom(img) : { ink: '#1d1a17', paper: '#efe6cf', paper2: '#d9c9a4', accent: '#c4352a', mid: '#22384f' };
  const pal = { ...base, ...(c.accent && { accent: c.accent }), ...(c.paper && { paper: c.paper }), ...(c.ink && { ink: c.ink }) };
  const { html, overflow } = build({ ...spec, ratio: R }, W, H, font, c);
  const showBg = spec.layout !== 'C';
  host.innerHTML = `<div class="cv" data-ratio="${R}" data-layout="${spec.layout}" data-tx="${c.titleX}" data-ty="${c.titleY}" style="--ink:${pal.ink};--paper:${pal.paper};--paper2:${pal.paper2};--accent:${pal.accent};--mid:${pal.mid}">` +
    // text geometry is computed on the 1280x720 / 720x1280 base; scale the whole stage to the real container
    `<div class="stage" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;overflow:hidden">` +
    (showBg ? artDiv(spec, c) : '') +
    html + '</div></div>';
  const cv = host.firstElementChild;
  const fitStage = () => {
    const scale = cv.clientWidth / W;
    cv.firstElementChild.style.transform = `scale(${scale})`;
  };
  fitStage();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitStage).observe(cv);
  return { palette: pal, overflow, hasArt: Boolean(img) };
}

const clampPos = v => Math.round(Math.min(60, Math.max(-60, v)) * 10) / 10;
const dragHosts = new WeakSet();

/**
 * Let the user drag the title group on a mounted cover (preview only, the export page never calls this).
 * A drag moves the group by a % of the cover, so it means the same thing at any preview size and in the exported PNG.
 * mountCover() replaces the host's content on every repaint, so listeners sit on the host and are attached once.
 * onEnd(titleX, titleY) fires once when the pointer is released.
 */
export function enableTitleDrag(host, { onEnd } = {}) {
  if (dragHosts.has(host)) return;
  dragHosts.add(host);
  host.style.touchAction = 'none';
  let drag = null;
  const over = e => { // is the pointer on the text group? (union of its children, a little padded)
    const mv = host.querySelector('.mv');
    if (!mv) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const n of mv.children) {
      const q = n.getBoundingClientRect();
      if (!q.width || !q.height) continue;
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    const pad = 8;
    return e.clientX >= l - pad && e.clientX <= r + pad && e.clientY >= t - pad && e.clientY <= b + pad ? mv : null;
  };
  host.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const mv = over(e), cv = host.querySelector('.cv');
    if (!mv || !cv) return;
    const base = RATIOS[cv.dataset.ratio];
    drag = { mv, base, x: e.clientX, y: e.clientY, tx: Number(cv.dataset.tx) || 0, ty: Number(cv.dataset.ty) || 0, cw: cv.clientWidth, ch: cv.clientHeight };
    drag.nx = drag.tx; drag.ny = drag.ty;
    host.setPointerCapture?.(e.pointerId);
    host.style.cursor = 'grabbing';
    e.preventDefault();
  });
  host.addEventListener('pointermove', e => {
    if (!drag) { host.style.cursor = over(e) ? 'grab' : ''; return; }
    drag.nx = clampPos(drag.tx + (e.clientX - drag.x) / drag.cw * 100);
    drag.ny = clampPos(drag.ty + (e.clientY - drag.y) / drag.ch * 100);
    drag.mv.style.transform = `translate(${drag.nx / 100 * drag.base.w}px,${drag.ny / 100 * drag.base.h}px)`;
  });
  const end = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    host.style.cursor = '';
    if (d.nx !== d.tx || d.ny !== d.ty) {
      const cv = host.querySelector('.cv');
      if (cv) { cv.dataset.tx = d.nx; cv.dataset.ty = d.ny; }
      onEnd?.(d.nx, d.ny);
    }
  };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
}
