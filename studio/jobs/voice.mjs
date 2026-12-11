/**
 * Voice Previews, Pacing Profiles, Signatures & Audio-First Timeline Synthesis.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  atomicJson, DEFAULT_GEMINI_TTS_MODEL, isSynthVoiceId, problem, projectDir,
  readStudioSettings, readVoiceProfiles, root, stripVoiceTags, text, voices,
} from '../store.mjs';
import {
  bundledPreviewDir, clonePython, emitJobEvent, log, previewDir, run, setStage,
  sharedTtsCacheDir, snapshot, venvPython,
} from './runner.mjs';

const previewPending = new Map();

function geminiKeyList(settings) {
  if (!settings) return [];
  if (Array.isArray(settings.geminiApiKeys) && settings.geminiApiKeys.length) {
    return settings.geminiApiKeys.filter(Boolean);
  }
  return settings.geminiApiKey ? [settings.geminiApiKey] : [];
}

export async function withGeminiKeysFile(dir, settings, fn) {
  const keys = geminiKeyList(settings);
  if (!keys.length) throw problem(400, 'กรุณาใส่ Gemini API Key ในหน้าตั้งค่าเสียงก่อน');
  const file = path.join(dir, `.gm-keys-${randomUUID().slice(0, 8)}.json`);
  await writeFile(file, JSON.stringify(keys), { mode: 0o600 });
  try {
    return await fn(file, keys);
  } finally {
    await rm(file, { force: true }).catch(() => {});
  }
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

export const PACING_PROFILES = {
  snappy:    { leadIn: 0.10, shotGap: 0.16, outroHold: 0.85 },
  balanced:  { leadIn: 0.18, shotGap: 0.30, outroHold: 1.10 },
  cinematic: { leadIn: 0.28, shotGap: 0.50, outroHold: 1.35 },
};

export function pacingOf(project) {
  const key = project?.pacing || (project?.ratio === '9:16' ? 'snappy' : 'balanced');
  return PACING_PROFILES[key] || PACING_PROFILES.balanced;
}

export function estimateSpeechSeconds(spokenText, isLast = false, pacing = PACING_PROFILES.balanced) {
  const clean = stripVoiceTags(spokenText);
  if (!clean) return 0;
  const baseChars = clean.replace(/[\s\p{M}]/gu, '').length;
  const hasThai = /[\u0E00-\u0E7F]/.test(clean);
  const cps = hasThai ? 11.2 : 14.5;
  const raw = baseChars / cps;
  return round2(Math.max(1.4, raw + pacing.leadIn + (isLast ? pacing.outroHold : pacing.shotGap)));
}

export function voiceSignature(project, shots, settings = null) {
  const payload = {
    voice: project.voice,
    voiceStyle: project.voiceStyle || settings?.geminiStylePrompt || '',
    geminiModel: settings?.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL,
    elevenModel: settings?.elevenlabsModel || 'eleven_v3',
    pacing: project.pacing || 'balanced',
    narration: project.narration || '',
    glossary: project.glossary || [],
    shots: (shots || []).map(s => ({
      voice: s.voice || '',
      say: s.say || '',
      speaker: s.speaker || '',
      emotion: s.emotion || '',
      seconds: s.seconds || 0,
    })),
  };
  return createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function visualSignature(project, shots, visualRevision = '') {
  const payload = {
    style: project.style,
    ...(visualRevision ? { visualRevision } : {}),
    ratio: project.ratio,
    visualMode: project.visualMode || 'code',
    captions: project.captions !== false,
    captionStyle: project.captionStyle || 'kinetic',
    lookPreset: project.lookPreset || 'auto',
    shots: (shots || []).map(s => ({
      title: s.title || '',
      visual: s.visual || '',
      camera: s.camera || '',
      mood: s.mood || '',
      sfx: s.sfx || '',
      visualType: s.visualType || 'code',
      clipAsset: s.clipAsset || '',
      docPreset: s.docPreset || '',
    })),
  };
  return createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export async function ensureVoicePreview(voiceId) {
  const isCustomLocal = /^clone-[a-z0-9][a-z0-9_-]{0,40}$/.test(String(voiceId || ''));
  const isGemini = /^gemini-[A-Za-z][A-Za-z0-9_-]{1,32}$/.test(String(voiceId || ''));
  const isEleven = /^eleven-[A-Za-z0-9_-]{6,64}$/.test(String(voiceId || ''));
  const entry = voices.find(([id]) => id === voiceId);
  const sampleText = entry?.[3] || (isGemini ? 'สวัสดีครับ ยินดีต้อนรับเข้าสู่เรื่องราวสุดพิเศษในวันนี้' : (isCustomLocal || isEleven ? 'สวัสดี ทดสอบๆ' : ''));
  if (!sampleText) throw problem(400, 'เสียงนี้ไม่มีตัวอย่างให้ทดสอบ');

  if (entry) {
    const bundled = path.join(bundledPreviewDir, voiceId + '.wav');
    const bundledStat = await stat(bundled).catch(() => null);
    if (bundledStat?.isFile() && bundledStat.size > 1000) return bundled;
  }
  await mkdir(previewDir, { recursive: true });
  const target = path.join(previewDir, voiceId.replace(/[^a-zA-Z0-9_-]/g, '_') + '.wav');
  const existing = await stat(target).catch(() => null);
  if (existing?.isFile() && existing.size > 1000) return target;
  if (previewPending.has(voiceId)) return previewPending.get(voiceId);

  const work = (async () => {
    const tmpDir = path.join(previewDir, 'tmp-' + randomUUID());
    await mkdir(tmpDir, { recursive: true });
    try {
      const linesFile = path.join(tmpDir, 'lines.json');
      await atomicJson(linesFile, [{ id: 'sample', text: sampleText, voice: voiceId }]);
      if (isGemini) {
        const settings = await readStudioSettings();
        await withGeminiKeysFile(tmpDir, settings, async keysFile => {
          const args = [
            'core/tts/tts_gemini.py', linesFile, tmpDir,
            '--api-keys-file', keysFile,
            '--model', settings.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL,
            '--cache-dir', sharedTtsCacheDir,
          ];
          if (settings.geminiStylePrompt) args.push('--style-prompt', settings.geminiStylePrompt);
          await run(venvPython, args, { timeout: 120000 }).catch(e => {
            throw problem(503, 'ไม่สามารถสร้างตัวอย่างเสียง Gemini TTS ได้: ' + e.message);
          });
        });
      } else if (isEleven) {
        const settings = await readStudioSettings();
        if (!settings.elevenlabsApiKey) throw problem(400, 'กรุณาใส่ ElevenLabs API Key ในหน้าตั้งค่าเสียงก่อน');
        await run(venvPython, [
          'core/tts/tts_elevenlabs.py', linesFile, tmpDir,
          '--api-key', settings.elevenlabsApiKey,
          '--model', settings.elevenlabsModel || 'eleven_v3',
          '--cache-dir', sharedTtsCacheDir,
        ], { timeout: 120000 }).catch(e => {
          throw problem(503, 'ไม่สามารถสร้างตัวอย่างเสียง ElevenLabs ได้: ' + e.message);
        });
      } else {
        await run(clonePython, ['core/tts/tts_clone.py', linesFile, tmpDir, '--step', '32', '--cache-dir', sharedTtsCacheDir], { timeout: 240000 }).catch(e => {
          throw problem(503, 'ไม่สามารถสร้างตัวอย่างเสียงได้ชั่วคราว: ' + e.message);
        });
      }
      const wav = path.join(tmpDir, 'sample.wav');
      const info = await stat(wav).catch(() => null);
      if (!info || info.size < 500) throw problem(502, 'สร้างตัวอย่างเสียงไม่สำเร็จ');
      await rename(wav, target);
      return target;
    } finally {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      previewPending.delete(voiceId);
    }
  })();
  previewPending.set(voiceId, work);
  return work;
}

export async function previewShotVoice(project, input) {
  const spoken = text(input?.say || input?.voice || '', 900);
  if (!spoken) throw problem(400, 'ไม่มีบทพูดในฉากนี้');
  const speaker = isSynthVoiceId(input?.speaker) ? input.speaker
    : isSynthVoiceId(project.voice) ? project.voice : 'clone-him';
  const emotion = text(input?.emotion || '', 40);
  const isGemini = speaker.startsWith('gemini-');
  const isEleven = speaker.startsWith('eleven-');
  const settings = (isGemini || isEleven) ? await readStudioSettings() : null;
  const stylePrompt = isGemini ? text(input?.voiceStyle || project.voiceStyle || settings?.geminiStylePrompt || '', 500) : '';
  const activeModel = isGemini
    ? (settings?.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL)
    : isEleven
      ? (settings?.elevenlabsModel || 'eleven_v3')
      : 'local-clone';
  let refStamp = '';
  if (!isGemini && !isEleven && speaker.startsWith('clone-')) {
    const profiles = await readVoiceProfiles();
    const prof = profiles[speaker.slice(6)];
    if (prof?.refAudio) {
      const refStat = await stat(path.join(root, prof.refAudio)).catch(() => null);
      refStamp = `${prof.refAudio}:${refStat?.mtimeMs || 0}:${prof.refText || ''}`;
    }
  }
  await mkdir(previewDir, { recursive: true });
  await mkdir(sharedTtsCacheDir, { recursive: true });
  const glossary = Array.isArray(project.glossary) ? project.glossary : [];
  const key = createHash('sha1').update(JSON.stringify(['v5', speaker, activeModel, emotion, stylePrompt, refStamp, spoken, glossary])).digest('hex').slice(0, 16);
  const target = path.join(previewDir, `shot-${key}.wav`);
  const existing = await stat(target).catch(() => null);
  if (existing?.isFile() && existing.size > 1000) return target;

  const tmpDir = path.join(previewDir, 'tmp-shot-' + randomUUID());
  await mkdir(tmpDir, { recursive: true });
  try {
    const linesFile = path.join(tmpDir, 'lines.json');
    const row = { id: 'preview', text: stripVoiceTags(spoken) || spoken, say: spoken, voice: speaker };
    if (emotion) row.emotion = emotion;
    if (stylePrompt) row.stylePrompt = stylePrompt;
    await atomicJson(linesFile, [row]);
    let gFile = '';
    if (glossary.length) {
      gFile = path.join(tmpDir, 'glossary.json');
      await atomicJson(gFile, glossary);
    }
    if (isGemini) {
      try {
        await withGeminiKeysFile(tmpDir, settings, async keysFile => {
          const args = [
            'core/tts/tts_gemini.py', linesFile, tmpDir,
            '--api-keys-file', keysFile,
            '--model', settings.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL,
            '--cache-dir', sharedTtsCacheDir,
          ];
          if (stylePrompt) args.push('--style-prompt', stylePrompt);
          if (gFile) args.push('--glossary', gFile);
          if (input?.noCache) args.push('--no-cache');
          await run(venvPython, args, { timeout: 120000 });
        });
      } catch (e) {
        const isQuota = /QUOTA_EXHAUSTED|429|quota|exited with code 42/i.test(String(e?.message || ''));
        if (isQuota && settings?.geminiFallbackLocal !== false) {
          const fbVoice = settings?.geminiFallbackVoice || 'clone-him';
          await atomicJson(linesFile, [{ ...row, voice: fbVoice }]);
          const fbArgs = ['core/tts/tts_clone.py', linesFile, tmpDir, '--step', '24', '--cache-dir', sharedTtsCacheDir];
          if (gFile) fbArgs.push('--glossary', gFile);
          await run(clonePython, fbArgs, { timeout: 180000 }).catch(err => {
            throw problem(503, 'Gemini โควต้าเต็มและสร้างเสียงสำรอง Local ไม่สำเร็จ: ' + err.message);
          });
        } else {
          throw problem(503, 'สร้างเสียงตัวอย่าง Gemini TTS ไม่สำเร็จ: ' + e.message);
        }
      }
    } else if (isEleven) {
      if (!settings?.elevenlabsApiKey) throw problem(400, 'กรุณาใส่ ElevenLabs API Key ในหน้าตั้งค่าเสียงก่อน');
      const args = [
        'core/tts/tts_elevenlabs.py', linesFile, tmpDir,
        '--api-key', settings.elevenlabsApiKey,
        '--model', settings.elevenlabsModel || 'eleven_v3',
        '--cache-dir', sharedTtsCacheDir,
      ];
      if (gFile) args.push('--glossary', gFile);
      await run(venvPython, args, { timeout: 120000 }).catch(e => {
        throw problem(503, 'สร้างเสียงตัวอย่าง ElevenLabs ไม่สำเร็จ: ' + e.message);
      });
    } else {
      const args = ['core/tts/tts_clone.py', linesFile, tmpDir, '--step', '24', '--cache-dir', sharedTtsCacheDir];
      if (gFile) args.push('--glossary', gFile);
      await run(clonePython, args, { timeout: 180000 }).catch(e => {
        throw problem(503, 'สร้างเสียงตัวอย่างของฉากนี้ไม่สำเร็จ: ' + e.message);
      });
    }
    const wav = path.join(tmpDir, 'preview.wav');
    const info = await stat(wav).catch(() => null);
    if (!info || info.size < 500) throw problem(502, 'สร้างเสียงตัวอย่างไม่สำเร็จ');
    await rename(wav, target);
    return target;
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function probeAudioDuration(audioPath, job) {
  const res = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioPath], { job, timeout: 15000 }).catch(() => null);
  const val = Number(String(res?.stdout || '').trim());
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export async function prepareVoiceAndTimeline(job, project, shots, workDir, { lockToDuration = null, prevTimeline = null, forceRetakeIds = null } = {}) {
  const retakeSet = forceRetakeIds instanceof Set ? forceRetakeIds : new Set(Array.isArray(forceRetakeIds) ? forceRetakeIds : []);
  const tStart = Date.now();
  const projectVoice = project.voice || 'clone-him';
  const voiceDir = path.join(workDir, 'voice');
  const durMap = new Map();
  const spokenRows = [];

  // Handle uploaded narration file directly
  if (projectVoice === 'upload') {
    const asset = project.assets.find(a => a.id === project.narration);
    const uploadPath = asset ? path.join(projectDir(project.id), 'assets', asset.file) : null;
    const audioDur = uploadPath ? await probeAudioDuration(uploadPath, job) : 0;
    const outroHold = 1.25;
    let cursor = 0;
    const plannedTotal = shots.reduce((s, sh) => s + Math.max(1.5, Number(sh.seconds) || 3.5), 0) || 20;
    const scale = audioDur > 0 && lockToDuration === null ? Math.max(1, (audioDur + outroHold) / plannedTotal) : 1;
    const timelineShots = [];
    const syncedShots = [];
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      const lockedSlot = (lockToDuration !== null && prevTimeline?.shots?.length === shots.length)
        ? Number(prevTimeline.shots[i]?.seconds) || 0
        : 0;
      const finalSec = lockedSlot > 0 ? round2(lockedSlot) : round2(Math.max(1.5, (Number(sh.seconds) || 3.5) * scale));
      const start = round2(cursor);
      const end = round2(cursor + finalSec);
      const cleanVoice = stripVoiceTags(sh.voice);
      timelineShots.push({
        index: i + 1, id: 's' + String(i + 1).padStart(2, '0'),
        title: sh.title, start, end, seconds: finalSec,
        voiceStart: cleanVoice ? round2(start + 0.2) : null,
        voiceEnd: cleanVoice ? round2(end - 0.25) : null,
        voiceDuration: 0, visual: sh.visual, voice: cleanVoice,
        speaker: sh.speaker || '',
        camera: sh.camera || '', mood: sh.mood || '', sfx: sh.sfx || '',
        scoreBeat: sh.scoreBeat || '', ambience: sh.ambience || '', foley: sh.foley,
        visualType: sh.visualType || 'code',
        clipAsset: sh.clipAsset || '',
        clipAudioMode: sh.clipAudioMode || 'mute',
        docPreset: sh.docPreset || '',
        videoPrompt: sh.videoPrompt || '',
      });
      syncedShots.push({ ...sh, seconds: finalSec });
      cursor = end;
    }
    const totalDuration = lockToDuration !== null ? round2(lockToDuration) : round2(Math.max(cursor, audioDur + outroHold));
    if (job.metrics) job.metrics.stages.voiceMs = Date.now() - tStart;
    return { timeline: { totalDuration, outroHold, shots: timelineShots }, syncedShots, voiceWav: uploadPath };
  }

  const defaultSynth = isSynthVoiceId(projectVoice) ? projectVoice : null;
  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    const spoken = String(sh.voice || '').trim();
    const sayText = String(sh.say || spoken).trim();
    if (!sayText || sh.speaker === 'none') continue;
    const resolvedSpeaker = isSynthVoiceId(sh.speaker) ? sh.speaker : defaultSynth;
    if (!resolvedSpeaker) continue;
    spokenRows.push({
      index: i,
      id: 's' + String(i + 1).padStart(2, '0'),
      text: stripVoiceTags(spoken || sayText) || sayText,
      say: sayText,
      voice: resolvedSpeaker,
      emotion: sh.emotion || '',
    });
  }

  let voiceWav = null;
  if (spokenRows.length) {
    await mkdir(voiceDir, { recursive: true });
    await mkdir(sharedTtsCacheDir, { recursive: true });
    const geminiRows = spokenRows.filter(r => r.voice.startsWith('gemini-'));
    const elevenRows = spokenRows.filter(r => r.voice.startsWith('eleven-'));
    const localRows = spokenRows.filter(r => !r.voice.startsWith('gemini-') && !r.voice.startsWith('eleven-'));
    const providerLabels = [
      geminiRows.length ? 'Gemini TTS' : '',
      elevenRows.length ? 'ElevenLabs v3' : '',
      localRows.length ? 'Local Clone' : '',
    ].filter(Boolean).join(' + ');
    const multiProvider = [geminiRows.length, elevenRows.length, localRows.length].filter(Boolean).length > 1;
    setStage(job, 'voice', 28, 'กำลังพากย์เสียงและจับเวลาจริงของแต่ละฉาก…', `สร้างเสียงพากย์ (${spokenRows.length} ฉาก · ${providerLabels})`);

    const linesFile = path.join(voiceDir, 'lines.json');
    const allTtsLines = spokenRows.map(l => ({
      id: l.id, text: l.text, say: l.say, voice: l.voice, ...(l.emotion ? { emotion: l.emotion } : {}),
    }));
    await atomicJson(linesFile, allTtsLines);

    let gFile = '';
    if (project.glossary?.length) {
      gFile = path.join(voiceDir, 'glossary.json');
      await atomicJson(gFile, project.glossary);
    }

    let doneLines = 0;
    const onTtsLine = line => {
      log(job, line);
      if (/^s\d+\s+\d+\.\d+/.test(line.trim())) {
        doneLines++;
        job.progress = 28 + Math.round(10 * (doneLines / Math.max(1, spokenRows.length)));
        job.statusText = `กำลังพากย์เสียงฉากที่ ${doneLines} จาก ${spokenRows.length}…`;
        if (job.projectId) emitJobEvent(job.projectId, { type: 'job', job: snapshot(job) }, false);
      }
    };

    const settings = (geminiRows.length || elevenRows.length) ? await readStudioSettings() : null;

    if (localRows.length) {
      const normalLocal = localRows.filter(l => !retakeSet.has(l.id));
      const retakeLocal = localRows.filter(l => retakeSet.has(l.id));
      if (normalLocal.length) {
        const localFile = (multiProvider || retakeLocal.length) ? path.join(voiceDir, 'lines-local.json') : linesFile;
        if (multiProvider || retakeLocal.length) {
          await atomicJson(localFile, normalLocal.map(l => ({
            id: l.id, text: l.text, say: l.say, voice: l.voice, ...(l.emotion ? { emotion: l.emotion } : {}),
          })));
        }
        const ttsArgs = ['core/tts/tts_clone.py', localFile, voiceDir, '--step', '32', '--cache-dir', sharedTtsCacheDir];
        if (gFile) ttsArgs.push('--glossary', gFile);
        await run(clonePython, ttsArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
        const dLocal = JSON.parse(await readFile(path.join(voiceDir, 'dur.json'), 'utf8'));
        for (const [id, sec] of Object.entries(dLocal)) durMap.set(id, Number(sec) || 0);
      }
      if (retakeLocal.length) {
        const retakeFile = path.join(voiceDir, 'lines-local-retake.json');
        const retakeCache = path.join(voiceDir, '.retake-cache-' + randomUUID().slice(0, 8));
        await atomicJson(retakeFile, retakeLocal.map(l => ({
          id: l.id, text: l.text, say: l.say, voice: l.voice, ...(l.emotion ? { emotion: l.emotion } : {}),
        })));
        try {
          const ttsArgs = ['core/tts/tts_clone.py', retakeFile, voiceDir, '--step', '32', '--cache-dir', retakeCache];
          if (gFile) ttsArgs.push('--glossary', gFile);
          await run(clonePython, ttsArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
          const dRt = JSON.parse(await readFile(path.join(voiceDir, 'dur.json'), 'utf8'));
          for (const [id, sec] of Object.entries(dRt)) durMap.set(id, Number(sec) || 0);
        } finally {
          await rm(retakeCache, { recursive: true, force: true }).catch(() => {});
        }
      }
    }

    if (geminiRows.length) {
      const gmKeys = geminiKeyList(settings);
      if (!gmKeys.length) {
        if (settings?.geminiFallbackLocal !== false) {
          const fbVoice = settings?.geminiFallbackVoice || 'clone-him';
          log(job, `ยังไม่ได้ใส่ Gemini API Key — สลับไปใช้เสียง Local (${fbVoice}) อัตโนมัติ`);
          const fbFile = path.join(voiceDir, 'lines-gemini-fallback.json');
          await atomicJson(fbFile, geminiRows.map(l => ({
            id: l.id, text: l.text, say: l.say, voice: fbVoice, ...(l.emotion ? { emotion: l.emotion } : {}),
          })));
          const fbArgs = ['core/tts/tts_clone.py', fbFile, voiceDir, '--step', '32', '--cache-dir', sharedTtsCacheDir];
          if (gFile) fbArgs.push('--glossary', gFile);
          await run(clonePython, fbArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
          const dFb = JSON.parse(await readFile(path.join(voiceDir, 'dur.json'), 'utf8'));
          for (const [id, sec] of Object.entries(dFb)) durMap.set(id, Number(sec) || 0);
        } else {
          throw new Error('เลือกใช้เสียง Google Gemini TTS แต่ยังไม่ได้ใส่ Gemini API Key ในหน้าตั้งค่าเสียงครับ');
        }
      } else {
        const stylePrompt = text(project.voiceStyle || settings.geminiStylePrompt || '', 500);
        const normalGm = geminiRows.filter(l => !retakeSet.has(l.id));
        const retakeGm = geminiRows.filter(l => retakeSet.has(l.id));
        let gmErr = null;
        try {
          await withGeminiKeysFile(voiceDir, settings, async keysFile => {
            if (normalGm.length) {
              const gmFile = (multiProvider || retakeGm.length) ? path.join(voiceDir, 'lines-gemini.json') : linesFile;
              if (multiProvider || retakeGm.length) {
                await atomicJson(gmFile, normalGm.map(l => ({
                  id: l.id, text: l.text, say: l.say, voice: l.voice,
                  ...(l.emotion ? { emotion: l.emotion } : {}),
                  ...(stylePrompt ? { stylePrompt } : {}),
                })));
              }
              const gmArgs = [
                'core/tts/tts_gemini.py', gmFile, voiceDir,
                '--api-keys-file', keysFile,
                '--model', settings.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL,
                '--cache-dir', sharedTtsCacheDir,
              ];
              if (stylePrompt) gmArgs.push('--style-prompt', stylePrompt);
              if (gFile) gmArgs.push('--glossary', gFile);
              await run(venvPython, gmArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
              const dN = await readFile(path.join(voiceDir, 'dur.json'), 'utf8').then(s => JSON.parse(s)).catch(() => ({}));
              for (const [id, sec] of Object.entries(dN)) if (Number(sec) > 0) durMap.set(id, Number(sec));
            }
            if (retakeGm.length) {
              const rtFile = path.join(voiceDir, 'lines-gemini-retake.json');
              await atomicJson(rtFile, retakeGm.map(l => ({
                id: l.id, text: l.text, say: l.say, voice: l.voice,
                ...(l.emotion ? { emotion: l.emotion } : {}),
                ...(stylePrompt ? { stylePrompt } : {}),
              })));
              const rtArgs = [
                'core/tts/tts_gemini.py', rtFile, voiceDir,
                '--api-keys-file', keysFile,
                '--model', settings.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL,
                '--cache-dir', sharedTtsCacheDir,
                '--no-cache',
              ];
              if (stylePrompt) rtArgs.push('--style-prompt', stylePrompt);
              if (gFile) rtArgs.push('--glossary', gFile);
              await run(venvPython, rtArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
            }
          });
        } catch (e) {
          if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
          gmErr = e;
        }
        const dGm = await readFile(path.join(voiceDir, 'dur.json'), 'utf8').then(s => JSON.parse(s)).catch(() => ({}));
        for (const [id, sec] of Object.entries(dGm)) {
          if (Number(sec) > 0) durMap.set(id, Number(sec));
        }
        const missingRows = geminiRows.filter(l => !(durMap.get(l.id) > 0));
        if (gmErr || missingRows.length) {
          const isQuota = /QUOTA_EXHAUSTED|429|quota|exited with code 42/i.test(String(gmErr?.message || ''));
          if (settings?.geminiFallbackLocal !== false && missingRows.length && (isQuota || gmErr)) {
            const fbVoice = settings?.geminiFallbackVoice || 'clone-him';
            const doneCount = geminiRows.length - missingRows.length;
            // UNIFORM VOICE GUARANTEE: NEVER mix Gemini for first half + Local Clone for second half!
            // Re-synthesize ALL geminiRows with the fallback local voice so 100% of the film has one seamless narrator voice.
            const uniformRows = geminiRows;
            const msg = doneCount > 0
              ? `Gemini TTS โควต้าเต็มกลางเรื่อง (${doneCount}/${geminiRows.length} ฉาก) — พากย์ใหม่ทั้ง ${uniformRows.length} ฉากด้วยเสียง Local (${fbVoice}) เพื่อให้เนื้อเสียงสม่ำเสมอทั้งคลิป…`
              : `Gemini TTS โควต้าเต็มทุกคีย์ — สลับไปพากย์ทั้งเรื่องด้วยเสียง Local (${fbVoice}) อัตโนมัติ…`;
            log(job, msg);
            setStage(job, 'voice', 22, msg, `uniform local fallback: ${fbVoice} (${uniformRows.length} shots)`);
            const fbFile = path.join(voiceDir, 'lines-gemini-fallback.json');
            await atomicJson(fbFile, uniformRows.map(l => ({
              id: l.id, text: l.text, say: l.say, voice: fbVoice, ...(l.emotion ? { emotion: l.emotion } : {}),
            })));
            const fbArgs = ['core/tts/tts_clone.py', fbFile, voiceDir, '--step', '32', '--cache-dir', sharedTtsCacheDir];
            if (gFile) fbArgs.push('--glossary', gFile);
            await run(clonePython, fbArgs, { job, timeout: 8 * 60000, onLine: onTtsLine });
            const dFb = await readFile(path.join(voiceDir, 'dur.json'), 'utf8').then(s => JSON.parse(s)).catch(() => ({}));
            for (const [id, sec] of Object.entries(dFb)) {
              if (Number(sec) > 0) durMap.set(id, Number(sec));
            }
          } else if (gmErr) {
            throw gmErr;
          }
        }
      }
    }

    if (elevenRows.length) {
      if (!settings?.elevenlabsApiKey) {
        throw new Error('เลือกใช้เสียง ElevenLabs v3 แต่ยังไม่ได้ใส่ API Key ในหน้าตั้งค่าเสียงครับ');
      }
      const elFile = multiProvider ? path.join(voiceDir, 'lines-eleven.json') : linesFile;
      if (multiProvider) {
        await atomicJson(elFile, elevenRows.map(l => ({
          id: l.id, text: l.text, say: l.say, voice: l.voice, ...(l.emotion ? { emotion: l.emotion } : {}),
        })));
      }
      const elArgs = [
        'core/tts/tts_elevenlabs.py', elFile, voiceDir,
        '--api-key', settings.elevenlabsApiKey,
        '--model', settings.elevenlabsModel || 'eleven_v3',
        '--cache-dir', sharedTtsCacheDir,
      ];
      if (gFile) elArgs.push('--glossary', gFile);
      await run(venvPython, elArgs, { job, timeout: 6 * 60000, onLine: onTtsLine });
      const dEl = JSON.parse(await readFile(path.join(voiceDir, 'dur.json'), 'utf8'));
      for (const [id, sec] of Object.entries(dEl)) durMap.set(id, Number(sec) || 0);
    }

    const asrRows = allTtsLines.filter(l => (durMap.get(l.id) || 0) > 0);
    if (asrRows.length) {
      const asrFile = path.join(voiceDir, 'lines-asr.json');
      await atomicJson(asrFile, asrRows);
      try {
        const asrLang = /ไทย|thai|th/i.test(project.language || 'ไทย') ? 'th' : 'auto';
        const asrRes = await run(venvPython, ['core/tts/asr_check.py', asrFile, voiceDir, '--lang', asrLang], {
          job, timeout: 120000,
        });
        if (asrRes.stdout) log(job, 'ASR QC: ' + asrRes.stdout.trim().split('\n').slice(-2).join(' | '));
      } catch (e) {
        if (job?.cancelled) throw new Error('ยกเลิกงานแล้ว');
        log(job, 'ข้ามตรวจคำ ASR อัตโนมัติ: ' + String(e.message || '').split('\n')[0]);
      }
    }
  }

  const pacing = pacingOf(project);
  const { outroHold, shotGap, leadIn } = pacing;
  let cursor = 0;
  const timelineShots = [];
  const syncedShots = [];

  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    const id = 's' + String(i + 1).padStart(2, '0');
    const isLast = i === shots.length - 1;
    const actualVoice = durMap.get(id) || 0;
    const plannedSec = Math.max(1.5, Number(sh.seconds) || 3.5);
    const tailPad = isLast ? outroHold : shotGap;

    let finalSec;
    if (lockToDuration !== null) {
      const prevSlot = (prevTimeline?.shots?.length === shots.length) ? Number(prevTimeline.shots[i]?.seconds) || 0 : 0;
      finalSec = prevSlot > 0 ? round2(prevSlot) : plannedSec;
    } else if (actualVoice > 0) {
      const minNeeded = round2(leadIn + actualVoice + tailPad);
      finalSec = round2(Math.max(minNeeded, Math.min(plannedSec, minNeeded + 1.8)));
    } else {
      finalSec = round2(Math.max(isLast ? 2.5 : 2.0, plannedSec));
    }

    const start = round2(cursor);
    const end = round2(cursor + finalSec);
    const maxSlot = Math.max(0.4, finalSec - leadIn - 0.1);
    const effectiveVoiceDur = actualVoice > 0 ? round2(lockToDuration !== null ? Math.min(actualVoice, maxSlot) : actualVoice) : 0;
    const voiceStart = actualVoice > 0 ? round2(start + leadIn) : null;
    const voiceEnd = actualVoice > 0 ? round2(voiceStart + effectiveVoiceDur) : null;

    timelineShots.push({
      index: i + 1,
      id,
      title: sh.title,
      start,
      end,
      seconds: finalSec,
      voiceStart,
      voiceEnd,
      voiceDuration: effectiveVoiceDur,
      rawVoiceDuration: round2(actualVoice),
      visual: sh.visual,
      voice: stripVoiceTags(sh.voice),
      speaker: sh.speaker || '',
      emotion: sh.emotion || '',
      camera: sh.camera || '',
      mood: sh.mood || '',
      scoreBeat: sh.scoreBeat || '',
      ambience: sh.ambience || '',
      foley: sh.foley,
      sfx: sh.sfx || '',
      visualType: sh.visualType || 'code',
      clipAsset: sh.clipAsset || '',
      clipAudioMode: sh.clipAudioMode || 'mute',
      docPreset: sh.docPreset || '',
      videoPrompt: sh.videoPrompt || '',
    });
    syncedShots.push({
      ...sh,
      seconds: finalSec,
      ...(effectiveVoiceDur > 0 ? { voiceDuration: effectiveVoiceDur } : {}),
    });
    cursor = end;
  }

  const totalDuration = lockToDuration !== null ? round2(lockToDuration) : round2(cursor);
  const timeline = { totalDuration, outroHold, shots: timelineShots };

  const wordsPath = path.join(voiceDir, 'words.json');
  const wordsData = await readFile(wordsPath, 'utf8').then(JSON.parse).catch(() => null);
  if (wordsData && typeof wordsData === 'object') {
    for (const sh of timeline.shots) {
      const rawList = wordsData[sh.id];
      if (Array.isArray(rawList) && rawList.length && Number.isFinite(sh.voiceStart)) {
        const mapped = rawList.map(w => {
          const word = Array.isArray(w) ? String(w[0] ?? '').trim() : String(w?.word ?? w?.w ?? '').trim();
          const relStart = Array.isArray(w) ? Number(w[1]) : Number(w?.start);
          const relEnd = Array.isArray(w) ? Number(w[2]) : Number(w?.end);
          if (!word || !Number.isFinite(relStart) || !Number.isFinite(relEnd)) return null;
          return {
            word,
            start: round2(sh.voiceStart + Math.max(0, relStart)),
            end: round2(sh.voiceStart + Math.max(relStart, relEnd)),
          };
        }).filter(Boolean);
        if (mapped.length) sh.words = mapped;
      }
    }
  }

  if (spokenRows.length) {
    const timelineFile = path.join(voiceDir, 'timeline.json');
    voiceWav = path.join(workDir, 'voice.wav');
    await atomicJson(timelineFile, timeline);
    const assembleCode = [
      'import json, os, sys, subprocess, tempfile, numpy as np, soundfile as sf, soxr',
      'from core.audio.sfx import SR, add, compress, limit',
      'meta = json.load(open(sys.argv[1], encoding="utf-8"))',
      'vdir, out_wav = sys.argv[2], sys.argv[3]',
      'total_n = max(1, int(round(meta["totalDuration"] * SR)))',
      'buf = np.zeros((total_n, 2), dtype=np.float32)',
      'use_pb = False',
      'try:',
      '    from pedalboard import Pedalboard, HighpassFilter, PeakFilter, Compressor, Limiter',
      '    board = Pedalboard([HighpassFilter(cutoff_frequency_hz=85.0), PeakFilter(cutoff_frequency_hz=280.0, gain_db=1.2, q=1.0), PeakFilter(cutoff_frequency_hz=3400.0, gain_db=1.8, q=1.2), Compressor(threshold_db=-18.0, ratio=2.8, attack_ms=8.0, release_ms=110.0), Limiter(threshold_db=-1.5)])',
      '    use_pb = True',
      'except Exception:',
      '    board = None',
      'def level_shot_rms(y, emotion=""):',
      '    peak = float(np.abs(y).max()) if len(y) else 0.0',
      '    if peak < 1e-4: return y',
      '    active = y[np.abs(y) >= peak * 0.08]',
      '    if len(active) < 64: active = y',
      '    rms = float(np.sqrt(np.mean(active * active)))',
      '    if rms < 1e-5: return y',
      '    emo = str(emotion or "").strip().lower()',
      '    # Target -18.5 dBFS RMS (~0.118), preserving natural acting contrast for whisper/shout',
      '    target = 0.079 if emo in ("whisper", "inner", "quietly", "กระซิบ") else (0.140 if emo in ("shout", "angry", "โกรธ") else 0.118)',
      '    max_g = 10.0 ** (8.0 / 20.0)  # clamp within +/- 8 dB',
      '    gain = max(1.0 / max_g, min(max_g, target / rms))',
      '    y = y * gain',
      '    pk = float(np.abs(y).max())',
      '    if pk > 0.94: y = y * (0.92 / pk)',
      '    return y.astype(np.float32)',
      'for item in meta["shots"]:',
      '    if not item.get("voiceDuration"):',
      '        continue',
      '    src = os.path.join(vdir, item["id"] + ".wav")',
      '    y, sr = sf.read(src, dtype="float32")',
      '    if y.ndim > 1: y = y.mean(1)',
      '    if sr != SR: y = soxr.resample(y, sr, SR, quality="HQ")',
      '    max_slot = max(0.35, float(item["end"]) - float(item["voiceStart"]) - 0.08)',
      '    cur_dur = len(y) / SR',
      '    if cur_dur > max_slot + 0.06:',
      '        # Cap atempo at 1.12x so narration NEVER sounds rushed or unnatural',
      '        ratio = min(1.12, cur_dur / max_slot)',
      '        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:',
      '            tmp_out = tf.name',
      '        try:',
      '            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-af", f"atempo={ratio:.4f}", "-ar", str(SR), "-ac", "1", tmp_out], check=True)',
      '            y, _ = sf.read(tmp_out, dtype="float32")',
      '        except Exception:',
      '            pass',
      '        finally:',
      '            try: os.remove(tmp_out)',
      '            except Exception: pass',
      '        max_n = int(round(max_slot * SR))',
      '        if len(y) > max_n:',
      '            fade = min(int(0.06 * SR), max_n)',
      '            y = y[:max_n].copy()',
      '            y[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)',
      '    # Per-shot RMS leveling BEFORE Pedalboard so every shot enters EQ/Compressor at identical loudness',
      '    y = level_shot_rms(y, item.get("emotion", ""))',
      '    if use_pb and board is not None:',
      '        y = board(y.reshape(1, -1), SR)[0]',
      '    else:',
      '        y = compress(y, thr=0.25, ratio=3.5)',
      '    # Smooth 8ms edge fades to prevent clicks between shots',
      '    fn = min(int(0.008 * SR), len(y) // 4)',
      '    if fn > 2:',
      '        y = y.copy()',
      '        y[:fn] *= np.linspace(0.0, 1.0, fn, dtype=np.float32)',
      '        y[-fn:] *= np.linspace(1.0, 0.0, fn, dtype=np.float32)',
      '    add(buf, y, float(item["voiceStart"]), gain=0.92, pan=0.0)',
      'out = np.column_stack([limit(buf[:, 0], 0.95), limit(buf[:, 1], 0.95)])',
      'sf.write(out_wav, out, SR)',
    ].join('\n');
    await run(venvPython, ['-c', assembleCode, timelineFile, voiceDir, voiceWav], { job, timeout: 180000 });
  }

  if (job.metrics) job.metrics.stages.voiceMs = Date.now() - tStart;
  return { timeline, syncedShots, voiceWav };
}
