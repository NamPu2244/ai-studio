/**
 * Lemo Studio Modals: Style Gallery, Voice Hub, Google Flow, Storyboard Fullscreen,
 * Settings, Cast Bible, Episodes, Telemetry & Logs, System & Effort Tiering.
 */
import {
  activeTarget,
  castPortraitUrl,
  castStatusInfo,
  cleanupModalMedia,
  currentProfile,
  dialog,
  esc,
  findStyle,
  formatElapsed,
  ic,
  isRunning,
  speakerOptionsHtml,
  state,
  tagBarHtml,
  voiceSelectHtml,
  voiceStylePresetsList,
} from './state.js';

export function openModal(title, html, wide = false, kind = '') {
  cleanupModalMedia();
  state.openModalKind = kind;
  dialog.className = wide ? 'wide' : '';
  dialog.innerHTML = '<div class="modal-head"><h2 id="dialog-title">' + esc(title) + '</h2>' +
    '<button type="button" class="icon-btn" data-action="close-modal" aria-label="ปิด">' + ic('close') + '</button></div>' +
    '<div class="modal-body">' + html + '</div>';
  if (!dialog.open) dialog.showModal();
}

export function styleGalleryHtml(activeKey) {
  const cats = [...new Set(state.styles.map(s => s.category))].sort((a, b) => (a === 'My styles' ? -1 : b === 'My styles' ? 1 : a.localeCompare(b)));
  const q = state.styleQuery.trim().toLowerCase();
  const rows = state.styles.filter(s => (!state.styleCat || s.category === state.styleCat) &&
    (!q || [s.name, s.cn, s.category, s.slug, s.description].join(' ').toLowerCase().includes(q)));
  return '<div class="filter-bar"><input type="search" id="style-search" placeholder="ค้นหาสไตล์ เช่น Watercolor, Anime, Neon, Impasto…" value="' + esc(state.styleQuery) + '">' +
    '<select id="style-cat"><option value="">ทุกหมวด (' + state.styles.length + ')</option>' +
    cats.map(c => '<option value="' + esc(c) + '"' + (state.styleCat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
    '</select></div><div class="style-grid" id="style-grid">' +
    rows.map(s => {
      const badges = [];
      if (s.needs?.includes('image-generation')) badges.push('<span class="style-badge ai" title="ใช้ Image Generator สร้างภาพประกอบ">✦ AI Art</span>');
      if (s.renderer === 'three') badges.push('<span class="style-badge d3">3D</span>');
      if (s.defaultFps && s.defaultFps !== 24) badges.push('<span class="style-badge fps">' + s.defaultFps + ' fps</span>');
      if (s.hasEngine) badges.push('<span class="style-badge">Engine</span>');
      return '<div class="style-card-wrap">' +
        (s.demo ? '<button type="button" class="style-demo-btn" data-action="preview-style-demo" data-value="' + esc(s.key) + '">▶ เดโม</button>' : '') +
        '<button type="button" class="style-card" data-action="pick-style" data-value="' + esc(s.key) + '" aria-pressed="' + (s.key === activeKey) + '">' +
        (s.poster ? '<img src="' + esc(s.poster) + '" alt="" loading="lazy">' : '') +
        '<div class="style-card-info"><strong>' + esc(s.name) + '</strong><small>' + esc(s.category) + '</small>' +
        (badges.length ? '<div class="style-badges">' + badges.join('') + '</div>' : '') +
        '</div></button></div>';
    }).join('') + '</div>';
}

export function shotModalRowHtml(sh, i) {
  return '<div class="item-card modal-shot-row" data-shot-id="' + esc(sh.id || '') + '" data-voice-dur="' + esc(sh.voiceDuration || '') + '" data-shot-mood="' + esc(sh.mood || '') + '" data-vtype="' + esc(sh.visualType || 'code') + '" data-clip-asset="' + esc(sh.clipAsset || '') + '" data-clip-audio="' + esc(sh.clipAudioMode || 'mute') + '" data-doc-preset="' + esc(sh.docPreset || '') + '" data-video-prompt="' + esc(sh.videoPrompt || '') + '">' +
    '<div class="item-row"><strong class="modal-shot-label">ฉาก ' + (i + 1) + '</strong>' +
    '<div style="display:flex;gap:4px">' +
    '<button type="button" class="icon-btn xs" data-action="modal-shot-up" title="เลื่อนขึ้น">' + ic('up') + '</button>' +
    '<button type="button" class="icon-btn xs" data-action="modal-shot-down" title="เลื่อนลง">' + ic('down') + '</button>' +
    '<button type="button" class="icon-btn xs" data-action="modal-del-shot" title="ลบฉากนี้">' + ic('trash') + '</button></div></div>' +
    '<div class="row-3">' +
    '<label class="field">ชื่อฉาก<input name="stitle" value="' + esc(sh.title || '') + '" placeholder="ชื่อฉาก"></label>' +
    '<label class="field">ผู้พูด<select name="sspeaker">' +
    speakerOptionsHtml(sh.speaker || '') + '</select></label>' +
    '<label class="field">ความยาว (วินาที)<input type="number" step="0.5" min="0.5" max="180" name="ssec" value="' + esc(sh.seconds || 4) + '"></label></div>' +
    '<label class="field">ภาพและมุมกล้องในฉาก<textarea name="svis" rows="2">' + esc(sh.visual || '') + '</textarea></label>' +
    '<div class="row-2">' +
    '<label class="field">บทพูด (แสดงในซับไตเติล)<textarea name="svoice" rows="3">' + esc(sh.voice || '') + '</textarea></label>' +
    '<div class="field"><span>คำอ่าน &amp; แท็กอารมณ์เสียง (say)</span>' +
    tagBarHtml('data-tag-target="modal-' + i + '"', false) +
    '<textarea name="ssay" data-modal-say="' + i + '" rows="2" placeholder="เช่น [whisper] เงียบๆ / [pause 0.5s] ฟังนะ…">' + esc(sh.say || '') + '</textarea></div></div>' +
    '<div class="row-3">' +
    '<label class="field">โทนอารมณ์หลัก (Emotion)<select name="semo">' +
    [['', 'ปกติ'], ['whisper', 'กระซิบ (whisper)'], ['excited', 'ตื่นเต้น (excited)'], ['tired', 'ง่วง/เบื่อ (tired)'], ['dramatic', 'จริงจัง (dramatic)'], ['sarcastic', 'กวนๆ (sarcastic)'], ['calm', 'อบอุ่น (calm)'], ['inner', 'เสียงในหัว (inner)'], ['angry', 'โกรธ/ดุดัน (angry)']].map(([k, lbl]) =>
      '<option value="' + k + '"' + ((sh.emotion || '') === k ? ' selected' : '') + '>' + lbl + '</option>'
    ).join('') + '</select></label>' +
    '<label class="field">มุมกล้อง (Camera)<input name="scam" value="' + esc(sh.camera || '') + '" placeholder="เช่น slow push-in"></label>' +
    '<label class="field">เสียงประกอบ (SFX)<input name="ssfx" value="' + esc(sh.sfx || '') + '" placeholder="เช่น กลอนโลหะคลิก"></label></div>' +
    '<div class="row-2"><label class="field">จังหวะดนตรี<select name="sscorebeat">' +
    [['', 'อัตโนมัติ'], ['open', 'เปิดทำนอง'], ['build', 'เพิ่มแรงส่ง'], ['hold', 'เว้นจังหวะ'], ['reveal', 'เฉลย'], ['resolve', 'คลี่คลาย'], ['mute', 'พักดนตรี']].map(([id, label]) =>
      '<option value="' + id + '"' + ((sh.scoreBeat || '') === id ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></label><label class="field">บรรยากาศ<select name="sambience">' +
    [['', 'อัตโนมัติ'], ['rain', 'ฝนกลางแจ้ง'], ['rain-inside', 'ฝนจากในอาคาร'], ['wind', 'ลมกับต้นไม้'], ['night', 'กลางคืนกลางแจ้ง'], ['room', 'เสียงภายในห้อง'], ['silence', 'ไม่มีเสียงบรรยากาศ']].map(([id, label]) =>
      '<option value="' + id + '"' + ((sh.ambience || '') === id ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></label></div></div>';
}

export function renumberModalShots() {
  document.querySelectorAll('#modal-shots-list .modal-shot-label').forEach((el, idx) => {
    el.textContent = 'ฉาก ' + (idx + 1);
  });
}

export function glossaryRowHtml(g = { from: '', to: '' }) {
  return '<div class="glossary-row">' +
    '<input name="gfrom" value="' + esc(g.from || '') + '" placeholder="คำเดิม เช่น Aeon หรือ AI">' +
    '<input name="gto" value="' + esc(g.to || '') + '" placeholder="คำอ่าน เช่น อีออน หรือ เอไอ">' +
    '<button type="button" class="icon-btn xs" data-action="del-glossary-row" title="ลบ">' + ic('trash') + '</button></div>';
}

function fmtSec(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0s';
  return (ms / 1000).toFixed(1) + 's';
}

export function metricsSummaryHtml(job) {
  const m = job?.metrics;
  if (!m) return '';
  const stages = m.stages || {};
  const calls = m.aiCalls || [];
  const stageLabels = [
    ['planMs', 'วางแผน'],
    ['voiceMs', 'เสียงพากย์'],
    ['visualMs', 'สร้างฉาก AI'],
    ['qaMs', 'ตรวจ QA'],
    ['renderMs', 'เรนเดอร์ภาพ'],
    ['audioMs', 'ดนตรี/SFX'],
    ['muxMs', 'ผสมไฟล์'],
    ['totalMs', 'รวมทั้งหมด'],
  ].filter(([k]) => stages[k] > 0);
  const totalIn = calls.reduce((s, c) => s + (Number(c.estInputTokens) || 0), 0);
  const totalOut = calls.reduce((s, c) => s + (Number(c.estOutputTokens) || 0), 0);
  const totalCached = calls.reduce((s, c) => s + (Number(c.cachedTokens) || 0), 0);
  if (!stageLabels.length && !calls.length) return '';

  return '<div class="item-card" id="live-metrics-box" style="margin-bottom:10px">' +
    '<div class="item-row"><strong>สถิติความเร็ว &amp; การใช้ Token (Telemetry)</strong>' +
    (calls.length
      ? '<span class="pill ok">In ~' + totalIn.toLocaleString() + ' · Out ~' + totalOut.toLocaleString() + ' tok' +
        (totalCached > 0 ? ' · Cache ' + totalCached.toLocaleString() : '') + '</span>'
      : '') +
    '</div>' +
    (stageLabels.length
      ? '<div class="chip-list" style="margin-top:6px">' +
        stageLabels.map(([k, lbl]) => '<span class="pill">' + esc(lbl) + ' ' + fmtSec(stages[k]) + '</span>').join('') +
        '</div>'
      : '') +
    (calls.length
      ? '<ul class="item-list" style="margin-top:8px">' +
        calls.map(c => '<li class="item-row" style="font-size:12px"><span><strong>' + esc(c.role) + '</strong> · ' + esc(c.model) + ' (' + esc(c.effort) + ')</span>' +
          '<span style="color:var(--muted)">' + fmtSec(c.durationMs) + ' · ' + (c.actualUsage ? '' : '~') + (Number(c.estInputTokens) || 0).toLocaleString() + ' in / ' + (Number(c.estOutputTokens) || 0).toLocaleString() + ' out' + (c.cachedTokens ? ' · cache ' + c.cachedTokens.toLocaleString() : '') + '</span></li>').join('') +
        '</ul>'
      : '') +
    '</div>';
}

export function openReviseShotModal(p, target, shotIdx) {
  const sh = target?.shots?.[shotIdx];
  if (!p || !sh) return;
  const stills = target?.output?.stills || [];
  const stillFile = stills[shotIdx] || '';
  const stillVer = target?.output?.job || target?.source?.job || '';
  const stillQ = [p.type === 'series' && target ? 'ep=' + encodeURIComponent(target.id) : '', stillVer ? 'v=' + encodeURIComponent(stillVer) : ''].filter(Boolean).join('&');
  openModal('แก้ภาพเฉพาะฉากที่ ' + (shotIdx + 1) + ' · ' + sh.title,
    '<form data-form="submit-revise-shot" data-shot-idx="' + shotIdx + '" style="display:flex;flex-direction:column;gap:12px">' +
    (stillFile ? '<img style="width:100%;max-height:240px;object-fit:contain;border-radius:12px;background:#070a12" src="/api/projects/' + esc(p.id) + '/stills/' + esc(stillFile) + (stillQ ? '?' + stillQ : '') + '" alt="">' : '') +
    '<div class="item-card" style="font-size:12.5px"><strong>ฉากปัจจุบัน:</strong> ' + esc(sh.visual || sh.voice || '—') + '</div>' +
    '<label class="field">บอกจุดที่อยากแก้ในฉากนี้ (เว้นว่างได้หากต้องการให้ AI จัดเฟรม/แสงให้สวยขึ้นอัตโนมัติ)' +
    '<textarea name="note" rows="3" placeholder="เช่น ขยับต้นไม้ด้านซ้ายออกไม่ให้บังหน้าตัวเอก, ลดแสงฟุ้งตรงหน้า, ซูมกล้องเข้าใกล้ขึ้น…"></textarea></label>' +
    '<small style="color:var(--muted)">ระบบจะแก้โค้ดเฉพาะฉากนี้โดยใช้เสียงพากย์เดิมทั้งหมด (ไม่เสียโควต้า TTS เพิ่ม) แล้วตรวจ QA + เรนเดอร์ใหม่ให้ทันที</small>' +
    '<div style="display:flex;justify-content:flex-end;gap:8px">' +
    '<button type="button" class="btn" data-action="close-modal">ยกเลิก</button>' +
    '<button type="submit" class="btn accent">' + ic('spark') + ' แก้ภาพเฉพาะฉากนี้เลย</button></div></form>', false, 'revise-shot');
}

export function openLivePreviewModal(p, target, runId, timeline) {
  const shots = timeline?.shots || [];
  const dur = Number(timeline?.totalDuration) || (shots.length ? Number(shots[shots.length - 1].end) || 10 : 10);
  const ratioClass = p.ratio === '9:16' ? 'r916' : p.ratio === '1:1' ? 'r11' : 'r169';
  const liveUrl = '/live/' + encodeURIComponent(p.id) + '/' + encodeURIComponent(runId) + '/index.html';
  openModal('พรีวิวฉากสด (Interactive Live Preview · ' + dur.toFixed(1) + ' วิ)',
    '<div class="live-preview-wrap" data-live-dur="' + dur + '">' +
    '<div class="live-iframe-box ' + ratioClass + '">' +
    '<iframe id="live-preview-iframe" src="' + esc(liveUrl) + '" title="Live Preview"></iframe></div>' +
    '<div class="live-bar-ctrl">' +
    '<button type="button" class="btn sm accent" id="live-play-btn" data-action="live-toggle">' + ic('play') + ' เล่น</button>' +
    '<input type="range" id="live-scrubber" min="0" max="' + dur.toFixed(2) + '" step="0.04" value="0" style="flex:1">' +
    '<span id="live-time-label" class="pill" style="font-variant-numeric:tabular-nums">0.00 / ' + dur.toFixed(2) + ' วิ</span>' +
    '</div>' +
    '<div class="live-chips">' +
    shots.map((sh, i) =>
      '<button type="button" class="btn xs soft live-shot-chip" data-action="live-jump" data-value="' + i + '" data-t="' + Number(sh.start || 0).toFixed(2) + '">ฉาก ' + (i + 1) + (sh.title ? ' · ' + esc(String(sh.title).slice(0, 16)) : '') + '</button>'
    ).join('') +
    '</div>' +
    '<div class="item-row" style="margin-top:4px;flex-wrap:wrap;gap:8px">' +
    '<small id="live-shot-info" style="color:var(--muted)">เลื่อนแถบเวลา หรือคลิกปุ่มฉากเพื่อตรวจมุมกล้อง/ซับไทยทีละเฟรม</small>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
    '<button type="button" class="btn sm soft" id="live-fix-visual-btn" data-action="open-revise-shot" data-value="0">' + ic('spark') + ' แก้ภาพฉากนี้</button>' +
    '<button type="button" class="btn sm ghost" id="live-fix-voice-btn" data-action="retake-shot-voice" data-value="0">' + ic('mic') + ' อัดเสียงฉากนี้ใหม่</button>' +
    '</div></div></div>', true, 'live');
}

export function openExpand(kind) {
  const p = currentProfile();
  if (p && isRunning(p) && kind !== 'logs') return;
  const target = activeTarget(p);

  if (kind === 'styles' && p) {
    openModal('เลือกสไตล์ภาพ (' + state.styles.length + ' สไตล์)', styleGalleryHtml(p.style), true, 'styles');
    return;
  }

  if (kind === 'video' && p) {
    const stageVid = document.querySelector('#stage-video');
    if (stageVid) stageVid.pause();
    const s = findStyle(p.style);
    const out = target?.output;
    const epParam = p.type === 'series' && target ? 'ep=' + encodeURIComponent(target.id) + '&' : '';
    const src = out ? '/api/projects/' + encodeURIComponent(p.id) + '/export/film.mp4?' + epParam + 'v=' + encodeURIComponent(out.job) : s?.demo;
    if (!src) return;
    const track = out?.captions && !out?.burnedCaptions
      ? '<track kind="subtitles" label="ไทย" src="/api/projects/' + esc(p.id) + '/export/captions.vtt?' + epParam + 'v=' + esc(out.job) + '">'
      : '';
    openModal(out ? p.title : 'ตัวอย่างสไตล์ ' + s.name,
      '<video controls autoplay playsinline style="width:100%;border-radius:16px;background:#000;max-height:72vh" src="' + esc(src) + '">' + track + '</video>', true, 'video');
    return;
  }

  if (kind === 'audio' && p) {
    const audios = p.assets.filter(a => a.type.startsWith('audio/'));
    const customRefs = state.voiceMeta?.customRefs || [];
    const gmMeta = state.voiceMeta?.gemini || { configured: false, maskedKey: '', model: 'gemini-3.8-flash-tts', stylePrompt: 'netflix-doc', availableModels: [], voices: [] };
    const elMeta = state.voiceMeta?.elevenlabs || { configured: false, maskedKey: '', model: 'eleven_v3', voices: [] };
    const presets = voiceStylePresetsList();
    const curVoiceStyle = p.voiceStyle || '';
    const isPresetStyle = presets.some(pr => pr.id === curVoiceStyle);
    const gmModels = [...new Set([
      ...(gmMeta.availableModels || []),
      gmMeta.model || 'gemini-3.8-flash-tts',
      'gemini-3.8-flash-tts',
      'gemini-2.5-flash-preview-tts',
      'gemini-2.5-pro-preview-tts',
      'gemini-3.1-flash-tts-preview',
    ].filter(Boolean))];
    const hasScript = Boolean(target?.shots?.some(s => String(s.say || s.voice || '').trim()));

    openModal('Voice Hub · Gemini TTS, เสียงโคลนส่วนตัว & ElevenLabs v3',
      '<form data-form="save-audio" style="display:flex;flex-direction:column;gap:14px">' +
      '<div class="field"><span>เสียงพากย์หลักของโปรไฟล์</span>' + voiceSelectHtml(p.voice, 'name="voice" id="modal-voice-select"') + '</div>' +
      '<div class="row-2">' +
      '<label class="field">โทนเสียงกำกับ (Style Prompt · ใช้กับ Gemini TTS)<select name="voiceStylePreset" id="modal-voice-style-preset">' +
      presets.map(pr => '<option value="' + esc(pr.id) + '"' + (isPresetStyle && curVoiceStyle === pr.id ? ' selected' : '') + '>' + esc(pr.label) + '</option>').join('') +
      '<option value="__custom__"' + (!isPresetStyle && curVoiceStyle ? ' selected' : '') + '>กำหนด Style Prompt เอง…</option></select></label>' +
      '<label class="field">สไตล์ซับไตเติลคลิปสั้น<select name="captionStyle">' +
      '<option value="kinetic"' + ((p.captionStyle || 'kinetic') === 'kinetic' ? ' selected' : '') + '>ไฮไลต์คำตามเสียงพูด (Kinetic · แนะนำคลิปสั้น)</option>' +
      '<option value="clean"' + (p.captionStyle === 'clean' ? ' selected' : '') + '>แถบซับมาตรฐานอ่านสบาย (Clean)</option></select></label></div>' +
      '<label class="field" id="modal-voice-style-custom-wrap"' + (!isPresetStyle && curVoiceStyle ? '' : ' hidden') + '>คำสั่งกำกับโทนเสียงเอง (ภาษาไทยหรืออังกฤษ)<input name="voiceStyleCustom" value="' + esc(!isPresetStyle ? curVoiceStyle : '') + '" placeholder="เช่น Narrate in Thai like a suspenseful Netflix documentary with dramatic pauses…"></label>' +
      '<label class="field" id="modal-narration-wrap"' + (p.voice === 'upload' ? '' : ' hidden') + '>ไฟล์เสียงพากย์ที่อัปโหลด<select name="narration"><option value="">เลือกไฟล์เสียงพากย์…</option>' +
      audios.map(a => '<option value="' + esc(a.id) + '"' + (p.narration === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></label>' +
      '<div class="row-2"><label class="field">โหมดดนตรีประกอบ<select name="bgmMode" id="modal-bgm-select">' +
      '<option value="auto"' + ((p.bgmMode || 'auto') === 'auto' ? ' selected' : '') + '>ดนตรีอะคูสติกในตัว (เลือกได้ 12 แนว)</option>' +
      '<option value="upload"' + (p.bgmMode === 'upload' ? ' selected' : '') + '>ใช้ไฟล์เพลงที่อัปโหลดเอง</option>' +
      '<option value="none"' + (p.bgmMode === 'none' ? ' selected' : '') + '>ไม่ใส่ดนตรีประกอบ</option></select></label>' +
      '<label class="field">แนวดนตรีอะคูสติก (12 Palettes)<select name="musicPalette">' +
      (state.voiceMeta?.musicPalettes || [{ id: '', label: 'อัตโนมัติตามสไตล์ภาพ (Auto)' }]).map(pl =>
        '<option value="' + esc(pl.id) + '"' + ((p.musicPalette || '') === pl.id ? ' selected' : '') + '>' + esc(pl.label) + '</option>').join('') +
      '</select></label></div>' +
      '<label class="field">ระบบเสียง Studio<select name="audioMode">' +
      '<option value="story"' + (p.audioMode !== 'classic' ? ' selected' : '') + '>ดนตรีตามเรื่องและเอฟเฟกต์เสียงบันทึก</option>' +
      '<option value="classic"' + (p.audioMode === 'classic' ? ' selected' : '') + '>ระบบเสียงรุ่นเดิม</option></select></label>' +
      '<label class="field" id="modal-music-wrap"' + (p.bgmMode === 'upload' ? '' : ' hidden') + '>ไฟล์ดนตรีประกอบพื้นหลัง (.mp3 / .wav)<select name="music"><option value="">เลือกไฟล์เพลง…</option>' +
      audios.map(a => '<option value="' + esc(a.id) + '"' + (p.music === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" name="captions"' + (p.captions ? ' checked' : '') + '> แสดงซับไตเติลบนวิดีโอ และส่งออกไฟล์ .srt / .vtt</label>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      (hasScript ? '<button type="button" class="btn sm soft" data-action="copy-aistudio-script">' + ic('copy') + ' คัดลอกบท + โทนเสียงไป Google AI Studio</button>' : '<span></span>') +
      '<button type="submit" class="btn accent">บันทึกการตั้งค่าเสียงของโปรไฟล์นี้</button></div></form>' +

      '<div class="voice-sec-card"><div class="item-row"><div><h3>Google Gemini TTS API (รองรับหลายคีย์สลับอัตโนมัติ + เสียง Local สำรอง)</h3>' +
      '<small>' + (gmMeta.configured
        ? 'เชื่อมต่อแล้ว ' + (gmMeta.keyCount || 1) + ' คีย์ (' + esc((gmMeta.maskedKeys?.length ? gmMeta.maskedKeys.join(', ') : gmMeta.maskedKey)) + ') · โมเดล ' + esc(gmMeta.model) + ' · โควต้าฟรีรวม ~' + ((gmMeta.keyCount || 1) * 30) + ' req/วัน'
        : 'ยังไม่เชื่อมต่อ — ใส่ Gemini API Key จาก aistudio.google.com/apikey (ใส่ได้หลายคีย์ บรรทัดละ 1 คีย์เพื่อวนสลับโควต้าอัตโนมัติ เก็บเฉพาะในเครื่อง)') + '</small></div>' +
      (gmMeta.configured ? '<span class="pill ok">พร้อมใช้ (' + (gmMeta.keyCount || 1) + ' คีย์)</span>' : '<span class="pill">แนะนำ</span>') + '</div>' +
      '<form data-form="save-gemini" style="display:flex;flex-direction:column;gap:9px">' +
      '<label class="field">Gemini API Key (ใส่ได้หลายคีย์ บรรทัดละ 1 คีย์ — เว้นว่างเพื่อใช้ชุดคีย์เดิม)<textarea name="apiKeys" rows="2" autocomplete="off" spellcheck="false" placeholder="' + (gmMeta.configured ? 'วางคีย์ชุดใหม่ (บรรทัดละ 1 คีย์) เพื่อแทนที่ หรือเว้นว่างเพื่อใช้คีย์เดิมที่บันทึกไว้' : 'AIza... (คีย์ที่ 1)\nAIza... (คีย์ที่ 2 · ไม่บังคับ)') + '"></textarea></label>' +
      '<div class="row-2">' +
      '<label class="field">โมเดล Gemini TTS หลัก<select name="model">' +
      gmModels.map(m => '<option value="' + esc(m) + '"' + (gmMeta.model === m ? ' selected' : '') + '>' + esc(m) + '</option>').join('') +
      '</select></label>' +
      '<label class="field">โทนเสียงเริ่มต้น<select name="stylePrompt">' +
      presets.map(pr => '<option value="' + esc(pr.id) + '"' + ((gmMeta.stylePrompt || '') === pr.id ? ' selected' : '') + '>' + esc(pr.label) + '</option>').join('') +
      '</select></label></div>' +
      '<div class="row-2" style="align-items:center">' +
      '<label class="check"><input type="checkbox" name="fallbackLocal"' + (gmMeta.fallbackLocal !== false ? ' checked' : '') + '> สลับไป Local Voice Clone อัตโนมัติเมื่อ Gemini โควต้าเต็มทุกคีย์</label>' +
      '<label class="field">เสียงสำรอง Local เมื่อโควต้าเต็ม<select name="fallbackVoice">' +
      state.voices.filter(v => v.provider === 'local').map(v =>
        '<option value="' + esc(v.id) + '"' + ((gmMeta.fallbackVoice || 'clone-him') === v.id ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
      '</select></label></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">' +
      (gmMeta.configured ? '<button type="button" class="btn sm ghost" data-action="sync-gemini">' + ic('refresh') + ' เช็กโมเดล TTS ล่าสุด</button>' : '') +
      (gmMeta.configured ? '<button type="button" class="btn sm danger" data-action="clear-gemini">ยกเลิกการเชื่อมต่อ</button>' : '') +
      '<button type="submit" class="btn sm accent">บันทึก &amp; เชื่อมต่อ Gemini TTS</button></div></form></div>' +

      '<details class="voice-collapse"><summary><span>คลังเสียงโคลนส่วนตัว (Local ออฟไลน์ฟรี)</span><small>' + (customRefs.length ? customRefs.length + ' เสียงเพิ่ม' : 'Him / She พร้อมใช้') + '</small></summary>' +
      '<div class="voice-sec-card" style="margin-top:8px"><small>อัปโหลดคลิปเสียงพูด 4–10 วิ เพื่อสร้างเสียงใหม่ หรือเพิ่มอารมณ์เฉพาะให้ Him/She (เช่น him-whisper, him-excited)</small>' +
      (customRefs.length ? '<ul class="item-list">' + customRefs.map(r =>
        '<li class="item-row"><div><strong>' + esc(r.label) + '</strong> <span class="pill" style="font-size:11px">' + esc(r.key) + ' · ' + r.refDuration + ' วิ</span></div>' +
        '<button type="button" class="icon-btn xs" data-action="del-voice-ref" data-value="' + esc(r.key) + '" title="ลบเสียงอ้างอิงนี้">' + ic('trash') + '</button></li>').join('') + '</ul>'
        : '<small>ตอนนี้ใช้เสียงหลัก Him และ She (พร้อมระบบปรับจังหวะ/DSP อัตโนมัติสำหรับ [whisper], [inner], [sigh], [laugh])</small>') +
      '<form data-form="upload-voice-ref" style="display:flex;flex-direction:column;gap:9px;padding-top:6px;border-top:1px dashed var(--border)">' +
      '<div class="row-3">' +
      '<label class="field">ผูกกับเสียงหลัก (ถ้าเป็นอารมณ์)<select name="parentVoice">' +
      '<option value="">สร้างเป็นเสียงโคลนใหม่</option>' +
      '<option value="him">อารมณ์เสริมของ Him</option>' +
      '<option value="she">อารมณ์เสริมของ She</option></select></label>' +
      '<label class="field">อารมณ์ / รหัสเสียง (อังกฤษ)<input name="voiceKey" placeholder="เช่น whisper, excited หรือ narrator" required></label>' +
      '<label class="field">ชื่อที่แสดง<input name="label" placeholder="เช่น Him · กระซิบ หรือ เสียงนักเล่า"></label></div>' +
      '<label class="field">ข้อความที่พูดตรงกับคลิปเสียงอ้างอิง<input name="refText" placeholder="พิมพ์คำพูดในคลิปเสียง 4–10 วิ ที่อัปโหลดให้ตรงเป๊ะ…" required></label>' +
      '<div class="item-row"><input type="file" name="refFile" accept=".wav,.mp3,.m4a,.ogg,.flac,.webm" required style="font-size:12.5px">' +
      '<button type="submit" class="btn sm soft">' + ic('upload') + ' อัปโหลดเสียงโคลน</button></div></form></div></details>' +

      '<details class="voice-collapse"' + (elMeta.configured ? ' open' : '') + '><summary><span>ElevenLabs v3 API (ตัวเลือกเสริม)</span><small>' + (elMeta.configured ? 'เชื่อมต่อแล้ว · ' + elMeta.voices.length + ' เสียง' : 'ยังไม่เชื่อมต่อ') + '</small></summary>' +
      '<div class="voice-sec-card" style="margin-top:8px"><small>' + (elMeta.configured ? 'เชื่อมต่อแล้ว (' + esc(elMeta.maskedKey) + ') · พร้อมใช้ ' + elMeta.voices.length + ' เสียง' : 'ใส่ API Key ด้านล่างเพื่อปลดล็อกเสียง ElevenLabs v3 (เก็บไว้เฉพาะในเครื่องคุณ)') + '</small>' +
      '<form data-form="save-elevenlabs" style="display:flex;flex-direction:column;gap:9px">' +
      '<div class="row-2">' +
      '<label class="field">ElevenLabs API Key<input type="password" name="apiKey" autocomplete="off" placeholder="' + (elMeta.configured ? 'ใส่ Key ใหม่เพื่อเปลี่ยน หรือเว้นว่างเพื่อใช้ Key เดิม' : 'sk_...') + '"></label>' +
      '<label class="field">โมเดล<select name="model">' +
      '<option value="eleven_v3"' + (elMeta.model === 'eleven_v3' ? ' selected' : '') + '>Eleven v3 (แนะนำ · รองรับ Audio Tags + ไทย)</option>' +
      '<option value="eleven_multilingual_v2"' + (elMeta.model === 'eleven_multilingual_v2' ? ' selected' : '') + '>Multilingual v2</option></select></label></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">' +
      (elMeta.configured ? '<button type="button" class="btn sm ghost" data-action="sync-elevenlabs">' + ic('refresh') + ' ดึงรายชื่อเสียงใหม่</button>' : '') +
      (elMeta.configured ? '<button type="button" class="btn sm danger" data-action="clear-elevenlabs">ยกเลิกการเชื่อมต่อ</button>' : '') +
      '<button type="submit" class="btn sm accent">บันทึก &amp; ดึงรายชื่อเสียง ElevenLabs</button></div></form></div></details>' +

      '<details class="voice-collapse"' + (p.voice === 'upload' || p.bgmMode === 'upload' ? ' open' : '') + '><summary><span>อัปโหลดไฟล์เสียงพากย์ / เพลงประกอบของโปรไฟล์</span><small>' + audios.length + ' ไฟล์</small></summary>' +
      '<div class="item-card" style="margin-top:8px"><div class="item-row"><strong>ไฟล์เสียงในโปรไฟล์</strong>' +
      '<button type="button" class="btn sm" data-action="trigger-upload">' + ic('upload') + ' อัปโหลดไฟล์</button>' +
      '<input type="file" id="asset-upload" multiple hidden></div>' +
      (audios.length ? '<ul class="item-list">' + audios.map(a => '<li class="item-row"><span>' + esc(a.name) + '</span><button type="button" class="icon-btn" data-action="del-asset" data-value="' + esc(a.id) + '">' + ic('trash') + '</button></li>').join('') + '</ul>'
        : '<p style="font-size:12.5px;color:var(--muted)">ยังไม่มีไฟล์เสียงที่อัปโหลด</p>') + '</div></details>' +
      '<div style="display:flex;justify-content:flex-end"><button type="button" class="btn" data-action="close-modal">ปิด</button></div>', true, 'audio');
    return;
  }

  if (kind === 'flow' && p && target) {
    const shots = target.shots || [];
    const nFlow = shots.filter(s => s.visualType === 'video').length;
    const nFree = shots.length - nFlow;
    const flowStyles = state.flowStyles.length ? state.flowStyles : [
      { id: 'stickman-3d', label: 'การ์ตูน Stickman 2D ในฉาก 3D (ไวรัลแบบคลิป 2)' },
      { id: 'anime-novel', label: 'อนิเมะ / นิยายสมัยใหม่ (Anime Cinema)' },
      { id: 'netflix-cinematic', label: 'สารคดี Netflix / B-Roll สมจริง (Dark Cinematic)' },
      { id: 'custom', label: 'ตามสไตล์ภาพและบรีฟของโปรเจกต์นี้' },
    ];
    const pack = state.flowPack;
    const imgAssets = (p.assets || []).filter(a => a.type?.startsWith('image/'));
    const curMasterId = p.masterStoryboardAsset || imgAssets[imgAssets.length - 1]?.id || '';
    openModal('Google Flow & หั่นแผ่น Master Storyboard',
      '<div style="display:flex;flex-direction:column;gap:14px">' +
      '<div class="voice-sec-card"><div class="item-row"><div><h3>Smart Credit Budgeter (สำหรับ Google AI Pro · 1,000 เครดิต/เดือน)</h3>' +
      '<small>ฉาก Flow/Video: <strong>' + nFlow + ' ฉาก</strong> (~' + (nFlow * 30) + ' เครดิต) · ฉาก Lemo/Netflix Doc/ภาพนิ่ง (ฟรี): <strong>' + nFree + ' ฉาก</strong>' +
      (nFlow > 0 ? ' · ประมาณ ' + Math.floor(1000 / (nFlow * 30)) + ' คลิป/เดือน' : ' · ใช้หั่นแผ่น Storyboard ด้านล่าง (0 เครดิต) แล้วค่อยเลือกฉากเด็ดส่ง Flow ได้!') + '</small></div>' +
      '<span class="pill ' + (nFlow * 30 <= 120 ? 'ok' : 'warn') + '">' + (nFlow * 30) + ' เครดิต</span></div>' +
      '<form data-form="build-flow-pack" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">' +
      '<label class="field" style="flex:1;min-width:220px">สไตล์ล็อกตัวละครและฉาก (Visual Style Lock)<select name="flowStyle">' +
      flowStyles.map(fs => '<option value="' + esc(fs.id) + '"' + (state.flowStylePick === fs.id ? ' selected' : '') + '>' + esc(fs.label) + '</option>').join('') + '</select></label>' +
      '<label class="check" style="margin-bottom:8px"><input type="checkbox" name="allShots"' + (nFlow === 0 ? ' checked' : '') + '> สร้าง Prompt ครบทุกฉาก (ไม่เฉพาะฉาก Flow)</label>' +
      '<button type="submit" class="btn accent">' + ic('spark') + ' สร้าง Master Storyboard &amp; Flow Prompts</button></form></div>' +

      '<div class="voice-sec-card"><div class="item-row"><div><h3>หั่นแผ่น Master Storyboard ลงทุกฉากอัตโนมัติ (0 เครดิต Flow!)</h3>' +
      '<small>นำแผ่นตารางภาพ (เช่น 3×2 หรือ 3×3) ที่ได้จาก Gemini/Nano Banana มาหั่นใส่ทุกฉากเป็นภาพเคลื่อนไหว Ken Burns ทันที · คลิป Flow เดิมที่อัปโหลดไว้จะไม่ถูกทับ</small></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn sm soft" data-action="pick-download" data-value="master" data-kind="image">' + ic('download') + ' ดึงจาก Downloads</button>' +
      '<button type="button" class="btn sm ghost" data-action="upload-master-storyboard">' + ic('upload') + ' อัปโหลดแผ่น</button></div></div>' +
      '<form data-form="slice-storyboard" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">' +
      '<label class="field" style="flex:1;min-width:200px">แผ่น Master Storyboard<select name="assetId">' +
      (imgAssets.length ? imgAssets.map(a => '<option value="' + esc(a.id) + '"' + (a.id === curMasterId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') : '<option value="">ยังไม่มีภาพในโปรไฟล์ — กดดึงจาก Downloads หรืออัปโหลด</option>') +
      '</select></label>' +
      '<label class="field" style="width:170px">ตารางช่อง<select name="grid">' +
      '<option value="auto">อัตโนมัติ (' + shots.length + ' ช่อง)</option>' +
      '<option value="3x2">3 × 2 (6 ช่อง)</option>' +
      '<option value="3x3">3 × 3 (9 ช่อง)</option>' +
      '<option value="2x2">2 × 2 (4 ช่อง)</option>' +
      '<option value="4x3">4 × 3 (12 ช่อง)</option></select></label>' +
      '<button type="submit" class="btn sm accent"' + (!imgAssets.length ? ' disabled' : '') + '>หั่นใส่ทุกฉากเลย</button></form></div>' +

      (pack
        ? '<div class="voice-sec-card"><div class="item-row"><div><h3>1. Master Image Storyboard Prompt (วางใน Gemini Image เพื่อสร้างแผ่นล็อกตัวละคร 1 แผ่น)</h3>' +
          '<small>นำภาพ Storyboard ที่ได้จาก Gemini ไปอัปโหลดเป็น Reference ใน Google Flow เพื่อคุมหน้าตาตัวละครให้เหมือนกันทุกซีน</small></div>' +
          '<button type="button" class="btn sm soft" data-action="copy-text" data-copy-target="flow-master-prompt">' + ic('copy') + ' คัดลอก Master Prompt</button></div>' +
          '<textarea id="flow-master-prompt" rows="7" readonly style="font-size:12px;font-family:var(--font-mono)">' + esc(pack.masterStoryboardPrompt) + '</textarea></div>' +

          '<div class="voice-sec-card"><h3>2. Video Generation Prompts รายฉาก (วางใน Google Flow + แนบแผ่น Storyboard · แล้วโยน .mp4 กลับมาในสตอรีบอร์ด)</h3>' +
          '<div class="item-list">' + pack.shotPrompts.map(sp => {
            const sh = shots[sp.shotIndex] || {};
            const hasClip = Boolean(sh.clipAsset);
            return '<div class="item-card"><div class="item-row"><div><strong>ฉาก ' + (sp.shotIndex + 1) + ' · ' + esc(sp.title) + '</strong> <span class="pill" style="font-size:11px">Panel ' + sp.panelNumber + '</span> ' +
              (hasClip ? '<span class="pill ok" style="font-size:11px">อัปโหลดคลิปแล้ว</span>' : '<span class="pill" style="font-size:11px">ยังไม่มีคลิป</span>') + '</div>' +
              '<button type="button" class="btn sm soft" data-action="copy-text" data-copy-target="flow-shot-' + sp.shotIndex + '">' + ic('copy') + ' คัดลอก Prompt</button></div>' +
              '<textarea id="flow-shot-' + sp.shotIndex + '" rows="5" readonly style="font-size:11.5px;font-family:var(--font-mono)">' + esc(sp.prompt) + '</textarea></div>';
          }).join('') + '</div></div>'
        : '<div class="item-card"><p style="font-size:13px;color:var(--muted);margin:0">กดปุ่ม <strong>"สร้าง Master Storyboard &amp; Flow Prompts"</strong> ด้านบนเพื่อสร้างชุดคำสั่งล็อกตัวละครและ Video Prompt แยกฉากทันที (ฟรี 0 เครดิต)</p></div>') +
      '<div style="display:flex;justify-content:flex-end"><button type="button" class="btn" data-action="close-modal">ปิด</button></div></div>', true, 'flow');
    return;
  }

  if (kind === 'assets' && p) {
    openModal('สื่ออ้างอิง โลโก้ รูปภาพ และไฟล์ (' + p.assets.length + ')',
      '<div style="display:flex;flex-direction:column;gap:14px">' +
      '<div class="item-card"><div class="item-row"><div><strong>ไฟล์ทั้งหมดในโปรไฟล์</strong><p style="font-size:12px;color:var(--muted)">รองรับภาพ (PNG/JPG/WEBP), โลโก้, เสียง (MP3/WAV), วิดีโอ, ฟอนต์ และ CSV/JSON</p></div>' +
      '<button type="button" class="btn sm accent" data-action="trigger-upload">' + ic('upload') + ' อัปโหลดไฟล์</button>' +
      '<input type="file" id="asset-upload" multiple hidden></div>' +
      (p.assets.length ? '<ul class="item-list">' + p.assets.map(a => {
        const isImg = a.type.startsWith('image/');
        return '<li class="item-row"><div style="display:flex;align-items:center;gap:10px;min-width:0">' +
          (isImg ? '<img class="asset-thumb" src="/api/projects/' + esc(p.id) + '/assets/' + esc(a.id) + '" alt="">' : '') +
          '<div style="min-width:0"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis">' + esc(a.name) + '</div>' +
          '<small style="color:var(--muted)">assets/' + esc(a.file) + ' · ' + Math.max(1, Math.round(a.size / 1024)) + ' KB</small></div></div>' +
          '<button type="button" class="icon-btn" data-action="del-asset" data-value="' + esc(a.id) + '">' + ic('trash') + '</button></li>';
      }).join('') + '</ul>'
        : '<p style="font-size:12.5px;color:var(--muted)">ยังไม่มีไฟล์อ้างอิง — อัปโหลดโลโก้ ภาพตัวละคร หรือข้อมูลเพื่อสั่งให้ AI ใช้ในแชทได้เลย</p>') + '</div>' +
      '<div style="display:flex;justify-content:flex-end"><button type="button" class="btn" data-action="close-modal">ปิด</button></div></div>', true, 'assets');
    return;
  }

  if (kind === 'storyboard' && p && target) {
    const shots = target.shots || [];
    openModal('แก้ไขสตอรีบอร์ดแบบเต็มหน้าจอ (' + shots.length + ' ฉาก)',
      '<form data-form="save-storyboard" style="display:flex;flex-direction:column;gap:14px">' +
      '<div id="modal-shots-list" class="item-list">' +
      shots.map((sh, i) => shotModalRowHtml(sh, i)).join('') +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
      '<button type="button" class="btn sm soft" data-action="modal-add-shot">' + ic('plus') + ' เพิ่มฉาก</button>' +
      '<div style="display:flex;gap:8px"><button type="button" class="btn" data-action="close-modal">ปิด</button>' +
      '<button type="submit" class="btn accent">บันทึกสตอรีบอร์ด</button></div></div></form>', true, 'storyboard');
    return;
  }

  if (kind === 'settings' && p) {
    const glossary = p.glossary || [];
    openModal('ตั้งค่าโปรไฟล์ ภาษา แนวคิดเรื่อง และคำอ่าน',
      '<form data-form="save-settings" style="display:flex;flex-direction:column;gap:14px">' +
      '<div class="row-2">' +
      '<label class="field">ชื่อโปรไฟล์<input name="title" required maxlength="100" value="' + esc(p.title) + '"></label>' +
      '<label class="field">ภาษาหลักของคลิป<select name="language">' +
      ['ไทย', 'English', '中文'].map(l => '<option value="' + l + '"' + ((p.language || 'ไทย') === l ? ' selected' : '') + '>' + l + '</option>').join('') +
      '</select></label></div>' +
      '<label class="field">แนวคิดเรื่อง (Treatment)<textarea name="treatment" rows="2" placeholder="สรุปแนวคิดและโทนของเรื่อง…">' + esc(target?.treatment || p.treatment || '') + '</textarea></label>' +
      '<div class="row-3">' +
      '<label class="field">สัดส่วน<select name="ratio">' + ['16:9', '9:16', '1:1'].map(r => '<option value="' + r + '"' + (p.ratio === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label>' +
      '<label class="field">ความละเอียด<select name="quality"><option value="hd"' + (p.quality === 'hd' ? ' selected' : '') + '>720p</option><option value="fhd"' + (p.quality === 'fhd' ? ' selected' : '') + '>1080p</option><option value="qhd"' + (p.quality === 'qhd' ? ' selected' : '') + '>2K (1440p)</option><option value="uhd"' + (p.quality === 'uhd' ? ' selected' : '') + '>4K Ultra (2160p)</option></select></label>' +
      '<label class="field">เฟรมเรต<select name="fps">' + [24, 30, 60].map(f => '<option value="' + f + '"' + (Number(p.fps) === f ? ' selected' : '') + '>' + f + ' fps</option>').join('') + '</select></label>' +
      '</div>' +
      '<div class="row-2">' +
      '<label class="field">โทนสีรวมคลิป (Look Preset)<select name="lookPreset">' +
      [['auto', 'อัตโนมัติ'], ['netflix-dark', 'Netflix มืดคม'], ['warm-cinema', 'ฟิล์มอุ่น'], ['vibrant-toon', 'การ์ตูนสดใส'], ['clean-editorial', 'บรรณาธิการสะอาด']].map(([k, lbl]) =>
        '<option value="' + k + '"' + ((p.lookPreset || 'auto') === k ? ' selected' : '') + '>' + lbl + '</option>').join('') +
      '</select></label>' +
      '<label class="field">จังหวะคลิป (Pacing)<select name="pacing">' +
      [['snappy', 'กระชับ (ไวรัล)'], ['balanced', 'ปกติ (เล่าเรื่อง)'], ['cinematic', 'ช้า (ซึ้ง/สารคดี)']].map(([k, lbl]) =>
        '<option value="' + k + '"' + ((p.pacing || 'balanced') === k ? ' selected' : '') + '>' + lbl + '</option>').join('') +
      '</select></label></div>' +
      '<div class="item-card"><div class="item-row"><div><strong>พจนานุกรมคำอ่านเฉพาะของโปรไฟล์ (Glossary)</strong><p style="font-size:12px;color:var(--muted)">กำหนดเสียงอ่านของชื่อเฉพาะ/คำทับศัพท์ตอนพากย์ (ซับไตเติลยังคงสะกดเดิม)</p></div>' +
      '<button type="button" class="btn sm soft" data-action="add-glossary-row">' + ic('plus') + ' เพิ่มคำ</button></div>' +
      '<div id="glossary-rows" class="item-list">' +
      (glossary.length ? glossary.map(g => glossaryRowHtml(g)).join('') : glossaryRowHtml()) +
      '</div></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-action="close-modal">ปิด</button>' +
      '<button type="submit" class="btn accent">บันทึกการตั้งค่า</button></div></form>', true, 'settings');
    return;
  }

  if (kind === 'cast' && p) {
    const chars = p.series?.characters || [];
    const castHist = p.series?.castHistory || [];
    const filter = state.castFilter || 'all';
    const running = isRunning(p);
    const counts = {
      all: chars.length,
      main: chars.filter(c => c.importance === 'main').length,
      supporting: chars.filter(c => c.importance !== 'main' && c.status !== 'dead').length,
      dead: chars.filter(c => c.status === 'dead').length,
    };
    const filtered = chars.filter(c => {
      if (filter === 'main') return c.importance === 'main';
      if (filter === 'supporting') return c.importance !== 'main' && c.status !== 'dead';
      if (filter === 'dead') return c.status === 'dead';
      return true;
    });

    const castCardHtml = ch => {
      const st = castStatusInfo(ch.status);
      const purl = castPortraitUrl(p, ch);
      const initials = esc(String(ch.name || '?').trim().slice(0, 2).toUpperCase());
      const showFate = ch.status && ch.status !== 'alive';
      const fate = ch.fate || {};
      const variants = ch.variants || [];
      const rels = ch.relationships || [];
      const events = ch.events || [];
      const voiceOpts = '<option value="">ใช้เสียงหลักของซีรีส์</option>' + voiceOptionsGrouped(state.voices.filter(v => v.id !== 'upload' && v.id !== 'none'), ch.voiceId || '');

      return '<div class="item-card cast-row cast-card' + (ch.status === 'dead' ? ' is-dead' : '') + (ch.locked ? ' is-locked' : '') + '" data-char-id="' + esc(ch.id || '') + '" data-char-slug="' + esc(ch.slug || '') + '">' +
        '<div class="cast-card-top">' +
          '<div class="cast-portrait' + (ch.status === 'dead' ? ' is-dead' : '') + '">' +
            (purl ? '<img src="' + esc(purl) + '" alt="' + esc(ch.name) + '">' : '<span>' + initials + '</span>') +
            '<span class="cast-portrait-badge">' + st.emoji + '</span>' +
          '</div>' +
          '<div class="cast-card-head-fields">' +
            '<div class="item-row">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
                '<span class="pill ' + st.cls + '">' + st.emoji + ' ' + esc(st.label) + '</span>' +
                (ch.slug ? '<span class="pill" style="font-family:var(--font-mono);font-size:10.5px">' + esc(ch.slug) + '</span>' : '') +
                (ch.firstSeenEp ? '<span class="pill" style="font-size:10.5px">EP ' + String(ch.firstSeenEp).padStart(2, '0') + (ch.lastSeenEp && ch.lastSeenEp !== ch.firstSeenEp ? '–' + String(ch.lastSeenEp).padStart(2, '0') : '') + '</span>' : '') +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:6px">' +
                (ch.id
                  ? '<button type="button" class="btn sm ' + (ch.locked ? 'accent' : 'soft') + '" data-action="toggle-cast-lock" data-value="' + esc(ch.id) + '" data-locked="' + (ch.locked ? '1' : '0') + '" title="ล็อกไม่ให้ AI แก้ทับตัวละครนี้">' + (ch.locked ? '🔒 ล็อกอยู่' : '🔓 ไม่ล็อก') + '</button>'
                  : '') +
                '<button type="button" class="icon-btn xs" data-action="del-cast-row" title="ลบตัวละครนี้">' + ic('trash') + '</button>' +
              '</div>' +
            '</div>' +
            '<div class="row-3">' +
              '<label class="field">ชื่อตัวละคร<input name="cname" value="' + esc(ch.name) + '" required></label>' +
              '<label class="field">สถานะชีวิต<select name="cstatus">' +
                '<option value="alive"' + (ch.status === 'alive' || !ch.status ? ' selected' : '') + '>🟢 ยังมีชีวิต</option>' +
                '<option value="injured"' + (ch.status === 'injured' ? ' selected' : '') + '>🩹 บาดเจ็บ</option>' +
                '<option value="missing"' + (ch.status === 'missing' ? ' selected' : '') + '>❓ หายสาบสูญ</option>' +
                '<option value="dead"' + (ch.status === 'dead' ? ' selected' : '') + '>💀 เสียชีวิต</option>' +
                '<option value="unknown"' + (ch.status === 'unknown' ? ' selected' : '') + '>❔ ไม่ทราบชะตากรรม</option>' +
              '</select></label>' +
              '<label class="field">ระดับความสำคัญ<select name="cimp">' +
                '<option value="main"' + (ch.importance === 'main' ? ' selected' : '') + '>ตัวหลัก (Main)</option>' +
                '<option value="supporting"' + (ch.importance === 'supporting' || !ch.importance ? ' selected' : '') + '>ตัวสมทบ (Supporting)</option>' +
                '<option value="minor"' + (ch.importance === 'minor' ? ' selected' : '') + '>ตัวประกอบมีบท (Minor)</option>' +
              '</select></label>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cast-fate-box"' + (showFate || fate.cause || fate.location || fate.how ? '' : ' hidden') + '>' +
          '<div class="cast-fate-title">' + st.emoji + ' รายละเอียดสถานะ / จุดจบ</div>' +
          '<div class="row-3">' +
            '<label class="field">EP ที่เกิดเหตุ<input name="cfate_ep" type="number" min="0" max="999" value="' + esc(fate.ep || '') + '" placeholder="เช่น 4"></label>' +
            '<label class="field">สาเหตุ (เพราะอะไร)<input name="cfate_cause" value="' + esc(fate.cause || '') + '" placeholder="เช่น โดนกับดักพิษ"></label>' +
            '<label class="field">สถานที่ (ที่ไหน)<input name="cfate_loc" value="' + esc(fate.location || '') + '" placeholder="เช่น ห้องโถงใต้ดิน"></label>' +
          '</div>' +
          '<label class="field">เหตุการณ์ (ยังไง)<input name="cfate_how" value="' + esc(fate.how || '') + '" placeholder="อธิบายเหตุการณ์ที่เกิดขึ้น"></label>' +
        '</div>' +
        '<div class="row-3">' +
          '<label class="field">บทบาท<input name="crole" value="' + esc(ch.role || '') + '"></label>' +
          '<label class="field">ชื่อเรียก / ฉายา (คั่นด้วย , กันสร้างซ้ำ)<input name="caliases" value="' + esc((ch.aliases || []).join(', ')) + '" placeholder="เช่น Claus, ผู้ตื่น"></label>' +
          '<label class="field">ฝ่าย / สังกัด<input name="cfaction" value="' + esc(ch.faction || '') + '" placeholder="เช่น ภาคีอัศวิน"></label>' +
        '</div>' +
        '<label class="field">รูปลักษณ์ต้นแบบ (ล็อกหน้าตา/ชุดหลักไว้ทุก EP)<input name="capp" value="' + esc(ch.appearance || '') + '"></label>' +
        '<div class="row-2">' +
          '<label class="field">เสียงพากย์ประจำตัว (ล็อกเสียงทุก EP)<select name="cvoiceId">' + voiceOpts + '</select></label>' +
          '<label class="field">โทนเสียง / นิสัยการพูด<input name="cvoice" value="' + esc(ch.voiceNote || '') + '" placeholder="เช่น สุขุม พูดช้า"></label>' +
        '</div>' +
        (variants.length || rels.length
          ? '<div class="cast-meta-chips">' +
              variants.map(v => '<span class="pill series" title="' + esc(v.description) + '">🎨 ' + (v.sinceEp ? 'EP ' + String(v.sinceEp).padStart(2, '0') + ': ' : '') + esc(v.label) + '</span>').join('') +
              rels.map(r => '<span class="pill" title="' + esc(r.target + ': ' + r.relation) + '">🤝 ' + esc(r.target) + ' (' + esc(r.relation) + ')</span>').join('') +
            '</div>'
          : '') +
        (events.length
          ? '<details class="sb-more"><summary><span>📜 Timeline เหตุการณ์ (' + events.length + ')</span><small>เรียงตามเลข EP</small></summary>' +
              '<div class="cast-timeline">' +
              events.map(ev => {
                const evSt = ev.statusAfter ? castStatusInfo(ev.statusAfter) : null;
                return '<div class="cast-ev-row"><span class="cast-ev-ep">EP ' + String(ev.ep || 1).padStart(2, '0') + '</span>' +
                  '<div class="cast-ev-body">' +
                    (evSt ? '<strong>' + evSt.emoji + ' ' + esc(evSt.label) + '</strong> · ' : '') +
                    esc(ev.summary || ev.how || ev.cause || ev.visualChange || '') +
                    (ev.location ? ' <span class="muted">(' + esc(ev.location) + ')</span>' : '') +
                  '</div></div>';
              }).join('') +
              '</div></details>'
          : '') +
        '</div>';
    };

    const lastHist = castHist[0];
    openModal('ตัวละคร & โลกของซีรีส์ (' + chars.length + ' ตัว · ' + esc(findStyle(p.style)?.name || p.style) + ')',
      '<div class="cast-toolbar">' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn sm soft" data-action="sync-cast"' + (running ? ' disabled' : '') + '>🔍 สแกน EP เก่าเข้าคลัง</button>' +
          '<button type="button" class="btn sm accent" data-action="generate-cast"' + (running || !chars.length ? ' disabled' : '') + '>✨ เจนโค้ด + เรนเดอร์รูปตัวละคร</button>' +
          '<button type="button" class="btn sm" data-action="rollback-cast"' + (running || !castHist.length ? ' disabled' : '') + (lastHist ? ' title="' + esc(lastHist.summary) + '"' : '') + '>↩️ ย้อนกลับล่าสุด' + (castHist.length ? ' (' + castHist.length + ')' : '') + '</button>' +
        '</div>' +
        '<div class="seg">' +
          '<button type="button" class="seg-btn" data-action="cast-filter" data-value="all" aria-pressed="' + (filter === 'all') + '">ทั้งหมด (' + counts.all + ')</button>' +
          '<button type="button" class="seg-btn" data-action="cast-filter" data-value="main" aria-pressed="' + (filter === 'main') + '">ตัวหลัก (' + counts.main + ')</button>' +
          '<button type="button" class="seg-btn" data-action="cast-filter" data-value="supporting" aria-pressed="' + (filter === 'supporting') + '">สมทบ (' + counts.supporting + ')</button>' +
          '<button type="button" class="seg-btn" data-action="cast-filter" data-value="dead" aria-pressed="' + (filter === 'dead') + '">💀 เสียชีวิต (' + counts.dead + ')</button>' +
        '</div>' +
      '</div>' +
      '<form data-form="save-cast" style="display:flex;flex-direction:column;gap:14px">' +
      '<label class="field">โลกของเรื่อง / ธีมหลัก<textarea name="premise" rows="2">' + esc(p.series?.premise || '') + '</textarea></label>' +
      '<div id="cast-rows" class="item-list">' +
      (filtered.length
        ? filtered.map(castCardHtml).join('')
        : (chars.length
            ? '<div class="empty-note">ไม่มีตัวละครในหมวดนี้</div>'
            : castCardHtml({ id: '', slug: '', name: '', role: 'ตัวเอก', importance: 'main', status: 'alive', appearance: '', aliases: [], voiceId: '', voiceNote: '', faction: '', variants: [], relationships: [], events: [] }))) +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn sm" data-action="add-cast-row">' + ic('plus') + ' เพิ่มตัวละครเอง</button>' +
        '<div style="display:flex;gap:8px">' +
          '<button type="button" class="btn" data-action="close-modal">ปิด</button>' +
          '<button type="submit" class="btn accent">บันทึกข้อมูลซีรีส์</button>' +
        '</div>' +
      '</div></form>', true, 'cast');
    return;
  }

  if (kind === 'episodes' && p && p.type === 'series') {
    openModal('จัดการตอนทั้งหมด (' + p.episodes.length + ' ตอน)',
      '<div class="item-list">' + p.episodes.map(ep =>
        '<form class="item-card" data-form="save-episode" data-ep-id="' + esc(ep.id) + '">' +
        '<div class="item-row"><strong>EP ' + String(ep.number).padStart(2, '0') + '</strong>' +
        '<div style="display:flex;gap:6px"><button type="button" class="btn sm" data-action="select-ep-close" data-value="' + esc(ep.id) + '">เปิดตอนนี้</button>' +
        '<button type="submit" class="btn sm soft">บันทึกชื่อ/ย่อ</button>' +
        (p.episodes.length > 1 ? '<button type="button" class="icon-btn" data-action="del-ep" data-value="' + esc(ep.id) + '">' + ic('trash') + '</button>' : '') +
        '</div></div>' +
        '<div class="row-2"><label class="field">ชื่อตอน<input name="title" value="' + esc(ep.title) + '"></label>' +
        '<label class="field">สรุปย่อตอนนี้ (เชื่อมต่อไปตอนถัดไป)<input name="summary" value="' + esc(ep.summary || '') + '" placeholder="สรุปเหตุการณ์สำคัญในตอนนี้…"></label></div>' +
        '</form>').join('') +
      '</div><div style="display:flex;justify-content:space-between;margin-top:6px">' +
      '<button type="button" class="btn soft" data-action="add-ep-close">' + ic('plus') + ' เพิ่มตอนใหม่</button>' +
      '<button type="button" class="btn" data-action="close-modal">ปิด</button></div>', true, 'episodes');
    return;
  }

  if (kind === 'logs' && p) {
    const job = p.job;
    const hist = (p.type === 'series' ? target?.history : p.history) || [];
    openModal('บันทึกการทำงาน · Telemetry & ประวัติล่าสุด',
      (job ? '<div class="item-row" style="margin-bottom:8px"><span class="pill ' + (job.status === 'failed' ? 'err' : job.status === 'completed' ? 'ok' : 'warn') + '">' + esc(job.statusText || job.status) + '</span>' +
        '<small style="color:var(--muted)">' + esc(new Date(job.startedAt).toLocaleString('th-TH')) + (job.status === 'running' ? ' · <span data-live-elapsed>' + formatElapsed(job.startedAt) + '</span>' : '') + '</small></div>' +
        '<div id="live-metrics-wrap">' + metricsSummaryHtml(job) + '</div>' +
        '<pre class="log-box" id="live-log-box">' + esc((job.log || []).join('\n') || 'ไม่มีบันทึก') + '</pre>'
        : '<p style="color:var(--muted)">ยังไม่มีประวัติการทำงานในโปรไฟล์นี้</p>') +
      (hist.length > 1 ? '<div class="item-card" style="margin-top:10px"><strong>ประวัติรันก่อนหน้า (' + hist.length + ')</strong><ul class="item-list">' +
        hist.slice(0, 6).map(h => '<li class="item-row"><span style="font-size:12.5px">' + esc(h.id) + ' · ' + esc(h.kind) +
          (h.metrics?.stages?.totalMs ? ' · ' + fmtSec(h.metrics.stages.totalMs) : '') + '</span>' +
          '<span class="pill ' + (h.status === 'completed' ? 'ok' : h.status === 'failed' ? 'err' : '') + '">' + esc(h.status) + '</span></li>').join('') + '</ul></div>' : ''),
      true, 'logs');
    return;
  }

  if (kind === 'system') {
    const c = state.connection;
    const models = c.models || [];
    openModal('สถานะ Antigravity & โมเดล',
      '<div class="item-card"><div class="item-row"><strong>' + esc(c.version || 'ไม่พบ Antigravity CLI') + '</strong>' +
      '<span class="pill ' + (c.account ? 'ok' : 'err') + '">' + (c.account ? 'พร้อมใช้งาน' : 'ยังไม่พร้อม') + '</span></div>' +
      '<div class="chip-list"><span class="pill ' + (c.renderer ? 'ok' : 'err') + '">ระบบเรนเดอร์ ' + (c.renderer ? '✓' : '✗') + '</span>' +
      '<span class="pill ' + (c.voiceReady ? 'ok' : 'warn') + '">เสียงพากย์ในตัว ' + (c.voiceReady ? '✓' : '✗') + '</span>' +
      '<span class="pill">' + models.length + ' โมเดล</span></div></div>' +
      (p && models.length && !c.forcedModel
        ? '<form data-form="save-model" style="display:flex;flex-direction:column;gap:12px"><label class="field">เลือกโมเดล Antigravity สำหรับโปรไฟล์นี้<select name="model"><option value="">อัตโนมัติ (ตัวท็อป: ' + esc(c.model) + ')</option>' +
          models.map(m => '<option value="' + esc(m.id) + '"' + (p.model === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') +
          '</select></label>' +
          '<label class="field">ระดับพลังการคิดของ AI (Effort)<select name="aiEffort">' +
          [
            ['high', 'สูงสุด (High · ภาพสวยสุด ละเอียดสุด · ค่าเริ่มต้น)'],
            ['auto', 'อัตโนมัติประหยัด Token (Auto Smart · วาดฉากใช้ High, แชท/วางแผน/ซ่อมใช้ Medium)'],
            ['medium', 'กลาง (Medium · สมดุล เร็วและประหยัด)'],
            ['low', 'เร็ว (Low · ร่างไวสุด)'],
          ].map(([k, lbl]) =>
            '<option value="' + k + '"' + ((p.aiEffort || 'high') === k ? ' selected' : '') + '>' + lbl + '</option>').join('') +
          '</select></label>' +
          '<div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-action="refresh-conn">' + ic('refresh') + ' ตรวจใหม่</button>' +
          '<button type="submit" class="btn accent">บันทึกโมเดล &amp; พลังคิด</button></div></form>'
        : '<div style="display:flex;justify-content:flex-end"><button type="button" class="btn" data-action="refresh-conn">' + ic('refresh') + ' ตรวจการเชื่อมต่อใหม่</button></div>'),
      false, 'system');
  }
}
