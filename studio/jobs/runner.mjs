/**
 * Core Subprocess Runner, Antigravity CLI Orchestration, Effort Tiering & Live Job Event Bus.
 */
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { atomicJson, root } from '../store.mjs';
import { describeStreamEvent, estimateTokens, parseStreamEvents } from '../prompts.mjs';

export const cli = process.env.LEMO_AGY_BIN || 'agy';
export const pythonIn = dir => process.platform === 'win32'
  ? path.join(root, dir, 'Scripts', 'python.exe')
  : path.join(root, dir, 'bin', 'python');
// setup.sh's .venv/bin/python shim forces UTF-8 on Windows; calling python.exe directly must keep that (Thai text in args and output).
export const pyEnv = (file, env = process.env) => process.platform === 'win32' && /python(\.exe)?$/i.test(file)
  ? { ...env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
  : env;
export const venvPython = pythonIn('.venv');
export const clonePython = pythonIn('.venv-clone');
// POSIX shell for core/render/mux.sh and tools/*.sh. Stays plain 'sh' when PATH has it (all non-Windows hosts).
// On Windows, falls back to Git for Windows' sh.exe so a Studio started with a PATH lacking Git still works.
function findSh() {
  if (process.env.LEMO_SH_BIN) return process.env.LEMO_SH_BIN;
  if (process.platform !== 'win32') return 'sh';
  const dirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  const gitRoots = [
    ...dirs.filter(d => /[\\/]git[\\/](cmd|bin|usr[\\/]bin|mingw64[\\/]bin)$/i.test(d)).map(d => d.replace(/[\\/](cmd|bin|usr[\\/]bin|mingw64[\\/]bin)$/i, '')),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Git'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Git'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Git'),
  ].filter(Boolean);
  const fromPath = [...dirs.map(d => path.join(d, 'sh.exe')), ...gitRoots.map(g => path.join(g, 'usr', 'bin', 'sh.exe'))].find(c => existsSync(c));
  return fromPath || gitInstallShFromRegistry() || 'sh';
}
function gitInstallShFromRegistry() {
  for (const hive of ['HKLM', 'HKCU']) {
    try {
      const out = execFileSync('reg', ['query', `${hive}\\SOFTWARE\\GitForWindows`, '/v', 'InstallPath'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const dir = /InstallPath\s+REG_SZ\s+(.+)/.exec(out)?.[1]?.trim();
      const sh = dir && path.join(dir, 'usr', 'bin', 'sh.exe');
      if (sh && existsSync(sh)) return sh;
    } catch { /* key absent: try next hive */ }
  }
  return null;
}
export const shBin = findSh();
// The scripts call awk, mv, sed... that live beside sh.exe, so put that folder on the child's PATH too.
export function shEnv(base = process.env) {
  if (process.platform !== 'win32' || !path.isAbsolute(shBin)) return base;
  const key = Object.keys(base).find(k => k.toLowerCase() === 'path') || 'PATH';
  const dir = path.dirname(shBin);
  const cur = base[key] || '';
  if (cur.split(path.delimiter).some(d => d.toLowerCase() === dir.toLowerCase())) return base;
  return { ...base, [key]: cur ? cur + path.delimiter + dir : dir };
}
export const previewDir = path.join(root, '.lemo-cache', 'voice-previews');
export const sharedTtsCacheDir = path.join(root, '.lemo-cache', 'tts-clone');
export const bundledPreviewDir = path.join(root, 'studio', 'public', 'previews');

export function shortId(prefix = 'r') {
  return prefix + '-' + randomUUID().slice(0, 6);
}

export const active = new Map();
const jobSubscribers = new Map(); // projectId -> Set<fn(eventPayload)>
const emitTimers = new Map();     // projectId -> throttle timer
const pendingPayloads = new Map(); // projectId -> latest throttled payload
let cachedModels, modelsTime = 0;

export function subscribeJob(projectId, listener) {
  let set = jobSubscribers.get(projectId);
  if (!set) {
    set = new Set();
    jobSubscribers.set(projectId, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (!set.size) jobSubscribers.delete(projectId);
  };
}

export function emitJobEvent(projectId, payload, immediate = false) {
  if (!projectId) return;
  const set = jobSubscribers.get(projectId);
  if (!set || !set.size) return;
  pendingPayloads.set(projectId, payload);
  const flush = () => {
    emitTimers.delete(projectId);
    const latest = pendingPayloads.get(projectId);
    pendingPayloads.delete(projectId);
    const cur = jobSubscribers.get(projectId);
    if (!cur || !latest) return;
    for (const fn of cur) {
      try { fn(latest); } catch { /* ignore subscriber error */ }
    }
  };
  if (immediate) {
    const t = emitTimers.get(projectId);
    if (t) clearTimeout(t);
    flush();
    return;
  }
  if (!emitTimers.has(projectId)) {
    const t = setTimeout(flush, 150);
    t.unref?.();
    emitTimers.set(projectId, t);
  }
}

export function stop(child, signal = 'SIGTERM') {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch (e) {
    if (e?.code !== 'ESRCH' && e?.code !== 'EPERM') {
      try { child.kill(signal); } catch { /* ignore */ }
    }
  }
}

export function log(job, message) {
  const row = String(message || '').trim().slice(0, 1000);
  if (!row) return;
  job.log.push(row);
  if (job.log.length > 180) job.log.shift();
  if (job.projectId) emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, false);
}

export function setStage(job, stage, progress, statusText, techLog = '') {
  job.stage = stage;
  job.progress = progress;
  if (statusText) job.statusText = statusText;
  log(job, techLog || statusText);
  if (job.projectId) emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, true);
}

export function snapshot(job) {
  const { id, kind, episodeId, status, stage, progress, statusText, log: logs, error, startedAt, endedAt, qa, metrics } = job;
  return {
    id, kind, episodeId: episodeId || '', status, stage, progress,
    statusText: statusText || '', log: [...logs], error, startedAt, endedAt,
    qa: qa || null,
    metrics: metrics ? structuredClone(metrics) : null,
  };
}

export function run(file, args, options = {}) {
  const { job, input = '', env = process.env, cwd = root, timeout = 180000, stallMs = 0, maxStdout = 800000, onLine, onStderr } = options;
  if (job?.cancelled) return Promise.reject(new Error('ยกเลิกงานแล้ว'));
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd, env: pyEnv(file, env), detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    if (job) job.child = child;
    let stdout = '', stderr = '', timedOut = false, stalled = false;
    let lastBeat = Date.now();
    const timer = setTimeout(() => {
      timedOut = true;
      stop(child, 'SIGTERM');
      const killTimer = setTimeout(() => stop(child, 'SIGKILL'), 4500);
      killTimer.unref();
    }, timeout);
    let stallTimer = null;
    if (stallMs > 0) {
      stallTimer = setInterval(() => {
        if (Date.now() - lastBeat > stallMs) {
          stalled = true;
          clearInterval(stallTimer);
          stop(child, 'SIGTERM');
          const killTimer = setTimeout(() => stop(child, 'SIGKILL'), 4500);
          killTimer.unref();
        }
      }, 5000);
      stallTimer.unref();
    }
    const lines = readline.createInterface({ input: child.stdout });
    lines.on('line', line => {
      lastBeat = Date.now();
      stdout = (stdout + line + '\n').slice(-maxStdout);
      onLine?.(line);
    });
    child.stderr.on('data', d => {
      lastBeat = Date.now();
      const s = d.toString();
      stderr = (stderr + s).slice(-8000);
      onStderr?.(s);
    });
    child.stdin.on('error', e => { if (e.code !== 'EPIPE') log(job || { log: [] }, e.message); });
    child.stdin.end(input);
    child.once('error', e => {
      clearTimeout(timer);
      if (stallTimer) clearInterval(stallTimer);
      if (job) job.child = null;
      reject(e);
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (stallTimer) clearInterval(stallTimer);
      if (job) job.child = null;
      if (job?.cancelled) return reject(new Error('ยกเลิกงานแล้ว'));
      if (stalled) return reject(new Error('AI หยุดตอบสนองนานเกินกำหนด (stalled)'));
      if (timedOut) return reject(new Error('การทำงานใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้ง'));
      const reason = stderr.split('\n').filter(line => line.trim() && !line.startsWith('WARNING:')).slice(-6).join('\n');
      if (code === 0) return resolve({ stdout, stderr });
      const err = new Error(reason || stdout.trim().slice(-1600) || file + ' ออกด้วยรหัส ' + code);
      err.stdout = stdout;
      err.stderr = stderr;
      err.code = code;
      return reject(err);
    });
  });
}

