/**
 * Antigravity Prompt Builders & NDJSON Stream Parsers for Lemo Studio.
 * Extracted from studio/jobs.mjs to keep job orchestration focused and maintainable.
 */
import path from 'node:path';
import { normalizeAudioMode, ratios, styleFolder } from './store.mjs';
import { buildCastContextForEpisode } from './cast-engine.mjs';

const PAPER_DIORAMA = 'cozy-paper-diorama';
const paperSpeakerRule = '- COZY PAPER DIALOGUE: Put [actor:cast-slug] in visual for the person actually speaking, or [narrator] for off-screen narration. Keep the exact spoken words in voice and the synthesis voice ID in speaker. Plan one line source per shot. For action that continues within the shot, describe meaningful card changes inside that shot (for example speak, glance, turn, walk and settle). Plan separate cues for facial reaction and dialogue, and choose props required by the story.';
const storyAudioRule = '- Sound direction: set scoreBeat only at a musical change (open, build, hold, reveal, resolve, mute). Use a blank scoreBeat to keep the music flowing. Set ambience to rain, rain-inside, wind, night, room or silence if the environment is known. Keep the same ambience through cuts in the same acoustic space. In sfx describe the visible action and its material. For a few story-important sounds, add foley entries with at (fraction of this shot, 0 inclusive to 1 exclusive), type, material, distance and optional accent. Supported recorded examples: paper_flip, step on wood, knock on wood, impact on metal, latch, crank. Only plan sounds of actions actually seen or heard in the shot.';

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
      if (sh.scoreBeat) row.scoreBeat = sh.scoreBeat;
      if (sh.ambience) row.ambience = sh.ambience;
      if (sh.foley?.length) row.foley = sh.foley;
      if (sh.sfx) row.sfx = sh.sfx;
      if (sh.speaker) row.speaker = sh.speaker;
      if (sh.visualType && sh.visualType !== 'code') row.visualType = sh.visualType;
      return row;
    }),
  };
}

