# Lemo-Opuscar: instructions for agents

This repository is a library of film styles. Each style has a `styles/<slug>/STYLE.md` (what the style is) and one demo film made entirely in code (`DEMO.md` and `demo/`). People pick a style and ask for a film about **their own** topic. Your job is to direct and produce that film.

| The request | Go to |
|---|---|
| Any request: first see the user's own styles; no request yet: offer the ways in | **Start** below |
| A film about the user's topic (the normal case) | **Style and story**, **Workflow** below |
| "Which styles are there?" / no style chosen | **Finding the style** below |
| Directing: story, sound, rhythm, camera, maps, checks, delivery | [`DIRECTOR.md`](DIRECTOR.md) |
| Building: install, pages, voice, music, mix | [`TECHNIQUE.md`](TECHNIQUE.md) |
| Tool commands and flags | [`core/README.md`](core/README.md) |
| The user wants to change a style and keep it as their own, or make their own style from a blank page, or names a style in `~/lemo-my-styles/` | [`MY-STYLES.md`](MY-STYLES.md) |
| Adding a style to the library (owner only) | [`MAINTAINING.md`](MAINTAINING.md) |

**Films outside `styles/` are the user's: no LemoLab credit, no watermark.**

## Antigravity in this checkout

This repository is configured exclusively for **Antigravity**. The project skill is [`lemo-opuscar`](.agents/skills/lemo-opuscar/SKILL.md), discovered automatically from `.agents/skills/`.

- Use `ask_question` when multiple-choice clarification helps and ask in chat otherwise.
- Set `LEMO_OPUSCAR_HOME` to this checkout when running `setup.sh`. Use `LEMO_LOCAL_DEPS=1` with `deps` to keep dependency caches and Chromium here.
- Use `my-styles/` as the default for new personal styles. See [the Antigravity guide](docs/antigravity.md) for local setup, Thai voice/fonts, sandbox rules, and image tools.
- For styles marked ✦ (`"needs": ["image-generation"]`), use Antigravity's built-in `image-generator` subagent directly (do **not** look for `core/image/gen_image.py` or Codex CLI).
- On macOS, headless Chromium (`core/render/still.mjs`, `video.mjs`, `events.mjs`, `readcheck.mjs`) and online tools (`tts_th.py`, `tts_zh.py`, `tools/fetch.sh`) need to run with `BypassSandbox: true` only for the specific command that requires browser IPC or network access.

### Headless Lemo Studio Mode (Official Exception)

When invoked non-interactively by **Lemo Studio** (the user prompt begins with `HEADLESS LEMO STUDIO`), this exception supersedes the interactive multi-step workflow below:
- Follow the Studio prompt's single-pass scope strictly: do **not** call `ask_question`, do **not** read `DIRECTOR.md`, `TECHNIQUE.md`, or `DEMO.md`, do **not** write `TREATMENT.md`, and do **not** run shell commands (`still.mjs`, `video.mjs`, `readcheck.mjs`, `tts`, `ffmpeg`, `fetch_demo.sh`).
- Write only the exact target file requested by Studio (e.g. `shots.json`, `index.html`, or `cast.js`) inside the provided run directory, then stop immediately and reply with a brief summary. Lemo Studio runs pre-flight QA (`still.mjs`, `readcheck.mjs`), rendering, voiceover, music, SFX, and muxing automatically.

## Start

- **Their own styles first.** Look up the user's saved styles before searching the library. Check `my-styles/README.md` first, then `~/lemo-my-styles/README.md` if it exists. [MY-STYLES.md](MY-STYLES.md) describes both indexes.
- **Their language.** Talk to them in the language they write in. When they started the skill without writing anything, your first question is always the language, even when their settings, memory or earlier messages suggest one: a question headed "Language 语言" offering 中文, English, or a language they type. Use it from then on, and as the film's default language.
- **No request yet** (they only started the skill, or said hello): offer the ways in with one question in their language, with the first as the recommended one:
  1. a film in a library style (**Finding the style**);
  2. change a library style and keep it as their own ([`MY-STYLES.md`](MY-STYLES.md));
  3. make their own style from a blank page ([`MY-STYLES.md`](MY-STYLES.md));
  4. a film in one of their own styles, only when they have some (name them).

  When their request already says which, skip the question.

## Style and story

