/**
 * Antigravity Prompt Builders & NDJSON Stream Parsers for Lemo Studio.
 * Extracted from studio/jobs.mjs to keep job orchestration focused and maintainable.
 */
import path from 'node:path';
import { isContinuitySeries, isSeriesType, ratios, styleFolder } from './store.mjs';

export function estimateTokens(str) {
  const bytes = Buffer.byteLength(String(str || ''), 'utf8');
  return Math.max(1, Math.round(bytes / 3.2));
}

export function compactChatHistory(messages, { maxItems = 10, maxTotalChars = 6000, latestMaxChars = 4000, olderItemMaxChars = 360 } = {}) {
  const list = (Array.isArray(messages) ? messages : []).slice(-maxItems);
  if (!list.length) return [];
  const lastIdx = list.length - 1;
  const out = [];
  let used = 0;
  // Walk newest-first so recent context is always preserved under budget
  for (let i = lastIdx; i >= 0; i--) {
    const m = list[i];
    const limit = i === lastIdx ? latestMaxChars : olderItemMaxChars;
    let txt = String(m?.text || '').trim();
    if (txt.length > limit) {
      txt = txt.slice(0, limit).trim() + '… [truncated]';
    }
    if (out.length && used + txt.length > maxTotalChars) break;
    out.push({ role: m?.role || 'user', text: txt });
    used += txt.length;
  }
  return out.reverse();
}

export function compactTimelineForPrompt(timeline) {
  return {
    totalDuration: timeline?.totalDuration,
    outroHold: timeline?.outroHold,
    shots: (timeline?.shots || []).map(sh => {
      const row = {
        id: sh.id,
        title: sh.title,
        start: sh.start,
        end: sh.end,
        seconds: sh.seconds,
        visual: sh.visual,
        voice: sh.voice,
      };
      if (Number.isFinite(sh.voiceStart)) row.voiceStart = sh.voiceStart;
      if (Number.isFinite(sh.voiceEnd)) row.voiceEnd = sh.voiceEnd;
      if (sh.camera) row.camera = sh.camera;
      if (sh.mood) row.mood = sh.mood;
      if (sh.sfx) row.sfx = sh.sfx;
      if (sh.speaker) row.speaker = sh.speaker;
      if (sh.visualType && sh.visualType !== 'code') row.visualType = sh.visualType;
      return row;
    }),
  };
}

export function buildSeriesMemory(project, target, { maxTotalChars = 3600, recentFullCount = 2 } = {}) {
  const curNum = Number(target?.number) || 1;
  const prior = (project.episodes || [])
    .filter(e => e.id !== target?.id && (Number(e.number) || 0) < curNum)
    .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));

  const lastIdx = prior.length - 1;
  const kept = [];
  let used = 0;
  for (let i = lastIdx; i >= 0; i--) {
    const ep = prior[i];
    const isRecent = (lastIdx - i) < recentFullCount;
    const isImmediatePrev = i === lastIdx;
    const rawSummary = String(ep.summary || ep.treatment || '').trim();
    let item;
    if (isRecent) {
      item = {
        number: ep.number,
        title: ep.title,
        summary: rawSummary.slice(0, 600),
      };
      const hook = String(ep.endingHook || '').trim();
      if (hook) item.endingHook = hook.slice(0, 280);
      const loops = Array.isArray(ep.openLoops)
        ? ep.openLoops.map(x => String(x || '').trim()).filter(Boolean).slice(0, 5)
        : [];
      if (loops.length) item.openLoops = loops;
      if (isImmediatePrev && ep.shots?.length) {
        const finalShot = ep.shots[ep.shots.length - 1];
        if (finalShot) {
          item.lastShot = {
            title: String(finalShot.title || '').trim(),
            visual: String(finalShot.visual || '').trim().slice(0, 260),
            voice: String(finalShot.voice || '').trim().slice(0, 220),
            ...(finalShot.speaker ? { speaker: finalShot.speaker } : {}),
          };
        }
      }
    } else {
      item = {
        number: ep.number,
        title: ep.title,
        summary: rawSummary.slice(0, 180),
      };
    }
    const cost = JSON.stringify(item).length;
    if (kept.length && used + cost > maxTotalChars) break;
    kept.push(item);
    used += cost;
  }

  const openLoops = [];
  const seenLoops = new Set();
  let latestActiveEp = null;
  for (let i = lastIdx; i >= 0; i--) {
    const ep = prior[i];
    const hasContent = (Array.isArray(ep.openLoops) && ep.openLoops.length > 0)
      || Boolean(String(ep.summary || ep.treatment || ep.endingHook || '').trim())
      || Boolean(ep.shots?.length);
    if (hasContent) {
      latestActiveEp = ep;
      break;
    }
  }
  if (latestActiveEp && Array.isArray(latestActiveEp.openLoops)) {
    for (const raw of latestActiveEp.openLoops) {
      const clean = String(raw || '').trim().slice(0, 160);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seenLoops.has(key)) continue;
      seenLoops.add(key);
      openLoops.push(clean);
      if (openLoops.length >= 8) break;
    }
  }

  const characters = (project.series?.characters || []).map(c => ({
    name: c.name,
    role: c.role || '',
    appearance: c.appearance || '',
    ...(c.voice ? { voice: c.voice } : {}),
    ...(c.voiceNote ? { voiceNote: c.voiceNote } : {}),
  }));

  return {
    premise: project.series?.premise || '',
    characters,
    previousEpisodes: kept.reverse(),
    openLoops,
  };
}

function seriesContinuityRules(project, target, context, { forPlan = false, forSplit = false } = {}) {
  if (!isContinuitySeries(project)) return '';
  const epNum = Number(target?.number) || 1;
  const hasPrev = (context?.series?.previousEpisodes?.length || 0) > 0;
  const lines = [forSplit ? `SERIES CONTINUITY RULES (STARTING AT EPISODE ${epNum}):` : `SERIES CONTINUITY RULES (EPISODE ${epNum}):`];
  if (hasPrev) {
    lines.push(forSplit
      ? `- Open the first new episode (Episode ${epNum}) by bridging seamlessly from the previous episode's \`endingHook\` / \`lastShot\`, never contradict prior events, and resolve or advance active \`series.openLoops\`.`
      : `- Open Episode ${epNum} by bridging seamlessly from the previous episode's \`endingHook\` / \`lastShot\`, never contradict prior events, and resolve or advance active \`series.openLoops\`.`);
  }
  lines.push('- Reuse every recurring character’s locked `appearance` from `series.characters`. Whenever a character has a locked `voice` ID in `series.characters`, assign that exact ID to `shot.speaker` whenever that character speaks.');
  if (forSplit) {
    lines.push('- For EVERY episode in `episodes[]`, return `endingHook` (the cliffhanger/bridge into the next episode) and `openLoops` (the complete remaining list of unresolved plot threads at the end of that episode — carry forward unresolved loops, add new ones, omit resolved ones, or `[]` if all resolved). Optionally assign locked `voice` IDs on `characters[]`.');
  } else if (forPlan) {
    lines.push(`- End Episode ${epNum} with a clear \`endingHook\` for Episode ${epNum + 1}, and return \`episodeSummary\`, \`endingHook\`, \`openLoops\` (the complete remaining list of unresolved plot threads at the end of Episode ${epNum} — carry forward unresolved loops, add new ones, omit resolved ones, or \`[]\` if all resolved), plus any newly introduced \`characters\` or \`glossary\` terms in your JSON output.`);
  } else {
    lines.push(`- Plan Episode ${epNum} to end with a clear \`endingHook\` that leads naturally into Episode ${epNum + 1}.`);
  }
  return lines.join('\n');
}