export function buildContext(project, target, style, { includeStoryboard = true, existingRigSlugs = [] } = {}) {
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
  if (project.type === 'series') {
    const curNum = Number(target.number) || 1;
    const focusParts = [
      target.title || '',
      target.summary || '',
      ...(target.messages || []).slice(-3).map(m => m?.text || ''),
      ...(target.shots || []).map(s => `${s.title || ''} ${s.visual || ''} ${s.voice || ''}`),
    ];
    const castCtx = buildCastContextForEpisode(project.series?.characters || [], curNum, {
      focusText: focusParts.join(' '),
      existingRigSlugs,
    });
    context.series = {
      premise: project.series?.premise || '',
      activeCast: castCtx.activeCast,
      ...(castCtx.backgroundCast.length ? { backgroundCast: castCtx.backgroundCast } : {}),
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
      if (s.scoreBeat) row.scoreBeat = s.scoreBeat;
      if (s.ambience) row.ambience = s.ambience;
      if (s.foley?.length) row.foley = s.foley;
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
    pacingRule,
    ratioRule,
    autoExpandNote,
    hd2dNote,
    style.slug === PAPER_DIORAMA ? paperSpeakerRule : '',
    isRevisionNote,
    '- Every shot must connect smoothly to the next (Hook -> Build -> Turn -> Resonant Ending with >=1.25s visual hold on final shot).',
    '- Fill optional director fields when helpful: `camera` (e.g. "slow push-in", "overhead pan"), `mood` (e.g. "mysterious", "tense", "warm"), `sfx` (e.g. "palette knife scrape", "soft whoosh"), `speaker` (leave `""` for main project voice; only specify a secondary voice or `"none"` when switching characters/silent shots — if a series character has a bound `voiceId` in `series.activeCast`, use that exact `voiceId` or put their `slug` in `character`), `say` (phonetic pronunciation override if needed).',
    normalizeAudioMode(project.audioMode) === 'story' ? storyAudioRule : '',
    project.type === 'series'
      ? 'LIVING CAST CONTINUITY & AUTO-UPDATE RULES (SERIES ONLY — ZERO EXTRA CALLS):\n' +
        '- Check `series.activeCast` and `series.backgroundCast` carefully BEFORE planning! Respect every character’s status as of this EP (if a character is marked `status: "dead"`, DO NOT depict them alive in the present timeline — flashback/ghost/memory only!).\n' +
        '- Populate `characterUpdates[]` in your JSON output for EVERY meaningful character appearing or changing in this EP:\n' +
        '  1) NEW CHARACTER: if a named/important character (`importance: "main" | "supporting" | "minor"`) is NOT in `activeCast` or `backgroundCast`, emit them with `name`, `aliases` (Thai/Eng/nicknames), `role`, `importance`, concrete visual `appearance` (hair, outfit, colors, signature props), `voiceNote`, `status: "alive"` (or actual status after this EP), `faction`, `relationships`.\n' +
        '  2) EXISTING CHARACTER (NEVER DUPLICATE!): match by exact `slug` and `name` from `activeCast`/`backgroundCast`. Emit an update ONLY if something changed in this EP: death (`status: "dead"`, `cause`, `location`, `how`, `killerOrSource`), injury/missing (`status: "injured" | "missing"` + `cause`/`location`/`how`), permanent visual change (`visualChange`, e.g. "รอยอักขระรูนสีดำที่อกซ้าย" / "ผ้าคลุมใหม่"), new `aliases`, `faction`, `relationships`, or key `eventSummary`.\n' +
        '  3) SKIP generic unnamed background extras ("ชาวบ้าน", "คนเดินผ่าน", "ฝูงชน").'
      : '',
    languageRules,
    '- Keep each shot’s `seconds` realistic for its spoken line (minimum 2.5s; at least spoken_base_chars/11 + 0.8s; last shot + 1.4s).',
  ].filter(Boolean).join('\n\n');
}

export function makeSplitChapterPrompt(project, target, style, dir, { styleDigest = '' } = {}) {
  const context = buildContext(project, target, style, { includeStoryboard: false });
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
    '- Extract EVERY recurring named character into `characters[]` (with `name`, `aliases`, `role`, `importance: "main"|"supporting"|"minor"`, concrete visual `appearance` — hair, height, outfit, colors — `voiceNote`, `faction`, `relationships`, `status`). Skip unnamed generic extras ("ชาวบ้าน", "ฝูงชน").',
    '- For EACH episode in `episodes[]`, ALSO emit `characterUpdates[]` whenever a character dies (`status: "dead"` + `cause`, `location`, `how`, `killerOrSource`), gets injured/missing, gains a permanent visual mark/outfit (`visualChange`), or shifts faction/relationship IN THAT SPECIFIC EPISODE so the timeline stays episode-accurate!',
    '- Extract any foreign/fantasy proper names or special terms into `glossary[]` (e.g. `{from:"Arcanos", to:"อาคานอส"}`, `{from:"Sevan", to:"เซวาน"}`) so Thai TTS pronounces them cleanly.',
    '- End EVERY episode on a punchy comedic beat, reveal, or cliffhanger hook that makes the viewer eager for the next EP.',
    normalizeAudioMode(project.audioMode) === 'story' ? storyAudioRule : '',
    isVertical
      ? '- Aspect ratio is 9:16 VERTICAL: design vertical-friendly framing and concise subtitles (16-24 chars).'
      : '- Aspect ratio is ' + project.ratio + ': vary camera angles across every shot.',
    isThai
      ? 'กฎบทพากย์ภาษาไทย:\n' +
        '- เขียนช่อง `voice` เป็นภาษาพูดไทยธรรมชาติ ลื่นหู คงเอกลักษณ์มุกตลก/อารมณ์ของต้นฉบับ (ไม่แปลทื่อ)\n' +
        '- ปกติให้เว้นว่าง `speaker: ""` เพื่อใช้เสียงพากย์หลักของโปรไฟล์ และใส่ `"clone-him"` / `"clone-she"` เฉพาะฉากที่สลับเสียงตัวละครที่ 2 พร้อมใส่ `say` หากต้องการกำหนดคำอ่านเฉพาะ\n' +
        '- คำนวณเวลาต่อฉากให้พอดีเสียงพูด (ไม่ต่ำกว่า `จำนวนตัวอักษรไทย/11 + 0.8` วินาที และฉากสุดท้าย +1.4 วินาที)'
      : `Write natural spoken narration in ${project.language} for every shot.`,
    style.slug === PAPER_DIORAMA ? paperSpeakerRule : '',
    'Project Context JSON:\n' + JSON.stringify(context),
    'User Chapter / Story Input:\n' + JSON.stringify(chatHistory),
    'Return the complete, valid JSON object matching the required schema directly in your final response (do NOT duplicate it via write_file — Lemo Studio saves your structured JSON output automatically!).',
  ].filter(Boolean).join('\n\n');
}