function parseModels(stdout) {
  const rows = [];
  for (const raw of stdout.split('\n')) {
    const line = raw.trim();
    if (!line || !line.includes('\t')) continue;
    const [id, name] = line.split('\t').map(s => s.trim());
    if (id && /^[a-z0-9][a-z0-9._-]{0,99}$/i.test(id)) rows.push({ id, name: name || id });
  }
  return rows;
}

export async function availableModels(refresh = false) {
  if (!refresh && cachedModels && Date.now() - modelsTime < 300000) return cachedModels;
  try {
    const result = await run(cli, ['models'], { timeout: 25000, maxStdout: 200000 });
    const parsed = parseModels(result.stdout);
    if (parsed.length) {
      cachedModels = parsed;
      modelsTime = Date.now();
    }
  } catch {
    return cachedModels || [];
  }
  return cachedModels || [];
}

export function pickDefaultModel(models, role = 'visual', aiEffort = 'high') {
  const ids = new Set((models || []).map(m => m.id));
  const useSmart = String(aiEffort || '').toLowerCase() === 'auto';
  const prefs = useSmart && (role === 'discuss' || role === 'repair')
    ? ['gemini-4-neon-medium', 'claude-sonnet-5-5-medium', 'gemini-4-neon-high', 'claude-sonnet-5-5-high']
    : role === 'plan'
      ? (useSmart
          ? ['gemini-4-neon-medium', 'gemini-4-neon-high', 'claude-sonnet-5-5-high']
          : ['gemini-4-neon-high', 'claude-sonnet-5-5-high', 'gemini-4-neon-medium', 'claude-opus-5-5-high', 'gemini-4-carbon-high'])
      : ['gemini-4-neon-high', 'claude-opus-5-5-high', 'claude-sonnet-5-5-high', 'gemini-4-neon-medium', 'gemini-4-carbon-high'];
  for (const id of prefs) if (ids.has(id)) return id;
  return models?.[0]?.id || '';
}