export function buildContext(project, target, style, { includeStoryboard = true } = {}) {
  const size = ratios[project.ratio][project.quality];
  const durationMode = target?.durationMode || project.durationMode || 'auto';
  const targetSeconds = durationMode === 'fixed' ? (Number(target?.duration || project.duration) || 25) : null;
  const context = {
    profileType: project.type,
    profileTitle: project.title,
    style: {
      slug: style.slug,
      name: style.name,
      category: style.category,
    },
    language: project.language || 'ไทย',
    ratio: project.ratio,
    durationMode,
    targetSeconds: targetSeconds || 'auto',
    size,
    fps: project.fps,
    pacing: project.pacing || (project.ratio === '9:16' ? 'snappy' : 'balanced'),
    captionStyle: project.captionStyle || 'kinetic',
    voiceMode: project.voice,
    voiceEnabled: project.voice !== 'none',
    captionsEnabled: project.captions !== false,
  };
  if (project.assets?.length) {
    context.assets = project.assets.map(a => ({ name: a.name, type: a.type, file: 'assets/' + a.file }));
  }
  if (isContinuitySeries(project)) {
    context.series = buildSeriesMemory(project, target);
    context.currentEpisode = {
      number: target.number,
      title: target.title,
      summary: target.summary || '',
      ...(target.endingHook ? { endingHook: target.endingHook } : {}),
    };
  } else if (isSeriesType(project.type)) {
    const curNum = Number(target.number) || 1;
    context.series = {
      premise: project.series?.premise || '',
      characters: project.series?.characters || [],
      previousEpisodes: (project.episodes || [])
        .filter(e => e.id !== target.id && (Number(e.number) || 0) < curNum)
        .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0))
        .map(e => ({ number: e.number, title: e.title, summary: e.summary || e.treatment?.slice(0, 260) || '' })),
    };
    context.currentEpisode = { number: target.number, title: target.title, summary: target.summary || '' };
  }
  if (includeStoryboard && target.shots?.length) {
    context.currentStoryboard = target.shots.map(s => {
      const row = { id: s.id, title: s.title, seconds: s.seconds, visual: s.visual, voice: s.voice };
      if (s.say) row.say = s.say;
      if (s.speaker) row.speaker = s.speaker;
      if (s.camera) row.camera = s.camera;
      if (s.mood) row.mood = s.mood;
      if (s.sfx) row.sfx = s.sfx;
      if (s.visualType && s.visualType !== 'code') row.visualType = s.visualType;
      return row;
    });
  }
  return context;
}

export function makePlanPrompt(project, target, style, dir, { styleDigest = '' } = {}) {
  const context = buildContext(project, target, style, { includeStoryboard: true });
  const durationMode = target?.durationMode || project.durationMode || 'auto';
  const fixedSec = Number(target?.duration || project.duration) || 25;
  const chatHistory = compactChatHistory(target.messages, { maxItems: 10, maxTotalChars: 16000, latestMaxChars: 14000, olderItemMaxChars: 360 });
  const isThai = /ไทย|thai|th/i.test(String(project.language || 'ไทย'));
  const isVertical = project.ratio === '9:16';

  const latestUserLen = (target.messages || []).filter(m => m.role === 'user').slice(-1)[0]?.text?.length || 0;
  const autoPacing = latestUserLen > 2500
    ? '- Duration mode is AUTO (FULL NARRATIVE / NOVEL CHAPTER DETECTED): do NOT compress this into 5–6 rushed shots! Plan 11–20 rich shots (~75–170 seconds total) so EVERY major scene, comedic beat, character reveal, and the exact cliffhanger/ending is faithfully preserved with natural breathing room.'
    : latestUserLen > 700
      ? '- Duration mode is AUTO (MEDIUM SCRIPT DETECTED): plan 7–13 well-paced shots (~45–95 seconds total) with clear Hook -> Development -> Turn -> Memorable Ending.'
      : '- Duration mode is AUTO: choose the most natural, satisfying total duration (typically 20–55 seconds, 4–8 shots) with a gripping 3-second Hook -> Clear Development -> Turn/Climax -> Memorable Ending.';

  const pacingRule = durationMode === 'fixed'
    ? `- Target total length is ~${fixedSec} seconds. Budget spoken narration strictly so it fits comfortably (Thai: max ~10-11 base characters per second of shot time, leaving >=0.6s breathing room per shot and 1.25s at the ending).`
    : autoPacing;

  const ratioRule = isVertical
    ? '- Aspect ratio is 9:16 VERTICAL (TikTok/Reels/Shorts): keep visual beats snappy (3-6s per shot), center-vertical composition, keep top 12% / bottom 22% / right 15% clear for UI safe zones, and keep subtitle lines short (16-24 chars).'
    : '- Aspect ratio is ' + project.ratio + ': frame shots deliberately for this canvas geometry (never letterbox) and vary camera framing across shots (wide, medium, close-up, tracking, macro).';

  const languageRules = isThai
    ? 'กฎการเขียนบทพากย์ภาษาไทยสำหรับคลิปสั้นคุณภาพสูง (สำคัญมาก — ห้ามเขียนเหมือนแปลจากภาษาอังกฤษ):\n' +
      '- คิดและเขียนช่อง `voice` เป็นภาษาพูดไทยธรรมชาติแท้ๆ แบบครีเอเตอร์คนไทยพูดให้คนดูฟัง (กระชับ ลื่นหู มีจังหวะหยุดคิด ไม่ใช่ภาษาหนังสือ)\n' +
      '- กฎ Hook 2 วินาทีแรก: ฉากที่ 1 ต้องเปิดด้วยประโยคหยุดนิ้ว (Hook) ที่ชวนอยากรู้ทันที ไม่เกริ่นน้ำท่วมทุ่ง!\n' +
      '- การเว้นวรรคการพูด & อารมณ์เสียง (สำคัญ!): ช่อง `voice` เก็บข้อความไทยสะอาดไว้ขึ้นซับไตเติล (ห้ามใส่แท็กใน `voice`), ส่วนช่อง `say` ให้ใส่จังหวะหายใจ `/` (พักสั้น 0.18 วิ), `...` (พักจังหวะตบมุก/หักมุม 0.48 วิ), และแท็กอารมณ์เท่าที่เหมาะ เช่น `[whisper]`, `[excited]`, `[tired]`, `[dramatic]`, `[sarcastic]`, `[inner]`, `[sigh]`, `[laugh]`, `[pause 0.5s]` รวมถึงคำอ่านชื่อเฉพาะ เพื่อให้เสียงพากย์มีชีวิตและจังหวะหายใจเหมือนคนพากย์จริง!\n' +
      '- คำทับศัพท์ที่คนไทยใช้จริงให้สะกดไทยอ่านลื่น (กราฟ, เทรนด์, สไตล์, คลิป, แอป, เอไอ) และเว้นวรรคเลขกับคำไทย ("30 วินาที" แทน "30วินาที")\n' +
      '- ปกติให้เว้นว่าง `speaker: ""` เพื่อใช้เสียงพากย์หลักของโปรไฟล์โดยอัตโนมัติ (ใส่ `"clone-him"` / `"clone-she"` หรือเสียงอื่นเฉพาะเมื่อมีตัวละครที่ 2 สลับพูดจริง ๆ; ถ้า `voiceMode: "none"` ให้เว้นว่าง `voice` ทุกฉาก)'
    : `NARRATION LANGUAGE RULES (${project.language}):\n- Write punchy, natural spoken ${project.language} starting with an instant 2-second hook.\n- Keep \`voice\` clean for subtitles; optionally add rhythm pauses (\`/\`, \`...\`, \`[pause 0.5s]\`) and delivery tags (\`[whisper]\`, \`[excited]\`, \`[dramatic]\`, \`[sigh]\`) in \`say\`.\n- Leave \`voice\` empty if \`voiceMode\` is "none".`;

  const isRevisionNote = target.shots?.length
    ? '- A storyboard ALREADY exists in `currentStoryboard`. If the user asks to tweak specific shots, preserve untouched shots cleanly instead of rewriting unrelated scenes from scratch!'
    : '';

  const autoExpandNote = latestUserLen < 120
    ? '- SHORT PROMPT AUTO-EXPANSION (CRITICAL): The user gave only a brief idea/topic. Act as a top Thai Film Director and expand it into a gripping, vivid, emotionally resonant 4–6 shot short film (Hook -> Escalation -> Confrontation/Dialogue -> Memorable Turn/Payoff) with specific locations, expressive character actions, and natural spoken Thai narration that feels crafted by a pro storyteller!'
    : '';

  const hd2dNote = style.slug === 'hd-2d'
    ? '- 2.5D PIXEL ART (HD-2D) UNLIMITED WORLD GRAMMAR: NEVER restrict the story to medieval towns or fantasy! Design ANY bespoke 3D miniature pixel-art diorama the user’s topic demands — e.g., molten lava Earth, deep glowing ocean, prehistoric dinosaur jungle, ice-age cave, modern Bangkok street, neon cyberpunk metropolis, orbital space station, classroom, office, or fantasy realm — with elevated 3/4 tilt-shift miniature framing, dramatic lighting & bloom, and at least 1 expressive character/dialogue beat where the Thai Gold-Framed RPG Dialogue Box shines!'
    : '';

  return [
    'HEADLESS LEMO STUDIO STORYBOARD PLANNER — FULL CREATIVE DIRECTOR MODE:',
    '- Do NOT ask questions. Do NOT call ask_question. Do NOT run shell commands.',
    styleDigest
      ? '- Style Grammar Digest (no need to read STYLE.md separately):\n' + styleDigest
      : '- Read ONLY ' + path.join(styleFolder(style), 'STYLE.md') + ' once so each shot uses this style’s true visual grammar and camera moves.',
    '- Return the complete, valid JSON object matching the required schema directly in your final response (do NOT spend an extra turn writing shots.json via write_file — Lemo Studio saves your structured JSON output automatically!).',
    'Project Context JSON:\n' + JSON.stringify(context),
    'User Chat History (latest message is the concept or storyboard revision request):\n' + JSON.stringify(chatHistory),
    'STORYBOARD PACING & CRAFT RULES:',
    seriesContinuityRules(project, target, context, { forPlan: true }),
    pacingRule,
    ratioRule,
    autoExpandNote,
    hd2dNote,
    isRevisionNote,
    '- Every shot must connect smoothly to the next (Hook -> Build -> Turn -> Resonant Ending with >=1.25s visual hold on final shot).',
    '- Fill optional director fields when helpful: `camera` (e.g. "slow push-in", "overhead pan"), `mood` (e.g. "mysterious", "tense", "warm"), `sfx` (e.g. "palette knife scrape", "soft whoosh"), `speaker` (leave `""` for main project voice; only specify a secondary voice or `"none"` when switching characters/silent shots), `say` (phonetic pronunciation override if needed).',
    languageRules,
    '- Keep each shot’s `seconds` realistic for its spoken line (minimum 2.5s; at least spoken_base_chars/11 + 0.8s; last shot + 1.4s).',
  ].filter(Boolean).join('\n\n');
}

