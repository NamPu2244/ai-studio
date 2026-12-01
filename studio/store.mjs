import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const slug = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const ratios = {
  '16:9': { hd: '1280x720', fhd: '1920x1080' },
  '9:16': { hd: '720x1280', fhd: '1080x1920' },
  '1:1': { hd: '720x720', fhd: '1080x1080' },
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
export const seconds = p => p.shots.length ? Math.round(p.shots.reduce((sum, shot) => sum + shot.seconds, 0) * 100) / 100 : p.duration;
export const styleFolder = style => path.join(root, style.personal ? 'my-styles' : 'styles', style.slug);
const featured = ['neon-tubes', 'watercolor', 'impasto', 'satellite-briefing', 'manga-panels', 'risograph', 'dark-keynote'];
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
        poster: hasPoster ? '/posters/' + key : personal ? '' : fallbackRepo + d.name + '/poster.jpg',
        demo: personal ? '' : 'https://lemomo-ai.github.io/lemo-opuscar-films/' + d.name + '.mp4',
        featured: featured.includes(d.name) ? featured.indexOf(d.name) : 99,
      });
    }));
  }
  return rows.sort((a, b) => a.featured - b.featured || Number(a.number) - Number(b.number) || a.name.localeCompare(b.name));
}

export const findStyle = (styles, key) => styles.find(s => s.key === key);

function fresh(id, title) {
  return {
    id, title, brief: '', treatment: '', style: 'neon-tubes', duration: 30, ratio: '16:9', quality: 'fhd',
    fps: 24, language: 'ไทย', model: '', captions: true, narration: '', music: '', shots: [],
    assets: [], history: [], source: null, output: null, revision: 0, updatedAt: new Date().toISOString(),
  };
}

async function insertProject(project) {
  const dir = projectDir(project.id);
  await mkdir(dir);
  await mkdir(path.join(dir, 'assets'));
  await mkdir(path.join(dir, 'runs'));
  await atomicJson(path.join(dir, 'studio.json'), project);
  return project;
}

export async function createProject(title) {
  return insertProject(fresh(randomUUID(), text(title, 100) || 'โปรเจกต์ใหม่'));
}

export async function seed() {
  await mkdir(films, { recursive: true });
  if ((await projects()).length) return;
  const sample = fresh('after-the-rain', 'แสงหลังฝน');
  sample.brief = 'คลิปสั้นเกี่ยวกับร้านเล็กริมคลองหลังฝนหยุด ไฟนีออนสว่างทีละดวง ปิดด้วยภาพสะท้อนที่ไหลตามผิวน้ำ';
  sample.shots = [
    { id: randomUUID(), title: 'ตรอกหลังฝน', seconds: 7, visual: 'มองจากปากตรอก แสงสีฟ้าเริ่มสะท้อนบนพื้นเปียก', voice: '' },
    { id: randomUUID(), title: 'ไฟดวงแรก', seconds: 8, visual: 'ไฟหน้าร้านติดขึ้น เส้นนีออนค่อย ๆ วาดขอบประตู', voice: '' },
    { id: randomUUID(), title: 'เงาบนผิวน้ำ', seconds: 9, visual: 'ตามเงาของไฟลงไปถึงผิวน้ำ ลมหอบให้แสงแตกเป็นเส้น', voice: '' },
    { id: randomUUID(), title: 'แสงที่ยังอยู่', seconds: 6, visual: 'กลับมามองร้านจากอีกฝั่งคลอง หยุดภาพที่หน้าต่างบานเดียว', voice: '' },
  ];
  await insertProject(sample);
}

export async function readProject(id) {
  if (!slug.test(id)) throw problem(404, 'ไม่พบโปรเจกต์');
  try {
    const dir = projectDir(id);
    if (!(await lstat(dir)).isDirectory() || !(await lstat(path.join(dir, 'studio.json'))).isFile()) throw problem(404, 'ไม่พบโปรเจกต์');
    return await json(path.join(dir, 'studio.json'));
  } catch (e) {
    if (e.code === 'ENOENT') throw problem(404, 'ไม่พบโปรเจกต์');
    throw e;
  }
}

export async function projects() {
  const dirs = await readdir(films, { withFileTypes: true });
  const records = await Promise.all(dirs.filter(d => d.isDirectory() && d.name.startsWith('studio-')).map(async d => {
    try { return await readProject(d.name.slice(7)); }
    catch (e) { if (e.status === 404) return null; throw e; }
  }));
  return records.filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function persist(p) {
  return atomicJson(path.join(projectDir(p.id), 'studio.json'), p);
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
    return {
      id: slug.test(s.id || '') ? s.id : randomUUID(), title: text(s.title, 100) || 'ช็อต',
      seconds: Math.round(length * 100) / 100, visual: text(s.visual, 1500), voice: text(s.voice, 900),
    };
  });
  if (new Set(shots.map(s => s.id)).size !== shots.length) throw problem(400, 'รหัสช็อตซ้ำ');
  if (seconds({ shots }) > 600) throw problem(400, 'ความยาวรวมต้องไม่เกิน 10 นาที');
  return shots;
}

export function updateProject(project, input, styles) {
  if (input.revision !== project.revision) throw problem(409, 'โปรเจกต์มีการเปลี่ยนแปลง เปิดใหม่ก่อนบันทึก');
  const { ratio, quality, style, fps } = input;
  const duration = Number(input.duration);
  const model = text(input.model, 100);
  if (!findStyle(styles, style) || !Object.hasOwn(ratios, ratio) || !Object.hasOwn(ratios[ratio], quality) ||
      ![24, 25, 30, 60].includes(fps) || !Number.isFinite(duration) || duration < 1 || duration > 600) {
    throw problem(400, 'ตรวจสไตล์ สัดส่วน เฟรมเรต และความยาวของโปรเจกต์');
  }
  const newFields = {
    title: text(input.title, 100) || 'โปรเจกต์ใหม่', brief: text(input.brief, 10000),
    treatment: text(input.treatment, 16000), style, ratio, quality, fps,
    duration: Math.round(duration * 100) / 100, language: text(input.language, 50) || 'ไทย',
    model: /^[a-z0-9][a-z0-9._-]{0,99}$/i.test(model) ? model : '',
    captions: Boolean(input.captions), shots: cleanShots(input.shots),
  };
  for (const role of ['narration', 'music']) {
    newFields[role] = project.assets.some(a => a.id === input[role] && a.type.startsWith('audio/')) ? input[role] : '';
  }
  if (Object.entries(newFields).every(([key, value]) => JSON.stringify(project[key]) === JSON.stringify(value))) return project;
  return { ...project, ...newFields, revision: project.revision + 1, updatedAt: new Date().toISOString() };
}

export function shotCaptions(shots) {
  const stamp = value => new Date(Math.round(value * 1000)).toISOString().slice(11, 23).replace('.', ',');
  let start = 0, index = 0;
  const cues = [];
  for (const shot of shots) {
    const end = start + shot.seconds;
    if (shot.voice) cues.push([++index, stamp(start) + ' --> ' + stamp(end), shot.voice].join('\n'));
    start = end;
  }
  return cues.join('\n\n') + (cues.length ? '\n' : '');
}
