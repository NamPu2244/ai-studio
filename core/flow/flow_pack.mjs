/**
 * Google Flow / Veo 3.1 Master Storyboard & Video Prompt Pack Builder
 * Implements Strict Character Identity Lock, Master Grid Storyboard, Storyboard-as-Reference-Only rule,
 * 0-3s / 3-7s / 7-10s Action Timelines, and Smart Credit Budgeting for Google AI Pro (1,000 credits/mo).
 */

export const FLOW_STYLE_LOCKS = {
  'stickman-3d': {
    id: 'stickman-3d',
    label: 'การ์ตูน Stickman 2D ในฉาก 3D (ไวรัลแบบคลิป 2)',
    styleLock:
      'Stylized 2D Stickman Cartoon Characters within Detailed 3D Environments. ' +
      'Every character has a large round white head, simple expressive cartoon face with black eyes, thick clean black outlines, slender stick-figure body and limbs, role-specific clothes/hair/accessories. ' +
      'ALL-STICKMAN RULE: Every visible character (main, supporting, crowds, background people) MUST remain a 2D stickman. Only environments and props use detailed 3D rendering with cinematic lighting, soft cel shading, vibrant colors, and shallow depth of field.',
    negative:
      'storyboard opening frame, reference image display, static image introduction, storyboard grid, comic panel borders, zooming into storyboard, freeze frame, realistic humans, human skin, Pixar/Disney 3D humans, anime humans, character redesign, identity drift, missing black outlines, extra limbs, subtitles, text, speech bubbles, watermarks, logos, split screen',
  },
  'anime-novel': {
    id: 'anime-novel',
    label: 'อนิเมะ / นิยายสมัยใหม่ (Anime Cinema)',
    styleLock:
      'High-budget modern Japanese anime cinema style: crisp clean lineart, expressive anime faces and eyes, consistent hair silhouette and outfit colors, luminous cinematic lighting, atmospheric depth of field, rich painted backgrounds.',
    negative:
      'storyboard opening frame, reference image display, static slideshow, panel borders, grid layout, 3D CGI realism, live-action humans, character face drift, changing clothes or hair color, malformed hands, extra limbs, subtitles, on-screen text, speech bubbles, watermarks, logos',
  },
  'netflix-cinematic': {
    id: 'netflix-cinematic',
    label: 'สารคดี Netflix / B-Roll สมจริง (Dark Cinematic)',
    styleLock:
      'Dark prestige Netflix documentary cinematography: moody obsidian shadows, volumetric dramatic key light, subtle crimson/cyan practical accents, 35mm anamorphic shallow depth of field, filmic texture, realistic non-graphic atmospheric storytelling.',
    negative:
      'storyboard grid, panel borders, static freeze frame, bright cartoon look, cheap stock footage look, plastic CGI faces, on-screen text, subtitles, watermarks, logos, split screen, jerky camera glitch',
  },
  custom: {
    id: 'custom',
    label: 'ตามสไตล์ภาพและบรีฟของโปรเจกต์นี้',
    styleLock:
      'Cohesive stylized cinematic animation matching the project theme and character reference sheet, with consistent character proportions, outfits, color palette, cinematic lighting, and smooth natural motion.',
    negative:
      'storyboard opening frame, panel borders, grid layout, static slideshow, character identity drift, changing outfits, inconsistent art style, malformed hands, subtitles, text, speech bubbles, watermarks, logos',
  },
};

function gridLayoutFor(count) {
  if (count <= 3) return `${Math.max(1, count)} Columns × 1 Row (${count} equal panels)`;
  if (count <= 6) return '3 Columns × 2 Rows (6 equal panels)';
  if (count <= 9) return '3 Columns × 3 Rows (9 equal panels)';
  return '4 Columns × 3 Rows (12 equal panels)';
}

function formatCharacterBible(characters = []) {
  if (!Array.isArray(characters) || !characters.length) {
    return 'Main Protagonist: Define 1 consistent recurring character design (fixed hair/head shape, outfit colors, signature accessory) and lock it across every panel.';
  }
  return characters.slice(0, 8).map((c, idx) =>
    `- CHAR_${idx + 1} (${c.name}${c.role ? ' · ' + c.role : ''}): ${c.appearance || 'Consistent signature look, outfit, and proportions locked in every panel.'}`
  ).join('\n');
}

