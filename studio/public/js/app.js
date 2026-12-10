/**
 * Lemo Studio Main Controller: Render, Real-Time SSE Stream, Event Delegation & Bootstrap.
 */
import {
  activeTarget,
  api,
  app,
  currentEpisode,
  currentProfile,
  dialog,
  esc,
  estimateShotPace,
  findStyle,
  formatElapsed,
  ic,
  isRunning,
  notify,
  playMusicPreview,
  playShotVoicePreview,
  playVoicePreview,
  state,
  stopVoicePreview,
  syncAudioPreviewUI,
  syncLiveProgress,
  totalShotSeconds,
  upsertProfile,
  voiceInfo,
  voiceStylePresetsList,
} from './state.js';
import { createProfileView, hubView, topbar, workspaceView } from './views.js';
import {
  coverArt,
  glossaryRowHtml,
  metricsSummaryHtml,
  openCoverModal,
  openExpand,
  openLivePreviewModal,
  openModal,
  openReviseShotModal,
  paintCover,
  paintCovers,
  renumberModalShots,
  selectCoverArt,
  shotModalRowHtml,
  styleGalleryHtml,
} from './modals.js';

let saveQueue = Promise.resolve();
let activeSse = null;
let activeSseProjectId = '';
let sseConnected = false;

function closeSse() {
  if (activeSse) {
    try { activeSse.close(); } catch { /* ignore */ }
    activeSse = null;
  }
  activeSseProjectId = '';
  sseConnected = false;
}

function notifyJobFinished(job) {
  if (!job) return;
  if (job.status === 'completed') {
    notify(job.kind === 'discuss'
      ? 'ผู้กำกับ AI ตอบกลับแล้ว'
      : job.kind === 'split-chapter'
        ? 'แยกนิยายเป็นซีรีส์หลาย EP พร้อมตัวละครเสร็จแล้ว!'
        : job.kind === 'plan'
          ? 'วางสตอรีบอร์ดเสร็จแล้ว! ตรวจสอบหรือกดสร้างวิดีโอได้เลย'
          : job.kind === 'cover-art'
            ? 'วาดภาพปกใหม่เสร็จแล้ว! เลือกภาพแล้วกด Export PNG ได้เลย'
            : 'สร้างวิดีโอเสร็จสมบูรณ์แล้ว!');
  } else if (job.status === 'failed') {
    notify(job.error || 'ทำงานไม่สำเร็จ', true);
  } else if (job.status === 'canceled') {
    notify('หยุดการทำงานแล้ว');
  }
}

function updateLiveMetricsModal(job) {
  if (dialog.open && state.openModalKind === 'logs') {
    const wrap = document.querySelector('#live-metrics-wrap');
    if (wrap) wrap.innerHTML = metricsSummaryHtml(job);
  }
}

function syncSseStream() {
  const p = currentProfile();
  if (state.view !== 'workspace' || !p) {
    closeSse();
    return;
  }
  if (activeSse && activeSseProjectId === p.id) return;
  closeSse();
  if (typeof EventSource === 'undefined') return;
  const pid = p.id;
  activeSseProjectId = pid;
  const es = new EventSource('/api/projects/' + encodeURIComponent(pid) + '/events');
  activeSse = es;

  es.addEventListener('open', () => {
    sseConnected = true;
    state.pollFailCount = 0;
  });

  const onJobSnapshot = ev => {
    let payload;
    try { payload = JSON.parse(ev.data); } catch { return; }
    const job = payload?.job;
    const cur = currentProfile();
    if (!cur || cur.id !== pid || !job) return;
    cur.job = job;
    const nowRunning = job.status === 'running';
    if (nowRunning && state.lastRenderedRunning && state.lastRenderedJobId === job.id) {
      syncLiveProgress(cur);
      updateLiveMetricsModal(job);
    } else if (nowRunning && !state.lastRenderedRunning) {
      render();
    }
  };

  es.addEventListener('init', onJobSnapshot);
  es.addEventListener('job', onJobSnapshot);

  es.addEventListener('done', async ev => {
    let payload = {};
    try { payload = JSON.parse(ev.data); } catch { /* ignore */ }
    try {
      const fresh = await api('/api/projects/' + encodeURIComponent(pid));
      upsertProfile(fresh);
      if (state.view === 'workspace' && state.activeId === pid) {
        render();
        // a cover job is not written to history, so fresh.job is still the last film job: only the payload knows how it ended
        const finished = payload.job?.kind === 'cover-art' ? payload.job : (fresh.job || payload.job);
        updateLiveMetricsModal(finished);
        notifyJobFinished(finished);
        if (finished?.kind === 'cover-art') coverJobDone(finished).catch(err => notify(err.message, true));
      }
    } catch { /* fallback poll handles transient fetch failure */ }
  });

  es.addEventListener('error', () => {
    sseConnected = false;
  });
}

/* ==================== RENDER (PRESERVES VIDEO, SCROLL & OPEN DETAILS!) ==================== */
function render() {
  const prevVid = document.querySelector('#stage-video');
  const vidSnap = prevVid ? { src: prevVid.getAttribute('src'), t: prevVid.currentTime, paused: prevVid.paused, vol: prevVid.volume, muted: prevVid.muted } : null;
  const sbScroll = document.querySelector('.sb-list')?.scrollTop || 0;
  const epScroll = document.querySelector('.ep-strip')?.scrollLeft || 0;
  const openDetails = new Set(
    [...document.querySelectorAll('details[data-shot-details][open]')].map(d => d.dataset.shotDetails)
  );

  let body = '';
  if (state.view === 'hub') body = hubView();
  else if (state.view === 'create') body = createProfileView();
  else body = workspaceView();
  app.innerHTML = topbar() + body;
  app.setAttribute('aria-busy', 'false');

  const p = currentProfile();
  state.lastRenderedJobId = p?.job?.id || '';
  state.lastRenderedRunning = isRunning(p);

  if (openDetails.size) {
    document.querySelectorAll('details[data-shot-details]').forEach(d => {
      if (openDetails.has(d.dataset.shotDetails)) d.open = true;
    });
  }

  const newVid = document.querySelector('#stage-video');
  if (newVid && vidSnap && newVid.getAttribute('src') === vidSnap.src) {
    newVid.volume = vidSnap.vol;
    newVid.muted = vidSnap.muted;
    const restoreTime = () => {
      try { newVid.currentTime = vidSnap.t; } catch { /* ignore */ }
      if (!vidSnap.paused) newVid.play().catch(() => {});
    };
    if (newVid.readyState >= 1) restoreTime();
    else newVid.addEventListener('loadedmetadata', restoreTime, { once: true });
  }
  const newSb = document.querySelector('.sb-list');
  if (newSb && sbScroll) newSb.scrollTop = sbScroll;
  const newEp = document.querySelector('.ep-strip');
  if (newEp && epScroll) newEp.scrollLeft = epScroll;
  const feed = document.querySelector('#chat-feed');
  if (feed) feed.scrollTop = feed.scrollHeight;

  syncSseStream();
}

/* ==================== SAVE HELPERS ==================== */
async function saveProfilePatch(patch, reRender = true) {
  const p = currentProfile();
  if (!p) return;
  const updated = await api('/api/projects/' + p.id, { method: 'PUT', data: { ...patch, revision: p.revision } });
  upsertProfile(updated);
  if (reRender) render();
  return updated;
}

async function saveShots(shots, reRender = true) {
  const task = saveQueue.then(async () => {
    const p = currentProfile();
    if (!p) return;
    if (p.type === 'series') {
      const ep = currentEpisode(p);
      const updated = await api('/api/projects/' + p.id + '/episodes/' + ep.id, { method: 'PUT', data: { shots } });
      upsertProfile(updated);
      if (reRender) render();
      return updated;
    }
    return saveProfilePatch({ shots }, reRender);
  });
  saveQueue = task.catch(() => {});
  return task;
}

async function launchJob(payload) {
  await saveQueue;
  const p = currentProfile();
  if (!p) return;
  if (!state.connection.account) return notify('Antigravity ยังไม่พร้อมใช้งาน กรุณาตรวจการเชื่อมต่อก่อน', true);
  stopVoicePreview();
  if (dialog.open) dialog.close();
  const job = await api('/api/projects/' + p.id + '/jobs', { method: 'POST', data: payload });
  const fresh = await api('/api/projects/' + p.id);
  fresh.job = job;
  upsertProfile(fresh);
  render();
}

/* ==================== ACTIONS & EVENTS ==================== */
const allowedWhileRunning = new Set(['cancel-job', 'go-hub', 'expand', 'close-modal', 'cover-pick-art', 'cover-pos-reset']);