export function makeVisualPrompt(project, target, style, dir, timeline, { isRevision, imageAllowed, engineFiles = [], engineApiDigest = '', vendorLibs = [], hasCastRig = false, existingRigSlugs = [], styleMd = '', styleDigest = '' }) {
  const indexPath = path.join(dir, 'index.html');
  const timelinePath = path.join(dir, 'timeline.json');
  // Omit duplicate currentStoryboard because LOCKED VOICE-FIRST TIMELINE carries the exact shot list
  const context = buildContext(project, target, style, { includeStoryboard: false, existingRigSlugs });
  const compactTl = compactTimelineForPrompt(timeline);
  const chatHistory = compactChatHistory(target.messages, { maxItems: 6, maxTotalChars: 2400, latestMaxChars: 1000, olderItemMaxChars: 260 });
  const usesThree = /three\.js|three\.module|webgl|3d/i.test(styleMd) || style.renderer === 'three';
  const usesCrt = /crt|vhs|ascii|silent|newsreel|found footage/i.test(style.name + ' ' + style.slug);

  const engineHint = engineFiles.length
    ? 'PRE-STAGED REAL STYLE ENGINE MODULES ALREADY IN THIS FOLDER (IMPORT & BUILD ON TOP OF THEM — DO NOT REWRITE THE ENGINE FROM SCRATCH!):\n' +
      engineFiles.map(f => '- ' + f).join('\n') +
      (engineFiles.includes('./engine/post_ts.js')
        ? '\nSPEED & TOKEN RULE: The exact verified HD-2D engine API is documented below — DO NOT read `./engine/*.js`, `timeline.json`, `shots.json`, `STYLE.md`, or `SKILL.md`! Jump straight to writing clean modular files (`./art.js`, `./scenes.js`, and compact `index.html` powered by `/core/three/hd2d_boot.js`) inside `' + dir + '`!'
        : (engineApiDigest
            ? '\nAUTO-EXTRACTED ENGINE EXPORTS (DO NOT read `./engine/*.js` unless an exact signature is missing):\n' + engineApiDigest + '\nJump straight to crafting bespoke, story-specific scenes tailored 100% to the user’s topic!'
            : '\nRead ONLY the specific `./engine/` file you import (1 quick read max), then craft bespoke, story-specific scenes tailored 100% to the user’s topic!'))
    : '- Write clean, complete, showreel-grade code in ' + indexPath + ' (you can import `bootCanvas2d` from `/core/studio_shell.js` to skip ~120 lines of canvas/timeline/caption/window-hook boilerplate and focus 100% of your output on rich bespoke visuals!).';

  const paperStyle = style.slug === PAPER_DIORAMA;
  const threeHint = paperStyle
    ? '- COZY PAPER DIORAMA 2.5D: use makeCozyPost from ./engine/paper-post.js and the staged paper-cutouts.js. Paint flat cutout actors, foliage and facades. Give freestanding props true folded cardboard faces and seams; keep the terrain and scene depth volumetric. Use real lantern light, restrained bloom, book-like layers, and topic-appropriate props. For character motion import createPaperActor and PAPER_BODY from ./engine/paper-actor.js with a fixed story-specific look recipe per cast slug and pass { camera } in its construction options. In window.render(t), call updatePaperActor(actor, t, { id, shot, cues, heading, contacts }) from ./engine/paper-acting.js. Pass global frame time t and the current timeline shot. Set id to the cast slug and use ordered shot-relative cues {at, pose, expression, speaking}; pose is front, glance, profile, left-profile, back or walk. Arms hang at the coat sides with round fingerless paper hands by default. For a story prop, build a separate prop, use a look with prop: null, and pass contacts.left and/or contacts.right as { point: THREE.Vector3 in world space, amount: 0 to 1 }. Raise the hand before crossing a surface, follow the actual moving grip point, and clear contacts after release. Painted stock props already include their grip. The helper samples the cards and opens the mouth only during that character’s own voice interval. Use the same fixed cast.js look for every shot. Preserve existing character art and add matching profile/step cards alongside any older front-only rig before the character turns. Hold and gently rock the cards; lead with eyes, swap when edge-on, and alternate right-profile step cards with grounded translation before returning to front. Keep facial expression separate from speaking; change clothes and held props only when the story calls for a named variant. Use shadePaperLayer and addPaperEdge from ./engine/paper-depth.js on separated foliage and house layers so the rims and soft contact shadows survive the lighting. Stage sky cutouts and effects at depth; share one wind direction and tune rain/foliage independently. installPaperWeather composes a still once; animate persistent weather objects from t for a film.'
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
          ? 'COZY PAINTED DIORAMA v2 (STUDIO GHIBLI × LINK’S AWAKENING 2.5D MATTE CLAY/WOOD + MODULAR CHIBI ACTORS) — FAST MODULAR ARCHITECTURE:\n' +
            '  * Write 2–3 clean focused files inside `' + dir + '`:\n' +
            '    1) `' + path.join(dir, 'cast.js') + '` (for series) or actors inside `scenes.js`: import `{ createChibiActor }` from `./engine/chibi_actor.js` — supports `stylePreset` (`"chibi"`|`"storybook"`|`"painterly"`|`"cloaked"`), `outfit` (`"cloak"`|`"jacket"`|`"coat"`|`"armor"`|`"robe"`|`"uniform"`), `hairStyle` (`"bangs"`|`"short"`|`"long"`|`"ponytail"`|`"twintails"`|`"messy"`|`"bob"`|`"elder"`), `hatStyle` (`"none"`|`"wizard"`|`"beret"`|`"cap"`|`"hood"`|`"crown"`), `prop` (`"lanternStaff"`|`"sword"`|`"book"`|`"flashlight"`|`"coffee"`|`"bag"`|`"scroll"`|`"none"`), `expression` (8 emotions), `variant` (`"rune_mark"`|`"scar"`|`"bandage"`|`"glasses"`|`"aura"`), and in `actor.update(t, { walk, facing, speaking, emote, expression, lanternMult })` live lip-sync + 2-frame walk + floating emote bubbles (`"!"`|`"?"`|"sweat"|"anger"|"sparkle"|"heart"|"sleep")!\n' +
            '    2) `' + path.join(dir, 'scenes.js') + '`: import `{ makeDefaultMats, makeMatteMat, addLanternPost, addSculptedTree, addStoneArch, addCozyCottage, addCampfire, addWoodenBridge, addStylizedWater, addWeatherFX, addGrassCluster, addCityBuilding, addStreetLamp, addMiniCar, addInteriorRoom, addLightShafts, addFloatingMotes, addGlowSprite }` from `./engine/diorama_kit.js` (tactile bumpMap clay/wood/stone + 7 Moods: `"day"`|`"dawn"`|`"dusk"`|`"night"`|`"mist"`|`"storm"`|`"interior"`). Place actors/props via `layout.placeActor()`/`layout.placeProp()` after `layout.reserveSightline()`!\n' +
            '    3) `' + indexPath + '` (~45 lines — FAST!): import `{ bootCozy }` from `/core/three/cozy_boot.js`, `{ makeCozyPost }` from `./engine/post_cozy.js`, `{ createMoodRig }` from `./engine/diorama_kit.js`, and your `./scenes.js`! `bootCozy({ makeCozyPost, createMoodRig, ratio: "' + project.ratio + '", captions: ' + String(project.captions !== false) + ', captionStyle: "' + (project.captionStyle || 'kinetic') + '", buildScenes, drawOverlay })` automatically handles WebGLRenderer, soft PCF shadows, cutout-safe GTAO, Ghibli split-toning & halation, 7 moods, smooth shot transitions, StageLayout `window.SCENE_AUDIT`, `speaking` lip-sync flag, warm Thai kinetic captions, `window.DUR`, `window.EV`, `window.TEXTS`, `window.render`, and `window.READY = true`!\n' +
            '  * STRICTLY ZERO PIXEL ART, ZERO NEAREST-FILTER DITHER, ZERO GLOSSY PLASTIC, ZERO RPG DIALOGUE BOXES unless requested!'
          : 'For 3D polish, you may consult `.agents/skills/threejs-cinematic-3d/SKILL.md` and use `/core/three/post.js` (DoF + GTAO + Bloom + 2x SSAA) + Poly Haven 2K HDRIs at `/core/assets/polyhaven/photo_studio_loft_hall_2k.hdr` and `/core/assets/polyhaven/lythwood_lounge_2k.hdr`.')
    : '- 2D MOTION CRAFT: You may consult `.agents/skills/motion-craft-canvas/SKILL.md` for showreel-grade Canvas 2D / SVG / GSAP / Rough.js / p5.brush techniques.';

  const crtHint = usesCrt
    ? '- RETRO POST-PROCESSING AVAILABLE: `/core/post/crt.js` (WebGL2 CRT/VHS scanlines, bloom, tracking noise) can be imported if it fits this style.'
    : '';

  const vendorHint = vendorLibs.length
    ? '- OFFLINE CREATIVE CODING LIBRARIES AVAILABLE: ' + vendorLibs.join(', ') + ' (e.g., `rough.js` for hand-drawn sketch/whiteboard lines, `gsap` for deterministic timelines via `tl.time(t)`, `p5.brush` for GPU watercolor/oil/charcoal brushes).'
    : '';

  const activeSlugs = (context.series?.activeCast || []).map(c => c.slug);
  const existingRigSet = new Set((existingRigSlugs || []).map(s => String(s || '').toLowerCase()));
  const missingRigSlugs = activeSlugs.filter(s => !existingRigSet.has(s.toLowerCase()));

  const castHint = project.type === 'series'
    ? (hasCastRig
        ? `- SERIES VISUAL CONTINUITY & APPEND-ONLY CAST CONTRACT (./cast.js IS ALREADY STAGED!):\n` +
          `  * EXISTING CHARACTERS ALREADY BUILT IN ./cast.js: [${existingRigSlugs.join(', ') || 'check ./cast.js'}]. DO NOT delete, rename, or redesign existing base character rigs — import and reuse them directly so characters look 100% identical across episodes!\n` +
          (missingRigSlugs.length
            ? `  * NEW CHARACTERS TO APPEND TO ./cast.js: [${missingRigSlugs.join(', ')}] — add ONLY these missing characters to ./cast.js (and register them in \`CAST_MANIFEST\` + \`createCastActor\` / \`renderCastPortrait\`).\n`
            : `  * All active characters already exist in ./cast.js — reuse them directly; ONLY add \`opts.variant\` / \`opts.variants\` visual overlays (e.g. rune mark, scar, new outfit) if \`series.activeCast[].activeVariants\` requires one!`)
        : `- SERIES VISUAL CONTINUITY (CREATE REUSABLE ./cast.js FOR THIS SERIES + STYLE):\n` +
          `  * Create \`${path.join(dir, 'cast.js')}\` holding ALL recurring characters in \`series.activeCast\` so future episodes reuse the EXACT same character rigs without recreating them!\n` +
          `  * Export \`export const CAST_MANIFEST = { [slug]: { name, variants: ['default', ...] } };\` AND \`export function createCastActor(scene, slug, opts = {})\` (for Three.js/3D styles, returning an Object3D or \`{ group, update }\` — supporting \`opts.variant\` overlays like scars/runes/outfits on top of the locked base rig!) OR \`export function renderCastPortrait(ctx, slug, opts = {})\` (for 2D Canvas styles). Import \`./cast.js\` inside your scenes!`)
    : '';

  const captionRule = project.captions !== false
    ? (paperStyle
        ? '  5. COZY PAPER SPEECH: import drawCozyLine from ./engine/paper-performance.js. Per shot, use its visual [actor:cast-slug] marker with a stable screen-pixel actorAnchor(id) (or an edge anchor for off-screen dialogue). Draw a cream speech bubble only for character dialogue, and a bottom subtitle only for [narrator] or an unmarked narrated shot. Export its returned bounds in window.TEXTS. Do not call the generic caption drawer on top.'
        : (project.captionStyle || 'kinetic') === 'kinetic'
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
    '- VISUAL POLISH & SPATIAL CRAFT RULES:\n' +
      '  (a) ZERO OVERLAP & CLEAR SIGHTLINE: In 3D, import `{ createStageLayout }` from `/core/three/scene_craft.js` (or `./engine/diorama_kit.js`), place actors via `layout.placeActor(id, x, z, r)` and props via `layout.placeProp(id, x, z, r)` after `layout.reserveSightline(camPos, heroPos)`, and call `layout.attachGlobalAudit(camera)` so characters/props NEVER clip or block camera sightlines. In 2D Canvas, use `createCanvasLayout(W, H, ratio)` from `/core/lib.js` so elements/labels never stack or collide with subtitles.\n' +
      '  (b) REALISTIC SOFT SHADOWS & FEATHERED LIGHT (NO HARSH STRAIGHT LINES): In 3D, use `configureSoftShadows(renderer, keyLight, { mode: "pcf", extent: 20, radius: 5.2 })`, optional `addDappledLightOverlay(scene)` for organic outdoor shadow breakup, and `createFeatheredLightShafts(scene, ...)` from `/core/three/scene_craft.js` — NEVER put `castShadow = true` on a lamp’s own pole/arm right next to its PointLight, NEVER draw hard-edged rectangular beam planes cutting straight into the floor, and NEVER use narrow shadow frustums (<16m) that clip shadows in a straight line!\n' +
      '  (c) ANTI-WHITEOUT: keep bloom subtle (`strength <= 0.35`, `threshold >= 1.35`) and character emissive `<= 1.2` so faces never clip to solid white.',
    '- Write ' + indexPath + ' (plus optional modular `./art.js` & `./scenes.js` inside `' + dir + '` if splitting a rich multi-scene film) and STOP IMMEDIATELY once ' + indexPath + ' is written.',
    engineHint,
    '- Voiceover audio has ALREADY been recorded and measured! At runtime in `index.html`, load `./timeline.json` via `const TL = await fetch("./timeline.json").then(r => r.json());` (contains exact shot timestamps, clean Thai `voice` strings, AND Whisper `words[]` for `drawKineticCaption`) — do NOT hardcode long Thai narration strings or word arrays inside `index.html`!',
    engineFiles.includes('./engine/post_ts.js')
      ? '- All core HD-2D rules and exact APIs are provided above — jump straight to writing `./art.js`, `./scenes.js`, and `index.html` (only peek at `./engine/` if you need an unlisted helper)!'
      : styleDigest
        ? '- Style Craft Digest (complete grammar for this style — skip reading STYLE.md unless you need a rare detail):\n' + styleDigest
        : '- Read ' + path.join(styleFolder(style), 'STYLE.md') + ' once to match its visual grammar, palette, typography, camera moves, and native transitions.',
    threeHint,
    crtHint,
    vendorHint,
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
      '  6. Export `window.TEXTS = (t) => [...]` returning active visible title/label boxes `{ id, text, x0, y0, x1, y1 }` (in viewport px; omit spoken subtitle bars or mark them `pass: true`) so automated `readcheck.mjs` can verify legibility. ' +
      (normalizeAudioMode(project.audioMode) === 'story'
        ? 'Export `window.EV = [{ t, type, gain, pan, material, distance, accent }]` for audible actions at their exact time in seconds. Use paper_flip, latch, crank, step, knock or impact with an appropriate material (paper, wood, metal) and distance (near, mid, far). Set accent to true only for a story-critical sound that should briefly take priority over the music. Use whoosh only for a visible action that needs one, never as a generic cut sound.'
        : 'Export `window.EV = [{ t, type, gain }]` for frame-synced effects (whoosh, click, pop, thump, crash, creak, ding, ignite, rumble, roar, quindar, heartbeat, step, clack).') + '\n' +
      '  7. During the final ' + timeline.outroHold + 's outro hold after the last spoken word ends, keep the closing visual alive (gentle camera drift / settling motion) so the film finishes gracefully.\n' +
      '  8. Load `/core/lib.js` and `/core/fonts/fonts.css` (includes Prompt, IBM Plex Sans Thai, Noto Sans Thai, plus Thai serif/handwritten/display OFL fonts when installed) and await `document.fonts.ready`.',
    imageAllowed
      ? 'AI IMAGE GENERATION UNLOCKED FOR ALL STYLES: You may freely invoke your built-in `image-generator` subagent to generate consistent character art, rich illustrated backgrounds, or cinematic scene plates, copy/save them directly into `' + dir + '/art/` (loaded via `./art/...`), and animate them smoothly on canvas with parallax, particles, and camera moves! (Also supports Canvas 2D / WebGL / SVG / staged `./engine/` / `/core/vendor/` and `./assets/`.)'
      : 'Draw visuals in code (Canvas 2D / WebGL / SVG / staged `./engine/` / `/core/vendor/`) or use uploaded files under `./assets/`.',
    'When ' + indexPath + ' is written on disk, stop immediately and reply with 1–2 concise Thai sentences summarizing the visual direction (plain text only, no file paths or markdown links).',
  ].filter(Boolean).join('\n\n');
}

