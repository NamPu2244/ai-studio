# Webtoon Drama Stage — demo

One example among many. Don't reuse its story, arc, shots, props or timings.

> This demo predates the locked 2026-12-10 reference update. Its cutout code remains a technique example, but its art is not the approved visual target. Use `STYLE.md` and its locked references for new films. Rebuild this demo before treating it as visual proof.

*The Last Return* is a 20-second original Thai dialogue scene. A librarian notices that a courier is leaving for the bus stop without the red book he came to collect. She calls from her window. He stops, turns and thanks her. The story is separate from the reference video and from the `comic-history` technique demo.

## Shots

| Seconds | Shot | What proves the style |
|---|---|---|
| 0–3 | Empty apartment; very short push toward the window | Matte shallow architectural plate and hand-inked edges |
| 3–8 | Librarian walks to the window, stops, reaches and calls | Separate walking and planted profile cels; held body; original red-book accent; Thai subtitle |
| 8–11 | Hard cut to the empty stop | Cool exterior, quiet held pause, cut instead of page transition |
| 11–15 | Courier moves away in a three-quarter rear pose | Original back-view cel, foot plane, stepped cutout movement |
| 15–20 | Hard reaction cut to his turned face; slight push | Separate turned pose, simple oval eyes, paper cue, Thai reply and subtitle |

The palette shifts from warm taupe and teal inside to cool blue-grey outside. The courier's mustard overshirt and the librarian's red book are local accents. Both backgrounds and people share economical near-black linework with subtle unevenness. The thin contours and matte fills remain legible at 1920×1080.

The full-body cels are placed at different apparent depths: the librarian uses a 0.49 image scale inside the room, and the courier a 0.34 scale beside the shelter. Their vertical positions keep the shoes on the same floor lines as before the resize. The actor size is a scene decision, not a fixed style rule.

## Sound

Two short Thai voice lines use the included `vo/` WAV assets. The score in `demo/mix.py` consists of three subdued synthetic dyads and a brief three-note resolution. The 8–11-second empty-stop hold is nearly silent. A few footsteps, one curtain rustle and one paper movement align with `timeline.json`. Speech remains louder than score and foley. The film is mastered by the library mux tool to about −14 LUFS; no reference-video audio is used.

## Source and build

`demo/art/` contains two clean original set plates and four separate full-body character pose cels. They were made with image generation; [`demo/art/PROMPTS.md`](demo/art/PROMPTS.md) records their roles and drawing instructions. The actor is not baked into either background. `demo/index.html` keys and composites the cels in deterministic Canvas 2D. `demo/timeline.json` drives the picture, subtitles and sound events; `demo/cues.py` validates the captions and exports them; `demo/mix.py` builds the original soundtrack. [`demo/CREDITS`](demo/CREDITS) identifies generated art, voices, font and code dependencies.

Run from any directory with Git Bash and the repository dependencies installed:

```sh
LIB="D:/Orca/Ai-Studio/Ai-Studio"
LEMO_OPUSCAR_HOME="$LIB" OUT="$LIB/films/webtoon-drama-stage-rebuild" sh "$LIB/my-styles/webtoon-drama-stage/demo/build.sh"
```

The command writes `test.mp4`, `test.jpg` and `subtitles_th.srt` into `OUT`, plus intermediate files outside `demo/`. The included six PNGs and two voice WAVs allow a rebuild without image generation or TTS network access. Set `LEMO_OPUSCAR_HOME` to another checkout to use the style there.

## Checks and limits

- The clean set plates, four pose images and caption font loaded in headless Chromium.
- `readcheck.mjs` passed both Thai subtitles at their on-screen durations.
- The final file is H.264/AAC, 1920×1080, 24 fps, 20.00 s; no black interval was detected.
- Thai speech-to-text passed both lines on the final mixed film at threshold 0.85.
- A contact sheet across the timeline and 0.2-second strips around both pose changes showed no jump or missing character.
- The figures have dedicated poses rather than fully articulated walk cycles. Later films should generate the action poses their own story needs; a frozen walking cel should not be held through dialogue.