let liveRaf = 0;
let livePlaying = false;
let liveCurT = 0;
let liveTimeline = null;

function stopLivePlayback() {
  livePlaying = false;
  if (liveRaf) { cancelAnimationFrame(liveRaf); liveRaf = 0; }
  const btn = document.getElementById('live-play-btn');
  if (btn) btn.innerHTML = ic('play') + ' เล่น';
}

function liveSeek(t) {
  const wrap = document.querySelector('.live-preview-wrap');
  const dur = Number(wrap?.dataset.liveDur || 0) || 10;
  liveCurT = Math.max(0, Math.min(dur, Number(t) || 0));
  const iframe = document.getElementById('live-preview-iframe');
  try {
    const win = iframe?.contentWindow;
    if (win && typeof win.render === 'function') win.render(liveCurT);
  } catch { /* wait for iframe ready */ }
  const scrub = document.getElementById('live-scrubber');
  if (scrub) scrub.value = liveCurT.toFixed(2);
  const lbl = document.getElementById('live-time-label');
  if (lbl) lbl.textContent = liveCurT.toFixed(2) + ' / ' + dur.toFixed(2) + ' วิ';

  const shots = liveTimeline?.shots || [];
  let activeIdx = 0;
  for (let i = 0; i < shots.length; i++) {
    if (liveCurT >= Number(shots[i].start || 0) && (liveCurT < Number(shots[i].end || 0) || i === shots.length - 1)) {
      activeIdx = i;
      break;
    }
  }
  document.querySelectorAll('.live-shot-chip').forEach((ch, idx) => {
    ch.classList.toggle('accent', idx === activeIdx);
    ch.classList.toggle('soft', idx !== activeIdx);
  });
  const info = document.getElementById('live-shot-info');
  const sh = shots[activeIdx];
  if (info && sh) info.textContent = `ฉากที่ ${activeIdx + 1}: ${sh.title || ''} (${Number(sh.start).toFixed(1)}–${Number(sh.end).toFixed(1)} วิ)`;
  const visBtn = document.getElementById('live-fix-visual-btn');
  const vocBtn = document.getElementById('live-fix-voice-btn');
  if (visBtn) visBtn.dataset.value = String(activeIdx);
  if (vocBtn) vocBtn.dataset.value = String(activeIdx);
}

dialog.addEventListener('close', () => {
  stopLivePlayback();
  flushCoverUi();
});

/* ==================== COVER (THUMBNAIL) ==================== */
function coverUrl(c, tail = '', params = {}) {
  const q = new URLSearchParams(params);
  if (c.epId) q.set('ep', c.epId);
  const qs = q.toString();
  return '/api/projects/' + encodeURIComponent(c.pid) + '/covers' + tail + (qs ? '?' + qs : '');
}

let coverPatch = null;
let coverPatchUrl = '';
let coverSaveTimer = 0;
let coverSaving = Promise.resolve();
function saveCoverUi(patch) {
  coverPatchUrl = coverUrl(state.cover, '/ui');
  coverPatch = { ...coverPatch, ...patch };
  clearTimeout(coverSaveTimer);
  coverSaveTimer = setTimeout(flushCoverUi, 400);
}
/** PUTs run in order (each one rewrites covers.json); the returned promise settles after every pending save. */
function flushCoverUi() {
  clearTimeout(coverSaveTimer);
  const data = coverPatch;
  const url = coverPatchUrl;
  coverPatch = null;
  if (data) coverSaving = coverSaving.then(() => api(url, { method: 'PUT', data })).catch(err => notify(err.message, true));
  return coverSaving;
}

async function loadCover(p, target) {
  await flushCoverUi();
  const id = { pid: p.id, epId: p.type === 'series' ? target.id : '' };
  const prev = state.cover?.pid === id.pid && state.cover.epId === id.epId ? state.cover : null;
  const data = await api(coverUrl(id));
  const text = k => (typeof data.ui[k] === 'string' ? data.ui[k] : data.defaults[k]);
  state.cover = {
    ...id, defaults: data.defaults, fontKey: data.fontKey, artStyle: data.artStyle, art: data.art || [],
    ui: { layout: data.ui.layout || 'A', ratio: data.ui.ratio || '16:9', scale: data.ui.scale || 2, title: text('title'), kicker: text('kicker'), sub: text('sub'), selected: { ...data.ui.selected } },
    comp: { ...data.ui.comp }, // per-ratio composition saved by the server; the export applies it, so the preview must too
    guides: typeof data.ui.guides === 'boolean' ? data.ui.guides : Boolean(prev?.guides),
    note: prev?.note || '', generating: prev?.generating || '', error: prev?.error || '',
  };
  return state.cover;
}

/** Title position (titleX / titleY, % of the cover) for one ratio: repaint and save with the other composition fields. */
function setCoverTitlePos(ratio, pos) {
  const c = state.cover;
  if (!c || !c.comp) return;
  c.comp[ratio] = { ...c.comp[ratio], ...pos };
  paintCover(ratio);
  saveCoverUi({ comp: c.comp });
}
document.addEventListener('cover-title-moved', e => {
  if (state.cover) setCoverTitlePos(e.detail.ratio, { titleX: e.detail.x, titleY: e.detail.y });
});

async function onCoverField(el) {
  const c = state.cover;
  if (!c) return;
  const field = el.dataset.coverField;
  if (field === 'note') { c.note = el.value; return; }
  if (field === 'guides') { c.guides = el.checked; paintCovers(); saveCoverUi({ guides: c.guides }); return; }
  if (field === 'scale') {
    c.ui.scale = Number(el.value);
    dialog.querySelectorAll('[data-cover-field="scale"]').forEach(s => { s.value = el.value; });
    saveCoverUi({ scale: c.ui.scale });
    return;
  }
  if (field === 'artStyle') {
    saveCoverUi({ artStyle: el.value });
    const p = currentProfile();
    await loadCover(p, activeTarget(p)); // the title font follows the art style
    paintCovers();
    return;
  }
  if (field === 'layout' && !el.checked) return;
  c.ui[field] = el.value;
  paintCovers();
  saveCoverUi({ [field]: el.value });
}

async function generateCover(ratio) {
  const p = currentProfile();
  const c = state.cover;
  if (!p || !c) return;
  if (!state.connection.account) return notify('Antigravity ยังไม่พร้อมใช้งาน กรุณาตรวจการเชื่อมต่อก่อน', true);
  await flushCoverUi();
  p.job = await api(coverUrl(c, '/art'), { method: 'POST', data: { ratio, artStyle: c.artStyle, note: c.note } });
  c.generating = ratio;
  c.error = '';
  render();
  openCoverModal(p);
}

async function coverJobDone(job) {
  const c = state.cover;
  if (!c) return;
  if (job?.status === 'failed') c.error = job.error || 'วาดภาพปกไม่สำเร็จ';
  if (!dialog.open || state.openModalKind !== 'cover') return;
  const p = currentProfile();
  await loadCover(p, activeTarget(p)); // the server already selected the new picture
  openCoverModal(p);
}

/** fetch + blob instead of a plain link, so a 404 becomes a message and the button can show progress. */
async function exportCover(ratio, btn) {
  const c = state.cover;
  const art = coverArt(ratio);
  if (!c || !art) return notify('ยังไม่มีภาพปกสัดส่วน ' + ratio + ' กรุณากดสร้างภาพปกก่อน', true);
  // everything the preview drew is passed explicitly, so the file matches the preview even if covers.json changed meanwhile
  const url = coverUrl(c, '/export.png', {
    ratio, scale: c.ui.scale, layout: c.ui.layout, title: c.ui.title, kicker: c.ui.kicker, sub: c.ui.sub,
    art: art.id, fontKey: c.fontKey, comp: JSON.stringify(c.comp[ratio] || {}), guides: 0, download: '',
  });
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'กำลังเรนเดอร์…'; }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'ส่งออกปกไม่สำเร็จ');
    const blob = await res.blob();
    const size = res.headers.get('X-Cover-Size') || '';
    const named = /filename\*=UTF-8''([^;]+)/i.exec(res.headers.get('Content-Disposition') || '');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = named ? decodeURIComponent(named[1]) : 'cover-' + ratio.replace(':', 'x') + '-' + size + '.png';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    if (c.ui.ratio !== ratio) { c.ui.ratio = ratio; saveCoverUi({ ratio }); }
    notify('ดาวน์โหลดปก ' + ratio + ' · ' + size.replace('x', '×') + ' แล้ว');
  } finally {
    if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = label; }
  }
}

