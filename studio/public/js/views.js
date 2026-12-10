/**
 * Lemo Studio Primary Page Views (Topbar, Profile Hub, Wizard, Bento Workspace & Cards).
 */
import {
  activeTarget, currentEpisode, currentProfile, esc, estimateShotPace, findStyle,
  formatBubbleHtml, formatElapsed, friendlyJobSub, friendlyJobTitle, ic,
  isContinuitySeries, isRunning, isSeriesType,
  progressStepsHtml, speakerOptionsHtml, state, tagBarHtml, totalShotSeconds,
  voiceInfo, voiceSelectHtml, voiceStylePresetsList,
} from './state.js';
import { previousVideoNotice } from './build-status.js';

export function topbar() {
  const c = state.connection;
  const p = currentProfile();
  const target = activeTarget(p);
  const running = state.view === 'workspace' && isRunning(p);
  const epQuery = isSeriesType(p?.type) && target ? '?ep=' + encodeURIComponent(target.id) : '';

  const statusPill = running
    ? '<button type="button" class="pill ok" data-action="expand" data-value="logs" title="คลิกเพื่อดูการทำงานสด"><span class="dot pulse"></span> กำลังสร้าง · <span data-live-elapsed>' + formatElapsed(p.job.startedAt) + '</span></button>'
    : '<button type="button" class="pill ' + (c.account ? 'ok' : 'warn') + '" data-action="expand" data-value="system" title="ดูสถานะ Antigravity และเลือกโมเดล"><span class="dot"></span>' +
      (c.account ? 'Antigravity พร้อม' : 'ตรวจ Antigravity') + '</button>';

  if (state.view === 'workspace' && p) {
    return '<header class="topbar"><div class="topbar-left">' +
      '<button type="button" class="btn ghost sm" data-action="go-hub">' + ic('back') + ' โปรไฟล์</button>' +
      '<span class="workspace-title">' + esc(p.title) + '</span>' +
      '<button type="button" class="icon-btn xs" data-action="expand" data-value="settings" title="ตั้งค่าโปรไฟล์ ชื่อ ภาษา และคำอ่าน"' + (running ? ' disabled' : '') + '>' + ic('settings') + '</button>' +
      '<span class="pill ' + (isContinuitySeries(p) ? 'continuity' : isSeriesType(p.type) ? 'series' : 'ok') + '">' + (isContinuitySeries(p) ? 'ซีรีส์ต่อเนื่อง AI' : isSeriesType(p.type) ? 'ซีรีส์รายตอน' : 'คลิปสั้นจบในตัว') + '</span>' +
      '</div><div class="topbar-right">' +
      (target?.output ? '<a class="btn soft sm' + (running ? ' is-disabled' : '') + '" href="/api/projects/' + esc(p.id) + '/export/film.mp4' + epQuery + (epQuery ? '&' : '?') + 'download"' + (running ? ' tabindex="-1" aria-disabled="true"' : '') + '>' + ic('download') + ' ดาวน์โหลด MP4</a>' : '') +
      (target?.output ? '<button type="button" class="btn soft sm" data-action="download-cover" title="ดาวน์โหลดปกเป็น PNG ตามที่ตั้งไว้ล่าสุด (ถ้ายังไม่มีภาพปกจะเปิดหน้าทำปก)"' + (running ? ' disabled' : '') + '>' + ic('download') + ' ดาวน์โหลดปก</button>' : '') +
      statusPill + '</div></header>';
  }
  return '<header class="topbar"><div class="topbar-left">' +
    (state.view === 'create' ? '<button type="button" class="btn ghost sm" data-action="go-hub">' + ic('back') + ' กลับ</button>' : '') +
    '<div class="brand"><div class="brand-mark">' + ic('spark') + '</div><div><span class="brand-name">Lemo Studio</span><span class="brand-sub">Antigravity · Clarity Meets Control</span></div></div>' +
    '</div><div class="topbar-right">' + statusPill +
    (state.view === 'hub' ? '<button type="button" class="btn accent" data-action="go-create">' + ic('plus') + ' สร้างโปรไฟล์ใหม่</button>' : '') +
    '</div></header>';
}