export function pickFasterFallbackModel(models, failedModel) {
  const ids = new Set((models || []).map(m => m.id));
  const prefs = ['gemini-4-neon-medium', 'claude-sonnet-5-5-medium', 'gemini-4-carbon-medium', 'gemini-4-neon-low'];
  for (const id of prefs) {
    if (ids.has(id) && id !== failedModel) return id;
  }
  const anyOther = (models || []).find(m => m.id && m.id !== failedModel);
  return anyOther?.id || '';
}

export function resolveEffort(project, role, model) {
  const pref = String(project?.aiEffort || 'high').toLowerCase();
  if (pref === 'auto') {
    if (role === 'visual') return 'high';
    if (role === 'discuss' || role === 'repair') return 'medium';
    return 'medium';
  }
  if (pref === 'low' || pref === 'medium' || pref === 'high') return pref;
  const m = String(model || '').toLowerCase();
  if (m.endsWith('-xhigh') || m.endsWith('-high')) return 'high';
  if (m.endsWith('-low')) return 'low';
  if (m.endsWith('-medium')) return 'medium';
  return role === 'repair' ? 'medium' : 'high';
}

export function friendlyError(raw) {
  const msg = String(raw || '').trim();
  if (!msg) return 'เกิดข้อขัดข้องระหว่างทำงาน กรุณาลองใหม่อีกครั้ง';
  if (/print_timeout|DEADLINE_EXCEEDED|print timeout|stalled|ใช้เวลานานเกินกำหนด/i.test(msg)) {
    return 'ขั้นตอนออกแบบภาพใช้เวลานานเกินกำหนด ระบบบันทึกความคืบหน้าไว้แล้ว กด "ทำต่อจากจุดที่ค้าง" หรือเลือกโหมด Auto Smart / โมเดลที่เร็วขึ้นที่ปุ่ม Antigravity มุมขวาบนครับ';
  }
  if (/ENOENT.*agy/i.test(msg)) return 'ไม่พบโปรแกรม Antigravity ในเครื่อง';
  if (/ECONNREFUSED|ENOTFOUND|network|503|502/i.test(msg)) {
    return 'เชื่อมต่อบริการออนไลน์ไม่สำเร็จชั่วคราว กรุณาลองใหม่อีกครั้งครับ';
  }
  if (/ยังไม่ได้สร้างฉากภาพ|ไฟล์ฉากภาพไม่สมบูรณ์/i.test(msg)) return msg;
  if (msg.length > 260) return msg.slice(0, 260) + '…';
  return msg;
}

