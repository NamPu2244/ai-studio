/**
 * Living Cast & Character Continuity Engine for Lemo Studio Series.
 * Handles:
 *  - Rich 5-dimension character schema (identity/aliases, status/fate, visual evolution variants, faction/relationships, voiceId binding)
 *  - Smart deduplication across Thai/English names & nicknames (never recreates existing characters)
 *  - Episode-aware timeline replay (EP 2 sees alive while EP 5 sees dead in EP 4; editing EP 2 never erases EP 5 fate)
 *  - Token-smart prompt context builder (detailed active cast + compact summary for distant/dead cast)
 *  - Lock protection & 1-click Undo history snapshots
 *  - Automatic shot speaker -> character voiceId binding
 */
import { createHash, randomUUID } from 'node:crypto';

export const MAX_CHARACTERS = 60;
export const MAX_CAST_HISTORY = 12;
export const CHAR_STATUSES = new Set(['alive', 'injured', 'missing', 'dead', 'unknown']);
export const CHAR_IMPORTANCES = new Set(['main', 'supporting', 'minor']);

export const STATUS_META = {
  alive:   { label: 'ยังมีชีวิต', emoji: '🟢', tone: 'ok' },
  injured: { label: 'บาดเจ็บ', emoji: '🩹', tone: 'warn' },
  missing: { label: 'หายสาบสูญ', emoji: '❓', tone: 'warn' },
  dead:    { label: 'เสียชีวิต', emoji: '💀', tone: 'danger' },
  unknown: { label: 'ไม่ทราบชะตากรรม', emoji: '❔', tone: 'muted' },
};

const GENERIC_EXTRA_RE = /^(ชาวบ้าน|ผู้คน|ฝูงชน|คนเดินถนน|คนเดินผ่าน|ผู้ชม|นักท่องเที่ยว|เด็กน้อยทั่วไป|ทหารยามทั่วไป|พนักงานทั่วไป|ลูกน้องทั่วไป|คนขับรถทั่วไป|ตัวประกอบ|villager|crowd|bystander|passerby|extra|background|guard\s*\d+|soldier\s*\d+)(\s*\d+)?$/i;
const THAI_HONORIFIC_RE = /^(คุณ|ท่าน|นาย|นางสาว|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|พี่|น้อง|ลุง|ป้า|น้า|อา|ตา|ยาย)\s*/;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function clipText(value, max = 500) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

function posInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(999, Math.floor(n)) : fallback;
}

export function normName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\s\-_.'"`()\[\]{}·•,:;!?/\\]+/g, '')
    .trim();
}

function stripHonorific(str) {
  return normName(String(str || '').trim().replace(THAI_HONORIFIC_RE, ''));
}

export function makeCharSlug(name, aliases = [], explicitSlug = '') {
  const rawSlug = String(explicitSlug || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 48);
  if (rawSlug && SLUG_RE.test(rawSlug)) return rawSlug;

  // Prefer Latin alias or Latin portion of name for human-readable JS identifier
  const candidates = [name, ...(Array.isArray(aliases) ? aliases : [])];
  for (const cand of candidates) {
    const ascii = String(cand || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (ascii && ascii.length >= 2 && /^[a-z]/.test(ascii)) return ascii;
  }

  // Deterministic hash slug for purely Thai / non-Latin names
  const base = normName(name) || String(name || 'char');
  const h = createHash('sha1').update(base).digest('hex').slice(0, 8);
  return 'c_' + h;
}

export function cleanFate(input) {
  if (!input || typeof input !== 'object') return null;
  const ep = posInt(input.ep, 0);
  const cause = clipText(input.cause, 240);
  const location = clipText(input.location, 160);
  const how = clipText(input.how, 320);
  const source = clipText(input.source || input.killerOrSource, 120);
  if (!ep && !cause && !location && !how && !source) return null;
  return { ep, cause, location, how, source };
}

export function cleanVariants(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = new Set();
  for (const v of input.slice(0, 12)) {
    if (!v) continue;
    const label = typeof v === 'string' ? clipText(v, 80) : clipText(v.label || v.name || v.description, 80);
    const description = typeof v === 'string' ? clipText(v, 280) : clipText(v.description || v.label, 280);
    if (!label && !description) continue;
    const id = makeCharSlug(label || description, [], typeof v === 'object' ? v.id : '');
    const key = normName(label || description);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      label: label || description.slice(0, 50),
      description: description || label,
      sinceEp: posInt(typeof v === 'object' ? v.sinceEp : 0, 0),
    });
  }
  return out;
}

