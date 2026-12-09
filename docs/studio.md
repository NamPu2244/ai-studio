# Lemo Studio (Antigravity Bento Workspace)

Lemo Studio is a single-page modular Bento interface powered exclusively by **Antigravity** (`agy` CLI) and Lemo-Opuscar's built-in voiceover & rendering pipeline.

```sh
npm run studio
```

Open [Lemo Studio](http://127.0.0.1:4173).

## Workflow

1. **Create or select a Profile first** (Profile Hub):
   - **คลิปสั้นจบในตัว (Standalone Short)**: Name, style (from 99 styles), aspect ratio, resolution, target length, and narrator voice (with live **ทดสอบเสียง** preview).
   - **การ์ตูน / ซีรีส์รายตอน (Episodic Series)**: Includes shared **World/Premise** and **Main Characters (Cast Bible)** that Antigravity keeps consistent across `EP 01`, `EP 02`, `EP 03`…
2. **Work on one clean Bento page**:
   - **💬 Chat Block**: Type naturally what video to create or what to adjust — Antigravity generates/revises `index.html` + `shots.json`, synthesizes built-in voiceover, renders frames, and masters MP4 automatically.
   - **🎬 Video Stage Block**: Large preview player with progress bar, MP4/SRT download, and fullscreen expand (`⤢`).
   - **🎙️ Voice Block**: Switch between Thai female/male (online), Thai macOS Kanya (offline), English Kokoro (offline), Chinese, custom upload, or silent — with instant **▶ ทดสอบเสียง** playback and 1-click re-render with the new voice.
   - **Expandable Blocks (`⤢`)**: Click expand on any block to open the 99-style searchable gallery, shot editor, Series Cast Bible, Episode manager, file uploads/BGM, or Antigravity logs & model selector.
