/**
 * High-Level Studio Job Orchestrator (discuss, plan, split-chapter, produce, resume, chat, rerender).
 */
import { randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  allVoices, atomicJson, cleanCharacters, cleanGlossary, cleanOpenLoops, cleanShots, findStyle,
  isContinuitySeries, isSeriesType, makeEpisode, persist, problem, projectDir, ratios,
  readStudioSettings, shotsDuration, targetOf, text,
} from '../store.mjs';
import {
  makeAiCinemaArtPrompt, makeDiscussPrompt, makePlanPrompt, makeRepairPrompt, makeShotRevisePrompt,
  makeSplitChapterPrompt, makeVisualPrompt,
} from '../prompts.mjs';
import { getStyleDigest } from '../style-digest.mjs';
import { writeCinema25dIndex } from '../../core/render/build_cinema25d.mjs';
import { carryOverArt, checkCutoutArt, cutoutGenerationFailure, stageArtReference } from './generated-art.mjs';
import {
  active, cleanAssistantText, cleanDirectorReply, emitJobEvent, friendlyError,
  log, runAntigravity, setStage, shortId, snapshot, stop,
} from './runner.mjs';
import {
  estimateSpeechSeconds, PACING_PROFILES, pacingOf, prepareVoiceAndTimeline,
  round2, visualSignature, voiceSignature,
} from './voice.mjs';
import {
  checkSource, detectVendorLibs, hasCompleteOutput, persistSeriesCastRig,
  persistSeriesCharacterSheet, readSourceTextBundle, recoverMisplacedFile, runVisualQA,
  stageAssets, stagePreviousSource, stageSeriesCastRig, stageSeriesCharacterSheet,
  stageStyleEngine,
} from './qa.mjs';
import { renderAndMux } from './media.mjs';

const LEGACY_CHARACTERS_SCHEMA = {
  type: 'array',
  maxItems: 12,
  items: {
    type: 'object',
    required: ['name', 'role', 'appearance'],
    properties: {
      name: { type: 'string' },
      role: { type: 'string' },
      appearance: { type: 'string' },
      voiceNote: { type: 'string' },
    },
  },
};

const CONTINUITY_CHARACTERS_SCHEMA = {
  type: 'array',
  maxItems: 12,
  items: {
    type: 'object',
    required: ['name', 'role', 'appearance'],
    properties: {
      name: { type: 'string' },
      role: { type: 'string' },
      appearance: { type: 'string' },
      voice: { type: 'string' },
      voiceNote: { type: 'string' },
    },
  },
};

const GLOSSARY_SCHEMA = {
  type: 'array',
  maxItems: 25,
  items: {
    type: 'object',
    required: ['from', 'to'],
    properties: {
      from: { type: 'string' },
      to: { type: 'string' },
    },
  },
};

const OPEN_LOOPS_SCHEMA = {
  type: 'array',
  maxItems: 8,
  items: { type: 'string' },
};

export const PLAN_JSON_SCHEMA = {
  type: 'object',
  required: ['concept', 'summary', 'shots'],
  properties: {
    concept: { type: 'string' },
    summary: { type: 'string' },
    shots: {
      type: 'array',
      minItems: 1,
      maxItems: 48,
      items: {
        type: 'object',
        required: ['title', 'seconds', 'visual', 'voice'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          seconds: { type: 'number' },
          visual: { type: 'string' },
          voice: { type: 'string' },
          say: { type: 'string' },
          speaker: { type: 'string' },
          emotion: { type: 'string' },
          camera: { type: 'string' },
          mood: { type: 'string' },
          sfx: { type: 'string' },
          visualType: { type: 'string' },
          docPreset: { type: 'string' },
        },
      },
    },
  },
};

export const CONTINUITY_PLAN_JSON_SCHEMA = {
  type: 'object',
  required: ['concept', 'summary', 'shots'],
  properties: {
    concept: { type: 'string' },
    summary: { type: 'string' },
    episodeSummary: { type: 'string' },
    endingHook: { type: 'string' },
    openLoops: OPEN_LOOPS_SCHEMA,
    characters: CONTINUITY_CHARACTERS_SCHEMA,
    glossary: GLOSSARY_SCHEMA,
    shots: PLAN_JSON_SCHEMA.properties.shots,
  },
};

export const SPLIT_CHAPTER_SCHEMA = {
  type: 'object',
  required: ['summary', 'episodes'],
  properties: {
    premise: { type: 'string' },
    summary: { type: 'string' },
    characters: LEGACY_CHARACTERS_SCHEMA,
    glossary: GLOSSARY_SCHEMA,
    episodes: {
      type: 'array',
      minItems: 2,
      maxItems: 8,
      items: {
        type: 'object',
        required: ['title', 'summary', 'concept', 'shots'],
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          concept: { type: 'string' },
          shots: PLAN_JSON_SCHEMA.properties.shots,
        },
      },
    },
  },
};

export const CONTINUITY_SPLIT_CHAPTER_SCHEMA = {
  type: 'object',
  required: ['summary', 'episodes'],
  properties: {
    premise: { type: 'string' },
    summary: { type: 'string' },
    characters: CONTINUITY_CHARACTERS_SCHEMA,
    glossary: GLOSSARY_SCHEMA,
    episodes: {
      type: 'array',
      minItems: 2,
      maxItems: 8,
      items: {
        type: 'object',
        required: ['title', 'summary', 'concept', 'shots'],
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          concept: { type: 'string' },
          endingHook: { type: 'string' },
          openLoops: OPEN_LOOPS_SCHEMA,
          shots: PLAN_JSON_SCHEMA.properties.shots,
        },
      },
    },
  },
};

export function applySeriesMemoryUpdates(working, target, parsed) {
  if (!working || !parsed || typeof parsed !== 'object' || !isContinuitySeries(working)) return;
  if (target) {
    const nextSummary = text(parsed.episodeSummary, 2000) || text(parsed.concept, 2000) || text(parsed.summary, 2000);
    if (nextSummary) target.summary = nextSummary;
    if (typeof parsed.endingHook === 'string') {
      target.endingHook = text(parsed.endingHook, 500);
    }
    if (Array.isArray(parsed.openLoops)) {
      target.openLoops = cleanOpenLoops(parsed.openLoops);
    }
  }
  if (Array.isArray(parsed.characters) && parsed.characters.length) {
    const namedIncoming = parsed.characters.filter(c => typeof c?.name === 'string' && c.name.trim());
    if (namedIncoming.length) {
      if (!working.series || typeof working.series !== 'object') {
        working.series = { premise: '', characters: [] };
      }
      const existing = Array.isArray(working.series.characters) ? [...working.series.characters] : [];
      const byName = new Map(existing.map((c, idx) => [String(c.name || '').trim().toLowerCase(), idx]));
      for (const inc of cleanCharacters(namedIncoming)) {
        const key = inc.name.trim().toLowerCase();
        if (!key) continue;
        if (byName.has(key)) {
          const idx = byName.get(key);
          if (!existing[idx].voice && inc.voice) {
            existing[idx] = { ...existing[idx], voice: inc.voice };
          }
        } else if (existing.length < 20) {
          byName.set(key, existing.length);
          existing.push(inc);
        }
      }
      working.series.characters = existing;
    }
  }
  if (Array.isArray(parsed.glossary) && parsed.glossary.length) {
    working.glossary = cleanGlossary([...(working.glossary || []), ...parsed.glossary]);
  }
}

