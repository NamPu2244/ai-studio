# Lemo-Opuscar in Antigravity

Open this repository in **Antigravity** (`agy` CLI or IDE). Antigravity automatically discovers [AGENTS.md](../AGENTS.md) and the project skill in [`.agents/skills/lemo-opuscar/SKILL.md`](../.agents/skills/lemo-opuscar/SKILL.md).

## Quick start (direct chat — simplest workflow)

Just tell Antigravity what film you want in Thai or English:

```text
ทำคลิป 30 วินาที สไตล์ Watercolor Brush เรื่องร้านกาแฟริมคลอง พากย์เสียงไทยผู้หญิง
```

```text
Make a 20-second Neon Tubes film about how fireflies signal to each other.
```

Antigravity directs the film end-to-end: treatment → code animation → built-in voiceover & ASR check → music/foley → headless Chromium render → FFmpeg loudnorm mux → verification.

For a simple local web interface (brief, style gallery, shots, built-in TTS, and Antigravity CLI render queue), run:

```sh
npm run studio
```

Then open [Lemo Studio](http://127.0.0.1:4173). See [Lemo Studio guide](studio.md).

## Local runtime & tiers

Requires **Node.js 20+**, **FFmpeg 7+** (`ffmpeg` + `ffprobe`), and **Python 3.11–3.13** (or `uv`).

```sh
export LEMO_OPUSCAR_HOME="$PWD"
sh plugin/skills/lemo-opuscar/scripts/setup.sh
LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps voice music
sh tools/fetch.sh hdri
```

- `core`: Playwright Chromium, Three.js, Python core audio/image packages.
- `voice`: Kokoro ONNX (offline English), `edge-tts` (online Thai/Chinese/multilingual neural voices), `faster-whisper` (speech verification & word timestamps).
- `music`: `numba` for plucked-string physical modeling (`core/audio/pluck.py`). Sampled instruments (`core/audio/sampler.py`) download on demand or via `sh tools/fetch.sh instruments <lib>`.
- `hdri`: Poly Haven HDRIs for 3D styles.

## Built-in Voiceover (Thai, English, Chinese)

- **Thai (online, free, no API key):**
  ```sh
  .venv/bin/python core/tts/tts_th.py lines.json out_dir/
  ```
  Default voice: `th-TH-PremwadeeNeural` (female) or `--voice th-TH-NiwatNeural` (male). Supports `rate`, `pitch`, and `say` (spoken pronunciation separate from subtitle `text`).
- **English (offline, Apache-2.0):**
  ```sh
  .venv/bin/python core/tts/tts.py lines.json out_dir/
  ```
- **Chinese (online):**
  ```sh
  .venv/bin/python core/tts/tts_zh.py lines.json out_dir/
  ```
- **Verification & word timestamps (all languages including Thai):**
  ```sh
  .venv/bin/python core/tts/asr_check.py lines.json out_dir/
  ```

## Thai fonts

Bundled OFL Thai fonts live in `core/fonts/` (fetched via `sh tools/fetch_thai_fonts.sh` when needed) so Thai titles and subtitles render crisply offline with `@font-face` at `/core/fonts/...`.

## Image generation (✦ styles)

Three styles (**Manga Panels**, **Text Flash Cuts**, **Comic History Cartoon**) require generated artwork. In Antigravity, use the built-in **`image-generator`** subagent with the style's prompt, reference images, and aspect ratio, and save the returned image under the path expected by the film project.

## Fetching upstream demo source on demand

All 99 `STYLE.md` specifications are local. If you want to inspect a specific style's upstream reference demo code after writing `TREATMENT.md`, run:

```sh
sh tools/fetch_demo.sh <slug>
```

## macOS sandbox notes

On macOS, headless Chromium (`MachPortRendezvousServer`) and online tools (`tts_th.py`, `tts_zh.py`, `tools/fetch.sh`, `agy`) require running outside the shell sandbox (`BypassSandbox: true` in Antigravity, or directly in your terminal). Keep local build/check steps sandboxed whenever possible.
