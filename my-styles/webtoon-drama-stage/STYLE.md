# Webtoon Drama Stage (网漫情景剧) — Style Prompt

Made from a blank page; techniques from Comic History Cartoon (`comic-history`) in Lemo-Opuscar.

> Original, simply drawn 2D webtoon people act in muted architectural sets. Thin dark outlines and flat fills keep expressions clear. Held poses, eye shifts, small gestures, hard dialogue cuts, and Thai subtitles carry the film.

**Locked visual references, in priority order:** The actual video crops in [`reference/`](reference/) fix character contour, proportions, faces, eyes, hair, garment economy, and the relation between actors and set detail. [`approved-line-reference.png`](approved-line-reference.png) is the frame the user selected to show how much individually drawn **background** detail and irregular colour placement they want; [`styleframe.jpg`](styleframe.jpg) is its display copy. When these differ, follow the video for character lines and faces, and use the selected frame for purposeful set detail. Both are visual specifications, not a cast, wardrobe, house, prop or plot to copy. The observations and source times are in [`REFERENCE.md`](REFERENCE.md).

## 1. Essence, and what it is not

The contrast between a flat drawn person and a shallow room is the look. A character has an economical dark contour, broad opaque colour areas, a simple face, white horizontal oval eyes, and small dark pupils. The room uses straight architectural edges, restrained perspective, and quieter colours. The actor holds a pose while an eye, mouth, hand, or prop changes. Dialogue changes the shot.

The style is not glossy anime key art, a manga page, a paper puppet on a map, a photoreal person against a photograph, or a copy of a reference video's cast. Weather, disaster, family conflict, and any one genre belong to the story, not to the style.

## 2. Materials and rendering

- Draw each film's characters as original 2D art. Use generated image sheets or art supplied by the user. Request a full body sheet with complete hands and shoes when a shot needs the whole person. For recurring dialogue shots, draw a dedicated medium-shot asset at the size it appears on screen. Keep the same face, hair mass, outfit, and body proportions across later poses.
- Ink characters like the video: measured on five source frames at 720p, the dark stroke has a median width of 2–3 px (a quarter of strokes are 1–2 px, a quarter 4–6 px). Keep a controlled near-black contour with slight hand variation. At 1080p scale that proportion (about 3–4.5 px) rather than giving every edge a thick cartoon outline or a 1 px hairline. Use few interior marks, clean silhouettes, and selected small imperfect joins. Avoid exaggerated wobble, duplicated sketch contours, cloned geometry, thick brush taper and uniform heavy ink.
- Faces follow the clip's economical shapes: large white horizontal ovals, small dark pupils, strong brows, a short nose mark and small mouth. Hair is one broad dark shape with a few bounded lighter patches. Preserve the face and body design across poses; do not import the more polished anime faces from the selected background-detail frame.
- Sets are painted, not outlined. The source draws sofas, walls, concrete and foliage as flat colour shapes with mottled darker patches and no contour around each object. Dark strokes (about 2–3 px at 720p) sit only on frames and key edges such as window mullions, door frames and stair edges. Brick is painted block by block with uneven dark mortar. Foliage is angular green shards. A plate with a hairline outline on every form is the wrong look: the rejected villa plate had about 18,700 dark segments at a median width of 1 px, while the source frames have 3,900–10,400 at 2–5 px.
- Backgrounds can carry more marks than actors. Match the clip's mix of simple architecture with denser locally painted foliage, brick, wall and furniture detail, then apply the selected frame's individually placed small marks where they serve the shot. Roof edges, window frames, branches, steps, plants and boxes should not be mechanically identical. Keep quiet areas plain. Do not add random jitter, an artificial grain layer or a roughness filter.
- Keep the body about 5.5–6.5 heads tall. Use a plain face with one small nose stroke, a short mouth curve, wide white oval eyes, and a pupil that can move within each white. Brows and lids carry emotion.
- Use matte opaque fills with local, hand-placed colour patches as in the approved frame. A few hard shadow shapes may separate forms. Avoid smooth gradients across walls, skin, hair or clothing, rendered skin, airbrush shading, glossy hair strands, glow, and rim light. Hair is a broad dark mass with at most two rough flat highlight patches. Do not simulate hand drawing with paper grain, pencil noise, or random distress; the drawing and fill decisions themselves must carry it.
- Construct clothes like the clip: readable collar, placket, seam, cuff and hem for each recurring outfit, with a few flat shadow shapes and short folds caused by the current pose. Add the modest detail requested by the user at a bent elbow, reaching shoulder, waist compression or hanging coat edge. Let the two sides differ slightly. Do not leave clothes as empty shapes or cover them in evenly spaced decorative wrinkles.
- Key the green background into a clean alpha edge before compositing. Remove green spill. Do not add a paper rim, floor shadow, or light filter to make the drawing match the set.
- Build dialogue sets as shallow architectural plates. A wall, window, door, shelves, and furniture share one eye line. Matte surfaces and hand-inked architectural edges give the room its depth. A wall edge can be mostly straight without looking like a perfect vector line; repeated objects should not have identical curves. Use deeper views mainly for empty establishing shots.
- Give set details a purpose and a location. Draw more at the object that matters to the action and less in distant areas. Vary repeated objects by drawing them individually. Preserve each scripted place's size, age and condition; the selected frame's weathered house is not a default background for a new story.
- Keep people on a common floor or seat plane at plausible scale. Foreground furniture may cover a lower body, but an unexplained mid-frame cutoff may not.

