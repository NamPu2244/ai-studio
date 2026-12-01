const iconPaths = {
  studio: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-12 0v11"/>',
  styles: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  spark: '<path d="M12 2c.6 6.3 3.7 9.4 10 10-6.3.6-9.4 3.7-10 10C11.4 15.7 8.3 12.6 2 12c6.3-.6 9.4-3.7 10-10Z"/>',
  code: '<path d="m9 6-6 6 6 6m6-12 6 6-6 6m-2-16-2 20"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  prev: '<path d="M5 5v14m14-13L8 12l11 6z"/>',
  next: '<path d="M19 5v14M5 6l11 6-11 6z"/>',
  expand: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
  monitor: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 22h8m-4-4v4"/>',
  sliders: '<path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h3m4 0h9M8 3v6m6 0v6m-7 0v6"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  save: '<path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  refresh: '<path d="M20 7v5h-5m4-3a7 7 0 1 0 .2 6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4"/>',
  music: '<path d="M9 18V5l11-2v13m-11 2c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Zm11-2c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Z"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const state = {
  projects: [], styles: [], connection: {}, draft: null, saved: null, view: 'studio',
  inspector: 'project', selected: '', dirty: false, working: false, query: '', category: '', time: 0,
};
const pages = [
  ['studio', 'studio', 'สตูดิโอ'], ['library', 'styles', 'คลังสไตล์'],
  ['assets', 'folder', 'ไฟล์โปรเจกต์'], ['jobs', 'list', 'คิวงาน'],
];
const tabs = [['project','โปรเจกต์'], ['brief','บรีฟ'], ['shot','ช็อต'], ['sound','เสียง']];
const kinds = { plan: 'วางสตอรีบอร์ด', source: 'สร้างซอร์ส', render: 'เรนเดอร์คลิป' };
const statuses = { running: 'กำลังทำงาน', completed: 'เสร็จแล้ว', failed: 'งานไม่สำเร็จ', canceled: 'ยกเลิกแล้ว' };
const stages = { starting: 'เริ่มงาน', codex: 'กำลังทำงานกับ Codex', rendering: 'เรนเดอร์ภาพ', audio: 'ประกอบเสียง', checking: 'ตรวจไฟล์', canceling: 'กำลังยกเลิก' };
const isBusy = () => state.working || state.saved?.job?.status === 'running';
const noEdit = () => isBusy() ? ' disabled' : '';
const projectURL = () => '/api/projects/' + state.draft.id;
const style = () => state.styles.find(s => s.key === state.draft.style);
const currentShot = () => state.draft.shots.find(s => s.id === state.selected);
const total = () => state.draft.shots.length ? state.draft.shots.reduce((n, s) => n + Number(s.seconds || 0), 0) : Number(state.draft.duration);
const clock = n => [Math.floor((n || 0) / 60), Math.floor((n || 0) % 60)].map(v => String(v).padStart(2, '0')).join(':');
const pick = (list, value) => list.map(([key, label]) => '<option value="' + esc(key) + '"' + (String(key) === String(value) ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
const button = (action, label, glyph, opts = {}) => '<button type="button" class="button ' + (opts.variant || '') + '" data-action="' + action + '"' + (opts.disabled ? ' disabled' : '') + '>' + (glyph ? icon(glyph) : '') + '<span>' + label + '</span></button>';
const iconButton = (action, label, glyph, opts = {}) => '<button type="button" class="icon-button' + (opts.small ? ' small' : '') + '" data-action="' + action + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (opts.disabled ? ' disabled' : '') + '>' + icon(glyph) + '</button>';

async function api(url, options = {}) {
  const { method = 'GET', data, file } = options;
  const headers = { 'X-Lemo-Studio': '1' };
  let body;
  if (file) { headers['X-File-Name'] = encodeURIComponent(file.name); body = file; }
  if (data !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(data); }
  const response = await fetch(url, { method, headers, body });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'ติดต่อ Studio ไม่สำเร็จ');
  return result;
}

let noticeTimer;
function notify(message, error = false) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle('error', error);
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 7400 : 3400);
}

function applyProject(project, reset = false) {
  const index = state.projects.findIndex(p => p.id === project.id);
  if (index < 0) state.projects.unshift(project);
  else state.projects[index] = project;
  state.saved = project;
  if (reset || !state.dirty) state.draft = structuredClone(project);
  if (reset) state.dirty = false;
  if (!state.draft.shots.some(s => s.id === state.selected)) state.selected = state.draft.shots[0]?.id || '';
  localStorage.setItem('lemo-studio-project', project.id);
}

function markDirty() {
  state.dirty = true;
  const status = document.querySelector('#save-state');
  if (status) status.textContent = 'มีการแก้ไขที่ยังไม่บันทึก';
  const save = document.querySelector('[data-action="save"]');
  if (save) save.disabled = isBusy();
}

function thumb(s, opts = {}) {
  if (!s?.poster) return '<span class="' + (opts.tiny ? 'tiny-thumb' : 'style-thumb') + ' swatch">' + icon('film') + '</span>';
  const src = esc(s.poster);
  if (opts.tiny) return '<img src="' + src + '" alt="" width="39" height="30">';
  return '<span class="style-thumb"><img src="' + src + '" alt=""' + (opts.eager ? '' : ' loading="lazy"') + '>' +
    (s.key === state.draft.style ? '<span class="style-selected">' + icon('check') + '</span>' : '') + '</span>';
}