export function makeSplitChapterPrompt(project, target, style, dir, { styleDigest = '' } = {}) {
  const isContinuity = isContinuitySeries(project);
  let contextTarget = target;
  if (isContinuity) {
    const maxEpNum = (project.episodes || []).reduce((m, e) => Math.max(m, Number(e.number) || 0), 0);
    const canReuseActive = !target?.shots?.length && !target?.output && (Number(target?.number) || 0) >= maxEpNum;
    contextTarget = canReuseActive
      ? target
      : { ...target, id: '__next__', number: maxEpNum + 1, title: 'ตอนที่ ' + (maxEpNum + 1), summary: '', endingHook: '' };
  }
  const context = buildContext(project, contextTarget, style, { includeStoryboard: false });
  const chatHistory = compactChatHistory(target.messages, { maxItems: 4, maxTotalChars: 32000, latestMaxChars: 30000, olderItemMaxChars: 360 });
  const isThai = /ไทย|thai|th/i.test(String(project.language || 'ไทย'));
  const isVertical = project.ratio === '9:16';

  return [
    'HEADLESS LEMO STUDIO NOVEL-TO-SERIES CHAPTER SPLITTER — FAST SINGLE-PASS MODE:',
    '- Do NOT ask questions. Do NOT call ask_question. Do NOT run shell commands. Do NOT read DIRECTOR.md, TECHNIQUE.md, or DEMO.md.',
    styleDigest
      ? '- Style Grammar Digest (skip reading STYLE.md):\n' + styleDigest
      : '- Read ONLY ' + path.join(styleFolder(style), 'STYLE.md') + ' once (quickly) so every shot fits this style’s visual grammar.',
    '- Your job: take the full novel chapter / long story from the user’s latest message and split it into 2–6 gripping, tightly paced Series Episodes (typically 3–5 EPs for a full chapter), each 45–70 seconds (7–11 shots), WITHOUT skipping any major scene, joke, character introduction, or ending cliffhanger!',
    isContinuity
      ? '- Extract EVERY recurring named character into `characters[]` (with concrete visual `appearance` — hair, height, outfit, colors — optional locked `voice` ID when known, and `voiceNote`, e.g. Him/She tone) so visual and voice continuity stay locked across all EPs.'
      : '- Extract EVERY recurring named character into `characters[]` (with concrete visual `appearance` — hair, height, outfit, colors — and `voiceNote`, e.g. Him/She tone) so visual continuity stays locked across all EPs.',
    '- Extract any foreign/fantasy proper names or special terms into `glossary[]` (e.g. `{from:"Arcanos", to:"อาคานอส"}`, `{from:"Sevan", to:"เซวาน"}`) so Thai TTS pronounces them cleanly.',
    isContinuity
      ? '- End EVERY episode on a punchy comedic beat, reveal, or cliffhanger hook (`endingHook`) and track remaining unresolved plot threads (`openLoops`) so the viewer stays eager for the next EP.'
      : '- End EVERY episode on a punchy comedic beat, reveal, or cliffhanger hook that makes the viewer eager for the next EP.',
    isContinuity ? seriesContinuityRules(project, contextTarget, context, { forSplit: true }) : '',
    isVertical
      ? '- Aspect ratio is 9:16 VERTICAL: design vertical-friendly framing and concise subtitles (16-24 chars).'
      : '- Aspect ratio is ' + project.ratio + ': vary camera angles across every shot.',
    isThai
      ? 'กฎบทพากย์ภาษาไทย:\n' +
        '- เขียนช่อง `voice` เป็นภาษาพูดไทยธรรมชาติ ลื่นหู คงเอกลักษณ์มุกตลก/อารมณ์ของต้นฉบับ (ไม่แปลทื่อ)\n' +
        (isContinuity
          ? '- ถ้าตัวละครที่พูดมี `voice` ID ล็อกไว้ใน `series.characters` ให้ใส่รหัสนั้นใน `shot.speaker` ทุกฉากที่ตัวละครนั้นพูด (ปกติให้เว้นว่าง `speaker: ""` เพื่อใช้เสียงพากย์หลักของโปรไฟล์ และใส่ `"clone-him"` / `"clone-she"` หรือเสียงอื่นเมื่อสลับตัวละคร พร้อมใส่ `say` หากต้องการกำหนดคำอ่านเฉพาะ)\n'
          : '- ปกติให้เว้นว่าง `speaker: ""` เพื่อใช้เสียงพากย์หลักของโปรไฟล์ และใส่ `"clone-him"` / `"clone-she"` เฉพาะฉากที่สลับเสียงตัวละครที่ 2 พร้อมใส่ `say` หากต้องการกำหนดคำอ่านเฉพาะ\n') +
        '- คำนวณเวลาต่อฉากให้พอดีเสียงพูด (ไม่ต่ำกว่า `จำนวนตัวอักษรไทย/11 + 0.8` วินาที และฉากสุดท้าย +1.4 วินาที)'
      : `Write natural spoken narration in ${project.language} for every shot.`,
    'Project Context JSON:\n' + JSON.stringify(context),
    'User Chapter / Story Input:\n' + JSON.stringify(chatHistory),
    'Return the complete, valid JSON object matching the required schema directly in your final response (do NOT duplicate it via write_file — Lemo Studio saves your structured JSON output automatically!).',
  ].filter(Boolean).join('\n\n');
}

