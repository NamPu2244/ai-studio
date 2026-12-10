import http from 'node:http';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readdir, realpath, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { active, cancel, connection, ensureVoicePreview, previewShotVoice, snapshot, startJob, subscribeJob } from './jobs.mjs';
import { pyEnv, venvPython } from './jobs/runner.mjs';
import { coverChat, startCoverArtJob } from './jobs/cover-art.mjs';
import { closeCoverBrowser, cleanComp, cleanCoverUi, coverDefaults, coverFolder, coverFontKey, coverKey, exportCoverPng, pickArt, readCovers, removeCoverArt, writeCovers, COVER_LAYOUTS, COVER_RATIOS } from './cover.mjs';
import { buildFlowPack, FLOW_STYLE_LOCKS } from '../core/flow/flow_pack.mjs';
import { addEpisode, allVoices, catalog, createProject, DEFAULT_GEMINI_TTS_MODEL, deleteEpisode, deleteProject, findStyle, formats, geminiVoices, isSeriesType, musicPalettes, persist, problem, projectDir, projects, readProject, readStudioSettings, readVoiceProfiles, root, saveStudioSettings, saveVoiceProfiles, seed, slug, styleFolder, targetOf, text, updateEpisode, updateProject, voiceStylePresets } from './store.mjs';

const publicDir = path.join(root, 'studio', 'public');
const fontsDir = path.join(root, 'core', 'fonts');
const port = Number(process.env.LEMO_STUDIO_PORT || 4173);
const host = '127.0.0.1';
const sizeLimit = 120 * 1024 * 1024;
const pending = new Set();
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/studio.css', ['studio.css', 'text/css; charset=utf-8']],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/cover-export.html', ['cover-export.html', 'text/html; charset=utf-8']],
]);
let styleCache, styleTime = 0;
let connectionResult, connectionTime = 0;
let globalWriteQueue = Promise.resolve();
function withGlobalLock(fn) {
  const next = globalWriteQueue.then(fn, fn);
  globalWriteQueue = next.catch(() => {});
  return next;
}
async function clearPreviewFiles(prefixList) {
  const dir = path.join(root, '.lemo-cache', 'voice-previews');
  const entries = await readdir(dir).catch(() => []);
  for (const f of entries) {
    if (prefixList.some(pre => f.startsWith(pre))) {
      await rm(path.join(dir, f), { force: true }).catch(() => {});
    }
  }
}

async function styles() {
  if (!styleCache || Date.now() - styleTime > 5000) {
    styleCache = await catalog();
    styleTime = Date.now();
  }
  return styleCache;
}

async function status(refresh) {
  if (refresh || !connectionResult || Date.now() - connectionTime > 15000) {
    connectionResult = await connection();
    connectionTime = Date.now();
  }
  return connectionResult;
}

function send(res, code, result) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(result));
}

async function body(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw problem(415, 'ต้องส่งข้อมูลเป็น JSON');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 380000) throw problem(413, 'ข้อมูลโปรไฟล์ใหญ่เกินกำหนด');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(chunks.length ? Buffer.concat(chunks).toString('utf8') : '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw problem(400, 'อ่านข้อมูลที่ส่งมาไม่ได้'); }
}

async function serveFile(req, res, base, file, mime, { download, cache } = {}) {
  const target = path.join(base, file);
  let canonical, info;
  try {
    canonical = await realpath(target);
    info = await stat(canonical);
  } catch { throw problem(404, 'ไม่พบไฟล์'); }
  if (!canonical.startsWith(await realpath(base) + path.sep) || !info.isFile()) throw problem(404, 'ไม่พบไฟล์');
  const headers = {
    'Content-Type': mime, 'Accept-Ranges': 'bytes',
    'Cache-Control': cache ? 'private, max-age=3600' : 'no-store',
  };
  if (download) headers['Content-Disposition'] = 'attachment; filename*=UTF-8\'\'' + encodeURIComponent(download);
  let start = 0, end = info.size - 1, code = 200;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    }
    if (!match || (!match[1] && !match[2]) || start > end || start < 0 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + info.size });
      res.end();
      return;
    }
    code = 206;
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
  }
  headers['Content-Length'] = info.size ? end - start + 1 : 0;
  res.writeHead(code, headers);
  if (req.method === 'HEAD' || !info.size) return res.end();
  await pipeline(createReadStream(canonical, { start, end }), res);
}

function projectView(p) {
  const { history, episodes, ...project } = p;
  const current = active.get(p.id);
  const slimEpisodes = Array.isArray(episodes)
    ? episodes.map(({ history: epHist, ...ep }) => ({
        ...ep,
        history: (epHist || []).map(({ log, ...item }) => item),
      }))
    : [];
  return {
    ...project,
    episodes: slimEpisodes,
    history: (history || []).map(({ log, ...item }) => item),
    job: current && history?.[0]?.id !== current.id ? { ...snapshot(current), status: 'running' } : history?.[0] || null,
  };
}

function safeJson(v) { try { return JSON.parse(v); } catch { return {}; } }

async function mutate(id, operation) {
  if (active.has(id) || pending.has(id)) throw problem(409, 'โปรไฟล์กำลังทำงานหรือกำลังบันทึก');
  pending.add(id);
  try { return await operation(await readProject(id)); }
  finally { pending.delete(id); }
}

