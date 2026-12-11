/**
 * Parallel Acoustic Score, Foley SFX, Captions, Video Rendering (with --dur skip-probe) & Float32 Audio Muxing.
 */
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atomicJson, normalizeAudioMode, projectDir, ratios, stripVoiceTags } from '../store.mjs';
import { emitJobEvent, log, run, setStage, snapshot, venvPython } from './runner.mjs';
import { checkSource, readSourceTextBundle, sortStillsNumeric } from './qa.mjs';

export async function synthesizeAmbientMusic(job, timeline, outPath, style, creditsPath, paletteOverride = '', storyAudio = false) {
  const chosenPalette = paletteOverride || style.musicPalette || '';
  const metaFile = outPath + '.meta.json';
  await atomicJson(metaFile, {
    ...timeline,
    style: style.slug,
    musicPalette: chosenPalette,
  });
  const args = ['core/audio/studio_score.py', metaFile, outPath, '--style', style.slug || ''];
  if (storyAudio) args.push('--story');
  if (chosenPalette) args.push('--palette', chosenPalette);
  if (creditsPath) args.push('--credits', creditsPath);
  await run(venvPython, args, {
    job, timeout: storyAudio ? 15 * 60000 : 180000, onLine: line => log(job, line),
  });
  return outPath;
}