export function makeVisualPrompt(project, target, style, dir, timeline, { isRevision, imageAllowed, engineFiles = [], engineApiDigest = '', vendorLibs = [], hasCastRig = false, styleMd = '', styleDigest = '', existingArt = [] }) {
  const indexPath = path.join(dir, 'index.html');
  const cutoutArt = style.artContract === 'cutout';
  const artBudgetRule = cutoutArt
    ? ' IMAGE BUDGET (the generator has a quota, a run that exhausts it produces no film): first list the distinct locations and the distinct character poses the ' + timeline.shots.length + ' shots really need, then generate ONE plate per distinct location and mood and ONE transparent actor layer per distinct pose, and point every shot that repeats them at the same file in manifest.json. Aim for at most ' + Math.max(8, Math.ceil(timeline.shots.length * 0.75)) + ' generated images in total. Save every image into ' + dir + '/art/ the moment it is generated, before requesting the next one, so a quota failure keeps the finished work. Generate the plates and actor layers for the opening shots first.' +
      (existingArt.length ? ' These finished images are ALREADY in ' + dir + '/art/ from an earlier attempt: ' + existingArt.join(', ') + '. Look at each one. Reuse it only if it fits a shot AND passes the painted-set and stroke-weight rules above; regenerate any plate that is a hairline architectural line drawing. Generate only what is missing or rejected, and do not regenerate a usable file.' : '')
    : '';
  const artReference = style.referenceLocked ? './art/style_reference.png' : './art/style_reference.jpg';
  const lockedArtRule = style.referenceLocked
    ? ' The visual references are LOCKED, not optional inspiration. Use ./art/source_reference_01.png for the actual clip’s character contour, body simplicity, clothing and eye grammar; ./art/source_reference_02.png for face, hair and line economy; ./art/source_reference_03.png and ./art/source_reference_04.png for the clip’s denser set detail and local painted colour patches. The clip frames take priority for character line and proportions. Use ./art/style_reference.png, the frame selected by the user, as a secondary reference for purposeful irregularity and density of set detail. Do not use the saved demo art as a line reference; it predates this revision. Do not copy any reference characters, house, wardrobe, props, text, watermark or plot. Character outlines should be a controlled near-black stroke about 2–3 px at 720p (3–4.5 px at 1080p) with slight human variation; do not exaggerate wobble and do not draw hairlines. SET PLATES ARE PAINTED, NOT OUTLINED: draw sofas, walls, concrete and foliage as flat colour shapes with mottled darker patches and no contour around each object; put heavier dark strokes only on frames and key edges (window mullions, door frames, stair edges); paint brick block by block with uneven dark mortar; draw foliage as angular green shards. Reject a plate that looks like a clean architectural line drawing with the same thin stroke on every window, stone course and shrub. Garments need visible collar/seam/cuff structure and a few pose-caused folds, not dense wrinkle patterns. Compare every generated full frame and actor/set crop against the references at film size; reject a generic smooth anime or vector variant. Before accepting a frame, check that walls, doors, rails, stairs, hands and props occupy physically consistent sides; a transfer through a barrier requires a visibly open reachable path. If the action cannot read in one shot, split it into shots.'
    : '';
  const timelinePath = path.join(dir, 'timeline.json');
  // Omit duplicate currentStoryboard because LOCKED VOICE-FIRST TIMELINE carries the exact shot list
  const context = buildContext(project, target, style, { includeStoryboard: false });
  const compactTl = compactTimelineForPrompt(timeline);
  const chatHistory = compactChatHistory(target.messages, { maxItems: 6, maxTotalChars: 2400, latestMaxChars: 1000, olderItemMaxChars: 260 });
  const usesThree = /three\.js|three\.module|webgl|3d/i.test(styleMd) || style.renderer === 'three';
  const usesCrt = /crt|vhs|ascii|silent|newsreel|found footage/i.test(style.name + ' ' + style.slug);

  const engineHint = cutoutArt
    ? '- Build the visual page as an image compositor. Load the original generated scene plates and transparent character poses from ./art/manifest.json. Canvas may position, crop, and animate those images; it MUST NOT draw character bodies, faces, hair, or architectural outlines with paths, rectangles, ellipses, or SVG.'
    : engineFiles.length
    ? 'PRE-STAGED REAL STYLE ENGINE MODULES ALREADY IN THIS FOLDER (IMPORT & BUILD ON TOP OF THEM — DO NOT REWRITE THE ENGINE FROM SCRATCH!):\n' +
      engineFiles.map(f => '- ' + f).join('\n') +
      (engineFiles.includes('./engine/post_ts.js')
        ? '\nSPEED & TOKEN RULE: The exact verified HD-2D engine API is documented below — DO NOT read `./engine/*.js`, `timeline.json`, `shots.json`, `STYLE.md`, or `SKILL.md`! Jump straight to writing clean modular files (`./art.js`, `./scenes.js`, and compact `index.html` powered by `/core/three/hd2d_boot.js`) inside `' + dir + '`!'
        : (engineApiDigest
            ? '\nAUTO-EXTRACTED ENGINE EXPORTS (DO NOT read `./engine/*.js` unless an exact signature is missing):\n' + engineApiDigest + '\nJump straight to crafting bespoke, story-specific scenes tailored 100% to the user’s topic!'
            : '\nRead ONLY the specific `./engine/` file you import (1 quick read max), then craft bespoke, story-specific scenes tailored 100% to the user’s topic!'))
    : '- Write clean, complete, showreel-grade code in ' + indexPath + ' (you can import `bootCanvas2d` from `/core/studio_shell.js` to skip ~120 lines of canvas/timeline/caption/window-hook boilerplate and focus 100% of your output on rich bespoke visuals!).';

  const threeHint = cutoutArt
    ? '- Draw only image layers with Canvas drawImage. Keep ctx.filter = none (never assign it), and do not use CSS/SVG filters, LUTs, grain, vignettes, bloom, or full-frame colour overlays.'
    : usesThree
    ? '- 3D / THREE.JS TOOLKIT AVAILABLE: ALWAYS include `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>` BEFORE module scripts! ' +
      (engineFiles.includes('./engine/post_ts.js')
        ? 'REAL 2.5D PIXEL ART (HD-2D) THREE.JS ENGINE IS STAGED IN `./engine/` — BUILD A 100% BESPOKE 3D DIORAMA WORLD FOR THIS EXACT STORY (NEVER import `./engine/chars.js` Wren/Keeper or recycle harbor/storm-cliff demo scenes! Draw custom characters, creatures, architecture, and worlds that match THIS story!):\n' +
          '  * EXACT VERIFIED API CHEAT-SHEET:\n' +
          '    - `./engine/post_ts.js`: `import { makePost } from "./engine/post_ts.js";`\n' +
          '      · Call `renderer.setSize(W, H, false);` then `const post = makePost(renderer, scene, camera, W, H, { ssaa: 1 });` (MUST pass numeric `W, H`! Use `ssaa: 1` for crisp fast 1080p/4K or `ssaa: 2` if <=1080p).\n' +
          '      · Returns `{ composer, dof, bloom, vig }` (NO `post.setSize` or `post.render`!). Configure: `post.dof.focus = 18; post.dof.aper = 4.5; post.dof.tiltAmt = 14; post.dof.tiltC = 0.48; post.dof.tiltW = 0.09; post.dof.tiltF = 0.28; post.dof.maxCoc = 20; post.bloom.strength = 0.30; post.bloom.threshold = 1.38; post.vig.uniforms.amt.value = 0.48;` (KEEP `bloom.strength <= 0.35`, `bloom.threshold >= 1.35`, and character sprite `emI <= 1.2` so faces NEVER whiteout!). Render with `post.composer.render()` inside `window.render(t)`!\n' +
          '    - `./engine/px.js`: `import { PX, ramp, hex, texOf, billboard, glow, ground, cobbles, rock, woodPlanks, plaster, shingles, mulberry } from "./engine/px.js";`\n' +
          '      · `const p = new PX(w, h);` methods: `p.set(x,y,c)`, `p.rect(x,y,w,h,c)`, `p.fill((x,y)=>c)`, `p.ellipse(cx,cy,rx,ry,(x,y,dx,dy)=>c)`, `p.poly(pts,(x,y)=>c)`, `p.line(x0,y0,x1,y1,c)`, `p.outline(0.32)` (dark selout border; optional 2nd arg `[r,g,b]` array, NEVER hex string). Color `c = hex("#rrggbb")` or `c = myRamp(v01, x, y)` from `ramp(["#dark",..., "#light"], 0.22)`.\n' +
          '      · `const canvas = p.done();` then `const tex = texOf(canvas);` (ALWAYS call `.done()` on `PX`! `texOf` sets `THREE.NearestFilter` crisp pixels!).\n' +
          '      · `const spriteMesh = billboard(tex, widthM, heightM, { em: emTex, emI: 1.5, shadow: true });` (bottom-anchored at `y=0`, casts real cut-out 3D shadows!).\n' +
          '      · `glow(hexStr, sizeM, intensity)` returns additive soft glow sprite; `ground(...)`, `cobbles(...)`, `rock(...)`, `woodPlanks(...)`, `plaster(...)`, `shingles(...)` return a **Canvas**.\n' +
          '    - `./engine/kit.js`: `import { mat, mesh, box, house, crate, barrel, fire, mats } from "./engine/kit.js";`\n' +
          '      · `mat(canvas, { rough: 0.9, mip: false, color: "#fff", em: emCanvas, emCol: "#fff", emI: 1.5 })` — CRITICAL: 1st arg MUST be a **Canvas** (e.g. `mat(rock(96,96,{seed:1}))` or `mat(p.done())`), NEVER a `THREE.Texture`!\n' +
          '      · `box(w, h, d, material)` creates bottom-anchored world-UV box; `mesh(geo, material)` applies world-space pixel UVs.\n' +
          '      · `house({ x, y: 0, z, w, h, d, rh, ry: 0, wall: "wall", roof: "roof", windows: [[wx, wy], ...] })` — MUST pass numeric `x, z` (otherwise `NaN`!), roof height key is `rh` (NOT `roofH`), and `windows` is array of `[x, y]` pairs.\n' +
          '    - `./engine/fx.js`: `import { sky, stars, sea, particles, rain, shaft, beamCard, flick } from "./engine/fx.js";`\n' +
          '      · `const s = sky({ top: "#070b1c", mid: "#16254a", hor: "#3a5270", moonCol: "#dfe8ff", moonI: 1 }); scene.add(s.mesh);` (takes 1 options object!).\n' +
          '      · `const st = stars(600, 3, { px: 3 }); scene.add(st);` (takes `(count, seed, opts)`).\n' +
          '      · `const w = sea(600, { deep: "#050c18", shallow: "#112640", crest: "#3a6286", ppm: 10 }); scene.add(w.mesh);` (update `w.u.t.value = t; w.u.camPos.value.copy(camera.position);`).\n' +
          '      · `const pt = particles(n, (i, t, tmp) => { tmp.x = ...; tmp.y = ...; tmp.z = ...; tmp.a = 1; tmp.s = 1; tmp.r = 1; tmp.g = 0.8; tmp.b = 0.3; }, { scale: 1, soft: 1 });` — 2nd arg MUST be callback `(i, t, tmp) => void`! Call `pt.userData.update(t)` inside render.\n' +
          '      · `const rn = rain(n, [x0, y0, z0, x1, y1, z1], { color: "#9fb4d0", opacity: 0.35, speed: 22 });` — 2nd arg MUST be 6-number array! Call `rn.userData.update(t)`.\n' +
          '      · `beamCard(len, w0, w1, "#ffd28a", { k: 0.5, fall: 1.2 })`, `shaft(len, r0, r1, "#ffd28a", { k: 0.25 })`, `flick(t, seed)`.\n' +
          '  * MODULAR SPEED ARCHITECTURE (IMPORTANT): Write 3 fast focused files inside `' + dir + '` instead of 1 giant file:\n' +
          '    1) `' + path.join(dir, 'art.js') + '` (~180–280 lines): pixel-art sprite builders using `PX` + `ramp` + `texOf` + `billboard` for EVERY character, creature, prop, and effect in this story (with 2–3 animation frames where moving; cap character `emI <= 1.2` so faces remain crisp!).\n' +
          '    2) `' + path.join(dir, 'scenes.js') + '` (~220–340 lines): distinct 3D diorama Group builders (one per story location/era!) with lighting palettes, sky, terrain, buildings/nature/structures, particles, and deterministic `update({ t, shot, idx, localT, frac, camera, post })`. CAMERA SIGHTLINE CLEARANCE: keep the cone between camera and every hero/speaker 100% clear of trees, pillars, walls, or foreground props so characters are NEVER blocked!\n' +
          '    3) `' + indexPath + '` (~45–90 lines — FAST!): import `{ bootHd2d } from "/core/three/hd2d_boot.js"` + `{ makePost } from "./engine/post_ts.js"` + your `./scenes.js`! `bootHd2d({ makePost, ratio: "' + project.ratio + '", captions: ' + String(project.captions !== false) + ', captionStyle: "' + (project.captionStyle || 'kinetic') + '", buildScenes, drawOverlay })` automatically handles WebGLRenderer, ACES tone mapping, shadows, `makePost`, `./timeline.json`, Thai Kinetic/Clean captions, `window.DUR`, `window.EV`, `window.TEXTS`, `window.render`, and `window.READY = true`!'
        : engineFiles.includes('./engine/post_cozy.js')
          ? 'COZY PAINTED DIORAMA (2.5D MATTE CLAY/WOOD + CHIBI STANDEES) — BESPOKE STORYBOOK ARCHITECTURE:\n' +
            '  * Import Three.js via importmap + your staged `./engine/` modules:\n' +
            '    - `./engine/post_cozy.js`: `makeCozyPost(renderer, scene, camera, W, H, { ssaa: 1.5, ao: true, tiltAmt: 8.5, grainAmt: 0.015 })` -> returns `{ composer, dof, bloom, vig, focusOn }`. Cutout-safe GTAO automatically skips any mesh with `mesh.userData.isCutout = true` (ZERO dark AO rectangle around 2D standees!).\n' +
            '    - `./engine/diorama_kit.js`: `makePaintedTex`, `makeMatteMat`, `createMoodRig(scene, renderer, post)` (`day` / `dusk` / `night`), `addLanternPost`, `addSculptedTree`, `addStoneArch`, `addCozyCottage`, `addLightShafts`, `addFloatingMotes`, `addGlowSprite`.\n' +
            '    - `./engine/chibi_actor.js`: `createChibiActor(scene, opts)` for charming 2.5-head Chibi cutout standees (or custom Canvas2D Chibi standees with warm chocolate ink, pastel gouache fills, cream cutout rim, `transparent: false, alphaTest: 0.48`, `MeshDepthMaterial` silhouette shadows, and `userData.isCutout = true`).\n' +
            '  * STRICTLY ZERO PIXEL ART, ZERO NEAREST-FILTER DITHER, ZERO GLOSSY PLASTIC, ZERO RPG DIALOGUE BOXES unless requested! Every 3D surface is smooth matte painted clay/wood/stone (`roughness ~0.92`) under two-temperature light, shadow-casting practical lamps, and warm rounded Thai kinetic captions.'
          : 'For 3D polish, you may consult `.agents/skills/threejs-cinematic-3d/SKILL.md` and use `/core/three/post.js` (DoF + GTAO + Bloom + 2x SSAA) + Poly Haven 2K HDRIs at `/core/assets/polyhaven/photo_studio_loft_hall_2k.hdr` and `/core/assets/polyhaven/lythwood_lounge_2k.hdr`.')
    : '- 2D MOTION CRAFT: You may consult `.agents/skills/motion-craft-canvas/SKILL.md` for showreel-grade Canvas 2D / SVG / GSAP / Rough.js / p5.brush techniques.';

  const crtHint = usesCrt
    ? '- RETRO POST-PROCESSING AVAILABLE: `/core/post/crt.js` (WebGL2 CRT/VHS scanlines, bloom, tracking noise) can be imported if it fits this style.'
    : '';

  const vendorHint = vendorLibs.length
    ? '- OFFLINE CREATIVE CODING LIBRARIES AVAILABLE: ' + vendorLibs.join(', ') + ' (e.g., `rough.js` for hand-drawn sketch/whiteboard lines, `gsap` for deterministic timelines via `tl.time(t)`, `p5.brush` for GPU watercolor/oil/charcoal brushes).'
    : '';

  const castHint = cutoutArt
    ? '- SERIES VISUAL CONTINUITY: Keep the same generated face, hair, outfit, and body proportions across shot actor PNGs. Reuse image assets when a pose recurs; do not make a procedural cast.js rig.'
    : hasCastRig
    ? '- SERIES VISUAL CONTINUITY: Shared character rig/palette from previous episodes is staged at `./cast.js`. Import or reuse its exact character proportions, colors, and props so characters look identical across episodes!'
    : isContinuitySeries(project)
      ? `- SERIES VISUAL CONTINUITY: Write shared recurring character colors, proportions, and sprite/draw builders into \`./cast.js\` inside \`${dir}\` and import \`./cast.js\` from \`index.html\`/\`art.js\` so Episodes 2+ reuse the exact same character rig!`
      : isSeriesType(project.type)
        ? '- SERIES VISUAL CONTINUITY: Keep character colors, proportions, and design constants cleanly grouped at the top of the script so future episodes can stay visually consistent.'
        : '';

  const captionRule = cutoutArt && project.captions !== false
    ? '  5. WEBTOON SUBTITLES: use compact dark translucent band at bottom centre, white bold Thai sans with dark stroke, at most two short lines. No word-by-word yellow highlight. Keep faces, hands, and key props above it.'
    : project.captions !== false
    ? ((project.captionStyle || 'kinetic') === 'kinetic'
        ? '  5. SHORT-FORM KINETIC SUBTITLES ENABLED: use `drawKineticCaption(ctx, shot, t, { width: W, height: H, ratio: "' + project.ratio + '" })` from `/core/lib.js` on every spoken shot (automatically syncs word highlights to Whisper `shot.words` in timeline.json with Thai `Intl.Segmenter` fallback and stays inside safe zones!).'
        : '  5. CLEAN BURNED-IN SUBTITLES ENABLED: show clean, readable, style-matched subtitles during `[shot.voiceStart, Math.min(shot.end - 0.12, shot.voiceEnd + 0.30)]` using `drawSafeSubtitle` from `/core/lib.js` so Thai text NEVER overflows or clips!')
    : '  5. Burned-in subtitles DISABLED (`captionsEnabled: false`): do NOT draw subtitle bars on canvas (only draw intentional in-scene titles/labels that belong to the visual design).';

  const ratioRule = project.ratio === '9:16'
    ? '  2b. TRUE 9:16 VERTICAL COMPOSITION: NEVER hardcode 1280x720 and letterbox! Design natively for vertical `innerWidth x innerHeight`, using `safeZone(w, h, "9:16")` from `/core/lib.js` so titles, subjects, and subtitles stay inside safe margins.'
    : '  2b. TRUE RESPONSIVE COMPOSITION: Fill the full `innerWidth x innerHeight` viewport natively with zero letterboxing.';

  return [
    'HEADLESS LEMO STUDIO VISUAL BUILDER — FULL-QUALITY BESPOKE SCENE MODE:',
    '- Do NOT ask questions. Do NOT call ask_question.',
    '- Do NOT run ANY shell commands (NO still.mjs, NO video.mjs, NO readcheck.mjs, NO sheet.py, NO tts, NO ffmpeg, NO fetch_demo.sh). Lemo Studio runs QA checks, rendering, voiceover, music, SFX, and muxing automatically.',
    '- ZERO-WASTE TOKEN RULE: Do NOT call read_file on `timeline.json`, `shots.json`, `STYLE.md`, `SKILL.md`, or `./engine/*.js` — all shot timings, style rules, and engine APIs are ALREADY inline below! Write your files directly in minimal turns.',
    `- ACTIVE STYLE AUTHORITY (${style.name} · ${style.slug}): Render 100% strictly in "${style.name}" using ONLY its staged ./engine/ modules and visual grammar below. If any storyboard shot's "visual" field mentions a different/older medium (such as "HD-2D", "pixel-art", "pixel sprite", "RPG dialogue box", "watercolor", etc.), KEEP that shot's story, setting, subjects, and camera move, but TRANSLATE 100% of the rendering, materials, lighting, and characters into "${style.name}"!`,
    style.referenceLocked
      ? '- EXISTING STORYBOARD REUSE: The storyboard was written before the visual references were locked. Preserve each shot’s plot, dialogue, place, cast, action and camera intent, but treat its visual-style adjectives (such as crisp lines, straight geometry, generic flat art or panel presentation) as obsolete. The locked source-video crops and STYLE.md override those older look descriptions. Do not regenerate or rewrite the storyboard just to change the art style.'
      : '',
    cutoutArt
      ? '- STORY-LED LOOK: Preserve the source artwork pixels and ink without a post filter. For EACH shot, derive the set palette and practical light from its described location, time, weather, and event in the timeline. Put rain, lightning, flood water, or other physical effects on local layers at their actual depth; keep the actor line and flat skin readable. A bright safe interior, overcast villa exterior, and dark flooded basement must look different because of their sets and events, not one clip-wide grade. Never apply a line filter or global lookPreset to the characters.'
      : '- VISUAL POLISH RULES: (a) CAMERA SIGHTLINE CLEARANCE — keep trees, pillars, walls, and foreground props out of the camera-to-subject sightline so main characters/faces are NEVER obstructed; (b) ANTI-WHITEOUT — keep bloom subtle (`strength <= 0.35`, `threshold >= 1.35`) and character emissive `<= 1.2` so faces never clip to solid white.',
    '- Write ' + indexPath + ' (plus optional modular `./art.js` & `./scenes.js` inside `' + dir + '` if splitting a rich multi-scene film) and STOP IMMEDIATELY once ' + indexPath + ' is written.',
    engineHint,
    '- Voiceover audio has ALREADY been recorded and measured! At runtime in `index.html`, load `./timeline.json` via `const TL = await fetch("./timeline.json").then(r => r.json());` (contains exact shot timestamps, clean Thai `voice` strings, AND Whisper `words[]` for `drawKineticCaption`) — do NOT hardcode long Thai narration strings or word arrays inside `index.html`!',
    engineFiles.includes('./engine/post_ts.js')
      ? '- All core HD-2D rules and exact APIs are provided above — jump straight to writing `./art.js`, `./scenes.js`, and `index.html` (only peek at `./engine/` if you need an unlisted helper)!'
      : styleDigest
        ? '- Style Craft Digest (complete grammar for this style — skip reading STYLE.md unless you need a rare detail):\n' + styleDigest
        : '- Read ' + path.join(styleFolder(style), 'STYLE.md') + ' once to match its visual grammar, palette, typography, camera moves, and native transitions.',
    threeHint,
    cutoutArt ? '' : crtHint,
    cutoutArt ? '' : vendorHint,
    castHint,
    'Project Context JSON:\n' + JSON.stringify(context),
    'LOCKED VOICE-FIRST TIMELINE (EXACT TIMESTAMPS — loaded at runtime from ./timeline.json, words[] omitted here to keep prompt lean):\n' + JSON.stringify(compactTl),
    chatHistory.length ? 'Recent User Chat Notes:\n' + JSON.stringify(chatHistory) : '',
    isRevision
      ? 'A previous version is staged at ' + indexPath + '. Prefer targeted `edit_file` changes to update it cleanly for the new timeline/notes instead of rewriting unchanged modules from scratch.'
      : 'Create the complete ' + indexPath + ' locked to the exact timeline above in a single clean pass.',
    'REQUIRED OUTPUT FILE (EXACT ABSOLUTE PATH): ' + indexPath,
    '- Self-contained HTML5 Canvas 2D / WebGL / SVG page exporting:\n' +
      '  1. window.DUR = ' + timeline.totalDuration + '; (MUST equal exact totalDuration)\n' +
      '  2. window.render = (t) => { ... }; (100% deterministic, zero Math.random() inside render, zero blank/black frames)\n' +
      ratioRule + '\n' +
      '  3. window.READY = true; (set ONLY after document.fonts.ready and frame 0 rendered)\n' +
      '  4. FIRST 2-SECOND HOOK & SHOT SYNC: Frame 0 MUST already display an engaging, mid-motion visual hook (NEVER fade up from empty/black!). Sync every shot cleanly to `[shot.start, shot.end]` in timeline.json with crisp medium-native transitions.\n' +
      captionRule + '\n' +
      '  6. Export `window.TEXTS = (t) => [...]` returning active visible title/label boxes `{ id, text, x0, y0, x1, y1 }` (in viewport px; omit spoken subtitle bars or mark them `pass: true`) so automated `readcheck.mjs` can verify legibility, AND export `window.EV = [{ t, type, gain }]` for major visual impacts/transitions (valid types: whoosh, click, pop, thump, crash, creak, ding, ignite, rumble, roar, quindar, heartbeat, step, clack) so Lemo Studio synthesizes frame-synced Foley SFX!\n' +
      '  7. During the final ' + timeline.outroHold + 's outro hold after the last spoken word ends, keep the closing visual alive (gentle camera drift / settling motion) so the film finishes gracefully.\n' +
      '  8. Load `/core/lib.js` and `/core/fonts/fonts.css` (includes Prompt, IBM Plex Sans Thai, Noto Sans Thai, plus Thai serif/handwritten/display OFL fonts when installed) and await `document.fonts.ready`.',
    cutoutArt
      ? `MANDATORY IMAGE-BACKED CUTOUT ART CONTRACT: Before writing index.html, invoke your built-in image-generator using ${artReference} as the APPROVED LINE-STYLE REFERENCE.${lockedArtRule} Generate original artwork for this story: clean empty background plates and transparent PNG character pose layers at matching 16:9 canvas coordinates. Preserve the reference's economical hand-inked near-black contours with subtle human variation, flat muted opaque fills, shallow hand-inked architecture, small simple faces, and plausible figure scale. NO geometric vector-puppet bodies, uniform machine outlines, glossy anime shading, airbrushed character gradients, bloom, vignette, grain, or printed text. Author each plate's colour and lighting from that shot's story action; do not reuse one mood filter across the film. Save files under ${dir}/art/ and write ./art/manifest.json with {"shots":[{"plate":"./art/shot_01_plate.png","actors":["./art/shot_01_actors.png"]}, ...]} for EXACTLY ${timeline.shots.length} shots; reusable files may appear in multiple shots. Actor PNGs must have transparent background and retain their intended position and scale relative to each plate. index.html MUST fetch './art/manifest.json', preload all referenced images, then draw the plate and actors with drawImage in that order, without ctx.filter or CSS filter. Use held poses, tiny stepped changes, restrained camera moves, hard cuts, and subtitles. ${artBudgetRule} Do not write index.html until the art exists. If image generation fails, report failure; never substitute code-drawn people or scenery.`
      : imageAllowed
      ? 'AI IMAGE GENERATION UNLOCKED FOR ALL STYLES: You may freely invoke your built-in `image-generator` subagent to generate consistent character art, rich illustrated backgrounds, or cinematic scene plates, copy/save them directly into `' + dir + '/art/` (loaded via `./art/...`), and animate them smoothly on canvas with parallax, particles, and camera moves! (Also supports Canvas 2D / WebGL / SVG / staged `./engine/` / `/core/vendor/` and `./assets/`.)'
      : 'Draw visuals in code (Canvas 2D / WebGL / SVG / staged `./engine/` / `/core/vendor/`) or use uploaded files under `./assets/`.',
    'When ' + indexPath + ' is written on disk, stop immediately and reply with 1–2 concise Thai sentences summarizing the visual direction (plain text only, no file paths or markdown links).',
  ].filter(Boolean).join('\n\n');
}

