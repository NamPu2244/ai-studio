---
name: lemo-opuscar
description: Browse Lemo-Opuscar film styles, plan storyboards, and produce code-rendered films with Lemo-Opuscar. Use for a new film, animation, explainer, promo, or reusable film style when the user asks for Lemo-Opuscar or a style from its catalog. Also use to adapt, save, and reuse personal Lemo-Opuscar styles.
---

# Lemo-Opuscar

Use the checkout that contains this skill. Its root is three directories above the skill folder and contains `AGENTS.md`, `styles/`, and `core/render/`. Run library commands from that root. Set `LEMO_OPUSCAR_HOME` to this root when invoking the upstream setup script, so a preexisting environment variable cannot redirect the project.

Read [AGENTS.md](../../../AGENTS.md) for the production workflow. Follow the relevant path:

- **Browse or pick a style.** Use the personal style indexes described in AGENTS.md and [the library index](../../../styles/README.md). Match names in either language or by folder. For recommendations, show a few fits with their visual differences and data or renderer requirements. Show the full catalog if requested or if the user wants to browse it before choosing.
- **Make a film.** Read the selected `STYLE.md`, [DIRECTOR.md](../../../DIRECTOR.md) and [TECHNIQUE.md](../../../TECHNIQUE.md). Work in `films/<slug>/` unless the user gives a destination. Write the treatment before opening the demo, with the documentary exception in AGENTS.md. Stop at the storyboard only when requested. For a finished film, verify the actual render with `ffprobe` and representative frames and deliver the source, rebuild command and final media.
- **Make or reuse a personal style.** Follow [MY-STYLES.md](../../../MY-STYLES.md). In this checkout, use `my-styles/` for new saved styles and read the home index for existing styles. A draft stays with its film until the user chooses to keep it.

For a render, use `LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps` from the root. Add `voice` or `music` when the chosen pipeline needs that tier. For a style marked ✦, use an available session image tool or the existing CLI helper, and save assets under the style's expected paths. [Codex setup and troubleshooting](../../../docs/codex.md) covers dependencies, image generation, and sparse demos.