export function cleanRelationships(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = new Map();
  for (const r of input.slice(0, 16)) {
    if (!r || typeof r !== 'object') continue;
    const target = clipText(r.target || r.with || r.name, 80);
    const relation = clipText(r.relation || r.type || r.note, 140);
    if (!target || !relation) continue;
    const key = normName(target);
    const row = { target, relation, sinceEp: posInt(r.sinceEp, 0) };
    if (seen.has(key)) {
      out[seen.get(key)] = row;
    } else {
      seen.set(key, out.length);
      out.push(row);
    }
  }
  return out;
}

export function cleanEvents(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = new Set();
  for (const ev of input.slice(-40)) {
    if (!ev || typeof ev !== 'object') continue;
    const ep = posInt(ev.ep, 0);
    const type = clipText(ev.type || 'event', 40) || 'event';
    const summary = clipText(ev.summary || ev.how || ev.cause, 360);
    const statusAfter = CHAR_STATUSES.has(ev.statusAfter) ? ev.statusAfter : '';
    const location = clipText(ev.location, 140);
    const cause = clipText(ev.cause, 200);
    const how = clipText(ev.how, 280);
    const visualChange = clipText(ev.visualChange, 220);
    if (!summary && !statusAfter && !visualChange) continue;
    const dedupKey = `${ep}|${type}|${statusAfter}|${normName(summary || visualChange || cause)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push({
      id: SLUG_RE.test(ev.id || '') ? ev.id : randomUUID().slice(0, 12),
      ep,
      type,
      summary,
      statusAfter,
      location,
      cause,
      how,
      visualChange,
      at: clipText(ev.at, 40) || new Date().toISOString(),
    });
  }
  out.sort((a, b) => (a.ep || 0) - (b.ep || 0));
  return out;
}

export function cleanPortraits(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out = {};
  for (const [styleKey, val] of Object.entries(input)) {
    const cleanKey = clipText(styleKey, 80);
    if (!cleanKey || !val || typeof val !== 'object') continue;
    const file = clipText(val.file, 140);
    if (!file || file.includes('..') || file.includes('/') || file.includes('\\')) continue;
    out[cleanKey] = {
      file,
      updatedAt: clipText(val.updatedAt, 40) || new Date().toISOString(),
      variant: clipText(val.variant || 'default', 60) || 'default',
      source: clipText(val.source || 'code', 30) || 'code',
    };
  }
  return out;
}

export function cleanAliases(input, primaryName = '') {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,，、/|]+/)
      : [];
  const pNorm = normName(primaryName);
  const out = [];
  const seen = new Set();
  for (const a of raw) {
    const val = clipText(a, 80);
    const n = normName(val);
    if (!val || !n || n === pNorm || seen.has(n)) continue;
    seen.add(n);
    out.push(val);
    if (out.length >= 10) break;
  }
  return out;
}

export function cleanCastCharacters(input, { isValidVoiceId = null } = {}) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const usedSlugs = new Set();
  for (const c of input.slice(0, MAX_CHARACTERS)) {
    if (!c || typeof c !== 'object') continue;
    const name = clipText(c.name, 80);
    if (!name) continue;
    const aliases = cleanAliases(c.aliases, name);
    let slug = makeCharSlug(name, aliases, c.slug);
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${slug.slice(0, 40)}_${suffix++}`;
    }
    usedSlugs.add(slug);

    const status = CHAR_STATUSES.has(c.status) ? c.status : 'alive';
    const importance = CHAR_IMPORTANCES.has(c.importance) ? c.importance : 'supporting';
    const rawVoiceId = clipText(c.voiceId, 80);
    const voiceId = rawVoiceId && (!isValidVoiceId || isValidVoiceId(rawVoiceId)) ? rawVoiceId : '';
    const events = cleanEvents(c.events);
    const fate = cleanFate(c.fate);

    out.push({
      id: SLUG_RE.test(c.id || '') ? c.id : randomUUID(),
      slug,
      name,
      aliases,
      role: clipText(c.role, 80),
      importance,
      appearance: clipText(c.appearance, 600),
      variants: cleanVariants(c.variants),
      voiceId,
      voiceNote: clipText(c.voiceNote, 240),
      status,
      fate,
      faction: clipText(c.faction, 100),
      relationships: cleanRelationships(c.relationships),
      firstSeenEp: posInt(c.firstSeenEp, 0),
      lastSeenEp: posInt(c.lastSeenEp, 0),
      locked: Boolean(c.locked),
      events,
      portraits: cleanPortraits(c.portraits),
    });
  }
  return out;
}