export function makeAiCinemaArtPrompt(project, target, style, dir, timeline, { styleDigest = '', hasSeriesSheet = false } = {}) {
  const artDir = path.join(dir, 'art');
  const manifestPath = path.join(artDir, 'manifest.json');
  const isStickman = style.slug === 'stick-explainer' || project.lookPreset === 'vibrant-toon';
  const ratioDesc = project.ratio === '9:16'
    ? '9:16 vertical portrait framing'
    : project.ratio === '1:1'
      ? '1:1 square framing'
      : '16:9 widescreen landscape framing';

  const styleDirection = isStickman
    ? 'Stylized 2D Stickman Cartoon Characters inside Detailed 3D Pixar-grade Environments: every character has a large round white head, thick crisp black ink outlines, simple expressive cartoon face with black oval eyes, slender stick-figure body/limbs, distinct role-specific hoodie/outfit/accessories. ALL-STICKMAN RULE: every character in the world MUST be a 2D thick-outlined stickman (NEVER realistic humans or 3D humans). Only environments/props use rich 3D cinematic lighting, soft cel shading, vibrant colors, and shallow depth of field.'
    : styleDigest
      ? `Match the visual identity of "${style.name}" (${style.category}) rendered as rich full-bleed cinematic illustrations:\n${styleDigest}`
      : `Match the visual identity of "${style.name}" (${style.category}) — read ${path.join(styleFolder(style), 'STYLE.md')} briefly for palette, lighting, texture, and artistic medium, rendered as rich full-bleed cinematic illustrations.`;

  const sheetStep = hasSeriesSheet
    ? `  1. SERIES CHARACTER SHEET ALREADY STAGED: \`art/character_sheet.png\` (${path.join(artDir, 'character_sheet.png')}) is ALREADY staged from previous episodes of this series — DO NOT regenerate \`character_sheet.png\`; instead reuse \`./art/character_sheet.png\` directly as the locked reference for every shot!`
    : `  1. First generate 1 Character & Style Reference Sheet at ${path.join(artDir, 'character_sheet.png')} (${ratioDesc}) locking the exact characters and art style below.`;

  const chars = (project.series?.characters || []).length
    ? project.series.characters.map((c, i) => `- CHAR_${i + 1} (${c.name}): ${c.appearance || 'Consistent signature look'}`).join('\n')
    : 'Lock 1–2 consistent main characters with identical outfits, colors, and proportions across every shot.';

  const shotList = (timeline.shots || []).map((sh, i) =>
    `${i + 1}. File: ${path.join(artDir, `shot_${String(i + 1).padStart(2, '0')}.png`)} | Title: ${sh.title || 'Scene ' + (i + 1)} | Visual: ${sh.visual || sh.voice || 'Dynamic action scene'}${sh.camera ? ` | Camera: ${sh.camera}` : ''}${sh.mood ? ` | Mood: ${sh.mood}` : ''}`
  ).join('\n');

  return [
    'HEADLESS LEMO STUDIO 2.5D AI CINEMA ART DIRECTOR — FAST IMAGE-ONLY MODE:',
    '- Do NOT ask questions. Do NOT write index.html. Do NOT run shell commands. Lemo Studio automatically compiles your generated images into a smooth 30fps 2.5D animated film with camera moves, whip-pan transitions, parallax particles, Thai kinetic captions, and cinema audio.',
    `- Your ONLY job is to generate consistent high-resolution scene artwork using your built-in \`image-generator\` subagent and save every file into ${artDir}:`,
    sheetStep,
    `  2. Next generate ALL ${(timeline.shots || []).length} shot keyframes (${ratioDesc}) using the exact file paths below — you may invoke \`image-generator\` subagents in parallel (2–3 at a time) referencing character_sheet.png so characters, outfits, lighting, and palette stay 100% consistent across every shot!`,
    '  3. CRITICAL ART RULES: Full-bleed cinematic framing, active mid-motion poses (never stiff staring at camera), ZERO embedded text, ZERO subtitles, ZERO speech bubbles, ZERO watermarks, ZERO grid borders.',
    `  4. Copy/verify every generated image exists at its exact target path inside ${artDir}, then write ${manifestPath} containing valid JSON: {"characterSheet":"./art/character_sheet.png","shots":["./art/shot_01.png", ...]} and STOP IMMEDIATELY.`,
    'ART STYLE LOCK:\n' + styleDirection,
    'CHARACTER IDENTITY LOCK:\n' + chars,
    'REQUIRED SHOT IMAGES:\n' + shotList,
    'When ' + manifestPath + ' is written on disk, stop immediately and reply with 1 concise Thai sentence.',
  ].join('\n\n');
}

