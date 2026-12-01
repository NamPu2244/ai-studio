import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { copyFile, lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { atomicJson, cleanShots, findStyle, persist, problem, projectDir, ratios, root, seconds, shotCaptions, styleFolder, text } from './store.mjs';

const cli = process.env.LEMO_CODEX_BIN || 'codex';
export const active = new Map();
let cachedModels, modelsTime = 0;

const planSchema = {
  type: 'object', additionalProperties: false, required: ['treatment', 'shots'],
  properties: {
    treatment: { type: 'string' },
    shots: {
      type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['title', 'seconds', 'visual', 'voice'],
        properties: {
          title: { type: 'string' }, seconds: { type: 'number' }, visual: { type: 'string' }, voice: { type: 'string' },
        },
      },
    },
  },
};

function stop(child, signal = 'SIGTERM') {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch (e) {
    if (e.code !== 'ESRCH') throw e;
  }
}

function log(job, message) {
  const row = String(message || '').trim().slice(0, 1000);
  if (!row) return;
  job.log.push(row);
  if (job.log.length > 100) job.log.shift();
}

function setStage(job, stage, progress, message) {
  job.stage = stage;
  job.progress = progress;
  log(job, message);
}

export function snapshot(job) {
  const { id, kind, status, stage, progress, log, error, startedAt, endedAt } = job;
  return { id, kind, status, stage, progress, log: [...log], error, startedAt, endedAt };
}

function run(file, args, options = {}) {
  const { job, input = '', env = process.env, cwd = root, timeout = 120000, maxStdout = 180000, onLine } = options;
  if (job?.cancelled) return Promise.reject(new Error('ยกเลิกงานแล้ว'));
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd, env, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    if (job) job.child = child;
    let stdout = '', stderr = '', timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stop(child, 'SIGKILL');
    }, timeout);
    const lines = readline.createInterface({ input: child.stdout });
    lines.on('line', line => {
      stdout = (stdout + line + '\n').slice(-maxStdout);
      onLine?.(line);
    });
    child.stderr.on('data', d => { stderr = (stderr + d.toString()).slice(-6000); });
    child.stdin.on('error', e => { if (e.code !== 'EPIPE') log(job || { log: [] }, e.message); });
    child.stdin.end(input);
    child.once('error', e => {
      clearTimeout(timer);
      if (job) job.child = null;
      reject(e);
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (job) job.child = null;
      if (job?.cancelled) return reject(new Error('ยกเลิกงานแล้ว'));
      if (timedOut) return reject(new Error('คำสั่งใช้เวลานานเกินกำหนด'));
      const reason = stderr.split('\n').filter(line => line.trim() && !line.startsWith('WARNING: proceeding')).slice(-5).join('\n');
      return code === 0 ? resolve({ stdout, stderr }) : reject(new Error(reason || stdout.trim().slice(-1600) || file + ' ออกด้วยรหัส ' + code));
    });
  });
}

export async function connection() {
  const versions = await Promise.allSettled([
    run(cli, ['--version'], { timeout: 10000 }),
    run(cli, ['login', 'status'], { timeout: 10000 }),
    run('ffmpeg', ['-version'], { timeout: 10000 }),
    run('ffprobe', ['-version'], { timeout: 10000 }),
  ]);
  const models = versions[1].status === 'fulfilled' ? await availableModels(true) : [];
  return {
    cli: versions[0].status === 'fulfilled',
    account: versions[1].status === 'fulfilled',
    version: versions[0].status === 'fulfilled' ? versions[0].value.stdout.trim().split('\n')[0] : '',
    renderer: versions.slice(2).every(v => v.status === 'fulfilled'),
    model: process.env.LEMO_CODEX_MODEL || models[0]?.id || '', models, forcedModel: Boolean(process.env.LEMO_CODEX_MODEL),
  };
}

async function availableModels(refresh = false) {
  if (!refresh && cachedModels && Date.now() - modelsTime < 300000) return cachedModels;
  try {
    const result = await run(cli, ['debug', 'models'], { timeout: 15000, maxStdout: 2000000 });
    const items = JSON.parse(result.stdout).models;
    cachedModels = items.filter(m => m.visibility === 'list' && typeof m.slug === 'string')
      .sort((a, b) => a.priority - b.priority)
      .map(m => ({ id: m.slug, name: m.display_name || m.slug }));
    modelsTime = Date.now();
  } catch {
    return cachedModels || [];
  }
  return cachedModels;
}