export function cleanCastHistory(input, opts = {}) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_CAST_HISTORY).map(h => {
    if (!h || typeof h !== 'object') return null;
    return {
      id: SLUG_RE.test(h.id || '') ? h.id : randomUUID().slice(0, 12),
      at: clipText(h.at, 40) || new Date().toISOString(),
      epNumber: posInt(h.epNumber, 0),
      summary: clipText(h.summary, 300),
      characters: cleanCastCharacters(h.characters, opts),
    };
  }).filter(Boolean);
}

/**
 * Find an existing character matching id, slug, primary name, or any alias.
 */
export function findMatchingCharacter(characters, query) {
  if (!Array.isArray(characters) || !characters.length || !query) return null;
  const qObj = typeof query === 'string' ? { name: query } : query;
  const qId = clipText(qObj.id, 80);
  const qSlug = clipText(qObj.slug, 64).toLowerCase();
  const qNames = [qObj.name, ...(Array.isArray(qObj.aliases) ? qObj.aliases : [])]
    .map(v => clipText(v, 80))
    .filter(Boolean);
  const qNorms = new Set(qNames.map(normName).filter(Boolean));
  const qBare = new Set(qNames.map(stripHonorific).filter(s => s.length >= 2));

  // 1. Exact ID
  if (qId) {
    const byId = characters.find(c => c.id === qId);
    if (byId) return byId;
  }
  // 2. Exact slug
  if (qSlug) {
    const bySlug = characters.find(c => (c.slug || '').toLowerCase() === qSlug);
    if (bySlug) return bySlug;
  }
  // 3. Exact normalized name or alias match
  if (qNorms.size) {
    for (const c of characters) {
      const cNames = [c.name, ...(c.aliases || [])].map(normName).filter(Boolean);
      if (cNames.some(cn => qNorms.has(cn))) return c;
    }
  }
  // 4. Honorific-stripped match (e.g. "คุณคลอส" === "คลอส") for names >= 3 chars
  if (qBare.size) {
    for (const c of characters) {
      const cBare = [c.name, ...(c.aliases || [])].map(stripHonorific).filter(s => s.length >= 3);
      if (cBare.some(cb => qBare.has(cb))) return c;
    }
  }
  return null;
}

/**
 * Recompute latest status & fate from the full sorted event timeline (so editing an earlier EP
 * never accidentally overwrites a later EP's death/fate).
 */
export function recomputeLatestState(char) {
  const events = Array.isArray(char.events) ? [...char.events].sort((a, b) => (a.ep || 0) - (b.ep || 0)) : [];
  let status = char.status || 'alive';
  let fate = char.fate || null;
  const statusEvents = events.filter(ev => ev.statusAfter && CHAR_STATUSES.has(ev.statusAfter));
  if (statusEvents.length) {
    const latest = statusEvents[statusEvents.length - 1];
    status = latest.statusAfter;
    if (status === 'dead' || status === 'missing' || status === 'injured') {
      fate = cleanFate({
        ep: latest.ep || fate?.ep || 0,
        cause: latest.cause || fate?.cause || latest.summary || '',
        location: latest.location || fate?.location || '',
        how: latest.how || latest.summary || fate?.how || '',
        source: fate?.source || '',
      });
    } else if (status === 'alive') {
      // Only clear fate if explicitly revived/healed in a later event
      fate = null;
    }
  }
  return { status, fate };
}