export async function synthesizeFoleyTrack(job, sourceDir, outDir, duration, size, preExtractedEventsFile = '', timeline = null, storyAudio = false, docCues = null) {
  let evFile = preExtractedEventsFile;
  if (!evFile && sourceDir) {
    if (storyAudio || /window\.EV\b/.test((await readSourceTextBundle(sourceDir)).combined)) {
      evFile = path.join(outDir, 'events.json');
      const evRes = await run(process.execPath, ['core/render/events.mjs', sourceDir, '--size', size, '--out', evFile], {
        job, env: { ...process.env, LEMO_STUDIO_RENDER: '1' }, timeout: 45000,
      }).catch(e => {
        if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
        if (storyAudio) throw e;
        log(job, 'ข้ามดึง Foley events: ' + String(e.message || '').split('\n')[0]);
        return null;
      });
      if (!evRes) evFile = '';
    }
  }

  let events = [];
  if (evFile) {
    try {
      const parsed = JSON.parse(await readFile(evFile, 'utf8'));
      events = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.ev) ? parsed.ev : []);
    } catch (error) {
      if (storyAudio) throw error;
    }
  }
  const tlShots = Array.isArray(timeline?.shots) ? timeline.shots : [];
  if (!events.length && !tlShots.length) return null;

  const sfxWav = path.join(outDir, 'sfx.wav');
  const sfxEventsListFile = path.join(outDir, 'events-list.json');
  if (storyAudio) {
    const inShot = (event, shot) => event.t >= shot.start && event.t < (shot.end ?? shot.start + shot.seconds);
    const pictureEvents = events.filter(ev => ev?.type && !ev.autoTransition && !ev.autoCue &&
      (!tlShots.length || tlShots.some(sh => (sh.visualType || 'code') === 'code' && inShot(ev, sh))));
    const planned = tlShots.flatMap(sh => {
      const end = sh.end ?? sh.start + sh.seconds;
      const timedByPicture = pictureEvents.some(ev => inShot(ev, sh));
      if (timedByPicture || !Array.isArray(sh.foley)) return [];
      return sh.foley.map(cue => ({ ...cue, t: sh.start + cue.at * (end - sh.start) }));
    });
    const docEvents = [
      ...(docCues?.chat || []).map(t => ({ t, type: 'ding', distance: 'mid', gain: .14 })),
      ...(docCues?.whoosh || []).map(t => ({ t, type: 'paper_rustle', material: 'paper', gain: .23 })),
      ...(docCues?.thud || []).map(t => ({ t, type: 'knock', material: 'wood', distance: 'mid', gain: .21 })),
    ].filter(ev => tlShots.some(sh => sh.visualType === 'doc' && !sh.foley?.length && inShot(ev, sh)));
    const keyPath = path.join(outDir, 'sfx-priority.wav');
    await Promise.all([rm(sfxWav, { force: true }), rm(keyPath, { force: true })]);
    await atomicJson(sfxEventsListFile, { events: [...pictureEvents, ...planned, ...docEvents], shots: tlShots.map(sh => ({
      start: sh.start, end: sh.end, seconds: sh.seconds, ambience: sh.ambience,
      visual: (sh.visual || '').slice(0, 1500), visualType: sh.visualType, clipAudioMode: sh.clipAudioMode,
    })) });
    await run(venvPython, ['-m', 'core.audio.studio_foley', sfxEventsListFile, String(duration), sfxWav, '--key', keyPath], {
      job, timeout: 90000, onLine: line => log(job, line),
    });
    return (await stat(sfxWav).catch(() => null))?.isFile() ? sfxWav : null;
  }
  await atomicJson(sfxEventsListFile, { events, shots: tlShots.map(s => ({ start: s.start, seconds: s.seconds, mood: s.mood || '', visual: (s.visual || '').slice(0, 180) })) });
  const sfxCode = [
    'import json, re, sys, numpy as np, soundfile as sf',
    'from core.audio import sfx',
    'payload = json.load(open(sys.argv[1], encoding="utf-8"))',
    'events = payload.get("events", []) if isinstance(payload, dict) else payload',
    'shots = payload.get("shots", []) if isinstance(payload, dict) else []',
    'dur = float(sys.argv[2]); out = sys.argv[3]',
    'buf = np.zeros((max(1, int(round(dur * sfx.SR))), 2), dtype=np.float32)',
    'fn_map = {',
    '  "whoosh": lambda: sfx.whoosh(0.32),',
    '  "swoosh": lambda: sfx.whoosh(0.26),',
    '  "riser": lambda: sfx.whoosh(0.75, f0=180, f1=1900),',
    '  "click": lambda: sfx.click(),',
    '  "shutter": lambda: sfx.click(1800),',
    '  "clack": lambda: sfx.clack(),',
    '  "snap": lambda: sfx.clack(),',
    '  "pop": lambda: sfx.pop(),',
    '  "thump": lambda: sfx.thump(),',
    '  "thud": lambda: sfx.thump(),',
    '  "hit": lambda: sfx.thump(1.0, 75),',
    '  "impact": lambda: sfx.thump(1.0, 65),',
    '  "boom": lambda: sfx.thump(1.0, 48),',
    '  "crash": lambda: sfx.crash(),',
    '  "creak": lambda: sfx.creak(),',
    '  "ding": lambda: sfx.ding(),',
    '  "chime": lambda: sfx.ding(1320),',
    '  "bell": lambda: sfx.ding(880),',
    '  "beep": lambda: sfx.quindar(),',
    '  "step": lambda: sfx.step(),',
    '  "ignite": lambda: sfx.ignite(),',
    '  "fire": lambda: sfx.ignite(),',
    '  "spark": lambda: sfx.ignite(),',
    '  "rumble": lambda: sfx.rumble(0.8),',
    '  "roar": lambda: sfx.roar(1.2),',
    '  "quindar": lambda: sfx.quindar(),',
    '  "heartbeat": lambda: sfx.heartbeat(),',
    '}',
    'placed = 0',
    'for ev in events[:240]:',
    '    if not isinstance(ev, dict): continue',
    '    try: t = float(ev.get("t", -1))',
    '    except Exception: continue',
    '    kind = str(ev.get("type") or ev.get("kind") or ev.get("name") or ev.get("sfx") or "whoosh").strip().lower()',
    '    try: gain = min(0.55, max(0.05, float(ev.get("gain", 0.28))))',
    '    except Exception: gain = 0.28',
    '    try: pan = min(0.7, max(-0.7, float(ev.get("pan", 0.0))))',
    '    except Exception: pan = 0.0',
    '    if t < 0 or t >= dur: continue',
    '    gen = fn_map.get(kind, fn_map["whoosh"])',
    '    sfx.add(buf, gen(), t, gain=gain, pan=pan)',
    '    placed += 1',
    '# Subtle per-shot ambient soundscape bed synced to shot mood/visual (never competes with voiceover)',
    'amb_count = 0',
    'for sh in shots[:48]:',
    '    st = float(sh.get("start", 0)); sd = float(sh.get("seconds", 0))',
    '    if sd < 1.2 or st >= dur: continue',
    '    txt = (str(sh.get("mood", "")) + " " + str(sh.get("visual", ""))).lower()',
    '    if re.search(r"rain|storm|thunder|ฝน|พายุ", txt):',
    '        sfx.add(buf, sfx.ambience_rain(sd, 1.0), st, gain=0.055, pan=0.0); amb_count += 1',
    '    elif re.search(r"fire|hearth|campfire|tavern|room|interior|cozy|กองไฟ|ห้อง|ร้านกาแฟ", txt):',
    '        sfx.add(buf, sfx.ambience_hearth(sd, 1.0), st, gain=0.048, pan=0.0); amb_count += 1',
    '    elif re.search(r"night|moon|midnight|dark|dusk|กลางคืน|ราตรี|มืด|สนธยา", txt):',
    '        sfx.add(buf, sfx.ambience_night(sd, 1.0), st, gain=0.042, pan=0.0); amb_count += 1',
    '    elif re.search(r"day|forest|meadow|village|garden|morning|dawn|ป่า|ทุ่ง|หมู่บ้าน|เช้า", txt):',
    '        sfx.add(buf, sfx.ambience_breeze(sd, 1.0), st, gain=0.042, pan=0.0); amb_count += 1',
    'if placed == 0 and amb_count == 0: sys.exit(2)',
    'out_arr = np.column_stack([sfx.limit(buf[:, 0], 0.9), sfx.limit(buf[:, 1], 0.9)])',
    'sf.write(out, out_arr, sfx.SR)',
    'print(f"sfx: placed {placed} foley events + {amb_count} ambient beds")',
  ].join('\n');
  const res = await run(venvPython, ['-c', sfxCode, sfxEventsListFile, String(duration), sfxWav], { job, timeout: 45000 }).catch(e => {
    if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
    log(job, 'ข้าม Foley SFX: ' + String(e.message || '').split('\n')[0]);
    return null;
  });
  if (!res) return null;
  if (res.stdout) log(job, res.stdout.trim());
  const st = await stat(sfxWav).catch(() => null);
  return st?.isFile() && st.size > 1000 ? sfxWav : null;
}