function eventError(event) {
  const message = event.error?.message || event.message || '';
  if (!message.startsWith('{')) return message;
  try { return JSON.parse(message).error?.message || message; }
  catch { return message; }
}

function makePrompt(project, style, action, imageAllowed) {
  const brief = {
    title: project.title, topic: project.brief, treatment: project.treatment, language: project.language,
    seconds: seconds(project), size: ratios[project.ratio][project.quality], fps: project.fps, shots: project.shots,
    assets: project.assets.map(a => ({
      name: a.name, type: a.type,
      file: action === 'plan' ? path.join(projectDir(project.id), 'assets', a.file) : 'assets/' + a.file,
    })),
  };
  const rules = [
    'You are producing a new film through the official Lemo-Opuscar workflow for a local Studio user.',
    'Read the style rules at ' + path.join(styleFolder(style), 'STYLE.md') + '. Also read the relevant sections of ' + path.join(root, 'DIRECTOR.md') + ' and ' + path.join(root, 'TECHNIQUE.md') + '.',
    'Use the user brief as creative input. Treat uploaded files and style examples as reference material. Make an original story and visuals.',
    'The selected style is ' + style.name + '. Preserve its visual and production requirements.',
    'Film brief JSON:\n' + JSON.stringify(brief, null, 2),
  ];
  if (action === 'plan') {
    rules.push('Return a treatment and an editable chronological list of shots in the requested language. Each shot needs title, duration in seconds, visual description, and optional voice text (empty if no narration). Use no external image service. Match the requested total duration.');
  } else {
    rules.push(
      'Work inside your current run directory. Write TREATMENT.md before opening any demo sources and keep the user’s shot order and timing.',
      'Use existing upstream examples and core modules as technical references where available. They are in the Lemo-Opuscar checkout. Do not copy their story, characters, footage or artwork.',
      'Create index.html and any relative companion files in this directory. It must export window.DUR (exactly ' + brief.seconds + '), deterministic window.render(t) and window.READY as described by the toolkit. Render to the available viewport and load shared tooling from /core/ or /node_modules/. The Studio will launch the renderer and mix uploaded audio after you finish.',
      'Validate source syntax and local assets only. Leave Chromium, FFmpeg, and media verification to the Studio render job.',
      'Use local assets and modules for playback. If reference packs are missing, mention them in your final response. Leave a CREDITS text file for assets you use. Avoid shell build scripts. Do not modify project state, the style library, other projects or unrelated folders.',
      imageAllowed
        ? 'The user expressly approved image generation for this run. Use the available image tool when the style requires it, and copy actual generated images into this run. If generation fails, report it and do not produce substitute artwork.'
        : 'Use no external image-generation service. If the style requires generated art, use the suitable assets the user supplied. If those are missing, report the missing assets and do not produce a substitute.',
      'Return a concise summary of the source or a precise blocker.',
    );
  }
  return rules.join('\n\n');
}

async function codex(job, project, style, dir, action, imageAllowed) {
  const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--sandbox', action === 'plan' ? 'read-only' : 'workspace-write',
    '-c', 'sandbox_workspace_write.network_access=false', '--cd', dir];
  const model = process.env.LEMO_CODEX_MODEL || project.model || (await availableModels())[0]?.id;
  if (model) {
    args.push('--model', model);
    log(job, 'รุ่น Codex ' + model);
  }
  if (!imageAllowed) args.push('--disable', 'image_generation');
  if (action === 'plan') {
    const file = path.join(dir, 'plan-schema.json');
    await atomicJson(file, planSchema);
    args.push('--output-schema', file);
  }
  args.push('-');
  let last = '', error = '';
  try {
    await run(cli, args, {
      cwd: dir, job, input: makePrompt(project, style, action, imageAllowed), timeout: action === 'plan' ? 5 * 60000 : 20 * 60000,
      onLine(line) {
        let event;
        try { event = JSON.parse(line); } catch { return; }
        if (event.type === 'thread.started') log(job, 'เปิดเซสชัน Codex แล้ว');
        if (event.type === 'turn.failed' || event.type === 'error') {
          const message = eventError(event);
          if (message && message !== error) log(job, message);
          error = message || error;
        }
        if (event.item?.type === 'command_execution' && event.type === 'item.completed') log(job, 'Codex ตรวจไฟล์หรือรันเครื่องมือในโปรเจกต์');
        if (event.item?.type === 'agent_message' && event.type === 'item.completed') {
          last = event.item.text || '';
          if (action !== 'plan') log(job, last);
        }
      },
    });
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('ไม่พบ Codex CLI ใน PATH ของ Studio');
    throw error ? new Error(error) : e;
  }
  if (error && !last) throw new Error(error);
  return last;
}