/**
 * Resolve a character's exact state AS OF episode `epNumber`.
 * If Character X died in EP 4:
 *   - at EP 2 -> status: 'alive', fate: null
 *   - at EP 4/5 -> status: 'dead', fate: { ep: 4, cause, location, how }
 */
export function resolveCharacterAtEpisode(char, epNumber = 0) {
  const ep = posInt(epNumber, 0);
  const events = Array.isArray(char.events) ? [...char.events].sort((a, b) => (a.ep || 0) - (b.ep || 0)) : [];

  if (!ep) {
    return {
      status: char.status || 'alive',
      fate: char.fate || null,
      activeVariants: char.variants || [],
      activeRelationships: char.relationships || [],
      recentEvents: events.slice(-4),
    };
  }

  const upToEp = events.filter(ev => !ev.ep || ev.ep <= ep);
  const futureStatusEvents = events.filter(ev => ev.ep && ev.ep > ep && ev.statusAfter);
  const pastStatusEvents = upToEp.filter(ev => ev.statusAfter && CHAR_STATUSES.has(ev.statusAfter));

  let status = 'alive';
  let fate = null;

  if (pastStatusEvents.length) {
    const last = pastStatusEvents[pastStatusEvents.length - 1];
    status = last.statusAfter;
    if (status === 'dead' || status === 'missing' || status === 'injured') {
      fate = cleanFate({
        ep: last.ep,
        cause: last.cause || last.summary,
        location: last.location,
        how: last.how || last.summary,
        source: char.fate?.ep === last.ep ? char.fate?.source : '',
      });
    }
  } else if (!futureStatusEvents.length) {
    // No timed status events at all — respect manually set status unless fate.ep is strictly in the future
    if (!char.fate?.ep || char.fate.ep <= ep) {
      status = char.status || 'alive';
      fate = char.fate || null;
    }
  }

  const activeVariants = (char.variants || []).filter(v => !v.sinceEp || v.sinceEp <= ep);
  const activeRelationships = (char.relationships || []).filter(r => !r.sinceEp || r.sinceEp <= ep);
  return {
    status,
    fate,
    activeVariants,
    activeRelationships,
    recentEvents: upToEp.slice(-3),
  };
}

export function formatFateSummary(status, fate) {
  const meta = STATUS_META[status] || STATUS_META.alive;
  if (!fate) return meta.label;
  const parts = [];
  if (fate.ep) parts.push(`EP ${String(fate.ep).padStart(2, '0')}`);
  if (fate.cause) parts.push(fate.cause);
  if (fate.location) parts.push(`ที่ ${fate.location}`);
  if (fate.how && fate.how !== fate.cause) parts.push(fate.how);
  return parts.length ? `${meta.label} (${parts.join(' · ')})` : meta.label;
}

/**
 * Build a token-smart, episode-aware cast context for prompts (`plan`, `split-chapter`, `visual`, `discuss`).
 * Sends full details for main + mentioned/recently active cast, and 1-line compact entries for inactive/dead cast.
 */
