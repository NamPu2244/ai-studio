import { copyFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { styleFolder } from '../store.mjs';

export async function stageArtReference(style, sourceDir) {
  const artDir = path.join(sourceDir, 'art');
  await mkdir(artDir, { recursive: true });
  const reference = style.referenceLocked ? 'approved-line-reference.png' : 'styleframe.jpg';
  const staged = style.referenceLocked ? 'style_reference.png' : 'style_reference.jpg';
  await copyFile(path.join(styleFolder(style), reference), path.join(artDir, staged));
  for (const [index, relative] of (style.referenceFiles || []).entries()) {
    await copyFile(
      path.join(styleFolder(style), relative),
      path.join(artDir, `source_reference_${String(index + 1).padStart(2, '0')}.png`),
    );
  }
}

const GENERATED_ART = /^(?!source_reference_|style_reference\.)[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i;

// A failed cutout run (image quota, timeout) keeps whatever the generator already saved. Resuming copies those
// files forward, newest run first and never over a file already present, so finished images are not paid for twice.
export async function carryOverArt(runsDir, currentJobId, sourceDir) {
  const artDir = path.join(sourceDir, 'art');
  await mkdir(artDir, { recursive: true });
  const runs = (await readdir(runsDir, { withFileTypes: true }).catch(() => []))
    .filter(entry => entry.isDirectory() && entry.name !== currentJobId);
  const dated = await Promise.all(runs.map(async entry => ({
    name: entry.name,
    time: (await stat(path.join(runsDir, entry.name)).catch(() => null))?.mtimeMs || 0,
  })));
  const copied = [];
  for (const { name } of dated.sort((a, b) => b.time - a.time)) {
    const previousArt = path.join(runsDir, name, 'source', 'art');
    for (const file of await readdir(previousArt).catch(() => [])) {
      if (!GENERATED_ART.test(file)) continue;
      const from = path.join(previousArt, file);
      const to = path.join(artDir, file);
      const info = await stat(from).catch(() => null);
      if (!info?.isFile() || info.size < 1000 || await stat(to).catch(() => null)) continue;
      await copyFile(from, to);
      copied.push(file);
    }
  }
  return copied.sort();
}

export function cutoutGenerationFailure(reply) {
  const message = String(reply || '');
  if (!/(?:image.generator|เครื่องมือสร้างภาพ)/i.test(message) ||
      !/(?:HTTP\s*429|RESOURCE_EXHAUSTED|โควต้า.{0,30}หมด|quota.{0,30}exhausted)/i.test(message)) return '';
  const reset = message.match(/(?:รีเซ็ตในอีกประมาณ|reset(?:s)? in)\s*([^\n.]{1,50})/i)?.[1]?.trim();
  return `โควต้า Image Generator หมดชั่วคราว${reset ? ` (คาดว่ารีเซ็ตในอีก ${reset})` : ''} — ยังไม่มีวิดีโอภาพใหม่ กด “ทำต่อจากจุดที่ค้าง” หลังโควต้ารีเซ็ตเพื่อใช้เสียงเดิมและสร้างภาพใหม่`;
}

export async function checkCutoutArt(sourceDir, shotCount) {
  const manifestPath = path.join(sourceDir, 'art', 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    throw new Error('สไตล์นี้ต้องใช้ภาพวาดแยกชั้น: ไม่พบ art/manifest.json');
  }
  if (!Array.isArray(manifest.shots) || manifest.shots.length !== shotCount) {
    throw new Error(`ภาพวาดแยกชั้นไม่ครบ ${shotCount} ช็อต`);
  }
  for (const [index, shot] of manifest.shots.entries()) {
    const files = [shot?.plate, ...(Array.isArray(shot?.actors) ? shot.actors : [])];
    if (files.length < 2) throw new Error(`ช็อต ${index + 1} ต้องมีภาพฉากและภาพตัวละครแยกกัน`);
    for (const rel of files) {
      if (typeof rel !== 'string' || !/^\.\/art\/[a-z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(rel)) {
        throw new Error(`ชื่อไฟล์ภาพช็อต ${index + 1} ไม่ถูกต้อง`);
      }
      const info = await stat(path.join(sourceDir, rel)).catch(() => null);
      if (!info?.isFile() || info.size < 1000) throw new Error(`ไม่พบภาพวาด ${rel}`);
    }
  }
  const indexHtml = await readFile(path.join(sourceDir, 'index.html'), 'utf8');
  if (!indexHtml.includes('./art/manifest.json') || !indexHtml.includes('drawImage')) {
    throw new Error('ตัวเรนเดอร์ยังไม่โหลดภาพวาดแยกชั้นจาก art/manifest.json');
  }
  const sourceFiles = (await readdir(sourceDir)).filter(name => /\.(html|js|mjs|css)$/i.test(name));
  for (const name of sourceFiles) {
    const code = await readFile(path.join(sourceDir, name), 'utf8');
    if (/\b(?:ctx|context|canvasContext|g|c)\.filter\s*=|\bstyle\.filter\s*=|\bfilter\s*:\s*(?!none\b)/i.test(code)) {
      throw new Error(`สไตล์นี้ไม่ใช้ฟิลเตอร์ทับลายเส้นหรือทั้งเฟรม: ${name}`);
    }
  }
}