async function handleAction(name, value, el) {
  const activeP = currentProfile();
  if (state.view === 'workspace' && isRunning(activeP) && !allowedWhileRunning.has(name)) return;

  if (name === 'go-hub') {
    stopVoicePreview();
    state.view = 'hub';
    render();
  } else if (name === 'go-create') {
    stopVoicePreview();
    state.wizard = { type: 'standalone', preset: 'hd-2d', title: '' };
    state.view = 'create';
    render();
  } else if (name === 'open-profile') {
    stopVoicePreview();
    state.activeId = value;
    state.chatDraft = '';
    const opened = state.projects.find(x => x.id === value);
    if (opened && opened.type !== 'series' && state.chatMode === 'split-chapter') state.chatMode = 'plan';
    state.view = 'workspace';
    render();
  } else if (name === 'delete-profile') {
    const p = state.projects.find(x => x.id === value);
    if (!p || !confirm('ต้องการลบโปรไฟล์ "' + p.title + '" ใช่ไหม?')) return;
    await api('/api/projects/' + value, { method: 'DELETE' });
    state.projects = state.projects.filter(x => x.id !== value);
    if (state.activeId === value) state.activeId = '';
    notify('ลบโปรไฟล์แล้ว');
    render();
  } else if (name === 'wiz-type') {
    state.wizard.type = value;
    render();
  } else if (name === 'wiz-preset') {
    state.wizard.preset = value;
    render();
  } else if (name === 'set-ratio') {
    const p = currentProfile();
    if (!p || p.ratio === value) return;
    const prev = p.ratio;
    p.ratio = value;
    render();
    try {
      await saveProfilePatch({ ratio: value });
    } catch (err) {
      p.ratio = prev;
      render();
      throw err;
    }
  } else if (name === 'set-chat-mode') {
    if (state.chatMode === value) return;
    state.chatMode = value;
    document.querySelectorAll('[data-action="set-chat-mode"]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.value === value));
    });
    const submitBtn = document.querySelector('#chat-submit-btn');
    const chatInput = document.querySelector('#chat-input');
    const target = activeTarget(currentProfile());
    if (submitBtn) {
      const hasShots = Boolean(target?.shots?.length);
      const label = value === 'discuss'
        ? 'ส่งคุยกับผู้กำกับ'
        : value === 'split-chapter'
          ? 'แยกเป็นหลาย EP'
          : value === 'plan'
            ? (hasShots ? 'ปรับสตอรีบอร์ด' : 'วางสตอรีบอร์ด')
            : (target?.output ? 'สร้างวิดีโอปรับแก้' : 'สร้างวิดีโอเลย');
      submitBtn.innerHTML = ic('send') + ' ' + label;
    }
    if (chatInput) {
      const hasShots = Boolean(target?.shots?.length);
      chatInput.placeholder = value === 'discuss'
        ? 'คุยปรึกษาพล็อตเรื่อง ถามไอเดีย หรือช่วยเกลาบทกับผู้กำกับ AI เหมือนคุยในแชทนี้ได้เลย…'
        : value === 'split-chapter'
          ? 'วางนิยายเต็มบทลงที่นี่ (สูงสุด 30,000 ตัวอักษร) ระบบจะแบ่งเป็นหลาย EP พร้อมดึงตัวละครเข้า Cast Bible ให้อัตโนมัติ…'
          : hasShots
            ? 'พิมพ์บอกสิ่งที่อยากปรับ เช่น เพิ่มฉากจบ ตัดให้สั้นลง หรือเปลี่ยนโทนเรื่อง…'
            : 'พิมพ์แค่ไอเดียสั้นๆ เช่น "เด็กนิสัยไม่ดี" ระบบจะขยายเป็นเรื่องครบฉากให้อัตโนมัติ…';
    }
  } else if (name === 'open-live-preview') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!p || !target) return;
    const epQ = p.type === 'series' ? '?ep=' + encodeURIComponent(target.id) : '';
    const data = await api('/api/projects/' + p.id + '/timeline' + epQ);
    liveTimeline = data.timeline;
    stopLivePlayback();
    openLivePreviewModal(p, target, data.runId, data.timeline);
    const iframe = document.getElementById('live-preview-iframe');
    if (iframe) {
      iframe.addEventListener('load', () => {
        setTimeout(() => liveSeek(0.35), 250);
      }, { once: true });
    }
  } else if (name === 'open-cover') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!target?.output) return;
    await loadCover(p, target);
    openCoverModal(p);
  } else if (name === 'download-cover') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!target?.output) return;
    const c = await loadCover(p, target);
    const ratio = [c.ui.ratio, '16:9', '9:16'].find(r => coverArt(r));
    if (!ratio) return openCoverModal(p); // nothing drawn yet: open the cover page so the user can generate one
    await exportCover(ratio, el);
  } else if (name === 'cover-generate') {
    await generateCover(value);
  } else if (name === 'cover-export') {
    await exportCover(value, el);
  } else if (name === 'cover-pos-reset') {
    setCoverTitlePos(value, { titleX: 0, titleY: 0 });
  } else if (name === 'cover-pick-art') {
    selectCoverArt(el.dataset.ratio, value);
    saveCoverUi({ selected: state.cover.ui.selected });
  } else if (name === 'cover-del-art') {
    const c = state.cover;
    if (!c || !confirm('ลบภาพปกนี้ใช่ไหม? ลบแล้วกู้คืนไม่ได้')) return;
    await flushCoverUi();
    const res = await api(coverUrl(c, '/' + encodeURIComponent(value)), { method: 'DELETE' });
    c.art = res.art || [];
    c.ui.selected = { ...res.ui?.selected };
    openCoverModal(currentProfile());
    notify('ลบภาพปกแล้ว');
  } else if (name === 'live-toggle') {
    if (livePlaying) {
      stopLivePlayback();
    } else {
      const wrap = document.querySelector('.live-preview-wrap');
      const dur = Number(wrap?.dataset.liveDur || 0) || 10;
      if (liveCurT >= dur - 0.05) liveCurT = 0;
      livePlaying = true;
      const btn = document.getElementById('live-play-btn');
      if (btn) btn.innerHTML = ic('stop') + ' หยุด';
      let lastMs = performance.now();
      const tick = now => {
        if (!livePlaying || !dialog.open) return stopLivePlayback();
        const dt = Math.min(0.1, (now - lastMs) / 1000);
        lastMs = now;
        liveCurT += dt;
        if (liveCurT >= dur) {
          liveSeek(dur);
          stopLivePlayback();
          return;
        }
        liveSeek(liveCurT);
        liveRaf = requestAnimationFrame(tick);
      };
      liveRaf = requestAnimationFrame(tick);
    }
  } else if (name === 'live-jump') {
    stopLivePlayback();
    const idx = Number(value);
    const sh = liveTimeline?.shots?.[idx];
    const targetT = sh ? Math.min(Number(sh.end || 0) - 0.1, Number(sh.start || 0) + Math.min(0.45, (Number(sh.seconds) || 2) * 0.35)) : Number(el?.dataset.t || 0);
    liveSeek(Math.max(0, targetT));
  } else if (name === 'open-revise-shot') {
    stopLivePlayback();
    const p = currentProfile();
    const target = activeTarget(p);
    openReviseShotModal(p, target, Number(value));
  } else if (name === 'retake-shot-voice') {
    stopLivePlayback();
    const p = currentProfile();
    const target = activeTarget(p);
    const idx = Number(value);
    const sh = target?.shots?.[idx];
    if (!p || !sh) return;
    if (dialog.open) dialog.close();
    await launchJob({
      kind: 'retake-voice',
      shotIndex: idx,
      episodeId: p.type === 'series' ? target.id : '',
    });
    notify('กำลังอัดเสียงพากย์ใหม่เฉพาะฉากที่ ' + (idx + 1) + '…');
  } else if (name === 'preview-voice') {
    await playVoicePreview(value);
  } else if (name === 'preview-shot-voice') {
    await playShotVoicePreview(Number(value));
  } else if (name === 'preview-still') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!p || !value) return;
    const stillVer = target?.output?.job || target?.source?.job || '';
    const stillQ = [p.type === 'series' && target ? 'ep=' + encodeURIComponent(target.id) : '', stillVer ? 'v=' + encodeURIComponent(stillVer) : ''].filter(Boolean).join('&');
    openModal('เฟรมตัวอย่าง (' + value + ')',
      '<img style="width:100%;border-radius:14px;background:#000" src="/api/projects/' + esc(p.id) + '/stills/' + esc(value) + (stillQ ? '?' + stillQ : '') + '" alt="">', true, 'still');
  } else if (name === 'preview-style-demo') {
    const s = findStyle(value);
    if (!s?.demo) return;
    openModal('ตัวอย่างสไตล์ ' + s.name,
      '<video controls autoplay playsinline style="width:100%;border-radius:16px;background:#000;max-height:70vh" src="' + esc(s.demo) + '"></video>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px">' +
      '<button type="button" class="btn" data-action="expand" data-value="styles">กลับไปแกลเลอรี</button>' +
      '<button type="button" class="btn accent" data-action="pick-style" data-value="' + esc(s.key) + '">เลือกสไตล์นี้</button></div>', true, 'demo');
  } else if (name === 'preview-music') {
    const p = currentProfile();
    if (p) await playMusicPreview(p.id, value);
  } else if (name === 'expand') {
    openExpand(value);
  } else if (name === 'close-modal') {
    if (dialog.open) dialog.close();
  } else if (name === 'pick-style') {
    const styleObj = findStyle(value);
    const patch = { style: value };
    if (styleObj?.defaultFps && [24, 25, 30, 60].includes(styleObj.defaultFps)) {
      patch.fps = styleObj.defaultFps;
    }
    await saveProfilePatch(patch);
    if (dialog.open) dialog.close();
    notify('เปลี่ยนสไตล์เป็น ' + (styleObj?.name || value) + (patch.fps && patch.fps !== 24 ? ' (' + patch.fps + ' fps)' : ''));
  } else if (name === 'use-prompt') {
    state.chatDraft = value;
    const input = document.querySelector('#chat-input');
    if (input) { input.value = value; input.focus(); }
    else render();
  } else if (name === 'add-shot') {
    const p = currentProfile();
    const target = activeTarget(p);
    const next = [...(target.shots || []), {
      title: 'ฉากที่ ' + ((target.shots?.length || 0) + 1),
      seconds: 4.5,
      visual: '',
      voice: '',
    }];
    await saveShots(next, true);
    notify('เพิ่มฉากใหม่ในสตอรีบอร์ดแล้ว');
  } else if (name === 'del-shot') {
    const p = currentProfile();
    const target = activeTarget(p);
    const idx = Number(value);
    const sh = target?.shots?.[idx];
    if (sh && (sh.visual || sh.voice) && !confirm('ต้องการลบฉากที่ ' + (idx + 1) + ' (' + sh.title + ') ใช่ไหม?')) return;
    const next = (target.shots || []).filter((_, i) => i !== idx);
    await saveShots(next, true);
    notify('ลบฉากแล้ว');
  } else if (name === 'move-shot-up' || name === 'move-shot-down') {
    const p = currentProfile();
    const target = activeTarget(p);
    const idx = Number(value);
    const list = [...(target.shots || [])];
    const swap = name === 'move-shot-up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap], list[idx]];
    await saveShots(list, true);
  } else if (name === 'modal-add-shot') {
    const wrap = document.querySelector('#modal-shots-list');
    if (wrap) {
      const idx = wrap.querySelectorAll('.modal-shot-row').length;
      wrap.insertAdjacentHTML('beforeend', shotModalRowHtml({ title: 'ฉากที่ ' + (idx + 1), seconds: 4.5, visual: '', voice: '' }, idx));
    }
  } else if (name === 'modal-del-shot') {
    el.closest('.modal-shot-row')?.remove();
    renumberModalShots();
  } else if (name === 'modal-shot-up' || name === 'modal-shot-down') {
    const row = el.closest('.modal-shot-row');
    if (!row) return;
    if (name === 'modal-shot-up' && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
    if (name === 'modal-shot-down' && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row);
    renumberModalShots();
  } else if (name === 'confirm-to-plan') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!p || !target) return;
    state.chatMode = 'plan';
    await launchJob({
      kind: 'plan',
      message: 'ยืนยันแนวทางที่คุยกับผู้กำกับล่าสุดนี้เลย ช่วยวางสตอรีบอร์ดครบทุกฉากตามที่สรุปไว้ครับ',
      episodeId: p.type === 'series' ? target.id : '',
      allowImage: true,
    });
  } else if (name === 'produce-video') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!target?.shots?.length) return notify('กรุณาวางสตอรีบอร์ดหรือเพิ่มฉากก่อนสร้างวิดีโอ', true);
    await launchJob({ kind: 'produce', episodeId: p.type === 'series' ? target.id : '', allowImage: true });
  } else if (name === 'resume-job') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!target?.shots?.length) return notify('ยังไม่มีฉากในสตอรีบอร์ด', true);
    await launchJob({ kind: 'resume', episodeId: p.type === 'series' ? target.id : '', allowImage: true });
  } else if (name === 'select-ep' || name === 'select-ep-close') {
    await saveProfilePatch({ activeEpisodeId: value });
    state.chatDraft = '';
    if (name === 'select-ep-close' && dialog.open) dialog.close();
  } else if (name === 'add-ep' || name === 'add-ep-close') {
    const p = currentProfile();
    const updated = await api('/api/projects/' + p.id + '/episodes', { method: 'POST', data: {} });
    upsertProfile(updated);
    if (name === 'add-ep-close' && dialog.open) dialog.close();
    render();
    notify('เพิ่มตอนใหม่แล้ว');
  } else if (name === 'del-ep') {
    const p = currentProfile();
    if (!confirm('ลบตอนนี้ใช่ไหม?')) return;
    const updated = await api('/api/projects/' + p.id + '/episodes/' + value, { method: 'DELETE' });
    upsertProfile(updated);
    openExpand('episodes');
    render();
  } else if (name === 'rerender') {
    const p = currentProfile();
    const target = activeTarget(p);
    await launchJob({ kind: 'rerender', episodeId: p.type === 'series' ? target.id : '' });
  } else if (name === 'cancel-job') {
    const p = currentProfile();
    p.job = await api('/api/projects/' + p.id + '/jobs/active', { method: 'DELETE' });
    syncLiveProgress(p);
    notify('กำลังหยุดการทำงาน…');
  } else if (name === 'trigger-upload') {
    document.querySelector('#asset-upload')?.click();
  } else if (name === 'del-asset') {
    const p = currentProfile();
    const reopen = state.openModalKind === 'assets' ? 'assets' : 'audio';
    const updated = await api('/api/projects/' + p.id + '/assets/' + value, { method: 'DELETE' });
    upsertProfile(updated);
    openExpand(reopen);
    render();
  } else if (name === 'add-cast-row') {
    const wrap = document.querySelector('#cast-rows');
    if (wrap) {
      wrap.insertAdjacentHTML('beforeend',
        '<div class="item-card cast-row" data-char-id=""><div class="item-row"><strong style="font-size:13px">ข้อมูลตัวละคร</strong>' +
        '<button type="button" class="icon-btn xs" data-action="del-cast-row" title="ลบตัวละครนี้">' + ic('trash') + '</button></div>' +
        '<div class="row-2"><label class="field">ชื่อตัวละคร<input name="cname"></label>' +
        '<label class="field">บทบาท<input name="crole" value="ตัวรอง"></label></div>' +
        '<label class="field">ลักษณะ / ชุด / โทนสี (คงที่ทุก EP)<input name="capp"></label>' +
        '<label class="field">โทนเสียง / นิสัยการพูด<input name="cvoice"></label></div>');
    }
  } else if (name === 'del-cast-row') {
    el.closest('.cast-row')?.remove();
  } else if (name === 'add-glossary-row') {
    document.querySelector('#glossary-rows')?.insertAdjacentHTML('beforeend', glossaryRowHtml());
  } else if (name === 'del-glossary-row') {
    el.closest('.glossary-row')?.remove();
  } else if (name === 'insert-tag') {
    const tgt = el.dataset.tagTarget || '';
    let ta = null;
    if (tgt.startsWith('inline-')) {
      const idx = Number(tgt.slice(7));
      ta = document.querySelector('#inline-say-' + idx);
      if (ta && !ta.value.trim()) {
        const p = currentProfile();
        const t = activeTarget(p);
        const curVoice = t?.shots?.[idx]?.voice || '';
        if (curVoice) ta.value = curVoice;
      }
    } else if (tgt.startsWith('modal-')) {
      const idx = tgt.slice(6);
      ta = el.closest('.modal-shot-row')?.querySelector('[name="ssay"]') || document.querySelector('[data-modal-say="' + idx + '"]');
      if (ta && !ta.value.trim()) {
        const vTa = el.closest('.modal-shot-row')?.querySelector('[name="svoice"]');
        if (vTa?.value.trim()) ta.value = vTa.value.trim();
      }
    }
    if (ta) {
      const s = ta.selectionStart ?? ta.value.length;
      const e = ta.selectionEnd ?? ta.value.length;
      const before = ta.value.slice(0, s);
      const after = ta.value.slice(e);
      ta.value = (before + value + after).replace(/\s{2,}/g, ' ');
      ta.focus();
      const pos = Math.min(ta.value.length, s + value.length);
      ta.setSelectionRange(pos, pos);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } else if (name === 'del-voice-ref') {
    if (!confirm('ลบโปรไฟล์เสียงอ้างอิง "' + value + '" ใช่ไหม?')) return;
    const vm = await api('/api/voices/ref/' + encodeURIComponent(value), { method: 'DELETE' });
    state.voices = vm.voices || state.voices;
    state.voiceMeta = vm;
    openExpand('audio');
    render();
    notify('ลบเสียงอ้างอิงแล้ว');
  } else if (name === 'sync-shot-speakers') {
    const p = currentProfile();
    const target = activeTarget(p);
    if (!p || !target?.shots?.length) return;
    const next = target.shots.map(sh => {
      if (sh.speaker === 'none') return sh;
      const copy = { ...sh };
      delete copy.speaker;
      delete copy.voiceDuration;
      return copy;
    });
    await saveShots(next, true);
    notify('อัปเดตทุกฉากให้ใช้เสียงพากย์หลักของโปรไฟล์แล้ว!');
  } else if (name === 'pick-download') {
    const kind = el?.dataset?.kind || '';
    const res = await api('/api/downloads/recent' + (kind ? '?kind=' + encodeURIComponent(kind) : ''));
    const files = res.files || [];
    const targetDesc = value === 'master' ? 'แผ่น Master Storyboard' : 'ฉากที่ ' + (Number(value) + 1);
    openModal('เลือกไฟล์ล่าสุดจาก ~/Downloads สำหรับ' + targetDesc,
      (files.length
        ? '<ul class="item-list">' + files.map(f => {
            const mb = (f.size / (1024 * 1024)).toFixed(1);
            const ago = new Date(f.mtimeMs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
            return '<li class="item-card"><div class="item-row"><div style="min-width:0"><strong style="font-size:13px;word-break:break-all">' + esc(f.name) + '</strong>' +
              '<div><small style="color:var(--muted)">' + esc(f.type) + ' · ' + mb + ' MB · ' + ago + '</small></div></div>' +
              '<button type="button" class="btn sm accent" data-action="import-download-file" data-value="' + esc(f.name) + '" data-target="' + esc(value) + '">ใช้ไฟล์นี้</button></div></li>';
          }).join('') + '</ul>'
        : '<p style="color:var(--muted)">ยังไม่พบไฟล์' + (kind === 'video' ? 'วิดีโอ (.mp4/.mov)' : 'ภาพ (.png/.jpg)') + ' ในโฟลเดอร์ Downloads ครับ — ลองกด Download จาก Google Flow / Gemini ก่อนแล้วเปิดใหม่</p>') +
      '<div style="display:flex;justify-content:flex-end;margin-top:10px"><button type="button" class="btn" data-action="close-modal">ปิด</button></div>', false, 'downloads');
  } else if (name === 'import-download-file') {
    const p = currentProfile();
    const target = activeTarget(p);
    const tgt = el?.dataset?.target || '';
    const isMaster = tgt === 'master';
    notify('กำลังนำเข้า "' + value + '"…');
    const res = await api('/api/projects/' + p.id + '/import-download', {
      method: 'POST',
      data: {
        fileName: value,
        episodeId: p.type === 'series' ? target.id : '',
        shotIndex: isMaster ? -1 : Number(tgt),
        setAsMasterStoryboard: isMaster,
      },
    });
    if (res.project) upsertProfile(res.project);
    dialog.close();
    if (isMaster) openExpand('flow');
    render();
    notify(isMaster ? 'นำเข้าแผ่น Master Storyboard แล้ว — กด "หั่นใส่ทุกฉากเลย" ได้ทันที!' : 'นำเข้าไฟล์ลงฉากที่ ' + (Number(tgt) + 1) + ' เรียบร้อยแล้ว!');
  } else if (name === 'upload-master-storyboard') {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = async () => {
      const file = inp.files?.[0];
      if (!file) return;
      const p = currentProfile();
      try {
        notify('กำลังอัปโหลดแผ่น Master Storyboard…');
        const beforeIds = new Set((p.assets || []).map(a => a.id));
        const updated = await api('/api/projects/' + p.id + '/assets', { method: 'POST', file });
        upsertProfile(updated);
        const added = (updated.assets || []).find(a => !beforeIds.has(a.id)) || (updated.assets || []).slice(-1)[0];
        if (added) await saveProfilePatch({ masterStoryboardAsset: added.id });
        openExpand('flow');
        render();
        notify('อัปโหลดแผ่น Master Storyboard แล้ว — กดหั่นใส่ทุกฉากได้เลย!');
      } catch (err) { notify(err.message, true); }
    };
    inp.click();
  } else if (name === 'upload-shot-clip') {
    const idx = Number(value);
    const accept = el?.dataset?.accept || 'video/*,image/*';
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = async () => {
      const file = inp.files?.[0];
      if (!file) return;
      const p = currentProfile();
      const target = activeTarget(p);
      if (!p || !target?.shots?.[idx]) return;
      try {
        notify('กำลังอัปโหลดไฟล์ลงฉากที่ ' + (idx + 1) + '…');
        const beforeIds = new Set((p.assets || []).map(a => a.id));
        const updated = await api('/api/projects/' + p.id + '/assets', { method: 'POST', file });
        upsertProfile(updated);
        const added = (updated.assets || []).find(a => !beforeIds.has(a.id)) || (updated.assets || []).slice(-1)[0];
        if (added) {
          const freshTarget = activeTarget(updated);
          const next = (freshTarget.shots || []).map((sh, i) => i === idx ? { ...sh, clipAsset: added.id } : sh);
          await saveShots(next, true);
          notify('ผูกไฟล์ "' + added.name + '" กับฉากที่ ' + (idx + 1) + ' เรียบร้อยแล้ว!');
        }
      } catch (err) { notify(err.message, true); }
    };
    inp.click();
  } else if (name === 'copy-shot-flow') {
    const idx = Number(value);
    const p = currentProfile();
    const target = activeTarget(p);
    const sh = target?.shots?.[idx];
    if (!p || !sh) return;
    let promptText = sh.videoPrompt || '';
    if (!promptText) {
      const res = await api('/api/projects/' + p.id + '/flow-pack', {
        method: 'POST',
        data: { episodeId: p.type === 'series' ? target.id : '', flowStyle: state.flowStylePick, onlyVideo: false, applyPrompts: true },
      });
      if (res.project) upsertProfile(res.project);
      state.flowPack = res.pack;
      const found = (res.pack?.shotPrompts || []).find(x => x.shotIndex === idx);
      promptText = found?.prompt || '';
    }
    if (!promptText) return notify('ไม่พบ Prompt สำหรับฉากนี้', true);
    await navigator.clipboard.writeText(promptText);
    notify('คัดลอก Video Prompt ฉากที่ ' + (idx + 1) + ' แล้ว — วางใน Google Flow ได้เลย!');
  } else if (name === 'copy-text') {
    const targetId = el?.dataset?.copyTarget;
    const ta = targetId ? document.getElementById(targetId) : null;
    if (ta?.value) {
      await navigator.clipboard.writeText(ta.value);
      notify('คัดลอก Prompt ลงคลิปบอร์ดแล้ว!');
    }
  } else if (name === 'copy-aistudio-script') {
    const p = currentProfile();
    const target = activeTarget(p);
    const lines = (target?.shots || [])
      .filter(s => s.speaker !== 'none' && String(s.say || s.voice || '').trim())
      .map(s => String(s.say || s.voice || '').trim().replace(/\s*\/\/\s*/g, '... ').replace(/\s*\/\s*/g, ', '));
    if (!lines.length) return notify('ยังไม่มีบทพูดในสตอรีบอร์ดครับ', true);
    const presets = voiceStylePresetsList();
    const key = p?.voiceStyle || state.voiceMeta?.gemini?.stylePrompt || 'netflix-doc';
    const match = presets.find(pr => pr.id === key);
    const styleText = match ? match.prompt : key;
    const bundle = '=== STYLE INSTRUCTIONS (วางช่อง Style Instructions ใน Google AI Studio) ===\n' +
      styleText + '\n\n=== SCRIPT (วางช่อง Text) ===\n' + lines.join('\n');
    await navigator.clipboard.writeText(bundle);
    notify('คัดลอก Style Prompt + บทพูดทั้งเรื่องแล้ว — วางใน aistudio.google.com ได้เลย!');
  } else if (name === 'sync-gemini') {
    notify('กำลังตรวจสอบโมเดล Gemini TTS ที่ใช้ได้…');
    const vm = await api('/api/settings/gemini/sync', { method: 'POST', data: {} });
    state.voices = vm.voices || state.voices;
    state.voiceMeta = vm;
    openExpand('audio');
    render();
    notify('อัปเดตโมเดล Gemini TTS แล้ว (' + (vm.gemini?.model || 'พร้อมใช้') + ')');
  } else if (name === 'clear-gemini') {
    if (!confirm('ยกเลิกการเชื่อมต่อ Gemini API Key ทั้งหมดใช่ไหม?')) return;
    const vm = await api('/api/settings/gemini', { method: 'PUT', data: { apiKeys: [], availableModels: [] } });
    state.voices = vm.voices || state.voices;
    state.voiceMeta = vm;
    openExpand('audio');
    render();
    notify('ล้าง Gemini API Key แล้ว');
  } else if (name === 'sync-elevenlabs') {
    notify('กำลังดึงรายชื่อเสียงจาก ElevenLabs…');
    const vm = await api('/api/settings/elevenlabs/sync', { method: 'POST', data: {} });
    state.voices = vm.voices || state.voices;
    state.voiceMeta = vm;
    openExpand('audio');
    render();
    notify('ดึงรายชื่อเสียง ElevenLabs แล้ว (' + (vm.elevenlabs?.voices?.length || 0) + ' เสียง)');
  } else if (name === 'clear-elevenlabs') {
    if (!confirm('ยกเลิกการเชื่อมต่อ ElevenLabs API Key ใช่ไหม?')) return;
    const vm = await api('/api/settings/elevenlabs', { method: 'PUT', data: { apiKey: '', voices: [] } });
    state.voices = vm.voices || state.voices;
    state.voiceMeta = vm;
    openExpand('audio');
    render();
    notify('ล้าง ElevenLabs API Key แล้ว');
  } else if (name === 'refresh-conn') {
    state.connection = await api('/api/connection');
    openExpand('system');
    render();
    notify(state.connection.account ? 'Antigravity พร้อมใช้งาน' : 'ยังไม่พบการเชื่อมต่อ Antigravity', !state.connection.account);
  }
}

document.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  if (['delete-profile', 'preview-style-demo'].includes(btn.dataset.action)) e.stopPropagation();
  handleAction(btn.dataset.action, btn.dataset.value, btn).catch(err => notify(err.message, true));
});