async function upload(req, p) {
  let decodedName = '';
  if (req.headers['x-file-name']) {
    try { decodedName = decodeURIComponent(req.headers['x-file-name']); }
    catch { throw problem(400, 'ชื่อไฟล์ไม่ถูกต้อง'); }
  }
  const name = text(decodedName, 200);
  const extension = path.extname(name).toLowerCase();
  if (!formats.has(extension) || !name || /[/\\\u0000-\u001f]/u.test(name)) throw problem(415, 'รูปแบบไฟล์นี้ยังไม่รองรับ');
  if (p.assets.length >= 50) throw problem(400, 'โปรไฟล์ใส่ไฟล์ได้สูงสุด 50 ไฟล์');
  if (+req.headers['content-length'] > sizeLimit) throw problem(413, 'ไฟล์ต้องไม่เกิน 120 MB');
  const id = randomUUID();
  const file = id + extension, target = path.join(projectDir(p.id), 'assets', file);
  let count = 0;
  const cap = new Transform({
    transform(chunk, _encoding, callback) {
      count += chunk.length;
      if (count > sizeLimit) return callback(problem(413, 'ไฟล์ต้องไม่เกิน 120 MB'));
      callback(null, chunk);
    },
  });
  try {
    await pipeline(req, cap, createWriteStream(target, { flags: 'wx', mode: 0o600 }));
    if (!count) throw problem(400, 'ไฟล์ว่าง');
    p.assets.push({ id, file, name, type: formats.get(extension), size: count });
    p.revision++;
    p.updatedAt = new Date().toISOString();
    await persist(p);
    return projectView(p);
  } catch (e) {
    await rm(target, { force: true });
    throw e;
  }
}

const LIVE_MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.hdr', 'application/octet-stream'],
  ['.glsl', 'text/plain; charset=utf-8'],
  ['.vert', 'text/plain; charset=utf-8'],
  ['.frag', 'text/plain; charset=utf-8'],
  ['.mp4', 'video/mp4'],
  ['.wav', 'audio/wav'],
  ['.mp3', 'audio/mpeg'],
]);

async function serveLiveAsset(req, res, baseDir, relParts, { cache = false } = {}) {
  if (!relParts.length) relParts = ['index.html'];
  for (const seg of relParts) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.') || /[\u0000\\]/.test(seg)) {
      throw problem(404, 'ไม่พบไฟล์พรีวิว');
    }
  }
  const relPath = path.join(...relParts);
  const ext = path.extname(relPath).toLowerCase();
  const mime = LIVE_MIME.get(ext);
  if (!mime) throw problem(404, 'ไม่รองรับไฟล์ชนิดนี้ในพรีวิว');
  return serveFile(req, res, baseDir, relPath, mime, { cache });
}

function headers(req, res) {
  const isLive = String(req.url || '').startsWith('/live/');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', isLive ? 'SAMEORIGIN' : 'DENY');
  res.setHeader('Content-Security-Policy', isLive
    ? "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'self'"
    : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://raw.githubusercontent.com; " +
      "media-src 'self' https://lemomo-ai.github.io; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const allowedHost = new Set([host + ':' + port, 'localhost:' + port]);
  if (!allowedHost.has(req.headers.host) || req.headers['sec-fetch-site'] === 'cross-site') throw problem(403, 'Studio ใช้จากเครื่องนี้เท่านั้น');
  if (!['GET', 'HEAD'].includes(req.method)) {
    if (req.headers.origin !== 'http://' + req.headers.host || req.headers['x-lemo-studio'] !== '1') {
      throw problem(403, 'เปิดคำสั่งจากหน้า Studio');
    }
  }
}

function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  return s.length <= 8 ? '••••' : s.slice(0, 4) + '••••' + s.slice(-4);
}

function runCmd(cmd, args, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, env: pyEnv(cmd) });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('timeout')); }, timeout);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout: out, stderr: err });
      else reject(new Error((err || out || `exit ${code}`).trim().slice(0, 300)));
    });
  });
}

async function voiceMetaSnapshot() {
  const [voiceList, profiles, settings] = await Promise.all([allVoices(), readVoiceProfiles(), readStudioSettings()]);
  const customRefs = Object.entries(profiles)
    .filter(([k]) => k !== 'him' && k !== 'she')
    .map(([key, p]) => ({
      key,
      label: p.label || key,
      parentVoice: p.parentVoice || '',
      emotion: p.emotion || '',
      refText: p.refText || '',
      refDuration: Number(p.refDuration) || 0,
    }));
  return {
    voices: voiceList,
    customRefs,
    voiceStylePresets,
    musicPalettes,
    gemini: {
      configured: Boolean((settings.geminiApiKeys && settings.geminiApiKeys.length) || settings.geminiApiKey),
      maskedKey: maskKey(settings.geminiApiKey),
      maskedKeys: (settings.geminiApiKeys || (settings.geminiApiKey ? [settings.geminiApiKey] : [])).map(k => maskKey(k)),
      keyCount: (settings.geminiApiKeys || (settings.geminiApiKey ? [settings.geminiApiKey] : [])).length,
      fallbackLocal: settings.geminiFallbackLocal !== false,
      fallbackVoice: settings.geminiFallbackVoice || 'clone-him',
      model: settings.geminiTtsModel || 'gemini-3.8-flash-tts',
      stylePrompt: settings.geminiStylePrompt ?? 'netflix-doc',
      availableModels: settings.geminiAvailableModels || [],
      voices: geminiVoices,
    },
    elevenlabs: {
      configured: Boolean(settings.elevenlabsApiKey),
      maskedKey: maskKey(settings.elevenlabsApiKey),
      model: settings.elevenlabsModel || 'eleven_v3',
      voices: settings.elevenlabsVoices || [],
    },
  };
}

