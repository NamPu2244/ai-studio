import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanCastCharacters, cleanCastHistory } from './cast-engine.mjs';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const slug = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const profileTypes = new Set(['standalone', 'series']);
export const durationModes = new Set(['auto', 'fixed']);
export const pacingModes = new Set(['snappy', 'balanced', 'cinematic']);
export const captionStyles = new Set(['kinetic', 'clean']);
export const bgmModes = new Set(['auto', 'upload', 'none']);
const audioModes = new Set(['classic', 'story']);
export const normalizeAudioMode = value => value === 'classic' ? 'classic' : 'story';
export const scoreBeats = new Set(['open', 'build', 'hold', 'reveal', 'resolve', 'mute']);
export const ambienceTypes = new Set(['rain', 'rain-inside', 'wind', 'night', 'room', 'silence']);
export const visualTypes = new Set(['code', 'doc', 'video', 'image']);
export const clipAudioModes = new Set(['mute', 'sfx-duck', 'keep']);
export const docPresets = new Set(['', 'crime', 'scandal', 'news', 'history', 'cctv', 'chat', 'redacted']);
export const lookPresets = new Set(['auto', 'netflix-dark', 'warm-cinema', 'vibrant-toon', 'clean-editorial']);
export const aiEffortModes = new Set(['auto', 'high', 'medium', 'low']);
export const musicPalettes = [
  { id: '', label: 'อัตโนมัติตามสไตล์ภาพ (Auto)' },
  { id: 'cinematic', label: 'ภาพยนตร์อลังการ (Cinematic Orchestra)' },
  { id: 'retro_game', label: 'เกม RPG / 2.5D แฟนตาซี (Retro Game)' },
  { id: 'suspense', label: 'ระทึกขวัญ / สืบสวน (Suspense Thriller)' },
  { id: 'action', label: 'แอ็กชัน / มันส์เร้าใจ (Action Pulse)' },
  { id: 'eastern', label: 'เอเชีย / จีน / ดนตรีตะวันออก (Eastern)' },
  { id: 'lofi_warm', label: 'อบอุ่น / โลไฟเล่าเรื่อง (Lo-fi Warm)' },
  { id: 'whimsical', label: 'น่ารัก / สดใส / นิทาน (Whimsical)' },
  { id: 'vintage_jazz', label: 'แจ๊สวินเทจ / ย้อนยุค (Vintage Jazz)' },
  { id: 'baroque', label: 'คลาสสิก / บาโรก / ประวัติศาสตร์ (Baroque)' },
  { id: 'modern', label: 'โมเดิร์น / เทคโนโลยี / ไซไฟ (Modern Tech)' },
  { id: 'news', label: 'ข่าวสืบสวน / สารคดีข้อมูล (News Briefing)' },
  { id: 'explainer', label: 'เล่าเรื่องสบายๆ / อธิบายความรู้ (Explainer)' },
];
export const musicPaletteIds = new Set(musicPalettes.map(p => p.id));
const visualModes = new Set(['ai-cinema', 'code']);
export const voices = [
  ['clone-him', 'เสียงชาย (Him · เสียงส่วนตัว)', 'th', 'สวัสดี ทดสอบๆ'],
  ['clone-she', 'เสียงหญิง (She · เสียงส่วนตัว)', 'th', 'สวัสดี ทดสอบๆ'],
  ['upload', 'ใช้ไฟล์เสียงพากย์ที่อัปโหลดเอง', '', ''],
  ['none', 'ไม่มีเสียงพากย์ (เน้นภาพและดนตรี)', '', ''],
];
export const geminiVoices = [
  { voiceName: 'Charon', name: 'Charon · ชาย (สารคดี/เล่าเรื่อง)', gender: 'M', tone: 'Informative / Documentary' },
  { voiceName: 'Puck', name: 'Puck · ชาย (คลิปสั้นไวรัล/สดใส)', gender: 'M', tone: 'Upbeat / Short-form' },
  { voiceName: 'Fenrir', name: 'Fenrir · ชาย (ตื่นเต้น/ดราม่า)', gender: 'M', tone: 'Excitable / Dramatic' },
  { voiceName: 'Orus', name: 'Orus · ชาย (ลุ่มลึก/สืบสวนระทึก)', gender: 'M', tone: 'Firm / Suspense' },
  { voiceName: 'Enceladus', name: 'Enceladus · ชาย (นุ่มทุ้ม/อบอุ่น)', gender: 'M', tone: 'Breathy / Warm' },
  { voiceName: 'Kore', name: 'Kore · หญิง (คมชัด/มั่นใจ)', gender: 'F', tone: 'Firm / Clear' },
  { voiceName: 'Zephyr', name: 'Zephyr · หญิง (สดใส/คลิปสั้น)', gender: 'F', tone: 'Bright / Engaging' },
  { voiceName: 'Aoede', name: 'Aoede · หญิง (สบายๆ/เล่าเรื่อง)', gender: 'F', tone: 'Breezy / Casual' },
  { voiceName: 'Leda', name: 'Leda · หญิง (อ่อนโยน/นิยาย)', gender: 'F', tone: 'Youthful / Story' },
  { voiceName: 'Sulafat', name: 'Sulafat · หญิง (อบอุ่น/ธรรมชาติ)', gender: 'F', tone: 'Warm / Natural' },
  { voiceName: 'Achernar', name: 'Achernar · หญิง (นุ่มนวล/ละมุน)', gender: 'F', tone: 'Soft / Gentle' },
  { voiceName: 'Achird', name: 'Achird · ชาย (เป็นกันเอง/เพื่อนคุย)', gender: 'M', tone: 'Friendly / Conversational' },
  { voiceName: 'Algenib', name: 'Algenib · ชาย (แหบเท่/ดุดัน)', gender: 'M', tone: 'Gravelly / Gritty' },
  { voiceName: 'Algieba', name: 'Algieba · ชาย (นุ่มลื่น/พรีเมียม)', gender: 'M', tone: 'Smooth / Polished' },
  { voiceName: 'Alnilam', name: 'Alnilam · ชาย (หนักแน่น/น่าเชื่อถือ)', gender: 'M', tone: 'Firm / Authoritative' },
  { voiceName: 'Autonoe', name: 'Autonoe · หญิง (สดใส/มองโลกบวก)', gender: 'F', tone: 'Bright / Optimistic' },
  { voiceName: 'Callirrhoe', name: 'Callirrhoe · หญิง (ชิลๆ/ฟังเพลิน)', gender: 'F', tone: 'Easy-going / Relaxed' },
  { voiceName: 'Despina', name: 'Despina · หญิง (เนียนนุ่ม/สารคดี)', gender: 'F', tone: 'Smooth / Narrator' },
  { voiceName: 'Erinome', name: 'Erinome · หญิง (ชัดเจน/ข่าว)', gender: 'F', tone: 'Clear / Crisp' },
  { voiceName: 'Gacrux', name: 'Gacrux · หญิง (สุขุม/ผู้ใหญ่)', gender: 'F', tone: 'Mature / Composed' },
  { voiceName: 'Iapetus', name: 'Iapetus · ชาย (ชัดถ้อยชัดคำ/อธิบาย)', gender: 'M', tone: 'Clear / Explainer' },
  { voiceName: 'Laomedeia', name: 'Laomedeia · หญิง (ร่าเริง/มีพลัง)', gender: 'F', tone: 'Upbeat / Energetic' },
  { voiceName: 'Pulcherrima', name: 'Pulcherrima · หญิง (ตรงไปตรงมา/กระฉับกระเฉง)', gender: 'F', tone: 'Forward / Direct' },
  { voiceName: 'Rasalgethi', name: 'Rasalgethi · ชาย (ให้ความรู้/วิเคราะห์)', gender: 'M', tone: 'Informative / Analyst' },
  { voiceName: 'Sadachbia', name: 'Sadachbia · ชาย (มีชีวิตชีวา/สนุกสนาน)', gender: 'M', tone: 'Lively / Playful' },
  { voiceName: 'Sadaltager', name: 'Sadaltager · ชาย (ผู้เชี่ยวชาญ/วิชาการ)', gender: 'M', tone: 'Knowledgeable / Expert' },
  { voiceName: 'Schedar', name: 'Schedar · ชาย (เรียบนิ่ง/สมดุล)', gender: 'M', tone: 'Even / Balanced' },
  { voiceName: 'Umbriel', name: 'Umbriel · ชาย (สบายๆ/ไม่เกร็ง)', gender: 'M', tone: 'Easy-going / Chill' },
  { voiceName: 'Vindemiatrix', name: 'Vindemiatrix · หญิง (อ่อนโยน/ปลอบโยน)', gender: 'F', tone: 'Gentle / Empathetic' },
  { voiceName: 'Zubenelgenubi', name: 'Zubenelgenubi · ชาย (กันเอง/เล่าชิลๆ)', gender: 'M', tone: 'Casual / Natural' },
];
export const voiceStylePresets = [
  { id: '', label: 'ธรรมชาติทั่วไป (Default)', prompt: 'Speak naturally in crisp, expressive Thai with clear articulation and human breathing.' },
  { id: 'netflix-doc', label: 'สารคดี Netflix (ลุ้นระทึก ดราม่า)', prompt: 'Narrate in Thai like a gripping Netflix investigative documentary narrator: measured, intriguing, suspenseful, with crisp articulation, dramatic weight on key reveals, and cinematic pauses.' },
  { id: 'viral-short', label: 'คลิปสั้นไวรัล (กระชับ มีพลัง)', prompt: 'Speak in energetic, punchy Thai short-form creator style: strong opening hook energy, crisp modern Bangkok pronunciation, warm conversational flow, tight natural breathing.' },
  { id: 'storyteller', label: 'นักเล่าเรื่อง (อบอุ่น ลื่นไหล)', prompt: 'Narrate in a warm, captivating Thai storyteller voice: rich emotional dynamics, smooth rhythm, intimate presence that pulls listeners deeply into the story.' },
  { id: 'suspense', label: 'ระทึกขวัญ / ปริศนา (ทุ้ม กดดัน)', prompt: 'Speak in a low, tense, mysterious Thai thriller tone: controlled urgency, hushed intensity, deliberate dramatic pauses right before major twists.' },
  { id: 'comedy', label: 'กวนๆ ตลก / การ์ตูน Stickman', prompt: 'Speak in playful, witty, expressive Thai conversational tone: lively pitch shifts, natural comedic timing, slightly cheeky reactions like telling a funny story to a close friend.' },
  { id: 'novel-drama', label: 'นิยาย / ไลท์โนเวล (อินตัวละคร)', prompt: 'Perform this Thai light-novel and drama narration with vivid character personality: expressive emotional shifts, lively internal monologue feel, natural pauses and engaging energy.' },
  { id: 'news-calm', label: 'ข่าวสืบสวน / วิเคราะห์ (สุขุม ชัดเจน)', prompt: 'Speak in a clear, authoritative, composed Thai investigative news briefing tone: steady cadence, crisp diction, trustworthy delivery.' },
];
export const synthVoiceIds = new Set(['clone-him', 'clone-she']);
export const voiceIds = new Set(voices.map(([id]) => id));
export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';

