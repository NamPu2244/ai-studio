/**
 * Lemo Studio Frontend State, API Client, Audio Previews & Live Progress Helpers.
 */
export const icons = {
  spark: '<path d="M12 2c.6 6.3 3.7 9.4 10 10-6.3.6-9.4 3.7-10 10C11.4 15.7 8.3 12.6 2 12c6.3-.6 9.4-3.7 10-10Z"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M3 10h6M13 9h5M13 14h5"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/>',
  refresh: '<path d="M20 7v5h-5m4-3a7 7 0 1 0 .2 6"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
};

export const ic = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || '') + '</svg>';
export const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export function formatBubbleHtml(raw) {
  return esc(raw)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

export const app = document.querySelector('#app');
export const dialog = document.querySelector('#dialog');
export const notice = document.querySelector('#notice');

export const state = {
  view: 'hub',
  projects: [],
  styles: [],
  voices: [],
  flowStyles: [],
  flowPack: null,
  flowStylePick: 'stickman-3d',
  voiceMeta: {
    customRefs: [],
    voiceStylePresets: [],
    musicPalettes: [],
    gemini: { configured: false, maskedKey: '', model: 'gemini-3.8-flash-tts', stylePrompt: 'netflix-doc', availableModels: [], voices: [] },
    elevenlabs: { configured: false, maskedKey: '', model: 'eleven_v3', voices: [] },
  },
  recentDownloads: [],
  connection: {},
  activeId: '',
  chatDraft: '',
  chatMode: 'discuss',
  styleQuery: '',
  styleCat: '',
  castFilter: 'all',
  previewVoice: '',
  previewShotIdx: -1,
  previewMusic: false,
  lastRenderedJobId: '',
  lastRenderedRunning: false,
  openModalKind: '',
  pollFailCount: 0,
  wizard: { type: 'standalone', preset: 'hd-2d', title: '' },
};

let previewAudio = null;
let previewObjectUrl = '';
let noticeTimer = null;

export function notify(message, error = false) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle('error', error);
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 6500 : 3200);
}

