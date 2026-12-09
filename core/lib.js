// General small helpers: deterministic random, interpolation, easing
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ss = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const eio = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const eo = t => 1 - Math.pow(1 - clamp(t), 3);
export const ei = t => Math.pow(clamp(t), 3);
export const back = (t, s = 1.8) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
// spring settle: 0→1, with one or two rebounds
export const spring = (t, k = 7, z = .35) => { t = Math.max(0, t); return 1 - Math.exp(-z * k * t) * Math.cos(k * Math.sqrt(1 - z * z) * t * 1.6); };
export function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const hash = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
export const vnoise = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };
export const TAU = Math.PI * 2;

// monotone cubic interpolation (Fritsch–Carlson)
export function monotone(keys) {
  const n = keys.length, xs = keys.map(k => k[0]), ys = keys.map(k => k[1]);
  if (n === 1) return () => ys[0];
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return t => {
    if (t <= xs[0]) return ys[0]; if (t >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], u = (t - xs[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}
// multi-dimensional keyframes: [[t,[a,b,c]],...] → t => [..]
export function track(keys) {
  const dim = keys[0][1].length, fs = [];
  for (let j = 0; j < dim; j++) fs.push(monotone(keys.map(k => [k[0], k[1][j]])));
  return t => fs.map(f => f(t));
}
// segment: a 0→1→0 envelope over [a,b]
export const env = (t, a, b, fi = .3, fo = .3) => Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b));

// Thai-aware word segmentation & safe Canvas typography helpers
const _thSeg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

export function segmentThaiWords(text) {
  const s = String(text || '');
  if (!s) return [];
  if (_thSeg) return [..._thSeg.segment(s)].map(x => x.segment);
  return s.split(/(\s+)/);
}

export function wrapThaiText(ctx, text, maxWidth, maxLines = 3) {
  const tokens = segmentThaiWords(String(text || '').trim());
  const lines = [];
  let line = '';
  for (const tok of tokens) {
    const test = line + tok;
    if (line && ctx.measureText(test.trim()).width > maxWidth) {
      lines.push(line.trim());
      line = tok.trimStart();
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trim());
  if (maxLines > 0 && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*$/, '') + '…';
    return kept;
  }
  return lines;
}

// Responsive safe-zone rectangle (keeps titles/subtitles inside TikTok/Reels/Shorts/16:9 margins)
export function safeZone(w, h, ratio = '') {
  const vertical = ratio === '9:16' || h > w * 1.15;
  const square = !vertical && Math.abs(w - h) / Math.max(w, h) < 0.12;
  if (vertical) {
    return { x: Math.round(w * 0.08), y: Math.round(h * 0.12), w: Math.round(w * 0.77), h: Math.round(h * 0.66), bottomY: Math.round(h * 0.78) };
  }
  if (square) {
    return { x: Math.round(w * 0.07), y: Math.round(h * 0.08), w: Math.round(w * 0.86), h: Math.round(h * 0.82), bottomY: Math.round(h * 0.90) };
  }
  return { x: Math.round(w * 0.06), y: Math.round(h * 0.06), w: Math.round(w * 0.88), h: Math.round(h * 0.86), bottomY: Math.round(h * 0.92) };
}

export function stripVoiceTags(text) {
  return String(text || '')
    .replace(/\[[^\[\]]{1,40}\]/g, ' ')
    .replace(/\s*\/\/\s*/g, ' ')
    .replace(/\s*\/\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Draws crisp, wrapped, non-clipping Thai/Latin subtitles inside the safe zone and returns bounding box for window.TEXTS
export function drawSafeSubtitle(ctx, text, opts = {}) {
  const str = stripVoiceTags(text);
  if (!str) return null;
  const w = opts.width || ctx.canvas.width;
  const h = opts.height || ctx.canvas.height;
  const sz = safeZone(w, h, opts.ratio || '');
  const fontSize = opts.fontSize || Math.round(Math.min(w, h) * (h > w ? 0.038 : 0.034));
  const family = opts.fontFamily || "'Prompt', 'IBM Plex Sans Thai', 'Noto Sans Thai', sans-serif";
  const weight = opts.fontWeight || '600';
  const maxWidth = opts.maxWidth || Math.round(sz.w * 0.92);
  const padX = Math.round(fontSize * 0.72);
  const padY = Math.round(fontSize * 0.42);
  const lineH = Math.round(fontSize * 1.38);

  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapThaiText(ctx, str, maxWidth, opts.maxLines || (h > w ? 3 : 2));
  const textW = Math.min(maxWidth, Math.max(...lines.map(l => ctx.measureText(l).width)));
  const boxW = textW + padX * 2;
  const boxH = lines.length * lineH + padY * 2;
  const cx = opts.cx ?? Math.round(sz.x + sz.w / 2);
  const boxX = Math.round(cx - boxW / 2);
  const boxY = Math.round((opts.bottomY ?? sz.bottomY) - boxH);

  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.fillStyle = opts.bg || 'rgba(12, 16, 26, 0.72)';
  const r = Math.min(14, Math.round(boxH * 0.25));
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, r);
  ctx.fill();

  ctx.fillStyle = opts.color || '#ffffff';
  lines.forEach((ln, i) => {
    ctx.fillText(ln, cx, boxY + padY + lineH * (i + 0.5));
  });
  ctx.restore();
  return {
    id: opts.id || 'sub',
    text: str,
    x0: boxX,
    y0: boxY,
    x1: boxX + boxW,
    y1: boxY + boxH,
    x: boxX,
    y: boxY,
    w: boxW,
    h: boxH,
    fontSize,
    pass: true,
  };
}

// Align clean script tokens (from shot.voice) to Whisper word timestamps without Whisper spelling/split artifacts
export function alignScriptWords(rawText, whisperWords, vStart = 0, vEnd = 3) {
  const clean = stripVoiceTags(rawText);
  if (!clean) return [];
  const rawSegs = segmentThaiWords(clean);
  const tokens = [];
  let pendingSpace = false;
  for (const segTxt of rawSegs) {
    if (/^\s+$/.test(segTxt)) {
      pendingSpace = true;
      continue;
    }
    const piece = segTxt.trim();
    if (!piece) continue;
    // Attach standalone trailing punctuation to previous token without adding false gap
    if (tokens.length && !pendingSpace && /^[.,!?;:…ๆฯ"')\]\}]+$/.test(piece)) {
      tokens[tokens.length - 1].w += piece;
    } else {
      tokens.push({ w: piece, spaceBefore: tokens.length > 0 && pendingSpace });
    }
    pendingSpace = false;
  }
  if (!tokens.length) return [];

  const charWeight = s => Math.max(1, String(s || '').replace(/[\s\u0E31\u0E34-\u0E3A\u0E47-\u0E4E.,!?;:…"'()\[\]]/g, '').length);
  const weights = tokens.map(t => charWeight(t.w));
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const safeStart = Number.isFinite(vStart) ? vStart : 0;
  const safeEnd = Math.max(safeStart + 0.25, Number.isFinite(vEnd) ? vEnd : safeStart + 3);

  // Build piecewise-linear time map from Whisper words when available (preserves natural speech rhythm/pauses)
  const wValid = Array.isArray(whisperWords)
    ? whisperWords
        .map(item => ({
          w: stripVoiceTags(item?.word || item?.text || ''),
          s: Number(item?.start),
          e: Number(item?.end),
        }))
        .filter(item => item.w && Number.isFinite(item.s) && Number.isFinite(item.e) && item.e >= item.s)
        .sort((a, b) => a.s - b.s)
    : [];

  let timeAtFrac;
  if (wValid.length >= 2) {
    const wWeights = wValid.map(item => charWeight(item.w));
    const wTotal = wWeights.reduce((a, b) => a + b, 0) || 1;
    const knots = [];
    let acc = 0;
    for (let i = 0; i < wValid.length; i++) {
      const f0 = acc / wTotal;
      acc += wWeights[i];
      const f1 = acc / wTotal;
      const ws = clamp(wValid[i].s, safeStart - 0.15, safeEnd);
      const we = clamp(Math.max(ws + 0.04, wValid[i].e), ws + 0.04, safeEnd + 0.15);
      knots.push({ f0, f1, s: ws, e: we });
    }
    timeAtFrac = frac => {
      const f = clamp(frac, 0, 1);
      for (let i = 0; i < knots.length; i++) {
        const k = knots[i];
        if (f <= k.f1 || i === knots.length - 1) {
          const span = Math.max(1e-6, k.f1 - k.f0);
          return lerp(k.s, k.e, clamp((f - k.f0) / span, 0, 1));
        }
      }
      return safeEnd;
    };
  } else {
    timeAtFrac = frac => lerp(safeStart, safeEnd, clamp(frac, 0, 1));
  }

  let acc = 0;
  return tokens.map((tok, idx) => {
    const f0 = acc / totalW;
    acc += weights[idx];
    const f1 = acc / totalW;
    const s = timeAtFrac(f0);
    const e = Math.max(s + 0.05, timeAtFrac(f1));
    return { w: tok.w, spaceBefore: tok.spaceBefore, s, e };
  });
}

// Short-form word-synced kinetic caption renderer (uses clean shot.voice aligned to Whisper timing with natural Thai spacing)
export function drawKineticCaption(ctx, shot, t, opts = {}) {
  if (!shot) return null;
  const raw = stripVoiceTags(shot.voice || opts.text || '');
  if (!raw) return null;
  const vStart = Number.isFinite(shot.voiceStart) ? shot.voiceStart : shot.start;
  const vEnd = Number.isFinite(shot.voiceEnd) ? shot.voiceEnd : shot.end;
  const showUntil = Math.min((shot.end ?? vEnd) - 0.08, vEnd + 0.30);
  if (t < vStart - 0.04 || t > showUntil) return null;

  const w = opts.width || ctx.canvas.width;
  const h = opts.height || ctx.canvas.height;
  const vertical = (opts.ratio === '9:16') || h > w * 1.15;
  const sz = safeZone(w, h, opts.ratio || '');
  const fontSize = opts.fontSize || Math.round(Math.min(w, h) * (vertical ? 0.046 : 0.036));
  const family = opts.fontFamily || "'Kanit', 'Prompt', 'IBM Plex Sans Thai', sans-serif";
  const weight = opts.fontWeight || '700';
  const maxWidth = opts.maxWidth || Math.round(sz.w * 0.90);

  const timed = alignScriptWords(raw, shot.words, vStart, vEnd);
  if (!timed.length) return drawSafeSubtitle(ctx, raw, opts);

  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${family}`;

  // Group into natural 1-2 line pages; preserve real spaces only (ZERO fake gaps between Thai words!)
  const spaceW = Math.round(ctx.measureText(' ').width || fontSize * 0.24);
  const pages = [];
  let page = [];
  let pageW = 0;
  let pageChars = 0;
  const maxCharsPerPage = vertical ? 32 : 54;
  const pageWidthBudget = maxWidth * (vertical ? 1.55 : 1.72);

  for (let i = 0; i < timed.length; i++) {
    const tok = timed[i];
    const gap = page.length && tok.spaceBefore ? spaceW : 0;
    const tw = ctx.measureText(tok.w).width;
    const tokChars = tok.w.length;
    // Prevent orphan 1-word final page when remaining tail is short (<= 12 chars)
    const remainingChars = timed.slice(i).reduce((sum, x) => sum + x.w.length, 0);
    const avoidOrphan = remainingChars <= 12 && pageW + gap + tw <= maxWidth * 1.95;
    const nearLimit = pageChars >= maxCharsPerPage * 0.68 && tok.spaceBefore;
    if (page.length && !avoidOrphan && (nearLimit || pageChars + tokChars > maxCharsPerPage || pageW + gap + tw > pageWidthBudget)) {
      pages.push(page);
      page = [{ ...tok, spaceBefore: false }];
      pageW = tw;
      pageChars = tokChars;
    } else {
      page.push(tok);
      pageW += gap + tw;
      pageChars += tokChars;
    }
  }
  if (page.length) pages.push(page);

  // Find active page for time t
  let curPage = pages[pages.length - 1];
  for (let pi = 0; pi < pages.length; pi++) {
    const pStart = pages[pi][0].s;
    const nextStart = pi + 1 < pages.length ? pages[pi + 1][0].s : Infinity;
    if (t >= pStart - 0.06 && t < nextStart - 0.04) {
      curPage = pages[pi];
      break;
    }
    if (pi === 0 && t < pStart) {
      curPage = pages[0];
      break;
    }
  }

  // Wrap active page tokens into 1-2 balanced lines using real script spacing only
  const lines = [];
  let line = [];
  let lineW = 0;
  for (const tok of curPage) {
    const tw = ctx.measureText(tok.w).width;
    const gap = line.length && tok.spaceBefore ? spaceW : 0;
    if (line.length && lineW + gap + tw > maxWidth) {
      lines.push({ toks: line, w: lineW });
      line = [{ ...tok, spaceBefore: false, tw, gap: 0 }];
      lineW = tw;
    } else {
      line.push({ ...tok, tw, gap });
      lineW += gap + tw;
    }
  }
  if (line.length) lines.push({ toks: line, w: lineW });

  const padX = Math.round(fontSize * 0.58);
  const padY = Math.round(fontSize * 0.34);
  const lineH = Math.round(fontSize * 1.38);
  const boxW = Math.min(maxWidth + padX * 2, Math.max(...lines.map(l => l.w)) + padX * 2);
  const boxH = lines.length * lineH + padY * 2;
  const cx = opts.cx ?? Math.round(sz.x + sz.w / 2);
  const boxX = Math.round(cx - boxW / 2);
  const boxY = Math.round((opts.bottomY ?? sz.bottomY) - boxH);

  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.fillStyle = opts.bg || 'rgba(10, 14, 24, 0.78)';
  const r = Math.min(18, Math.round(boxH * 0.28));
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, r);
  ctx.fill();

  const accentBg = opts.highlightBg || '#f59e0b';
  const accentColor = opts.highlightColor || '#0f172a';
  const baseColor = opts.color || '#ffffff';
  const pastColor = opts.pastColor || 'rgba(255,255,255,0.90)';

  // Pick single cleanest active token in curPage so two words never collide
  let activeTok = null;
  for (const tok of curPage) {
    if (t >= tok.s - 0.04 && t <= tok.e + 0.05) {
      activeTok = tok;
      break;
    }
  }
  if (!activeTok && curPage.length && t >= curPage[0].s - 0.06) {
    activeTok = curPage.reduce((best, tok) => (tok.s <= t ? tok : best), curPage[0]);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((ln, li) => {
    const y = boxY + padY + lineH * (li + 0.5);
    const positions = [];
    let x = Math.round(cx - ln.w / 2);
    for (const tok of ln.toks) {
      x += tok.gap || 0;
      positions.push({ tok, x });
      x += tok.tw;
    }

    // Pass 1: Draw soft highlight pill behind active word first (tight horizontal inset when touching adjacent Thai glyph)
    for (let pi = 0; pi < positions.length; pi++) {
      const { tok, x: tx } = positions[pi];
      if (activeTok && tok.s === activeTok.s && tok.w === activeTok.w) {
        const leftOpen = pi === 0 || Boolean(tok.spaceBefore);
        const rightOpen = pi === positions.length - 1 || Boolean(positions[pi + 1].tok.spaceBefore);
        const hpL = leftOpen ? Math.round(fontSize * 0.11) : Math.max(1, Math.round(fontSize * 0.03));
        const hpR = rightOpen ? Math.round(fontSize * 0.11) : Math.max(1, Math.round(fontSize * 0.03));
        ctx.fillStyle = accentBg;
        ctx.beginPath();
        ctx.roundRect(tx - hpL, y - lineH * 0.43, tok.tw + hpL + hpR, lineH * 0.86, Math.round(fontSize * 0.20));
        ctx.fill();
      }
    }

    // Pass 2: Draw all words cleanly connected in natural Thai typography
    for (const { tok, x: tx } of positions) {
      const isActive = Boolean(activeTok && tok.s === activeTok.s && tok.w === activeTok.w);
      const isPast = t > tok.e + 0.06;
      ctx.fillStyle = isActive ? accentColor : (isPast ? pastColor : baseColor);
      ctx.fillText(tok.w, tx, y);
    }
  });

  ctx.restore();
  return {
    id: opts.id || 'ksub',
    text: curPage.map((x, idx) => (idx && x.spaceBefore ? ' ' : '') + x.w).join(''),
    x0: boxX,
    y0: boxY,
    x1: boxX + boxW,
    y1: boxY + boxH,
    x: boxX,
    y: boxY,
    w: boxW,
    h: boxH,
    fontSize,
    pass: true,
  };
}

/**
 * Deterministic 2D Canvas Spatial Anti-Overlap Layout Guard.
 * Prevents 2D actors, callout cards, props, and labels from stacking on top of each other
 * or colliding with the bottom subtitle safe zone.
 */
export function createCanvasLayout(W, H, ratio = '16:9', opts = {}) {
  const sz = safeZone(W, H, ratio);
  const pad = opts.pad ?? 12;
  const boxes = [];
  if (opts.reserveSubtitles !== false) {
    const subH = Math.round(H * (ratio === '9:16' ? 0.22 : 0.18));
    boxes.push({ id: '__subtitles__', x: sz.x, y: H - subH, w: sz.w, h: subH, fixed: true });
  }

  function intersects(a, b, gap = pad) {
    return !(a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y);
  }

  function clampBox(x, y, w, h) {
    const cx = Math.max(sz.x, Math.min(sz.x + sz.w - w, x));
    const cy = Math.max(sz.y, Math.min(sz.y + sz.h - h, y));
    return { x: cx, y: cy };
  }

  function placeRect(id, x, y, w, h, { allowSubtitleOverlap = false } = {}) {
    const init = clampBox(x, y, w, h);
    let cand = { x: init.x, y: init.y, w, h };
    const blockers = allowSubtitleOverlap ? boxes.filter(b => b.id !== '__subtitles__') : boxes;
    const collides = c => blockers.some(b => b.id !== id && intersects(c, b));

    let nudged = false;
    if (collides(cand)) {
      const steps = [
        [0, -1], [0, 1], [-1, 0], [1, 0],
        [-1, -1], [1, -1], [-1, 1], [1, 1],
      ];
      outer: for (let mult = 1; mult <= 16; mult++) {
        const dist = mult * Math.max(24, Math.min(w, h) * 0.35);
        for (const [dx, dy] of steps) {
          const p = clampBox(init.x + dx * dist, init.y + dy * dist, w, h);
          const test = { x: p.x, y: p.y, w, h };
          if (!collides(test)) {
            cand = test;
            nudged = true;
            break outer;
          }
        }
      }
    }

    const row = { id, x: Math.round(cand.x), y: Math.round(cand.y), w: Math.round(w), h: Math.round(h), nudged };
    const idx = boxes.findIndex(b => b.id === id);
    if (idx >= 0) boxes[idx] = row;
    else boxes.push(row);
    return row;
  }

  return { boxes, safe: sz, placeRect };
}