export function makeDiscussPrompt(project, target, style, { styleDigest = '' } = {}) {
  const context = buildContext(project, target, style, { includeStoryboard: false });
  if (target.shots?.length) {
    context.storyboardOutline = target.shots.map((s, i) => `${i + 1}. ${s.title} (${s.seconds}s): ${String(s.voice || s.visual || '').slice(0, 90)}`);
  }
  const chatHistory = compactChatHistory(target.messages, { maxItems: 12, maxTotalChars: 6500, latestMaxChars: 3500, olderItemMaxChars: 420 });
  const isThai = /ไทย|thai|th/i.test(String(project.language || 'ไทย'));
  return [
    'HEADLESS LEMO STUDIO CREATIVE DIRECTOR CHAT (CONVERSATIONAL MODE):',
    '- Do NOT run shell commands. Do NOT edit or write any files. Do NOT call ask_question.',
    '- You are the user’s personal Creative Film Director inside Lemo Studio, chatting directly with them like a trusted collaborator.',
    isThai
      ? '- ตอบเป็นภาษาไทยที่เป็นกันเอง กระชับ อ่านง่าย เว้นบรรทัดแบ่งข้อชัดเจน (ห้ามใช้สัญลักษณ์ ### หรือ ---) เหมือนผู้กำกับคู่ใจนั่งคุยด้วยกัน: ช่วยคิดพล็อต หามุกเปิดคลิป (Hook) แนะนำฉาก/ไบโอม หรือปรับบทพูดให้เฉียบขึ้น แล้วปิดท้ายสั้นๆ ว่าถ้าโอเคแล้วกดปุ่ม "ยืนยันแนวนี้ → วางสตอรีบอร์ดเลย" ด้านล่างได้ทันที หรือพิมพ์บอกให้ปรับแก้ต่อได้เลย'
      : `- Reply naturally, concisely, and creatively in ${project.language} as the user's film director collaborator with clean short paragraphs (no raw ### headings).`,
    styleDigest ? 'Selected Style Digest:\n' + styleDigest : '',
    seriesContinuityRules(project, target, context, { forPlan: false }),
    'Current Project State:\n' + JSON.stringify(context),
    'Conversation History (reply directly to the latest user message):\n' + JSON.stringify(chatHistory),
  ].filter(Boolean).join('\n\n');
}