export function cleanAssistantText(raw) {
  return String(raw || '')
    .replace(/\[([^\]]+)\]\(file:\/\/[^)]+\)/g, '$1')
    .replace(/file:\/\/\/[^\s)]+/g, '')
    .replace(/\/Users\/[^\s)'"`]+/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanDirectorReply(raw) {
  return String(raw || '')
    .replace(/\[([^\]]+)\]\(file:\/\/[^)]+\)/g, '$1')
    .replace(/file:\/\/\/[^\s)]+/g, '')
    .replace(/\/Users\/[^\s)'"`]+/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function connection() {
  const [ver, models, ff, fp, voiceCheck] = await Promise.all([
    run(cli, ['--version'], { timeout: 10000 }).catch(() => null),
    availableModels(true),
    run('ffmpeg', ['-version'], { timeout: 10000 }).catch(() => null),
    run('ffprobe', ['-version'], { timeout: 10000 }).catch(() => null),
    run(clonePython, ['-c', 'import f5_tts_th, soundfile'], { timeout: 10000 }).catch(() => null),
  ]);
  const version = ver ? 'Antigravity ' + ver.stdout.trim().split('\n')[0] : '';
  return {
    cli: Boolean(ver),
    account: Boolean(ver && models.length),
    version,
    renderer: Boolean(ff && fp),
    voiceReady: Boolean(voiceCheck),
    model: process.env.LEMO_AGY_MODEL || pickDefaultModel(models, 'visual', 'high'),
    models,
    forcedModel: Boolean(process.env.LEMO_AGY_MODEL),
  };
}

