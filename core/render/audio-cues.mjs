// Runs inside the rendered page. Keep this function self-contained for Playwright.
export function readAudioCues() {
  const raw = Array.isArray(window.EV) ? window.EV : [];
  const ev = [];
  for (const cue of raw.slice(0, 2000)) {
    if (!cue || typeof cue !== 'object' || !Number.isFinite(Number(cue.t))) continue;
    const type = cue.type ?? cue.kind ?? cue.name ?? cue.sfx;
    const row = { t: Number(cue.t), type: String(type ?? 'whoosh').slice(0, 60) };
    for (const key of ['gain', 'pan']) {
      if (cue[key] !== undefined && Number.isFinite(Number(cue[key]))) row[key] = Number(cue[key]);
    }
    for (const key of ['material', 'distance']) {
      if (typeof cue[key] === 'string') row[key] = cue[key].trim().toLowerCase().slice(0, 30);
    }
    if (cue.accent === true) row.accent = true;
    if (cue.autoCue === true) row.autoCue = true;
    if (cue.autoTransition === true || type == null) row.autoTransition = true;
    ev.push(row);
  }
  return {
    dur: Number.isFinite(Number(window.DUR)) ? Number(window.DUR) : 0,
    hasTexts: typeof window.TEXTS === 'function',
    hasEv: Array.isArray(window.EV),
    ev,
  };
}
