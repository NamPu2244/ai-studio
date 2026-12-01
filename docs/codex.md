# Lemo-Opuscar in Codex

Open this checkout as a local project in Codex, or run `codex` from the checkout in your terminal. Codex discovers the project skill in [`.agents/skills/lemo-opuscar/`](../.agents/skills/lemo-opuscar/SKILL.md). Mention `$lemo-opuscar` in a new prompt or ask by name in natural language.

```text
$lemo-opuscar Make a 15-second Neon Tubes film about how fireflies signal to each other.
```

You can ask for style suggestions, stop at a storyboard for review, produce a finished film, or create a reusable personal style. Browse styles by English name, Chinese name, or folder in the [style index](../styles/README.md).

For a local interface with a preview monitor, shot timeline, asset uploads and a Codex job queue, open [Lemo Studio](studio.md).

## Local runtime

Install Node.js 20+, FFmpeg 7+ (including `ffprobe`), and Python 3.11+ or `uv`. From the checkout:

```sh
export LEMO_OPUSCAR_HOME="$PWD"
sh plugin/skills/lemo-opuscar/scripts/setup.sh
LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps
```

The first command reports the available tools and tiers. The second installs JavaScript packages, Python packages and the matching headless Chromium inside the checkout. To add voice or procedural music when a film uses them, append `voice`, `music`, or both to the second command. Kokoro requires Python 3.11–3.13. The [build guide](../TECHNIQUE.md#1-requirements-and-install) has the system requirements, download sizes and style-specific tools.

A locally installed Chromium is used automatically by the film renderer. Use `PLAYWRIGHT_CHROME=/absolute/path/to/chrome` for an existing executable or `PLAYWRIGHT_BROWSERS_PATH` to select another Playwright install. Try `LEMO_ANGLE=swiftshader` when a GPU-backed WebGL render loses its context.

If the macOS shell sandbox blocks Chromium from starting, run the render command through Codex's approval prompt.

## Film and personal style files

- Film projects default to `films/<slug>/`. Keep the treatment, source, assets and build script in that folder.
- New approved personal styles default to `my-styles/<slug>/` with an entry in `my-styles/README.md`. Codex also looks in the upstream `~/lemo-my-styles/README.md` for existing personal styles.
- If this is a sparse clone, fetch a demo's source when the production workflow calls for it with `sh plugin/skills/lemo-opuscar/scripts/setup.sh demo <slug>`. Fetch the bundled demo textures and models if needed with `git sparse-checkout add '/core/assets/polyhaven/'`. To materialize every tracked file, including the gallery artwork, run `git sparse-checkout disable`.

## Image generation

Manga Panels, Text Flash Cuts and Comic History Cartoon (✦) use generated images as input to the code renderer. If an image tool is exposed in the Codex session, use it and place its output at the paths required by the selected style. Otherwise, check the CLI route:

```sh
python3 core/image/gen_image.py --check
```

This checks the CLI and login. The first image confirms account access. The [core tool reference](../core/README.md#image-generation) covers aspect ratios, reference images and another image provider.

Lemo-Opuscar is by Lemomo (LemoLab). This checkout adds a local Codex integration to the upstream workflow. See [LICENSE](../LICENSE) for the terms for code, documentation and demo assets.