export function makeShotRevisePrompt(project, target, style, dir, timeline, shotIdx, note = '', editableFiles = []) {
  const indexPath = path.join(dir, 'index.html');
  const shots = timeline?.shots || [];
  const sh = shots[shotIdx] || shots[0] || {};
  const shotNum = shotIdx + 1;
  const shotId = sh.id || ('s' + String(shotNum).padStart(2, '0'));
  const fileList = editableFiles.length ? editableFiles.map(f => path.join(dir, f)).join(', ') : indexPath;
  const userNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 1000) || 'Improve framing, character visibility, lighting clarity, and smooth deterministic motion for this shot.';
  return [
    'HEADLESS LEMO STUDIO SURGICAL SINGLE-SHOT REVISION MODE:',
    '- Do NOT ask questions. Do NOT run shell commands. Do NOT rewrite unrelated shots or touch voice timing.',
    '- Existing working project files in this run folder: ' + fileList,
    `- TARGET SHOT ONLY: Shot #${shotNum} (${shotId} · "${sh.title || ''}" · exact time range [${sh.start}s, ${sh.end}s], duration ${sh.seconds}s).`,
    '- Shot visual brief: ' + (sh.visual || '(keep existing scene concept)'),
    '- Shot voice/caption: ' + (sh.voice || '(none)'),
    '- DIRECTOR REVISION NOTE FOR THIS SHOT: ' + userNote,
    style.artContract === 'cutout'
      ? '- RULES: (1) Revise ONLY Shot #' + shotNum + ' and keep window.DUR = ' + timeline.totalDuration + '; (2) preserve generated plate and transparent actor layers in art/manifest.json, generating new art for this shot if its picture changes; (3) preserve the approved ink with no ctx.filter, CSS filter, grain, vignette, glow, or whole-frame colour grade; (4) choose set light and physical effects from this shot’s story action; (5) leave other shots untouched.'
      : '- RULES: (1) Edit ONLY Shot #' + shotNum + ' using targeted `edit_file` changes; (2) Keep `window.DUR = ' + timeline.totalDuration + '` exact; (3) Keep camera-to-subject sightline 100% clear (no trees/props blocking characters) and bloom subtle (`strength <= 0.35`, `threshold >= 1.35`, character `emI <= 1.2`); (4) Keep all other shots completely untouched.',
    '- Stop immediately after applying the targeted edit and reply with 1 short Thai sentence describing what was fixed in Shot #' + shotNum + '.',
  ].join('\n\n');
}