export function makeAiCinemaArtPrompt(project, target, style, dir, timeline) {
  const artDir = path.join(dir, 'art');
  const manifestPath = path.join(artDir, 'manifest.json');
  const isStickman = style.slug === 'stick-explainer' || project.lookPreset === 'vibrant-toon';
  const isPaper = style.slug === PAPER_DIORAMA;
  const ratioDesc = project.ratio === '9:16'
    ? '9:16 vertical portrait framing'
    : project.ratio === '1:1'
      ? '1:1 square framing'
      : '16:9 widescreen landscape framing';

  const styleDirection = isPaper
    ? 'Cozy Paper Diorama 2.5D: cut-paper characters with matte fibers and warm-white die-cut rims. Use layered foliage and facades with soft contact shadows, folded cardboard props, warm practical light, and volumetric terrain.'
    : isStickman
    ? 'Stylized 2D Stickman Cartoon Characters inside Detailed 3D Pixar-grade Environments: every character has a large round white head, thick crisp black ink outlines, simple expressive cartoon face with black oval eyes, slender stick-figure body/limbs, distinct role-specific hoodie/outfit/accessories. ALL-STICKMAN RULE: every character in the world MUST be a 2D thick-outlined stickman (NEVER realistic humans or 3D humans). Only environments/props use rich 3D cinematic lighting, soft cel shading, vibrant colors, and shallow depth of field.'
    : `Match the visual identity of "${style.name}" (${style.category}) — read ${path.join(styleFolder(style), 'STYLE.md')} briefly for palette, lighting, texture, and artistic medium, rendered as rich full-bleed cinematic illustrations.`;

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
    `  1. First generate 1 Character & Style Reference Sheet at ${path.join(artDir, 'character_sheet.png')} (${ratioDesc}) locking the exact characters and art style below.`,
    `  2. Next generate ALL ${(timeline.shots || []).length} shot keyframes (${ratioDesc}) using the exact file paths below — you may invoke \`image-generator\` subagents in parallel (2–3 at a time) referencing character_sheet.png so characters, outfits, lighting, and palette stay 100% consistent across every shot!`,
    '  3. CRITICAL ART RULES: Full-bleed cinematic framing, active mid-motion poses (never stiff staring at camera), ZERO embedded text, ZERO subtitles, ZERO speech bubbles, ZERO watermarks, ZERO grid borders.',
    `  4. Copy/verify every generated image exists at its exact target path inside ${artDir}, then write ${manifestPath} containing valid JSON: {"characterSheet":"./art/character_sheet.png","shots":["./art/shot_01.png", ...]} and STOP IMMEDIATELY.`,
    isPaper ? 'COZY PAPER REFERENCE SHEET: each named character stands full-body at the same scale in front and true right-side profile against a plain, solid background. Show paper fibers, the white die-cut rim, and round fingerless hands with sleeves resting at the sides. Pin face geometry, hair, clothing palette, costume layering and prop placement on the same character across all shot images. Use the sheet as an art reference; these are shot stills.' : '',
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
    '- RULES: (1) Edit ONLY Shot #' + shotNum + ' using targeted `edit_file` changes; (2) Keep `window.DUR = ' + timeline.totalDuration + '` exact; (3) Keep camera-to-subject sightline 100% clear (no trees/props blocking characters) and bloom subtle (`strength <= 0.35`, `threshold >= 1.35`, character `emI <= 1.2`); (4) Keep all other shots completely untouched.',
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
      return role === 'plan' ? 'กำลังเขียนโครงสตอรีบอร์ด…' : role === 'cast' ? 'กำลังสร้างโค้ดตัวละครประจำซีรีส์ (cast.js)…' : 'กำลังเขียนโค้ดฉากภาพและแอนิเมชัน…';
    }
    if (/shots\.json/i.test(raw)) return 'กำลังจัดเรียงฉากลงสตอรีบอร์ด…';
    if (stepType === 'thinking' || /thinking/i.test(stepType)) {
      return role === 'plan' ? 'กำลังเรียบเรียงโครงเรื่องและจังหวะ…' : role === 'cast' ? 'กำลังออกแบบรูปลักษณ์และสัดส่วนตัวละคร…' : 'กำลังออกแบบมุมกล้องและจังหวะการเคลื่อนไหว…';
    }
    if (stepType === 'agent_response' && su.state === 'DONE') {
      return role === 'plan' ? 'กำลังสรุปสตอรีบอร์ด…' : role === 'cast' ? 'กำลังเตรียมเรนเดอร์พอร์ตเทรตตัวละคร…' : 'กำลังตรวจสอบความสมบูรณ์ของฉากภาพ…';
    }
  } catch { /* ignore */ }
  return null;
}