export function buildCastContextForEpisode(characters, epNumber = 0, { focusText = '', existingRigSlugs = [] } = {}) {
  const list = Array.isArray(characters) ? characters : [];
  if (!list.length) return { activeCast: [], backgroundCast: [] };

  const focusNorm = normName(focusText);
  const rigSet = new Set((existingRigSlugs || []).map(s => String(s || '').toLowerCase()));
  const ep = posInt(epNumber, 0);

  const activeCast = [];
  const backgroundCast = [];

  for (const c of list) {
    const resolved = resolveCharacterAtEpisode(c, ep);
    const mentioned = focusNorm && [c.name, ...(c.aliases || []), c.slug].some(n => {
      const nn = normName(n);
      return nn.length >= 2 && focusNorm.includes(nn);
    });
    const isRecent = ep > 0 && c.lastSeenEp > 0 && (ep - c.lastSeenEp) <= 1;
    const isMain = c.importance === 'main';
    const isDeadEarlier = resolved.status === 'dead' && resolved.fate?.ep && ep > resolved.fate.ep;

    const hasRig = rigSet.has((c.slug || '').toLowerCase());

    if (mentioned || isMain || (isRecent && !isDeadEarlier)) {
      const entry = {
        slug: c.slug,
        name: c.name,
        ...(c.aliases?.length ? { aliases: c.aliases } : {}),
        role: c.role || '',
        importance: c.importance || 'supporting',
        status: resolved.status,
        ...(resolved.fate ? { fate: resolved.fate } : {}),
        ...(resolved.status === 'dead' ? { continuityWarning: `DECEASED (${formatFateSummary('dead', resolved.fate)}) — DO NOT show alive in present timeline (flashback/ghost/memory only)!` } : {}),
        appearance: c.appearance || '',
        ...(resolved.activeVariants.length ? { activeVariants: resolved.activeVariants.map(v => `${v.id}: ${v.label} (${v.description})`) } : {}),
        ...(c.faction ? { faction: c.faction } : {}),
        ...(resolved.activeRelationships.length ? { relationships: resolved.activeRelationships.map(r => `${r.target}: ${r.relation}`) } : {}),
        ...(c.voiceId ? { voiceId: c.voiceId } : {}),
        ...(c.voiceNote ? { voiceNote: c.voiceNote } : {}),
        ...(hasRig ? { hasExistingRig: true } : {}),
      };
      activeCast.push(entry);
    } else {
      backgroundCast.push({
        slug: c.slug,
        name: c.name,
        ...(c.aliases?.length ? { aliases: c.aliases.slice(0, 3) } : {}),
        role: c.role || '',
        status: resolved.status,
        ...(resolved.fate ? { fateSummary: formatFateSummary(resolved.status, resolved.fate) } : {}),
        ...(hasRig ? { hasExistingRig: true } : {}),
      });
    }
  }

  return { activeCast, backgroundCast };
}

export function isGenericExtraName(name, importance = 'supporting') {
  const clean = String(name || '').trim();
  if (!clean) return true;
  if (importance === 'main') return false;
  return GENERIC_EXTRA_RE.test(clean);
}

/**
 * Merge AI-reported `characterUpdates[]` into `project.series.characters` with:
 * - Zero duplication (matches by id/slug/name/aliases)
 * - Episode-aware event log & latest-state recomputation
 * - Visual evolution added as variants (base appearance stays locked!)
 * - Per-character `locked` protection
 * - Pre-mutation snapshot pushed to `castHistory` for 1-click rollback
 */