export async function runAntigravityOnce(job, project, dir, prompt, { timeoutMs, stallMs, role, expectedFile, model, jsonSchemaPath, checkComplete }) {
  const startedMs = Date.now();
  const effort = resolveEffort(project, role, model);
  const promptBytes = Buffer.byteLength(prompt, 'utf8');
  const estIn = estimateTokens(prompt);
  const args = [
    '--output-format', 'stream-json',
    '--disable-slash-commands',
    '--dangerously-skip-permissions',
    '--effort', effort,
    '--settings', JSON.stringify({ useG1Credits: false }),
    '--print-timeout', Math.round(timeoutMs / 1000) + 's',
    '--add-dir', root,
  ];
  if (role === 'visual' || role === 'repair') {
    args.push('--mode', 'accept-edits');
  }
  if (jsonSchemaPath) {
    args.push('--json-schema', jsonSchemaPath);
  }
  if (model) {
    args.push('--model', model);
    log(job, `โมเดล Antigravity: ${model} (effort: ${effort} · prompt ~${estIn.toLocaleString()} tok)`);
  }
  // Windows caps a command line at 32,767 chars (spawn ENAMETOOLONG). A prompt that would overflow it goes to agy
  // on stdin as one stream-json user message instead of -p; the model sees the same text. Short prompts keep -p.
  const winQuoted = s => s.length + 3 + (s.match(/["\\]/g)?.length || 0);
  const useStdinPrompt = process.platform === 'win32'
    && [cli, ...args, '-p', prompt].reduce((n, a) => n + winQuoted(a), 0) > 30000;
  let stdinPrompt = '';
  if (useStdinPrompt) {
    args.push('--input-format', 'stream-json');
    stdinPrompt = JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n';
  } else {
    args.push('-p', prompt);
  }

  let streamTicks = 0;
  let lastDesc = '';
  const baseProgress = role === 'plan' ? 30 : role === 'repair' ? 60 : role === 'discuss' ? 35 : 44;
  const maxProgress = role === 'plan' ? 78 : role === 'repair' ? 63 : role === 'discuss' ? 88 : 58;

  const onLine = line => {
    const desc = describeStreamEvent(line, role);
    if (desc) {
      streamTicks++;
      job.statusText = desc;
      job.progress = Math.min(maxProgress, baseProgress + Math.min(14, streamTicks * 2));
      if (desc !== lastDesc) {
        lastDesc = desc;
        log(job, desc);
      } else if (job.projectId) {
        emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, false);
      }
    }
  };

  const recordMetric = (respText, usage) => {
    if (!job.metrics) job.metrics = { stages: {}, aiCalls: [] };
    job.metrics.aiCalls.push({
      role,
      model: model || 'default',
      effort,
      durationMs: Date.now() - startedMs,
      promptBytes,
      estInputTokens: usage?.input || estIn,
      estOutputTokens: usage?.output || estimateTokens(respText || ''),
      cachedTokens: usage?.cached || 0,
      actualUsage: Boolean(usage),
    });
  };

  let result;
  try {
    result = await run(cli, args, { cwd: dir, job, input: stdinPrompt, timeout: timeoutMs + 45000, stallMs, onLine });
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('ไม่พบโปรแกรม Antigravity ในเครื่อง');
    if (!job.cancelled && expectedFile && checkComplete && await checkComplete(project, dir, expectedFile, startedMs, role)) {
      recordMetric('', null);
      log(job, 'ตรวจพบไฟล์ ' + expectedFile + ' ที่สร้างเสร็จสมบูรณ์แล้ว ดำเนินการต่อทันที');
      return '';
    }
    throw e;
  }

  const payload = parseStreamEvents(result.stdout);
  if (!payload) {
    log(job, result.stdout.slice(-600));
    if (!job.cancelled && expectedFile && checkComplete && await checkComplete(project, dir, expectedFile, startedMs, role)) {
      recordMetric('', null);
      log(job, 'ตรวจพบไฟล์ ' + expectedFile + ' ที่สร้างเสร็จสมบูรณ์แล้ว ดำเนินการต่อทันที');
      return '';
    }
    throw new Error('อ่านผลลัพธ์จากระบบ AI ไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
  recordMetric(payload.response || (payload.structuredOutput ? JSON.stringify(payload.structuredOutput) : ''), payload.usage);

  if (payload.structuredOutput && (expectedFile === 'shots.json' || expectedFile === 'chapter-plan.json')) {
    const full = path.join(dir, expectedFile);
    await atomicJson(full, payload.structuredOutput).catch(() => {});
  }
  if (payload.response) log(job, cleanAssistantText(payload.response).slice(0, 500));
  if (payload.status !== 'SUCCESS') {
    if (!job.cancelled && expectedFile && checkComplete && await checkComplete(project, dir, expectedFile, startedMs, role)) {
      log(job, 'ระบบ AI จบช้ากว่ากำหนดแต่สร้าง ' + expectedFile + ' เสร็จสมบูรณ์แล้ว กำลังดำเนินการต่อทันที');
      return payload.response || '';
    }
    throw new Error(payload.error || payload.response || 'ระบบ AI ทำงานไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
  return payload.response || '';
}

export async function runAntigravity(job, project, dir, prompt, { timeoutMs = 10 * 60000, stallMs = 0, role = 'visual', expectedFile = '', jsonSchemaPath = '', checkComplete } = {}) {
  const models = await availableModels();
  const primaryModel = process.env.LEMO_AGY_MODEL || project.model || pickDefaultModel(models, role, project.aiEffort);

  try {
    return await runAntigravityOnce(job, project, dir, prompt, {
      timeoutMs, stallMs, role, expectedFile, model: primaryModel, jsonSchemaPath, checkComplete,
    });
  } catch (err) {
    const isTimeout = /print_timeout|DEADLINE_EXCEEDED|print timeout|stalled|ใช้เวลานานเกินกำหนด/i.test(String(err?.message || ''));
    if (job.cancelled || !isTimeout || role === 'repair') throw err;

    const fallbackModel = pickFasterFallbackModel(models, primaryModel);
    if (!fallbackModel) throw err;

    log(job, `โมเดล ${primaryModel} ใช้เวลานานเกินไป — ลองใหม่อัตโนมัติด้วยโมเดลที่เร็วกว่า (${fallbackModel})`);
    job.statusText = 'กำลังเร่งสปีดด้วยโมเดลที่เร็วขึ้นเพื่อสร้างงานให้เสร็จ…';
    return await runAntigravityOnce(job, project, dir, prompt, {
      timeoutMs: Math.min(timeoutMs, 8 * 60000),
      stallMs,
      role,
      expectedFile,
      model: fallbackModel,
      jsonSchemaPath,
      checkComplete,
    });
  }
}