export function makeGenerateCastPrompt(project, style, dir, { engineFiles = [], engineApiDigest = '', styleMd = '', styleDigest = '', existingRigSlugs = [], targetChars = [] } = {}) {
  const castPath = path.join(dir, 'cast.js');
  const usesThree = /three\.js|three\.module|webgl|3d/i.test(styleMd) || style.renderer === 'three';
  const existingSet = new Set((existingRigSlugs || []).map(s => String(s || '').toLowerCase()));
  const missing = targetChars.filter(c => !existingSet.has((c.slug || '').toLowerCase()));
  const existingWithVars = targetChars.filter(c => existingSet.has((c.slug || '').toLowerCase()) && c.variants?.length);

  return [
    'HEADLESS LEMO STUDIO CAST RIG BUILDER — FAST CHARACTER-ONLY MODE:',
    '- Do NOT ask questions. Do NOT run ANY shell commands. Do NOT write index.html or scenes.js.',
    `- Target output file (EXACT ABSOLUTE PATH): ${castPath}`,
    `- Style: "${style.name}" (${style.slug} · ${style.category}). Match this style’s EXACT visual grammar!`,
    styleDigest ? 'Style Grammar Digest:\n' + styleDigest : '',
    engineFiles.length ? 'Staged Style Engine Files in `./engine/`:\n' + engineFiles.join(', ') + (engineApiDigest ? '\nExports:\n' + engineApiDigest : '') : '',
    existingRigSlugs.length
      ? `APPEND-ONLY RULE (CRITICAL): ${castPath} ALREADY EXISTS with built characters [${existingRigSlugs.join(', ')}]. Read ${castPath} once, KEEP ALL existing character builders untouched (NEVER delete or redesign their base look!), APPEND ONLY the missing characters below, and add variant overlays if listed!`
      : `Create a clean, reusable ${castPath} module for this series in style "${style.name}".`,
    'REQUIRED EXPORTS IN cast.js:',
    '1) `export const CAST_MANIFEST = { [slug]: { name, variants: ["default", ...] } };`',
    usesThree
      ? '2) `export function createCastActor(scene, slug, opts = {})` -> builds and returns a Three.js `Object3D` or `{ group, update }` centered at x=0, z=0 with feet at y=0 (scale ~1.0–1.8m). Support `opts.variant` (e.g. scars, rune marks, outfits from `variants[]`) as visual overlays on top of the locked base rig! If using `./engine/chibi_actor.js`, call `createChibiActor(scene, ...)` directly; if using `./engine/px.js`, use `PX`, `ramp`, `texOf`, `billboard`.'
      : '2) `export function renderCastPortrait(ctx, slug, opts = {})` -> draws a crisp, expressive 512x512 character portrait centered on `ctx` (width = `opts.width || 512`, height = `opts.height || 512`) in this style’s exact art medium, supporting `opts.variant` overlays. Also export `export function drawCastCharacter(ctx, slug, x, y, scale, opts = {})` for reuse in scenes!',
    style.slug === PAPER_DIORAMA
      ? 'COZY PAPER RIG CONTRACT: for every new cast slug define one stable look layered on PAPER_BODY and call createPaperActor from ./engine/paper-actor.js, forwarding opts.camera for the approved round-hand arm rig and maintaining one fixed look. Use face: true to activate the face layer. Reuse the identical look in drawPaperActorCard for reference views. Compose matching full-body front and right-profile cards with the same face, wardrobe, hat, paper grain and warm-white cut edge. drawPaperActorCard can render the reference views from that same recipe. Apply named wardrobe and prop variants as overlays outside the base identity. The legacy createChibiActor is for existing compatible rigs; prefer the paper deck for new rigs.'
      : '',
    'MISSING CHARACTERS TO BUILD:\n' + JSON.stringify(missing.map(c => ({
      slug: c.slug, name: c.name, role: c.role, appearance: c.appearance, status: c.status,
      variants: (c.variants || []).map(v => ({ id: v.id, label: v.label, description: v.description })),
    }))),
    existingWithVars.length
      ? 'EXISTING CHARACTERS WITH VISUAL VARIANTS TO ENSURE SUPPORTED (keep base rig identical!):\n' + JSON.stringify(existingWithVars.map(c => ({
          slug: c.slug, name: c.name, variants: c.variants.map(v => ({ id: v.id, label: v.label, description: v.description })),
        })))
      : '',
    'Write/update ' + castPath + ' cleanly and stop immediately with 1 short Thai sentence summarizing the cast rig.',
  ].filter(Boolean).join('\n\n');
}

