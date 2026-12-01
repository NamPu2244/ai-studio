import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, readFile, realpath, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { active, cancel, connection, snapshot, startJob } from './jobs.mjs';
import { catalog, createProject, findStyle, formats, persist, problem, projectDir, projects, readProject, root, seed, slug, styleFolder, text, updateProject } from './store.mjs';

const publicDir = path.join(root, 'studio', 'public');
const port = Number(process.env.LEMO_STUDIO_PORT || 4173);
const host = '127.0.0.1';
const sizeLimit = 120 * 1024 * 1024;
const pending = new Set();
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/studio.css', ['studio.css', 'text/css; charset=utf-8']],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
]);
let styleCache, styleTime = 0;
let connectionResult, connectionTime = 0;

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
    if (size > 380000) throw problem(413, 'ข้อมูลโปรเจกต์ใหญ่เกินกำหนด');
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
  const { history, ...project } = p;
  const current = active.get(p.id);
  return {
    ...project, history: history.map(({ log, ...item }) => item),
    job: current && history[0]?.id !== current.id ? { ...snapshot(current), status: 'running' } : history[0] || null,
  };
}

async function mutate(id, operation) {
  if (active.has(id) || pending.has(id)) throw problem(409, 'โปรเจกต์กำลังทำงานหรือกำลังบันทึก');
  pending.add(id);
  try { return await operation(await readProject(id)); }
  finally { pending.delete(id); }
}

async function upload(req, p) {
  const name = text(req.headers['x-file-name'] ? decodeURIComponent(req.headers['x-file-name']) : '', 200);
  const extension = path.extname(name).toLowerCase();
  if (!formats.has(extension) || !name || /[/\\\u0000-\u001f]/u.test(name)) throw problem(415, 'รูปแบบไฟล์นี้ยังไม่รองรับ');
  if (p.assets.length >= 50) throw problem(400, 'โปรเจกต์ใส่ไฟล์ได้สูงสุด 50 ไฟล์');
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

function headers(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://raw.githubusercontent.com; " +
    "media-src 'self' https://lemomo-ai.github.io; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const allowedHost = new Set([host + ':' + port, 'localhost:' + port]);
  if (!allowedHost.has(req.headers.host) || req.headers['sec-fetch-site'] === 'cross-site') throw problem(403, 'Studio ใช้จากเครื่องนี้เท่านั้น');
  if (!['GET', 'HEAD'].includes(req.method)) {
    if (req.headers.origin !== 'http://' + req.headers.host || req.headers['x-lemo-studio'] !== '1') {
      throw problem(403, 'เปิดคำสั่งจากหน้า Studio');
    }
  }
}

async function route(req, res) {
  headers(req, res);
  const url = new URL(req.url, 'http://' + req.headers.host);
  const method = req.method;
  const read = method === 'GET' || method === 'HEAD';
  if (read && files.has(url.pathname)) {
    const [file, mime] = files.get(url.pathname);
    return serveFile(req, res, publicDir, file, mime);
  }
  const [, group, id, action, arg, extra, ...rest] = url.pathname.split('/');
  if (group === 'posters' && read && !action) {
    const style = findStyle(await styles(), id);
    if (!style) throw problem(404, 'ไม่พบสไตล์');
    return serveFile(req, res, styleFolder(style), style.personal ? 'styleframe.jpg' : 'poster.jpg', 'image/jpeg', { cache: true });
  }
  if (group !== 'api' || rest.length) throw problem(404, 'ไม่พบหน้านี้');
  if (id === 'bootstrap' && !action && method === 'GET') {
    const [catalogRows, items, codex] = await Promise.all([styles(), projects(), status(false)]);
    return send(res, 200, { styles: catalogRows, projects: items.map(projectView), connection: codex });
  }
  if (id === 'connection' && !action && method === 'GET') return send(res, 200, await status(true));
  if (id !== 'projects') throw problem(404, 'ไม่พบหน้านี้');
  if (!action && method === 'POST') return send(res, 201, projectView(await createProject((await body(req)).title)));
  if (!arg && method === 'GET') return send(res, 200, projectView(await readProject(action)));
  if (!arg && method === 'PUT') {
    const input = await body(req);
    return send(res, 200, await mutate(action, async p => {
      const updated = updateProject(p, input, await styles());
      if (p !== updated) await persist(updated);
      return projectView(updated);
    }));
  }
  if (arg === 'jobs' && !extra && method === 'POST') {
    const input = await body(req);
    return send(res, 202, await mutate(action, async p => startJob(p, await styles(), input)));
  }
  if (arg === 'jobs' && extra === 'active' && method === 'DELETE') return send(res, 202, cancel(action));
  if (arg === 'assets' && !extra && method === 'POST') return send(res, 201, await mutate(action, p => upload(req, p)));
  if (arg === 'assets' && extra && method === 'DELETE') {
    return send(res, 200, await mutate(action, async p => {
      if (!p.assets.some(a => a.id === extra)) throw problem(404, 'ไม่พบไฟล์');
      p.assets = p.assets.filter(a => a.id !== extra);
      for (const role of ['narration', 'music']) if (p[role] === extra) p[role] = '';
      p.revision++;
      p.updatedAt = new Date().toISOString();
      await persist(p);
      return projectView(p);
    }));
  }
  if (arg === 'assets' && extra && read) {
    const project = await readProject(action);
    const asset = project.assets.find(a => a.id === extra);
    if (!asset || !slug.test(asset.id) || path.basename(asset.file) !== asset.file) throw problem(404, 'ไม่พบไฟล์');
    return serveFile(req, res, path.join(projectDir(action), 'assets'), asset.file, asset.type, { download: asset.name });
  }
  if (arg === 'export' && extra && read) {
    const allowed = { 'film.mp4': 'video/mp4', 'poster.jpg': 'image/jpeg', 'captions.srt': 'text/plain; charset=utf-8', 'captions.vtt': 'text/vtt; charset=utf-8' };
    const project = await readProject(action);
    if (!project.output || !slug.test(project.output.job) || !Object.hasOwn(allowed, extra)) throw problem(404, 'ยังไม่มีไฟล์ส่งออก');
    const base = path.join(projectDir(action), 'runs', project.output.job, 'export');
    const filename = project.title.replace(/[\\/]/g, '-') + path.extname(extra);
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
server.requestTimeout = 120000;
server.listen(port, host, () => console.log('Lemo Studio ready at http://' + host + ':' + port));

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close();
  const running = [...active];
  for (const [id, job] of running) if (job.status === 'running') cancel(id);
  await Promise.allSettled(running.map(([, job]) => job.completion));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