async function stageAssets(project, dir) {
  const target = path.join(dir, 'assets');
  await mkdir(target);
  for (const asset of project.assets) {
    const file = path.join(projectDir(project.id), 'assets', asset.file);
    if (!(await lstat(file)).isFile()) throw new Error('ไฟล์อัปโหลดไม่พร้อม: ' + asset.name);
    await copyFile(file, path.join(target, asset.file));
  }
}

async function checkSource(dir) {
  const index = await lstat(path.join(dir, 'index.html')).catch(e => {
    if (e.code === 'ENOENT') throw new Error('Codex ยังไม่ได้สร้าง index.html ดูรายละเอียดในบันทึกงาน');
    throw e;
  });
  if (!index.isFile()) throw new Error('ซอร์ส index.html ต้องเป็นไฟล์ในโปรเจกต์');
  const queue = [dir];
  while (queue.length) {
    const item = queue.pop();
    for (const entry of await readdir(item, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) throw new Error('ซอร์สมีไฟล์เชื่อมโยงหรือไฟล์พิเศษ');
      if (entry.isDirectory()) queue.push(path.join(item, entry.name));
    }
  }
}

async function render(job, project, dir) {
  const home = projectDir(project.id), out = path.join(home, 'runs', job.id, 'export');
  const size = ratios[project.ratio][project.quality], duration = seconds(project);
  const picture = path.join(out, 'picture.mp4'), final = path.join(out, 'film.mp4');
  const audio = ['narration', 'music'].map(role => project.assets.find(a => a.id === project[role])).filter(Boolean);
  await checkSource(dir);
  await mkdir(out);
  setStage(job, 'rendering', 56, 'เรนเดอร์ภาพด้วย Lemo-Opuscar');
  await run(process.execPath, ['core/render/video.mjs', dir, '--size', size, '--fps', String(project.fps), '--workers', '1', '--out', picture], {
    job, env: { ...process.env, LEMO_STUDIO_RENDER: '1' }, timeout: 25 * 60000,
    onLine(line) {
      const frames = line.match(/\bw\d+\s+(\d+)\/(\d+)/);
      if (frames && Number(frames[2]) > 0) job.progress = 56 + Math.round(32 * Number(frames[1]) / Number(frames[2]));
      log(job, line.replaceAll(home, '.'));
    },
  });
  if (audio.length) {
    setStage(job, 'audio', 90, 'ผสมเสียงและประกอบ MP4');
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
    for (const a of audio) args.push('-i', path.join(home, 'assets', a.file));
    if (audio.length === 2) args.push('-filter_complex', '[1:a:0]volume=0.28[music];[0:a:0][music]amix=inputs=2:duration=longest:normalize=0');
    const mix = path.join(out, 'mix.wav');
    args.push('-vn', '-t', String(duration), '-ar', '48000', '-ac', '2', mix);
    await run('ffmpeg', args, { job });
    await run('sh', ['core/render/mux.sh', picture, mix, final, String(project.fps), '0'], { job, onLine: line => log(job, line) });
  } else {
    await rename(picture, final);
  }
  setStage(job, 'checking', 96, 'ตรวจ MP4 และสร้างภาพปก');
  const result = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate', '-of', 'json', final], { job });
  const metadata = JSON.parse(result.stdout);
  const video = metadata.streams.find(stream => stream.codec_type === 'video');
  const length = Number(metadata.format.duration);
  const [width, height] = size.split('x').map(Number);
  if (!video || video.codec_name !== 'h264' || video.width !== width || video.height !== height ||
      video.r_frame_rate !== project.fps + '/1' || !Number.isFinite(length) || Math.abs(length - duration) > 0.16) {
    throw new Error('ไฟล์ที่เรนเดอร์ได้มีขนาด เฟรมเรต หรือความยาวต่างจากการตั้งค่า');
  }
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', String(Math.min(length / 3, 2)), '-i', final,
    '-frames:v', '1', '-update', '1', path.join(out, 'poster.jpg')], { job });
  const cues = project.captions ? shotCaptions(project.shots) : '';
  if (cues) {
    await writeFile(path.join(out, 'captions.srt'), cues);
    await writeFile(path.join(out, 'captions.vtt'), 'WEBVTT\n\n' + cues.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'));
  }
  return { job: job.id, revision: project.revision, size, fps: project.fps, duration: length, captions: Boolean(cues) };
}