async function readGeneratedShots(dir, fallbackReply = '', pacing = PACING_PROFILES.balanced, prevShots = []) {
  const file = path.join(dir, 'shots.json');
  const empty = {
    shots: null, summary: '', concept: '', episodeSummary: '', endingHook: undefined,
    openLoops: undefined, characters: [], glossary: [],
  };
  let raw = null;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const match = fallbackReply.match(/```json\s*([\s\S]*?)```/i) || fallbackReply.match(/(\{[\s\S]*"shots"[\s\S]*\})/);
    if (match) {
      try { raw = JSON.parse(match[1]); } catch { raw = null; }
    }
  }
  if (!raw) return empty;
  const list = Array.isArray(raw) ? raw : raw?.shots;
  if (!Array.isArray(list) || !list.length) return empty;
  const prevById = new Map((prevShots || []).filter(p => p?.id).map(p => [p.id, p]));
  const normalized = list.map((s, idx) => {
    const est = estimateSpeechSeconds(s.say || s.voice, idx === list.length - 1, pacing);
    const sec = Math.max(2.0, Number(s.seconds) || 0, est);
    const prev = (s.id && prevById.get(s.id)) || (prevShots?.length === list.length ? prevShots[idx] : null);
    return {
      ...(prev ? {
        id: prev.id,
        visualType: prev.visualType,
        clipAsset: prev.clipAsset,
        clipAudioMode: prev.clipAudioMode,
        docPreset: prev.docPreset,
        videoPrompt: prev.videoPrompt,
        emotion: prev.emotion,
      } : {}),
      ...s,
      seconds: round2(sec),
    };
  });
  const shots = cleanShots(normalized);
  const summary = typeof raw?.summary === 'string' ? text(raw.summary, 600) : '';
  const concept = typeof raw?.concept === 'string' ? text(raw.concept, 800) : '';
  const episodeSummary = typeof raw?.episodeSummary === 'string' ? text(raw.episodeSummary, 2000) : '';
  const endingHook = typeof raw?.endingHook === 'string' ? text(raw.endingHook, 500) : undefined;
  const openLoops = Array.isArray(raw?.openLoops) ? cleanOpenLoops(raw.openLoops) : undefined;
  const characters = Array.isArray(raw?.characters)
    ? cleanCharacters(raw.characters.filter(c => typeof c?.name === 'string' && c.name.trim()))
    : [];
  const glossary = Array.isArray(raw?.glossary) ? cleanGlossary(raw.glossary) : [];
  return { shots, summary, concept, episodeSummary, endingHook, openLoops, characters, glossary };
}

async function pruneOldRuns(project) {
  const runsDir = path.join(projectDir(project.id), 'runs');
  const entries = await readdir(runsDir, { withFileTypes: true }).catch(() => []);
  const keep = new Set();
  const register = t => {
    if (t?.source?.job) keep.add(t.source.job);
    if (t?.output?.job) keep.add(t.output.job);
    if (t?.checkpoint?.jobId) keep.add(t.checkpoint.jobId);
  };
  register(project);
  for (const ep of project.episodes || []) register(ep);

  const dirs = [];
  for (const e of entries) {
    if (!e.isDirectory() || keep.has(e.name)) continue;
    const st = await stat(path.join(runsDir, e.name)).catch(() => null);
    if (st) dirs.push({ name: e.name, mtime: st.mtimeMs });
  }
  dirs.sort((a, b) => b.mtime - a.mtime);
  for (const old of dirs.slice(6)) {
    await rm(path.join(runsDir, old.name), { recursive: true, force: true }).catch(() => {});
  }
}

async function resolveVoiceDisplayLabel(voiceId) {
  const list = await allVoices().catch(() => []);
  return list.find(v => v.id === voiceId)?.label || voiceId;
}