function styleCard(s) {
  return '<button type="button" class="style-card" data-action="select-style" data-value="' + esc(s.key) + '" aria-pressed="' +
    (s.key === state.draft.style) + '"' + noEdit() + '>' + thumb(s, { eager: s.featured < 5 }) + '<span class="style-text"><strong>' +
    esc(s.name) + '</strong><small>' + esc(s.category) + (s.needs.includes('image-generation') ? ' · ใช้ภาพ' : '') + '</small></span></button>';
}

function sidebar() {
  return '<aside class="sidebar"><div class="brand"><img src="/favicon.svg" alt=""><div><strong>Lemo Studio</strong><span>Lemo-Opuscar</span></div></div>' +
    '<nav class="nav-group" aria-label="พื้นที่ทำงาน"><p class="nav-label">พื้นที่ทำงาน</p>' + pages.map(([key, glyph, label]) =>
      '<button class="nav-button" data-action="navigate" data-value="' + key + '"' + (state.view === key ? ' aria-current="page"' : '') + '>' +
      icon(glyph) + esc(label) + (key === 'library' ? '<span class="nav-count">' + state.styles.length + '</span>' : '') + '</button>').join('') +
    '</nav><div><div class="project-head"><p class="nav-label">โปรเจกต์ของฉัน</p>' + iconButton('new', 'สร้างโปรเจกต์', 'plus', { small: true }) +
    '</div><div class="project-list" aria-label="รายการโปรเจกต์">' + state.projects.map(project => '<button class="project-button" data-action="switch" data-value="' +
      esc(project.id) + '"' + (project.id === state.draft.id ? ' aria-current="true"' : '') + '><span class="project-swatch"></span><span>' +
      esc(project.title) + '</span></button>').join('') + '</div></div><div class="sidebar-bottom"><div class="codex-foot">' + icon('code') +
    '<div><strong>Codex CLI</strong><small>' + esc(state.connection.version || 'ยังไม่พร้อมใช้งาน') + '</small></div></div></div></aside>';
}

function header() {
  const account = state.connection.account;
  return '<header class="header"><div class="breadcrumb">' + iconButton('projects', 'สลับโปรเจกต์', 'folder', { small: true }) +
    '<span>โปรเจกต์</span>' + icon('chevron') + '<span>' + esc(state.saved.title) + '</span></div><div class="header-actions">' +
    '<span class="badge' + (account ? '' : ' off') + '">' + (account ? 'Codex เชื่อมต่อแล้ว' : 'Codex ยังไม่เชื่อมต่อ') + '</span>' +
    button('save', 'บันทึก', 'save', { variant: 'subtle', disabled: !state.dirty || isBusy() }) +
    button('render', 'เรนเดอร์คลิป', 'film', { variant: 'primary', disabled: isBusy() }) + '</div></header>';
}

function titleBlock() {
  const p = state.draft;
  return '<section class="project-title"><div><p class="kicker">' + icon('film') + 'โปรเจกต์วิดีโอ</p><h1>' + esc(p.title) + '</h1>' +
    (p.brief ? '<p>' + esc(p.brief.slice(0, 162)) + (p.brief.length > 162 ? '…' : '') + '</p>' : '<p>เพิ่มบรีฟและเลือกสไตล์เพื่อเริ่มทำคลิป</p>') +
    '</div><div class="actions">' + button('plan', 'วางสตอรีบอร์ด', 'spark', { disabled: isBusy() }) +
    (state.saved.output ? '<a class="button subtle" href="' + projectURL() + '/export/film.mp4?download">' + icon('download') + ' MP4</a>' : '') +
    '</div></section>';
}

function viewer() {
  const s = style(), output = state.saved.output, hasFilm = Boolean(output);
  const media = hasFilm ? '<video id="preview-video" playsinline preload="metadata" src="' + projectURL() + '/export/film.mp4?v=' +
    esc(output.job) + '" poster="' + projectURL() + '/export/poster.jpg?v=' + esc(output.job) + '"></video>' :
    (s?.poster ? '<img src="' + esc(s.poster) + '" alt="ภาพอ้างอิงสไตล์ ' + esc(s.name) + '">' : '');
  const version = hasFilm && output.revision !== state.saved.revision ? 'ไฟล์จากเวอร์ชันก่อน' : (hasFilm ? 'ผลเรนเดอร์ล่าสุด' : 'ภาพอ้างอิงสไตล์');
  return '<section class="viewer" aria-labelledby="viewer-title"><div class="panel-head"><h2 id="viewer-title" class="panel-label">' +
    icon('monitor') + 'มอนิเตอร์</h2><span class="panel-meta">' + (hasFilm ? esc(output.size.replace('x',' × ')) : esc(state.draft.ratio)) +
    ' &nbsp;·&nbsp; ' + (output?.fps || state.draft.fps) + ' fps</span></div><div class="monitor' + (hasFilm ? ' has-film' : '') + '">' + media +
    (hasFilm ? '' : '<div class="monitor-shade"></div><div class="frame-edge"></div><span class="monitor-tag">ภาพอ้างอิงสไตล์</span><div class="monitor-title"><strong>' +
      esc(s?.name || 'เลือกสไตล์') + '</strong><span>' + esc(s?.category || 'Lemo-Opuscar') + '</span></div>') +
    (hasFilm || s?.demo ? '<button class="monitor-play" data-action="play" aria-label="' + (hasFilm ? 'เล่นคลิป' : 'เล่นตัวอย่างสไตล์') + '">' +
      icon('play') + '</button>' : '') + '</div><div class="viewer-controls"><div class="transport">' +
    iconButton('previous', 'ก่อนหน้า', 'prev') + iconButton('play', hasFilm ? 'เล่นหรือหยุดคลิป' : 'เล่นตัวอย่างสไตล์', 'play', { disabled: !hasFilm && !s?.demo }) +
    iconButton('next', 'ถัดไป', 'next') + '<div class="timecode"><b id="time-now">' + clock(state.time) + '</b><span> / ' +
    clock(hasFilm ? output.duration : total()) + '</span></div></div><div class="video-flags"><span class="panel-meta">' + version + '</span>' +
    iconButton('fullscreen', 'เปิดพรีวิวแบบเต็ม', 'expand', { disabled: !hasFilm && !s?.demo }) + '</div></div></section>';
}

