# Lemo-Opuscar Ecosystem: Agent Skills, MCP Servers & Local AI Extensions

เอกสารสรุปชุด **Agent Skills**, **MCP Servers** และ **Local Apple Silicon AI Extensions** ที่ติดตั้งและพร้อมต่อยอดในโปรเจกต์นี้

## 1. Installed Project Agent Skills (`.agents/skills/` — โหลดอัตโนมัติใน Antigravity)
- **`lemo-opuscar`** — คู่มือหลัก 99 สไตล์และการผลิตหนังด้วยโค้ด
- **`story-continuity-director`** — โครงสร้างเรื่อง Hook → Build → Turn → Payoff, กฎบทพูดภาษาไทยธรรมชาติ, สัดส่วน 9:16/16:9 และ Series Continuity Bible
- **`motion-craft-canvas`** — สูตรแอนิเมชัน deterministic (`window.render(t)`), ไลบรารีออฟไลน์ `/core/vendor/` (`GSAP`, `Rough.js`, `p5.brush`), ตัดคำไทย `Intl.Segmenter`, `window.TEXTS` และ `window.EV`
- **`threejs-cinematic-3d`** — เทมเพลต `importmap`, `/core/three/post.js`, Poly Haven 2K HDRI, `/core/post/crt.js` และความปลอดภัย GPU บน Metal
- **`audio-sound-design`** — ระบบเสียง 3 เลเยอร์ (Thai Voice Cloning + 12-Palette Acoustic Score + `pedalboard` + Frame-synced Foley SFX)

## 2. Recommended MCP Servers (`agy mcp`)

### ติดตั้งพร้อมใช้ทันที (Zero API Key)
- **Playwright MCP (Microsoft Official)** — Automated browser & visual layout QA:
  ```sh
  agy mcp add playwright -- npx -y @playwright/mcp@latest
  ```

### ตัวเลือกเสริม (ติดตั้งเมื่อต้องการใช้งานเฉพาะด้าน)
- **Local FFmpeg / Video Editing MCP (`KyaniteLabs/kinocut` หรือ `yubraaj11/ffmpeg-mcp`)** — สำหรับสไตล์ Edit & Documentary / ตัดต่อฟุตเทจจริง:
  - Repo: `https://github.com/KyaniteLabs/kinocut` / `https://github.com/yubraaj11/ffmpeg-mcp`
- **Freesound SFX MCP (`johnkimdw/freesound-mcp-server`)** — ค้นหาและโหลดเสียง Foley/Ambience CC0 จริง (ต้องใช้ Freesound API Key ฟรีจาก `freesound.org/apiv2/apply`):
  - Repo: `https://github.com/johnkimdw/freesound-mcp-server`
- **ComfyUI MCP (`artokun/comfyui-mcp`)** — คุม Local ComfyUI (Flux/LoRA/ControlNet) สร้างภาพและคุมหน้าตาตัวละครในเครื่อง:
  - Repo: `https://github.com/artokun/comfyui-mcp`

## 3. Optional Local Apple Silicon (M5) AI Model Upgrades
- **ThonburianTTS (`biodatlab/thonburian-tts`)**: Thai-specialized F5-TTS/E2-TTS voice cloning (Mahidol University + Looloo Tech) — ใช้เทียบหรือสลับกับ F5-TTS-TH-V2 ใน `.venv-clone`
- **ACE-Step 1.5 MLX (`sw30labs/ace-step-1.5-mlx` / `ServeurpersoCom/acestep.cpp`)**: MIT-licensed local AI full-song music generator บน Apple Silicon MLX/Metal สำหรับโหมดแต่งเพลง AI เฉพาะคลิป
- **TangoFlux (`declare-lab/TangoFlux`) / MMAudio (`VAST-AI-Research/MMAudio`)**: Local AI Text-to-SFX และ Video-to-SFX