document.addEventListener('keydown', e => {
  if (e.target.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!isRunning(currentProfile())) e.target.closest('form')?.requestSubmit();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) {
    e.preventDefault();
    handleAction(e.target.dataset.action, e.target.dataset.value, e.target).catch(err => notify(err.message, true));
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'live-scrubber') {
    stopLivePlayback();
    liveSeek(Number(el.value));
    return;
  }
  if (el.dataset.coverField) {
    onCoverField(el).catch(err => notify(err.message, true));
    return;
  }
  if (el.id === 'chat-input') { state.chatDraft = el.value; return; }
  if (el.id === 'style-search') {
    state.styleQuery = el.value;
    const grid = document.querySelector('#style-grid');
    if (grid) {
      const tmp = document.createElement('div');
      tmp.innerHTML = styleGalleryHtml(currentProfile()?.style);
      grid.replaceWith(tmp.querySelector('#style-grid'));
    }
    return;
  }
  if (el.dataset.wiz) {
    state.wizard[el.dataset.wiz] = el.value;
    return;
  }
  if (el.dataset.shotInline) {
    const p = currentProfile();
    const target = activeTarget(p);
    const idx = Number(el.dataset.idx);
    const field = el.dataset.shotInline;
    if (!target?.shots?.[idx]) return;
    const sh = target.shots[idx];
    if (field === 'seconds') sh.seconds = Math.max(0.5, Math.min(180, Number(el.value) || 4));
    else sh[field] = el.value;
    if (field === 'voice' || field === 'say') delete sh.voiceDuration;
    const paceEl = document.querySelector('[data-pace-idx="' + idx + '"]');
    if (paceEl) {
      const pace = estimateShotPace(sh, idx === target.shots.length - 1);
      paceEl.className = 'pill ' + (pace.state === 'warn' ? 'warn' : 'ok');
      paceEl.textContent = pace.label;
    }
  }
});