function timeline() {
  const dur = total() || 30;
  const ruler = [0, .2, .4, .6, .8, 1].map(part => '<span>' + clock(dur * part) + '</span>').join('');
  const shots = state.draft.shots;
  const content = shots.map((s, i) => '<button type="button" class="shot" style="flex: ' + Math.max(.5, Number(s.seconds) || 1) +
    ' 0 0" aria-pressed="' + (s.id === state.selected) + '" data-action="shot" data-value="' + esc(s.id) + '"><span>' +
    String(i + 1).padStart(2,'0') + ' &nbsp;' + esc(s.title || 'ช็อต') + '</span><small>' + esc(s.seconds) + ' s</small></button>').join('');
  return '<section class="timeline" aria-labelledby="timeline-title"><div class="panel-head timeline-head"><h2 class="panel-label" id="timeline-title">' +
    icon('film') + 'ไทม์ไลน์ <span class="badge plain">' + shots.length + ' ช็อต</span></h2>' +
    button('add-shot', 'เพิ่มช็อต', 'plus', { variant: 'subtle', disabled: isBusy() }) + '</div><div class="timeline-inner"><div class="timeline-track"><div class="ruler">' +
    ruler + '</div><div class="shot-track">' + (content || '<p class="context-line">เพิ่มช็อตเองหรือให้ Codex วางสตอรีบอร์ด</p>') + '</div></div></div></section>';
}

const field = (label, control) => '<label class="field">' + label + control + '</label>';
function input(key, value, attributes = '', isShot = false) {
  return '<input data-' + (isShot ? 'shot' : 'field') + '="' + key + '" value="' + esc(value) + '" ' + attributes + noEdit() + '>';
}
function area(key, value, attributes = '', isShot = false) {
  return '<textarea data-' + (isShot ? 'shot' : 'field') + '="' + key + '" ' + attributes + noEdit() + '>' + esc(value) + '</textarea>';
}
function select(key, values, value) {
  return '<select data-field="' + key + '"' + noEdit() + '>' + pick(values, value) + '</select>';
}
function check(key, label, value) {
  return '<label class="check"><input type="checkbox" data-field="' + key + '"' + (value ? ' checked' : '') + noEdit() + '>' + label + '</label>';
}

function inspectorFields() {
  const p = state.draft, s = style();
  if (state.inspector === 'brief') return field('บรีฟ', area('brief', p.brief, 'rows="4" maxlength="10000" placeholder="คลิปนี้เล่าเรื่องอะไร ใครเป็นคนดู"')) +
    field('ทรีตเมนต์', area('treatment', p.treatment, 'rows="4" maxlength="16000" placeholder="โครงเรื่องและแนวทางภาพ"')) +
    field('ภาษาของคลิป', input('language', p.language, 'maxlength="50"'));
  if (state.inspector === 'shot') {
    const shot = currentShot();
    if (!shot) return '<p class="context-line">ยังไม่มีช็อต เลือกเพิ่มช็อตหรือเริ่มจากสตอรีบอร์ดของ Codex</p>' +
      button('add-shot', 'เพิ่มช็อต', 'plus', { disabled: isBusy() });
    const i = p.shots.findIndex(s => s.id === shot.id);
    return field('ชื่อช็อต', input('title', shot.title, 'maxlength="100"', true)) +
      field('ความยาวช็อต · วินาที', input('seconds', shot.seconds, 'type="number" min="0.5" max="180" step="0.1"', true)) +
      field('ภาพในช็อต', area('visual', shot.visual, 'maxlength="1500" rows="3"', true)) +
      field('คำบรรยายหรือบทพูด', area('voice', shot.voice, 'maxlength="900" rows="2"', true)) +
      '<div class="row-buttons">' + iconButton('shot-up', 'เลื่อนช็อตขึ้น', 'up', { disabled: i === 0 || isBusy() }) +
      iconButton('shot-down', 'เลื่อนช็อตลง', 'down', { disabled: i === p.shots.length - 1 || isBusy() }) +
      button('remove-shot', 'นำช็อตออก', 'close', { variant: 'subtle', disabled: isBusy() }) + '</div>';
  }
  if (state.inspector === 'sound') {
    const items = [['','ไม่มี'], ...p.assets.filter(a => a.type.startsWith('audio/')).map(a => [a.id,a.name])];
    return field('เสียงพากย์', select('narration', items, p.narration)) + field('ดนตรีประกอบ', select('music', items, p.music)) +
      check('captions', 'ส่งออกคำบรรยาย .srt', p.captions) + button('open-assets', 'จัดการไฟล์เสียง', 'folder');
  }
  return field('ชื่อโปรเจกต์', input('title', p.title, 'maxlength="100"')) + '<div class="field"><span>สไตล์ภาพ</span>' +
    '<button type="button" class="style-picker" data-action="browse"' + noEdit() + '>' + thumb(s, { tiny: true }) + '<span><strong>' +
    esc(s?.name || 'เลือกสไตล์') + '</strong><small>' + esc(s?.category || '') + '</small></span>' + icon('chevron') + '</button></div>' +
    '<div class="field-row">' + field('สัดส่วน', select('ratio', [['16:9','16:9 แนวนอน'],['9:16','9:16 แนวตั้ง'],['1:1','1:1 จัตุรัส']], p.ratio)) +
    field('ความละเอียด', select('quality', [['fhd','1080p'],['hd','720p']], p.quality)) + '</div><div class="field-row">' +
    field('เฟรมเรต', select('fps', [[24,'24 fps'],[25,'25 fps'],[30,'30 fps'],[60,'60 fps']], p.fps)) +
    field(p.shots.length ? 'ความยาวจากช็อต' : 'ความยาว · วินาที', p.shots.length
      ? '<input value="' + esc(Number(total().toFixed(2))) + ' วินาที" readonly>'
      : input('duration', p.duration, 'type="number" min="1" max="600" step="0.1"')) + '</div>' +
    field('ภาษาของคลิป', input('language', p.language, 'maxlength="50" placeholder="ไทย"'));
}