export function captionsFromTimeline(timeline) {
  const stamp = value => new Date(Math.max(0, Math.round(value * 1000))).toISOString().slice(11, 23).replace('.', ',');
  const maxDur = Number.isFinite(timeline?.totalDuration) ? timeline.totalDuration : Infinity;
  const cues = [];
  let index = 0;
  let prevEnd = 0;
  for (const sh of timeline.shots || []) {
    const cleanVoice = stripVoiceTags(sh.voice);
    if (!cleanVoice) continue;
    const rawS = Number.isFinite(sh.voiceStart) ? sh.voiceStart : (Number(sh.start) || prevEnd);
    const shEnd = Number.isFinite(sh.end) ? sh.end : (rawS + (Number(sh.seconds) || 3));
    const s = Math.max(prevEnd, rawS);
    const rawE = Number.isFinite(sh.voiceEnd) ? Math.min(shEnd - 0.05, sh.voiceEnd + 0.3) : shEnd;
    const e = Math.min(maxDur, Math.max(s + 0.35, rawE));
    cues.push([++index, stamp(s) + ' --> ' + stamp(e), cleanVoice].join('\n'));
    prevEnd = e;
  }
  return cues.join('\n\n') + (cues.length ? '\n' : '');
}

export async function renderAndMux(job, project, target, style, sourceDir, outDir, voiceWav, timeline, { preflightDur = 0, preflightEventsFile = '', reusePicturePath = '' } = {}) {
  const tRenderStart = Date.now();
  const home = projectDir(project.id);
  const size = ratios[project.ratio][project.quality];
  const [width, height] = size.split('x').map(Number);
  const picture = path.join(outDir, 'picture.mp4');
  const final = path.join(outDir, 'film.mp4');
  await mkdir(outDir, { recursive: true });

  const tlShots = timeline.shots || [];
  const hasCodeShots = !tlShots.length || tlShots.some(s => (s.visualType || 'code') === 'code');
  const isHybrid = tlShots.some(s => (s.visualType || 'code') !== 'code');

  const cpuCount = Math.max(2, os.cpus().length || 4);
  const envWorkers = Number(process.env.LEMO_WORKERS);
  const maxDim = Math.max(width, height);
  const resCap = maxDim >= 3840 ? 2 : maxDim >= 2560 ? 3 : 5;
  const workers = (Number.isInteger(envWorkers) && envWorkers >= 1 && envWorkers <= 8)
    ? envWorkers
    : Math.min(resCap, style.renderer === 'three' ? Math.min(4, Math.max(2, Math.floor(cpuCount / 2))) : Math.min(5, Math.max(3, Math.floor(cpuCount / 2))));
  const grain = Number(style.grain) || 0;
  const fastCopy = grain === 0 ? '1' : '0';

  const uploadedNarration = project.voice === 'upload'
    ? project.assets.find(a => a.id === project.narration)
    : null;
  const uploadedMusic = project.bgmMode === 'upload'
    ? project.assets.find(a => a.id === project.music)
    : null;
  const narrationPath = voiceWav || (uploadedNarration ? path.join(home, 'assets', uploadedNarration.file) : null);
  const creditsPath = path.join(outDir, 'CREDITS');
  const targetDur = preflightDur > 0 ? preflightDur : (timeline.totalDuration || 20);
  const audioMode = normalizeAudioMode(project.audioMode);
  const storyAudio = audioMode === 'story';
  const hasStoryDoc = storyAudio && tlShots.some(sh => sh.visualType === 'doc');

  // Start BGM & Foley SFX synthesis IN PARALLEL with Chromium video rendering to cut 15-40s off total build time!
  const tAudioStart = Date.now();
  const bgmPromise = (!uploadedMusic && project.bgmMode === 'auto')
    ? synthesizeAmbientMusic(job, { ...timeline, totalDuration: targetDur }, path.join(outDir, 'ambient.wav'), style, creditsPath, project.musicPalette || '', storyAudio)
        .catch(e => {
          if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
          if (storyAudio) throw e;
          log(job, 'ข้ามดนตรีประกอบอัตโนมัติ: ' + e.message);
          return null;
        })
    : Promise.resolve(uploadedMusic ? path.join(home, 'assets', uploadedMusic.file) : null);

  const renderFoley = docCues => synthesizeFoleyTrack(
    job, hasCodeShots ? sourceDir : null, outDir, targetDur, size, preflightEventsFile, timeline, storyAudio, docCues,
  );
  const sfxPromise = !hasStoryDoc && (hasCodeShots || storyAudio)
    ? renderFoley(null)
    : Promise.resolve(null);

  let codeVideoPath = '';
  const renderPromise = (async () => {
    if (!hasCodeShots) return;
    if (reusePicturePath && !isHybrid) {
      codeVideoPath = picture;
      setStage(job, 'rendering', 86, 'ใช้ไฟล์ภาพเดิมที่เวลาตรงกัน — กำลังประกอบเสียงพากย์ใหม่ทันที (Fast Re-mux)…', 'fast-remux: reuse picture.mp4');
      await copyFile(reusePicturePath, picture);
      return;
    }
    await checkSource(sourceDir);
    codeVideoPath = isHybrid ? path.join(outDir, 'code_base.mp4') : picture;
    setStage(job, 'rendering', 64, `กำลังถ่ายทำและเรนเดอร์ภาพด้วย ${workers} เธรดขนาน (+ แต่งดนตรีพร้อมกัน)…`, `เรนเดอร์ภาพด้วย Lemo-Opuscar (--workers ${workers}, BT.709${preflightDur > 0 ? ', --dur ' + preflightDur : ''})`);
    const workerProgress = new Map();
    const videoArgs = [
      'core/render/video.mjs', sourceDir, '--size', size, '--fps', String(project.fps), '--workers', String(workers), '--out', codeVideoPath,
    ];
    if (preflightDur > 0) videoArgs.push('--dur', String(preflightDur));
    await run(process.execPath, videoArgs, {
      job,
      env: {
        ...process.env,
        LEMO_STUDIO_RENDER: '1',
        LEMO_COLOR: 'bt709',
        LEMO_CRF: grain === 0 ? '18' : '14',
        LEMO_VIDEO_PRESET: 'medium',
      },
      timeout: 25 * 60000,
      onLine(line) {
        const frames = line.match(/\bw(\d+)\s+(\d+)\/(\d+)/);
        if (frames && Number(frames[3]) > 0) {
          workerProgress.set(frames[1], { done: Number(frames[2]), total: Number(frames[3]) });
          let doneSum = 0, totalSum = 0;
          for (const v of workerProgress.values()) { doneSum += v.done; totalSum += v.total; }
          const ratioDone = totalSum > 0 ? Math.min(1, doneSum / totalSum) : 0;
          const pct = Math.min(99, Math.round(ratioDone * 100));
          job.progress = Math.max(job.progress, 64 + Math.round((isHybrid ? 14 : 24) * ratioDone));
          job.statusText = `กำลังเรนเดอร์วิดีโอ (${pct}%)…`;
          if (job.projectId) emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, false);
        }
        log(job, line.replaceAll(home, '.'));
      },
    });
  })();

  const rendered = await Promise.allSettled([renderPromise, bgmPromise, sfxPromise]);
  const failed = rendered.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
  const [, musicPath, initialSfxPath] = rendered.map(result => result.value);
  let sfxPath = initialSfxPath;
  if (job.metrics) {
    job.metrics.stages.renderMs = Date.now() - tRenderStart;
    job.metrics.stages.audioMs = Date.now() - tAudioStart;
  }

  let clipAudioPath = null;
  let docSfxPath = null;

  if (isHybrid) {
    setStage(job, 'rendering', hasCodeShots ? 80 : 66, 'กำลังประกอบฉาก Hybrid (Flow / Netflix Doc / Lemo) และซับไตเติล…', `assemble_hybrid.mjs (${tlShots.length} ช็อต)`);
    const hybridWork = path.join(outDir, 'hybrid_work');
    const clipAudioOut = path.join(outDir, 'clip_audio.wav');
    const docCuesOut = path.join(outDir, 'doc_cues.json');
    const resolveAssetPath = assetId => {
      if (!assetId) return '';
      const a = (project.assets || []).find(x => x.id === assetId);
      return a?.file ? path.join(home, 'assets', a.file) : '';
    };
    const manifestPath = path.join(outDir, 'hybrid_manifest.json');
    const manifest = {
      width,
      height,
      fps: project.fps,
      lookPreset: project.lookPreset || 'auto',
      captions: project.captions !== false,
      captionStyle: project.captionStyle || 'kinetic',
      codeVideoPath,
      workDir: hybridWork,
      clipAudioOut,
      docCuesOut,
      shots: tlShots.map((sh, idx) => ({
        id: sh.id || ('s' + String(idx + 1).padStart(2, '0')),
        start: Number(sh.start) || 0,
        end: Number(sh.end) || 0,
        duration: Math.max(0.4, Number(sh.seconds) || (Number(sh.end) - Number(sh.start)) || 3),
        voiceStart: sh.voiceStart,
        voiceEnd: sh.voiceEnd,
        visualType: sh.visualType || 'code',
        clipPath: resolveAssetPath(sh.clipAsset),
        clipAudioMode: sh.clipAudioMode || 'mute',
        docPreset: sh.docPreset || 'crime',
        title: sh.title || '',
        visual: sh.visual || '',
        voice: sh.voice || '',
        words: sh.words || [],
      })),
    };
    await atomicJson(manifestPath, manifest);
    await run(process.execPath, ['core/render/assemble_hybrid.mjs', manifestPath, picture], {
      job,
      timeout: 15 * 60000,
      onLine: line => {
        log(job, line.replaceAll(home, '.'));
        const m = line.match(/HYBRID_SHOT\s+(\d+)\/(\d+)/);
        if (m) {
          const r = Number(m[1]) / Math.max(1, Number(m[2]));
          job.progress = Math.max(job.progress, (hasCodeShots ? 80 : 66) + Math.round(10 * r));
          job.statusText = `กำลังประกอบฉาก Hybrid (${m[1]}/${m[2]})…`;
          if (job.projectId) emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, false);
        }
      },
    });
    if (await stat(clipAudioOut).then(s => s.isFile() && s.size > 1000).catch(() => false)) {
      clipAudioPath = clipAudioOut;
    }
    const hasDocCues = await stat(docCuesOut).then(s => s.isFile() && s.size > 20).catch(() => false);
    if (hasStoryDoc) {
      const docCues = hasDocCues ? JSON.parse(await readFile(docCuesOut, 'utf8')) : null;
      sfxPath = await renderFoley(docCues);
    } else if (hasDocCues) {
      const candidateDocSfx = path.join(outDir, 'doc_sfx.wav');
      try {
        await run(venvPython, ['core/doc/doc_sound.py', docCuesOut, candidateDocSfx], { job, timeout: 60000 });
        if (await stat(candidateDocSfx).then(s => s.isFile() && s.size > 1000).catch(() => false)) {
          docSfxPath = candidateDocSfx;
        }
      } catch (e) {
        if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
        log(job, 'ข้ามเสียงเอฟเฟกต์สารคดี: ' + e.message);
      }
    }
  }

  const picProbe = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', picture], { job, timeout: 30000 });
  let duration = targetDur;
  try { duration = Number(JSON.parse(picProbe.stdout).format?.duration) || duration; } catch { /* fallback */ }

  const tMuxStart = Date.now();
  if (narrationPath || musicPath || sfxPath || docSfxPath || clipAudioPath) {
    setStage(job, 'audio', 91, 'กำลังผสมเสียงพากย์ เสียงเอฟเฟกต์ และดนตรีประกอบ…', 'ผสมเสียงหลายเลเยอร์พร้อมลดเสียงดนตรีอัตโนมัติ (−14 LUFS)');
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
    const inputs = [];
    const filters = [];
    let inputIdx = 0;
    let voLabel = '', bgmLabel = '', sfxLabel = '', docSfxLabel = '', clipAudLabel = '';

    if (narrationPath) {
      const idx = inputIdx++;
      inputs.push('-i', narrationPath);
      if (musicPath) {
        filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},asplit=2[vo][vo_sc]`);
      } else {
        filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)}[vo]`);
      }
      voLabel = '[vo]';
    }
    if (musicPath) {
      const idx = inputIdx++;
      if (project.bgmMode !== 'auto') inputs.push('-stream_loop', '-1');
      inputs.push('-i', musicPath);
      const bgVol = narrationPath ? (project.bgmMode === 'auto' ? '0.42' : '0.24') : '0.58';
      const fadeInDur = Math.min(0.6, duration * 0.2).toFixed(2);
      const fadeOutDur = Math.min(1.35, duration * 0.25).toFixed(2);
      const safeFadeStart = Math.max(0, duration - Number(fadeOutDur)).toFixed(2);
      const fadeFilter = project.bgmMode === 'auto'
        ? ''
        : `,afade=t=in:st=0:d=${fadeInDur},afade=t=out:st=${safeFadeStart}:d=${fadeOutDur}`;
      filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${duration.toFixed(3)}${fadeFilter},volume=${bgVol}[bgm_raw]`);
      if (narrationPath) {
        filters.push(`[bgm_raw][vo_sc]sidechaincompress=threshold=0.032:ratio=3.2:attack=45:release=380:makeup=1[bgm]`);
        bgmLabel = '[bgm]';
      } else {
        bgmLabel = '[bgm_raw]';
      }
    }
    if (sfxPath) {
      const idx = inputIdx++;
      inputs.push('-i', sfxPath);
      filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},volume=0.65[sfx]`);
      sfxLabel = '[sfx]';
    }
    if (storyAudio && sfxPath && bgmLabel) {
      const keyPath = path.join(outDir, 'sfx-priority.wav');
      if ((await stat(keyPath).catch(() => null))?.isFile()) {
        const idx = inputIdx++;
        inputs.push('-i', keyPath);
        filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)}[fx_sc]`);
        filters.push(`${bgmLabel}[fx_sc]sidechaincompress=threshold=0.022:ratio=2.6:attack=12:release=225:makeup=1[bgm_cued]`);
        bgmLabel = '[bgm_cued]';
      }
    }
    if (docSfxPath) {
      const idx = inputIdx++;
      inputs.push('-i', docSfxPath);
      filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)},volume=0.58[dsfx]`);
      docSfxLabel = '[dsfx]';
    }
    if (clipAudioPath) {
      const idx = inputIdx++;
      inputs.push('-i', clipAudioPath);
      filters.push(`[${idx}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${duration.toFixed(3)}[caud]`);
      clipAudLabel = '[caud]';
    }

    const mixInputs = [voLabel, bgmLabel, sfxLabel, docSfxLabel, clipAudLabel].filter(Boolean);
    if (mixInputs.length > 1) {
      filters.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0[out_a]`);
    } else {
      filters.push(`${mixInputs[0]}anull[out_a]`);
    }

    const mix = path.join(outDir, 'mix.wav');
    args.push(...inputs, '-filter_complex', filters.join(';'), '-map', '[out_a]', '-vn', '-t', String(duration), '-ar', '48000', '-ac', '2', '-c:a', 'pcm_f32le', mix);
    await run('ffmpeg', args, { job, timeout: 10 * 60000 });
    await run('sh', ['core/render/mux.sh', picture, mix, final, String(project.fps), String(grain)], {
      job,
      env: { ...process.env, LEMO_COLOR: 'bt709', LEMO_FAST_COPY: fastCopy, LEMO_PRESET: 'medium' },
      timeout: 10 * 60000,
      onLine: line => log(job, line),
    });
  } else if (grain > 0) {
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', picture,
      '-vf', `noise=c0s=${grain}:allf=t`, '-an',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-movflags', '+faststart', final,
    ], { job, timeout: 10 * 60000 });
  } else {
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', picture,
      '-c:v', 'copy', '-an', '-movflags', '+faststart', final,
    ], { job, timeout: 120000 }).catch(async () => { await rename(picture, final); });
  }
  if (job.metrics) job.metrics.stages.muxMs = Date.now() - tMuxStart;

  setStage(job, 'checking', 96, 'กำลังตรวจสอบความสมบูรณ์ของวิดีโอและสร้างภาพปก…', 'ตรวจ MP4 และสร้างภาพปก');
  const result = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate', '-of', 'json', final], { job, timeout: 30000 });
  let metadata;
  try { metadata = JSON.parse(result.stdout); } catch { throw new Error('อ่านข้อมูลไฟล์วิดีโอไม่สำเร็จ'); }
  const video = metadata.streams.find(stream => stream.codec_type === 'video');
  const length = Number(metadata.format.duration);
  if (!video || video.codec_name !== 'h264' || video.width !== width || video.height !== height || !Number.isFinite(length) || length <= 0) {
    throw new Error('ไฟล์วิดีโอที่สร้างได้ไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง');
  }
  const posterT = Math.min(Math.max(1.5, length * 0.28), Math.max(0.5, length - 1.0));
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', posterT.toFixed(2), '-i', final,
    '-frames:v', '1', '-update', '1', path.join(outDir, 'poster.jpg')], { job, timeout: 30000 });

  const cues = project.captions && timeline.shots?.length ? captionsFromTimeline(timeline) : '';
  if (cues) {
    await writeFile(path.join(outDir, 'captions.srt'), cues);
    await writeFile(path.join(outDir, 'captions.vtt'), 'WEBVTT\n\n' + cues.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'));
  }
  return {
    job: job.id,
    revision: project.revision,
    size,
    fps: project.fps,
    duration: length,
    captions: Boolean(cues),
    burnedCaptions: project.captions !== false,
    voice: project.voice,
    voiceStyle: project.voiceStyle || '',
    pacing: project.pacing || 'balanced',
    captionStyle: project.captionStyle || 'kinetic',
    style: project.style,
    ratio: project.ratio,
    quality: project.quality,
    bgmMode: project.bgmMode,
    audioMode,
    musicPalette: project.musicPalette || '',
    stills: sortStillsNumeric((await readdir(path.join(outDir, 'stills')).catch(() => [])).filter(f => /\.(jpg|jpeg|png)$/i.test(f))),
  };
}
