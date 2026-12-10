/**
 * Compact Style Digest Extractor for Lemo Studio.
 * Parses structured 11-section styles/<slug>/STYLE.md files (14-30 KB each) into
 * compact, high-signal visual digests (~800 B for planners, ~2.6 KB for visual builders),
 * eliminating redundant `read_file STYLE.md` tool round-trips and saving 75-90% style tokens.
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { styleFolder } from './store.mjs';

const digestCache = new Map();
const engineDigestCache = new Map();

export function parseJsExports(code, maxItems = 24) {
  const src = String(code || '').replace(/\r\n/g, '\n');
  const sigs = [];
  const seen = new Set();
  const add = s => {
    const clean = s.replace(/\s+/g, ' ').trim();
    if (!clean || seen.has(clean) || sigs.length >= maxItems) return;
    seen.add(clean);
    sigs.push(clean);
  };
  // export [async] function name(params)
  for (const m of src.matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]{0,120})\)/gm)) {
    add(`${m[1]}(${m[2].trim()})`);
  }
  // export class Name
  for (const m of src.matchAll(/^export\s+class\s+([A-Za-z_$][\w$]*)/gm)) {
    add(`class ${m[1]}`);
  }
  // export const/let name = (params) =>  OR  export const NAME = ...
  for (const m of src.matchAll(/^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(\([^)]{0,100}\)\s*=>|[A-Za-z_$][\w$]*\s*=>)?/gm)) {
    if (m[2]) add(`${m[1]}${m[2].replace(/\s*=>\s*$/, '')}`);
    else add(m[1]);
  }
  // export { a, b, c }
  for (const m of src.matchAll(/^export\s*\{([^}]{1,240})\}/gm)) {
    for (const part of m[1].split(',')) {
      const nm = part.trim().split(/\s+as\s+/i).pop()?.trim();
      if (nm && /^[A-Za-z_$][\w$]*$/.test(nm)) add(nm);
    }
  }
  return sigs;
}

export async function extractEngineApiDigest(sourceDir, relFiles = [], { skipFiles = [], cacheNamespace = '' } = {}) {
  const skipSet = new Set(skipFiles);
  const jsFiles = (relFiles || []).filter(f => /\.(js|mjs)$/i.test(f) && !skipSet.has(path.basename(f)));
  if (!jsFiles.length) return '';
  const targetFiles = jsFiles.slice(0, 10);
  const stamps = await Promise.all(targetFiles.map(async rel => {
    const full = path.join(sourceDir, rel.replace(/^\.\//, ''));
    const st = await stat(full).catch(() => null);
    return st?.isFile() ? `${rel}@${Math.round(st.mtimeMs)}:${st.size}` : `${rel}@missing`;
  }));
  const ns = String(cacheNamespace || '').trim();
  const cacheKey = `${ns || sourceDir}:${stamps.join(',')}`;
  if (engineDigestCache.has(cacheKey)) return engineDigestCache.get(cacheKey);
  const lines = [];
  for (const rel of targetFiles) {
    const full = path.join(sourceDir, rel.replace(/^\.\//, ''));
    const code = await readFile(full, 'utf8').catch(() => '');
    if (!code) continue;
    const sigs = parseJsExports(code, 18);
    if (sigs.length) {
      lines.push(`- ${rel}: ${sigs.join(', ')}`);
    }
  }
  const digest = lines.join('\n').slice(0, 1800);
  if (digest) {
    if (engineDigestCache.size >= 100) {
      const oldest = engineDigestCache.keys().next().value;
      if (oldest !== undefined) engineDigestCache.delete(oldest);
    }
    engineDigestCache.set(cacheKey, digest);
  }
  return digest;
}

function cleanParagraphs(raw, maxChars) {
  const lines = String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('<!--') && !/^!\[/.test(l));
  const out = [];
  let len = 0;
  for (const line of lines) {
    const compact = line.replace(/\s+/g, ' ');
    if (len + compact.length > maxChars) {
      if (!out.length) out.push(compact.slice(0, maxChars).trim() + '…');
      break;
    }
    out.push(compact);
    len += compact.length + 1;
  }
  return out.join(' ');
}

function parseSections(md) {
  const sections = new Map();
  const parts = String(md || '').split(/\n(?=##\s+)/);
  for (const part of parts) {
    const m = part.match(/^##\s+([^\n]+)\n([\s\S]*)$/);
    if (!m) continue;
    const heading = m[1].trim();
    const numMatch = heading.match(/^(\d+)\./);
    const key = numMatch ? numMatch[1] : heading.toLowerCase();
    sections.set(key, { heading, body: m[2] || '' });
  }
  return sections;
}

export function extractStyleDigest(md, mode = 'plan') {
  if (!md || !md.trim()) return '';
  const sections = parseSections(md);
  if (!sections.size) {
    return cleanParagraphs(md, mode === 'visual' ? 2400 : 900);
  }
  const spec = mode === 'visual'
    ? [
        ['1', 'Essence', 420],
        ['2', 'Materials', 420],
        ['3', 'Color', 380],
        ['4', 'Type', 260],
        ['5', 'Motion', 320],
        ['6', 'Camera', 320],
        ['8', 'NativeMoves', 360],
        ['9', 'Pitfalls', 320],
      ]
    : [
        ['1', 'Essence', 300],
        ['5', 'Motion', 180],
        ['6', 'Camera', 200],
        ['8', 'NativeMoves', 220],
        ['9', 'Pitfalls', 160],
      ];

  const blocks = [];
  for (const [secKey, label, limit] of spec) {
    const sec = sections.get(secKey);
    if (!sec) continue;
    const text = cleanParagraphs(sec.body, limit);
    if (text) blocks.push(`${label}: ${text}`);
  }
  if (!blocks.length) {
    return cleanParagraphs(md, mode === 'visual' ? 2400 : 900);
  }
  return blocks.join('\n');
}

export async function getStyleDigest(style, mode = 'plan') {
  if (!style) return { digest: '', rawMd: '' };
  const stylePath = path.join(styleFolder(style), 'STYLE.md');
  const cacheKey = `${stylePath}:${mode}`;
  if (digestCache.has(cacheKey)) return digestCache.get(cacheKey);
  const rawMd = await readFile(stylePath, 'utf8').catch(() => '');
  const digest = extractStyleDigest(rawMd, mode);
  const entry = { digest, rawMd };
  if (rawMd) digestCache.set(cacheKey, entry);
  return entry;
}

export function clearStyleDigestCache() {
  digestCache.clear();
  engineDigestCache.clear();
}