function inspector() {
  const ready = state.saved.source?.revision === state.saved.revision && !state.dirty;
  return '<aside class="inspector" aria-labelledby="inspector-title"><div class="panel-head"><h2 class="panel-label" id="inspector-title">' + icon('sliders') +
    'ตั้งค่าคลิป</h2></div><div class="inspector-tabs" role="group" aria-label="หมวดการตั้งค่า">' + tabs.map(([key,label]) =>
      '<button data-action="tab" data-value="' + key + '" aria-pressed="' + (state.inspector === key) + '">' + label + '</button>').join('') +
    '</div><div class="inspector-content">' + inspectorFields() + '</div><div class="inspector-footer">' +
    button('source', ready ? 'สร้างซอร์สใหม่ด้วย Codex' : 'สร้างซอร์สด้วย Codex', 'code', { disabled: isBusy() }) +
    '<p class="context-line" id="save-state">' + (isBusy() ? 'มีงานกำลังทำอยู่' : state.dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : ready ? 'ซอร์สพร้อมเรนเดอร์' : 'บันทึกในเครื่องแล้ว') +
    '</p></div></aside>';
}

function gallery() {
  return '<section class="gallery" aria-labelledby="gallery-title"><div class="section-head"><div><h2 id="gallery-title">เลือกสไตล์ภาพ</h2><p>คลังสไตล์จาก Lemo-Opuscar</p></div>' +
    button('browse', 'ดูทั้งหมด ' + state.styles.length + ' สไตล์', 'styles', { variant: 'subtle' }) + '</div><div class="style-grid">' +
    state.styles.slice(0,5).map(styleCard).join('') + '</div></section>';
}

function filtered() {
  const query = state.query.trim().toLowerCase();
  return state.styles.filter(s => (!state.category || s.category === state.category) &&
    (!query || [s.name,s.cn,s.category,s.slug,s.description].join(' ').toLowerCase().includes(query)));
}
function galleryResults() {
  const rows = filtered();
  return rows.length ? rows.map(styleCard).join('') : '<p class="empty">ไม่พบสไตล์ที่ตรงกับคำค้น</p>';
}
function library() {
  const cats = [...new Set(state.styles.map(s => s.category))].sort().map(s => [s,s]);
  return '<div class="project-title"><div><h1>คลังสไตล์</h1><p>เลือกสไตล์สำหรับ ' + esc(state.draft.title) + '</p></div>' +
    button('back','กลับสตูดิโอ','studio',{variant:'subtle'}) + '</div><div class="filter"><input type="search" id="search" aria-label="ค้นหาสไตล์" placeholder="ค้นหาชื่อสไตล์หรือเทคนิค" value="' +
    esc(state.query) + '"><select id="category" aria-label="หมวดสไตล์">' + pick([['','ทุกหมวด'],...cats], state.category) +
    '</select></div><p class="context-line" id="gallery-count">' + filtered().length + ' สไตล์</p><div id="library-results" class="style-grid full" style="margin-top: 10px">' +
    galleryResults() + '</div>';
}

