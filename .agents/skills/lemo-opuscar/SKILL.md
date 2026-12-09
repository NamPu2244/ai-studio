---
name: lemo-opuscar
description: Browse Lemo-Opuscar film styles, plan storyboards, and produce code-rendered films with Lemo-Opuscar using Antigravity. Use for a new film, animation, explainer, promo, or reusable film style when the user asks for Lemo-Opuscar or a style from its catalog. Also use to adapt, save, and reuse personal Lemo-Opuscar styles.
---

# Lemo-Opuscar (Antigravity)

Use the checkout that contains this skill. Its root is three directories above this skill folder and contains `AGENTS.md`, `styles/`, and `core/render/`. Run library commands from that root. Set `LEMO_OPUSCAR_HOME` to this root when invoking `setup.sh`, so a preexisting environment variable cannot redirect the project.

Read [AGENTS.md](../../../AGENTS.md) for the production workflow. Follow the relevant path:

- **Browse or pick a style.** Check `my-styles/README.md` (and `~/lemo-my-styles/README.md`) first, then [the library index](../../../styles/README.md). Match names in any language or by folder. For recommendations, show 2–3 fits with visual differences and data/renderer requirements. Show the full catalog when asked.
- **Make a film.** Read the selected `STYLE.md`, [DIRECTOR.md](../../../DIRECTOR.md), and [TECHNIQUE.md](../../../TECHNIQUE.md). Work in `films/<slug>/` unless the user specifies a destination. Write `TREATMENT.md` before opening any demo source (with the Edit & Documentary exception in `AGENTS.md`). Stop at the storyboard only when requested. For a finished film, verify the actual render with `ffprobe` and representative frames, and deliver the source, rebuild command, and final media.
- **Voiceover (Thai / English / Chinese).**
  - Thai (and multilingual): `.venv/bin/python core/tts/tts_th.py lines.json out/` (uses `edge-tts`, default `th-TH-PremwadeeNeural` or `th-TH-NiwatNeural`, online).
  - English (offline): `.venv/bin/python core/tts/tts.py lines.json out/` (Kokoro ONNX).
  - Chinese (online): `.venv/bin/python core/tts/tts_zh.py lines.json out/` (`edge-tts`).
  - Speech verification & word timings: `.venv/bin/python core/tts/asr_check.py lines.json out/` (supports `th`, `en`, `zh`, `ja`, `ko`).
- **Make or reuse a personal style.** Follow [MY-STYLES.md](../../../MY-STYLES.md). Use `my-styles/` for new saved styles and also check `~/lemo-my-styles/README.md` for existing styles.
- **Styles marked ✦ (image generation).** Invoke Antigravity's built-in `image-generator` subagent with the style's prompts, references, and aspect ratio, then save the generated images under the paths required by the style.

For dependencies, run `LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps voice music` from the root. See [the Antigravity guide](../../../docs/antigravity.md) for setup, Thai fonts, upstream demo fetching, and troubleshooting.
