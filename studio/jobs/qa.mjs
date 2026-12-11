/**
 * Style Engine Staging, Source Recovery, Modular File Verification & Unified Single-Browser Pre-Flight QA.
 */
import { copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { films, projectDir, root, styleFolder } from '../store.mjs';
import { parseCastRigSlugs } from '../cast-engine.mjs';
import { extractEngineApiDigest, getStyleDigest } from '../style-digest.mjs';
import { log, run, setStage, venvPython } from './runner.mjs';
import { round2 } from './voice.mjs';

const fetchDemoPending = new Map();

export const DEMO_ROOT_ENGINES = {
  'hd-2d': ['px.js', 'kit.js', 'fx.js', 'chars.js', 'post_ts.js', 'forest_art.js'],
  'neon-tubes': ['tubes.js', 'glyphs.json', 'art.json'],
};

export function sortStillsNumeric(files) {
  return [...files].sort((a, b) => {
    const na = Number(a.match(/([0-9]+(?:\.[0-9]+)?)/)?.[1]);
    const nb = Number(b.match(/([0-9]+(?:\.[0-9]+)?)/)?.[1]);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.localeCompare(b);
  });
}

async function listFilesRecursive(dir, relBase = '') {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const ent of entries) {
    const rel = relBase ? relBase + '/' + ent.name : ent.name;
    if (ent.isDirectory()) {
      out.push(...await listFilesRecursive(path.join(dir, ent.name), rel));
    } else if (ent.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

export async function stageStyleEngine(job, style, sourcePath) {
  const styleDir = styleFolder(style);
  const { digest: styleDigest, rawMd: styleMd } = await getStyleDigest(style, 'visual');
  const rootEngineList = DEMO_ROOT_ENGINES[style.slug] || null;
  const demoDir = path.join(styleDir, 'demo');
  const engineDir = path.join(demoDir, 'engine');
  let hasEngineDir = await lstat(engineDir).then(s => s.isDirectory()).catch(() => false);
  let hasDemoDir = await lstat(demoDir).then(s => s.isDirectory()).catch(() => false);
  const needsEngine = style.hasEngine || Boolean(rootEngineList) || hasEngineDir;
  if (!needsEngine) return { files: [], styleMd, styleDigest, engineApiDigest: '' };

  if (!hasEngineDir && !hasDemoDir && !style.personal) {
    setStage(job, 'agent', 40, 'กำลังดึงเอนจินภาพเฉพาะของสไตล์ ' + style.name + '…', 'auto-stage tools/fetch_demo.sh ' + style.slug);
    let pendingFetch = fetchDemoPending.get(style.slug);
    if (!pendingFetch) {
      pendingFetch = run('sh', ['tools/fetch_demo.sh', style.slug], { timeout: 60000 })
        .catch(e => { log(job, 'ดึง demo/engine ไม่สำเร็จ (ดำเนินการต่อแบบโค้ดในตัว): ' + e.message); })
        .finally(() => fetchDemoPending.delete(style.slug));
      fetchDemoPending.set(style.slug, pendingFetch);
    }
    await pendingFetch;
    if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
    hasEngineDir = await lstat(engineDir).then(s => s.isDirectory()).catch(() => false);
    hasDemoDir = await lstat(demoDir).then(s => s.isDirectory()).catch(() => false);
  }

  const targetEngine = path.join(sourcePath, 'engine');
  if (hasEngineDir) {
    await cp(engineDir, targetEngine, { recursive: true });
  } else if (rootEngineList && hasDemoDir) {
    await mkdir(targetEngine, { recursive: true });
    for (const fname of rootEngineList) {
      const src = path.join(demoDir, fname);
      if (await lstat(src).then(s => s.isFile()).catch(() => false)) {
        await copyFile(src, path.join(targetEngine, fname));
      }
    }
  } else {
    return { files: [], styleMd, styleDigest, engineApiDigest: '' };
  }

  const allRel = await listFilesRecursive(targetEngine);
  const jsFiles = allRel.filter(f => /\.(js|mjs|glsl|frag|vert|json)$/i.test(f)).sort().map(f => './engine/' + f);
  const skipFiles = style.slug === 'hd-2d' ? ['chars.js', 'forest_art.js'] : [];
  const engineApiDigest = await extractEngineApiDigest(sourcePath, jsFiles, { skipFiles });
  if (jsFiles.length) log(job, 'เตรียมเอนจินสไตล์พร้อมใช้งาน: ' + jsFiles.join(', '));
  return { files: jsFiles, styleMd, styleDigest, engineApiDigest };
}

export async function detectVendorLibs() {
  const vendorDir = path.join(root, 'core', 'vendor');
  const entries = await readdir(vendorDir).catch(() => []);
  return entries.filter(f => /\.(js|mjs)$/i.test(f)).map(f => '/core/vendor/' + f);
}

export async function stageAssets(project, dir) {
  const target = path.join(dir, 'assets');
  await mkdir(target, { recursive: true });
  for (const asset of project.assets) {
    const file = path.join(projectDir(project.id), 'assets', asset.file);
    if (!(await lstat(file)).isFile()) throw new Error('ไฟล์ที่อัปโหลดไม่พร้อมใช้งาน: ' + asset.name);
    await copyFile(file, path.join(target, asset.file));
  }
}

export async function stagePreviousSource(project, prevSourceJob, dir, {
  prevStyle = null, styleKey = null, expectedEngineFiles = [], previousVisualRevision = '',
  visualRevision = '', keepStagedCast = false,
} = {}) {
  if (!prevSourceJob) return false;
  if (prevStyle && styleKey && prevStyle !== styleKey) return false;
  if (visualRevision && previousVisualRevision !== visualRevision) return false;
  const prevDir = path.join(projectDir(project.id), 'runs', prevSourceJob, 'source');
  const prevIndex = await lstat(path.join(prevDir, 'index.html')).catch(() => null);
  if (!prevIndex?.isFile()) return false;
  // Guard against legacy or mismatched style engines (e.g. switching from hd-2d to cozy-diorama)
  if (Array.isArray(expectedEngineFiles) && expectedEngineFiles.length) {
    const primary = expectedEngineFiles[0].replace(/^\.\//, '');
    const hasMatch = await lstat(path.join(prevDir, primary)).then(s => s.isFile()).catch(() => false);
    if (!hasMatch) return false;
  }
  for (const entry of await readdir(prevDir, { withFileTypes: true })) {
    if (['assets', 'engine', 'timeline.json', 'shots.json', '.plan-schema.json'].includes(entry.name) || entry.isSymbolicLink()) continue;
    if (keepStagedCast && entry.name === 'cast.js') continue;
    await cp(path.join(prevDir, entry.name), path.join(dir, entry.name), { recursive: true });
  }
  return true;
}

export function seriesCastDir(projectId, styleKey = '') {
  const safeStyle = String(styleKey || 'default').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 64) || 'default';
  return path.join(projectDir(projectId), 'cast', safeStyle);
}

export async function readSeriesCastInfo(project, styleKey = '') {
  if (project.type !== 'series') return { exists: false, file: '', slugs: [], code: '' };
  const scopedFile = path.join(seriesCastDir(project.id, styleKey), 'cast.js');
  if (await lstat(scopedFile).then(s => s.isFile()).catch(() => false)) {
    const code = await readFile(scopedFile, 'utf8').catch(() => '');
    return { exists: Boolean(code.trim()), file: scopedFile, slugs: parseCastRigSlugs(code), code };
  }
  // Legacy fallback: films/<id>/cast.js + cast.style
  const legacyFile = path.join(projectDir(project.id), 'cast.js');
  if (await lstat(legacyFile).then(s => s.isFile()).catch(() => false)) {
    const savedStyle = await readFile(path.join(projectDir(project.id), 'cast.style'), 'utf8').then(s => s.trim()).catch(() => '');
    if (!styleKey || !savedStyle || savedStyle === styleKey) {
      const code = await readFile(legacyFile, 'utf8').catch(() => '');
      return { exists: Boolean(code.trim()), file: legacyFile, slugs: parseCastRigSlugs(code), code };
    }
  }
  return { exists: false, file: '', slugs: [], code: '' };
}

export async function stageSeriesCastRig(project, dir, styleKey = '') {
  if (project.type !== 'series') return { staged: false, slugs: [] };
  const info = await readSeriesCastInfo(project, styleKey);
  if (!info.exists || !info.file) return { staged: false, slugs: [] };
  await copyFile(info.file, path.join(dir, 'cast.js'));
  return { staged: true, slugs: info.slugs };
}

export async function persistSeriesCastRig(project, sourceDir, styleKey = '') {
  if (project.type !== 'series') return { saved: false, slugs: [], castFile: '' };
  const srcCast = path.join(sourceDir, 'cast.js');
  const info = await lstat(srcCast).catch(() => null);
  if (!info?.isFile()) return { saved: false, slugs: [], castFile: '' };
  const destDir = seriesCastDir(project.id, styleKey);
  await mkdir(destDir, { recursive: true });
  const destFile = path.join(destDir, 'cast.js');
  await copyFile(srcCast, destFile).catch(() => {});
  const code = await readFile(destFile, 'utf8').catch(() => '');
  return { saved: true, slugs: parseCastRigSlugs(code), castFile: destFile };
}

export async function renderCastPortraits(job, project, style, { sourceDir = '', forceSlugs = null } = {}) {
  const chars = project.series?.characters || [];
  if (!chars.length) return { rendered: 0, reused: 0, updatedCharacters: chars };
  const styleKey = style?.key || project.style || 'default';
  const castDir = seriesCastDir(project.id, styleKey);
  const portraitsDir = path.join(castDir, 'portraits');
  await mkdir(portraitsDir, { recursive: true });

  const castFile = (sourceDir && await lstat(path.join(sourceDir, 'cast.js')).then(s => s.isFile()).catch(() => false))
    ? path.join(sourceDir, 'cast.js')
    : path.join(castDir, 'cast.js');

  const forceSet = Array.isArray(forceSlugs) ? new Set(forceSlugs) : null;
  const todo = [];
  let reused = 0;
  for (const ch of chars) {
    if (forceSet && !forceSet.has(ch.slug)) continue;
    const latestVar = ch.variants?.length ? ch.variants[ch.variants.length - 1].id : 'default';
    const existingP = ch.portraits?.[styleKey];
    const pFile = existingP?.file ? path.join(portraitsDir, existingP.file) : '';
    const hasFile = pFile && await lstat(pFile).then(s => s.isFile() && s.size > 500).catch(() => false);
    if (!forceSet && hasFile && existingP.variant === latestVar && existingP.source?.startsWith('code')) {
      reused++;
      continue;
    }
    todo.push({
      slug: ch.slug,
      name: ch.name,
      status: ch.status || 'alive',
      appearance: ch.appearance || '',
      variant: latestVar,
      variants: (ch.variants || []).map(v => v.id),
    });
  }
  if (!todo.length) return { rendered: 0, reused, updatedCharacters: chars };
  const engineDir = sourceDir && await lstat(path.join(sourceDir, 'engine')).then(s => s.isDirectory()).catch(() => false)
    ? path.join(sourceDir, 'engine')
    : '';

  const stagingDir = await mkdtemp(path.join(portraitsDir, '.render-'));
  const bySlug = new Map();
  try {
    const charsTmp = path.join(stagingDir, 'characters.json');
    await writeFile(charsTmp, JSON.stringify(todo));
    const cmdArgs = [
      path.join(root, 'core', 'render', 'cast_portraits.mjs'), castFile,
      '--out', stagingDir, '--chars', charsTmp, '--style', style?.slug || styleKey, '--size', '512x512',
    ];
    if (engineDir) cmdArgs.push('--engine', engineDir);
    const out = await run(process.execPath, cmdArgs, {
      job, timeout: 90000, env: { ...process.env, LEMO_STUDIO_RENDER: '1' },
    });
    const { results } = JSON.parse(out.stdout.trim().split('\n').pop());
    for (const hit of results) {
      if (!hit.source?.startsWith('code') || path.basename(hit.file) !== hit.file) continue;
      await rename(path.join(stagingDir, hit.file), path.join(portraitsDir, hit.file));
      bySlug.set(hit.slug, hit);
    }
  } catch (e) {
    if (job?.cancelled) throw e;
    if (job) log(job, 'เรนเดอร์พอร์ตเทรตไม่ครบ: ' + String(e?.message || e).slice(0, 160));
  } finally {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
  }
  const now = new Date().toISOString();
  let rendered = 0;
  const updatedCharacters = chars.map(ch => {
    const hit = bySlug.get(ch.slug);
    if (!hit) return ch;
    rendered++;
    const latestVar = ch.variants?.length ? ch.variants[ch.variants.length - 1].id : 'default';
    return {
      ...ch,
      portraits: {
        ...(ch.portraits || {}),
        [styleKey]: {
          file: hit.file,
          updatedAt: now,
          variant: latestVar,
          source: hit.source || 'code',
        },
      },
    };
  });
  if (job && rendered) log(job, `เรนเดอร์ภาพพอร์ตเทรตตัวละครเสร็จ ${rendered} ตัว (${style?.name || styleKey})`);
  return { rendered, reused, updatedCharacters };
}

export async function recoverMisplacedFile(project, sourcePath, fileName, startedMs) {
  const existing = await stat(path.join(sourcePath, fileName)).catch(() => null);
  if (existing?.isFile() && (!startedMs || existing.mtimeMs >= startedMs - 500)) return false;

  const candidates = [];
  const runsDir = path.join(projectDir(project.id), 'runs');
  for (const entry of await readdir(runsDir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    candidates.push(path.join(runsDir, entry.name, 'source'));
    candidates.push(path.join(runsDir, entry.name));
  }
  for (const entry of await readdir(films, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || entry.name.startsWith('studio-')) continue;
    candidates.push(path.join(films, entry.name));
  }

  for (const sub of candidates) {
    if (sub === sourcePath) continue;
    const idx = await stat(path.join(sub, fileName)).catch(() => null);
    if (idx?.isFile() && idx.mtimeMs >= startedMs - 2000) {
      await copyFile(path.join(sub, fileName), path.join(sourcePath, fileName));
      if (fileName === 'index.html') {
        const siblings = await readdir(sub, { withFileTypes: true }).catch(() => []);
        for (const ent of siblings) {
          if (!ent.isFile() || !/\.(js|mjs|css)$/i.test(ent.name)) continue;
          const st = await stat(path.join(sub, ent.name)).catch(() => null);
          if (st?.mtimeMs >= startedMs - 2000) {
            await copyFile(path.join(sub, ent.name), path.join(sourcePath, ent.name)).catch(() => {});
          }
        }
      }
      for (const extraDir of ['art', 'engine', 'images']) {
        const d = path.join(sub, extraDir);
        if (await lstat(d).then(s => s.isDirectory()).catch(() => false)) {
          await cp(d, path.join(sourcePath, extraDir), { recursive: true }).catch(() => {});
        }
      }
      return true;
    }
  }
  return false;
}

export async function hasCompleteOutput(project, dir, expectedFile, startedMs, role = '') {
  await recoverMisplacedFile(project, dir, expectedFile, startedMs);
  const full = path.join(dir, expectedFile);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile() || info.size < 80) return false;
  let newestMtime = info.mtimeMs;
  if (expectedFile === 'index.html' && role === 'repair') {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      if (!ent.isFile() || !/\.(js|mjs|html|css)$/i.test(ent.name)) continue;
      const st = await stat(path.join(dir, ent.name)).catch(() => null);
      if (st?.mtimeMs && st.mtimeMs > newestMtime) newestMtime = st.mtimeMs;
    }
  }
  if (startedMs && newestMtime < startedMs - 500) return false;
  const content = await readFile(full, 'utf8').catch(() => '');
  if (expectedFile === 'index.html') {
    return /<\/html>/i.test(content) && /window\.render\b/.test(content);
  }
  if (expectedFile === 'shots.json') {
    try {
      const parsed = JSON.parse(content);
      const list = Array.isArray(parsed) ? parsed : parsed?.shots;
      return Array.isArray(list) && list.length > 0;
    } catch { return false; }
  }
  return true;
}

export async function checkSource(dir) {
  const index = await lstat(path.join(dir, 'index.html')).catch(e => {
    if (e.code === 'ENOENT') throw new Error('ยังไม่ได้สร้างฉากภาพสำหรับวิดีโอ กรุณาลองใหม่อีกครั้ง');
    throw e;
  });
  if (!index.isFile()) throw new Error('ไฟล์ฉากภาพไม่สมบูรณ์');
  const queue = [dir];
  while (queue.length) {
    const item = queue.pop();
    for (const entry of await readdir(item, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) throw new Error('พบไฟล์ที่ไม่รองรับในโฟลเดอร์งาน');
      if (entry.isDirectory()) queue.push(path.join(item, entry.name));
    }
  }
}

export async function readSourceTextBundle(sourceDir) {
  const entries = await readdir(sourceDir, { withFileTypes: true }).catch(() => []);
  const files = entries
    .filter(e => e.isFile() && /\.(html|js|mjs)$/i.test(e.name))
    .map(e => e.name)
    .sort();
  let combined = '';
  for (const f of files) {
    combined += '\n' + (await readFile(path.join(sourceDir, f), 'utf8').catch(() => ''));
  }
  return { files, combined };
}

/**
 * Single-Browser Unified Pre-Flight QA (stills + blank/uniform check + runtime DUR + readcheck + EV export).
 * Cuts 3 sequential Chromium launches down to 1!
 */
export async function runVisualQA(job, sourceDir, outDir, timeline, size) {
  const tStart = Date.now();
  const issues = [];
  const stillsDir = path.join(outDir, 'stills');
  const eventsFile = path.join(outDir, 'events.json');
  await rm(stillsDir, { recursive: true, force: true }).catch(() => {});
  await rm(eventsFile, { force: true }).catch(() => {});
  await mkdir(stillsDir, { recursive: true });
  setStage(job, 'qa', 59, 'กำลังตรวจคุณภาพเฟรมภาพ ข้อความ และเสียงเอฟเฟกต์ (Single-Pass QA)…', 'pre-flight QA: core/render/preflight.mjs');

  const shots = timeline.shots || [];
  let sampledShots = shots;
  if (shots.length > 24) {
    sampledShots = [];
    for (let k = 0; k < 24; k++) {
      sampledShots.push(shots[Math.round(k * (shots.length - 1) / 23)]);
    }
  }
  const sampleTimes = sampledShots.map(sh => round2(sh.start + Math.min(sh.seconds * 0.55, Math.max(0.3, sh.seconds - 0.3))));
  if (!sampleTimes.length) sampleTimes.push(0.5);

  let preRes;
  try {
    preRes = await run(process.execPath, [
      'core/render/preflight.mjs', sourceDir,
      '--size', size,
      '--stills-dir', stillsDir,
      '--events-out', eventsFile,
      '--thai-cps', '12',
      '--times', sampleTimes.join(','),
    ], { job, env: { ...process.env, LEMO_STUDIO_RENDER: '1' }, timeout: 120000 });
  } catch (e) {
    if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
    issues.push('Page runtime/render error during pre-flight QA: ' + String(e.message || '').split('\n').slice(0, 3).join(' '));
    if (job.metrics) job.metrics.stages.qaMs = (job.metrics.stages.qaMs || 0) + (Date.now() - tStart);
    return { issues, stills: [], dur: 0, eventsFile: '' };
  }

  if (preRes?.stderr) {
    const pageErrs = preRes.stderr
      .split('\n')
      .filter(l => /^\[page\].*(error|TypeError|ReferenceError|SyntaxError|NaN|404|failed)/i.test(l.trim()) && !/optional file missing/i.test(l))
      .slice(0, 3);
    if (pageErrs.length) {
      issues.push('Browser console error during render: ' + pageErrs.join(' | '));
    }
  }

  let preJson = null;
  try {
    const lastLine = String(preRes?.stdout || '').trim().split('\n').filter(Boolean).pop() || '';
    preJson = JSON.parse(lastLine);
  } catch { /* ignore */ }

  if (preJson?.glLost) {
    issues.push('WebGL context lost: ' + preJson.glLost);
  }
  if (preJson && Number.isFinite(preJson.dur)) {
    if (!(preJson.dur > 0)) {
      issues.push(`window.DUR is ${preJson.dur} — MUST be set to ${timeline.totalDuration}.`);
    } else if (Math.abs(preJson.dur - timeline.totalDuration) > 0.35) {
      issues.push(`window.DUR is ${preJson.dur} but locked timeline.totalDuration is ${timeline.totalDuration} — set window.DUR = ${timeline.totalDuration}.`);
    }
  }
  if (preJson?.readcheck?.bad?.length) {
    issues.push('Text legibility / readcheck issue: ' + preJson.readcheck.bad.slice(0, 4).join('; '));
  }
  const la = preJson?.layoutAudit;
  if (la?.overlaps?.length) {
    const desc = la.overlaps.slice(0, 4).map(o => `${o.a}↔${o.b} (${o.kind}, dist=${o.dist}m < ${o.minDist}m at t=${o.t}s)`).join('; ');
    issues.push(`3D element/character overlap detected: ${desc} — separate coordinates or place via createStageLayout().placeActor()/placeProp() so actors and props never clip into each other.`);
  }
  if (la?.sightlineBlocked?.length) {
    const desc = la.sightlineBlocked.slice(0, 4).map(s => `prop "${s.prop}" blocks camera->"${s.actor}" at t=${s.t}s`).join('; ');
    issues.push(`Camera sightline obstructed: ${desc} — shift blocking foreground prop sideways or call layout.reserveSightline(camera.position, actorPos).`);
  }
  if (la?.textOverlaps?.length) {
    const desc = la.textOverlaps.slice(0, 4).map(o => `"${o.a}" overlaps "${o.b}" (${o.pct}% at t=${o.t}s)`).join('; ');
    issues.push(`2D label/UI overlap detected: ${desc} — separate label positions or use createCanvasLayout().placeRect() from /core/lib.js so labels never stack on each other or subtitles.`);
  }

  const stillFiles = sortStillsNumeric((await readdir(stillsDir).catch(() => [])).filter(f => /\.(jpg|jpeg|png)$/i.test(f)));
  if (stillFiles.length) {
    const checkPy = [
      'import json, os, sys, numpy as np',
      'from PIL import Image',
      'd = sys.argv[1]',
      'bad = []',
      'for f in sorted(os.listdir(d)):',
      '    if not f.lower().endswith((".jpg",".jpeg",".png")): continue',
      '    arr = np.asarray(Image.open(os.path.join(d, f)).convert("RGB"), dtype=np.float32)',
      '    std = float(arr.std()); mean = float(arr.mean())',
      '    if std < 2.5 or (std < 4.0 and (mean < 10.0 or mean > 246.0)):',
      '        bad.append({"kind": "blank", "file": f, "mean": round(mean,1), "std": round(std,2)})',
      '        continue',
      '    pure_black = (arr.max(axis=2) <= 2.0)',
      '    H, W = pure_black.shape; gh, gw = max(1, H // 4), max(1, W // 4)',
      '    black_cells = sum(1 for r in range(4) for c in range(4) if float(pure_black[r*gh:(r+1)*gh, c*gw:(c+1)*gw].mean()) > 0.98)',
      '    if black_cells >= 3 and float(pure_black.mean()) >= 0.22 and float(arr.max()) > 40.0:',
      '        bad.append({"kind": "nan_block", "file": f, "blackCells": black_cells, "blackPct": round(float(pure_black.mean())*100,1)})',
      '        continue',
      '    luma = 0.2126 * arr[:,:,0] + 0.7152 * arr[:,:,1] + 0.0722 * arr[:,:,2]',
      '    p95 = float(np.percentile(luma, 95))',
      '    if p95 < 18.0 and mean < 8.0:',
      '        bad.append({"kind": "too_dark", "file": f, "mean": round(mean,1), "p95": round(p95,1)})',
      '        continue',
      '    cy0, cy1 = int(H * 0.18), int(H * 0.82); cx0, cx1 = int(W * 0.18), int(W * 0.82)',
      '    center_white = float((arr[cy0:cy1, cx0:cx1].min(axis=2) >= 250.0).mean())',
      '    border_mask = np.ones((H, W), dtype=bool); border_mask[cy0:cy1, cx0:cx1] = False',
      '    border_mean = float(luma[border_mask].mean())',
      '    if border_mean < 115.0 and center_white >= 0.16:',
      '        bad.append({"kind": "whiteout", "file": f, "whitePct": round(center_white*100,1), "borderMean": round(border_mean,1)})',
      'print(json.dumps(bad))',
    ].join('\n');
    const blankRes = await run(venvPython, ['-c', checkPy, stillsDir], { job, timeout: 20000 }).catch(e => {
      if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
      return null;
    });
    if (blankRes?.stdout) {
      try {
        const bad = JSON.parse(blankRes.stdout.trim());
        for (const b of bad) {
          if (b.kind === 'nan_block') {
            issues.push(`Large pure-black WebGL/shader artifact detected at ${b.file} (${b.blackPct}% pure #000000 across ${b.blackCells}/16 blocks — likely NaN in GLSL pow()/bloom). Clamp pow() bases >= 1e-4 and guard NaN/Inf in shaders.`);
          } else if (b.kind === 'whiteout') {
            issues.push(`Over-exposed bloom whiteout detected in center of ${b.file} (${b.whitePct}% clipped pure white against dark scene border=${b.borderMean}) — lower post.bloom.strength (<=0.35), raise bloom.threshold (>=1.35), and cap sprite/glow emI <= 1.2 so faces stay crisp.`);
          } else if (b.kind === 'too_dark') {
            issues.push(`Pitch-dark unreadable frame detected at ${b.file} (mean=${b.mean}, p95=${b.p95}) — add key/rim/hemisphere lighting so subjects and environment are clearly visible.`);
          } else {
            issues.push(`Blank/uniform solid-color frame detected at ${b.file} (mean=${b.mean}, std=${b.std}) — ensure every shot draws visible styled visuals with zero empty frames.`);
          }
        }
      } catch { /* ignore */ }
    }
  }

  const hasEventsFile = preJson?.eventsCount > 0 && await stat(eventsFile).then(s => s.isFile()).catch(() => false);
  if (job.metrics) job.metrics.stages.qaMs = (job.metrics.stages.qaMs || 0) + (Date.now() - tStart);
  return {
    issues,
    stills: stillFiles,
    dur: Number(preJson?.dur) || 0,
    eventsFile: hasEventsFile ? eventsFile : '',
  };
}