export async function api(url, options = {}) {
  const { method = 'GET', data, file } = options;
  const headers = { 'X-Lemo-Studio': '1' };
  let body;
  if (file) { headers['X-File-Name'] = encodeURIComponent(file.name); body = file; }
  if (data !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(data); }
  const res = await fetch(url, { method, headers, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'ติดต่อ Lemo Studio ไม่สำเร็จ');
  return json;
}

export const currentProfile = () => state.projects.find(p => p.id === state.activeId) || null;
export const currentEpisode = p => (p?.type === 'series' ? (p.episodes.find(e => e.id === p.activeEpisodeId) || p.episodes[0]) : null);
export const activeTarget = p => (p?.type === 'series' ? currentEpisode(p) : p);
export const findStyle = key => state.styles.find(s => s.key === key) || state.styles[0];
export const voiceInfo = id => state.voices.find(v => v.id === id) || { id, label: id, previewable: false };
export const isRunning = p => p?.job?.status === 'running';
export const totalShotSeconds = target => Math.round((target?.shots || []).reduce((s, x) => s + (Number(x.seconds) || 0), 0) * 10) / 10;

export function formatElapsed(startedAt) {
  if (!startedAt) return '00:00';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const CAST_STATUS = {
  alive:   { label: 'ยังมีชีวิต', emoji: '🟢', cls: 'ok' },
  injured: { label: 'บาดเจ็บ', emoji: '🩹', cls: 'warn' },
  missing: { label: 'หายสาบสูญ', emoji: '❓', cls: 'warn' },
  dead:    { label: 'เสียชีวิต', emoji: '💀', cls: 'danger' },
  unknown: { label: 'ไม่ทราบชะตากรรม', emoji: '❔', cls: '' },
};

export function castStatusInfo(status) {
  return CAST_STATUS[status] || CAST_STATUS.alive;
}

export function castPortraitUrl(p, ch) {
  const styleKey = p?.style || 'default';
  const entry = ch?.portraits?.[styleKey];
  if (!entry?.file) return '';
  return '/api/projects/' + encodeURIComponent(p.id) + '/cast-portrait/' + encodeURIComponent(entry.file) +
    '?style=' + encodeURIComponent(styleKey) + '&v=' + encodeURIComponent(entry.updatedAt || '1');
}

export function voiceOptionsGrouped(list, selectedId) {
  const local = list.filter(v => v.provider === 'local');
  const gemini = list.filter(v => v.provider === 'gemini');
  const eleven = list.filter(v => v.provider === 'elevenlabs');
  const other = list.filter(v => v.provider !== 'local' && v.provider !== 'gemini' && v.provider !== 'elevenlabs');
  const opt = v => '<option value="' + esc(v.id) + '"' + (v.id === selectedId ? ' selected' : '') + '>' + esc(v.label) + '</option>';
  const hasCloud = gemini.length > 0 || eleven.length > 0;
  if (!hasCloud) return list.map(opt).join('');
  let html = '';
  if (gemini.length) html += '<optgroup label="Google Gemini TTS (อารมณ์ไทยสมจริง · แนะนำ)">' + gemini.map(opt).join('') + '</optgroup>';
  if (local.length) html += '<optgroup label="เสียงโคลนออฟไลน์ในเครื่อง (ฟรี)">' + local.map(opt).join('') + '</optgroup>';
  if (eleven.length) html += '<optgroup label="ElevenLabs v3">' + eleven.map(opt).join('') + '</optgroup>';
  if (other.length) html += '<optgroup label="อื่นๆ">' + other.map(opt).join('') + '</optgroup>';
  return html;
}

export function speakerOptionsHtml(selected) {
  const synthList = state.voices.filter(v => v.id !== 'upload' && v.id !== 'none');
  return '<option value=""' + (!selected ? ' selected' : '') + '>ใช้เสียงหลัก</option>' +
    voiceOptionsGrouped(synthList, selected) +
    '<option value="none"' + (selected === 'none' ? ' selected' : '') + '>เงียบ</option>';
}

export function voiceStylePresetsList() {
  const fromMeta = state.voiceMeta?.voiceStylePresets;
  if (Array.isArray(fromMeta) && fromMeta.length) return fromMeta;
  return [
    { id: '', label: 'ธรรมชาติทั่วไป (Default)', prompt: 'Speak naturally in crisp, expressive Thai with clear articulation.' },
    { id: 'netflix-doc', label: 'สารคดี Netflix (ลุ้นระทึก ดราม่า)', prompt: 'Narrate in Thai like a gripping Netflix investigative documentary narrator.' },
    { id: 'viral-short', label: 'คลิปสั้นไวรัล (กระชับ มีพลัง)', prompt: 'Speak in energetic, punchy Thai short-form creator style.' },
    { id: 'storyteller', label: 'นักเล่าเรื่อง (อบอุ่น ลื่นไหล)', prompt: 'Narrate in a warm, captivating Thai storyteller voice.' },
    { id: 'suspense', label: 'ระทึกขวัญ / ปริศนา (ทุ้ม กดดัน)', prompt: 'Speak in a low, tense, mysterious Thai thriller tone.' },
    { id: 'comedy', label: 'กวนๆ ตลก / การ์ตูน Stickman', prompt: 'Speak in playful, witty, expressive Thai conversational tone.' },
    { id: 'novel-drama', label: 'นิยาย / ไลท์โนเวล (อินตัวละคร)', prompt: 'Perform this Thai light-novel narration with vivid personality.' },
    { id: 'news-calm', label: 'ข่าวสืบสวน / วิเคราะห์ (สุขุม ชัดเจน)', prompt: 'Speak in a clear, authoritative, composed Thai news briefing tone.' },
  ];
}

export const TAG_CHIPS = [
  [' / ', 'พักสั้น /', true],
  [' ... ', 'พักจังหวะ ...', true],
  [' [pause 0.6s] ', 'พัก 0.6 วิ', true],
  ['[whisper] ', 'กระซิบ', false],
  ['[excited] ', 'ตื่นเต้น', false],
  ['[tired] ', 'ง่วง/เบื่อ', false],
  ['[dramatic] ', 'จริงจัง', false],
  ['[sarcastic] ', 'กวนๆ', false],
  ['[inner] ', 'เสียงในหัว', false],
  ['[sigh] ', 'ถอนหายใจ', false],
  ['[laugh] ', 'หัวเราะ', false],
];

export function tagBarHtml(targetAttr, disabled = false) {
  return '<div class="tag-bar">' +
    TAG_CHIPS.map(([token, label, isPause]) =>
      '<button type="button" class="tag-chip' + (isPause ? ' pause' : '') + '" data-action="insert-tag" data-value="' + esc(token) + '" ' + targetAttr + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>'
    ).join('') + '</div>';
}

export function estimateShotPace(shot, isLast = false) {
  const txt = String(shot?.say || shot?.voice || '').replace(/\[[^\[\]]{1,40}\]/g, ' ').replace(/\/+/g, ' ').trim();
  if (!txt || shot?.speaker === 'none') return { state: 'ok', label: 'ฉากภาพ' };
  if (shot.voiceDuration > 0) {
    return { state: 'ok', label: 'เสียงจริง ' + shot.voiceDuration.toFixed(1) + ' วิ' };
  }
  const baseChars = txt.replace(/[\s\p{M}]/gu, '').length;
  const hasThai = /[\u0E00-\u0E7F]/.test(txt);
  const est = baseChars / (hasThai ? 11.2 : 14.5) + 0.25 + (isLast ? 1.10 : 0.30);
  const sec = Number(shot.seconds) || 0;
  if (est > sec + 0.35) {
    return { state: 'warn', label: 'พูดราว ' + est.toFixed(1) + ' วิ (ระบบจะปรับเวลาให้พอดีอัตโนมัติ)' };
  }
  return { state: 'ok', label: 'จังหวะพอดี' };
}

export function upsertProfile(p) {
  const idx = state.projects.findIndex(x => x.id === p.id);
  if (idx < 0) state.projects.unshift(p);
  else state.projects[idx] = p;
}

/* ==================== AUDIO PREVIEWS & MODAL MEDIA CLEANUP ==================== */
export function stopVoicePreview() {
  if (previewAudio) { previewAudio.pause(); previewAudio.src = ''; previewAudio = null; }
  if (previewObjectUrl) { URL.revokeObjectURL(previewObjectUrl); previewObjectUrl = ''; }
  state.previewVoice = '';
  state.previewShotIdx = -1;
  state.previewMusic = false;
}

export function cleanupModalMedia() {
  dialog.querySelectorAll('video, audio').forEach(m => {
    try { m.pause(); m.removeAttribute('src'); m.load(); } catch { /* ignore */ }
  });
  state.openModalKind = '';
}
dialog.addEventListener('close', cleanupModalMedia);
dialog.addEventListener('click', e => {
  if (e.target === dialog) dialog.close();
});

export function syncAudioPreviewUI() {
  document.querySelectorAll('[data-action="preview-voice"]').forEach(btn => {
    const vid = btn.dataset.value;
    const playing = state.previewVoice === vid;
    btn.classList.toggle('playing', playing);
    btn.innerHTML = ic(playing ? 'stop' : 'volume') + '<span>' + (playing ? 'หยุดฟัง' : 'ทดสอบเสียง') + '</span>';
  });
  document.querySelectorAll('[data-action="preview-shot-voice"]').forEach(btn => {
    const idx = Number(btn.dataset.value);
    const playing = state.previewShotIdx === idx;
    btn.classList.toggle('playing', playing);
    btn.innerHTML = ic(playing ? 'stop' : 'volume');
  });
  document.querySelectorAll('[data-action="preview-music"]').forEach(btn => {
    const playing = state.previewMusic;
    btn.classList.toggle('accent', playing);
    btn.classList.toggle('soft', !playing);
    const label = btn.dataset.label || 'ฟังเพลง';
    btn.innerHTML = ic(playing ? 'stop' : 'volume') + ' ' + (playing ? 'หยุดเพลง' : esc(label));
  });
}

export async function playVoicePreview(voiceId) {
  if (state.previewVoice === voiceId && previewAudio) {
    stopVoicePreview();
    syncAudioPreviewUI();
    return;
  }
  stopVoicePreview();
  const info = voiceInfo(voiceId);
  if (!info.previewable) return notify('เสียงนี้ไม่มีตัวอย่างให้ฟัง', true);
  state.previewVoice = voiceId;
  const audio = new Audio('/api/voice-preview?voice=' + encodeURIComponent(voiceId) + '&t=' + Date.now());
  previewAudio = audio;
  audio.addEventListener('ended', () => { stopVoicePreview(); syncAudioPreviewUI(); });
  audio.addEventListener('error', () => { stopVoicePreview(); syncAudioPreviewUI(); notify('เล่นตัวอย่างเสียงไม่สำเร็จ', true); });
  syncAudioPreviewUI();
  try { await audio.play(); }
  catch (e) { stopVoicePreview(); syncAudioPreviewUI(); notify(e.message || 'เล่นตัวอย่างเสียงไม่สำเร็จ', true); }
}

export async function playShotVoicePreview(idx) {
  if (state.previewShotIdx === idx && previewAudio) {
    stopVoicePreview();
    syncAudioPreviewUI();
    return;
  }
  const p = currentProfile();
  const target = activeTarget(p);
  const sh = target?.shots?.[idx];
  if (!p || !sh || (!sh.voice && !sh.say)) return notify('ฉากนี้ยังไม่มีบทพูดให้ทดลองฟัง', true);
  stopVoicePreview();
  state.previewShotIdx = idx;
  syncAudioPreviewUI();
  notify('กำลังสร้างเสียงตัวอย่างฉากที่ ' + (idx + 1) + '…');
  try {
    const res = await fetch('/api/projects/' + encodeURIComponent(p.id) + '/shot-voice-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lemo-Studio': '1' },
      body: JSON.stringify({ voice: sh.voice, say: sh.say || '', speaker: sh.speaker || '', emotion: sh.emotion || '' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'สร้างเสียงตัวอย่างไม่สำเร็จ');
    }
    const blob = await res.blob();
    if (state.previewShotIdx !== idx) return;
    previewObjectUrl = URL.createObjectURL(blob);
    const audio = new Audio(previewObjectUrl);
    previewAudio = audio;
    audio.addEventListener('ended', () => { stopVoicePreview(); syncAudioPreviewUI(); });
    audio.addEventListener('error', () => { stopVoicePreview(); syncAudioPreviewUI(); notify('เล่นเสียงฉากนี้ไม่สำเร็จ', true); });
    await audio.play();
  } catch (e) {
    stopVoicePreview();
    syncAudioPreviewUI();
    notify(e.message || 'ทดลองฟังเสียงฉากนี้ไม่สำเร็จ', true);
  }
}

export async function playMusicPreview(projectId, assetId) {
  if (state.previewMusic && previewAudio) {
    stopVoicePreview();
    syncAudioPreviewUI();
    return;
  }
  stopVoicePreview();
  state.previewMusic = true;
  const audio = new Audio('/api/projects/' + encodeURIComponent(projectId) + '/assets/' + encodeURIComponent(assetId));
  previewAudio = audio;
  audio.addEventListener('ended', () => { stopVoicePreview(); syncAudioPreviewUI(); });
  audio.addEventListener('error', () => { stopVoicePreview(); syncAudioPreviewUI(); notify('เล่นเพลงตัวอย่างไม่สำเร็จ', true); });
  syncAudioPreviewUI();
  try { await audio.play(); }
  catch (e) { stopVoicePreview(); syncAudioPreviewUI(); notify(e.message || 'เล่นเพลงตัวอย่างไม่สำเร็จ', true); }
}

export function voiceSelectHtml(selectedId, selectAttr, disabled = false) {
  const info = voiceInfo(selectedId);
  const playing = state.previewVoice === selectedId;
  return '<div class="voice-row"><select ' + selectAttr + (disabled ? ' disabled' : '') + '>' +
    voiceOptionsGrouped(state.voices, selectedId) +
    '</select><button type="button" class="voice-preview-btn' + (playing ? ' playing' : '') + '" data-action="preview-voice" data-value="' + esc(selectedId) + '"' +
    (disabled ? ' disabled' : '') + (info.previewable ? '' : ' hidden') + '>' +
    ic(playing ? 'stop' : 'volume') + '<span>' + (playing ? 'หยุดฟัง' : 'ทดสอบเสียง') + '</span></button></div>';
}

/* ==================== FRIENDLY PROGRESS HELPERS ==================== */
export function friendlyJobTitle(job) {
  if (!job) return 'กำลังทำงาน…';
  if (job.stage === 'canceling') return 'กำลังหยุดการทำงาน…';
  if (job.kind === 'discuss') return 'ผู้กำกับ AI กำลังคิดไอเดียและตอบกลับ';
  if (job.kind === 'split-chapter') return 'กำลังอ่านนิยายทั้งบทและแยกเป็นซีรีส์หลาย EP';
  if (job.kind === 'plan') return 'กำลังวางสตอรีบอร์ดให้เหมาะกับเรื่องของคุณ';
  if (job.kind === 'revise-shot') return 'กำลังแก้ภาพเฉพาะฉากที่เลือก';
  if (job.kind === 'retake-voice') return 'กำลังอัดเสียงพากย์ใหม่เฉพาะฉากที่เลือก';
  if (job.kind === 'rerender') return 'กำลังอัปเดตเสียงและเรนเดอร์วิดีโอใหม่';
  if (job.kind === 'resume') return 'กำลังทำต่อจากจุดที่บันทึกไว้';
  return 'กำลังสร้างวิดีโอของคุณ';
}

export function friendlyJobSub(job) {
  if (!job) return 'กรุณารอสักครู่…';
  return job.statusText || 'กำลังเตรียมขั้นตอนถัดไป…';
}

export function progressStepsHtml(job) {
  if (!job) return '';
  let steps;
  let activeIdx = 0;
  if (job.kind === 'discuss') {
    steps = ['1. อ่านไอเดีย & บริบท', '2. วางแนวทางผู้กำกับ', '3. ตอบกลับในแชท'];
    activeIdx = job.stage === 'finishing' ? 2 : job.stage === 'planning' ? 1 : 0;
  } else if (job.kind === 'split-chapter') {
    steps = ['1. อ่านนิยายทั้งบท', '2. แบ่ง EP & ดึงตัวละคร', '3. วางสตอรีบอร์ดทุกตอน'];
    activeIdx = job.stage === 'finishing' ? 2 : job.stage === 'planning' ? 1 : 0;
  } else if (job.kind === 'plan') {
    steps = ['1. อ่านไอเดีย', '2. วางฉากและจังหวะ', '3. จัดลงสตอรีบอร์ด'];
    activeIdx = job.stage === 'finishing' ? 2 : job.stage === 'planning' ? 1 : 0;
  } else if (job.kind === 'rerender') {
    steps = ['1. พากย์เสียง', '2. เรนเดอร์ภาพ', '3. ผสมเสียง'];
    activeIdx = (job.stage === 'audio' || job.stage === 'checking') ? 2 : job.stage === 'rendering' ? 1 : 0;
  } else {
    steps = ['1. สตอรีบอร์ด', '2. พากย์เสียงจริง', '3. วาดฉาก & QA', '4. เรนเดอร์วิดีโอ'];
    activeIdx = (job.stage === 'rendering' || job.stage === 'audio' || job.stage === 'checking') ? 3
      : (job.stage === 'agent' || job.stage === 'qa') ? 2
      : job.stage === 'voice' ? 1 : 0;
  }
  return '<div class="progress-steps" data-live-steps>' + steps.map((label, i) =>
    '<span class="progress-step ' + (i < activeIdx ? 'done' : i === activeIdx ? 'active' : '') + '">' + esc(label) + '</span>').join('') + '</div>';
}

export function syncLiveProgress(p) {
  const job = p?.job;
  if (!job) return;
  const pct = Math.min(100, Math.max(5, Number(job.progress) || 8));
  document.querySelectorAll('[data-live-progress]').forEach(el => { el.value = pct; });
  document.querySelectorAll('[data-live-title]').forEach(el => { el.textContent = friendlyJobTitle(job); });
  document.querySelectorAll('[data-live-status]').forEach(el => { el.textContent = friendlyJobSub(job); });
  document.querySelectorAll('[data-live-pct]').forEach(el => { el.textContent = pct + '%'; });
  document.querySelectorAll('[data-live-elapsed]').forEach(el => { el.textContent = formatElapsed(job.startedAt); });
  document.querySelectorAll('[data-live-steps]').forEach(el => {
    const tmp = document.createElement('div');
    tmp.innerHTML = progressStepsHtml(job);
    el.replaceWith(tmp.firstElementChild);
  });
  const liveLog = document.querySelector('#live-log-box');
  if (liveLog && dialog.open && state.openModalKind === 'logs') {
    liveLog.textContent = (job.log || []).join('\n') || 'กำลังรอข้อมูล…';
    liveLog.scrollTop = liveLog.scrollHeight;
  }
}
