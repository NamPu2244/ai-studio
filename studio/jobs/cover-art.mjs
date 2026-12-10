/**
 * Cover art job: one new picture from the image generator, saved next to the project, never touching the film.
 * It registers in the shared `active` map so the UI shows the same progress/cancel and can't start a film job at the same time,
 * but it does not bump project.revision, write history, or prune runs.
 */
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { findStyle, isSeriesType, problem, targetOf, text } from '../store.mjs';
import { getStyleDigest } from '../style-digest.mjs';
import {
  applyPatchToUi, cleanCoverUi, COVER_RATIOS, coverDefaults, coverFolder, clipLookRefs, coverKey, isImageFile, makeCoverArtPrompt,
  makeCoverChatPrompt, newCoverId, parseChatReply, readCovers, writeCovers,
} from '../cover.mjs';
import {
  active, availableModels, emitJobEvent, friendlyError, log, runAntigravity, setStage, shortId, snapshot,
} from './runner.mjs';

export async function startCoverArtJob(project, styles, { ratio = '16:9', artStyle = '', episodeId = '', note = '' }) {
  if (active.has(project.id)) throw problem(409, 'กำลังทำงานอยู่ กรุณารอสักครู่หรือกดหยุดงานก่อน');
  if (!COVER_RATIOS.includes(ratio)) throw problem(400, 'สัดส่วนปกต้องเป็น 16:9 หรือ 9:16');
  const style = findStyle(styles, artStyle || project.style) || findStyle(styles, project.style);
  if (!style) throw problem(400, 'เลือกสไตล์ภาพก่อนสร้างปก');
  const target = targetOf(project, episodeId);
  if (!target.output) throw problem(400, 'ต้องสร้างวิดีโอให้เสร็จก่อนจึงจะทำปกได้');
  const key = coverKey(project, target);
  const dir = coverFolder(project.id, key);
  await mkdir(dir, { recursive: true });

  const prior = await readCovers(project.id, key);
  const id = newCoverId();
  const file = `art-${id}.png`;
  // The agent works in its own empty folder so it can only see the reference frames, never earlier covers.
  const work = path.join(dir, 'work-' + id);
  const outPath = path.join(work, file);
  const finalPath = path.join(dir, file);
  const variant = prior.art.filter(a => a.ratio === ratio).length + 1;
  const cleanNote = text(note, 500);
  const clipLook = !artStyle || artStyle === project.style;
  await mkdir(work, { recursive: true });
  const refs = await clipLookRefs(project, target, work);
  const { digest } = await getStyleDigest(style, 'visual');

  const job = {
    id: shortId('cover'), projectId: project.id, kind: 'cover-art', episodeId: isSeriesType(project.type) ? target.id : '',
    status: 'running', stage: 'starting', progress: 8, shotIndex: null, shotNote: '',
    statusText: `กำลังเตรียมวาดภาพปก ${ratio} สไตล์ ${style.name}…`,
    log: [`วาดภาพปก ${ratio} · สไตล์ ${style.name}` + (cleanNote ? ' · ' + cleanNote : '')],
    error: '', startedAt: new Date().toISOString(), endedAt: null, cancelled: false, child: null, qa: null,
    metrics: { totalMs: 0, stages: {}, aiCalls: [] },
  };
  active.set(project.id, job);
  emitJobEvent(project.id, { type: 'job', job: snapshot(job) }, true);
  const startedMs = Date.now();

  job.completion = (async () => {
    try {
      setStage(job, 'agent', 20, 'AI Image Generator กำลังวาดภาพปกใหม่ตามเนื้อเรื่องและตัวละคร…', 'cover art: image-generator');
      const prompt = makeCoverArtPrompt({ project, target, style, styleDigest: digest, ratio, outPath, note: cleanNote, variant, refs, clipLook });
      await runAntigravity(job, project, work, prompt, {
        timeoutMs: 9 * 60000, stallMs: 0, role: 'visual', expectedFile: file,
        checkComplete: async (_p, d, rel) => isImageFile(path.join(d, rel)),
      });
      if (job.cancelled) throw new Error('ยกเลิกงานแล้ว');
      if (!await isImageFile(outPath)) throw new Error('AI Image Generator ไม่ได้ส่งไฟล์ภาพกลับมา (อาจติดโควต้าชั่วคราว) ลองกดสร้างภาพใหม่อีกครั้ง');
      await rename(outPath, finalPath);
      const state = await readCovers(project.id, key);
      state.art.push({ id, ratio, file, styleKey: style.key, styleName: style.name, note: cleanNote, createdAt: new Date().toISOString() });
      state.ui.selected = { ...(state.ui.selected || {}), [ratio]: id };
      await writeCovers(project.id, key, state);
      job.status = 'completed';
      job.progress = 100;
      job.statusText = 'วาดภาพปกเสร็จแล้ว';
    } catch (e) {
      job.status = job.cancelled ? 'canceled' : 'failed';
      const raw = String(e?.message || '').slice(0, 2500);
      job.error = job.cancelled ? '' : friendlyError(raw);
      job.statusText = job.cancelled ? 'ยกเลิกงานแล้ว' : 'วาดภาพปกไม่สำเร็จ';
      log(job, raw || 'ยกเลิกงานแล้ว');
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => {});
      job.endedAt = new Date().toISOString();
      job.metrics.totalMs = Date.now() - startedMs;
      const snap = snapshot(job);
      active.delete(project.id);
      emitJobEvent(project.id, { type: 'done', job: snap }, true);
    }
  })();
  return snapshot(job);
}