document.addEventListener('change', async e => {
  const el = e.target;
  const activeP = currentProfile();
  if (state.view === 'workspace' && isRunning(activeP)) return;

  if (el.id === 'modal-voice-select') {
    stopVoicePreview();
    const wrap = document.querySelector('#modal-narration-wrap');
    if (wrap) wrap.hidden = el.value !== 'upload';
    const previewBtn = el.closest('.voice-row')?.querySelector('[data-action="preview-voice"]');
    const info = voiceInfo(el.value);
    if (previewBtn) {
      previewBtn.dataset.value = el.value;
      previewBtn.hidden = !info.previewable;
    }
    syncAudioPreviewUI();
    return;
  }
  if (el.id === 'modal-bgm-select') {
    const wrap = document.querySelector('#modal-music-wrap');
    if (wrap) wrap.hidden = el.value !== 'upload';
    return;
  }
  if (el.id === 'modal-voice-style-preset') {
    const wrap = document.querySelector('#modal-voice-style-custom-wrap');
    if (wrap) wrap.hidden = el.value !== '__custom__';
    return;
  }
  if (el.id === 'style-cat') {
    state.styleCat = el.value;
    const grid = document.querySelector('#style-grid');
    if (grid) {
      const tmp = document.createElement('div');
      tmp.innerHTML = styleGalleryHtml(currentProfile()?.style);
      grid.replaceWith(tmp.querySelector('#style-grid'));
    }
    return;
  }
  if (el.dataset.shotInline) {
    const p = currentProfile();
    const target = activeTarget(p);
    const idx = Number(el.dataset.idx);
    const field = el.dataset.shotInline;
    if (!p || !target?.shots?.[idx]) return;
    const next = target.shots.map((sh, i) => {
      if (i !== idx) return sh;
      const copy = { ...sh };
      if (field === 'seconds') copy.seconds = Math.max(0.5, Math.min(180, Number(el.value) || 4));
      else copy[field] = el.value;
      if (field === 'voice' || field === 'say' || field === 'speaker') delete copy.voiceDuration;
      if (field === 'visualType' && el.value === 'doc' && !copy.docPreset) copy.docPreset = 'crime';
      return copy;
    });
    try {
      const shouldRerender = field === 'visualType' || field === 'clipAsset' || field === 'speaker';
      await saveShots(next, shouldRerender);
      if (shouldRerender) return;
      const updatedTarget = activeTarget(currentProfile());
      const sumEl = document.querySelector('#sb-summary');
      if (sumEl) sumEl.textContent = updatedTarget.shots.length + ' ฉาก · ความยาวรวมประมาณ ' + totalShotSeconds(updatedTarget).toFixed(1) + ' วินาที (จับจังหวะตามเสียงพูดจริง)';
      const paceEl = document.querySelector('[data-pace-idx="' + idx + '"]');
      if (paceEl && updatedTarget.shots[idx]) {
        const pace = estimateShotPace(updatedTarget.shots[idx], idx === updatedTarget.shots.length - 1);
        paceEl.className = 'pill ' + (pace.state === 'warn' ? 'warn' : 'ok');
        paceEl.textContent = pace.label;
      }
      if (updatedTarget.output && !document.querySelector('#sync-banner')) render();
    } catch (err) { notify(err.message, true); }
    return;
  }
  if (el.hasAttribute('data-duration-preset')) {
    const val = el.value;
    const p = currentProfile();
    const patch = val === 'auto'
      ? { durationMode: 'auto' }
      : val === 'custom'
        ? { durationMode: 'fixed', duration: Number(activeTarget(p)?.duration) || 25 }
        : { durationMode: 'fixed', duration: Number(val) };
    try {
      if (p.type === 'series') {
        const ep = currentEpisode(p);
        const updated = await api('/api/projects/' + p.id + '/episodes/' + ep.id, { method: 'PUT', data: patch });
        upsertProfile(updated);
        render();
      } else {
        await saveProfilePatch(patch);
      }
    } catch (err) { notify(err.message, true); }
    return;
  }
  if (el.hasAttribute('data-live-duration')) {
    const dur = Math.max(4, Math.min(600, Number(el.value) || 25));
    const p = currentProfile();
    try {
      if (p.type === 'series') {
        const ep = currentEpisode(p);
        const updated = await api('/api/projects/' + p.id + '/episodes/' + ep.id, { method: 'PUT', data: { durationMode: 'fixed', duration: dur } });
        upsertProfile(updated);
        render();
      } else {
        await saveProfilePatch({ durationMode: 'fixed', duration: dur });
      }
    } catch (err) { notify(err.message, true); }
    return;
  }
  if (el.dataset.profileField) {
    try {
      if (el.dataset.profileField === 'voice') stopVoicePreview();
      await saveProfilePatch({ [el.dataset.profileField]: el.value });
      notify(el.dataset.profileField === 'voice' ? 'เปลี่ยนเสียงพากย์แล้ว' : 'อัปเดตการตั้งค่าแล้ว');
    } catch (err) { notify(err.message, true); }
    return;
  }
  if (el.id === 'asset-upload' && el.files?.length) {
    const p = currentProfile();
    const reopen = state.openModalKind === 'assets' ? 'assets' : 'audio';
    try {
      for (const file of el.files) {
        const updated = await api('/api/projects/' + p.id + '/assets', { method: 'POST', file });
        upsertProfile(updated);
      }
      openExpand(reopen);
      render();
      notify('อัปโหลดไฟล์แล้ว');
    } catch (err) { notify(err.message, true); }
  }
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  if (state.view === 'workspace' && isRunning(currentProfile())) return;

  try {
    if (kind === 'create-profile') {
      const w = state.wizard;
      if (!w.title.trim()) return notify('กรุณาตั้งชื่อโปรไฟล์ก่อน', true);
      const created = await api('/api/projects', { method: 'POST', data: { title: w.title, type: w.type, preset: w.preset || 'lemo' } });
      upsertProfile(created);
      state.activeId = created.id;
      state.chatDraft = '';
      state.chatMode = 'discuss';
      if (w.preset === 'stickman-flow') state.flowStylePick = 'stickman-3d';
      else if (w.preset === 'netflix-doc') state.flowStylePick = 'netflix-cinematic';
      state.view = 'workspace';
      render();
      document.querySelector('#chat-input')?.focus();
      notify('สร้างโปรไฟล์ "' + created.title + '" แล้ว');
    } else if (kind === 'quick-char') {
      const p = currentProfile();
      const name = String(new FormData(form).get('name') || '').trim();
      if (!name || !p) return;
      const chars = [...(p.series?.characters || []), { name, role: 'ตัวละคร', appearance: '', voiceNote: '' }];
      await saveProfilePatch({ series: { premise: p.series?.premise || '', characters: chars } });
      notify('เพิ่มตัวละคร "' + name + '" แล้ว');
    } else if (kind === 'chat') {
      const p = currentProfile();
      const target = activeTarget(p);
      const msg = state.chatDraft.trim();
      if (!msg) return;
      state.chatDraft = '';
      const effectiveMode = (p.type !== 'series' && state.chatMode === 'split-chapter') ? 'plan' : state.chatMode;
      await launchJob({
        kind: effectiveMode,
        message: msg,
        episodeId: p.type === 'series' ? target.id : '',
        allowImage: true,
      });
    } else if (kind === 'save-audio') {
      const fd = new FormData(form);
      const stylePreset = String(fd.get('voiceStylePreset') || '');
      const voiceStyle = stylePreset === '__custom__' ? String(fd.get('voiceStyleCustom') || '').trim() : stylePreset;
      await saveProfilePatch({
        voice: fd.get('voice'),
        voiceStyle,
        bgmMode: fd.get('bgmMode') || 'auto',
        musicPalette: String(fd.get('musicPalette') || ''),
        captionStyle: fd.get('captionStyle') || 'kinetic',
        narration: fd.get('narration') || '',
        music: fd.get('music') || '',
        captions: fd.has('captions'),
      });
      dialog.close();
      notify('บันทึกการตั้งค่าเสียงและดนตรีแล้ว');
    } else if (kind === 'save-gemini') {
      const fd = new FormData(form);
      const apiKeysRaw = String(fd.get('apiKeys') || '').trim();
      const model = String(fd.get('model') || 'gemini-3.8-flash-tts').trim();
      const stylePrompt = String(fd.get('stylePrompt') || '').trim();
      const fallbackLocal = fd.has('fallbackLocal');
      const fallbackVoice = String(fd.get('fallbackVoice') || 'clone-him').trim();
      notify('กำลังตรวจสอบ Gemini API Key และบันทึกการตั้งค่า…');
      const payload = { model, stylePrompt, fallbackLocal, fallbackVoice, verify: true };
      if (apiKeysRaw) payload.apiKeys = apiKeysRaw;
      const vm = await api('/api/settings/gemini', { method: 'PUT', data: payload });
      state.voices = vm.voices || state.voices;
      state.voiceMeta = vm;
      openExpand('audio');
      render();
      notify('บันทึก Gemini TTS สำเร็จ (' + (vm.gemini?.keyCount || 0) + ' คีย์ · ' + (vm.gemini?.fallbackLocal ? 'สลับ Local อัตโนมัติเปิดอยู่' : 'ปิดสลับ Local') + ')');
    } else if (kind === 'upload-voice-ref') {
      const fd = new FormData(form);
      const file = form.querySelector('[name="refFile"]')?.files?.[0];
      if (!file) return notify('เลือกไฟล์เสียงก่อนครับ', true);
      const parentVoice = String(fd.get('parentVoice') || '').trim();
      const rawKey = String(fd.get('voiceKey') || '').trim();
      const label = String(fd.get('label') || '').trim();
      const refText = String(fd.get('refText') || '').trim();
      notify('กำลังแปลงและบันทึกเสียงโคลน…');
      const headers = {
        'X-Lemo-Studio': '1',
        'X-File-Name': encodeURIComponent(file.name),
        'X-Voice-Key': encodeURIComponent(rawKey),
        'X-Voice-Label': encodeURIComponent(label),
        'X-Voice-Ref-Text': encodeURIComponent(refText),
      };
      if (parentVoice) {
        headers['X-Voice-Parent'] = encodeURIComponent(parentVoice);
        headers['X-Voice-Emotion'] = encodeURIComponent(rawKey);
      }
      const res = await fetch('/api/voices/ref', { method: 'POST', headers, body: file });
      const vm = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(vm.error || 'อัปโหลดเสียงอ้างอิงไม่สำเร็จ');
      state.voices = vm.voices || state.voices;
      state.voiceMeta = vm;
      openExpand('audio');
      render();
      notify('เพิ่มเสียงโคลนส่วนตัวเรียบร้อยแล้ว!');
    } else if (kind === 'save-elevenlabs') {
      const fd = new FormData(form);
      const apiKey = String(fd.get('apiKey') || '').trim();
      const model = String(fd.get('model') || 'eleven_v3').trim();
      notify('กำลังเชื่อมต่อและดึงรายชื่อเสียง ElevenLabs…');
      const payload = { model, sync: true };
      if (apiKey) payload.apiKey = apiKey;
      const vm = await api('/api/settings/elevenlabs', { method: 'PUT', data: payload });
      state.voices = vm.voices || state.voices;
      state.voiceMeta = vm;
      openExpand('audio');
      render();
      notify('เชื่อมต่อ ElevenLabs v3 สำเร็จ (' + (vm.elevenlabs?.voices?.length || 0) + ' เสียง)');
    } else if (kind === 'build-flow-pack') {
      const p = currentProfile();
      const target = activeTarget(p);
      const fd = new FormData(form);
      const flowStyle = String(fd.get('flowStyle') || 'stickman-3d');
      const allShots = fd.has('allShots');
      state.flowStylePick = flowStyle;
      const res = await api('/api/projects/' + p.id + '/flow-pack', {
        method: 'POST',
        data: { episodeId: p.type === 'series' ? target.id : '', flowStyle, onlyVideo: !allShots, applyPrompts: true },
      });
      if (res.project) upsertProfile(res.project);
      state.flowPack = res.pack;
      openExpand('flow');
      render();
      notify('สร้าง Master Storyboard & Flow Video Prompts ' + (res.pack?.shotPrompts?.length || 0) + ' ฉากเรียบร้อยแล้ว!');
    } else if (kind === 'slice-storyboard') {
      const p = currentProfile();
      const target = activeTarget(p);
      const fd = new FormData(form);
      const assetId = String(fd.get('assetId') || '');
      const grid = String(fd.get('grid') || 'auto');
      let cols = 0, rows = 0;
      if (grid.includes('x')) {
        const [c, r] = grid.split('x').map(Number);
        if (c > 0 && r > 0) { cols = c; rows = r; }
      }
      notify('กำลังหั่นแผ่น Master Storyboard ลงทุกฉาก…');
      const res = await api('/api/projects/' + p.id + '/slice-storyboard', {
        method: 'POST',
        data: { episodeId: p.type === 'series' ? target.id : '', assetId, cols, rows },
      });
      if (res.project) upsertProfile(res.project);
      dialog.close();
      render();
      notify('หั่นแผ่น Storyboard (' + res.cols + '×' + res.rows + ') ใส่ ' + res.sliced + ' ฉากเรียบร้อย! กดสร้างวิดีโอได้เลย (0 เครดิต Flow)');
    } else if (kind === 'save-storyboard') {
      const rows = [...form.querySelectorAll('.modal-shot-row')];
      const shots = rows.map(row => {
        const obj = {
          title: row.querySelector('[name="stitle"]').value,
          seconds: Number(row.querySelector('[name="ssec"]').value) || 4,
          visual: row.querySelector('[name="svis"]').value,
          voice: row.querySelector('[name="svoice"]').value,
          say: row.querySelector('[name="ssay"]').value,
          speaker: row.querySelector('[name="sspeaker"]').value,
          emotion: row.querySelector('[name="semo"]')?.value || '',
          camera: row.querySelector('[name="scam"]').value,
          mood: row.dataset.shotMood || '',
          sfx: row.querySelector('[name="ssfx"]').value,
          visualType: row.dataset.vtype || 'code',
          clipAsset: row.dataset.clipAsset || '',
          clipAudioMode: row.dataset.clipAudio || 'mute',
          docPreset: row.dataset.docPreset || '',
          videoPrompt: row.dataset.videoPrompt || '',
        };
        if (row.dataset.shotId) obj.id = row.dataset.shotId;
        const vd = Number(row.dataset.voiceDur);
        if (Number.isFinite(vd) && vd > 0) obj.voiceDuration = vd;
        return obj;
      });
      await saveShots(shots, true);
      dialog.close();
      notify('บันทึกสตอรีบอร์ดแล้ว');
    } else if (kind === 'save-settings') {
      const p = currentProfile();
      const fd = new FormData(form);
      const gFrom = fd.getAll('gfrom'), gTo = fd.getAll('gto');
      const glossary = gFrom.map((f, i) => ({ from: String(f || '').trim(), to: String(gTo[i] || '').trim() })).filter(x => x.from && x.to);
      await saveProfilePatch({
        title: String(fd.get('title') || '').trim() || p.title,
        language: String(fd.get('language') || 'ไทย'),
        treatment: p.type === 'standalone' ? String(fd.get('treatment') || '') : p.treatment,
        ratio: fd.get('ratio'),
        quality: fd.get('quality'),
        fps: Number(fd.get('fps')),
        lookPreset: String(fd.get('lookPreset') || 'auto'),
        pacing: String(fd.get('pacing') || 'balanced'),
        glossary,
      });
      if (p.type === 'series') {
        const ep = currentEpisode(p);
        const tr = String(fd.get('treatment') || '');
        if (ep && tr !== (ep.treatment || '')) {
          const updated = await api('/api/projects/' + p.id + '/episodes/' + ep.id, { method: 'PUT', data: { treatment: tr } });
          upsertProfile(updated);
          render();
        }
      }
      dialog.close();
      notify('บันทึกการตั้งค่าโปรไฟล์แล้ว');
    } else if (kind === 'save-episode') {
      const p = currentProfile();
      const epId = form.dataset.epId;
      const fd = new FormData(form);
      const updated = await api('/api/projects/' + p.id + '/episodes/' + epId, {
        method: 'PUT',
        data: { title: fd.get('title'), summary: fd.get('summary') },
      });
      upsertProfile(updated);
      render();
      notify('บันทึกข้อมูลตอนแล้ว');
    } else if (kind === 'save-cast') {
      const rows = [...form.querySelectorAll('.cast-row')];
      const characters = rows.map(row => {
        const c = {
          name: String(row.querySelector('[name="cname"]').value || ''),
          role: String(row.querySelector('[name="crole"]').value || ''),
          appearance: String(row.querySelector('[name="capp"]').value || ''),
          voiceNote: String(row.querySelector('[name="cvoice"]')?.value || ''),
        };
        if (row.dataset.charId) c.id = row.dataset.charId;
        return c;
      }).filter(c => c.name.trim());
      const fd = new FormData(form);
      await saveProfilePatch({ series: { premise: fd.get('premise'), characters } });
      dialog.close();
      notify('บันทึกตัวละครและโลกเรื่องแล้ว');
    } else if (kind === 'submit-revise-shot') {
      const p = currentProfile();
      const target = activeTarget(p);
      const fd = new FormData(form);
      const shotIdx = Number(form.dataset.shotIdx);
      const note = String(fd.get('note') || '').trim();
      dialog.close();
      await launchJob({
        kind: 'revise-shot',
        shotIndex: shotIdx,
        note,
        episodeId: p.type === 'series' ? target.id : '',
      });
      notify('กำลังซ่อมภาพเฉพาะฉากที่ ' + (shotIdx + 1) + '…');
    } else if (kind === 'save-model') {
      const fd = new FormData(form);
      await saveProfilePatch({ model: fd.get('model') || '', aiEffort: String(fd.get('aiEffort') || 'high') });
      dialog.close();
      notify('บันทึกโมเดลและระดับพลังคิด Antigravity แล้ว');
    }
  } catch (err) {
    notify(err.message, true);
  }
});

