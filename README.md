<div align="center">

# AI Studio · Lemo-Opuscar Standalone

**Code-Rendered AI Film Production Studio built exclusively for Antigravity (`agy`).**  
สร้างภาพยนตร์สั้น แอนิเมชัน และนิทานแฟนตาซีครบวงจรด้วยโค้ด 100% — ตั้งแต่คุยกับผู้กำกับ AI, วางสตอรีบอร์ด, พากย์ไทยหลายเอนจิน, แต่งดนตรีออร์แกนิก 3 เลเยอร์, ซับไทย Kinetic ธรรมชาติ ไปจนถึงเรนเดอร์ 1080p/30fps และมิกซ์เสียงมาตรฐาน -14 LUFS

[![Node](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](#prerequisites)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](#prerequisites)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL2-000000?logo=three.js&logoColor=white)](#key-features)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-7%2B-007808?logo=ffmpeg&logoColor=white)](#prerequisites)

[Quick Start](#quick-start) · [Key Features](#key-features) · [Custom Style: Cozy Painted Diorama](#featured-personal-style-cozy-painted-diorama) · [Architecture](#architecture) · [Documentation](#documentation)

</div>

---

## Featured Personal Style: Cozy Painted Diorama

Built in [`my-styles/cozy-diorama/`](my-styles/cozy-diorama/STYLE.md) and automatically available at the top of **Lemo Studio → My styles**: a hand-painted 3D matte clay-and-wood miniature fantasy world with two-temperature HD-2D-grade lighting, shadow-casting practical lanterns, cutout-safe GTAO, tilt-shift depth of field, charming 2.5-head Chibi cutout standees, and clean Thai kinetic captions.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="my-styles/cozy-diorama/styleframe-day.jpg" alt="Cozy Painted Diorama — Golden Storybook Daylight" width="100%" />
      <br />
      <b>Golden Storybook Daylight</b><br />
      <sub>Matte sculpted clay hills, sweeping afternoon shadows, volumetric sunbeams & natural Thai kinetic captions.</sub>
    </td>
    <td width="50%" align="center">
      <img src="my-styles/cozy-diorama/styleframe-night.jpg" alt="Cozy Painted Diorama — Indigo Lantern Night" width="100%" />
      <br />
      <b>Indigo Lantern Night</b><br />
      <sub>Velvety midnight-indigo moonlight, shadow-casting amber practical lanterns, glowing cottage windows & fireflies.</sub>
    </td>
  </tr>
</table>

---

## Key Features

### 1. Local Web Production Studio (`npm run studio`)
- **Director Chat → Storyboard → Production**: Brainstorm story beats with the AI Director, confirm directly into an editable shot-by-shot storyboard, or split long novels into multi-episode series (`EP 01..N`) with shared cast continuity.
- **Interactive Live Scene Preview**: Scrub through rendered Three.js / Canvas2D scenes directly inside the Studio UI (`iframe` live player) with Play/Pause, timeline scrubber, and one-click **Shot Jump** chips.
- **Per-Shot Surgical Re-roll**:
  - **Fix Visual (`revise-shot`)**: Edit a single shot with targeted `edit_file` changes while keeping locked narration audio and all other shots intact.
  - **Re-take Voice (`retake-voice`)**: Re-record a single shot's voiceover (bypassing cache) with **~2–5 s fast re-mux** when duration shift is `<= 0.35 s`.
- **Safe Style Switching & Auto-Staged Engines**: Switching styles on an existing project automatically clears mismatched engines/source files and enforces active style authority; personal styles in `my-styles/<slug>/demo/engine/` are auto-staged alongside library styles.

### 2. 99 Built-in Film Styles + Personal Style System (`my-styles/`)
- Browse all **99 library styles** across 15 visual categories in [`styles/README.md`](styles/README.md) (from *2.5D Pixel Art*, *Paper-cut Lightbox*, *Paper Pop-up Book*, and *Watercolor Brush* to *Tilt-Shift Miniature*, *Risograph*, and *CRT ASCII Terminal*).
- Create and save personal styles into [`my-styles/`](my-styles/README.md) using the [`MY-STYLES.md`](MY-STYLES.md) workflow — they appear first under **My styles** in Lemo Studio with automatic poster thumbnails and reusable engine staging.
- Three styles marked ✦ (*Comic History Cartoon*, *Manga Panels*, *Text Flash Cuts*) use Antigravity's built-in `image-generator` subagent; all other styles render 100% deterministically in code.

### 3. Natural Thai Kinetic Captions & Zero-Token Visual QA
- **Zero-Gap Thai Word Alignment**: Both [`core/lib.js`](core/lib.js) (`alignScriptWords` + `drawKineticCaption`) and [`core/render/kinetic_overlay.py`](core/render/kinetic_overlay.py) render exact clean script text from `shot.voice` aligned piecewise-linearly to Whisper word timestamps — eliminating Whisper mis-splits, fake spaces between Thai words, and 1-word orphan pages.
- **Anti-Whiteout HDR & Cutout-Safe GTAO**: Soft filmic HDR highlight knee above `3.5` (capped at `12.0`) in [`core/three/post.js`](core/three/post.js) and [`my-styles/cozy-diorama/demo/engine/post_cozy.js`](my-styles/cozy-diorama/demo/engine/post_cozy.js) protects character faces from bloom whiteout, while cutout-safe GTAO removes rectangular AO seams around 2D standees.
- **Zero-Token Pre-Flight QA**: Automated headless Chromium still checks (`still.mjs`), legibility checks (`readcheck.mjs`), and PIL/NumPy detectors for `blank`, `nan_block`, `whiteout`, and `too_dark` frames before full rendering begins.

### 4. 3-Layer Cinema Audio & Multi-Key Thai Voice Hub
- **Multi-Key Gemini TTS Rotation + Auto Local Voice Clone Fallback**: Configure up to 12 Gemini API keys in Voice Hub (masked in UI/API, passed safely via `0600` temp file) with automatic `(key × model)` rotation on `429` rate limits, incremental progress saving, and seamless fallback to local zero-shot Thai voice cloning (`clone-him`, `clone-she`, or custom reference audio via `.venv-clone`) if daily quota is exhausted. Also supports ElevenLabs and Edge TTS.
- **Story Score** is the Studio default. It develops a sampled theme through the story beats in any of 12 palettes. The storyboard controls musical rests and shifts in energy.
- **Recorded Foley and Continuous Ambience** use the material, distance, and timing of each cue. Code animation, AI Cinema, and hybrid shots share the same mixer. The final mix targets **−14 LUFS** and **≤ −1 dBTP**. [Recording sources](core/audio/foley-recordings/bank.json) · [Mixer](core/render/mux.sh)
- The soundtrack runs locally. On first use the sampler downloads missing free instrument packs required by the selected palette. To prepare all 12 palettes for offline use, run `sh tools/fetch.sh instruments all`. Start Studio with `LEMO_FETCH=0 npm run studio` to use only installed packs.
- Studio applies the default on the next render of existing projects. The audio settings preserve an explicit choice of the classic mix, an uploaded music track, or a soundtrack without music.

### 5. Lean Token Pipeline & Shared Runtime Helpers
- **Engine API Digest** ([`studio/style-digest.mjs`](studio/style-digest.mjs)): Auto-extracts compact JS export signatures from staged `./engine/*.js` files directly into the visual builder prompt to avoid redundant file reads.
- **Shared Runtime Boot Helpers**: [`core/three/hd2d_boot.js`](core/three/hd2d_boot.js) (`bootHd2d`) and [`core/studio_shell.js`](core/studio_shell.js) (`bootCanvas2d`) eliminate ~150–200 lines of repeated WebGL/Canvas/timeline/caption boilerplate per generated film.

---

## Architecture

```mermaid
flowchart LR
    U["User Prompt / Novel"] --> UI["Lemo Studio UI<br/>(studio/server.mjs · :4173)"]
    UI --> D["Director Chat & Storyboard<br/>(Antigravity CLI · agy)"]
    D --> V["Voice Hub & Whisper Timing<br/>(Multi-Key Gemini TTS / Local Clone)"]
    V --> S["Visual Builder + Staged ./engine/<br/>(99 Library Styles + my-styles/)"]
    S --> QA["Zero-Token Pre-Flight QA<br/>(still.mjs · readcheck.mjs · PIL/NumPy)"]
    QA --> R["Parallel Chromium Frame Render<br/>(core/render/video.mjs)"]
    V --> M["Acoustic Score + Foley SFX<br/>(studio_score.py · sfx.py)"]
    R --> MUX["Broadcast Mux (-14 LUFS)<br/>(core/render/mux.sh → film.mp4)"]
    M --> MUX
```

---

## Prerequisites

- **OS**: macOS (Apple Silicon / Intel) or Linux
- **Node.js**: `>= 20` (tested on Node 24–26)
- **Python**: `>= 3.11` (with `.venv` for core audio/QA and optional `.venv-clone` for local zero-shot voice cloning)
- **FFmpeg**: `>= 7`
- **Coding Agent**: Antigravity CLI (`agy`)

---

## Quick Start

### 1. Clone & Install Dependencies

```sh
git clone https://github.com/NamPu2244/ai-studio.git
cd ai-studio

export LEMO_OPUSCAR_HOME="$PWD"
LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps voice music
sh tools/fetch.sh hdri
```

*(Optional helper scripts in `tools/`: `fetch_thai_fonts.sh`, `fetch_vendor_libs.sh`, `fetch_posters.sh`, and `fetch_demo.sh <slug>`.)*

### 2. Launch Lemo Studio (Web UI)

```sh
npm run studio
```

Open **`http://localhost:4173`** in your browser:
1. Open **Voice Hub (ตั้งค่าเสียง)** to add one or more Gemini API keys (optional — local Thai voice clone fallback works offline out of the box).
2. Pick a style (try **Cozy Painted Diorama** under **My styles**, or any of the 99 library styles).
3. Chat with the AI Director, confirm your storyboard, preview live scenes, tweak individual shots or voice takes, and export 1080p MP4!

### 3. Direct Chat in Antigravity (`agy`)

Open this repository directly in Antigravity (`agy`) and describe your film in Thai or English — Antigravity automatically discovers [`.agents/skills/lemo-opuscar/SKILL.md`](.agents/skills/lemo-opuscar/SKILL.md) and [`AGENTS.md`](AGENTS.md):

```text
สร้างหนังสั้นความยาว 45 วินาที สไตล์ Cozy Painted Diorama เล่าเรื่องร้านตะเกียงวิเศษกลางป่าหมอก พากย์ภาษาไทย
```

---

## Testing

```sh
# Fast JS unit tests (store, prompts, Thai caption alignment, multi-key parsing, engine API digest)
npm run test:unit

# Python audio / kinetic caption / multi-key TTS rotation tests
npm run test:py

# Full Node test suite (includes SSE & preflight render tests)
npm test
```

---

## Project Structure

| Path | Description |
|---|---|
| [`studio/`](studio/) | Lemo Studio HTTP/SSE backend (`server.mjs`, `store.mjs`, `prompts.mjs`, `style-digest.mjs`), modular job pipeline (`studio/jobs/`), and Web UI (`studio/public/`). |
| [`core/`](core/) | Shared rendering (`video.mjs`, `still.mjs`, `readcheck.mjs`, `mux.sh`), runtime helpers (`lib.js`, `studio_shell.js`, `three/hd2d_boot.js`, `three/post.js`), audio/score (`studio_score.py`, `sfx.py`), TTS engines (`tts_gemini.py`, `tts_clone.py`, `tts_th.py`, `tts_elevenlabs.py`), Thai fonts, and offline vendor libs. |
| [`my-styles/`](my-styles/README.md) | Personal custom film styles (including [`cozy-diorama`](my-styles/cozy-diorama/STYLE.md) with reusable 3D diorama & Chibi standee engine). |
| [`styles/`](styles/README.md) | 99 built-in library film style prompts (`STYLE.md`) and metadata (`style.json`). |
| [`tests/`](tests/) | Automated JS & Python unit, SSE, and preflight render tests. |
| [`docs/`](docs/PROJECT_STRUCTURE.md) | Guides for [Lemo Studio](docs/studio.md), [Antigravity setup](docs/antigravity.md), [Project Structure](docs/PROJECT_STRUCTURE.md), and [MCP/Skills](docs/mcp-and-skills.md). |
| `films/` | Local generated film projects & exports *(gitignored)*. |
| `.lemo-cache/` | Local Studio settings, API keys, and TTS caches *(gitignored — never committed)*. |

---

## Documentation

- [`AGENTS.md`](AGENTS.md) — Agent workflow rules and Headless Lemo Studio mode
- [`DIRECTOR.md`](DIRECTOR.md) — Directing craft: pacing, camera grammar, sound, and self-checks
- [`TECHNIQUE.md`](TECHNIQUE.md) — Frame-by-frame rendering, TTS, scoring, and broadcast mixing
- [`MY-STYLES.md`](MY-STYLES.md) — Guide to creating, proving, and saving custom personal styles
- [`docs/studio.md`](docs/studio.md) — Lemo Studio UI overview
- [`docs/antigravity.md`](docs/antigravity.md) — Antigravity local setup, Thai fonts, and sandbox notes

---

## Attribution & License

Built on top of the open-source **[Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar)** toolkit by Lemomo (SecondFirst Pty Ltd, trading as LemoLab). See [`LICENSE`](LICENSE) and [`REUSE.toml`](REUSE.toml) for per-directory code (MIT) and documentation (CC BY-NC 4.0) terms.