function prettySize(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function assets() {
  const p = state.draft;
  return '<div class="project-title"><div><h1>ไฟล์โปรเจกต์</h1><p>จัดการไฟล์อ้างอิง ภาพ วิดีโอ ฟอนต์ และเสียงของ ' + esc(p.title) + '</p></div></div>' +
    '<section class="drop-area" id="drop-area">' + icon('upload') + '<strong>ลากไฟล์มาที่นี่</strong><span class="context-line">สูงสุด 120 MB ต่อไฟล์</span>' +
    button('upload','เลือกไฟล์','plus',{variant:'primary',disabled:isBusy()}) + '<input type="file" id="uploads" multiple hidden></section>' +
    '<section class="content-card"><div class="panel-head"><h2>ไฟล์ที่อัปโหลด</h2><span class="panel-meta">' + p.assets.length + ' ไฟล์</span></div>' +
    (p.assets.length ? '<ul class="list">' + p.assets.map(a => '<li>' + icon(a.type.startsWith('audio/') ? 'music' : 'file') + '<div class="item-info"><strong>' +
      esc(a.name) + '</strong><small>' + prettySize(a.size) + '</small></div><a class="icon-button" aria-label="ดาวน์โหลด ' + esc(a.name) +
      '" title="ดาวน์โหลดไฟล์" href="' + projectURL() + '/assets/' + esc(a.id) + '">' + icon('download') + '</a><button class="icon-button" data-action="delete-asset" data-value="' +
      esc(a.id) + '" aria-label="นำไฟล์ออก" title="นำไฟล์ออก"' + noEdit() + '>' + icon('close') + '</button></li>').join('') + '</ul>' :
      '<p class="empty">ยังไม่มีไฟล์อัปโหลด</p>') + '</section>';
}

function jobBox(job) {
  if (!job) return '<p class="empty">ยังไม่มีงานสำหรับโปรเจกต์นี้</p>';
  const running = job.status === 'running';
  return '<div class="job-display"><div class="actions"><span class="badge ' + (job.status === 'failed' ? 'off' : '') + '">' + statuses[job.status] +
    '</span><span class="context-line">' + (running ? stages[job.stage] || '' : kinds[job.kind]) + '</span>' +
    (running ? button('cancel', 'ยกเลิกงาน', 'close', { variant: 'subtle', disabled: job.stage === 'canceling' }) : '') +
    '</div><progress aria-label="ความคืบหน้า" value="' + Math.min(100, job.progress) + '" max="100"></progress>' +
    (job.error ? '<p class="help-error">' + esc(job.error) + '</p>' : '') +
    '<pre class="job-log" aria-label="บันทึกงาน">' + esc(job.log?.join('\n') || 'กำลังเริ่มงาน') + '</pre></div>';
}

function jobs() {
  const p = state.saved, c = state.connection;
  const models = c.models || [];
  return '<div class="project-title"><div><h1>คิวงาน</h1><p>' + esc(p.title) + '</p></div>' +
    button('connection','ตรวจการเชื่อมต่อ','refresh',{variant:'subtle'}) + '</div><section class="content-card"><div class="panel-head"><h2>สถานะ Codex</h2><span class="badge' +
    (c.account ? '' : ' off') + '">' + (c.account ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ') + '</span></div><div class="job-display"><p class="context-line">' +
    esc(c.version || 'ติดตั้ง Codex CLI และเพิ่มใน PATH') + (c.cli && !c.account ? ' · รัน codex login ในเทอร์มินัล' : '') +
    ' &nbsp;·&nbsp; ' + (c.renderer ? 'พบ FFmpeg และ FFprobe' : 'ต้องติดตั้ง FFmpeg และ FFprobe') + '</p>' +
    (c.forcedModel ? '<p class="context-line">รุ่น Codex ' + esc(c.model) + '</p>' : models.length ? '<div class="model-setting">' + field('รุ่น Codex', select('model', [['', c.model ? 'อัตโนมัติ · ' + c.model : 'อัตโนมัติ'],
      ...models.map(model => [model.id, model.name])], state.draft.model || '')) + '</div>' : '') + '</div></section>' +
    '<section class="content-card"><div class="panel-head"><h2>งานล่าสุด</h2></div><div id="job-current">' + jobBox(p.job) + '</div></section>' +
    (p.history.length ? '<section class="content-card"><div class="panel-head"><h2>ประวัติงาน</h2></div><ul class="list">' + p.history.map(job =>
      '<li>' + icon(job.kind === 'render' ? 'film' : 'code') + '<div class="item-info"><strong>' + kinds[job.kind] + '</strong><small>' +
      esc(new Date(job.startedAt).toLocaleString('th-TH')) + '</small></div><span class="badge plain">' + statuses[job.status] + '</span></li>').join('') + '</ul></section>' : '');
}

function taskNotice() {
  const job = state.saved.job;
  if (!job) return '';
  if (job.status === 'running') return '<section class="content-card" aria-live="polite"><div class="panel-head"><h2>' + kinds[job.kind] + '</h2>' +
    button('open-jobs','ดูงาน','list',{variant:'subtle'}) + '</div><div id="job-current">' + jobBox(job) + '</div></section>';
  if (job.status === 'failed') return '<section class="content-card"><div class="panel-head"><h2 class="help-error">งานล่าสุดไม่สำเร็จ</h2>' +
    button('open-jobs','ดูรายละเอียด','list',{variant:'subtle'}) + '</div></section>';
  if (state.saved.output?.captions) return '<div class="actions" style="margin-top: 12px"><a class="button subtle" href="' +
    projectURL() + '/export/captions.srt?download">' + icon('download') + ' ดาวน์โหลดคำบรรยาย</a></div>';
  return '';
}

function render() {
  if (!state.draft) return;
  let page;
  if (state.view === 'studio') page = titleBlock() + '<div class="editor"><div class="editor-left">' + viewer() + timeline() + '</div>' + inspector() + '</div>' + taskNotice() + gallery();
  if (state.view === 'library') page = library();
  if (state.view === 'assets') page = assets();
  if (state.view === 'jobs') page = jobs();
  app.innerHTML = '<div class="shell">' + sidebar() + header() + '<main id="main">' + page + '</main></div>';
  app.setAttribute('aria-busy', 'false');
  const video = document.querySelector('#preview-video');
  if (video) {
    if (state.time) video.addEventListener('loadedmetadata', () => { video.currentTime = Math.min(state.time, video.duration || 0); }, { once: true });
    video.addEventListener('timeupdate', () => {
      state.time = video.currentTime;
      document.querySelector('#time-now').textContent = clock(state.time);
    });
    const update = () => { const play = document.querySelector('.monitor-play'); if (play) play.hidden = !video.paused; };
    video.addEventListener('play', update);
    video.addEventListener('pause', update);
    video.addEventListener('ended', update);
  }
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

function modal(title, content, type = '') {
  dialog.querySelector('video')?.pause();
  dialog.className = type;
  dialog.innerHTML = '<div class="panel-head"><h2 id="dialog-title">' + esc(title) + '</h2>' +
    iconButton('close-dialog', 'ปิด', 'close') + '</div><div class="dialog-body">' + content + '</div>';
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('[autofocus],button')?.focus();
}

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  dialog.querySelector('video')?.pause();
  dialog.innerHTML = '';
});

async function save(showNotice = false) {
  if (!state.dirty || state.working) return;
  state.working = true;
  try {
    const updated = await api(projectURL(), { method: 'PUT', data: state.draft });
    applyProject(updated, true);
    if (showNotice) notify('บันทึกโปรเจกต์แล้ว');
  } finally {
    state.working = false;
    render();
  }
}

async function jump(id) {
  if (state.working) return;
  if (id === state.draft.id) { closeDialog(); return; }
  await save();
  const p = await api('/api/projects/' + id);
  applyProject(p, true);
  state.view = 'studio';
  state.inspector = 'project';
  state.time = 0;
  closeDialog();
  render();
}

async function create(title) {
  if (state.working) throw new Error('รอให้ Studio บันทึกไฟล์เสร็จ');
  await save();
  const p = await api('/api/projects', { method: 'POST', data: { title } });
  applyProject(p, true);
  state.view = 'studio';
  state.inspector = 'brief';
  state.time = 0;
  closeDialog();
  render();
  document.querySelector('[data-field="brief"]')?.focus();
  notify('สร้างโปรเจกต์แล้ว');
}

function selectShot(id, openInspector = true) {
  const index = state.draft.shots.findIndex(s => s.id === id);
  if (index < 0) return;
  state.selected = id;
  state.time = state.draft.shots.slice(0, index).reduce((n,s) => n + Number(s.seconds || 0), 0);
  if (openInspector) state.inspector = 'shot';
  render();
}

function moveShot(distance) {
  const shots = state.draft.shots;
  const i = shots.findIndex(s => s.id === state.selected);
  const j = i + distance;
  if (i < 0 || j < 0 || j >= shots.length) return;
  [shots[i], shots[j]] = [shots[j], shots[i]];
  markDirty();
  selectShot(shots[j].id);
}

function addShot() {
  const shots = state.draft.shots;
  if (shots.length === 48) return notify('ใส่ช็อตได้สูงสุด 48 ช็อต', true);
  const id = crypto.randomUUID();
  shots.push({ id, title: 'ช็อต ' + (shots.length + 1), seconds: 5, visual: '', voice: '' });
  markDirty();
  selectShot(id);
  document.querySelector('[data-shot="title"]')?.select();
}

function openPreview() {
  const output = state.saved.output;
  const s = style();
  const file = output ? projectURL() + '/export/film.mp4?v=' + output.job : s?.demo;
  if (!file) return;
  modal(output ? state.saved.title : 'ตัวอย่างสไตล์ ' + s.name, '<video controls autoplay playsinline src="' + esc(file) +
    '"' + (output?.captions ? '>' : '></video>') +
    (output?.captions ? '<track kind="subtitles" label="' + esc(state.draft.language) + '" src="' + projectURL() + '/export/captions.vtt?v=' + output.job + '" default></video>' : '') +
    (!output ? '<p class="context-line">วิดีโออ้างอิงจากคลัง Lemo-Opuscar</p>' : ''), 'preview-dialog');
}

function play() {
  const video = document.querySelector('#preview-video');
  if (!video) return openPreview();
  if (video.paused) return video.play();
  video.pause();
}

function startDialog(kind) {
  if (isBusy()) return;
  const s = style();
  const needsSource = kind === 'source' || (kind === 'render' && (state.dirty || state.saved.source?.revision !== state.saved.revision));
  if ((kind === 'plan' || needsSource) && !state.connection.account) {
    return modal('เชื่อมต่อ Codex', '<p>รัน <code>codex login</code> ในเทอร์มินัล แล้วตรวจการเชื่อมต่ออีกครั้ง</p><div class="actions">' +
      button('connection','ตรวจการเชื่อมต่อ','refresh',{variant:'primary'}) + '</div>');
  }
  const usesImages = needsSource && s?.needs.includes('image-generation');
  const hint = kind === 'plan'
    ? 'Codex จะใช้บรีฟเพื่อเขียนทรีตเมนต์และสตอรีบอร์ด' + (state.draft.shots.length ? ' แล้วแทนที่ ' + state.draft.shots.length + ' ช็อตในโปรเจกต์นี้' : '')
    : kind === 'source'
      ? 'Codex จะสร้างซอร์สสำหรับช็อตและสไตล์ที่เลือก'
      : (needsSource ? 'Codex จะสร้างซอร์ส แล้ว Lemo-Opuscar จะเรนเดอร์ MP4' : 'Lemo-Opuscar จะเรนเดอร์ MP4 จากซอร์สที่บันทึกไว้');
  modal(kinds[kind], '<form data-form="job" data-kind="' + kind + '"><div class="dialog-body" style="padding:0"><p>' + esc(hint) +
    '</p>' + (kind === 'render' ? '<p class="context-line">' + esc(state.draft.ratio) + ' · ' + state.draft.fps + ' fps · ' +
      esc(Number(total().toFixed(2))) + ' วินาที</p>' : '') + (usesImages
      ? '<label class="check"><input type="checkbox" name="allowImage"> อนุญาตให้ Codex ส่งพรอมต์สร้างภาพสำหรับงานนี้</label><p class="context-line">หากใช้ภาพที่อัปโหลด ให้เว้นตัวเลือกนี้</p>'
      : '') + '<p class="help-error" id="dialog-error" hidden></p><div class="actions">' +
    button('close-dialog','กลับ','', {variant:'subtle'}) + '<button type="submit" class="button primary">' + icon(kind === 'render' ? 'film' : 'spark') +
    esc(kinds[kind]) + '</button></div></div></form>');
}

async function launchJob(kind, allowImage) {
  await save();
  const queued = await api(projectURL() + '/jobs', { method: 'POST', data: { kind, allowImage } });
  state.saved.job = queued;
  state.draft.job = queued;
  if (kind === 'plan') { state.view = 'studio'; state.inspector = 'shot'; }
  else state.view = 'jobs';
  closeDialog();
  render();
  notify('ส่งงานแล้ว');
}

async function uploadFiles(fileList) {
  if (isBusy() || !fileList.length) return;
  await save();
  state.working = true;
  render();
  try {
    for (const file of fileList) {
      const p = await api(projectURL() + '/assets', { method: 'POST', file });
      applyProject(p, true);
    }
    notify('อัปโหลด ' + fileList.length + ' ไฟล์แล้ว');
  } finally {
    state.working = false;
    render();
  }
}

function redrawLibrary() {
  const rows = document.querySelector('#library-results');
  if (rows) rows.innerHTML = galleryResults();
  const count = document.querySelector('#gallery-count');
  if (count) count.textContent = filtered().length + ' สไตล์';
}

async function action(name, value) {
  if (name === 'navigate' || ['open-assets','open-jobs','back','browse'].includes(name)) {
    state.view = { 'open-assets':'assets', 'open-jobs':'jobs', back:'studio', browse:'library' }[name] || value;
    render();
    window.scrollTo(0,0);
  } else if (name === 'tab') {
    state.inspector = value;
    render();
    document.querySelector('.inspector-tabs [aria-pressed="true"]')?.focus();
  } else if (name === 'save') {
    await save(true);
  } else if (name === 'new') {
    modal('สร้างโปรเจกต์', '<form data-form="project"><div class="dialog-body" style="padding:0">' +
      '<label class="field">ชื่อโปรเจกต์<input type="text" name="title" maxlength="100" placeholder="เช่น แสงหลังฝน" autofocus></label>' +
      '<p class="help-error" id="dialog-error" hidden></p><div class="actions"><button type="submit" class="button primary">' +
      icon('plus') + 'สร้างโปรเจกต์</button></div></div></form>');
  } else if (name === 'projects') {
    modal('โปรเจกต์ของฉัน', '<ul class="list">' + state.projects.map(p => '<li><button class="project-button" data-action="switch" data-value="' +
      esc(p.id) + '"' + (p.id === state.draft.id ? ' aria-current="true"' : '') + '><span class="project-swatch"></span><span>' + esc(p.title) +
      '</span></button></li>').join('') + '</ul>' + button('new','สร้างโปรเจกต์','plus'));
  } else if (name === 'switch') {
    await jump(value);
  } else if (name === 'select-style') {
    if (isBusy()) return;
    const s = state.styles.find(row => row.key === value);
    if (!s) return;
    if (state.draft.style !== value) { state.draft.style = value; markDirty(); }
    state.view = 'studio';
    state.inspector = 'project';
    render();
    window.scrollTo(0,0);
    notify('เลือก ' + s.name + ' แล้ว');
  } else if (name === 'shot') {
    selectShot(value);
  } else if (name === 'add-shot' && !isBusy()) {
    addShot();
  } else if (name === 'shot-up' && !isBusy()) {
    moveShot(-1);
  } else if (name === 'shot-down' && !isBusy()) {
    moveShot(1);
  } else if (name === 'remove-shot' && !isBusy()) {
    const index = state.draft.shots.findIndex(s => s.id === state.selected);
    if (index >= 0) state.draft.shots.splice(index, 1);
    state.selected = '';
    markDirty();
    selectShot(state.draft.shots[Math.max(0,index - 1)]?.id);
    render();
  } else if (name === 'play') {
    await play();
  } else if (name === 'fullscreen') {
    openPreview();
  } else if (name === 'previous' || name === 'next') {
    const i = state.draft.shots.findIndex(s => s.id === state.selected);
    const target = state.draft.shots[i + (name === 'previous' ? -1 : 1)];
    if (target) selectShot(target.id, false);
  } else if (['plan','source','render'].includes(name)) {
    startDialog(name);
  } else if (name === 'close-dialog') {
    closeDialog();
  } else if (name === 'upload') {
    document.querySelector('#uploads')?.click();
  } else if (name === 'delete-asset' && !isBusy()) {
    const asset = state.draft.assets.find(a => a.id === value);
    if (!asset) return;
    modal('นำไฟล์ออก', '<p>' + esc(asset.name) + ' จะออกจากรายการไฟล์ของโปรเจกต์</p><div class="actions">' +
      button('close-dialog','กลับ','',{variant:'subtle'}) + '<button class="button danger" data-action="confirm-delete" data-value="' + esc(asset.id) + '">นำไฟล์ออก</button></div>');
  } else if (name === 'confirm-delete' && !isBusy()) {
    await save();
    const p = await api(projectURL() + '/assets/' + value, { method: 'DELETE' });
    applyProject(p, true);
    closeDialog();
    render();
    notify('นำไฟล์ออกแล้ว');
  } else if (name === 'connection') {
    state.connection = await api('/api/connection');
    closeDialog();
    render();
    notify(state.connection.account ? 'Codex เชื่อมต่อแล้ว' : 'Codex ยังไม่เชื่อมต่อ', !state.connection.account);
  } else if (name === 'cancel') {
    const job = await api(projectURL() + '/jobs/active', { method:'DELETE' });
    state.saved.job = job;
    render();
  }
}

document.addEventListener('click', e => {
  const target = e.target.closest('[data-action]');
  if (!target || target.disabled) return;
  action(target.dataset.action, target.dataset.value).catch(error => notify(error.message, true));
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  const data = new FormData(form);
  try {
    if (form.dataset.form === 'project') await create(data.get('title'));
    if (form.dataset.form === 'job') await launchJob(form.dataset.kind, data.has('allowImage'));
  } catch (e) {
    const error = form.querySelector('#dialog-error');
    if (error) { error.textContent = e.message; error.hidden = false; }
    submit.disabled = false;
  }
});

document.addEventListener('input', e => {
  const field = e.target;
  if (field.id === 'search') { state.query = field.value; redrawLibrary(); return; }
  if (!state.draft || isBusy()) return;
  const key = field.dataset.field || field.dataset.shot;
  if (!key) return;
  const target = field.dataset.shot ? currentShot() : state.draft;
  if (!target) return;
  const value = field.type === 'checkbox' ? field.checked : (['duration','fps','seconds'].includes(key) ? Number(field.value) : field.value);
  if (target[key] === value) return;
  target[key] = value;
  markDirty();
  if (field.dataset.shot === 'seconds' || field.dataset.shot === 'title') {
    const panel = document.querySelector('.timeline');
    if (panel) panel.outerHTML = timeline();
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'category') { state.category = e.target.value; redrawLibrary(); }
  if (e.target.id === 'uploads') uploadFiles(Array.from(e.target.files)).catch(err => notify(err.message, true));
});

document.addEventListener('dragover', e => {
  const target = e.target.closest('#drop-area');
  if (!target || isBusy()) return;
  e.preventDefault();
  target.classList.add('drag');
});
document.addEventListener('dragleave', e => {
  const target = e.target.closest('#drop-area');
  if (target && !target.contains(e.relatedTarget)) target.classList.remove('drag');
});
document.addEventListener('drop', e => {
  const target = e.target.closest('#drop-area');
  if (!target) return;
  e.preventDefault();
  target.classList.remove('drag');
  uploadFiles(Array.from(e.dataTransfer.files)).catch(err => notify(err.message, true));
});

document.addEventListener('error', e => {
  if (e.target.matches?.('.style-thumb img,.monitor img,.style-picker img')) {
    e.target.hidden = true;
    e.target.parentElement.classList.add('poster-missing');
  }
}, true);

window.addEventListener('beforeunload', e => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

let polling = false;
setInterval(async () => {
  if (polling || state.saved?.job?.status !== 'running') return;
  const id = state.saved.id;
  const old = state.saved.job;
  polling = true;
  try {
    const p = await api('/api/projects/' + id);
    if (state.saved.id !== id) return;
    applyProject(p, true);
    if (p.job.status !== 'running') {
      if (old.kind === 'plan' && p.job.status === 'completed') state.inspector = 'shot';
      if (old.kind === 'render' && p.job.status === 'completed') { state.view = 'studio'; state.time = 0; }
      render();
      notify(statuses[p.job.status], p.job.status === 'failed');
    } else {
      const panel = document.querySelector('#job-current');
      if (panel) panel.innerHTML = jobBox(p.job);
    }
  } catch (e) {
    if (state.saved.id === id && !document.hidden) notify(e.message, true);
  } finally {
    polling = false;
  }
}, 1450);

try {
  const data = await api('/api/bootstrap');
  state.projects = data.projects;
  state.styles = data.styles;
  state.connection = data.connection;
  const id = localStorage.getItem('lemo-studio-project');
  applyProject(data.projects.find(p => p.id === id) || data.projects[0], true);
  render();
} catch (e) {
  app.innerHTML = '<div class="loading"><div><h1>เปิด Studio ไม่สำเร็จ</h1><p>' + esc(e.message) + '</p><p><a href="/">โหลดอีกครั้ง</a></p></div></div>';
  app.setAttribute('aria-busy','false');
}
