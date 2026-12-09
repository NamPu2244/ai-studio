# โครงสร้าง Lemo Studio (แผนที่โปรเจกต์ฉบับอ่านจบใน 1 นาที)

```
lemo-opuscar-standalone/
├── studio/                  # แอปเว็บ Lemo Studio (รันด้วย npm run studio)
│   ├── server.mjs           # HTTP API (โปรไฟล์, สตอรีบอร์ด, เสียง, Flow, หั่นบอร์ด, ดึง Downloads)
│   ├── store.mjs            # Schema และการจัดเก็บโปรไฟล์ลง films/studio-<id>/
│   ├── prompts.mjs          # ตัวสร้าง Prompt & แปลงผลลัพธ์ของ Antigravity
│   ├── jobs.mjs             # คิวงานผลิต: พากย์เสียง -> เจนภาพ -> QA -> เรนเดอร์ -> มิกซ์เสียง
│   ├── voices/              # เสียงอ้างอิง Local Clone (Him / She + custom)
│   └── public/              # หน้าจอเว็บ Studio (index.html, studio.js, studio.css)
│
├── core/                    # เอนจินผลิตสื่อกลาง (แยกตามหน้าที่ชัดเจน)
│   ├── tts/                 # ระบบเสียงพากย์กลาง
│   │   ├── tts_gemini.py    # Google Gemini TTS (1-Request Batch + Auto-Rotate โมเดลเมื่อติด 429)
│   │   ├── tts_clone.py     # Local Offline Voice Clone (Him / She)
│   │   ├── tts_elevenlabs.py# ElevenLabs v3 (ตัวเลือกเสริม)
│   │   └── asr_check.py     # จัดเวลาคำพูด (Whisper + Thai word timestamps)
│   ├── doc/                 # เอนจินสารคดี Netflix / CCTV (ฟรี 0 เครดิต)
│   │   ├── doc_engine.py    # 7 โหมด (crime, scandal, news, history, redacted, chat, cctv)
│   │   └── doc_sound.py     # เสียงประกอบสารคดี (boom, riser, whoosh, chat, cctv)
│   ├── flow/                # ชุดเครื่องมือ Google Flow / Veo & Storyboard
│   │   ├── flow_pack.mjs    # สร้าง Master Storyboard Lock + Veo Video Prompts
│   │   └── slice_storyboard.py # หั่นแผ่น Master Storyboard Grid ใส่ทุกฉาก (0 เครดิต)
│   ├── render/              # ตัวเรนเดอร์และประกอบไทม์ไลน์ Hybrid
│   │   ├── video.mjs        # เรนเดอร์ฉาก Lemo HTML5/Canvas/3D
│   │   ├── assemble_hybrid.mjs # รวมฉาก Lemo + Doc + Flow MP4 + Image + Look Preset
│   │   ├── kinetic_overlay.py  # ซับไตเติลคีเนติกไทยไฮไลต์ตามคำ (Pillow RGBA)
│   │   └── mux.sh           # มิกซ์เสียง -14 LUFS + ส่งออก MP4
│   ├── audio/               # ดนตรีประกอบอะคูสติก 12 พาเลต & Foley SFX
│   └── fonts/               # ฟอนต์ไทย OFL ที่โหลดมาพร้อมใช้
│
├── styles/                  # คลังสไตล์ต้นแบบ Lemo 99 สไตล์ (ห้ามแก้ไฟล์งานจริงในนี้)
├── my-styles/               # สไตล์ส่วนตัวของคุณ
├── films/                   # งานคลิปทั้งหมดของคุณ (ถูก gitignore แยกไว้ปลอดภัย)
└── .lemo-cache/             # แคชเสียง & API Key ที่เก็บเฉพาะในเครื่อง (ถูก gitignore)
```

## เวิร์กโฟลว์ทำคลิปวันละ 1 เรื่อง (สั้นที่สุด)
1. กด **สร้างโปรไฟล์ใหม่** → เลือกแนวคลิปหลัก (`Lemo` / `Stickman 3D · Flow` / `สารคดี Netflix` / `Hybrid`)
2. พิมพ์ไอเดียในแชทขวา → ได้สตอรีบอร์ด + ปุ่มทดลองฟังเสียงรายฉาก
3. *(ถ้าใช้แนว Stickman 3D / Flow)* กด **Flow / หั่นบอร์ด** → คัดลอก Master Storyboard Prompt ไปเจน 1 ภาพ → กด **ดึงจาก Downloads → หั่นใส่ทุกฉากเลย** (0 เครดิต!) แล้วค่อยส่งเฉพาะ 1–2 ฉากเด่นไปเจนใน Google Flow
4. กด **สร้างวิดีโอ** → ได้ MP4 1080p พร้อมพากย์ Gemini TTS + ซับคีเนติกไทย + BGM + SFX จบในไฟล์เดียว