export function applyCharacterUpdates(series, updates, { epNumber = 1, isValidVoiceId = null } = {}) {
  const ep = posInt(epNumber, 1);
  const before = cleanCastCharacters(series?.characters || [], { isValidVoiceId });
  const history = cleanCastHistory(series?.castHistory || [], { isValidVoiceId });
  if (!Array.isArray(updates) || !updates.length) {
    return { characters: before, castHistory: history, changed: false, report: { added: [], updated: [], skippedLocked: [], skippedExtras: [] }, summaryText: '' };
  }

  const working = structuredClone(before);
  const report = { added: [], updated: [], skippedLocked: [], skippedExtras: [] };
  const now = new Date().toISOString();

  for (const raw of updates) {
    if (!raw || typeof raw !== 'object') continue;
    const name = clipText(raw.name, 80);
    if (!name) continue;
    const importance = CHAR_IMPORTANCES.has(raw.importance) ? raw.importance : 'supporting';
    const existing = findMatchingCharacter(working, raw);

    if (!existing) {
      if (isGenericExtraName(name, importance)) {
        report.skippedExtras.push(name);
        continue;
      }
      if (working.length >= MAX_CHARACTERS) continue;

      const aliases = cleanAliases(raw.aliases, name);
      const usedSlugs = new Set(working.map(c => c.slug));
      let slug = makeCharSlug(name, aliases, raw.slug);
      let n = 2;
      while (usedSlugs.has(slug)) slug = `${slug.slice(0, 40)}_${n++}`;

      const status = CHAR_STATUSES.has(raw.status) ? raw.status : 'alive';
      const fate = (status !== 'alive' || raw.cause || raw.location || raw.how)
        ? cleanFate({
            ep,
            cause: raw.cause || raw.fate?.cause || '',
            location: raw.location || raw.fate?.location || '',
            how: raw.how || raw.fate?.how || raw.eventSummary || '',
            source: raw.killerOrSource || raw.fate?.source || '',
          })
        : null;

      const variants = cleanVariants(raw.variants || (raw.visualChange ? [{ label: raw.visualChange, description: raw.visualChange, sinceEp: ep }] : []));
      const rawVoiceId = clipText(raw.voiceId, 80);
      const voiceId = rawVoiceId && (!isValidVoiceId || isValidVoiceId(rawVoiceId)) ? rawVoiceId : '';

      const events = [];
      const evSummary = clipText(raw.eventSummary || raw.how || raw.cause || `ปรากฏตัวครั้งแรกใน EP ${String(ep).padStart(2, '0')}`, 360);
      events.push({
        id: randomUUID().slice(0, 12),
        ep,
        type: status === 'dead' ? 'death' : status === 'injured' ? 'injury' : status === 'missing' ? 'missing' : 'introduced',
        summary: evSummary,
        statusAfter: status,
        location: clipText(raw.location || fate?.location || '', 140),
        cause: clipText(raw.cause || fate?.cause || '', 200),
        how: clipText(raw.how || fate?.how || '', 280),
        visualChange: clipText(raw.visualChange || '', 220),
        at: now,
      });

      const created = {
        id: randomUUID(),
        slug,
        name,
        aliases,
        role: clipText(raw.role, 80) || 'ตัวละคร',
        importance,
        appearance: clipText(raw.appearance, 600),
        variants,
        voiceId,
        voiceNote: clipText(raw.voiceNote, 240),
        status,
        fate,
        faction: clipText(raw.faction, 100),
        relationships: cleanRelationships((raw.relationships || []).map(r => ({ ...r, sinceEp: r.sinceEp || ep }))),
        firstSeenEp: ep,
        lastSeenEp: ep,
        locked: false,
        events: cleanEvents(events),
        portraits: {},
      };
      working.push(created);
      report.added.push({ name: created.name, slug: created.slug, status: created.status, fate: created.fate });
      continue;
    }

    // EXISTING CHARACTER FOUND -> Never recreate! Update carefully.
    if (existing.locked) {
      if (ep > (existing.lastSeenEp || 0)) existing.lastSeenEp = ep;
      report.skippedLocked.push(existing.name);
      continue;
    }

    const changes = [];
    if (ep > (existing.lastSeenEp || 0)) existing.lastSeenEp = ep;
    if (!existing.firstSeenEp || ep < existing.firstSeenEp) existing.firstSeenEp = ep;

    // Upgrade importance only upward (minor -> supporting -> main)
    const rank = { minor: 1, supporting: 2, main: 3 };
    if (CHAR_IMPORTANCES.has(raw.importance) && rank[raw.importance] > (rank[existing.importance] || 2)) {
      existing.importance = raw.importance;
    }

    // Merge aliases (including if AI used an alternate spelling as `raw.name`)
    const incomingAliases = [...(Array.isArray(raw.aliases) ? raw.aliases : [])];
    if (normName(name) !== normName(existing.name)) incomingAliases.push(name);
    const mergedAliases = cleanAliases([...(existing.aliases || []), ...incomingAliases], existing.name);
    if (mergedAliases.length > (existing.aliases || []).length) {
      existing.aliases = mergedAliases;
    }

    // Fill empty base fields (NEVER erase locked base appearance!)
    if (!existing.role && raw.role) existing.role = clipText(raw.role, 80);
    if (!existing.appearance && raw.appearance) {
      existing.appearance = clipText(raw.appearance, 600);
      changes.push('เพิ่มลักษณะพื้นฐาน');
    }
    if (!existing.voiceNote && raw.voiceNote) existing.voiceNote = clipText(raw.voiceNote, 240);
    if (!existing.voiceId && raw.voiceId) {
      const vid = clipText(raw.voiceId, 80);
      if (!isValidVoiceId || isValidVoiceId(vid)) existing.voiceId = vid;
    }
    if (raw.faction && clipText(raw.faction, 100) !== existing.faction) {
      existing.faction = clipText(raw.faction, 100);
      changes.push(`ฝ่าย: ${existing.faction}`);
    }

    // Visual evolution -> append as variant (keep base appearance untouched!)
    const incomingVisualChange = clipText(raw.visualChange, 220);
    if (incomingVisualChange) {
      const beforeVarCount = (existing.variants || []).length;
      const mergedVars = cleanVariants([
        ...(existing.variants || []),
        { label: incomingVisualChange.slice(0, 60), description: incomingVisualChange, sinceEp: ep },
      ]);
      if (mergedVars.length > beforeVarCount) {
        existing.variants = mergedVars;
        changes.push(`ลุคใหม่: ${incomingVisualChange.slice(0, 48)}`);
      }
    }
    if (Array.isArray(raw.variants) && raw.variants.length) {
      const beforeVarCount = (existing.variants || []).length;
      const mergedVars = cleanVariants([
        ...(existing.variants || []),
        ...raw.variants.map(v => (typeof v === 'object' ? { ...v, sinceEp: v.sinceEp || ep } : { label: v, description: v, sinceEp: ep })),
      ]);
      if (mergedVars.length > beforeVarCount) {
        existing.variants = mergedVars;
        changes.push(`+${mergedVars.length - beforeVarCount} ลุค`);
      }
    }

    // Merge relationships
    if (Array.isArray(raw.relationships) && raw.relationships.length) {
      const beforeRelJson = JSON.stringify(existing.relationships || []);
      existing.relationships = cleanRelationships([
        ...(existing.relationships || []),
        ...raw.relationships.map(r => ({ ...r, sinceEp: r.sinceEp || ep })),
      ]);
      if (JSON.stringify(existing.relationships) !== beforeRelJson) {
        changes.push('อัปเดตความสัมพันธ์');
      }
    }

    // Status & Event logging (timeline-safe!)
    const nextStatus = CHAR_STATUSES.has(raw.status) ? raw.status : '';
    const prevAtEp = resolveCharacterAtEpisode(existing, ep);
    const evSummary = clipText(raw.eventSummary || raw.how || raw.cause || '', 360);
    const hasNotableEvent = Boolean(
      (nextStatus && nextStatus !== prevAtEp.status) ||
      raw.cause || raw.how || evSummary || incomingVisualChange
    );

    if (hasNotableEvent) {
      const evObj = {
        id: randomUUID().slice(0, 12),
        ep,
        type: nextStatus === 'dead' ? 'death'
          : nextStatus === 'injured' ? 'injury'
            : nextStatus === 'missing' ? 'missing'
              : incomingVisualChange ? 'visual'
                : 'event',
        summary: evSummary || (nextStatus ? `สถานะเปลี่ยนเป็น ${STATUS_META[nextStatus]?.label || nextStatus}` : incomingVisualChange),
        statusAfter: nextStatus || '',
        location: clipText(raw.location || raw.fate?.location || '', 140),
        cause: clipText(raw.cause || raw.fate?.cause || '', 200),
        how: clipText(raw.how || raw.fate?.how || '', 280),
        visualChange: incomingVisualChange,
        at: now,
      };
      const beforeEvLen = (existing.events || []).length;
      existing.events = cleanEvents([...(existing.events || []), evObj]);
      const recomputed = recomputeLatestState(existing);
      const statusChanged = recomputed.status !== existing.status || JSON.stringify(recomputed.fate) !== JSON.stringify(existing.fate);
      existing.status = recomputed.status;
      existing.fate = recomputed.fate;

      if (statusChanged) {
        const meta = STATUS_META[existing.status] || STATUS_META.alive;
        changes.push(`${meta.emoji} ${formatFateSummary(existing.status, existing.fate)}`);
      } else if (existing.events.length > beforeEvLen && evSummary) {
        changes.push(`EP ${String(ep).padStart(2, '0')}: ${evSummary.slice(0, 56)}`);
      }
    }

    if (changes.length) {
      report.updated.push({ name: existing.name, slug: existing.slug, changes });
    }
  }

  const changed = report.added.length > 0 || report.updated.length > 0;
  const parts = [];
  if (report.added.length) {
    parts.push(`✨ เพิ่มใหม่ ${report.added.length} ตัว (${report.added.map(a => a.name).join(', ')})`);
  }
  if (report.updated.length) {
    parts.push(`🔄 อัปเดต ${report.updated.length} ตัว: ` + report.updated.map(u => `${u.name} [${u.changes.join(', ')}]`).join(' · '));
  }
  if (report.skippedLocked.length) {
    parts.push(`🔒 ข้ามตัวที่ล็อกไว้ (${report.skippedLocked.join(', ')})`);
  }
  const summaryText = parts.length ? `🎭 Cast Bible (EP ${String(ep).padStart(2, '0')}): ${parts.join(' | ')}` : '';

  let nextHistory = history;
  if (changed) {
    nextHistory = [
      {
        id: randomUUID().slice(0, 12),
        at: now,
        epNumber: ep,
        summary: summaryText.slice(0, 300),
        characters: before,
      },
      ...history,
    ].slice(0, MAX_CAST_HISTORY);
  }

  return {
    characters: cleanCastCharacters(working, { isValidVoiceId }),
    castHistory: nextHistory,
    changed,
    report,
    summaryText,
  };
}