## 3. Colour logic

- Set plates use low to medium saturation. The character fill remains cleaner and slightly brighter so the silhouette reads without an outline halo.
- Indoor sets can use warm grey, taupe, muted wood, and soft blue-grey. Outdoor or tense sets can shift cooler. Colour follows the place and time, not a fixed genre palette.
- Give a key prop or clothing item one accent that can be tracked across shots. Keep other accents quiet.
- Preserve pale skin as a separate flat colour. Do not tint the whole character with a global lighting grade.
- Keep the ink and flat fills from the source artwork untouched in the compositor. Do not put a line filter, blur, sharpening, grain, glow, vignette, colour matrix, or whole-frame grade over them. Derive each shot's light and atmosphere from its story location, time, and event: draw these choices into the set plate and use local weather, water, or practical-light layers where the action calls for them. The same character line treatment remains legible from a bright room to a dark flooded cellar.

## 4. Type and subtitles

- Put Thai subtitles at the bottom centre, in white bold Thai sans with a dark stroke and a compact translucent dark band. At 1080p, start near 44–52 px and fit no more than two short lines. Keep tone marks clear of the stroke.
- Hold a subtitle until its spoken phrase ends and the viewer can read it. Change it at a speech or shot boundary. Keep faces, hands, and the key prop above the subtitle band.
- Set any in-world phone or document text in code so it remains legible. Never rely on generated lettering.
- A channel watermark, subscribe badge, or creator handle belongs to its owner. Do not add one to this style.

## 5. Motion quality

- Hold the set and body pose across a line. Use stepped mouth shapes, blink, pupil shift, brow swap, or a small hand and prop pose to mark a response.
- Sample character changes at about 8–12 drawings per second. Camera moves and atmospheric effects may run at the film frame rate. No continuous rubber-limb tweening.
- A still reaction is valid. Let a pause remain visually still after a meaningful line.
- A new expression must preserve head shape and eye placement. A character must not turn into a new drawing style between poses.

## 6. Camera grammar

Use the shot that makes a line or object clear. The opening and ending come from the story.

| Shot | Use |
|---|---|
| Static medium single | A line, thought, or held reaction |
| Balanced two-shot | A relationship or disagreement |
| Hard cut to the other speaker | A reply or interruption |
| Tight face or hand insert | A change in expression or an object that matters |
| Empty wide set | A new place, time, or scale |
| Side or rear action view | A character moves toward an object or away from the viewer |
| Short restrained push | A discovery that needs closer attention |

Keep the eye line consistent across a conversation. Use cuts as the default transition. Avoid page turns, comic gutters, and constant drifting camera motion.

## 7. Sound palette

Keep Thai voice clear and close. Place subdued music below speech and use short sound effects for actions the viewer can see: a phone vibration, a door latch, a paper movement, or a small impact. A brief quiet beat can carry a reaction. Duck music under every spoken line and keep effects clear of the first syllable.