export function makeRepairPrompt(indexPath, timeline, qaIssues, sourceFiles = []) {
  const dir = path.dirname(indexPath);
  const editable = sourceFiles.length
    ? sourceFiles.map(f => '- ' + path.join(dir, f)).join('\n')
    : '- ' + indexPath;
  return [
    'HEADLESS LEMO STUDIO VISUAL REPAIR — FAST TARGETED FIX:',
    '- Do NOT run shell commands. Do NOT ask questions. Fix ONLY the specific defects found by automated pre-flight QA and STOP immediately.',
    '- TOKEN EFFICIENCY RULE: Use `edit_file` for surgical patches on ONLY the failing lines/functions (NEVER rewrite entire 500-line files with `write_file`!).',
    'SOURCE FILES IN THIS FILM (inspect & patch whichever file contains the bug):\n' + editable,
    'DETECTED QA DEFECTS:\n' + qaIssues.map((x, i) => `${i + 1}. ${x}`).join('\n'),
    'LOCKED TOTAL DURATION: window.DUR MUST equal ' + timeline.totalDuration,
    'Patch the affected file(s) directly to fix every defect above while preserving the artwork and shot timing, then reply with 1 concise Thai sentence.',
  ].join('\n\n');
}

export function parseStreamEvents(stdout) {
  const lines = stdout.split('\n').map(l => l.trim()).filter(Boolean);
  let resultObj = null;
  let deltaText = '';
  let usage = null;
  const extractUsage = obj => {
    const u = obj?.usage || obj?.stats?.usage || obj?.token_usage || obj?.metrics?.usage;
    if (!u || typeof u !== 'object') return null;
    const input = Number(u.input_tokens ?? u.inputTokens ?? u.prompt_tokens ?? u.promptTokens ?? 0);
    const output = Number(u.output_tokens ?? u.outputTokens ?? u.completion_tokens ?? u.completionTokens ?? 0);
    const cached = Number(u.cache_read_input_tokens ?? u.cached_tokens ?? u.cachedTokens ?? 0);
    if (input > 0 || output > 0) return { input, output, cached };
    return null;
  };
  for (const line of lines) {
    if (!line.startsWith('{')) continue;
    try {
      const ev = JSON.parse(line);
      const u = extractUsage(ev) || extractUsage(ev.result) || extractUsage(ev.step_update);
      if (u) usage = u;
      if (ev.event === 'result' && ev.result && typeof ev.result === 'object') {
        resultObj = ev.result;
      } else if (ev.event === 'step_update' && ev.step_update?.text_delta) {
        deltaText += ev.step_update.text_delta;
      } else if (ev.status && (ev.response !== undefined || ev.error !== undefined)) {
        resultObj = ev;
      }
    } catch { /* skip non-JSON line */ }
  }
  if (resultObj) {
    const respStr = typeof resultObj.response === 'string'
      ? resultObj.response
      : (resultObj.structured_output ? JSON.stringify(resultObj.structured_output) : deltaText);
    return {
      status: resultObj.status || 'SUCCESS',
      response: respStr || '',
      structuredOutput: resultObj.structured_output || null,
      usage: usage || extractUsage(resultObj),
      error: typeof resultObj.error === 'string' ? resultObj.error : (resultObj.error?.message || ''),
    };
  }
  try {
    const single = JSON.parse(stdout.trim());
    const obj = single.result && typeof single.result === 'object' ? single.result : single;
    return {
      status: obj.status || 'SUCCESS',
      response: typeof obj.response === 'string' ? obj.response : '',
      structuredOutput: obj.structured_output || null,
      usage: usage || extractUsage(obj),
      error: typeof obj.error === 'string' ? obj.error : '',
    };
  } catch {
    return deltaText ? { status: 'SUCCESS', response: deltaText, structuredOutput: null, usage, error: '' } : null;
  }
}

export function describeStreamEvent(line, role) {
  if (!line.startsWith('{')) return null;
  try {
    const ev = JSON.parse(line);
    const su = ev.step_update || ev;
    const stepType = String(su.step_type || ev.type || '');
    const raw = JSON.stringify(su);
    if (/view_file|read_file/i.test(raw) || /STYLE\.md/i.test(raw)) {
      return role === 'plan' ? 'กำลังอ่านเอกลักษณ์สไตล์เพื่อวางฉาก…' : 'กำลังอ่านคู่มือสไตล์และเตรียมองค์ประกอบภาพ…';
    }
    if (/generate_image|image-generator|invoke_subagent/i.test(raw)) {
      return 'กำลังสร้างภาพประกอบเฉพาะสไตล์…';
    }
    if (/write_to_file|write_file|replace_file_content|edit_file/i.test(raw) || /index\.html/i.test(raw)) {
      return role === 'plan' ? 'กำลังเขียนโครงสตอรีบอร์ด…' : 'กำลังเขียนโค้ดฉากภาพและแอนิเมชัน…';
    }
    if (/shots\.json/i.test(raw)) return 'กำลังจัดเรียงฉากลงสตอรีบอร์ด…';
    if (stepType === 'thinking' || /thinking/i.test(stepType)) {
      return role === 'plan' ? 'กำลังเรียบเรียงโครงเรื่องและจังหวะ…' : 'กำลังออกแบบมุมกล้องและจังหวะการเคลื่อนไหว…';
    }
    if (stepType === 'agent_response' && su.state === 'DONE') {
      return role === 'plan' ? 'กำลังสรุปสตอรีบอร์ด…' : 'กำลังตรวจสอบความสมบูรณ์ของฉากภาพ…';
    }
  } catch { /* ignore */ }
  return null;
}