/**
 * Auto-bind `shot.speaker` to a character's locked `voiceId` when the planner outputs
 * a character name/slug in `speaker` or `character` field.
 */
export function applyCastVoiceBindings(shots, characters, { isValidVoiceId = null } = {}) {
  if (!Array.isArray(shots) || !shots.length || !Array.isArray(characters) || !characters.length) return shots;
  return shots.map(sh => {
    if (!sh || typeof sh !== 'object') return sh;
    const rawSpeaker = clipText(sh.speaker, 80);
    // Already a valid concrete voiceId or 'none'? Keep it!
    if (rawSpeaker === 'none' || (rawSpeaker && isValidVoiceId && isValidVoiceId(rawSpeaker))) {
      return sh;
    }
    // Check if speaker or optional `character` field names a Cast Bible character with a bound voiceId
    const hint = rawSpeaker || clipText(sh.character || sh.speakerName, 80);
    if (!hint) return sh;
    const matched = findMatchingCharacter(characters, hint);
    if (matched?.voiceId && (!isValidVoiceId || isValidVoiceId(matched.voiceId))) {
      return { ...sh, speaker: matched.voiceId };
    }
    return sh;
  });
}

/**
 * Parse exported character slugs from a `cast.js` source file (supports CAST_MANIFEST or create* builders).
 */
export function parseCastRigSlugs(castJsSource = '') {
  const src = String(castJsSource || '');
  if (!src.trim()) return [];
  const slugs = new Set();

  // 1) Look for CAST_MANIFEST = { slug: { ... } }
  const manifestMatch = src.match(/export\s+const\s+CAST_MANIFEST\s*=\s*\{([\s\S]*?)\n\};?/);
  if (manifestMatch) {
    const body = manifestMatch[1];
    for (const m of body.matchAll(/^\s*['"]?([a-z0-9][a-z0-9_-]{0,48})['"]?\s*:\s*\{/gmi)) {
      slugs.add(m[1].toLowerCase());
    }
  }

  // 2) Also look for registerCharacter('slug', ...) or case 'slug': inside createCastActor
  for (const m of src.matchAll(/case\s+['"]([a-z0-9][a-z0-9_-]{0,48})['"]\s*:/gi)) {
    slugs.add(m[1].toLowerCase());
  }

  return [...slugs];
}