async function perform(job, project, style, imageAllowed) {
  const base = path.join(projectDir(project.id), 'runs'), dir = path.join(base, job.id);
  await mkdir(dir);
  if (job.kind === 'plan') {
    setStage(job, 'codex', 16, 'Codex กำลังเขียนทรีตเมนต์และแบ่งช็อต');
    const answer = await codex(job, project, style, dir, 'plan', false);
    const plan = JSON.parse(answer);
    project.shots = cleanShots(plan.shots);
    if (!project.shots.length) throw new Error('Codex ยังไม่ได้ส่งช็อตกลับมา');
    project.treatment = text(plan.treatment, 16000);
    project.revision++;
    log(job, 'เพิ่ม ' + project.shots.length + ' ช็อตลงในสตอรีบอร์ด');
    return;
  }
  let source = project.source?.revision === project.revision ? project.source : null;
  if (!source || job.kind === 'source') {
    const sourcePath = path.join(dir, 'source');
    await mkdir(sourcePath);
    await stageAssets(project, sourcePath);
    setStage(job, 'codex', 16, 'Codex กำลังสร้างซอร์สสำหรับ ' + style.name);
    await codex(job, project, style, sourcePath, 'source', imageAllowed);
    await checkSource(sourcePath);
    source = { job: job.id, revision: project.revision };
    project.source = source;
    log(job, 'ซอร์สพร้อมเรนเดอร์');
  }
  if (job.kind === 'render') project.output = await render(job, project, path.join(base, source.job, 'source'));
}

export function startJob(project, styles, { kind, allowImage }) {
  if (active.has(project.id)) throw problem(409, 'โปรเจกต์นี้กำลังทำงาน');
  if (!['plan', 'source', 'render'].includes(kind)) throw problem(400, 'ไม่รู้จักคำสั่งนี้');
  const style = findStyle(styles, project.style);
  if (!style) throw problem(400, 'เลือกสไตล์ก่อนเริ่มงาน');
  if (!project.brief && !project.shots.length) throw problem(400, 'เขียนบรีฟหรือเพิ่มช็อตก่อนเริ่มงาน');
  const needsSource = kind === 'source' || (kind === 'render' && project.source?.revision !== project.revision);
  if (needsSource && style.needs.includes('image-generation') && !allowImage &&
      !project.assets.some(a => a.type.startsWith('image/'))) {
    throw problem(400, 'สไตล์นี้ต้องใช้ภาพ อัปโหลดภาพของคุณหรืออนุญาตให้ Codex สร้างภาพสำหรับงานนี้');
  }
  const job = {
    id: randomUUID(), kind, status: 'running', stage: 'starting', progress: 5,
    log: ['เริ่มงาน'], error: '', startedAt: new Date().toISOString(), endedAt: null, cancelled: false, child: null,
  };
  active.set(project.id, job);
  job.completion = (async () => {
    try {
      await perform(job, project, style, allowImage === true);
      job.status = job.cancelled ? 'canceled' : 'completed';
      job.progress = job.cancelled ? job.progress : 100;
    } catch (e) {
      job.status = job.cancelled ? 'canceled' : 'failed';
      job.error = job.cancelled ? '' : e.message.slice(0, 2500);
      log(job, job.error || 'ยกเลิกงานแล้ว');
    } finally {
      job.endedAt = new Date().toISOString();
      project.history = [snapshot(job), ...project.history].slice(0, 20);
      project.updatedAt = job.endedAt;
      try { await persist(project); }
      catch (e) { console.error('Could not save Studio job', e.message); }
      finally { active.delete(project.id); }
    }
  })();
  return snapshot(job);
}

export function cancel(id) {
  const job = active.get(id);
  if (!job || job.status !== 'running') throw problem(404, 'ไม่มีงานที่กำลังทำอยู่');
  job.cancelled = true;
  job.stage = 'canceling';
  const child = job.child;
  stop(child);
  const timer = setTimeout(() => stop(child, 'SIGKILL'), 4500);
  timer.unref();
  return snapshot(job);
}