async function perform(job, working, projectRef, episodeId, style, imageAllowed) {
  const target = targetOf(working, episodeId);
  const liveTarget = targetOf(projectRef, episodeId);
  const base = path.join(projectDir(working.id), 'runs');
  const dir = path.join(base, job.id);
  const sourcePath = path.join(dir, 'source');
  const outDir = path.join(dir, 'export');
  if (job.kind !== 'discuss') {
    await mkdir(sourcePath, { recursive: true });
  }

  // 0) SPLIT CHAPTER -> MULTI-EP SERIES
  if (job.kind === 'split-chapter') {
    if (!isSeriesType(working.type)) throw new Error('คำสั่งแยกนิยายเป็นหลาย EP ใช้ได้กับโปรไฟล์แบบซีรีส์รายตอนครับ');
    const isContinuity = isContinuitySeries(working);
    const tPlan = Date.now();
    setStage(job, 'planning', 24, 'กำลังอ่านนิยายทั้งบท แยกตอน (EP) ดึงตัวละคร และวางสตอรีบอร์ดทุกตอน…', 'split-chapter -> multi-EP');
    const { digest: styleDigest } = await getStyleDigest(style, 'plan');
    const schemaPath = path.join(sourcePath, '.split-schema.json');
    await atomicJson(schemaPath, isContinuity ? CONTINUITY_SPLIT_CHAPTER_SCHEMA : SPLIT_CHAPTER_SCHEMA);
    const started = Date.now();
    const reply = await runAntigravity(job, working, sourcePath, makeSplitChapterPrompt(working, target, style, sourcePath, { styleDigest }), {
      timeoutMs: 8 * 60000, stallMs: 0, role: 'plan', expectedFile: 'chapter-plan.json', jsonSchemaPath: schemaPath, checkComplete: hasCompleteOutput,
    });
    job.metrics.stages.planMs = Date.now() - tPlan;
    await rm(schemaPath, { force: true }).catch(() => {});
    await recoverMisplacedFile(working, sourcePath, 'chapter-plan.json', started);
    setStage(job, 'finishing', 86, 'กำลังสร้างตอนย่อย อัปเดตตัวละคร และพจนานุกรมคำอ่าน…', 'อ่านผลลัพธ์ chapter-plan.json');

    let raw = null;
    try { raw = JSON.parse(await readFile(path.join(sourcePath, 'chapter-plan.json'), 'utf8')); }
    catch {
      const m = reply.match(/```json\s*([\s\S]*?)```/i) || reply.match(/(\{[\s\S]*"episodes"[\s\S]*\})/);
      if (m) { try { raw = JSON.parse(m[1]); } catch { raw = null; } }
    }
    if (!raw || !Array.isArray(raw.episodes) || !raw.episodes.length) {
      throw new Error('ระบบยังแยกตอนนิยายไม่สำเร็จ กรุณาลองส่งอีกครั้งครับ');
    }

    if (raw.premise && !working.series.premise) working.series.premise = text(raw.premise, 4000);
    if (isContinuity) {
      applySeriesMemoryUpdates(working, null, { characters: raw.characters, glossary: raw.glossary });
    } else {
      if (Array.isArray(raw.characters) && raw.characters.length) {
        const existing = working.series.characters || [];
        const seenNames = new Set(existing.map(c => c.name.trim().toLowerCase()));
        const incoming = cleanCharacters(raw.characters).filter(c => !seenNames.has(c.name.trim().toLowerCase()));
        working.series.characters = [...existing, ...incoming].slice(0, 20);
      }
      if (Array.isArray(raw.glossary) && raw.glossary.length) {
        working.glossary = cleanGlossary([...(working.glossary || []), ...raw.glossary]);
      }
    }

    let nextNum = working.episodes.reduce((m, e) => Math.max(m, Number(e.number) || 0), 0);
    const createdTitles = [];
    let firstTargetId = isContinuity ? '' : target.id;
    const pacing = pacingOf(working);

    if (isContinuity) {
      const canReuseActive = !target.shots?.length && !target.output && (Number(target.number) || 0) >= nextNum;
      let reusedActive = false;

      raw.episodes.slice(0, 8).forEach(epData => {
        const rawShots = Array.isArray(epData?.shots) ? epData.shots : [];
        if (!rawShots.length) return;
        let normShots;
        try {
          normShots = cleanShots(rawShots.map((s, sIdx, arr) => {
            const est = estimateSpeechSeconds(s.say || s.voice, sIdx === arr.length - 1, pacing);
            return { ...s, seconds: round2(Math.max(2.0, Number(s.seconds) || 0, est)) };
          }));
        } catch {
          const capped = rawShots.map((s, sIdx, arr) => {
            const est = estimateSpeechSeconds(s.say || s.voice, sIdx === arr.length - 1, pacing);
            return { ...s, seconds: Math.min(25, round2(Math.max(2.0, Number(s.seconds) || 0, est))) };
          }).slice(0, 24);
          normShots = cleanShots(capped);
        }
        if (!normShots.length) return;
        const epSummary = text(epData.summary, 2000);
        const epConcept = text(epData.concept, 800);
        const epEndingHook = typeof epData.endingHook === 'string' ? text(epData.endingHook, 500) : undefined;
        const epOpenLoops = Array.isArray(epData.openLoops) ? cleanOpenLoops(epData.openLoops) : undefined;
        const estDur = round2(normShots.reduce((sum, s) => sum + s.seconds, 0));

        if (!reusedActive && canReuseActive) {
          reusedActive = true;
          const epTitle = text(epData.title, 100) || ('ตอนที่ ' + target.number);
          target.title = epTitle;
          target.summary = epSummary;
          if (epEndingHook !== undefined) target.endingHook = epEndingHook;
          if (epOpenLoops !== undefined) target.openLoops = epOpenLoops;
          target.treatment = epConcept;
          target.shots = normShots;
          target.checkpoint = null;
          target.updatedAt = new Date().toISOString();
          if (!firstTargetId) firstTargetId = target.id;
          createdTitles.push(`EP ${String(target.number).padStart(2, '0')} ${epTitle} (${normShots.length} ฉาก · ~${estDur.toFixed(0)} วิ)`);
        } else if (working.episodes.length < 50) {
          nextNum++;
          const epTitle = text(epData.title, 100) || ('ตอนที่ ' + nextNum);
          const ep = makeEpisode(nextNum, {
            title: epTitle,
            summary: epSummary,
            endingHook: epEndingHook || '',
            openLoops: epOpenLoops || [],
            treatment: epConcept,
            durationMode: 'auto',
            shots: normShots,
          });
          working.episodes.push(ep);
          if (!firstTargetId) firstTargetId = ep.id;
          createdTitles.push(`EP ${String(ep.number).padStart(2, '0')} ${epTitle} (${normShots.length} ฉาก · ~${estDur.toFixed(0)} วิ)`);
        }
      });
    } else {
      const canReuseActive = !target.shots?.length && !target.output;

      raw.episodes.slice(0, 8).forEach((epData, idx) => {
        const rawShots = Array.isArray(epData?.shots) ? epData.shots : [];
        if (!rawShots.length) return;
        let normShots;
        try {
          normShots = cleanShots(rawShots.map((s, sIdx, arr) => {
            const est = estimateSpeechSeconds(s.say || s.voice, sIdx === arr.length - 1, pacing);
            return { ...s, seconds: round2(Math.max(2.0, Number(s.seconds) || 0, est)) };
          }));
        } catch {
          const capped = rawShots.map((s, sIdx, arr) => {
            const est = estimateSpeechSeconds(s.say || s.voice, sIdx === arr.length - 1, pacing);
            return { ...s, seconds: Math.min(25, round2(Math.max(2.0, Number(s.seconds) || 0, est))) };
          }).slice(0, 24);
          normShots = cleanShots(capped);
        }
        if (!normShots.length) return;
        const epTitle = text(epData.title, 100) || ('ตอนที่ ' + (nextNum + 1));
        const epSummary = text(epData.summary, 2000);
        const epConcept = text(epData.concept, 800);
        const estDur = round2(normShots.reduce((sum, s) => sum + s.seconds, 0));

        if (idx === 0 && canReuseActive) {
          target.title = epTitle;
          target.summary = epSummary;
          target.treatment = epConcept;
          target.shots = normShots;
          target.checkpoint = null;
          target.updatedAt = new Date().toISOString();
          firstTargetId = target.id;
          createdTitles.push(`EP ${String(target.number).padStart(2, '0')} ${epTitle} (${normShots.length} ฉาก · ~${estDur.toFixed(0)} วิ)`);
        } else if (working.episodes.length < 50) {
          nextNum++;
          const ep = makeEpisode(nextNum, {
            title: epTitle,
            summary: epSummary,
            treatment: epConcept,
            durationMode: 'auto',
            shots: normShots,
          });
          working.episodes.push(ep);
          if (idx === 0) firstTargetId = ep.id;
          createdTitles.push(`EP ${String(ep.number).padStart(2, '0')} ${epTitle} (${normShots.length} ฉาก · ~${estDur.toFixed(0)} วิ)`);
        }
      });
    }
    if (!createdTitles.length) {
      throw new Error('ระบบยังแยกตอนนิยายไม่สำเร็จ กรุณาลองส่งอีกครั้งครับ');
    }

    working.activeEpisodeId = firstTargetId || target.id;
    const firstEp = targetOf(working, firstTargetId);
    const charCount = (working.series.characters || []).length;
    const glossCount = (working.glossary || []).length;
    const msgText = `${cleanAssistantText(raw.summary || 'แยกนิยายเป็นซีรีส์รายตอนเสร็จแล้ว')} — สร้างครบ ${createdTitles.length} ตอน:\n• ${createdTitles.join('\n• ')}\nอัปเดตตัวละครใน Cast Bible (${charCount} ตัว) และพจนานุกรมคำอ่าน (${glossCount} คำ) แล้ว เลือกแต่ละ EP ด้านบนเพื่อตรวจสตอรีบอร์ดและกด "สร้างวิดีโอ" ได้เลยครับ`;
    const replyEntry = {
      id: randomUUID(), role: 'assistant', kind: 'plan', text: msgText, jobId: job.id, at: new Date().toISOString(),
    };
    firstEp.messages = [...(firstEp.messages || []), replyEntry].slice(-60);
    if (firstEp.id !== target.id) {
      target.messages = [...(target.messages || []), { ...replyEntry, id: randomUUID() }].slice(-60);
    }
    return;
  }

  // 0a) DISCUSS ONLY
  if (job.kind === 'discuss') {
    const tDiscuss = Date.now();
    setStage(job, 'planning', 35, 'ผู้กำกับ AI กำลังอ่านไอเดียและตอบกลับ…', 'Director conversational reply');
    const { digest: styleDigest } = await getStyleDigest(style, 'plan');
    const reply = await runAntigravity(job, working, projectDir(working.id), makeDiscussPrompt(working, target, style, { styleDigest }), {
      timeoutMs: 4 * 60000, stallMs: 0, role: 'discuss', expectedFile: '',
    });
    job.metrics.stages.discussMs = Date.now() - tDiscuss;
    const cleanReply = cleanDirectorReply(reply) || 'ได้เลยครับ ลองบอกแนวที่อยากได้เพิ่ม หรือกดปุ่มยืนยันเพื่อส่งไปวางสตอรีบอร์ดได้เลยครับ';
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'assistant', kind: 'discuss', text: cleanReply, jobId: job.id, at: new Date().toISOString(),
    }].slice(-60);
    target.updatedAt = new Date().toISOString();
    return;
  }

  // 1) PLAN ONLY
  if (job.kind === 'plan') {
    const isContinuity = isContinuitySeries(working);
    const tPlan = Date.now();
    setStage(job, 'planning', 30, 'กำลังวางโครงเรื่อง แบ่งฉาก และกะจังหวะความยาวให้พอดี…', 'เริ่มวางสตอรีบอร์ดสไตล์ ' + style.name);
    const { digest: styleDigest } = await getStyleDigest(style, 'plan');
    const schemaPath = path.join(sourcePath, '.plan-schema.json');
    await atomicJson(schemaPath, isContinuity ? CONTINUITY_PLAN_JSON_SCHEMA : PLAN_JSON_SCHEMA);
    const started = Date.now();
    const reply = await runAntigravity(job, working, sourcePath, makePlanPrompt(working, target, style, sourcePath, { styleDigest }), {
      timeoutMs: 6 * 60000, stallMs: 0, role: 'plan', expectedFile: 'shots.json', jsonSchemaPath: schemaPath, checkComplete: hasCompleteOutput,
    });
    job.metrics.stages.planMs = Date.now() - tPlan;
    await rm(schemaPath, { force: true }).catch(() => {});
    await recoverMisplacedFile(working, sourcePath, 'shots.json', started);
    setStage(job, 'finishing', 88, 'กำลังจัดวางสตอรีบอร์ดลงหน้าจอ…', 'อ่านผลลัพธ์ shots.json');
    const planned = await readGeneratedShots(sourcePath, reply, pacingOf(working), target.shots);
    if (!planned.shots?.length) {
      throw new Error('ระบบยังวางสตอรีบอร์ดไม่สำเร็จ กรุณาลองอธิบายไอเดียเพิ่มเติมแล้วกดส่งอีกครั้ง');
    }
    target.shots = planned.shots;
    if (planned.concept) target.treatment = planned.concept;
    if (isContinuity) {
      applySeriesMemoryUpdates(working, target, planned);
    } else if (working.type === 'series' && !target.summary && planned.concept) {
      target.summary = planned.concept;
    }
    target.checkpoint = null;
    const totalEst = shotsDuration(target);
    const summaryLine = planned.summary
      ? `${cleanAssistantText(planned.summary)} (${planned.shots.length} ฉาก · ประมาณ ${totalEst.toFixed(1)} วินาที) — ปรับแก้ในบล็อกสตอรีบอร์ดด้านซ้ายหรือพิมพ์สั่งเพิ่มได้ เมื่อพร้อมกดปุ่ม "สร้างวิดีโอ" ได้เลยครับ`
      : `วางสตอรีบอร์ดเสร็จแล้ว ${planned.shots.length} ฉาก (ประมาณ ${totalEst.toFixed(1)} วินาที) — ตรวจสอบและปรับแก้ในบล็อกสตอรีบอร์ดด้านซ้าย หรือกด "สร้างวิดีโอ" ได้เลยครับ`;
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'assistant', kind: 'plan', text: summaryLine, jobId: job.id, at: new Date().toISOString(),
    }].slice(-60);
    target.updatedAt = new Date().toISOString();
    return;
  }

  // 2a) SURGICAL SINGLE-SHOT VISUAL RE-ROLL (keeps voice checkpoint, edits ONLY 1 shot)
  if (job.kind === 'revise-shot') {
    const shotIdx = Number(job.shotIndex);
    if (!Number.isInteger(shotIdx) || shotIdx < 0 || shotIdx >= (target.shots || []).length) {
      throw new Error('ไม่พบหมายเลขฉากที่ต้องการแก้ไข');
    }
    const prevSourceJob = target.source?.job || target.output?.job || null;
    if (!prevSourceJob) throw new Error('ยังไม่มีฉากภาพเดิมสำหรับแก้ไขรายช็อต กรุณากดสร้างวิดีโอก่อน');
    const prevSourceDir = path.join(base, prevSourceJob, 'source');
    const prevOutDir = path.join(base, target.output?.job || prevSourceJob, 'export');
    await mkdir(outDir, { recursive: true });
    await cp(prevSourceDir, sourcePath, { recursive: true });

    let timeline = await readFile(path.join(sourcePath, 'timeline.json'), 'utf8').then(JSON.parse).catch(() => null);
    let voiceWav = null;
    const prevVoiceWav = path.join(prevOutDir, 'voice.wav');
    if (timeline && await lstat(prevVoiceWav).then(s => s.isFile()).catch(() => false)) {
      voiceWav = prevVoiceWav;
      setStage(job, 'voice', 28, 'ใช้เสียงพากย์เดิมจากรอบก่อน (ข้ามการพากย์ใหม่)…', 'revise-shot: reuse voice.wav + timeline.json');
    } else {
      const res = await prepareVoiceAndTimeline(job, working, target.shots || [], outDir);
      timeline = res.timeline;
      voiceWav = res.voiceWav;
      await atomicJson(path.join(sourcePath, 'timeline.json'), timeline);
    }

    const tVisual = Date.now();
    const { files: editableFiles } = await readSourceTextBundle(sourcePath);
    setStage(job, 'agent', 44, `กำลังซ่อมภาพเฉพาะฉากที่ ${shotIdx + 1} ตามหมายเหตุ…`, `surgical revise-shot #${shotIdx + 1}`);
    const revReply = await runAntigravity(
      job, working, sourcePath,
      makeShotRevisePrompt(working, target, style, sourcePath, timeline, shotIdx, job.shotNote || '', editableFiles),
      { timeoutMs: 7 * 60000, stallMs: 0, role: 'repair', expectedFile: 'index.html', checkComplete: hasCompleteOutput }
    );
    if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
    await checkSource(sourcePath);
    if (style.artContract === 'cutout') await checkCutoutArt(sourcePath, timeline.shots.length);

    const size = ratios[working.ratio][working.quality];
    let qa = await runVisualQA(job, sourcePath, outDir, timeline, size);
    if (qa.issues.length && !job.cancelled) {
      log(job, 'QA พบข้อบกพร่องหลังแก้ฉาก — ซ่อมอัตโนมัติ: ' + qa.issues.join(' | '));
      const { files: postEditFiles } = await readSourceTextBundle(sourcePath);
      await runAntigravity(
        job, working, sourcePath,
        makeRepairPrompt(path.join(sourcePath, 'index.html'), timeline, qa.issues, postEditFiles),
        { timeoutMs: 5 * 60000, stallMs: 0, role: 'repair', expectedFile: 'index.html', checkComplete: hasCompleteOutput }
      ).catch(() => {});
      if (style.artContract === 'cutout') await checkCutoutArt(sourcePath, timeline.shots.length);
      qa = await runVisualQA(job, sourcePath, outDir, timeline, size);
    }
    job.qa = { passed: qa.issues.length === 0, issues: qa.issues, stills: qa.stills };
    job.metrics.stages.visualMs = Date.now() - tVisual;
    target.source = { job: job.id, revision: working.revision };
    target.output = await renderAndMux(job, working, target, style, sourcePath, outDir, voiceWav, timeline, {
      preflightDur: qa.dur || timeline.totalDuration || 0,
      preflightEventsFile: qa.eventsFile || '',
    });
    const noteSummary = cleanAssistantText(revReply).slice(0, 260) || `แก้ไขภาพเฉพาะฉากที่ ${shotIdx + 1} และเรนเดอร์ใหม่เรียบร้อยแล้ว`;
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'assistant', text: `${noteSummary} (${target.output.duration.toFixed(1)} วินาที)`,
      jobId: job.id, at: new Date().toISOString(),
    }].slice(-60);
    target.updatedAt = new Date().toISOString();
    return;
  }

  // 2b) SINGLE-SHOT VOICE RE-TAKE (bypasses cache for ONLY 1 shot; fast re-muxes if duration stays within 0.35s)
  if (job.kind === 'retake-voice') {
    const shotIdx = Number(job.shotIndex);
    if (!Number.isInteger(shotIdx) || shotIdx < 0 || shotIdx >= (target.shots || []).length) {
      throw new Error('ไม่พบหมายเลขฉากที่ต้องการอัดเสียงใหม่');
    }
    const prevSourceJob = target.source?.job || target.output?.job || null;
    if (!prevSourceJob) throw new Error('ยังไม่มีวิดีโอเดิมสำหรับอัดเสียงซ้ำรายช็อต กรุณากดสร้างวิดีโอก่อน');
    const prevSourceDir = path.join(base, prevSourceJob, 'source');
    const prevOutDir = path.join(base, target.output?.job || prevSourceJob, 'export');
    const prevTimeline = await readFile(path.join(prevSourceDir, 'timeline.json'), 'utf8').then(JSON.parse).catch(() => null);
    const shotId = 's' + String(shotIdx + 1).padStart(2, '0');
    await mkdir(outDir, { recursive: true });

    setStage(job, 'voice', 22, `กำลังอัดเสียงพากย์ฉากที่ ${shotIdx + 1} ใหม่ (ฉากอื่นใช้เสียงเดิมทั้งหมด)…`, `retake-voice: ${shotId}`);
    const { timeline, syncedShots, voiceWav } = await prepareVoiceAndTimeline(job, working, target.shots || [], outDir, {
      forceRetakeIds: new Set([shotId]),
      prevTimeline,
    });
    target.shots = syncedShots;

    const prevDur = Number(prevTimeline?.totalDuration) || Number(target.output?.duration) || 0;
    const prevShotDur = Number(prevTimeline?.shots?.[shotIdx]?.seconds) || 0;
    const newShotDur = Number(timeline?.shots?.[shotIdx]?.seconds) || 0;
    const shift = Math.max(Math.abs(timeline.totalDuration - prevDur), Math.abs(newShotDur - prevShotDur));
    const prevPicture = path.join(prevOutDir, 'picture.mp4');
    const hasPrevPicture = await lstat(prevPicture).then(s => s.isFile() && s.size > 10000).catch(() => false);
    const isHybrid = (timeline.shots || []).some(s => (s.visualType || 'code') !== 'code');
    const canFastRemux = hasPrevPicture && !isHybrid && shift <= 0.35 && prevTimeline?.shots?.length === timeline.shots.length;

    await cp(prevSourceDir, sourcePath, { recursive: true });
    await atomicJson(path.join(sourcePath, 'timeline.json'), timeline);
    const prevStillsDir = path.join(prevOutDir, 'stills');
    if (await lstat(prevStillsDir).then(s => s.isDirectory()).catch(() => false)) {
      await cp(prevStillsDir, path.join(outDir, 'stills'), { recursive: true }).catch(() => {});
    }
    target.source = { job: job.id, revision: working.revision };
    target.output = await renderAndMux(job, working, target, style, sourcePath, outDir, voiceWav, timeline, {
      preflightDur: canFastRemux ? prevDur : (timeline.totalDuration || 0),
      reusePicturePath: canFastRemux ? prevPicture : '',
    });
    const modeNote = canFastRemux ? 'ประกอบเสียงเข้าภาพเดิมทันที (Fast Re-mux)' : 'เรนเดอร์ภาพใหม่ให้ตรงจังหวะเสียงใหม่ (ไม่เรียก AI)';
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'assistant', text: `อัดเสียงพากย์ฉากที่ ${shotIdx + 1} ใหม่แล้ว — ${modeNote} (${target.output.duration.toFixed(1)} วินาที)`,
      jobId: job.id, at: new Date().toISOString(),
    }].slice(-60);
    target.updatedAt = new Date().toISOString();
    return;
  }

  // 2) RERENDER ONLY
  if (job.kind === 'rerender') {
    const prevSourceJob = target.source?.job || null;
    if (!prevSourceJob) throw new Error('ยังไม่มีวิดีโอเดิมสำหรับเรนเดอร์ซ้ำ กรุณากดสร้างวิดีโอก่อน');
    const prevSourceDir = path.join(base, prevSourceJob, 'source');
    const hasCodeShots = (target.shots || []).some(s => (s.visualType || 'code') === 'code');
    if (target.source?.hybridOnly && hasCodeShots) {
      throw new Error('รอบก่อนเป็นโหมด Hybrid ล้วน (ไม่มีโค้ด Lemo) กรุณากด "สร้างวิดีโอใหม่ตามสตอรีบอร์ด" แทนครับ');
    }
    await mkdir(outDir, { recursive: true });
    const prevTimeline = await readFile(path.join(prevSourceDir, 'timeline.json'), 'utf8').then(JSON.parse).catch(() => null);
    const prevArtDir = path.join(prevSourceDir, 'art');
    const isAiCinemaSource = await lstat(prevArtDir).then(s => s.isDirectory()).catch(() => false);
    const lockDur = (hasCodeShots && !target.source?.hybridOnly && !isAiCinemaSource)
      ? (prevTimeline?.totalDuration || target.output?.duration || shotsDuration(target) || 20)
      : null;
    const { timeline, syncedShots, voiceWav } = await prepareVoiceAndTimeline(job, working, target.shots || [], outDir, { lockToDuration: lockDur, prevTimeline });
    if (lockDur === null && syncedShots?.length) {
      target.shots = syncedShots;
    }

    let rerenderSourceDir = prevSourceDir;
    if (hasCodeShots && !target.source?.hybridOnly) {
      await cp(prevSourceDir, sourcePath, { recursive: true });
      await atomicJson(path.join(sourcePath, 'timeline.json'), timeline);
      if (isAiCinemaSource) {
        const artEntries = (await readdir(path.join(sourcePath, 'art')).catch(() => []))
          .filter(f => /^shot_\d+\.(png|jpg|jpeg|webp)$/i.test(f))
          .sort()
          .map(f => './art/' + f);
        if (artEntries.length) {
          const mapped = (timeline.shots || []).map((_, idx) => artEntries[idx] || artEntries[artEntries.length - 1]);
          await writeCinema25dIndex(sourcePath, {
            timeline,
            shots: syncedShots || target.shots || [],
            artFiles: mapped,
            title: working.title,
            ratio: working.ratio,
            captions: working.captions,
            captionStyle: working.captionStyle,
            lookPreset: working.lookPreset,
          });
        }
      }
      rerenderSourceDir = sourcePath;
      target.source = { job: job.id, revision: working.revision };
    }

    const prevStillsDir = path.join(base, target.output?.job || prevSourceJob, 'export', 'stills');
    if (await lstat(prevStillsDir).then(s => s.isDirectory()).catch(() => false)) {
      await cp(prevStillsDir, path.join(outDir, 'stills'), { recursive: true }).catch(() => {});
    }

    target.output = await renderAndMux(job, working, target, style, rerenderSourceDir, outDir, voiceWav, timeline, {
      preflightDur: lockDur || timeline.totalDuration || 0,
    });
    const voiceLabel = await resolveVoiceDisplayLabel(working.voice);
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'assistant', text: `อัปเดตวิดีโอใหม่เรียบร้อยแล้ว (${target.output.duration.toFixed(1)} วินาที · ${voiceLabel})`,
      jobId: job.id, at: new Date().toISOString(),
    }].slice(-60);
    target.updatedAt = new Date().toISOString();
    return;
  }

  // 3) PRODUCE / RESUME / CHAT (One-shot)
  let assistantReply = '';
  if (job.kind === 'chat') {
    const isContinuity = isContinuitySeries(working);
    const tPlan = Date.now();
    setStage(job, 'planning', 14, 'กำลังวางโครงเรื่อง แบ่งฉาก และกะความยาวให้ลงตัว…', 'วางแผนสตอรีบอร์ดอัตโนมัติ');
    const { digest: styleDigest } = await getStyleDigest(style, 'plan');
    const schemaPath = path.join(sourcePath, '.plan-schema.json');
    await atomicJson(schemaPath, isContinuity ? CONTINUITY_PLAN_JSON_SCHEMA : PLAN_JSON_SCHEMA);
    const planStarted = Date.now();
    const planReply = await runAntigravity(job, working, sourcePath, makePlanPrompt(working, target, style, sourcePath, { styleDigest }), {
      timeoutMs: 6 * 60000, stallMs: 0, role: 'plan', expectedFile: 'shots.json', jsonSchemaPath: schemaPath, checkComplete: hasCompleteOutput,
    });
    job.metrics.stages.planMs = Date.now() - tPlan;
    await rm(schemaPath, { force: true }).catch(() => {});
    await recoverMisplacedFile(working, sourcePath, 'shots.json', planStarted);
    const planned = await readGeneratedShots(sourcePath, planReply, pacingOf(working), target.shots);
    if (!planned.shots?.length) {
      throw new Error('ไม่สามารถวางโครงเรื่องจากข้อความนี้ได้ กรุณาลองอธิบายเพิ่มเติมอีกครั้ง');
    }
    target.shots = planned.shots;
    if (planned.concept) target.treatment = planned.concept;
    if (isContinuity) {
      applySeriesMemoryUpdates(working, target, planned);
    } else if (working.type === 'series' && !target.summary && planned.concept) {
      target.summary = planned.concept;
    }
  } else if (!target.shots?.length) {
    throw new Error('ยังไม่มีฉากในสตอรีบอร์ด กรุณาวางสตอรีบอร์ดหรือเพิ่มอย่างน้อย 1 ฉากก่อนสร้างวิดีโอ');
  }

  // Step B: VOICE FIRST (or Checkpoint reuse)
  await mkdir(outDir, { recursive: true });
  const studioSettings = await readStudioSettings().catch(() => null);
  const sig = voiceSignature(working, target.shots, studioSettings);
  const visSig = visualSignature(working, target.shots);
  const cpData = target.checkpoint;
  let timeline, syncedShots, voiceWav;
  const canReuseVoice = cpData && cpData.voiceSig === sig && cpData.timeline &&
    (!cpData.voiceWav || await lstat(cpData.voiceWav).then(s => s.isFile()).catch(() => false));

  if (canReuseVoice) {
    setStage(job, 'voice', 38, 'ใช้เสียงพากย์ที่บันทึกไว้แล้วจากรอบก่อน (ข้ามขั้นตอนพากย์ซ้ำ)…', 'checkpoint hit: reuse voice.wav + timeline.json');
    timeline = cpData.timeline;
    syncedShots = cpData.syncedShots || target.shots;
    voiceWav = cpData.voiceWav || null;
  } else {
    const res = await prepareVoiceAndTimeline(job, working, target.shots, outDir);
    timeline = res.timeline;
    syncedShots = res.syncedShots;
    voiceWav = res.voiceWav;
    target.shots = syncedShots;
    const ck = {
      jobId: job.id, stage: 'voice_done', voiceSig: sig, visualSig: visSig, voiceWav: voiceWav || '',
      timeline, syncedShots, updatedAt: new Date().toISOString(),
    };
    target.checkpoint = ck;
    liveTarget.shots = syncedShots;
    if (target.treatment) liveTarget.treatment = target.treatment;
    if (isContinuitySeries(working)) {
      if (target.summary) liveTarget.summary = target.summary;
      liveTarget.endingHook = target.endingHook || '';
      if (Array.isArray(target.openLoops)) liveTarget.openLoops = target.openLoops;
      projectRef.series = structuredClone(working.series);
      projectRef.glossary = structuredClone(working.glossary || []);
    } else if (working.type === 'series' && target.summary) {
      liveTarget.summary = target.summary;
    }
    liveTarget.checkpoint = ck;
    projectRef.revision++;
    await persist(projectRef).catch(() => {});
  }

  await atomicJson(path.join(sourcePath, 'timeline.json'), timeline);
  await atomicJson(path.join(sourcePath, 'shots.json'), { summary: target.treatment || '', shots: syncedShots });

  // Step C: VISUAL BUILD + Single-Browser QA
  const cutoutArt = style.artContract === 'cutout';
  if (cutoutArt && !imageAllowed) throw new Error('สไตล์นี้ต้องใช้ Image Generator เพื่อสร้างภาพตัวละครและฉากแยกชั้น');
  const needsCodeBuild = cutoutArt || !syncedShots.length || syncedShots.some(s => (s.visualType || 'code') === 'code');
  const canReuseVisual = !cutoutArt && needsCodeBuild && job.kind === 'resume' && cpData?.stage === 'visual_done' &&
    cpData.voiceSig === sig && cpData.visualSig === visSig && cpData.sourceJob &&
    await lstat(path.join(base, cpData.sourceJob, 'source', 'index.html')).then(s => s.isFile()).catch(() => false);

  let renderSourceDir = sourcePath;
  let preflightDur = 0;
  let preflightEventsFile = '';

  if (!needsCodeBuild) {
    setStage(job, 'agent', 60, 'ข้ามการเขียนโค้ด Lemo (ทุกฉากเป็นโหมด Hybrid: Flow / Doc / ภาพนิ่ง) — พร้อมประกอบวิดีโอทันที!', 'hybrid fast-path: 0 code shots');
    target.source = { job: job.id, revision: working.revision, hybridOnly: true };
  } else if (canReuseVisual) {
    setStage(job, 'agent', 60, 'ใช้โค้ดฉากภาพที่สร้างไว้แล้ว ดำเนินการเรนเดอร์ต่อทันที…', 'checkpoint hit: reuse visual source ' + cpData.sourceJob);
    renderSourceDir = path.join(base, cpData.sourceJob, 'source');
    target.source = { job: cpData.sourceJob, revision: working.revision };
  } else {
    const tVisual = Date.now();
    await stageAssets(working, sourcePath);
    let builtCinema25d = false;

    if (!cutoutArt && working.visualMode === 'ai-cinema' && imageAllowed) {
      const artDir = path.join(sourcePath, 'art');
      await mkdir(artDir, { recursive: true });
      const { digest: styleDigest } = await getStyleDigest(style, 'visual');
      const hasSeriesSheet = await stageSeriesCharacterSheet(working, artDir, style.key);
      setStage(job, 'agent', 44, 'กำลังใช้ AI Image Generator วาดภาพประกอบความละเอียดสูงทุกฉาก…', `AI Cinema 2.5D (${style.name} · ${syncedShots.length} ฉาก)`);
      const artReply = await runAntigravity(
        job, working, sourcePath,
        makeAiCinemaArtPrompt(working, target, style, sourcePath, timeline, { styleDigest, hasSeriesSheet }),
        { timeoutMs: 10 * 60000, stallMs: 0, role: 'visual', expectedFile: 'art/manifest.json', checkComplete: hasCompleteOutput }
      ).catch(e => {
        if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
        log(job, 'AI Image Generator ไม่พร้อมใช้งานชั่วคราว (' + e.message + ') — สลับไปสร้างฉากด้วย Lemo Code อัตโนมัติ');
        return '';
      });
      if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');

      let artFiles = [];
      try {
        const manifest = JSON.parse(await readFile(path.join(artDir, 'manifest.json'), 'utf8'));
        if (Array.isArray(manifest?.shots)) {
          for (const rel of manifest.shots) {
            const cleanRel = String(rel || '').replace(/^\.\//, '');
            const full = path.join(sourcePath, cleanRel);
            if (await lstat(full).then(s => s.isFile() && s.size > 1000).catch(() => false)) {
              artFiles.push('./' + cleanRel);
            }
          }
        }
      } catch { /* fallback to directory scan */ }

      if (!artFiles.length) {
        const entries = (await readdir(artDir).catch(() => []))
          .filter(f => /^shot_\d+\.(png|jpg|jpeg|webp)$/i.test(f))
          .sort();
        artFiles = entries.map(f => './art/' + f);
      }

      if (artFiles.length) {
        await persistSeriesCharacterSheet(working, artDir, style.key);
        const mapped = (timeline.shots || []).map((_, idx) => artFiles[idx] || artFiles[artFiles.length - 1]);
        setStage(job, 'agent', 60, 'ประกอบภาพ AI เป็นเอนจิน 2.5D Motion Cinema (กล้อง + ทรานซิชัน + ละอองแสง)…', `build_cinema25d: ${artFiles.length} artworks`);
        await writeCinema25dIndex(sourcePath, {
          timeline,
          shots: syncedShots,
          artFiles: mapped,
          title: working.title,
          ratio: working.ratio,
          captions: working.captions,
          captionStyle: working.captionStyle,
          lookPreset: working.lookPreset,
        });
        builtCinema25d = true;
        preflightDur = timeline.totalDuration;
        assistantReply = cleanAssistantText(artReply).slice(0, 320) || `สร้างภาพ AI Cinema 2.5D ครบ ${artFiles.length} ฉากเรียบร้อย`;
      } else {
        log(job, 'ไม่พบภาพจาก AI Image Generator (อาจติดโควต้าเซิร์ฟเวอร์ชั่วคราว) — สลับไปโหมด Lemo Code อัตโนมัติ');
      }
    }

    if (!builtCinema25d) {
      let existingArt = [];
      if (cutoutArt) {
        await stageArtReference(style, sourcePath);
        if (job.kind === 'resume') {
          existingArt = await carryOverArt(base, job.id, sourcePath);
          if (existingArt.length) log(job, `ใช้ภาพที่สร้างไว้แล้วจากรอบก่อน ${existingArt.length} ไฟล์ ไม่สร้างซ้ำ: ${existingArt.join(', ')}`);
        }
      }
      const { files: engineFiles, styleMd, styleDigest, engineApiDigest } = await stageStyleEngine(job, style, sourcePath);
      const vendorLibs = await detectVendorLibs();
      const hasCastRig = !cutoutArt && await stageSeriesCastRig(working, sourcePath, style.key);
      const prevSourceJob = target.source?.job || null;
      const prevStyle = target.source?.style || target.output?.style || null;
      const isRevision = !cutoutArt && await stagePreviousSource(working, prevSourceJob, sourcePath, {
        prevStyle,
        styleKey: style.key,
        expectedEngineFiles: engineFiles,
      });
      if (prevSourceJob && !isRevision) {
        log(job, `เปลี่ยนสไตล์เป็น ${style.name} — สร้างฉากและตัวละครใหม่ทั้งหมดตามสไตล์ใหม่`);
      }

      setStage(job, 'agent', 44, style.slug === 'hd-2d' ? 'กำลังสร้างโลก 2.5D Pixel Art 3D เฉพาะเรื่องนี้แบบไร้ขีดจำกัด…' : 'กำลังวาดฉากและออกแบบแอนิเมชันให้ตรงกับจังหวะเสียง…', `Antigravity สร้างภาพสไตล์ ${style.name} (${timeline.totalDuration}s)`);
      const visualStarted = Date.now();
      const visualReply = await runAntigravity(
        job, working, sourcePath,
        makeVisualPrompt(working, target, style, sourcePath, timeline, {
          isRevision, imageAllowed, engineFiles, engineApiDigest, vendorLibs, hasCastRig, styleMd, styleDigest, existingArt,
        }),
        { timeoutMs: 14 * 60000, stallMs: 0, role: 'visual', expectedFile: 'index.html', checkComplete: hasCompleteOutput }
      );
      if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
      if (await recoverMisplacedFile(working, sourcePath, 'index.html', visualStarted)) {
        log(job, 'กู้คืนไฟล์ซอร์สจากโฟลเดอร์ข้างเคียงเรียบร้อยแล้ว');
      }
      if (cutoutArt && !await lstat(path.join(sourcePath, 'index.html')).then(s => s.isFile()).catch(() => false)) {
        const imageError = cutoutGenerationFailure(visualReply);
        if (imageError) throw new Error(imageError);
      }
      await checkSource(sourcePath);
      if (cutoutArt) await checkCutoutArt(sourcePath, timeline.shots.length);

      const size = ratios[working.ratio][working.quality];
      let qa = await runVisualQA(job, sourcePath, outDir, timeline, size);
      if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
      if (qa.issues.length && !job.cancelled) {
        log(job, 'QA พบข้อบกพร่อง ' + qa.issues.length + ' จุด — ให้ AI แก้ไขเฉพาะจุดอัตโนมัติ: ' + qa.issues.join(' | '));
        setStage(job, 'qa', 61, 'พบจุดที่ต้องปรับแก้อัตโนมัติ (เฟรมภาพ/ข้อความ) กำลังซ่อมแซม…');
        const { files: editableFiles } = await readSourceTextBundle(sourcePath);
        await runAntigravity(
          job, working, sourcePath,
          makeRepairPrompt(path.join(sourcePath, 'index.html'), timeline, qa.issues, editableFiles),
          { timeoutMs: 5 * 60000, stallMs: 0, role: 'repair', expectedFile: 'index.html', checkComplete: hasCompleteOutput }
        ).catch(e => {
          if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
          log(job, 'ข้ามการซ่อมอัตโนมัติ: ' + e.message);
        });
        if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
        if (cutoutArt) await checkCutoutArt(sourcePath, timeline.shots.length);
        qa = await runVisualQA(job, sourcePath, outDir, timeline, size);
        if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
      }
      job.qa = { passed: qa.issues.length === 0, issues: qa.issues, stills: qa.stills };
      preflightDur = qa.dur || 0;
      preflightEventsFile = qa.eventsFile || '';
      if (qa.issues.length) log(job, 'QA notes: ' + qa.issues.join(' | '));

      await persistSeriesCastRig(working, sourcePath, style.key);
      assistantReply = cleanAssistantText(visualReply).slice(0, 320);
    }
    job.metrics.stages.visualMs = Date.now() - tVisual;
    if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
    target.source = { job: job.id, revision: working.revision, style: style.key };

    const ck2 = {
      jobId: job.id, stage: 'visual_done', voiceSig: sig, visualSig: visSig, voiceWav: voiceWav || '',
      timeline, syncedShots, sourceJob: job.id, updatedAt: new Date().toISOString(),
    };
    target.checkpoint = ck2;
    liveTarget.source = target.source;
    liveTarget.checkpoint = ck2;
    projectRef.revision++;
    await persist(projectRef).catch(() => {});
  }

  // Step D: Parallel Render + Acoustic Score + Foley SFX + Float32 Mux
  target.output = await renderAndMux(job, working, target, style, renderSourceDir, outDir, voiceWav, timeline, {
    preflightDur,
    preflightEventsFile,
  });
  target.checkpoint = null;

  if (isSeriesType(working.type) && !target.summary) {
    target.summary = (target.treatment || target.shots.map(s => s.title).join(' → ')).slice(0, 400);
  }

  const voiceLabel = await resolveVoiceDisplayLabel(working.voice);
  const doneLine = assistantReply
    ? `${assistantReply} (${target.output.duration.toFixed(1)} วินาที · ${target.shots.length} ฉาก · ${voiceLabel})`
    : `สร้างวิดีโอเสร็จสมบูรณ์แล้ว (${target.output.duration.toFixed(1)} วินาที · ${target.shots.length} ฉาก · ${voiceLabel})`;
  target.messages = [...(target.messages || []), {
    id: randomUUID(), role: 'assistant', text: doneLine, jobId: job.id, at: new Date().toISOString(),
  }].slice(-60);
  target.updatedAt = new Date().toISOString();
}