async function fetchGeminiTtsModels(apiKey) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(apiKey);
  const r = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw problem(r.status === 400 || r.status === 401 || r.status === 403 ? 401 : 502,
      'ตรวจสอบ Gemini API Key ไม่สำเร็จ (' + r.status + '): ' + txt.slice(0, 140));
  }
  const data = await r.json();
  const list = Array.isArray(data?.models) ? data.models : [];
  const ttsModels = list
    .map(m => String(m?.name || '').replace(/^models\//, ''))
    .filter(n => /tts/i.test(n));
  return [...new Set(ttsModels)].slice(0, 20);
}

async function fetchElevenLabsVoices(apiKey) {
  const r = await fetch('https://api.elevenlabs.io/v1/voices', {
    headers: { 'xi-api-key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw problem(r.status === 401 ? 401 : 502, 'เชื่อมต่อ ElevenLabs ไม่สำเร็จ (' + r.status + '): ' + txt.slice(0, 140));
  }
  const data = await r.json();
  const list = Array.isArray(data?.voices) ? data.voices : [];
  return list.slice(0, 40).map(v => ({
    voiceId: text(v.voice_id, 80),
    name: text(v.name, 80),
    category: text(v.category || '', 40),
  })).filter(v => v.voiceId && v.name);
}

async function uploadVoiceRef(req) {
  const decodeHdr = h => {
    try { return decodeURIComponent(String(req.headers[h] || '')); }
    catch { return ''; }
  };
  const rawKey = text(decodeHdr('x-voice-key'), 40).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const label = text(decodeHdr('x-voice-label'), 80);
  const refText = text(decodeHdr('x-voice-ref-text'), 400);
  const parentVoice = text(decodeHdr('x-voice-parent'), 30).toLowerCase().replace(/[^a-z0-9_]/g, '');
  const emotion = text(decodeHdr('x-voice-emotion'), 30).toLowerCase().replace(/[^a-z0-9_]/g, '');
  const rawName = text(decodeHdr('x-file-name'), 200);
  const ext = path.extname(rawName).toLowerCase() || '.wav';
  if (!['.wav', '.mp3', '.m4a', '.ogg', '.flac', '.webm'].includes(ext)) {
    throw problem(415, 'รองรับเฉพาะไฟล์เสียง .wav, .mp3, .m4a, .ogg, .flac');
  }
  const finalKey = parentVoice && emotion ? `${parentVoice}-${emotion}` : rawKey;
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(finalKey) || finalKey === 'him' || finalKey === 'she') {
    throw problem(400, 'รหัสเสียงต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 2–40 ตัว และห้ามทับ him/she หลัก');
  }
  if (!refText || refText.length < 4) {
    throw problem(400, 'กรุณาใส่ข้อความที่พูดตรงกับคลิปเสียงอ้างอิง (อย่างน้อย 4 ตัวอักษร)');
  }

  const customDir = path.join(root, 'studio', 'voices', 'custom');
  await mkdir(customDir, { recursive: true });
  const tmpRaw = path.join(customDir, '.' + randomUUID() + ext);
  const outWav = path.join(customDir, finalKey + '.wav');
  let count = 0;
  const maxRefBytes = 25 * 1024 * 1024;
  const cap = new Transform({
    transform(chunk, _enc, cb) {
      count += chunk.length;
      if (count > maxRefBytes) return cb(problem(413, 'ไฟล์เสียงอ้างอิงต้องไม่เกิน 25 MB'));
      cb(null, chunk);
    },
  });

  try {
    await pipeline(req, cap, createWriteStream(tmpRaw, { flags: 'wx', mode: 0o600 }));
    if (!count) throw problem(400, 'ไฟล์เสียงว่าง');
    // Convert to crisp 24 kHz mono PCM WAV (max 15s for optimal F5-TTS reference cloning)
    await runCmd('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', tmpRaw,
      '-t', '15', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outWav,
    ], 30000);
    const probe = await runCmd('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', outWav], 15000);
    const dur = Math.round((Number(probe.stdout.trim()) || 0) * 100) / 100;
    if (dur < 1.2) throw problem(400, 'คลิปเสียงอ้างอิงสั้นเกินไป (ควรยาวประมาณ 4–10 วินาที)');

    await withGlobalLock(async () => {
      const profiles = await readVoiceProfiles();
      profiles[finalKey] = {
        id: finalKey,
        label: label || (parentVoice && emotion ? `${parentVoice} · ${emotion}` : `${finalKey} (โคลนส่วนตัว)`),
        refAudio: path.posix.join('studio', 'voices', 'custom', finalKey + '.wav'),
        refText,
        refDuration: dur,
        speed: 0.92,
        ...(parentVoice ? { parentVoice } : {}),
        ...(emotion ? { emotion } : {}),
      };
      await saveVoiceProfiles(profiles);
    });
    // Clear cached preview & shot previews for this voice
    await clearPreviewFiles(['clone-' + finalKey + '.wav', 'shot-']);
    return await voiceMetaSnapshot();
  } finally {
    await rm(tmpRaw, { force: true }).catch(() => {});
  }
}

