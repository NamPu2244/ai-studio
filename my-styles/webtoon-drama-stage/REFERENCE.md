# Reference study for Webtoon Drama Stage

Source: [Pinkydrama video](https://www.youtube.com/watch?v=7MhjwbModDI), inspected at 720p on 2026-12-10. The film used to test this style has a different story and original characters.

The local video was inspected again at 0:10, 0:35, 1:30, 2:20, 10:05, 14:00, 18:00, 20:00 and 30:00. Four crops under [`reference/`](reference/) are the locked visual evidence used by Lemo Studio. They are references only: never reproduce the channel identity, cast, wardrobe, props, dialogue or backgrounds in a new film.

| Time | Visible evidence | Style rule |
|---|---|---|
| 10:02-10:11 | A dialogue scene holds a simple room while the cut moves between speakers. Eyes, mouth, and hand pose change without continuous body motion. | Hold the set and body pose. Spend movement on expressions and a few gestures. |
| 10:05 | The lead has narrow dark contours, sparse interior marks, flat pale skin, broad dark hair masses, white oval eyes, and small pupils. | Use thin, economical lines and flat fills. Reject polished anime shadows and detailed hair strands. |
| 0:00, 6:00, 18:00 | Exterior building plates are cooler and greyer than the indoor dialogue plates. Atmospheric rain or mist changes the setting without changing the character drawing. | Keep the same character rendering in every setting. Let each set supply its own restrained palette and atmosphere. |
| 10:05, 14:00, 20:00 | Thai subtitles sit at the bottom in white with a dark edge and a low contrast dark band. | Use a compact, readable subtitle band with no speaker badge by default. |
| 10:05, 10:02 | The channel watermark and subscribe badge sit in the top corners. | Omit channel identity from the reusable style. |
| 0:10, 0:35 | Group shots use thin, fairly steady dark character contours; thick eyebrows, broad white eyes and small pupils. Clothes have clear collars/cuffs and a few flat shadows, with little wrinkle detail. | Prioritize this character line and garment economy over the rougher generated sample. |
| 0:35, 10:05, 18:00 | The set is more detailed than the characters: brick, foliage, vases, furniture and wall patches have individually placed local detail. Some architecture remains plain. | Put detail near story objects and let quiet areas stay simple. The user's selected frame is a secondary guide for this purposeful set density. |
| 1:30, 2:20 | Stairs and doors carry spatial information in the flood scenes. | Verify which side of a barrier every actor occupies; never let a hand pass through a closed surface. |

## Measured line weight

Method: decode each 1280×720 source frame to greyscale with ffmpeg, mark pixels below luminance 55 as dark, and take every horizontal run of at most 12 dark pixels. Dark hair fills add some runs, so the figures are a proxy for stroke width, not a pure outline measurement.

| Frame | Dark runs | Median width | 25th–75th percentile |
|---|---|---|---|
| 0:10 | 7,147 | 2 px | 1–4 px |
| 0:35 | 10,446 | 3 px | 2–6 px |
| 1:30 | 3,858 | 2 px | 2–5 px |
| 10:05 | 5,006 | 3 px | 2–6 px |
| 18:00 | 4,538 | 5 px | 2–8 px |
| Rejected generated villa plate (1344×756) | 18,661 | 1 px | 1–1 px |

The generated plate was drawn with a dense hairline on every object. The source uses fewer, heavier strokes and large painted colour areas.

The video has a Thai audio track. The available tools could download it but could not present it for listening. The sound palette in `STYLE.md` is a production choice, not a claim about the video's instruments or effects.

The first character drawings were rejected because their heavy outlines, large pupils, and modeled shadows read as polished anime. The current drawings use the source frames as line-style references only. They keep original faces, clothes, and props.