export async function startJob(project, styles, { kind = 'plan', message = '', episodeId = '', allowImage = true, shotIndex = null, note = '' }) {
  if (active.has(project.id)) throw problem(409, 'กำลังทำงานอยู่ กรุณารอสักครู่หรือกดหยุดงานก่อน');
  if (!['discuss', 'plan', 'split-chapter', 'produce', 'resume', 'chat', 'rerender', 'revise-shot', 'retake-voice'].includes(kind)) throw problem(400, 'ไม่รู้จักคำสั่งนี้');
  const style = findStyle(styles, project.style);
  if (!style) throw problem(400, 'เลือกสไตล์ภาพก่อนเริ่มงาน');
  if (style.artContract === 'cutout' && allowImage === false && !['discuss', 'plan', 'chat', 'split-chapter', 'retake-voice'].includes(kind)) {
    throw problem(400, 'สไตล์นี้ต้องใช้ Image Generator เพื่อสร้างภาพตัวละครและฉากแยกชั้น');
  }
  const target = targetOf(project, episodeId);
  const epId = isSeriesType(project.type) ? target.id : '';
  if (style.artContract === 'cutout' && (kind === 'rerender' || kind === 'revise-shot')) {
    const oldJob = target.source?.job || target.output?.job;
    const validArt = oldJob && await checkCutoutArt(path.join(projectDir(project.id), 'runs', oldJob, 'source'), target.shots?.length || 0)
      .then(() => true).catch(() => false);
    if (!validArt && kind === 'rerender') kind = 'produce';
    else if (!validArt) throw problem(400, 'คลิปเดิมไม่มีภาพวาดแยกชั้น กรุณาสร้างวิดีโอใหม่ก่อนแก้รายช็อต');
  }

  if (kind === 'discuss' || kind === 'plan' || kind === 'chat' || kind === 'split-chapter') {
    const cleanMsg = text(message, 30000);
    if (!cleanMsg) throw problem(400, 'พิมพ์ไอเดีย บทนิยาย หรือสิ่งที่อยากปรับในช่องแชทก่อนครับ');
    target.messages = [...(target.messages || []), {
      id: randomUUID(), role: 'user', text: cleanMsg, at: new Date().toISOString(),
    }].slice(-60);
    if (!project.brief) project.brief = cleanMsg;
    project.revision++;
    project.updatedAt = new Date().toISOString();
    await persist(project);
  } else if (kind === 'produce' || kind === 'resume') {
    if (!target.shots?.length) throw problem(400, 'ยังไม่มีฉากในสตอรีบอร์ด กรุณาวางสตอรีบอร์ดหรือเพิ่มฉากก่อน');
  }

  const initStatus = kind === 'discuss'
    ? 'ผู้กำกับ AI กำลังคิดคำตอบให้คุณ…'
    : kind === 'split-chapter'
      ? 'กำลังอ่านนิยายทั้งบทและแบ่งเป็นหลายตอน (EP)…'
      : kind === 'plan'
        ? 'กำลังอ่านไอเดียและเตรียมวางสตอรีบอร์ด…'
        : kind === 'revise-shot'
          ? `กำลังเตรียมซ่อมภาพเฉพาะฉากที่ ${Number(shotIndex) + 1}…`
          : kind === 'retake-voice'
            ? `กำลังอัดเสียงพากย์ฉากที่ ${Number(shotIndex) + 1} ใหม่…`
            : kind === 'rerender'
              ? 'กำลังเตรียมอัปเดตเสียงและเรนเดอร์ใหม่…'
              : kind === 'resume'
                ? 'กำลังดำเนินการต่อจากจุดที่บันทึกไว้…'
                : 'กำลังเตรียมสตอรีบอร์ดและเริ่มสร้างวิดีโอ…';

  const startedMs = Date.now();
  const job = {
    id: shortId('run'), projectId: project.id, kind, episodeId: epId, status: 'running', stage: 'starting', progress: 8,
    shotIndex: Number.isInteger(Number(shotIndex)) ? Number(shotIndex) : null,
    shotNote: text(note, 1000),
    statusText: initStatus,
    log: [initStatus], error: '', startedAt: new Date(startedMs).toISOString(), endedAt: null, cancelled: false, child: null, qa: null,
    metrics: { totalMs: 0, stages: {}, aiCalls: [] },
  };
  active.set(project.id, job);
  emitJobEvent(project.id, { type: 'job', job: snapshot(job) }, true);
  const working = structuredClone(project);
  job.completion = (async () => {
    try {
      await perform(job, working, project, epId, style, allowImage !== false);
      if (job.cancelled) {
        job.status = 'canceled';
        job.statusText = 'ยกเลิกงานแล้ว';
      } else {
        working.revision = Math.max(working.revision, project.revision) + 1;
        Object.assign(project, working);
        job.status = 'completed';
        job.progress = 100;
        job.statusText = job.kind === 'discuss' ? 'ตอบกลับแล้ว' : job.kind === 'split-chapter' ? 'แยกนิยายเป็นหลาย EP เสร็จแล้ว' : job.kind === 'plan' ? 'วางสตอรีบอร์ดเสร็จแล้ว' : 'สร้างวิดีโอเสร็จสมบูรณ์แล้ว';
      }
    } catch (e) {
      job.status = job.cancelled ? 'canceled' : 'failed';
      const rawErr = String(e?.message || '').slice(0, 2500);
      const userErr = job.cancelled ? '' : friendlyError(rawErr);
      job.error = userErr;
      job.statusText = job.cancelled ? 'ยกเลิกงานแล้ว' : 'เกิดข้อขัดข้องระหว่างทำงาน';
      log(job, rawErr || 'ยกเลิกงานแล้ว');
      if (!job.cancelled) {
        const failTarget = targetOf(project, epId);
        failTarget.messages = [...(failTarget.messages || []), {
          id: randomUUID(), role: 'assistant', error: true, text: userErr, jobId: job.id, at: new Date().toISOString(),
        }].slice(-60);
      }
    } finally {
      job.endedAt = new Date().toISOString();
      job.metrics.totalMs = Date.now() - startedMs;
      const snap = snapshot(job);
      project.history = [snap, ...(project.history || [])].slice(0, 20);
      if (isSeriesType(project.type)) {
        const ep = targetOf(project, epId);
        ep.history = [snap, ...(ep.history || [])].slice(0, 20);
      }
      project.updatedAt = job.endedAt;
      try {
        await persist(project);
        await pruneOldRuns(project);
      } catch (e) {
        console.error('Could not save Studio job', e.message);
      } finally {
        active.delete(project.id);
        emitJobEvent(project.id, { type: 'done', job: snap }, true);
      }
    }
  })();
  return snapshot(job);
}

export function cancel(id) {
  const job = active.get(id);
  if (!job || job.status !== 'running') throw problem(404, 'ไม่มีงานที่กำลังทำอยู่');
  job.cancelled = true;
  job.stage = 'canceling';
  job.statusText = 'กำลังหยุดการทำงาน…';
  emitJobEvent(id, { type: 'job', job: snapshot(job) }, true);
  const child = job.child;
  stop(child);
  const timer = setTimeout(() => stop(child, 'SIGKILL'), 4500);
  timer.unref();
  return snapshot(job);
}