export function makeSyncCastPrompt(project, style) {
  const episodes = (project.episodes || [])
    .slice()
    .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0))
    .map(ep => ({
      epNumber: Number(ep.number) || 1,
      title: ep.title,
      summary: ep.summary || ep.treatment || '',
      shots: (ep.shots || []).map(s => ({
        title: s.title,
        visual: (s.visual || '').slice(0, 260),
        voice: (s.voice || '').slice(0, 260),
      })),
    }));

  const existingCast = (project.series?.characters || []).map(c => ({
    slug: c.slug, name: c.name, aliases: c.aliases, role: c.role, status: c.status, appearance: c.appearance,
  }));

  return [
    'HEADLESS LEMO STUDIO SERIES CAST ARCHIVIST — RETROACTIVE SCAN MODE:',
    '- Do NOT ask questions. Do NOT run shell commands. Do NOT write files via write_file — return the complete valid JSON matching the schema directly in your final response!',
    `- Read all episodes below chronologically (EP 1 -> EP ${episodes.length}) for series "${project.title}" (style: ${style.name}).`,
    '- Extract EVERY named/important character (skip generic unnamed crowd extras like "ชาวบ้าน"/"คนเดินผ่าน") and track their EXACT episode-by-episode changes into `episodeUpdates[]`:',
    '  * First appearance: full `name`, `aliases` (Thai/Eng/nicknames), `role`, `importance` ("main"|"supporting"|"minor"), concrete visual `appearance`, `voiceNote`, `faction`, `relationships`, `status`.',
    '  * Subsequent episodes: match existing characters by exact `slug` / `name` (NEVER duplicate!) and emit an update ONLY when something changes: death (`status: "dead"` + `cause`, `location`, `how`, `killerOrSource`), injury/missing, permanent visual evolution (`visualChange`, e.g. scar/rune/new outfit), faction/relationship shift, or major `eventSummary`.',
    'Existing Cast Bible (match & avoid duplicates):\n' + JSON.stringify(existingCast),
    'Series Premise: ' + (project.series?.premise || '(empty — infer a concise Thai premise if helpful)'),
    'All Episodes Chronologically:\n' + JSON.stringify(episodes),
  ].join('\n\n');
}