The exact instruments and effects in the reference video could not be auditioned with the available tools. These rules are the chosen production palette for the reusable style.

## 8. Native moves

- **Pupil slide in a held face.** Use it for suspicion, attention, or a silent answer.
- **Mouth or brow swap on a line.** Use it when the same framing should stay in place.
- **Hard reaction cut.** Let one expression answer a line before another line starts.
- **Prop insert.** Cut close enough to read an object, then return to the actor's response.
- **Empty set before a person appears.** Establish a place without changing the drawing grammar.
- **Profile reach or rear walk.** Draw a dedicated side or back pose for the action; retain the same hair, clothes, scale, and thin line treatment. Place the feet on the set floor plane.
- **Atmosphere behind the actors.** Rain, mist, or light may change a set when the story calls for it. They are not mandatory traits.

## 9. Pitfalls of the medium

- Heavy black outlines, large anime irises, modeled chin shadows, and detailed hair make the actor read as polished anime. Check the face at the size it appears in the film.
- A character with slightly rough linework over a precision-rendered background still looks pasted in. Check both character and set at film size for the same economical inking and matte fills.
- Green spill or a fuzzy alpha halo makes the person look pasted in. Check the keyed edge against both light and dark parts of the set.
- A set drawn as a clean architectural line drawing, with the same thin stroke on every window, stone course and shrub, reads as archviz beside the source's painted sets. Reject it and ask for mottled flat colour patches with heavier strokes on frames only.
- A generated set with deep perspective and a flat actor on the wrong plane makes the person float. Match eye line, feet, and scale.
- Check physical access and barriers before accepting a frame. A door, grille, wall, rail, stair and hand must occupy consistent sides of the same space. If a key or hand must pass a barrier, show a genuinely open slot with a reachable path or split the action into separate shots. Reject an image where a character reaches through a closed door or grips a rail from the wrong side.
- Reject a candidate whose character line, face, flat fill, set detail or garment construction drifts from the locked references, even when its plot content is correct. Compare a full frame and actor/set crops at film size against the video crops in `reference/` and the user's selected set-detail frame; revise the offending asset before rendering the film.
- Two characters of the same apparent distance need comparable head size. Change scale only when the scene gives a depth cue.
- A mouth overlay that covers the face contour or drifts during a camera move breaks the puppet.
- A subtitle over a face or hand defeats the performance. Reserve a bottom band before framing the art.
- Do not reuse a reference creator's characters, outfit combinations, watermark, dialogue, or story beats.

## 10. Engine

The reusable renderer is [`demo/index.html`](demo/index.html). It loads original green-screen character poses and clean background plates from [`demo/art/`](demo/art/), keys the poses, moves them in short held steps, and draws Thai subtitles in Canvas 2D. [`demo/timeline.json`](demo/timeline.json) drives the cuts, subtitle intervals, voice entries and foley cues. [`demo/mix.py`](demo/mix.py) synthesizes the restrained soundtrack, and [`demo/build.sh`](demo/build.sh) renders and masters the example from included assets. The generated sheet and Canvas compositing method comes from the `comic-history` technique base, without its map or paper-page presentation. The example story is in [`DEMO.md`](DEMO.md); future films use new stories, casts, poses and sets. **The saved demo predates the locked video-reference revision. Use it for the cutout method only; its pictures are not the target look.**

In Lemo Studio, `style.json` declares the `cutout` art contract and locks the video crops in [`reference/`](reference/) plus the user's selected [`approved-line-reference.png`](approved-line-reference.png). The Studio stages all five references into the film project before art generation. Generate a clean set plate and transparent actor pose layer for each shot using the reference priority above. Save them in `art/` and list the layers in `art/manifest.json`; Canvas composes and moves the images. A code-drawn cast, architectural stand-in, unreferenced image variant, or filter-based imitation does not satisfy this style.

## 11. Variation space

Choose a new topic, cast, location, props, pace, and colour set for each film. A film may be funny, tense, warm, or factual. The same line, flat fill, held performance, and shallow set grammar applies. Use the accent, expression changes, and shot choices that the new story earns.
