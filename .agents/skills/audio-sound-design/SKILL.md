---
name: audio-sound-design
description: Direct 3-layer cinema soundtracks in Lemo-Opuscar: Thai zero-shot voice cloning (Him/She + Glossary + say overrides), 12-palette shot-synced acoustic scores (core/audio/studio_score.py + sampler.py + pedalboard), and frame-synced Foley SFX (window.EV + sfx.py + Freesound/FFmpeg MCP).
---

# 3-Layer Cinema Sound Design Skill (Lemo-Opuscar)

## 1. Layer 1 — Thai Voiceover (`core/tts/tts_clone.py`)
- Studio synthesized voices are strictly `clone-him` (Him) and `clone-she` (She) (plus `upload` and `none`).
- Use per-shot `speaker` (`clone-him` / `clone-she` / `none`) for natural 2-character dialogues.
- Use `say` (spoken Thai phonetic override) + project `glossary` whenever subtitles keep English brand/character names (`Aeon -> อีออน`).
- Shared cache lives at `.lemo-cache/tts-clone` (`--cache-dir`), and `core/tts/asr_check.py` verifies speech fidelity + outputs `words.json`.
- Vocal mastering runs automatically through Spotify `pedalboard` (85 Hz HPF, warm body boost, 3.4 kHz presence clarity, 2.8:1 gentle compression, -1.5 dB limiter).

## 2. Layer 2 — Style-Authentic Acoustic Score (`core/audio/studio_score.py`)
Never use generic raw sine-wave pads. `studio_score.py` chooses among **12 real-instrument palettes** mapped to all 99 styles (`explainer`, `cinematic`, `eastern`, `modern`, `action`, `news`, `vintage_jazz`, `suspense`, `whimsical`, `retro_game`, `baroque`, `lofi_warm`) using 97 sampled instruments (`salamander`, `vsco2ce`, `karoryfer`, `freepats`, `vcsl`) + `pluck.py`:
- Aligns subtle accents to shot cuts (`shots[].start`).
- Sculpts energy curve toward the climax shot (`mood: "climax"|"turn"|"reveal"`).
- Inserts a brief dramatic breath (~0.45s dip) right before the climax on films >= 18s.
- Applies `pedalboard` vocal-pocket EQ (-3.2 dB at 2.4 kHz) + FFmpeg `sidechaincompress` ducking under voiceover + emits `CREDITS` for CC-BY samples.

## 3. Layer 3 — Foley & Ambience (`window.EV` + `core/audio/sfx.py`)
- Export `window.EV = [{ t, type, gain, pan }]` from `index.html` (`whoosh`, `click`, `clack`, `pop`, `thump`, `crash`, `creak`, `ding`, `step`, `ignite`, `rumble`, `heartbeat`).
- For Edit & Documentary or bespoke real-world foley, pair with Freesound MCP / local FFmpeg MCP (`kinocut` / `ffmpeg-mcp`) to fetch CC0 ambience and spot effects, mastered to `-14 LUFS` / true peak `<= -1.0 dBTP` via `core/render/mux.sh`.