export const voiceProfilesFile = path.join(root, 'studio', 'voices', 'profiles.json');
export const studioSettingsFile = path.join(root, '.lemo-cache', 'studio-settings.json');

export function stripVoiceTags(value) {
  return String(value || '')
    .replace(/\[[^\[\]]{1,40}\]/g, ' ')
    .replace(/\s*\/\/\s*/g, ' ')
    .replace(/\s*\/\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isDynamicVoiceId(v) {
  const s = String(v || '');
  return voiceIds.has(s)
    || /^clone-[a-z0-9][a-z0-9_-]{0,40}$/.test(s)
    || /^gemini-[A-Za-z][A-Za-z0-9_-]{1,32}$/.test(s)
    || /^eleven-[A-Za-z0-9_-]{6,64}$/.test(s);
}

export function isSynthVoiceId(v) {
  const s = String(v || '');
  return synthVoiceIds.has(s)
    || /^clone-[a-z0-9][a-z0-9_-]{0,40}$/.test(s)
    || /^gemini-[A-Za-z][A-Za-z0-9_-]{1,32}$/.test(s)
    || /^eleven-[A-Za-z0-9_-]{6,64}$/.test(s);
}

export function mapLegacyVoice(v) {
  if (isDynamicVoiceId(v)) return v;
  return /Premwadee|kanya|bella|Xiaoxiao|she/i.test(String(v || '')) ? 'clone-she' : 'clone-him';
}

export async function readVoiceProfiles() {
  try {
    const data = await json(voiceProfilesFile);
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export async function saveVoiceProfiles(profiles) {
  await mkdir(path.dirname(voiceProfilesFile), { recursive: true });
  await atomicJson(voiceProfilesFile, profiles);
  return profiles;
}

export function normalizeGeminiKeys(input, fallbackSingle = '') {
  const rawList = [];
  if (Array.isArray(input)) {
    for (const item of input) rawList.push(...String(item || '').split(/[\r\n,]+/));
  } else if (typeof input === 'string') {
    rawList.push(...input.split(/[\r\n,]+/));
  }
  if (!rawList.length && fallbackSingle) {
    rawList.push(...String(fallbackSingle).split(/[\r\n,]+/));
  }
  const out = [];
  const seen = new Set();
  for (const k of rawList) {
    const clean = text(k, 200);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export async function readStudioSettings() {
  const envGemini = text(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '', 200);
  try {
    const data = await json(studioSettingsFile);
    const geminiApiKeys = normalizeGeminiKeys(data?.geminiApiKeys, data?.geminiApiKey || envGemini);
    const fallbackVoice = text(data?.geminiFallbackVoice || 'clone-him', 60);
    return {
      geminiApiKey: geminiApiKeys[0] || '',
      geminiApiKeys,
      geminiFallbackLocal: data?.geminiFallbackLocal !== false,
      geminiFallbackVoice: /^clone-[a-z0-9][a-z0-9_-]{0,40}$/.test(fallbackVoice) ? fallbackVoice : 'clone-him',
      geminiTtsModel: text(data?.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL, 80) || DEFAULT_GEMINI_TTS_MODEL,
      geminiStylePrompt: text(data?.geminiStylePrompt ?? 'netflix-doc', 500),
      geminiAvailableModels: Array.isArray(data?.geminiAvailableModels)
        ? data.geminiAvailableModels.slice(0, 20).map(m => text(String(m), 80)).filter(Boolean)
        : [],
      elevenlabsApiKey: text(data?.elevenlabsApiKey || process.env.ELEVENLABS_API_KEY || '', 200),
      elevenlabsModel: text(data?.elevenlabsModel || 'eleven_v3', 60) || 'eleven_v3',
      elevenlabsVoices: Array.isArray(data?.elevenlabsVoices)
        ? data.elevenlabsVoices.slice(0, 40).map(v => ({
            voiceId: text(v?.voiceId, 80),
            name: text(v?.name, 80),
            category: text(v?.category, 40),
          })).filter(v => v.voiceId && v.name)
        : [],
    };
  } catch {
    const geminiApiKeys = normalizeGeminiKeys([], envGemini);
    return {
      geminiApiKey: geminiApiKeys[0] || '',
      geminiApiKeys,
      geminiFallbackLocal: true,
      geminiFallbackVoice: 'clone-him',
      geminiTtsModel: DEFAULT_GEMINI_TTS_MODEL,
      geminiStylePrompt: 'netflix-doc',
      geminiAvailableModels: [],
      elevenlabsApiKey: text(process.env.ELEVENLABS_API_KEY || '', 200),
      elevenlabsModel: 'eleven_v3',
      elevenlabsVoices: [],
    };
  }
}

export async function saveStudioSettings(patch = {}) {
  const cur = await readStudioSettings();
  let nextKeys = cur.geminiApiKeys || normalizeGeminiKeys([], cur.geminiApiKey);
  if (patch.geminiApiKeys !== undefined) {
    nextKeys = normalizeGeminiKeys(patch.geminiApiKeys);
  } else if (patch.geminiApiKey !== undefined) {
    nextKeys = normalizeGeminiKeys(patch.geminiApiKey);
  }
  const fbVoiceRaw = patch.geminiFallbackVoice !== undefined ? text(patch.geminiFallbackVoice, 60) : cur.geminiFallbackVoice;
  const next = {
    geminiApiKey: nextKeys[0] || '',
    geminiApiKeys: nextKeys,
    geminiFallbackLocal: patch.geminiFallbackLocal !== undefined ? Boolean(patch.geminiFallbackLocal) : (cur.geminiFallbackLocal !== false),
    geminiFallbackVoice: /^clone-[a-z0-9][a-z0-9_-]{0,40}$/.test(fbVoiceRaw) ? fbVoiceRaw : 'clone-him',
    geminiTtsModel: patch.geminiTtsModel !== undefined ? (text(patch.geminiTtsModel, 80) || DEFAULT_GEMINI_TTS_MODEL) : cur.geminiTtsModel,
    geminiStylePrompt: patch.geminiStylePrompt !== undefined ? text(patch.geminiStylePrompt, 500) : cur.geminiStylePrompt,
    geminiAvailableModels: Array.isArray(patch.geminiAvailableModels)
      ? patch.geminiAvailableModels.slice(0, 20).map(m => text(String(m), 80)).filter(Boolean)
      : cur.geminiAvailableModels,
    elevenlabsApiKey: patch.elevenlabsApiKey !== undefined ? text(patch.elevenlabsApiKey, 200) : cur.elevenlabsApiKey,
    elevenlabsModel: patch.elevenlabsModel !== undefined ? (text(patch.elevenlabsModel, 60) || 'eleven_v3') : cur.elevenlabsModel,
    elevenlabsVoices: Array.isArray(patch.elevenlabsVoices)
      ? patch.elevenlabsVoices.slice(0, 40).map(v => ({
          voiceId: text(v?.voiceId, 80),
          name: text(v?.name, 80),
          category: text(v?.category, 40),
        })).filter(v => v.voiceId && v.name)
      : cur.elevenlabsVoices,
  };
  await mkdir(path.dirname(studioSettingsFile), { recursive: true });
  await atomicJson(studioSettingsFile, next);
  return next;
}

export async function allVoices() {
  const [profiles, settings] = await Promise.all([readVoiceProfiles(), readStudioSettings()]);
  const list = [];
  const seen = new Set();

  // Built-in Him & She first
  for (const [id, label, lang, sample] of voices) {
    if (id === 'upload' || id === 'none') continue;
    const baseKey = id.replace(/^clone-/, '');
    const emotions = Object.keys(profiles)
      .filter(k => k.startsWith(baseKey + '-'))
      .map(k => k.slice(baseKey.length + 1));
    list.push({ id, label, lang, previewable: Boolean(sample), provider: 'local', emotions });
    seen.add(id);
  }

  // Additional user-uploaded local clone base voices (keys without '-' unless not matching an existing base)
  const baseKeys = new Set(['him', 'she']);
  for (const [k, prof] of Object.entries(profiles)) {
    if (!prof || typeof prof !== 'object' || !prof.refAudio) continue;
    const isEmoVariant = [...baseKeys].some(b => k.startsWith(b + '-')) || Boolean(prof.parentVoice);
    if (isEmoVariant) continue;
    const id = 'clone-' + k;
    if (seen.has(id)) continue;
    const emotions = Object.keys(profiles).filter(ek => ek.startsWith(k + '-')).map(ek => ek.slice(k.length + 1));
    list.push({ id, label: prof.label || `${k} (โคลนส่วนตัว)`, lang: 'th', previewable: true, provider: 'local', custom: true, emotions });
    seen.add(id);
  }

  // Google Gemini TTS voices (shown when Gemini API Key is configured)
  if (settings.geminiApiKey) {
    for (const v of geminiVoices) {
      const id = 'gemini-' + v.voiceName;
      if (seen.has(id)) continue;
      list.push({
        id,
        label: `${v.name} · Gemini TTS`,
        lang: 'multi',
        previewable: true,
        provider: 'gemini',
        voiceName: v.voiceName,
      });
      seen.add(id);
    }
  }

  // Optional ElevenLabs v3 voices (only shown when configured)
  if (settings.elevenlabsApiKey && settings.elevenlabsVoices.length) {
    for (const v of settings.elevenlabsVoices) {
      const id = 'eleven-' + v.voiceId;
      if (seen.has(id)) continue;
      list.push({
        id,
        label: `${v.name} (ElevenLabs v3)`,
        lang: 'multi',
        previewable: true,
        provider: 'elevenlabs',
        voiceId: v.voiceId,
      });
      seen.add(id);
    }
  }

  list.push({ id: 'upload', label: 'ใช้ไฟล์เสียงพากย์ที่อัปโหลดเอง', lang: '', previewable: false, provider: 'upload' });
  list.push({ id: 'none', label: 'ไม่มีเสียงพากย์ (เน้นภาพและดนตรี)', lang: '', previewable: false, provider: 'none' });
  return list;
}
export const ratios = {
  '16:9': { hd: '1280x720', fhd: '1920x1080', qhd: '2560x1440', uhd: '3840x2160' },
  '9:16': { hd: '720x1280', fhd: '1080x1920', qhd: '1440x2560', uhd: '2160x3840' },
  '1:1': { hd: '720x720', fhd: '1080x1080', qhd: '1440x1440', uhd: '2160x2160' },
};
export const formats = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.gif', 'image/gif'], ['.mp4', 'video/mp4'], ['.webm', 'video/webm'], ['.mov', 'video/quicktime'],
  ['.wav', 'audio/wav'], ['.mp3', 'audio/mpeg'], ['.m4a', 'audio/mp4'], ['.ogg', 'audio/ogg'],
  ['.srt', 'text/plain; charset=utf-8'], ['.md', 'text/plain; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'], ['.json', 'application/json'], ['.csv', 'text/csv; charset=utf-8'],
  ['.ttf', 'font/ttf'], ['.otf', 'font/otf'], ['.woff2', 'font/woff2'],
]);
export const films = path.join(root, 'films');
export const projectDir = id => path.join(films, 'studio-' + id);
export const styleFolder = style => path.join(root, style.personal ? 'my-styles' : 'styles', style.slug);
const featured = ['watercolor', 'neon-tubes', 'impasto', 'cel-anime-80s', 'scifi-toon', 'satellite-briefing', 'manga-panels', 'risograph', 'dark-keynote'];
const fallbackRepo = 'https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/439b98af08b04400f8fd8a8dd19cd773c0c96532/styles/';

export function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function json(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export async function atomicJson(file, data) {
  const temporary = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  await rename(temporary, file);
}

export function text(value, limit) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, limit);
}

export function cleanShots(input) {
  if (!Array.isArray(input) || input.length > 48) throw problem(400, 'สตอรีบอร์ดใส่ได้สูงสุด 48 ช็อต');
  const shots = input.map(s => {
    if (!s || typeof s !== 'object') throw problem(400, 'อ่านข้อมูลช็อตไม่สำเร็จ');
    const length = Number(s.seconds);
    if (!Number.isFinite(length) || length < 0.5 || length > 180) throw problem(400, 'ความยาวแต่ละช็อตต้องอยู่ระหว่าง 0.5–180 วินาที');
    const row = {
      id: slug.test(s.id || '') ? s.id : randomUUID(),
      title: text(s.title, 100) || 'ฉากใหม่',
      seconds: Math.round(length * 100) / 100,
      visual: text(s.visual, 1500),
      voice: text(s.voice, 900),
    };
    const say = text(s.say, 900);
    if (say) row.say = say;
    const spk = (s.speaker === 'none' || isSynthVoiceId(s.speaker)) ? s.speaker : '';
    if (spk) row.speaker = spk;
    const camera = text(s.camera, 140);
    if (camera) row.camera = camera;
    const mood = text(s.mood, 80);
    if (mood) row.mood = mood;
    if (scoreBeats.has(s.scoreBeat)) row.scoreBeat = s.scoreBeat;
    if (ambienceTypes.has(s.ambience)) row.ambience = s.ambience;
    const sfx = text(s.sfx, 240);
    if (sfx) row.sfx = sfx;
    if (Array.isArray(s.foley)) {
      const cues = [];
      for (const cue of s.foley.slice(0, 8)) {
        if (!cue || typeof cue !== 'object' || typeof cue.at !== 'number' || !Number.isFinite(cue.at) || cue.at < 0 || cue.at >= 1) continue;
        const type = text(cue.type, 48).toLowerCase();
        if (!/^[a-z][a-z0-9_-]*$/.test(type)) continue;
        cues.push({
          at: cue.at, type, material: text(cue.material, 24), distance: text(cue.distance, 16),
          ...(typeof cue.gain === 'number' && Number.isFinite(cue.gain) ? { gain: Math.max(0, Math.min(1, cue.gain)) } : {}),
          ...(typeof cue.pan === 'number' && Number.isFinite(cue.pan) ? { pan: Math.max(-.95, Math.min(.95, cue.pan)) } : {}),
          ...(cue.accent === true ? { accent: true } : {}),
        });
      }
      if (cues.length) row.foley = cues;
    }
    const emotion = text(s.emotion, 40);
    if (emotion) row.emotion = emotion;
    const vtype = visualTypes.has(s.visualType) ? s.visualType : 'code';
    if (vtype !== 'code') row.visualType = vtype;
    const clipAsset = slug.test(s.clipAsset || '') ? s.clipAsset : '';
    if (clipAsset) row.clipAsset = clipAsset;
    const clipAudioMode = clipAudioModes.has(s.clipAudioMode) ? s.clipAudioMode : '';
    if (clipAudioMode && clipAudioMode !== 'mute') row.clipAudioMode = clipAudioMode;
    const docPreset = docPresets.has(s.docPreset || '') ? (s.docPreset || '') : '';
    if (docPreset) row.docPreset = docPreset;
    const videoPrompt = text(s.videoPrompt, 3200);
    if (videoPrompt) row.videoPrompt = videoPrompt;
    const vd = Number(s.voiceDuration);
    if (Number.isFinite(vd) && vd > 0 && vd <= 180) row.voiceDuration = Math.round(vd * 100) / 100;
    return row;
  });
  if (new Set(shots.map(s => s.id)).size !== shots.length) throw problem(400, 'รหัสช็อตซ้ำ');
  if (shots.reduce((sum, s) => sum + s.seconds, 0) > 600) throw problem(400, 'ความยาวรวมต้องไม่เกิน 10 นาที');
  return shots;
}

export function cleanGlossary(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = new Set();
  for (const row of input.slice(0, 80)) {
    const from = text(row?.from, 80);
    const to = text(row?.to, 120);
    if (!from || !to) continue;
    const key = from.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to });
  }
  return out;
}

export function cleanCharacters(input) {
  return cleanCastCharacters(input, { isValidVoiceId: isSynthVoiceId });
}

export function cleanSeriesHistory(input) {
  return cleanCastHistory(input, { isValidVoiceId: isSynthVoiceId });
}

export function makeEpisode(number = 1, input = {}) {
  const dur = Number(input.duration);
  const mode = durationModes.has(input.durationMode) ? input.durationMode : 'auto';
  return {
    id: slug.test(input.id || '') ? input.id : randomUUID(),
    number,
    title: text(input.title, 100) || ('ตอนที่ ' + number),
    summary: text(input.summary, 2000),
    durationMode: mode,
    duration: Number.isFinite(dur) && dur >= 4 && dur <= 600 ? Math.round(dur * 100) / 100 : 25,
    treatment: text(input.treatment, 16000),
    messages: Array.isArray(input.messages) ? input.messages.slice(-60) : [],
    shots: Array.isArray(input.shots) ? cleanShots(input.shots) : [],
    source: input.source || null,
    output: input.output || null,
    checkpoint: input.checkpoint || null,
    history: Array.isArray(input.history) ? input.history.slice(0, 20) : [],
    updatedAt: new Date().toISOString(),
  };
}

export function targetOf(project, episodeId) {
  if (project.type !== 'series') return project;
  const id = episodeId || project.activeEpisodeId || project.episodes?.[0]?.id;
  const ep = project.episodes?.find(e => e.id === id) || project.episodes?.[0];
  if (!ep) throw problem(404, 'ไม่พบตอนนี้ในซีรีส์');
  return ep;
}

export function shotsDuration(target) {
  const shots = target?.shots || [];
  if (!shots.length) return 0;
  return Math.round(shots.reduce((sum, s) => sum + Number(s.seconds || 0), 0) * 100) / 100;
}

function normalizeProject(raw) {
  const p = { ...raw };
  p.type = profileTypes.has(p.type) ? p.type : 'standalone';
  p.durationMode = durationModes.has(p.durationMode) ? p.durationMode : (p.output ? 'fixed' : 'auto');
  p.pacing = pacingModes.has(p.pacing) ? p.pacing : (p.ratio === '9:16' ? 'snappy' : 'balanced');
  p.captionStyle = captionStyles.has(p.captionStyle) ? p.captionStyle : 'kinetic';
  p.lookPreset = lookPresets.has(p.lookPreset) ? p.lookPreset : 'auto';
  p.visualMode = visualModes.has(p.visualMode) ? p.visualMode : 'code';
  p.aiEffort = aiEffortModes.has(p.aiEffort) ? p.aiEffort : 'high';
  p.audioMode = normalizeAudioMode(p.audioMode);
  p.musicPalette = musicPaletteIds.has(p.musicPalette || '') ? (p.musicPalette || '') : '';
  p.masterStoryboardAsset = slug.test(p.masterStoryboardAsset || '') ? p.masterStoryboardAsset : '';
  p.voice = mapLegacyVoice(p.voice);
  p.voiceStyle = text(p.voiceStyle ?? '', 500);
  p.bgmMode = bgmModes.has(p.bgmMode) ? p.bgmMode : (p.music ? 'upload' : 'auto');
  if (!Array.isArray(p.messages)) {
    p.messages = p.brief ? [{ id: randomUUID(), role: 'user', text: p.brief, at: p.updatedAt || new Date().toISOString() }] : [];
  }
  if (!p.series || typeof p.series !== 'object') {
    p.series = { premise: '', characters: [], castHistory: [] };
  } else {
    p.series = {
      premise: text(p.series.premise, 4000),
      characters: cleanCharacters(p.series.characters),
      castHistory: cleanSeriesHistory(p.series.castHistory),
    };
  }
  if (p.type === 'series') {
    if (!Array.isArray(p.episodes) || !p.episodes.length) {
      p.episodes = [makeEpisode(1, { title: 'ตอนที่ 1', durationMode: p.durationMode, duration: p.duration || 25 })];
    } else {
      p.episodes = p.episodes.map((ep, i) => ({
        ...ep,
        number: Number(ep.number) || (i + 1),
        durationMode: durationModes.has(ep.durationMode) ? ep.durationMode : (ep.output ? 'fixed' : 'auto'),
        shots: Array.isArray(ep.shots) ? ep.shots : [],
        messages: Array.isArray(ep.messages) ? ep.messages : [],
        history: Array.isArray(ep.history) ? ep.history : [],
      }));
    }
    if (!p.episodes.some(e => e.id === p.activeEpisodeId)) p.activeEpisodeId = p.episodes[0].id;
  } else if (!Array.isArray(p.episodes)) {
    p.episodes = [];
    p.activeEpisodeId = '';
  }
  if (!Array.isArray(p.assets)) p.assets = [];
  if (!Array.isArray(p.history)) p.history = [];
  if (!Array.isArray(p.shots)) p.shots = [];
  p.glossary = cleanGlossary(p.glossary);
  if (!p.checkpoint || typeof p.checkpoint !== 'object') p.checkpoint = null;
  return p;
}

export async function catalog() {
  const rows = [];
  for (const [folder, personal] of [['styles', false], ['my-styles', true]]) {
    const dirs = await readdir(path.join(root, folder), { withFileTypes: true }).catch(e => {
      if (e.code === 'ENOENT') return [];
      throw e;
    });
    await Promise.all(dirs.filter(d => d.isDirectory() && slug.test(d.name)).map(async d => {
      const p = path.join(root, folder, d.name);
      const data = await json(path.join(p, 'style.json')).catch(e => {
        if (e.code === 'ENOENT' || (personal && e instanceof SyntaxError)) return null;
        throw e;
      });
      if (!data || typeof data.en !== 'string') return;
      const key = personal ? 'my-' + d.name : d.name;
      const hasPoster = await lstat(path.join(p, personal ? 'styleframe.jpg' : 'poster.jpg'))
        .then(s => s.isFile()).catch(() => false);
      rows.push({
        key, slug: d.name, name: data.en, cn: data.cn || '', personal, number: data.num || '',
        category: personal ? 'My styles' : data.category_en || 'Other',
        description: (data.uses || []).slice(0, 4).join(' · ') || data.line || '',
        needs: Array.isArray(data.needs) ? data.needs : [],
        defaultFps: [24, 25, 30, 60].includes(Number(data.defaultFps)) ? Number(data.defaultFps) : 24,
        grain: Number.isFinite(Number(data.grain)) ? Number(data.grain) : 0,
        musicPalette: typeof data.musicPalette === 'string' ? data.musicPalette : '',
        renderer: typeof data.renderer === 'string' ? data.renderer : '',
        hasEngine: Boolean(data.hasEngine),
        ...(typeof data.visualRevision === 'string' && data.visualRevision ? { visualRevision: data.visualRevision } : {}),
        poster: hasPoster ? '/posters/' + key : personal ? '' : fallbackRepo + d.name + '/poster.jpg',
        demo: personal ? '' : 'https://lemomo-ai.github.io/lemo-opuscar-films/' + d.name + '.mp4',
        featured: personal ? -1 : (featured.includes(d.name) ? featured.indexOf(d.name) : 99),
      });
    }));
  }
  return rows.sort((a, b) => a.featured - b.featured || Number(a.number) - Number(b.number) || a.name.localeCompare(b.name));
}

export const findStyle = (styles, key) => styles.find(s => s.key === key);

async function insertProject(project) {
  const dir = projectDir(project.id);
  await mkdir(dir, { recursive: true });
  await mkdir(path.join(dir, 'assets'), { recursive: true });
  await mkdir(path.join(dir, 'runs'), { recursive: true });
  await atomicJson(path.join(dir, 'studio.json'), project);
  return project;
}

export async function createProject(input, styles = []) {
  const type = profileTypes.has(input?.type) ? input.type : 'standalone';
  const preset = text(input?.preset, 40);
  const settings = await readStudioSettings().catch(() => ({}));
  const defaultVoice = settings.geminiApiKey ? 'gemini-Orus' : 'clone-him';

  let presetStyle = 'watercolor';
  let presetLook = 'auto';
  let presetVoiceStyle = settings.geminiStylePrompt || '';
  let presetPacing = '';
  let presetVisualMode = 'code';
  let presetFps = 24;
  if (preset === 'hd-2d') {
    presetStyle = 'hd-2d';
    presetLook = 'auto';
    presetVoiceStyle = 'storyteller';
    presetPacing = 'balanced';
    presetVisualMode = 'code';
    presetFps = 30;
  } else if (preset === 'ai-cinema') {
    presetStyle = 'watercolor';
    presetLook = 'warm-cinema';
    presetVisualMode = 'ai-cinema';
  } else if (preset === 'stickman-flow') {
    presetStyle = 'stick-explainer';
    presetLook = 'vibrant-toon';
    presetVoiceStyle = 'comedy';
    presetPacing = 'snappy';
    presetVisualMode = 'ai-cinema';
  } else if (preset === 'netflix-doc') {
    presetStyle = 'dark-documentary';
    presetLook = 'netflix-dark';
    presetVoiceStyle = 'netflix-doc';
    presetPacing = 'balanced';
  } else if (preset === 'hybrid') {
    presetStyle = 'watercolor';
    presetLook = 'warm-cinema';
    presetVisualMode = 'ai-cinema';
  }

  const styleKey = input?.style && (!styles.length || findStyle(styles, input.style))
    ? input.style
    : (!styles.length || findStyle(styles, presetStyle) ? presetStyle : 'watercolor');
  const ratio = Object.hasOwn(ratios, input?.ratio) ? input.ratio : '16:9';
  const quality = Object.hasOwn(ratios[ratio], input?.quality) ? input.quality : 'fhd';
  const fps = [24, 25, 30, 60].includes(Number(input?.fps)) ? Number(input.fps) : presetFps;
  const dur = Number(input?.duration);
  const durationMode = durationModes.has(input?.durationMode) ? input.durationMode : 'auto';
  const duration = Number.isFinite(dur) && dur >= 4 && dur <= 600 ? Math.round(dur * 100) / 100 : 25;
  const pacing = pacingModes.has(input?.pacing) ? input.pacing : (presetPacing || (ratio === '9:16' ? 'snappy' : 'balanced'));
  const captionStyle = captionStyles.has(input?.captionStyle) ? input.captionStyle : 'kinetic';
  const voice = isDynamicVoiceId(input?.voice) ? input.voice : defaultVoice;
  const bgmMode = bgmModes.has(input?.bgmMode) ? input.bgmMode : 'auto';
  const now = new Date().toISOString();
  const series = {
    premise: text(input?.series?.premise || input?.premise, 4000),
    characters: cleanCharacters(input?.series?.characters || input?.characters),
    castHistory: cleanSeriesHistory(input?.series?.castHistory),
  };
  const episodes = type === 'series'
    ? [makeEpisode(1, { title: text(input?.firstEpisodeTitle, 100) || 'ตอนที่ 1', durationMode, duration })]
    : [];
  const project = normalizeProject({
    id: 'p-' + randomUUID().slice(0, 8),
    title: text(input?.title, 100) || (type === 'series' ? 'ซีรีส์ใหม่' : 'คลิปสั้นใหม่'),
    type,
    brief: text(input?.brief, 30000),
    treatment: '',
    style: styleKey,
    durationMode,
    duration,
    pacing,
    captionStyle,
    lookPreset: lookPresets.has(input?.lookPreset) ? input.lookPreset : presetLook,
    visualMode: visualModes.has(input?.visualMode) ? input.visualMode : presetVisualMode,
    aiEffort: aiEffortModes.has(input?.aiEffort) ? input.aiEffort : 'high',
    audioMode: normalizeAudioMode(input?.audioMode),
    musicPalette: musicPaletteIds.has(input?.musicPalette || '') ? (input.musicPalette || '') : '',
    masterStoryboardAsset: '',
    ratio,
    quality,
    fps,
    language: text(input?.language, 50) || 'ไทย',
    model: '',
    voice,
    voiceStyle: text(input?.voiceStyle ?? presetVoiceStyle, 500),
    bgmMode,
    captions: input?.captions !== false,
    narration: '',
    music: '',
    series,
    episodes,
    activeEpisodeId: episodes[0]?.id || '',
    messages: [],
    shots: [],
    assets: [],
    history: [],
    source: null,
    output: null,
    revision: 0,
    createdAt: now,
    updatedAt: now,
  });
  return insertProject(project);
}

export async function deleteProject(id) {
  if (!slug.test(id)) throw problem(404, 'ไม่พบโปรไฟล์');
  const dir = projectDir(id);
  const info = await lstat(dir).catch(() => null);
  if (!info?.isDirectory()) throw problem(404, 'ไม่พบโปรไฟล์');
  await rm(dir, { recursive: true, force: true });
}

export async function seed() {
  await mkdir(films, { recursive: true });
}

export async function readProject(id) {
  if (!slug.test(id)) throw problem(404, 'ไม่พบโปรไฟล์');
  try {
    const dir = projectDir(id);
    if (!(await lstat(dir)).isDirectory() || !(await lstat(path.join(dir, 'studio.json'))).isFile()) throw problem(404, 'ไม่พบโปรไฟล์');
    return normalizeProject(await json(path.join(dir, 'studio.json')));
  } catch (e) {
    if (e.code === 'ENOENT') throw problem(404, 'ไม่พบโปรไฟล์');
    throw e;
  }
}

export async function projects() {
  await mkdir(films, { recursive: true });
  const dirs = await readdir(films, { withFileTypes: true });
  const records = await Promise.all(dirs.filter(d => d.isDirectory() && d.name.startsWith('studio-')).map(async d => {
    try { return await readProject(d.name.slice(7)); }
    catch (e) {
      if (e.status === 404) return null;
      console.error('Studio: skipping corrupted project', d.name, e.message);
      return null;
    }
  }));
  return records.filter(Boolean).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function persist(p) {
  return atomicJson(path.join(projectDir(p.id), 'studio.json'), p);
}

export function updateProject(project, input, styles) {
  if (input.revision !== undefined && input.revision !== project.revision) {
    throw problem(409, 'โปรไฟล์มีการเปลี่ยนแปลง กรุณาโหลดใหม่');
  }
  const style = input.style ?? project.style;
  const ratio = input.ratio ?? project.ratio;
  const quality = input.quality ?? project.quality;
  const fps = Number(input.fps ?? project.fps);
  const durationMode = durationModes.has(input.durationMode) ? input.durationMode : (project.durationMode || 'auto');
  const duration = Number(input.duration ?? project.duration);
  const model = text(input.model ?? project.model, 100);
  if (!findStyle(styles, style) || !Object.hasOwn(ratios, ratio) || !Object.hasOwn(ratios[ratio], quality) ||
      ![24, 25, 30, 60].includes(fps) || !Number.isFinite(duration) || duration < 4 || duration > 600) {
    throw problem(400, 'ตรวจสไตล์ สัดส่วน เฟรมเรต และความยาวของโปรไฟล์');
  }
  const voice = isDynamicVoiceId(input.voice) ? input.voice : mapLegacyVoice(project.voice);
  const bgmMode = bgmModes.has(input.bgmMode) ? input.bgmMode : (project.bgmMode || 'auto');
  const pacing = pacingModes.has(input.pacing) ? input.pacing : (project.pacing || (ratio === '9:16' ? 'snappy' : 'balanced'));
  const captionStyle = captionStyles.has(input.captionStyle) ? input.captionStyle : (project.captionStyle || 'kinetic');
  const lookPreset = lookPresets.has(input.lookPreset) ? input.lookPreset : (project.lookPreset || 'auto');
  const visualMode = visualModes.has(input.visualMode) ? input.visualMode : (project.visualMode || 'code');
  const aiEffort = aiEffortModes.has(input.aiEffort) ? input.aiEffort : (project.aiEffort || 'high');
  const musicPalette = input.musicPalette !== undefined
    ? (musicPaletteIds.has(input.musicPalette || '') ? (input.musicPalette || '') : '')
    : (project.musicPalette || '');
  const next = {
    ...project,
    title: text(input.title ?? project.title, 100) || project.title,
    brief: text(input.brief ?? project.brief, 30000),
    treatment: text(input.treatment ?? project.treatment, 16000),
    style, ratio, quality, fps,
    visualMode,
    aiEffort,
    musicPalette,
    audioMode: audioModes.has(input.audioMode) ? input.audioMode : normalizeAudioMode(project.audioMode),
    durationMode,
    duration: Math.round(duration * 100) / 100,
    pacing,
    captionStyle,
    lookPreset,
    masterStoryboardAsset: input.masterStoryboardAsset !== undefined
      ? (slug.test(input.masterStoryboardAsset || '') && project.assets.some(a => a.id === input.masterStoryboardAsset) ? input.masterStoryboardAsset : '')
      : (project.masterStoryboardAsset || ''),
    language: text(input.language ?? project.language, 50) || 'ไทย',
    model: /^[a-z0-9][a-z0-9._-]{0,99}$/i.test(model) ? model : '',
    voice,
    voiceStyle: input.voiceStyle !== undefined ? text(input.voiceStyle, 500) : text(project.voiceStyle ?? '', 500),
    bgmMode,
    captions: input.captions === undefined ? project.captions : Boolean(input.captions),
  };
  if (input.shots !== undefined) {
    next.shots = cleanShots(input.shots);
  } else if (voice !== project.voice && isSynthVoiceId(voice)) {
    // When user switches main project voice (e.g. clone-him -> gemini-Orus),
    // automatically clear stale per-shot speaker overrides that matched the old default voice
    // (or all shots if every spoken shot was uniformly locked to one legacy voice).
    const syncList = shots => {
      if (!Array.isArray(shots) || !shots.length) return shots;
      const spoken = shots.filter(s => s.speaker !== 'none' && String(s.voice || s.say || '').trim());
      const nonEmpty = spoken.filter(s => s.speaker && s.speaker !== 'none');
      // Only treat as legacy uniform lock when EVERY spoken shot has the same explicit speaker override
      const uniformSingle = spoken.length > 0 && nonEmpty.length === spoken.length && new Set(nonEmpty.map(s => s.speaker)).size === 1
        ? nonEmpty[0].speaker
        : '';
      return shots.map(s => {
        if (!s.speaker || s.speaker === 'none') return s;
        if (s.speaker === project.voice || (uniformSingle && s.speaker === uniformSingle)) {
          const copy = { ...s };
          delete copy.speaker;
          return copy;
        }
        return s;
      });
    };
    next.shots = syncList(next.shots);
    if (next.type === 'series' && Array.isArray(next.episodes)) {
      next.episodes = next.episodes.map(ep => ({ ...ep, shots: syncList(ep.shots) }));
    }
  }
  if (input.glossary !== undefined) next.glossary = cleanGlossary(input.glossary);
  if (input.series !== undefined) {
    const prevById = new Map((project.series?.characters || []).map(c => [c.id, c]));
    const mergedIncoming = Array.isArray(input.series?.characters)
      ? input.series.characters.map(c => {
          const prev = c?.id ? prevById.get(c.id) : null;
          if (!prev) return c;
          return {
            ...prev,
            ...c,
            portraits: c.portraits !== undefined ? c.portraits : prev.portraits,
            events: c.events !== undefined ? c.events : prev.events,
            variants: c.variants !== undefined ? c.variants : prev.variants,
            relationships: c.relationships !== undefined ? c.relationships : prev.relationships,
          };
        })
      : (project.series?.characters || []);
    next.series = {
      premise: input.series?.premise !== undefined ? text(input.series.premise, 4000) : (project.series?.premise || ''),
      characters: cleanCharacters(mergedIncoming),
      castHistory: input.series?.castHistory !== undefined
        ? cleanSeriesHistory(input.series.castHistory)
        : cleanSeriesHistory(project.series?.castHistory),
    };
  }
  if (project.type === 'series' && input.activeEpisodeId && project.episodes.some(e => e.id === input.activeEpisodeId)) {
    next.activeEpisodeId = input.activeEpisodeId;
  }
  for (const role of ['narration', 'music']) {
    const val = input[role] ?? project[role];
    next[role] = project.assets.some(a => a.id === val && a.type.startsWith('audio/')) ? val : '';
  }
  next.revision = project.revision + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function addEpisode(project, input = {}) {
  if (project.type !== 'series') throw problem(400, 'โปรไฟล์นี้ไม่ได้เป็นแบบซีรีส์รายตอน');
  if (project.episodes.length >= 50) throw problem(400, 'เพิ่มได้สูงสุด 50 ตอนต่อซีรีส์');
  const nextNum = project.episodes.reduce((m, e) => Math.max(m, Number(e.number) || 0), 0) + 1;
  const ep = makeEpisode(nextNum, {
    title: text(input.title, 100) || ('ตอนที่ ' + nextNum),
    summary: text(input.summary, 2000),
    durationMode: durationModes.has(input.durationMode) ? input.durationMode : (project.durationMode || 'auto'),
    duration: Number(input.duration) || project.duration || 25,
  });
  return {
    ...project,
    episodes: [...project.episodes, ep],
    activeEpisodeId: ep.id,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
  };
}

export function updateEpisode(project, epId, input = {}) {
  if (project.type !== 'series') throw problem(400, 'โปรไฟล์นี้ไม่ได้เป็นแบบซีรีส์รายตอน');
  if (input.revision !== undefined && input.revision !== project.revision) {
    throw problem(409, 'โปรไฟล์มีการเปลี่ยนแปลง กรุณาโหลดใหม่');
  }
  const idx = project.episodes.findIndex(e => e.id === epId);
  if (idx < 0) throw problem(404, 'ไม่พบตอนที่เลือก');
  const cur = project.episodes[idx];
  const dur = Number(input.duration ?? cur.duration);
  if (input.duration !== undefined && (!Number.isFinite(dur) || dur < 4 || dur > 600)) {
    throw problem(400, 'ความยาวต้องอยู่ระหว่าง 4–600 วินาที');
  }
  const mode = durationModes.has(input.durationMode) ? input.durationMode : (cur.durationMode || 'auto');
  const updated = {
    ...cur,
    title: text(input.title ?? cur.title, 100) || cur.title,
    summary: text(input.summary ?? cur.summary, 2000),
    treatment: input.treatment !== undefined ? text(input.treatment, 16000) : (cur.treatment || ''),
    durationMode: mode,
    duration: Number.isFinite(dur) && dur >= 4 && dur <= 600 ? Math.round(dur * 100) / 100 : cur.duration,
    shots: input.shots !== undefined ? cleanShots(input.shots) : cur.shots,
    updatedAt: new Date().toISOString(),
  };
  const episodes = [...project.episodes];
  episodes[idx] = updated;
  return { ...project, episodes, revision: project.revision + 1, updatedAt: updated.updatedAt };
}

export function deleteEpisode(project, epId) {
  if (project.type !== 'series') throw problem(400, 'โปรไฟล์นี้ไม่ได้เป็นแบบซีรีส์รายตอน');
  if (project.episodes.length <= 1) throw problem(400, 'ต้องมีอย่างน้อย 1 ตอนในซีรีส์');
  const episodes = project.episodes.filter(e => e.id !== epId);
  if (episodes.length === project.episodes.length) throw problem(404, 'ไม่พบตอนที่เลือก');
  return {
    ...project,
    episodes,
    activeEpisodeId: episodes.some(e => e.id === project.activeEpisodeId) ? project.activeEpisodeId : episodes[0].id,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
  };
}
