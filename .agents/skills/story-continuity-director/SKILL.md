---
name: story-continuity-director
description: Direct gripping short films and multi-episode series in Thai or English with Story Bible management, Character Continuity, Hook-Build-Turn-Payoff pacing, and native spoken Thai scriptwriting. Use when planning storyboards, revising scripts, or maintaining character and plot consistency across episodes.
---

# Story & Continuity Director Skill (Lemo-Opuscar)

Inspired by `story-skills` (Continuity Compiler + Story Bible), `master-storyteller` (Thai narrative craft), and `codex-novel-to-comic-studio` (Visual Bible breakdown).

## 1. Core Story Arc (Never Cut Abruptly)
Every standalone clip or series episode must follow a complete emotional arc:
- **0–3s Hook:** Open *in media res* with a visual question, bold contrast, or intriguing spoken hook. Never waste the first 3 seconds on slow fades or generic title cards.
- **Build (25–65%):** Escalate visual information and emotional stakes. Change framing or camera move on every shot (wide → medium → close-up → tracking → detail).
- **Turn / Climax (65–85%):** Deliver the twist, core insight, or peak emotional reveal. Leave a brief breath (~0.4s) right before the turn.
- **Resonant Ending (85–100%):** Land on a memorable final image + closing line, followed by a `1.25s` visual outro hold (gentle drift/settle — never freeze dead or cut mid-word).

## 2. Native Spoken Thai Copywriting Rules
When the film language is Thai (`ไทย`):
- Think and write directly in **natural spoken Thai** (ภาษาพูดครีเอเตอร์/นักเล่าเรื่องคนไทย), NEVER literal English-to-Thai translation.
- Use familiar Thai loanwords freely in Thai script (`กราฟ`, `เทรนด์`, `ออเดอร์`, `เดย์เทรด`, `สวิง`, `สไตล์`, `คลิป`, `แอป`, `เอไอ`, `ซีน`, `ช็อต`).
- Separate **display text** (`voice`, shown in subtitles) from **spoken phonetics** (`say`, fed to Thai voice cloning) whenever proper nouns, brand names, or tricky English words appear (e.g., `voice: "ชื่อของผมคือ Aeon"`, `say: "ชื่อของผมคือ อีออน"`).
- Space numbers from Thai units (`30 วินาที`, `100 บาท`) so TTS reads them naturally.
- Budget Thai narration at **~10–11 base characters per second** (plus `0.7s` breath per shot, `1.4s` on final shot).
- For 2-character dialogues, assign per-shot `speaker` (`"clone-him"` or `"clone-she"`), or `"none"` for deliberate silent visual beats.

## 3. Format-Aware Pacing
- **9:16 Vertical (TikTok/Reels/Shorts):** Snappy 3–5.5s shots, visual reset every 2–3s, short 16–22 char caption phrases, center-vertical framing inside safe zones (top 12%, bottom 22%, right 15% clear).
- **16:9 Widescreen (YouTube/Explainer/Cinema):** 4–8s breathing shots, rule-of-thirds composition, strong foreground/midground/background parallax.

## 4. Series Continuity Compiler Checklist (`type: "series"`)
Before writing Episode N (`N > 1`):
1. Read ONLY episodes `< N` in ascending order + the Series Premise & Cast Bible.
2. Lock every recurring character's **silhouette, clothing, palette hex codes, props, and voice (`Him`/`She` + `voiceNote`)** — never contradict prior appearances or events.
3. Export shared character geometry/colors into `cast.js` when producing Episode 1 so Episodes 2+ import the exact same visual rig.
4. End Episode N with either a clean thematic callback or a subtle cliffhanger hook for Episode N+1, and record a 1–2 sentence `summary`.