/**
 * Chat that edits only the composition. One short agent call returns a validated JSON patch; no picture is made.
 * It does not take the shared job slot, so it can run while a new picture is rendering, but not during a film job.
 */
export async function coverChat(project, target, key, input) {
  const running = active.get(project.id);
  if (running && running.kind !== 'cover-art') throw problem(409, 'กำลังสร้างวิดีโออยู่ รอให้เสร็จก่อนจึงจะคุยปรับปกได้');
  const message = text(input.message, 800);
  if (!message) throw problem(400, 'พิมพ์สิ่งที่อยากปรับก่อนครับ');
  const ratio = COVER_RATIOS.includes(input.ratio) ? input.ratio : '16:9';
  const state = await readCovers(project.id, key);
  const live = { ...state.ui, ...cleanCoverUi(input.current || {}) };
  const current = {
    layout: live.layout || 'A', title: live.title ?? coverDefaults(project, target).title, kicker: live.kicker ?? coverDefaults(project, target).kicker,
    sub: live.sub ?? '', fontKey: live.fontKey || 'auto (from art style)', guides: Boolean(live.guides), comp: live.comp?.[ratio] || {},
  };
  const dir = coverFolder(project.id, key);
  await mkdir(dir, { recursive: true });
  const job = { id: 'cover-chat', projectId: '', kind: 'cover-chat', status: 'running', log: [], cancelled: false, child: null, metrics: { stages: {}, aiCalls: [] }, statusText: '', progress: 0 };
  const prompt = makeCoverChatPrompt({ project, target, ratio, current, history: state.chat, message });
  // a one-JSON-object reply needs no deep reasoning: use the fastest listed model, else let 'auto' effort pick a medium one
  const models = await availableModels();
  const fast = ['gemini-4-neon-low', 'claude-sonnet-5-5-low'].find(id => models.some(m => m.id === id));
  const chatProject = fast ? { ...project, aiEffort: 'low', model: fast } : { ...project, aiEffort: 'auto' };
  const raw = await runAntigravity(job, chatProject, dir, prompt, { timeoutMs: 100000, role: 'discuss' });
  const parsed = parseChatReply(raw) || { reply: 'ขอโทษครับ ยังไม่เข้าใจคำสั่งนี้ ลองบอกใหม่เช่น "ย้ายป้ายไปขวาบน" หรือ "ทำตัวหนังสือใหญ่ขึ้น"', patch: {}, needsNewArt: false, artNote: '' };
  const next = await readCovers(project.id, key);
  next.ui = applyPatchToUi({ ...next.ui, ...cleanCoverUi(input.current || {}) }, parsed.patch, ratio);
  const now = new Date().toISOString();
  next.chat = [...next.chat,
    { id: newCoverId(), role: 'user', text: message, at: now },
    { id: newCoverId(), role: 'assistant', text: parsed.reply, at: now, patch: parsed.patch, needsNewArt: parsed.needsNewArt, artNote: parsed.artNote },
  ].slice(-40);
  await writeCovers(project.id, key, next);
  return { ratio, reply: parsed.reply, patch: parsed.patch, needsNewArt: parsed.needsNewArt, artNote: parsed.artNote, ui: next.ui, chat: next.chat };
}