function hubExcerpt(p, fallback) {
  const raw = (isSeriesType(p.type) ? (p.series?.premise || p.episodes?.[0]?.treatment || p.brief) : (p.treatment || p.brief)) || fallback || '';
  const clean = String(raw).replace(/[…\.—–\-_=]{4,}/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return 'พร้อมเริ่มวางสตอรีบอร์ดและสร้างคลิป';
  return clean.length > 130 ? clean.slice(0, 130).trim() + '…' : clean;
}

export function hubView() {
  const cards = state.projects.map(p => {
    const s = findStyle(p.style);
    const v = voiceInfo(p.voice);
    const running = isRunning(p);
    const readyCount = isSeriesType(p.type) ? p.episodes.filter(e => e.output).length : (p.output ? 1 : 0);
    const desc = hubExcerpt(p, s?.name);
    return '<article class="profile-card">' +
      '<div class="profile-cover" role="button" tabindex="0" data-action="open-profile" data-value="' + esc(p.id) + '">' +
      (s?.poster ? '<img src="' + esc(s.poster) + '" alt="" loading="lazy">' : '') +
      '<span class="profile-cover-badge pill ' + (running ? 'warn' : isContinuitySeries(p) ? 'continuity' : isSeriesType(p.type) ? 'series' : 'ok') + '">' +
      (running ? '<span class="dot pulse"></span> กำลังสร้างงาน…' : isContinuitySeries(p) ? 'ซีรีส์ต่อเนื่อง · ' + p.episodes.length + ' ตอน' : isSeriesType(p.type) ? 'ซีรีส์ · ' + p.episodes.length + ' ตอน' : 'คลิปสั้นจบในตัว') + '</span>' +
      '<button type="button" class="icon-btn profile-cover-del" data-action="delete-profile" data-value="' + esc(p.id) + '" title="ลบโปรไฟล์"' + (running ? ' disabled' : '') + '>' + ic('trash') + '</button>' +
      '</div><div class="profile-body" role="button" tabindex="0" data-action="open-profile" data-value="' + esc(p.id) + '">' +
      '<h3 title="' + esc(p.title) + '">' + esc(p.title) + '</h3>' +
      '<p class="profile-desc">' + esc(desc) + '</p>' +
      '<div class="profile-meta">' +
      '<span class="pill">' + esc(s?.name || p.style) + '</span>' +
      '<span class="pill">' + esc(p.ratio) + '</span>' +
      (readyCount ? '<span class="pill ok">มีวิดีโอแล้ว' + (isSeriesType(p.type) ? ' ' + readyCount + ' ตอน' : '') + '</span>' : '<span class="pill">' + esc(v.label.split(' ')[0]) + '</span>') +
      '</div></div></article>';
  }).join('');

  return '<main class="hub-wrap"><div class="hub-hero"><div>' +
    '<h1>เลือกโปรไฟล์คลิปของคุณ</h1>' +
    '<p>สร้างโปรไฟล์ก่อนเข้าสตูดิโอ เลือกได้ทั้งแบบ <strong>คลิปสั้นจบในตัว</strong> และ <strong>การ์ตูน / ซีรีส์รายตอนแบ่ง EP</strong> — จากนั้นพิมพ์ไอเดีย วางสตอรีบอร์ด และสร้างวิดีโอในหน้าเดียว</p>' +
    '</div></div><section class="profile-grid">' +
    '<button type="button" class="profile-card new-card" data-action="go-create"><span class="new-plus">' + ic('plus') + '</span>' +
    '<h3>สร้างโปรไฟล์ใหม่</h3><p style="color:var(--ink-2);font-size:13px">เลือกประเภทและตั้งชื่อเรื่อง แล้วเข้าไปปรับแต่งแบบ Real Time ด้านใน</p></button>' +
    cards + '</section></main>';
}

export function createProfileView() {
  const w = state.wizard;
  const isSeries = isSeriesType(w.type);
  const preset = w.preset || 'hd-2d';
  const presets = [
    ['hd-2d', '2.5D Pixel Art (HD-2D 3D แท้)', 'ฉาก 3D จิ๋ว + Tilt-Shift + Bloom + พิกเซลสไปรต์ · ฟรี 100%'],
    ['ai-cinema', 'AI Cinema · 2.5D ภาพสวยอัตโนมัติ', 'เจนภาพทุกฉากด้วย Image Generator + กล้อง 2.5D ลื่นๆ'],
    ['stickman-flow', 'Stickman 3D · AI Cinema / Flow', 'การ์ตูน Stickman 2D ในฉาก 3D + รองรับ Flow/หั่นบอร์ด'],
    ['netflix-doc', 'สารคดี Netflix / CCTV', 'บอร์ดสืบสวน + เอกสาร + กล้องวงจรปิด · ฟรี 100%'],
  ];
  return '<main class="wizard-wrap"><form class="wizard-card" data-form="create-profile">' +
    '<div><h1 style="font-size:24px;margin-bottom:4px">สร้างโปรไฟล์ใหม่</h1>' +
    '<p style="color:var(--ink-2)">เลือกแนวคลิปและตั้งชื่อเรื่อง ระบบจะตั้งค่าโทนสี สไตล์ และเสียงพากย์ให้พร้อมทำงานทันที</p></div>' +
    '<div><p class="field" style="margin-bottom:8px">1. รูปแบบโปรเจกต์</p><div class="type-grid">' +
    '<button type="button" class="type-option" data-action="wiz-type" data-value="standalone" aria-pressed="' + (w.type === 'standalone') + '">' +
    '<strong>' + ic('film') + ' คลิปสั้นจบในตัว</strong><span>คลิปเดียวจบ เช่น เล่าเรื่อง, สารคดี, Reels/TikTok หรืออนิเมชันสั้น</span></button>' +
    '<button type="button" class="type-option series-opt" data-action="wiz-type" data-value="series" aria-pressed="' + (w.type === 'series') + '">' +
    '<strong>' + ic('layers') + ' การ์ตูน / ซีรีส์รายตอน (EP)</strong><span>แบ่งตอน EP 01, EP 02… พร้อมระบบล็อกตัวละครต่อเนื่อง</span></button>' +
    '<button type="button" class="type-option continuity-opt" data-action="wiz-type" data-value="series-continuity" aria-pressed="' + (w.type === 'series-continuity') + '">' +
    '<strong>' + ic('spark') + ' ซีรีส์ต่อเนื่อง (AI Memory)</strong><span>ความจำข้ามตอนอัตโนมัติ (Hook/ปมค้าง/ฉากจบ) + ล็อกเสียงตัวละคร + แชร์ชีตภาพทุก EP</span></button>' +
    '</div></div>' +
    '<div><p class="field" style="margin-bottom:8px">2. แนวคลิปหลัก (เปลี่ยนทีหลังได้ตลอด)</p><div class="preset-grid">' +
    presets.map(([id, title, sub]) =>
      '<button type="button" class="preset-option" data-action="wiz-preset" data-value="' + id + '" aria-pressed="' + (preset === id) + '">' +
      '<strong>' + esc(title) + '</strong><span>' + esc(sub) + '</span></button>'
    ).join('') +
    '</div></div>' +
    '<label class="field">3. ตั้งชื่อเรื่อง / ชื่อโปรไฟล์<input name="title" data-wiz="title" required autofocus maxlength="100" value="' + esc(w.title) + '" placeholder="' + (isSeries ? 'เช่น ตำนานนินจาแมวส้ม' : 'เช่น วิวัฒนาการของโลก') + '"></label>' +
    '<div style="display:flex;justify-content:flex-end;gap:10px;padding-top:4px">' +
    '<button type="button" class="btn" data-action="go-hub">ยกเลิก</button>' +
    '<button type="submit" class="btn accent">' + ic('spark') + ' สร้างโปรไฟล์และเข้าสตูดิโอ</button>' +
    '</div></form></main>';
}

function episodesBlock(p, running) {
  const activeEp = currentEpisode(p);
  return '<section class="block interactive"><div class="block-head"><div class="block-title"><span class="block-icon indigo">' + ic('layers') +
    '</span><div><h2>ตอนทั้งหมดในซีรีส์</h2><small>เลือก EP เพื่อวางสตอรีบอร์ดหรือสร้างทีละตอน · ข้อมูลตัวละครเชื่อมกันทุกตอน</small></div></div>' +
    '<div class="block-actions"><span class="pill series">' + p.episodes.length + ' ตอน</span>' +
    '<button type="button" class="icon-btn" data-action="expand" data-value="episodes" title="ขยายจัดการตอนทั้งหมด"' + (running ? ' disabled' : '') + '>' + ic('expand') + '</button></div></div>' +
    '<div class="ep-strip">' +
    p.episodes.map(ep => {
      const done = Boolean(ep.output);
      const secSum = totalShotSeconds(ep);
      return '<button type="button" class="ep-card" data-action="select-ep" data-value="' + esc(ep.id) + '" aria-pressed="' + (ep.id === activeEp?.id) + '"' + (running ? ' disabled' : '') + '>' +
        '<div class="ep-card-top"><span>EP ' + String(ep.number).padStart(2, '0') + '</span><span class="pill ' + (done ? 'ok' : '') + '" style="padding:1px 7px;font-size:10.5px">' + (done ? 'พร้อมดู' : 'ร่าง') + '</span></div>' +
        '<strong>' + esc(ep.title) + '</strong>' +
        '<small>' + (done ? ep.output.duration.toFixed(1) + ' วิ' : (secSum ? ep.shots.length + ' ฉาก · ~' + secSum + ' วิ' : (ep.durationMode === 'fixed' ? ep.duration + ' วิ' : 'ความยาวอัตโนมัติ'))) + '</small></button>';
    }).join('') +
    '<button type="button" class="ep-add" data-action="add-ep"' + (running ? ' disabled' : '') + '>' + ic('plus') + '<span>เพิ่มตอนใหม่</span></button>' +
    '</div></section>';
}

function videoStageBlock(p, target, running) {
  const s = findStyle(p.style);
  const out = target?.output;
  const epParam = isSeriesType(p.type) && target ? 'ep=' + encodeURIComponent(target.id) + '&' : '';
  const stageTitle = isSeriesType(p.type) ? 'วิดีโอ · EP ' + String(target.number).padStart(2, '0') + ' ' + target.title : 'วิดีโอที่สร้าง';
  const ratioClass = 'ratio-' + p.ratio.replace(':', '-');
  const durMode = target?.durationMode || p.durationMode || 'auto';
  const curDur = target?.duration || p.duration || 25;
  const presetVal = durMode === 'auto' ? 'auto' : ([15, 30, 45, 60, 90, 120, 180].includes(Number(curDur)) ? String(Number(curDur)) : 'custom');

  const qualityLabel = q => ({ hd: '720p', fhd: '1080p', qhd: '2K 1440p', uhd: '4K 2160p' }[q] || '1080p');
  const metaText = out
    ? out.size.replace('x', '×') + ' · ' + out.fps + ' fps · ' + out.duration.toFixed(1) + ' วินาที'
    : p.ratio + ' · ' + qualityLabel(p.quality) + ' · ' + (durMode === 'auto' ? 'ความยาวอัตโนมัติ' : curDur + ' วินาที');

  const outOfSync = Boolean(out) && !running && (
    (out.style && out.style !== p.style) ||
    (out.ratio && out.ratio !== p.ratio) ||
    (out.quality && out.quality !== p.quality) ||
    (out.voice && out.voice !== p.voice) ||
    ((out.voiceStyle || '') !== (p.voiceStyle || '')) ||
    (out.pacing && out.pacing !== (p.pacing || 'balanced')) ||
    (out.captionStyle && out.captionStyle !== (p.captionStyle || 'kinetic')) ||
    (out.bgmMode && out.bgmMode !== p.bgmMode) ||
    ((out.musicPalette || '') !== (p.musicPalette || '')) ||
    (out.fps && Number(out.fps) !== Number(p.fps)) ||
    out.revision !== p.revision
  );
  const rerenderableChange = Boolean(out) && outOfSync &&
    (!out.style || out.style === p.style) &&
    (!out.ratio || out.ratio === p.ratio) &&
    (!out.captionStyle || out.captionStyle === (p.captionStyle || 'kinetic'));

  const oldVideoNotice = previousVideoNotice(p, target, running);

  const hasCheckpoint = Boolean(target?.checkpoint) && !running;
  const cpLabel = target?.checkpoint?.stage === 'visual_done'
    ? 'สร้างเสียงและภาพเสร็จแล้วจากรอบก่อน — กดทำต่อเพื่อเรนเดอร์ทันที'
    : 'บันทึกเสียงพากย์ไว้แล้วจากรอบก่อน — กดทำต่อเพื่อสร้างภาพและเรนเดอร์โดยไม่ต้องพากย์ซ้ำ';

  return '<section class="block interactive lock-exempt"><div class="block-head"><div class="block-title"><span class="block-icon emerald">' + ic('film') +
    '</span><div><h2>' + esc(stageTitle) + '</h2><small>' + esc(metaText) + '</small></div></div>' +
    '<div class="block-actions">' +
    (target?.source?.job && !target?.source?.hybridOnly ? '<button type="button" class="btn sm ghost" data-action="open-live-preview" title="เปิดพรีวิวฉากสดแบบเลื่อนดูทีละเฟรม/ทีละช็อต"' + (running ? ' disabled' : '') + '>' + ic('play') + ' พรีวิวฉากสด</button>' : '') +
    (out ? '<button type="button" class="btn sm ghost" data-action="open-cover" title="ทำปกคลิป 16:9 และ 9:16 จากเนื้อเรื่องและตัวละคร"' + (running ? ' disabled' : '') + '>' + ic('image') + ' ทำปก</button>' : '') +
    (out ? '<a class="btn sm ghost' + (running ? ' is-disabled' : '') + '" href="/api/projects/' + esc(p.id) + '/export/poster.jpg?' + epParam + 'download"' + (running ? ' tabindex="-1" aria-disabled="true"' : '') + '>ภาพปก</a>' : '') +
    (out?.captions ? '<a class="btn sm' + (running ? ' is-disabled' : '') + '" href="/api/projects/' + esc(p.id) + '/export/captions.srt?' + epParam + 'download"' + (running ? ' tabindex="-1" aria-disabled="true"' : '') + '>SRT</a>' : '') +
    (out ? '<a class="btn sm soft' + (running ? ' is-disabled' : '') + '" href="/api/projects/' + esc(p.id) + '/export/film.mp4?' + epParam + 'download"' + (running ? ' tabindex="-1" aria-disabled="true"' : '') + '>' + ic('download') + ' MP4</a>' : '') +
    '<button type="button" class="icon-btn" data-action="expand" data-value="video" title="ขยายวิดีโอเต็มจอ"' + (running || (!out && !s?.demo) ? ' disabled' : '') + '>' + ic('expand') + '</button>' +
    '</div></div>' +

    '<div class="stage-canvas"><div class="stage-frame ' + ratioClass + '">' +
    (out
      ? '<video id="stage-video" controls playsinline preload="metadata" src="/api/projects/' + esc(p.id) + '/export/film.mp4?' + epParam + 'v=' + esc(out.job) + '" poster="/api/projects/' + esc(p.id) + '/export/poster.jpg?' + epParam + 'v=' + esc(out.job) + '">' +
        (out.captions && !out.burnedCaptions ? '<track kind="subtitles" label="ไทย" src="/api/projects/' + esc(p.id) + '/export/captions.vtt?' + epParam + 'v=' + esc(out.job) + '">' : '') + '</video>'
      : (s?.poster ? '<img src="' + esc(s.poster) + '" alt="">' : '') +
        '<div class="stage-overlay"><span class="pill" style="background:rgba(255,255,255,0.16);border-color:rgba(255,255,255,0.28);color:#fff">' + esc(p.ratio) + ' · ' + esc(s?.name || p.style) + '</span>' +
        '<h3>พิมพ์ไอเดียในแชทเพื่อวางสตอรีบอร์ด</h3>' +
        '<p>ปรับแก้แต่ละฉากในบล็อกสตอรีบอร์ดด้านล่างได้อิสระ แล้วกดปุ่ม "สร้างวิดีโอ" เมื่อพร้อม</p></div>') +
    (running ? '<div class="stage-progress">' +
      '<div style="display:flex;gap:8px;align-items:center"><span class="pill ok"><span class="dot pulse"></span> <span data-live-pct>' + Math.min(100, Math.max(5, p.job.progress || 8)) + '%</span></span>' +
      '<span class="pill elapsed-pill" data-live-elapsed>' + formatElapsed(p.job.startedAt) + '</span></div>' +
      '<div class="stage-progress-title" data-live-title>' + esc(friendlyJobTitle(p.job)) + '</div>' +
      '<progress data-live-progress value="' + Math.min(100, Math.max(5, p.job.progress || 8)) + '" max="100"></progress>' +
      '<div class="stage-progress-sub" data-live-status>' + esc(friendlyJobSub(p.job)) + '</div>' +
      progressStepsHtml(p.job) +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">' +
      '<button type="button" class="btn sm ghost" data-action="expand" data-value="logs">ดูบันทึกสด</button>' +
      '<button type="button" class="btn danger sm" data-action="cancel-job">' + ic('stop') + ' หยุดการทำงาน</button></div></div>' : '') +
    '</div></div>' +

    (oldVideoNotice ? '<div class="sync-banner" role="alert"><span>' + esc(oldVideoNotice) + '</span></div>' : '') +

    (hasCheckpoint ? '<div class="resume-banner"><span>' + esc(cpLabel) + '</span>' +
      '<button type="button" class="btn sm accent" data-action="resume-job">' + ic('play') + ' ทำต่อจากจุดที่ค้าง</button></div>' : '') +

    (outOfSync ? '<div class="sync-banner" id="sync-banner"><span>มีการปรับตั้งค่าหรือสตอรีบอร์ดใหม่จากวิดีโอล่าสุด</span><div style="display:flex;gap:6px;flex-wrap:wrap">' +
      (rerenderableChange && target?.source ? '<button type="button" class="btn sm" data-action="rerender">' + ic('refresh') + ' อัปเดตเสียง/คุณภาพเร็ว</button>' : '') +
      (target?.shots?.length ? '<button type="button" class="btn sm accent" data-action="produce-video">' + ic('spark') + ' สร้างวิดีโอใหม่ตามสตอรีบอร์ด</button>' : '') +
      '</div></div>' : '') +

    '<div class="live-bar">' +
    '<div class="seg-group" role="group" aria-label="สัดส่วนวิดีโอ">' +
    [['16:9', '16:9 แนวนอน'], ['9:16', '9:16 แนวตั้ง'], ['1:1', '1:1 จัตุรัส']].map(([k, label]) =>
      '<button type="button" class="seg-btn" data-action="set-ratio" data-value="' + k + '" aria-pressed="' + (p.ratio === k) + '"' + (running ? ' disabled' : '') + '>' + label + '</button>').join('') +
    '</div>' +
    '<div class="live-mini">' +
    '<select data-profile-field="quality" aria-label="ความละเอียด"' + (running ? ' disabled' : '') + '>' +
    '<option value="hd"' + (p.quality === 'hd' ? ' selected' : '') + '>720p เร็ว</option>' +
    '<option value="fhd"' + (p.quality === 'fhd' ? ' selected' : '') + '>1080p คมชัด</option>' +
    '<option value="qhd"' + (p.quality === 'qhd' ? ' selected' : '') + '>2K (1440p)</option>' +
    '<option value="uhd"' + (p.quality === 'uhd' ? ' selected' : '') + '>4K Ultra (2160p)</option></select>' +
    '<select data-duration-preset aria-label="ความยาวคลิป"' + (running ? ' disabled' : '') + '>' +
    '<option value="auto"' + (presetVal === 'auto' ? ' selected' : '') + '>ความยาวอัตโนมัติ</option>' +
    '<option value="15"' + (presetVal === '15' ? ' selected' : '') + '>~15 วิ</option>' +
    '<option value="30"' + (presetVal === '30' ? ' selected' : '') + '>~30 วิ</option>' +
    '<option value="45"' + (presetVal === '45' ? ' selected' : '') + '>~45 วิ</option>' +
    '<option value="60"' + (presetVal === '60' ? ' selected' : '') + '>~60 วิ</option>' +
    '<option value="90"' + (presetVal === '90' ? ' selected' : '') + '>~90 วิ</option>' +
    '<option value="120"' + (presetVal === '120' ? ' selected' : '') + '>~2 นาที</option>' +
    '<option value="180"' + (presetVal === '180' ? ' selected' : '') + '>~3 นาที</option>' +
    '<option value="custom"' + (presetVal === 'custom' ? ' selected' : '') + '>กำหนดเอง…</option></select>' +
    (presetVal === 'custom' ? '<input type="number" min="4" max="600" step="1" data-live-duration value="' + esc(curDur) + '" aria-label="ความยาววินาที"' + (running ? ' disabled' : '') + '><span class="live-unit">วิ</span>' : '') +
    '<button type="button" class="btn sm ghost" data-action="expand" data-value="settings" title="ตั้งค่าโทนสี จังหวะ ภาษา และคำอ่าน"' + (running ? ' disabled' : '') + '>' + ic('settings') + ' ตั้งค่า</button>' +
    '</div></div></section>';
}

function storyboardBlock(p, target, running) {
  const shots = target?.shots || [];
  const totalSec = totalShotSeconds(target);
  const dis = running ? ' disabled' : '';
  const stills = target?.output?.stills || [];
  const videoAssets = (p.assets || []).filter(a => a.type.startsWith('video/'));
  const imageAssets = (p.assets || []).filter(a => a.type.startsWith('image/'));
  const nFlow = shots.filter(s => s.visualType === 'video').length;
  const nDoc = shots.filter(s => s.visualType === 'doc').length;
  const nImg = shots.filter(s => s.visualType === 'image').length;
  const nCode = shots.length - nFlow - nDoc - nImg;
  const hasSpeakerOverride = shots.some(s => s.speaker && s.speaker !== 'none' && s.speaker !== p.voice);
  const budgetText = shots.length
    ? [
        nCode ? 'Lemo: ' + nCode : '',
        nDoc ? 'Netflix Doc: ' + nDoc : '',
        nImg ? 'ภาพนิ่ง: ' + nImg : '',
        nFlow ? 'Flow: ' + nFlow + ' (~' + (nFlow * 30) + ' เครดิต)' : '',
      ].filter(Boolean).join(' · ')
    : '';

  return '<section class="block interactive"><div class="block-head"><div class="block-title"><span class="block-icon amber">' + ic('board') +
    '</span><div><h2>สตอรีบอร์ด</h2><small id="sb-summary">' +
    (shots.length ? shots.length + ' ฉาก · ประมาณ ' + totalSec.toFixed(1) + ' วิ' + (budgetText ? ' · ' + budgetText : '') : 'ยังไม่มีสตอรีบอร์ด · พิมพ์ไอเดียในแชทขวาหรือกดเพิ่มฉากเอง') +
    '</small></div></div>' +
    '<div class="block-actions">' +
    (hasSpeakerOverride ? '<button type="button" class="btn sm soft" data-action="sync-shot-speakers" title="ล้างผู้พูดเดิมรายฉากให้ใช้เสียงหลักของโปรไฟล์ทุกฉาก"' + dis + '>ใช้เสียงหลักทุกฉาก</button>' : '') +
    (shots.length ? '<button type="button" class="btn sm ghost" data-action="expand" data-value="flow" title="สร้าง Master Storyboard, หั่นแผ่นลงฉาก & Flow Prompts"' + dis + '>' + ic('film') + ' Flow / หั่นบอร์ด</button>' : '') +
    '<button type="button" class="btn sm ghost" data-action="add-shot"' + dis + '>' + ic('plus') + ' เพิ่มฉาก</button>' +
    '<button type="button" class="icon-btn" data-action="expand" data-value="storyboard" title="ขยายแก้ไขสตอรีบอร์ดเต็มจอ"' + dis + '>' + ic('expand') + '</button>' +
    '<button type="button" class="btn sm accent" data-action="produce-video"' + (running || !shots.length ? ' disabled' : '') + '>' + ic('spark') + ' สร้างวิดีโอ</button>' +
    '</div></div>' +

    (target?.treatment ? '<div class="sb-concept"><strong>แนวคิดเรื่อง:</strong> ' + esc(target.treatment) + '</div>' : '') +

    (shots.length
      ? '<div class="sb-list">' + shots.map((sh, i) => {
          const pace = estimateShotPace(sh, i === shots.length - 1);
          const stillFile = stills[i] || '';
          const playing = state.previewShotIdx === i;
          const vt = sh.visualType || 'code';
          const clipObj = sh.clipAsset ? (p.assets || []).find(a => a.id === sh.clipAsset) : null;
          const hasCustomSay = Boolean(String(sh.say || '').trim());
          const hasCustomSpeaker = Boolean(sh.speaker);
          const autoOpenMore = vt !== 'code';
          const badgeHtml = vt === 'video'
            ? '<span class="pill ' + (clipObj ? 'ok' : 'warn') + '" style="font-size:10.5px;padding:1px 7px">' + (clipObj ? 'Flow · พร้อม' : 'Flow · รอคลิป') + '</span>'
            : vt === 'doc'
              ? '<span class="pill" style="font-size:10.5px;padding:1px 7px">Netflix Doc</span>'
              : vt === 'image'
                ? '<span class="pill ' + (clipObj ? 'ok' : 'warn') + '" style="font-size:10.5px;padding:1px 7px">' + (clipObj ? 'ภาพนิ่ง' : 'รอภาพ') + '</span>'
                : '';
          const stillVer = target?.output?.job || target?.source?.job || '';
          const stillQuery = [isSeriesType(p.type) && target ? 'ep=' + encodeURIComponent(target.id) : '', stillVer ? 'v=' + encodeURIComponent(stillVer) : ''].filter(Boolean).join('&');
          const thumbHtml = clipObj && clipObj.type?.startsWith('image/')
            ? '<img class="sb-still-thumb" src="/api/projects/' + esc(p.id) + '/assets/' + esc(clipObj.id) + '" alt="ฉาก ' + (i + 1) + '">'
            : (stillFile ? '<img class="sb-still-thumb" src="/api/projects/' + esc(p.id) + '/stills/' + esc(stillFile) + (stillQuery ? '?' + stillQuery : '') + '" data-action="preview-still" data-value="' + esc(stillFile) + '" alt="ฉาก ' + (i + 1) + '" title="คลิกดูเฟรมตัวอย่างฉาก ' + (i + 1) + '">' : '');
          const canShotOps = Boolean(target?.source?.job || target?.output?.job);
          return '<div class="sb-card" data-shot-idx="' + i + '">' +
            '<div class="sb-card-head">' +
            thumbHtml +
            '<span class="sb-num">ฉาก ' + (i + 1) + '</span>' +
            '<input class="sb-title-input" data-shot-inline="title" data-idx="' + i + '" value="' + esc(sh.title) + '" placeholder="ชื่อฉาก"' + dis + '>' +
            badgeHtml +
            '<button type="button" class="icon-btn xs' + (playing ? ' playing' : '') + '" data-action="preview-shot-voice" data-value="' + i + '" title="ทดลองฟังเสียงพูดฉากนี้"' + (running || (!sh.voice && !sh.say) || sh.speaker === 'none' ? ' disabled' : '') + '>' + ic(playing ? 'stop' : 'volume') + '</button>' +
            (canShotOps && !target?.source?.hybridOnly ? '<button type="button" class="btn xs ghost" data-action="open-revise-shot" data-value="' + i + '" title="แก้ภาพเฉพาะฉากนี้โดยไม่พากย์ใหม่"' + dis + '>' + ic('spark') + ' แก้ภาพ</button>' : '') +
            (canShotOps && (sh.voice || sh.say) && sh.speaker !== 'none' ? '<button type="button" class="btn xs ghost" data-action="retake-shot-voice" data-value="' + i + '" title="อัดเสียงพากย์ใหม่เฉพาะฉากนี้"' + dis + '>' + ic('mic') + ' อัดเสียงใหม่</button>' : '') +
            '<span class="pill ' + (pace.state === 'warn' ? 'warn' : 'ok') + '" data-pace-idx="' + i + '" style="font-size:10.5px;padding:1px 7px">' + esc(pace.label) + '</span>' +
            '<label class="sb-sec-wrap"><input class="sb-sec-input" type="number" step="0.5" min="0.5" max="180" data-shot-inline="seconds" data-idx="' + i + '" value="' + esc(sh.seconds) + '"' + dis + '><span>วิ</span></label>' +
            '<button type="button" class="icon-btn xs" data-action="move-shot-up" data-value="' + i + '" title="เลื่อนขึ้น"' + (running || i === 0 ? ' disabled' : '') + '>' + ic('up') + '</button>' +
            '<button type="button" class="icon-btn xs" data-action="move-shot-down" data-value="' + i + '" title="เลื่อนลง"' + (running || i === shots.length - 1 ? ' disabled' : '') + '>' + ic('down') + '</button>' +
            '<button type="button" class="icon-btn xs" data-action="del-shot" data-value="' + i + '" title="ลบฉาก"' + dis + '>' + ic('trash') + '</button>' +
            '</div>' +
            '<div class="sb-fields">' +
            '<label class="sb-field"><span>ภาพและมุมกล้องในฉาก</span><textarea data-shot-inline="visual" data-idx="' + i + '" placeholder="อธิบายสิ่งที่เห็นในฉากนี้…"' + dis + '>' + esc(sh.visual) + '</textarea></label>' +
            '<label class="sb-field"><span>บทพูด (ซับไตเติล)</span><textarea data-shot-inline="voice" data-idx="' + i + '" placeholder="คำพูดพากย์เสียงสำหรับฉากนี้…"' + dis + '>' + esc(sh.voice) + '</textarea></label>' +
            '</div>' +
            '<details class="sb-more" data-shot-details="' + i + '"' + (autoOpenMore ? ' open' : '') + '>' +
            '<summary><span>ปรับแต่งฉาก · ชนิดภาพ / เสียง / คำอ่าน</span>' +
            '<small>' + [
              vt === 'code' ? 'Lemo โค้ด' : vt === 'doc' ? 'Netflix Doc' : vt === 'video' ? 'Google Flow' : 'ภาพนิ่ง',
              hasCustomSpeaker ? 'เปลี่ยนเสียงเฉพาะฉาก' : '',
              hasCustomSay ? 'มีคำอ่าน/อารมณ์' : '',
            ].filter(Boolean).join(' · ') + '</small></summary>' +
            '<div class="sb-more-body">' +
            '<div class="sb-engine-bar">' +
            '<select class="sb-engine-sel" data-shot-inline="visualType" data-idx="' + i + '" title="เครื่องยนต์สร้างภาพของฉากนี้"' + dis + '>' +
            '<option value="code"' + (vt === 'code' ? ' selected' : '') + '>ภาพ: Lemo โค้ด (ฟรี)</option>' +
            '<option value="doc"' + (vt === 'doc' ? ' selected' : '') + '>ภาพ: Netflix Doc / CCTV (ฟรี)</option>' +
            '<option value="video"' + (vt === 'video' ? ' selected' : '') + '>ภาพ: คลิป Google Flow / วิดีโอ</option>' +
            '<option value="image"' + (vt === 'image' ? ' selected' : '') + '>ภาพ: ภาพนิ่ง Ken Burns (ฟรี)</option></select>' +
            '<select class="sb-speaker-sel" data-shot-inline="speaker" data-idx="' + i + '" title="ผู้พูดของฉากนี้"' + dis + '>' +
            speakerOptionsHtml(sh.speaker || '') + '</select>' +
            (vt === 'doc'
              ? '<select class="sb-engine-sub" data-shot-inline="docPreset" data-idx="' + i + '" title="รูปแบบฉากสารคดี"' + dis + '>' +
                [['crime', 'บอร์ดสืบสวนอาชญากรรม'], ['scandal', 'ธุรกิจฉาว / การเงิน'], ['news', 'ข่าวสืบสวน'], ['history', 'สารคดีประวัติศาสตร์'], ['redacted', 'เอกสารปกปิด (Redacted)'], ['chat', 'บับเบิลแชทเด้ง'], ['cctv', 'กล้องวงจรปิด CCTV']].map(([k, lbl]) =>
                  '<option value="' + k + '"' + ((sh.docPreset || 'crime') === k ? ' selected' : '') + '>' + lbl + '</option>').join('') +
                '</select>' +
                '<select class="sb-engine-sub" data-shot-inline="clipAsset" data-idx="' + i + '" title="ภาพประกอบบนการ์ด (ถ้ามี)"' + dis + '>' +
                '<option value="">ภาพการ์ดอัตโนมัติ</option>' +
                imageAssets.map(a => '<option value="' + esc(a.id) + '"' + (sh.clipAsset === a.id ? ' selected' : '') + '>' + esc(a.name.slice(0, 22)) + '</option>').join('') + '</select>'
              : '') +
            (vt === 'video'
              ? '<select class="sb-engine-sub" data-shot-inline="clipAsset" data-idx="' + i + '" title="เลือกคลิป MP4 จาก Google Flow"' + dis + '>' +
                '<option value="">ยังไม่ใส่คลิป Flow…</option>' +
                videoAssets.map(a => '<option value="' + esc(a.id) + '"' + (sh.clipAsset === a.id ? ' selected' : '') + '>' + esc(a.name.slice(0, 22)) + '</option>').join('') + '</select>' +
                '<button type="button" class="btn xs soft" data-action="pick-download" data-value="' + i + '" data-kind="video" title="ดึงไฟล์ .mp4 ล่าสุดจากโฟลเดอร์ Downloads ใน 1 คลิก"' + dis + '>' + ic('download') + ' จาก Downloads</button>' +
                '<button type="button" class="btn xs ghost" data-action="upload-shot-clip" data-value="' + i + '" data-accept="video/*"' + dis + '>' + ic('upload') + ' อัปโหลด</button>' +
                '<select class="sb-engine-sub" data-shot-inline="clipAudioMode" data-idx="' + i + '" title="การจัดการเสียงเดิมของคลิป"' + dis + '>' +
                '<option value="mute"' + ((sh.clipAudioMode || 'mute') === 'mute' ? ' selected' : '') + '>ปิดเสียงคลิป (พากย์กลาง)</option>' +
                '<option value="sfx-duck"' + (sh.clipAudioMode === 'sfx-duck' ? ' selected' : '') + '>เก็บ SFX คลิปเบาๆ</option>' +
                '<option value="keep"' + (sh.clipAudioMode === 'keep' ? ' selected' : '') + '>ใช้เสียงคลิปเดิม</option></select>' +
                '<button type="button" class="btn xs ghost" data-action="copy-shot-flow" data-value="' + i + '" title="คัดลอก Video Prompt สำหรับ Google Flow"' + dis + '>' + ic('copy') + ' Prompt</button>'
              : '') +
            (vt === 'image'
              ? '<select class="sb-engine-sub" data-shot-inline="clipAsset" data-idx="' + i + '" title="เลือกภาพนิ่ง Ken Burns"' + dis + '>' +
                '<option value="">ยังไม่ใส่ภาพ…</option>' +
                imageAssets.map(a => '<option value="' + esc(a.id) + '"' + (sh.clipAsset === a.id ? ' selected' : '') + '>' + esc(a.name.slice(0, 22)) + '</option>').join('') + '</select>' +
                '<button type="button" class="btn xs soft" data-action="pick-download" data-value="' + i + '" data-kind="image" title="ดึงภาพล่าสุดจากโฟลเดอร์ Downloads ใน 1 คลิก"' + dis + '>' + ic('download') + ' จาก Downloads</button>' +
                '<button type="button" class="btn xs ghost" data-action="upload-shot-clip" data-value="' + i + '" data-accept="image/*"' + dis + '>' + ic('upload') + ' อัปโหลด</button>'
              : '') +
            '</div>' +
            '<div class="sb-say-row"><span style="font-size:11px;color:var(--muted)">คำอ่าน/อารมณ์เสียง (say · ใส่ / หรือ [whisper] [sigh] ได้ ไม่โชว์บนซับ)</span>' +
            tagBarHtml('data-tag-target="inline-' + i + '"', running) +
            '<textarea id="inline-say-' + i + '" data-shot-inline="say" data-idx="' + i + '" placeholder="เว้นว่างถ้าอ่านตามบทพูด · หรือใส่เช่น [whisper] เฮ้ย / เงียบๆ หน่อย…"' + dis + '>' + esc(sh.say || '') + '</textarea></div>' +
            '</div></details>' +
            '</div>';
        }).join('') + '</div>' +
        '<div class="sb-foot"><span style="font-size:12px;color:var(--ink-2)">แก้บทพูดหรือกดลำโพงทดลองฟังรายฉากได้ทันที · กด "ปรับแต่งฉาก" เมื่อต้องการสลับเอนจินภาพ</span>' +
        '<button type="button" class="btn accent" data-action="produce-video"' + dis + '>' + ic('spark') + ' สร้างวิดีโอจากสตอรีบอร์ดนี้</button></div>'
      : '<div class="sb-empty"><p>พิมพ์แค่ Concept สั้นๆ ในช่องแชทด้านขวา ระบบจะช่วยวางฉาก บทพูด และคำนวณความยาวที่เหมาะสมให้คุณตรวจสอบก่อนสร้างวิดีโอจริง</p>' +
        '<button type="button" class="btn sm soft" data-action="add-shot"' + dis + '>' + ic('plus') + ' หรือเพิ่มฉากเอง</button></div>') +
    '</section>';
}

function voiceBlock(p, target, running) {
  const out = target?.output;
  const hasCodeShots = (target?.shots || []).some(s => (s.visualType || 'code') === 'code');
  const styleRatioMatch = !out || ((!out.style || out.style === p.style) && (!out.ratio || out.ratio === p.ratio) && (!out.captionStyle || out.captionStyle === (p.captionStyle || 'kinetic')));
  const canRerender = Boolean(target?.source) && !running && styleRatioMatch && !(target?.source?.hybridOnly && hasCodeShots);
  const musicAsset = p.assets.find(a => a.id === p.music);
  const bgmMode = p.bgmMode || 'auto';
  const gmConfigured = Boolean(state.voiceMeta?.gemini?.configured);
  const elConfigured = Boolean(state.voiceMeta?.elevenlabs?.configured);
  const badges = [
    gmConfigured ? 'Gemini TTS' : '',
    'Local',
    elConfigured ? 'ElevenLabs' : '',
  ].filter(Boolean).join(' + ');
  const isGeminiVoice = String(p.voice || '').startsWith('gemini-');
  const presets = voiceStylePresetsList();
  const palettes = state.voiceMeta?.musicPalettes || [{ id: '', label: 'อัตโนมัติตามสไตล์ภาพ (Auto)' }];
  const curStyle = p.voiceStyle || '';
  const presetMatch = presets.some(pr => pr.id === curStyle);
  return '<section class="block interactive"><div class="block-head"><div class="block-title"><span class="block-icon">' + ic('mic') +
    '</span><div><h2>เสียงพากย์ &amp; ดนตรี</h2><small>' + esc(badges) + (gmConfigured ? ' พร้อมใช้' : ' · ต่อ Gemini TTS ได้') + '</small></div></div>' +
    '<button type="button" class="btn sm ghost" data-action="expand" data-value="audio" title="ตั้งค่า Gemini TTS, เสียงโคลนส่วนตัว และ ElevenLabs v3"' + (running ? ' disabled' : '') + '>' + ic('settings') + ' จัดการเสียง</button></div>' +
    voiceSelectHtml(p.voice, 'data-profile-field="voice"', running) +
    (isGeminiVoice
      ? '<div class="bgm-row"><select data-profile-field="voiceStyle" aria-label="โทนเสียงพากย์ Gemini"' + (running ? ' disabled' : '') + '>' +
        presets.map(pr => '<option value="' + esc(pr.id) + '"' + (curStyle === pr.id ? ' selected' : '') + '>โทน: ' + esc(pr.label) + '</option>').join('') +
        (!presetMatch && curStyle ? '<option value="' + esc(curStyle) + '" selected>โทนกำหนดเอง</option>' : '') +
        '</select></div>'
      : '') +
    '<div class="bgm-row">' +
    '<select data-profile-field="bgmMode" aria-label="ดนตรีประกอบ"' + (running ? ' disabled' : '') + '>' +
    '<option value="auto"' + (bgmMode === 'auto' ? ' selected' : '') + '>ดนตรีอะคูสติกในตัว (12 แนว)</option>' +
    '<option value="upload"' + (bgmMode === 'upload' ? ' selected' : '') + '>เพลงที่อัปโหลดเอง' + (musicAsset ? ' (' + esc(musicAsset.name.slice(0, 14)) + ')' : '') + '</option>' +
    '<option value="none"' + (bgmMode === 'none' ? ' selected' : '') + '>ไม่ใส่ดนตรีประกอบ</option></select>' +
    (bgmMode === 'upload' && musicAsset
      ? '<button type="button" class="btn sm ' + (state.previewMusic ? 'accent' : 'soft') + '" data-action="preview-music" data-value="' + esc(musicAsset.id) + '" data-label="ฟังเพลง"' + (running ? ' disabled' : '') + '>' + ic(state.previewMusic ? 'stop' : 'volume') + ' ' + (state.previewMusic ? 'หยุดเพลง' : 'ฟังเพลง') + '</button>'
      : bgmMode === 'upload'
        ? '<button type="button" class="btn sm soft" data-action="expand" data-value="audio"' + (running ? ' disabled' : '') + '>+ อัปโหลดเพลง</button>'
        : '') +
    (canRerender ? '<button type="button" class="btn sm" data-action="rerender">' + ic('refresh') + ' เรนเดอร์เสียงนี้</button>' : '') +
    '</div>' +
    (bgmMode === 'auto' && palettes.length > 1
      ? '<div class="bgm-row"><select data-profile-field="musicPalette" aria-label="แนวดนตรีอะคูสติก"' + (running ? ' disabled' : '') + '>' +
        palettes.map(pl => '<option value="' + esc(pl.id) + '"' + ((p.musicPalette || '') === pl.id ? ' selected' : '') + '>แนวเพลง: ' + esc(pl.label) + '</option>').join('') +
        '</select></div>'
      : '') +
    '</section>';
}

function styleBlock(p, running) {
  const s = findStyle(p.style);
  const vm = p.visualMode || 'code';
  const cutoutArt = s?.artContract === 'cutout';
  return '<section class="block interactive"><div class="block-head"><div class="block-title"><span class="block-icon">' + ic('palette') +
    '</span><div><h2>สไตล์ภาพ &amp; โหมดเรนเดอร์</h2><small>' + (cutoutArt ? 'ภาพวาดตัวละครและฉากแยกชั้น · Image Generator' : vm === 'ai-cinema' ? 'AI Cinema 2.5D · เจนภาพทุกฉากอัตโนมัติ' : 'Lemo โค้ด + ปลดล็อก AI Art ทุกสไตล์') + ' · ' + p.assets.length + ' ไฟล์</small></div></div>' +
    '<div class="block-actions"><button type="button" class="btn sm ghost" data-action="expand" data-value="assets"' + (running ? ' disabled' : '') + '>' + ic('upload') + ' สื่อ</button>' +
    '<button type="button" class="icon-btn" data-action="expand" data-value="settings" title="ตั้งค่าโปรไฟล์ ภาษา และคำอ่าน"' + (running ? ' disabled' : '') + '>' + ic('expand') + '</button></div></div>' +
    '<button type="button" class="style-mini" data-action="expand" data-value="styles"' + (running ? ' disabled' : '') + '>' +
    (s?.poster ? '<img src="' + esc(s.poster) + '" alt="">' : '') +
    '<div style="flex:1;min-width:0"><strong>' + esc(s?.name || p.style) + '</strong><small>' + esc(s?.category || '') + ' · ' + p.fps + ' fps · ✦ AI Art พร้อมใช้</small></div>' +
    '<span class="btn sm ghost">เปลี่ยน</span></button>' +
    (cutoutArt ? '<div class="bgm-row" style="margin-top:8px">ใช้ภาพวาดต้นฉบับแยกชั้นตามสไตล์นี้</div>' : '<div class="bgm-row" style="margin-top:8px"><select data-profile-field="visualMode" aria-label="โหมดสร้างภาพหลัก"' + (running ? ' disabled' : '') + '>' +
    '<option value="ai-cinema"' + (vm === 'ai-cinema' ? ' selected' : '') + '>โหมดภาพ: AI Cinema 2.5D (Image Generator ทุกฉาก · แนะนำ)</option>' +
    '<option value="code"' + (vm === 'code' ? ' selected' : '') + '>โหมดภาพ: Lemo โค้ด Canvas/3D (+ AI Art เสริม)</option>' +
    '</select></div>') + '</section>';
}

function castBlock(p, running) {
  const chars = p.series?.characters || [];
  return '<section class="block interactive"><div class="block-head"><div class="block-title"><span class="block-icon indigo">' + ic('users') +
    '</span><div><h2>ตัวละคร &amp; โลกเรื่อง</h2><small>' + (isContinuitySeries(p) ? 'ความจำ + ล็อกเสียงทุก EP' : 'ใช้ต่อเนื่องทุก EP') + '</small></div></div>' +
    '<button type="button" class="icon-btn" data-action="expand" data-value="cast" title="ขยายแก้รายละเอียดตัวละครและธีม"' + (running ? ' disabled' : '') + '>' + ic('expand') + '</button></div>' +
    '<div class="chip-list">' +
    (chars.length ? chars.slice(0, 5).map(c => '<span class="chip">' + esc(c.name) + '</span>').join('') : '<span class="chip">ยังไม่มีตัวละคร</span>') +
    '</div>' +
    '<form class="quick-inline" data-form="quick-char"><input name="name" maxlength="60" placeholder="เพิ่มตัวละครด่วน…" required' + (running ? ' disabled' : '') + '>' +
    '<button type="submit" class="btn sm soft" title="เพิ่มตัวละคร"' + (running ? ' disabled' : '') + '>' + ic('plus') + '</button></form>' +
    '</section>';
}

function chatBlock(p, target, running) {
  const msgs = target?.messages || [];
  const hasShots = Boolean(target?.shots?.length);
  const mode = (!isSeriesType(p.type) && state.chatMode === 'split-chapter') ? 'plan' : state.chatMode;
  const suggestions = isSeriesType(p.type)
    ? [
        'วางสตอรีบอร์ด EP ' + target.number + ' แนะนำตัวละครหลักในฉากเปิดสุดตื่นเต้น พร้อมพากย์ไทย',
        'วางสตอรีบอร์ดฉากต่อสู้ดุเดือดในตอนที่ ' + target.number + ' จบด้วยจุดหักมุมชวนติดตามตอนต่อไป',
        'ปรับบทพูดให้กระชับขึ้น และเพิ่มช่วงจบให้มีพลังมากขึ้น',
      ]
    : [
        'เล่าเรื่องวิวัฒนาการของโลกตั้งแต่กำเนิดจนถึงปัจจุบัน แบบเข้าใจง่าย สนุก ไม่รีบเกินไป',
        'เล่าเรื่องร้านกาแฟเล็กๆ ริมคลองหลังฝนตก โทนอบอุ่นชวนผ่อนคลาย พากย์ไทย',
        'ปรับฉากจบให้ซึ้งขึ้น และลดคำพูดในแต่ละฉากให้ฟังสบายกว่าเดิม',
      ];

  const sendLabel = mode === 'discuss'
    ? 'ส่งคุยกับผู้กำกับ'
    : mode === 'split-chapter'
      ? 'แยกเป็นหลาย EP'
      : mode === 'plan'
        ? (hasShots ? 'ปรับสตอรีบอร์ด' : 'วางสตอรีบอร์ด')
        : (target?.output ? 'สร้างวิดีโอปรับแก้' : 'สร้างวิดีโอเลย');

  return '<aside class="block chat-block lock-exempt' + (isSeriesType(p.type) ? ' series-height' : '') + '">' +
    '<div class="block-head"><div class="block-title"><span class="block-icon emerald">' + ic('chat') +
    '</span><div><h2>' + (isSeriesType(p.type) ? 'แชทวางแผน &amp; สร้าง EP ' + String(target.number).padStart(2, '0') : 'แชทบอกไอเดีย &amp; ปรับแก้') + '</h2>' +
    '<small>พิมพ์บอกตรงๆ เหมือนคุยกับทีมงาน</small></div></div>' +
    '<button type="button" class="icon-btn" data-action="expand" data-value="logs" title="ดูประวัติ บันทึกสด และสถิติ Token">' + ic('expand') + '</button></div>' +

    '<div class="chat-feed" id="chat-feed">' +
    (msgs.length
      ? msgs.map((m, idx) => {
          const isLast = idx === msgs.length - 1;
          const showConfirmPlan = !running && isLast && m.role === 'assistant' && !m.error && (m.kind === 'discuss' || (!hasShots && m.kind !== 'plan'));
          return '<div class="bubble ' + (m.role === 'user' ? 'user' : 'assistant' + (m.error ? ' err' : '')) + '">' +
            (m.role === 'assistant' ? formatBubbleHtml(m.text) : esc(m.text)) +
            (showConfirmPlan
              ? '<div class="bubble-actions">' +
                '<button type="button" class="btn sm accent" data-action="confirm-to-plan">' + ic('spark') + ' ยืนยันแนวนี้ → วางสตอรีบอร์ดเลย</button>' +
                '<small>หรือพิมพ์ปรับแก้กับผู้กำกับต่อด้านล่าง</small></div>'
              : '') +
            '<span class="bubble-time">' + esc(m.at ? new Date(m.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '') + '</span></div>';
        }).join('')
      : '<div class="chat-empty"><span class="block-icon emerald" style="width:44px;height:44px;border-radius:14px">' + ic('spark') + '</span>' +
        '<h3>เริ่มจากบอกไอเดียสั้นๆ ได้เลย</h3>' +
        '<p>ไม่ต้องกังวลเรื่องความยาวหรือสตอรีบอร์ด พิมพ์แค่ Concept ระบบจะช่วยแบ่งฉากและกะเวลาให้พอดี</p>' +
        '<div class="prompt-chips">' + suggestions.map(t => '<button type="button" class="prompt-chip" data-action="use-prompt" data-value="' + esc(t) + '"' + (running ? ' disabled' : '') + '>' + esc(t) + '</button>').join('') + '</div></div>') +
    (running ? '<div class="chat-live"><div class="chat-live-top"><strong data-live-title>' + esc(friendlyJobTitle(p.job)) + '</strong>' +
      '<span><span data-live-pct>' + Math.min(100, Math.max(5, p.job.progress || 8)) + '%</span> · <span class="elapsed-pill" data-live-elapsed>' + formatElapsed(p.job.startedAt) + '</span></span></div>' +
      '<progress data-live-progress value="' + Math.min(100, Math.max(5, p.job.progress || 8)) + '" max="100"></progress>' +
      '<span data-live-status>' + esc(friendlyJobSub(p.job)) + '</span></div>' : '') +
    '</div>' +

    '<div class="chat-mode-bar"><div class="seg-group" role="group" aria-label="รูปแบบการสั่งงาน">' +
    '<button type="button" class="seg-btn" data-action="set-chat-mode" data-value="discuss" aria-pressed="' + (mode === 'discuss') + '"' + (running ? ' disabled' : '') + '>คุยกับผู้กำกับ</button>' +
    '<button type="button" class="seg-btn" data-action="set-chat-mode" data-value="plan" aria-pressed="' + (mode === 'plan') + '"' + (running ? ' disabled' : '') + '>วางสตอรีบอร์ด</button>' +
    (isSeriesType(p.type) ? '<button type="button" class="seg-btn" data-action="set-chat-mode" data-value="split-chapter" aria-pressed="' + (mode === 'split-chapter') + '"' + (running ? ' disabled' : '') + '>แยกหลาย EP</button>' : '') +
    '<button type="button" class="seg-btn" data-action="set-chat-mode" data-value="chat" aria-pressed="' + (mode === 'chat') + '"' + (running ? ' disabled' : '') + '>สร้างวิดีโอเลย</button>' +
    '</div></div>' +

    '<form class="chat-composer" data-form="chat">' +
    '<textarea id="chat-input" name="message" placeholder="' + (mode === 'discuss'
      ? 'คุยปรึกษาพล็อตเรื่อง ถามไอเดีย หรือช่วยเกลาบทกับผู้กำกับ AI เหมือนคุยในแชทนี้ได้เลย…'
      : mode === 'split-chapter'
        ? 'วางนิยายเต็มบทลงที่นี่ (สูงสุด 30,000 ตัวอักษร) ระบบจะแบ่งเป็นหลาย EP พร้อมดึงตัวละครเข้า Cast Bible ให้อัตโนมัติ…'
        : hasShots
          ? 'พิมพ์บอกสิ่งที่อยากปรับ เช่น เพิ่มฉากจบ ตัดให้สั้นลง หรือเปลี่ยนโทนเรื่อง…'
          : 'พิมพ์แค่ไอเดียสั้นๆ เช่น "เด็กนิสัยไม่ดี" ระบบจะขยายเป็นเรื่องครบฉากให้อัตโนมัติ…') + '"' + (running ? ' disabled' : '') + '>' + esc(state.chatDraft) + '</textarea>' +
    '<div class="chat-composer-foot"><span class="chat-hint">' + (running ? 'กำลังทำงานอยู่ ดูบันทึกสดหรือกดหยุดได้ตลอด' : 'Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่') + '</span>' +
    (running
      ? '<button type="button" class="btn danger sm" data-action="cancel-job">' + ic('stop') + ' หยุดการทำงาน</button>'
      : '<button type="submit" id="chat-submit-btn" class="btn accent sm">' + ic('send') + ' ' + sendLabel + '</button>') +
    '</div></form></aside>';
}

export function workspaceView() {
  const p = currentProfile();
  if (!p) { state.view = 'hub'; return hubView(); }
  const target = activeTarget(p);
  const isSeries = isSeriesType(p.type);
  const running = isRunning(p);

  return '<main class="bento-page' + (running ? ' is-locked' : '') + '">' +
    (isSeries ? episodesBlock(p, running) : '') +
    '<div class="bento-grid"><div class="bento-left">' +
    videoStageBlock(p, target, running) +
    storyboardBlock(p, target, running) +
    '<div class="bento-subgrid' + (isSeries ? ' three' : '') + '">' +
    (isSeries ? castBlock(p, running) : '') +
    voiceBlock(p, target, running) +
    styleBlock(p, running) +
    '</div></div>' +
    chatBlock(p, target, running) +
    '</div></main>';
}