async function route(req, res) {
  headers(req, res);
  const url = new URL(req.url, 'http://' + req.headers.host);
  const cleanPath = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const method = req.method;
  const read = method === 'GET' || method === 'HEAD';
  if (read && files.has(cleanPath)) {
    const [file, mime] = files.get(cleanPath);
    return serveFile(req, res, publicDir, file, mime);
  }
  const [, group, id, action, arg, extra, ...rest] = cleanPath.split('/');
  if (group === 'js' && read && id && !action) {
    const file = path.basename(id);
    if (!/^[a-z0-9_-]+\.js$/i.test(file)) throw problem(404, 'ไม่พบไฟล์สคริปต์');
    return serveFile(req, res, path.join(publicDir, 'js'), file, 'text/javascript; charset=utf-8');
  }
  if (group === 'fonts' && read && id && !action) {
    const ext = path.extname(id).toLowerCase();
    const mime = formats.get(ext);
    if (!mime || !mime.startsWith('font/')) throw problem(404, 'ไม่พบฟอนต์');
    return serveFile(req, res, fontsDir, path.basename(id), mime, { cache: true });
  }
  if (group === 'previews' && read && id && !action) {
    const file = path.basename(id);
    if (!file.endsWith('.wav')) throw problem(404, 'ไม่พบไฟล์เสียงตัวอย่าง');
    return serveFile(req, res, path.join(publicDir, 'previews'), file, 'audio/wav', { cache: true });
  }
  if (group === 'core' && read) {
    const parts = cleanPath.split('/').slice(2).filter(Boolean);
    return serveLiveAsset(req, res, path.join(root, 'core'), parts, { cache: true });
  }
  if (group === 'node_modules' && id === 'three' && read) {
    const parts = cleanPath.split('/').slice(3).filter(Boolean);
    return serveLiveAsset(req, res, path.join(root, 'node_modules', 'three'), parts, { cache: true });
  }
  if (group === 'live' && read && id && action) {
    if (!slug.test(id) || !slug.test(action)) throw problem(404, 'ไม่พบพรีวิว');
    await readProject(id);
    const parts = cleanPath.split('/').slice(4).filter(Boolean);
    const baseDir = path.join(projectDir(id), 'runs', action, 'source');
    return serveLiveAsset(req, res, baseDir, parts.length ? parts : ['index.html'], { cache: false });
  }
  if (group === 'posters' && read && !action) {
    const style = findStyle(await styles(), id);
    if (!style) throw problem(404, 'ไม่พบสไตล์');
    return serveFile(req, res, styleFolder(style), style.personal ? 'styleframe.jpg' : 'poster.jpg', 'image/jpeg', { cache: true });
  }
  if (group !== 'api' || rest.length) throw problem(404, 'ไม่พบหน้านี้');
  if (id === 'bootstrap' && !action && method === 'GET') {
    const [catalogRows, items, agent, voiceMeta] = await Promise.all([styles(), projects(), status(false), voiceMetaSnapshot()]);
    return send(res, 200, {
      styles: catalogRows,
      projects: items.map(projectView),
      voices: voiceMeta.voices,
      voiceMeta,
      flowStyles: Object.values(FLOW_STYLE_LOCKS).map(({ id, label }) => ({ id, label })),
      connection: agent,
    });
  }
  if (id === 'connection' && !action && method === 'GET') return send(res, 200, await status(true));
  if (id === 'downloads' && action === 'recent' && !arg && method === 'GET') {
    const dlDir = path.join(os.homedir(), 'Downloads');
    const kindFilter = (url.searchParams.get('kind') || '').toLowerCase(); // 'video' | 'image' | ''
    const entries = await readdir(dlDir, { withFileTypes: true }).catch(() => []);
    const rows = [];
    for (const ent of entries) {
      if (!ent.isFile() || ent.name.startsWith('.')) continue;
      const ext = path.extname(ent.name).toLowerCase();
      const mime = formats.get(ext);
      if (!mime) continue;
      if (kindFilter === 'video' && !mime.startsWith('video/')) continue;
      if (kindFilter === 'image' && !mime.startsWith('image/')) continue;
      if (!kindFilter && !mime.startsWith('video/') && !mime.startsWith('image/')) continue;
      const info = await stat(path.join(dlDir, ent.name)).catch(() => null);
      if (!info || info.size < 1024 || info.size > sizeLimit) continue;
      rows.push({ name: ent.name, type: mime, size: info.size, mtimeMs: info.mtimeMs });
    }
    rows.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return send(res, 200, { files: rows.slice(0, 12) });
  }
  if (id === 'voice-preview' && !action && read) {
    const voiceId = url.searchParams.get('voice') || '';
    const wavPath = await ensureVoicePreview(voiceId);
    return serveFile(req, res, path.dirname(wavPath), path.basename(wavPath), 'audio/wav', { cache: false });
  }
  if (id === 'voices' && !action && method === 'GET') {
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id === 'voices' && action === 'ref' && !arg && method === 'POST') {
    return send(res, 201, await uploadVoiceRef(req));
  }
  if (id === 'voices' && action === 'ref' && arg && !extra && method === 'DELETE') {
    const key = arg.toLowerCase();
    if (key === 'him' || key === 'she') throw problem(400, 'ไม่สามารถลบเสียงหลัก Him/She ได้');
    const refPath = await withGlobalLock(async () => {
      const profiles = await readVoiceProfiles();
      if (!profiles[key]) throw problem(404, 'ไม่พบโปรไฟล์เสียงนี้');
      const rp = profiles[key].refAudio;
      delete profiles[key];
      await saveVoiceProfiles(profiles);
      return rp;
    });
    if (refPath && refPath.startsWith('studio/voices/custom/')) {
      await rm(path.join(root, refPath), { force: true }).catch(() => {});
    }
    await clearPreviewFiles(['clone-' + key + '.wav', 'shot-']);
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id === 'settings' && action === 'gemini' && !arg && method === 'PUT') {
    const input = await body(req);
    const patch = {};
    if (Array.isArray(input.apiKeys) || typeof input.apiKeys === 'string') {
      patch.geminiApiKeys = input.apiKeys;
    } else if (typeof input.apiKey === 'string') {
      patch.geminiApiKey = input.apiKey.trim();
    }
    if (typeof input.fallbackLocal === 'boolean') patch.geminiFallbackLocal = input.fallbackLocal;
    if (typeof input.fallbackVoice === 'string' && input.fallbackVoice.trim()) patch.geminiFallbackVoice = input.fallbackVoice.trim();
    if (typeof input.model === 'string') patch.geminiTtsModel = input.model.trim() || DEFAULT_GEMINI_TTS_MODEL;
    if (typeof input.stylePrompt === 'string') patch.geminiStylePrompt = input.stylePrompt.trim();
    if (Array.isArray(input.availableModels)) patch.geminiAvailableModels = input.availableModels;
    let saved = await withGlobalLock(() => saveStudioSettings(patch));
    if (input.verify && saved.geminiApiKey) {
      const found = await fetchGeminiTtsModels(saved.geminiApiKey);
      const nextPatch = { geminiAvailableModels: found };
      if (found.length && !found.includes(saved.geminiTtsModel)) {
        const preferred = found.find(m => /flash.*tts/i.test(m)) || found[0];
        if (preferred) nextPatch.geminiTtsModel = preferred;
      }
      saved = await withGlobalLock(() => saveStudioSettings(nextPatch));
    }
    await clearPreviewFiles(['gemini-', 'shot-']);
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id === 'settings' && action === 'gemini' && arg === 'sync' && method === 'POST') {
    const settings = await readStudioSettings();
    if (!settings.geminiApiKey) throw problem(400, 'กรุณาบันทึก Gemini API Key ก่อนตรวจสอบโมเดล');
    const found = await fetchGeminiTtsModels(settings.geminiApiKey);
    const patch = { geminiAvailableModels: found };
    if (found.length && !found.includes(settings.geminiTtsModel)) {
      const preferred = found.find(m => /flash.*tts/i.test(m)) || found[0];
      if (preferred) patch.geminiTtsModel = preferred;
    }
    await withGlobalLock(() => saveStudioSettings(patch));
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id === 'settings' && action === 'elevenlabs' && !arg && method === 'PUT') {
    const input = await body(req);
    const patch = {};
    if (typeof input.apiKey === 'string') patch.elevenlabsApiKey = input.apiKey.trim();
    if (typeof input.model === 'string') patch.elevenlabsModel = input.model.trim() || 'eleven_v3';
    if (Array.isArray(input.voices)) patch.elevenlabsVoices = input.voices;
    let saved = await withGlobalLock(() => saveStudioSettings(patch));
    if (input.sync && saved.elevenlabsApiKey) {
      const synced = await fetchElevenLabsVoices(saved.elevenlabsApiKey);
      saved = await withGlobalLock(() => saveStudioSettings({ elevenlabsVoices: synced }));
    }
    await clearPreviewFiles(['eleven-', 'shot-']);
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id === 'settings' && action === 'elevenlabs' && arg === 'sync' && method === 'POST') {
    const settings = await readStudioSettings();
    if (!settings.elevenlabsApiKey) throw problem(400, 'กรุณาบันทึก ElevenLabs API Key ก่อนดึงรายชื่อเสียง');
    const synced = await fetchElevenLabsVoices(settings.elevenlabsApiKey);
    await withGlobalLock(() => saveStudioSettings({ elevenlabsVoices: synced }));
    return send(res, 200, await voiceMetaSnapshot());
  }
  if (id !== 'projects') throw problem(404, 'ไม่พบหน้านี้');

  // Profiles CRUD
  if (!action && method === 'POST') {
    const input = await body(req);
    return send(res, 201, projectView(await createProject(input, await styles())));
  }
  if (!arg && method === 'GET') return send(res, 200, projectView(await readProject(action)));
  if (!arg && method === 'PUT') {
    const input = await body(req);
    return send(res, 200, await mutate(action, async p => {
      const updated = updateProject(p, input, await styles());
      await persist(updated);
      return projectView(updated);
    }));
  }
  if (!arg && method === 'DELETE') {
    if (active.has(action) || pending.has(action)) throw problem(409, 'ยกเลิกงานที่กำลังทำหรือรอการบันทึกเสร็จก่อนลบโปรไฟล์');
    pending.add(action);
    try {
      await deleteProject(action);
      return send(res, 200, { deleted: action });
    } finally {
      pending.delete(action);
    }
  }

  // Episodes CRUD (Series profile)
  if (arg === 'episodes' && !extra && method === 'POST') {
    const input = await body(req);
    return send(res, 201, await mutate(action, async p => {
      const updated = addEpisode(p, input);
      await persist(updated);
      return projectView(updated);
    }));
  }
  if (arg === 'episodes' && extra && method === 'PUT') {
    const input = await body(req);
    return send(res, 200, await mutate(action, async p => {
      const updated = updateEpisode(p, extra, input);
      await persist(updated);
      return projectView(updated);
    }));
  }
  if (arg === 'episodes' && extra && method === 'DELETE') {
    return send(res, 200, await mutate(action, async p => {
      const updated = deleteEpisode(p, extra);
      await persist(updated);
      return projectView(updated);
    }));
  }

  // Jobs (Chat & Rerender) + SSE Live Event Stream (0ms-lag progress & logs)
  if (arg === 'events' && !extra && method === 'GET') {
    await readProject(action);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const sendEv = (eventName, data) => {
      if (res.destroyed || res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const curJob = active.get(action);
    sendEv('init', { job: curJob ? snapshot(curJob) : null });
    const unsub = subscribeJob(action, payload => {
      sendEv(payload.type || 'job', payload);
    });
    const hb = setInterval(() => {
      if (res.destroyed || res.writableEnded) return;
      res.write(': ping\n\n');
    }, 20000);
    hb.unref?.();
    req.on('close', () => {
      clearInterval(hb);
      unsub();
    });
    return;
  }
  if (arg === 'jobs' && !extra && method === 'POST') {
    const input = await body(req);
    return send(res, 202, await mutate(action, async p => startJob(p, await styles(), input)));
  }
  if (arg === 'jobs' && extra === 'active' && method === 'DELETE') return send(res, 202, cancel(action));

  // Per-shot voice preview
  if (arg === 'shot-voice-preview' && !extra && method === 'POST') {
    const input = await body(req);
    const project = await readProject(action);
    const wavPath = await previewShotVoice(project, input);
    return serveFile(req, res, path.dirname(wavPath), path.basename(wavPath), 'audio/wav');
  }

  // Active run timeline for Live Scene Preview
  if (arg === 'timeline' && !extra && method === 'GET') {
    const project = await readProject(action);
    const epId = url.searchParams.get('ep') || '';
    const target = targetOf(project, epId);
    const runId = [url.searchParams.get('run'), target.source?.job, target.output?.job].find(r => r && slug.test(r)) || '';
    if (!runId) throw problem(404, 'ยังไม่มีฉากสำหรับพรีวิวสด');
    const tlPath = path.join(projectDir(action), 'runs', runId, 'source', 'timeline.json');
    let tl = null;
    try {
      const chunks = [];
      for await (const c of createReadStream(tlPath)) chunks.push(c);
      tl = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      let cur = 0;
      const shots = (target.shots || []).map((sh, i) => {
        const sec = Math.max(1, Number(sh.seconds) || 3);
        const row = { index: i + 1, id: 's' + String(i + 1).padStart(2, '0'), title: sh.title || `ฉาก ${i + 1}`, start: Math.round(cur * 100) / 100, end: Math.round((cur + sec) * 100) / 100, seconds: sec };
        cur += sec;
        return row;
      });
      tl = { totalDuration: Math.round(cur * 100) / 100, shots };
    }
    return send(res, 200, { runId, timeline: tl });
  }

  // Run still preview (QA frames per shot)
  if (arg === 'stills' && extra && read) {
    const project = await readProject(action);
    const epId = url.searchParams.get('ep') || '';
    const target = targetOf(project, epId);
    const file = path.basename(extra);
    if (!/\.(jpg|jpeg|png|webp)$/i.test(file)) throw problem(404, 'ไม่พบภาพตัวอย่าง');
    const candidateRuns = [...new Set([
      url.searchParams.get('run'),
      target.output?.job,
      target.source?.job,
      target.checkpoint?.jobId,
    ].filter(r => r && slug.test(r)))];
    let base = '';
    for (const runId of candidateRuns) {
      const dir = path.join(projectDir(action), 'runs', runId, 'export', 'stills');
      if (await stat(path.join(dir, file)).then(s => s.isFile()).catch(() => false)) {
        base = dir;
        break;
      }
    }
    if (!base) throw problem(404, 'ไม่พบภาพตัวอย่าง');
    const mime = formats.get(path.extname(file).toLowerCase()) || 'image/jpeg';
    return serveFile(req, res, base, file, mime, { cache: Boolean(url.searchParams.get('v')) });
  }

  // Google Flow / Veo Master Storyboard & Video Prompt Pack (Zero-wait builder + saves prompts onto shots)
  if (arg === 'flow-pack' && !extra && method === 'POST') {
    const input = await body(req);
    return send(res, 200, await mutate(action, async p => {
      const target = targetOf(p, input.episodeId);
      const pack = buildFlowPack(p, target, {
        flowStyle: input.flowStyle || 'stickman-3d',
        onlyVideo: input.onlyVideo !== false,
      });
      if (input.applyPrompts !== false && Array.isArray(target.shots)) {
        const byIdx = new Map(pack.shotPrompts.map(sp => [sp.shotIndex, sp.prompt]));
        target.shots = target.shots.map((sh, i) => byIdx.has(i) ? { ...sh, videoPrompt: byIdx.get(i) } : sh);
        p.revision++;
        p.updatedAt = new Date().toISOString();
        target.updatedAt = p.updatedAt;
        await persist(p);
      }
      return { pack, project: projectView(p) };
    }));
  }

  // 1-Click import from ~/Downloads into project assets (and optional shot attachment)
  if (arg === 'import-download' && !extra && method === 'POST') {
    const input = await body(req);
    const baseName = path.basename(String(input?.fileName || ''));
    if (!baseName || baseName !== input?.fileName || baseName.startsWith('.')) {
      throw problem(400, 'ชื่อไฟล์ใน Downloads ไม่ถูกต้อง');
    }
    const ext = path.extname(baseName).toLowerCase();
    const mime = formats.get(ext);
    if (!mime || (!mime.startsWith('video/') && !mime.startsWith('image/'))) {
      throw problem(400, 'รองรับเฉพาะไฟล์วิดีโอ (.mp4/.mov/.webm) หรือภาพ (.jpg/.png/.webp)');
    }
    const downloadsDir = path.join(os.homedir(), 'Downloads');
    const srcPath = path.join(downloadsDir, baseName);
    const [realDl, realSrc] = await Promise.all([
      realpath(downloadsDir).catch(() => ''),
      realpath(srcPath).catch(() => ''),
    ]);
    if (!realDl || !realSrc || (!realSrc.startsWith(realDl + path.sep) && realSrc !== realDl)) {
      throw problem(403, 'ไม่อนุญาตให้นำเข้าไฟล์นอกโฟลเดอร์ Downloads');
    }
    const info = await stat(realSrc).catch(() => null);
    if (!info?.isFile() || info.size > sizeLimit) throw problem(404, 'ไม่พบไฟล์ใน Downloads หรือไฟล์ใหญ่เกินกำหนด');

    return send(res, 201, await mutate(action, async p => {
      if ((p.assets || []).length >= 80) throw problem(400, 'โปรไฟล์นี้มีไฟล์ครบขีดจำกัดแล้ว (80 ไฟล์) กรุณาลบไฟล์ที่ไม่ใช้ก่อนครับ');
      const assetId = 'a-' + randomUUID().slice(0, 8);
      const file = assetId + ext;
      const destDir = path.join(projectDir(p.id), 'assets');
      await mkdir(destDir, { recursive: true });
      await copyFile(realSrc, path.join(destDir, file));
      const asset = { id: assetId, name: baseName.slice(0, 120), file, type: mime, size: info.size, uploadedAt: new Date().toISOString() };
      p.assets.push(asset);
      const target = targetOf(p, input.episodeId);
      const idx = Number(input.shotIndex);
      if (Number.isInteger(idx) && idx >= 0 && Array.isArray(target.shots) && target.shots[idx]) {
        const vt = mime.startsWith('video/') ? 'video' : 'image';
        target.shots[idx] = { ...target.shots[idx], visualType: vt, clipAsset: assetId };
      }
      if (input.setAsMasterStoryboard && mime.startsWith('image/')) {
        p.masterStoryboardAsset = assetId;
      }
      p.revision++;
      p.updatedAt = new Date().toISOString();
      target.updatedAt = p.updatedAt;
      await persist(p);
      return { asset, project: projectView(p) };
    }));
  }

  // Auto-Slice a Master Storyboard Grid image into individual shot panels (0 Flow credits!)
  if (arg === 'slice-storyboard' && !extra && method === 'POST') {
    const input = await body(req);
    return send(res, 200, await mutate(action, async p => {
      const target = targetOf(p, input.episodeId);
      const assetId = String(input?.assetId || p.masterStoryboardAsset || '');
      const asset = p.assets.find(a => a.id === assetId && a.type.startsWith('image/'));
      if (!asset) throw problem(400, 'กรุณาอัปโหลดหรือเลือกภาพ Master Storyboard ก่อนหั่นช่อง');
      const shots = Array.isArray(target.shots) ? target.shots : [];
      if (!shots.length) throw problem(400, 'ยังไม่มีฉากในสตอรีบอร์ด');

      const assetsDir = path.join(projectDir(p.id), 'assets');
      const srcImg = path.join(assetsDir, asset.file);
      const prefix = 'sb-' + randomUUID().slice(0, 6);
      const pyBin = venvPython;
      const pyArgs = [
        path.join(root, 'core', 'flow', 'slice_storyboard.py'),
        srcImg,
        assetsDir,
        '--count', String(shots.length),
        '--prefix', prefix,
      ];
      if (Number(input.cols) > 0 && Number(input.rows) > 0) {
        pyArgs.push('--cols', String(Number(input.cols)), '--rows', String(Number(input.rows)));
      }
      let parsed;
      const newIds = [];
      try {
        const resCmd = await runCmd(pyBin, pyArgs, 60000).catch(e => {
          throw problem(500, 'หั่นแผ่น Storyboard ไม่สำเร็จ: ' + String(e.message || '').slice(0, 200));
        });
        parsed = JSON.parse(resCmd.stdout.trim());
        const filesList = Array.isArray(parsed.files) ? parsed.files : [];
        const now = new Date().toISOString();
        for (let i = 0; i < filesList.length; i++) {
          const fname = filesList[i];
          const st = await stat(path.join(assetsDir, fname)).catch(() => null);
          if (!st) continue;
          const panelId = 'a-' + randomUUID().slice(0, 8);
          const destFile = panelId + '.jpg';
          await copyFile(path.join(assetsDir, fname), path.join(assetsDir, destFile));
          await rm(path.join(assetsDir, fname), { force: true }).catch(() => {});
          p.assets.push({
            id: panelId,
            name: `Storyboard Panel ${i + 1}.jpg`,
            file: destFile,
            type: 'image/jpeg',
            size: st.size,
            uploadedAt: now,
          });
          newIds.push(panelId);
        }
        // Keep total assets clean by pruning unreferenced old storyboard panels if > 80
        if (p.assets.length > 80) {
          const used = new Set([p.narration, p.music, p.masterStoryboardAsset, ...newIds]);
          for (const s of p.shots || []) if (s.clipAsset) used.add(s.clipAsset);
          for (const ep of p.episodes || []) for (const s of ep.shots || []) if (s.clipAsset) used.add(s.clipAsset);
          const kept = [];
          for (const a of p.assets) {
            if (p.assets.length - kept.length > 0 && kept.length >= 60 && !used.has(a.id) && /^Storyboard Panel /i.test(a.name)) {
              await rm(path.join(assetsDir, a.file), { force: true }).catch(() => {});
              continue;
            }
            kept.push(a);
          }
          p.assets = kept;
        }
      } finally {
        const leftover = await readdir(assetsDir).catch(() => []);
        for (const f of leftover) {
          if (f.startsWith(prefix)) await rm(path.join(assetsDir, f), { force: true }).catch(() => {});
        }
      }
      const now = new Date().toISOString();
      p.masterStoryboardAsset = asset.id;
      target.shots = shots.map((sh, i) => {
        if (!newIds[i]) return sh;
        // Keep existing uploaded Flow .mp4 video shots untouched unless forceOverwrite is set
        if (!input.overwriteVideos && sh.visualType === 'video' && sh.clipAsset) return sh;
        return { ...sh, visualType: 'image', clipAsset: newIds[i] };
      });
      p.revision++;
      p.updatedAt = now;
      target.updatedAt = now;
      await persist(p);
      return { cols: parsed.cols, rows: parsed.rows, sliced: newIds.length, project: projectView(p) };
    }));
  }

  // Assets
  if (arg === 'assets' && !extra && method === 'POST') return send(res, 201, await mutate(action, p => upload(req, p)));
  if (arg === 'assets' && extra && method === 'DELETE') {
    return send(res, 200, await mutate(action, async p => {
      const removed = p.assets.find(a => a.id === extra);
      if (!removed) throw problem(404, 'ไม่พบไฟล์');
      p.assets = p.assets.filter(a => a.id !== extra);
      for (const role of ['narration', 'music', 'masterStoryboardAsset']) if (p[role] === extra) p[role] = '';
      const clearClipRef = list => Array.isArray(list) ? list.map(sh => sh.clipAsset === extra ? { ...sh, clipAsset: '' } : sh) : list;
      p.shots = clearClipRef(p.shots);
      if (Array.isArray(p.episodes)) {
        p.episodes = p.episodes.map(ep => ({ ...ep, shots: clearClipRef(ep.shots) }));
      }
      p.revision++;
      p.updatedAt = new Date().toISOString();
      await persist(p);
      if (removed.file && path.basename(removed.file) === removed.file) {
        await rm(path.join(projectDir(p.id), 'assets', removed.file), { force: true }).catch(() => {});
      }
      return projectView(p);
    }));
  }
  if (arg === 'assets' && extra && read) {
    const project = await readProject(action);
    const asset = project.assets.find(a => a.id === extra);
    if (!asset || !slug.test(asset.id) || path.basename(asset.file) !== asset.file) throw problem(404, 'ไม่พบไฟล์');
    const isDownload = url.searchParams.has('download');
    return serveFile(req, res, path.join(projectDir(action), 'assets'), asset.file, asset.type, {
      download: isDownload ? asset.name : '',
      cache: !isDownload,
    });
  }

  // Cover (thumbnail): new art from the image generator + PNG export of the text layer (see studio/cover.mjs)
  if (arg === 'covers') {
    const project = await readProject(action);
    const epId = url.searchParams.get('ep') || '';
    const target = targetOf(project, epId);
    const key = coverKey(project, target);
    const epQ = isSeriesType(project.type) ? '?ep=' + encodeURIComponent(target.id) : '';
    const artUrl = a => '/api/projects/' + project.id + '/covers/' + encodeURIComponent(a.file) + epQ;
    const styleList = await styles();
    if (!extra && read) {
      const state = await readCovers(project.id, key);
      const artStyle = state.ui.artStyle && findStyle(styleList, state.ui.artStyle) ? state.ui.artStyle : project.style;
      const fontKey = state.ui.fontKey || await coverFontKey(findStyle(styleList, artStyle));
      return send(res, 200, {
        key, defaults: coverDefaults(project, target), ui: state.ui, artStyle, fontKey,
        layouts: COVER_LAYOUTS, ratios: COVER_RATIOS, chat: state.chat,
        art: state.art.map(a => ({ ...a, url: artUrl(a) })),
      });
    }
    if (read && /^art-[a-z0-9-]+\.(png|jpg)$/i.test(extra || '')) {
      const file = path.basename(extra);
      if (!/^art-[a-z0-9-]+\.(png|jpg)$/i.test(file)) throw problem(404, 'ไม่พบภาพปก');
      return serveFile(req, res, coverFolder(project.id, key), file, file.endsWith('.png') ? 'image/png' : 'image/jpeg', { cache: true });
    }
    if (extra === 'art' && method === 'POST') {
      const input = await body(req);
      return send(res, 202, await mutate(action, p => startCoverArtJob(p, styleList, { ...input, episodeId: epId || input.episodeId || '' })));
    }
    if (extra && /^c[a-z0-9]{6,16}$/.test(extra) && method === 'DELETE') {
      const state = await removeCoverArt(project.id, key, extra);
      return send(res, 200, { art: state.art.map(a => ({ ...a, url: artUrl(a) })), ui: state.ui });
    }
    if (extra === 'chat' && method === 'POST') {
      return send(res, 200, await coverChat(project, target, key, await body(req)));
    }
    if (extra === 'ui' && method === 'PUT') {
      const input = await body(req);
      const state = await readCovers(project.id, key);
      state.ui = { ...state.ui, ...cleanCoverUi(input) };
      await writeCovers(project.id, key, state);
      return send(res, 200, { ui: state.ui });
    }
    if (extra === 'export.png' && read) {
      const q = url.searchParams;
      const state = await readCovers(project.id, key);
      const defaults = coverDefaults(project, target);
      const ratio = COVER_RATIOS.includes(q.get('ratio')) ? q.get('ratio') : (state.ui.ratio || '16:9');
      const layout = COVER_LAYOUTS.includes(q.get('layout')) ? q.get('layout') : (state.ui.layout || 'A');
      const scale = Number(q.get('scale') || state.ui.scale || 2);
      const art = pickArt(state, ratio, q.get('art') || '');
      if (!art) throw problem(404, 'ยังไม่มีภาพปกสัดส่วน ' + ratio + ' กรุณากดสร้างภาพปกก่อน');
      const pick = (name, fallback) => (q.has(name) ? text(q.get(name), 160) : (typeof state.ui[name] === 'string' ? state.ui[name] : fallback));
      const artStyle = findStyle(styleList, q.get('artStyle') || art.styleKey || state.ui.artStyle || project.style) || findStyle(styleList, project.style);
      const spec = {
        layout, ratio, title: pick('title', defaults.title), kicker: pick('kicker', defaults.kicker), sub: pick('sub', defaults.sub),
        artUrl: artUrl(art), fontKey: q.get('fontKey') || state.ui.fontKey || await coverFontKey(artStyle), guides: q.has('guides') ? q.get('guides') === '1' : Boolean(state.ui.guides),
        ...cleanComp(q.has('comp') ? safeJson(q.get('comp')) : (state.ui.comp?.[ratio] || {})),
      };
      const out = await exportCoverPng('http://' + host + ':' + port, spec, scale);
      const label = (isSeriesType(project.type) ? project.title + '-EP' + target.number : project.title).replace(/[\\/]/g, '-');
      const headersOut = { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Cover-Size': out.width + 'x' + out.height };
      if (q.has('download')) headersOut['Content-Disposition'] = "attachment; filename*=UTF-8''" + encodeURIComponent(label + '-cover-' + ratio.replace(':', 'x') + '-' + out.width + 'x' + out.height + '.png');
      res.writeHead(200, { ...headersOut, 'Content-Length': out.png.length });
      return res.end(req.method === 'HEAD' ? undefined : out.png);
    }
  }

  // Exports (supports optional ?ep=<episodeId> for Series!)
  if (arg === 'export' && extra && read) {
    const allowed = { 'film.mp4': 'video/mp4', 'poster.jpg': 'image/jpeg', 'captions.srt': 'text/plain; charset=utf-8', 'captions.vtt': 'text/vtt; charset=utf-8' };
    const project = await readProject(action);
    const epId = url.searchParams.get('ep') || '';
    const target = targetOf(project, epId);
    if (!target.output || !slug.test(target.output.job) || !Object.hasOwn(allowed, extra)) throw problem(404, 'ยังไม่มีไฟล์ส่งออก');
    const base = path.join(projectDir(action), 'runs', target.output.job, 'export');
    const label = isSeriesType(project.type) ? `${project.title}-EP${target.number}` : project.title;
    const filename = label.replace(/[\\/]/g, '-') + path.extname(extra);
    return serveFile(req, res, base, extra, allowed[extra], { download: url.searchParams.has('download') ? filename : '' });
  }
  throw problem(404, 'ไม่พบหน้านี้');
}

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid LEMO_STUDIO_PORT');
await seed();
const server = http.createServer((req, res) => {
  route(req, res).catch(e => {
    if (res.destroyed || res.headersSent) return;
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Studio บันทึกหรือเปิดข้อมูลไม่สำเร็จ' });
  });
});
server.requestTimeout = 300000;
server.listen(port, host, () => console.log('Lemo Studio ready at http://' + host + ':' + port));

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections?.();
  await closeCoverBrowser();
  const running = [...active];
  for (const [id, job] of running) if (job.status === 'running') cancel(id);
  await Promise.allSettled(running.map(([, job]) => job.completion));
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
