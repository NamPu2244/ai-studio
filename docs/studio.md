# Lemo Studio

Lemo Studio is a local interface for making clips with this Lemo-Opuscar checkout and your existing Codex CLI login.

Run these commands from the repository root.

    LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps
    codex login status
    npm run studio

Open [Lemo Studio](http://127.0.0.1:4173). If the CLI reports that you are signed out, run codex login and choose **ตรวจการเชื่อมต่อ** under **คิวงาน**. On macOS, launch Studio from your terminal or approve the launch in Codex so Chromium can start.

## Make a clip

1. Create a project with the plus button, enter a brief, and select a style from the library. Project settings control orientation, resolution, frame rate, language, and target length.
2. Add shots yourself or choose **วางสตอรีบอร์ด** to have Codex write a treatment and shots. Each shot has a name, duration, visual direction, and optional dialogue or caption text. The sum of shot durations sets the final length.
3. Upload references and media under **ไฟล์โปรเจกต์**. Use the **เสียง** tab to select an uploaded narration track and music track. Studio produces an optional SRT from shot text.
4. Choose **สร้างซอร์สด้วย Codex** to prepare the film page, or **เรนเดอร์คลิป** to prepare and render it in one step. The job queue shows the selected model, status, and logs. You can stop work from the queue.
5. Play the finished clip in the monitor and download the MP4 or SRT. A previous export stays playable while you edit the project or create another version.

The sample project shows an upstream style reference before you produce a film. Image-driven styles such as Manga Panels need suitable uploaded images or permission to call the image generator for that particular job. Refer to the selected style's STYLE.md for its asset and tool requirements. The workspace gallery reads the upstream catalog and personal styles saved under my-styles.

## Local files and settings

Projects, uploads, generated source and exports reside under films/studio-<id>/. Each run has its own directory under runs/. Project metadata lives in studio.json. Each source run retains the treatment, page, companion files and credits that Codex creates.

Studio uses the available models reported by the signed-in Codex CLI. Select a model for a project in **คิวงาน**, or leave model selection on automatic. Set LEMO_CODEX_MODEL when starting Studio to choose a model for every project in that server. LEMO_CODEX_BIN can point to an alternative Codex CLI executable and LEMO_STUDIO_PORT changes the localhost port.

Studio listens on IPv4 loopback. Codex receives the brief and any resources it needs for the job you start. The renderer uses the checkout's Lemo-Opuscar tools and reads project assets locally.