export function buildFlowPack(project, target, opts = {}) {
  const styleId = FLOW_STYLE_LOCKS[opts.flowStyle] ? opts.flowStyle : 'stickman-3d';
  const preset = FLOW_STYLE_LOCKS[styleId];
  const ratio = project.ratio || '16:9';
  const shots = Array.isArray(target?.shots) ? target.shots : [];
  const onlyVideo = opts.onlyVideo !== false;

  const videoIndices = [];
  shots.forEach((sh, i) => {
    if (!onlyVideo || sh.visualType === 'video') videoIndices.push(i);
  });
  const panelIndices = videoIndices.length ? videoIndices : shots.map((_, i) => i);
  const charBible = formatCharacterBible(project.series?.characters);

  const panelDescriptions = panelIndices.slice(0, 12).map((shotIdx, pIdx) => {
    const sh = shots[shotIdx];
    return `Panel ${pIdx + 1} (Shot #${shotIdx + 1} · ${sh.title || 'Scene'}): ${sh.visual || sh.voice || 'Dynamic action keyframe'}${sh.camera ? ` | Camera: ${sh.camera}` : ''}${sh.mood ? ` | Mood: ${sh.mood}` : ''}`;
  }).join('\n');

  const masterStoryboardPrompt = [
    '# MASTER IMAGE STORYBOARD & CHARACTER IDENTITY LOCK',
    `Project: ${project.title || 'Short Film'}`,
    `Aspect Ratio per Panel: ${ratio}`,
    `Grid Layout: ${gridLayoutFor(Math.min(12, Math.max(1, panelIndices.length)))} — ordered left-to-right, top-to-bottom, equal panel sizes, NO text, NO numbers, NO speech bubbles, NO subtitles, NO watermarks.`,
    '',
    '## GLOBAL VISUAL STYLE LOCK',
    preset.styleLock,
    '',
    '## STRICT CHARACTER IDENTITY LOCK (REUSE IDENTICAL CHARACTERS IN EVERY PANEL)',
    charBible,
    '',
    '## KEYFRAME PANELS TO DRAW',
    panelDescriptions || 'Panel 1: Opening hook action shot in dynamic motion.',
    '',
    'CRITICAL: Every panel must look like an active cinematic moment already in motion (never stiffly posing for camera), preserving exact character identities, outfits, colors, and art style across all panels.',
  ].join('\n');

  const shotPrompts = panelIndices.map((shotIdx, pIdx) => {
    const sh = shots[shotIdx];
    const dur = Math.min(10, Math.max(4, Math.round(Number(sh.seconds) || 6)));
    const keepAudio = sh.clipAudioMode === 'keep';
    const voiceLine = String(sh.voice || '').trim();
    const audioRule = keepAudio && voiceLine
      ? `Spoken Thai audio matching this line: "${voiceLine}". Consistent character voice, accurate lip sync only for the speaking character, natural ambient sound and SFX (${sh.sfx || 'matching environmental foley'}).`
      : `NO spoken dialogue or voiceover (ambient environment audio and subtle foley SFX only: ${sh.sfx || 'natural atmosphere & motion foley'}). Characters keep mouths closed / reactive expressions only so external Thai studio voiceover layers cleanly on top.`;

    const prompt = [
      `CREATE A VIDEO USING VEO (DO NOT GENERATE A STATIC IMAGE — ANIMATE FULL MOTION VIDEO):`,
      `Scene: Shot #${shotIdx + 1} — ${sh.title || 'Scene'}`,
      `Duration: ${dur} seconds | Aspect Ratio: ${ratio}`,
      `Storyboard Reference: Panel ${pIdx + 1} of the attached Master Storyboard image.`,
      '',
      'MANDATORY REFERENCE & MOTION LOCK:',
      'Use the corresponding storyboard panel STRICTLY as a visual reference for character identity, outfit, colors, environment, and art style — NEVER as an opening frame, zoom-in from storyboard, grid, or static slide. Begin immediately on frame 1 with a full-screen animated scene already in motion.',
      '',
      `Visual Style Lock: ${preset.styleLock}`,
      `Character Identity Lock: ${charBible.replace(/\n/g, ' ')}`,
      '',
      'Action Timeline:',
      `- 0–3s (Opening Action): Immediate dynamic visual hook — ${sh.visual || 'character already mid-action with expressive body language'}.`,
      `- 3–7s (Main Action): Escalate the visual beat and emotional reaction clearly${sh.mood ? ` with ${sh.mood} atmosphere` : ''}.`,
      `- 7–${dur}s (Ending / Transition): Clean visual payoff and smooth momentum ready to cut into the next shot.`,
      '',
      `Camera Movement: ${sh.camera || 'Smooth cinematic tracking push-in with natural depth of field'}`,
      `Audio & SFX: ${audioRule}`,
      `Negative Prompt: ${preset.negative}`,
    ].join('\n');

    return {
      shotIndex: shotIdx,
      shotId: sh.id,
      panelNumber: pIdx + 1,
      title: sh.title || `ฉาก ${shotIdx + 1}`,
      visualType: sh.visualType || 'code',
      prompt,
    };
  });

  const videoCount = shots.filter(s => s.visualType === 'video').length;
  const docCount = shots.filter(s => s.visualType === 'doc').length;
  const imageCount = shots.filter(s => s.visualType === 'image').length;
  const codeCount = shots.length - videoCount - docCount - imageCount;

  return {
    flowStyle: styleId,
    flowStyleLabel: preset.label,
    masterStoryboardPrompt,
    shotPrompts,
    creditBudget: {
      totalShots: shots.length,
      videoShots: videoCount,
      docShots: docCount,
      codeShots: codeCount,
      imageShots: imageCount,
      estimatedFlowCredits: videoCount * 30,
      monthlyProCredits: 1000,
      estimatedVideosPerMonth: videoCount > 0 ? Math.floor(1000 / (videoCount * 30)) : 999,
    },
  };
}