/* ==================== FALLBACK POLLING & LIVE ELAPSED CLOCK ==================== */
let polling = false;
setInterval(() => {
  const p = currentProfile();
  if (p?.job?.status === 'running') {
    const txt = formatElapsed(p.job.startedAt);
    document.querySelectorAll('[data-live-elapsed]').forEach(el => { el.textContent = txt; });
  }
}, 1000);

// Lightweight fallback poll: runs at 5s for background hub jobs or when SSE is disconnected.
setInterval(async () => {
  const runningProjects = state.projects.filter(isRunning);
  if (polling || !runningProjects.length) return;
  const targets = runningProjects.filter(rp => !(state.view === 'workspace' && state.activeId === rp.id && sseConnected));
  if (!targets.length) return;
  polling = true;
  try {
    for (const rp of targets) {
      const fresh = await api('/api/projects/' + rp.id);
      upsertProfile(fresh);
      state.pollFailCount = 0;
      if (state.view === 'workspace' && state.activeId === rp.id) {
        const nowRunning = fresh.job?.status === 'running';
        if (nowRunning && state.lastRenderedRunning && state.lastRenderedJobId === fresh.job?.id) {
          syncLiveProgress(fresh);
          updateLiveMetricsModal(fresh.job);
        } else if (rp.job?.kind === 'cover-art') {
          render(); // the cover job left no history row, so fresh.job is an older film job: never report it
          notify('งานวาดภาพปกจบแล้ว');
          coverJobDone(null).catch(err => notify(err.message, true));
        } else {
          render();
          notifyJobFinished(fresh.job);
        }
      } else if (state.view === 'hub' && fresh.job?.status !== 'running') {
        render();
        notify('โปรไฟล์ "' + fresh.title + '" ' + (fresh.job?.status === 'completed' ? 'ทำงานเสร็จแล้ว' : 'จบการทำงาน'));
      }
    }
  } catch {
    state.pollFailCount++;
    if (state.pollFailCount === 4) {
      notify('การเชื่อมต่อกับเซิร์ฟเวอร์ Lemo Studio ขาดหายชั่วคราว กำลังพยายามเชื่อมใหม่…', true);
    }
  } finally {
    polling = false;
  }
}, 4000);

window.addEventListener('beforeunload', closeSse);

/* ==================== BOOTSTRAP ==================== */
try {
  const boot = await api('/api/bootstrap');
  state.styles = boot.styles;
  state.projects = boot.projects;
  state.voices = boot.voices || [];
  state.flowStyles = boot.flowStyles || [];
  if (boot.voiceMeta) state.voiceMeta = boot.voiceMeta;
  state.connection = boot.connection || {};
  state.view = state.projects.length ? 'hub' : 'create';
  render();
} catch (e) {
  app.innerHTML = '<div class="loading"><div><h2>เปิด Lemo Studio ไม่สำเร็จ</h2><p>' + esc(e.message) + '</p></div></div>';
  app.setAttribute('aria-busy', 'false');
}