- **`STYLE.md` is fixed**: the style's invariants (look, colour, type, motion, camera grammar, sound palette, native moves, pitfalls). Keep all of it.
- **Everything else is yours to direct** from the user's topic: story, structure, characters, settings, shots, timings, references, how data is charted. Never bend the topic toward the demo. The language on screen is the film's too: a Chinese line above an English one in a `STYLE.md` is our demo's two languages (DIRECTOR.md §1).
- **Treatment first, demo later.** Write your own `TREATMENT.md`, with three candidate structures and your choice (DIRECTOR.md §4), before you open `DEMO.md` or the demo code. Then use the demo only to learn techniques (a brush engine, a rig, a shader, a mix), never its story, arc, shots, props or timeline. One exception: a style cut from real material (Edit & Documentary) needs its material before the treatment, so the tools its `STYLE.md` names in `demo/tools/` for finding and logging material (`footage.py` and the like) may be used first, copied into the project folder and run there; still read `DEMO.md` and the rest of the demo only after the treatment is written.
- **Scene styles** (a set-up guide, a spec walkthrough, a museum plate, a trail guide) list use cases in their `STYLE.md`. Read them as grammar for the order in which information arrives and how long each part needs on screen, then build the user's content in your own structure. Swapping text into a demo's `content.json` is only a technical check, never the way to deliver.
- Never build inside `styles/`: copy what you need into the film's project folder.

## Finding the style

Users name a style by its gallery name in English or Chinese ("Impasto Oil Painting", "油画厚涂") or by its folder (`impasto`). Look it up in [`styles/README.md`](styles/README.md). If nothing matches clearly, show the closest two or three and ask.

If the user hasn't picked a style:
- Suggest two or three that fit their topic.
- If they have their own styles, list those first, under "My styles" (in their language).
- Show the full list below if the user wants to browse before choosing. Use the Chinese names in Chinese and the English names in other languages, with the surrounding explanation in the user's language.
- Link the gallery, where every style has its demo film: https://lemomo-ai.github.io/lemo-opuscar/
- Ask for the style name in chat so the user can enter any name from the list.

<!-- style-list:start -->
All 99 styles (grouped by 15 categories, with English/Chinese names and demo links) are indexed in [`styles/README.md`](styles/README.md). Read `styles/README.md` only when browsing or matching a style name; ✦ styles use Antigravity's built-in `image-generator` subagent (`"needs": ["image-generation"]`).
<!-- style-list:end -->

## Workflow

1. **Brief.** Make sure the style and the topic are clear, then ask the user once, in a single message (DIRECTOR.md §1):
   - anything about the topic you can't decide yourself (facts; names, logos or products that must appear);
   - whether they have material of their own: a voice recording or a preferred voice, music, photos, logos, fonts, and for a style built from real material, their own data or scans;
   - the film's language, if it isn't obvious (default: the language they write in or chose, for voice and subtitles);
   - whether they want to review a storyboard first (default: no);
   - anything missing on their machine: before you ask, run `sh plugin/skills/lemo-opuscar/scripts/setup.sh` from the library root (no arguments: it takes seconds and lists every missing system tool at once) and include what it reports. Start `… setup.sh deps` (core only) in the background, if it isn't already running: it takes a few minutes the first time. Add the voice and music tiers later, only if the film needs them (TECHNIQUE.md §1);
   - for a style marked ✦, confirm whether to generate images with Antigravity's built-in `image-generator` subagent or use images the user supplies.

   **A style marked ✦ draws with an image generator** (its `style.json` says `"needs": ["image-generation"]`). Use Antigravity's built-in `image-generator` subagent with the style's prompts, reference sheets, and aspect ratios, then copy/save the returned images to the paths required by the film. If the user prefers to supply their own images or use another image tool, give them the prompts and exact file names. Never draw the characters in code as a stand-in.

   Skip what their request already answers. If a decision is needed, ask once and wait for the reply. Fill the other gaps with sensible defaults, sum up the brief and start.
2. **Treatment.** Write `TREATMENT.md` in the project folder (DIRECTOR.md §4), before you open the demo (an Edit & Documentary style gathers its material first: **Treatment first** above).
3. **Look.** Render style frames or a model sheet with the real drawing code and check them against `STYLE.md` (DIRECTOR.md §5).
4. **Storyboard, only if the user asked for it** (DIRECTOR.md §5). **Stop and wait for approval.** Otherwise don't stop.
5. **Produce.** Voice → check → score (can run in parallel) → animation → mix → render (TECHNIQUE.md).
6. **Self-check and deliver** (DIRECTOR.md §11).

Report progress in the user's language. If a step fails, read the error, fix the cause and retry; go back to the user only for a decision or something only they can provide.

## Where things go

- The film's project folder is `films/<name>/` in a clone (ignored by git), or `<name>/` in the user's folder in skill mode (see the skill's `SKILL.md`). Wherever a guide says `films/<name>/`, read "the project folder". Work only there, unless the user asks you to work in their own project.
- Run `node core/…` and `sh tools/…` from the library root (`$LIB` in skill mode).
- To fetch a demo's reference source from upstream on demand, run `sh tools/fetch_demo.sh <slug>` once the workflow calls for it. See the [Antigravity guide](docs/antigravity.md) for local setup, Thai TTS/fonts, and optional files.
- `core/` has ready-made tools (rendering, TTS, speech check, sampler, sfx, mux). Use them or your own stack, but don't edit `core/` or `styles/` for a user's film.
- Never kill processes you didn't start. Don't leave background processes running.
