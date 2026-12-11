# Cozy Painted Diorama — Style Prompt

Made from a blank page; techniques from Paper Pop-up Book (`paper-popup`), 2.5D Pixel Art (`hd-2d`), and Low-poly Isometric Island (`lowpoly-island`) in Lemo-Opuscar.

> A handcrafted miniature fantasy world sculpted from matte clay and painted wood, illuminated by rich two-temperature light, volumetric shafts and shadow-casting lanterns through a tilt-shift macro lens — populated by charming 2.5-head Chibi illustrated paper standees that hop, flip and cast crisp silhouette shadows across the ground.

## 1. Essence, and what it is not

Every shot lives inside a **full-bleed 3D miniature tabletop world** sculpted from matte, hand-painted clay, carved wood and mossy stone, photographed from a high three-quarter macro angle through a **tilt-shift depth-of-field lens**. Inside this softly lit 3D world stand **flat 2D illustrated Chibi standees** (2.5-head storybook proportions with warm chocolate-brown ink, pastel gouache fills and a thin cream paper border) that receive real directional and lantern light and cast exact cut-out shadows onto the ground.

**Light and shadow are the emotional narrator:** warm golden sunlight or amber practical lanterns cut across cool lavender-blue ambient shade, volumetric light shafts drift through sculpted trees, and golden dust motes float in the air.

- **Not 2.5D Pixel Art (`hd-2d`):** zero blocky pixels, zero nearest-neighbor dither, zero harsh RPG dialogue UI; every surface is smooth, matte and hand-painted.
- **Not glossy 3D CG or plastic toys:** every 3D material is strictly matte (`roughness 0.88–0.96`, `metalness 0`), with subtle organic brush mottling and fine paper tooth.
- **Not a flat 2D cartoon:** real 3D camera parallax, real multi-light cast shadows, real GTAO crevice shading, and physical tilt-shift bokeh are mandatory in every shot.

## 2. Materials & rendering

- **World units in metres, y up.** Chibi actors stand ~1.35–1.65 m tall in miniature scale; camera at high 3/4 vantage (`fov 28°–34°`, automatically widened cleanly when aspect ratio < 1 for 9:16 vertical).
- **Matte painted 3D materials (`diorama_kit.js`):** procedural hand-painted Canvas2D textures (`makePaintedTex`) with soft gouache/watercolor mottling and fine paper/clay grain; `roughness: 0.90–0.95`, `metalness: 0.0`. Never use shiny plastic materials or flat untextured grey surfaces.
- **2.5D Chibi cutout standees (`chibi_actor.js`):** high-resolution (512×640) Canvas2D drawings with warm dark-brown ink (`#463026`), soft pastel gouache shading, crescent highlight/shadow tones, expressive eyes with twin highlights, rosy cheeks, and a thin cream paper cutout rim (`#faf2e2`) with subtle warm card-edge thickness.
  - Render on upright `PlaneGeometry` with `transparent: false, alphaTest: 0.48, roughness: 0.88, side: THREE.DoubleSide`, paired with a matching `MeshDepthMaterial({ alphaTest: 0.48 })` so **both sunlight and practical lanterns cast the exact Chibi silhouette shadow**.
  - Mark every 2D cutout mesh with `mesh.userData.isCutout = true` so `post_cozy.js` excludes cutout planes from the GTAO normal pass — **guaranteeing zero faint rectangular AO box around characters** while keeping rich GTAO crevices on all 3D clay/stone/wood geometry!
  - Include a subtle soft contact-shadow disc beneath each character's feet (`y = 0.015`) so standees feel physically grounded even in soft ambient light.
  - Keep a modular `stylePreset` hook in `chibi_actor.js` (`'chibi'` default) so sibling character presets (Storybook Cutout, Lineless Painterly, Poetic Cloaked) can be added cleanly later without changing the 3D world engine.
- **HD-2D-grade Light Rig per scene (`applyMoodRig`):**
  1. **Directional key light** (golden sun or cool silver moon) with `2048×2048 PCFSoftShadowMap` (`radius: 4.0`, `normalBias: 0.025`).
  2. **Two-temperature `HemisphereLight`** (warm sky / cool lavender-blue ground bounce, never muddy grey).
  3. **Shadow-casting practical `PointLight`s** (hanging lanterns, hearth fires, glowing crystals, magic staves) with subtle sinusoidal flame flicker (`±14%`) and soft additive halo sprites (`depthWrite: false`).
  4. **Gentle hero front-fill light** positioned ~2 m toward the camera so 2D standees lit from behind remain readable and warm, never muddy black.
  5. **Soft volumetric light shafts:** camera-facing tapered alpha-gradient planes (never bare glowing cones/cylinders that produce NaN seams) plus drifting golden pollen/firefly particles.
- **Post-processing chain (`post_cozy.js` v2):** SSAA 1.5–2× → cutout-safe GTAO → physical DoF + signed HD-2D tilt-shift band (sharp band tracks the hero's projected screen Y) → soft HDR highlight knee above `3.5` capped at `12.0` → gentle warm bloom → **dreamy warm filmic halation + Ghibli/Pixar split-toning** (cool lavender-indigo shadows / warm cream highlights) + warm vignette + static paper tooth + smooth shot transitions → ACESFilmic tone mapping.

## 3. Colour logic

- **Dynamic Cozy Fantasy:** every story freely moves across time of day and mood, while obeying one soothing channel-wide colour law:
  - **Muted pastel earth tones, never neon:** sage/moss greens, warm cream, terracotta, ochre, dusty plum, soft slate blue, apricot, warm wood.
  - **Two-temperature contrast:** shadows always tint cool lavender-blue or twilight indigo (`#4a4e74`–`#7a7599`), never dirty charcoal or pure `#000000`; key lights and practical lamps glow warm cream-gold to amber (`#ffe2ad`–`#ffb354`).
  - **Hero readability:** the Chibi protagonist wears one clear warm/contrasting accent (e.g., terracotta scarf, butter-gold hat buckle, or cream lantern cloak) that pops gently against the set's dominant ground hue.
- **Built-in Mood Presets:**
  - *Golden Storybook Daylight:* pale sage-sky horizon `#f6ddc0` → `#7aa3bd`, sunlit moss `#7f9d68`, warm sun `#ffe2b0`, lavender-blue shade, amber lantern accents.
  - *Apricot Dusk:* peach-coral horizon `#f2b694` → dusty violet zenith `#65678c`, long warm slanting shadows, first glowing cottage windows & lanterns.
  - *Indigo Lantern Night:* rich velvety midnight-indigo sky `#17223b` → `#2c3e63`, cool silver-blue moonlight key (`#8eb6e8`) lifting environment midtones so every sculpted clay hill stays readable, and warm amber-gold practical lanterns (`#ffba5c`) casting dramatic cozy pools of light and long shadows across the path.

## 4. Type & subtitles

- **Rounded, friendly Thai & Latin typography:** `Anuphan` / `Prompt` / `Sarabun` / `Thonburi` for Thai paired with `Quicksand` / `Fredoka` for Latin titles and UI accents.
- **Warm Kinetic Captions (default):** rendered via `/core/lib.js` `drawKineticCaption` using clean exact script text (never raw Whisper mis-splits, zero fake gaps between Thai words), sitting low-centre inside the safe area on a soft translucent warm-espresso bottom pill (`rgba(32, 24, 20, 0.68)` with thin warm-gold border), highlighting the currently spoken word in **warm amber gold (`#f4be5e`)** with crisp readability over both bright meadows and dark lantern-lit scenes.
- **Title cards:** warm cream storybook typography with subtle drop shadow and tiny ornamental golden star/leaf divider floating cleanly over the blurred macro scene.

## 5. Motion quality

- **Living Tabletop Diorama (smooth 30/60 fps camera & light, playful physical standees):**
  - Camera paths glide smoothly along eased splines (no abrupt jerky cuts within a beat); macro rack-focus shifts smoothly (`post.dof.focus` + `tiltC`) when attention passes from hero to landmark.
  - **Chibi standee acting:** adorable rhythmic **hop-walk** (gentle parabolic bounce synced to travel distance + tiny ±4° tilt), crisp **paper-flip turn (`scale.x` ease `1 → -1`, never ugly 3D back-face spin)**, soft breathing bob (`1.5%` scale Y), periodic natural eye blinks every ~3.2 s, and expressive face swaps (`happy`, `curious`, `awe`, `worried`, `determined`).
  - **Living environment:** sculpted foliage crowns sway gently in offset sine waves, hanging lanterns swing softly (`±0.04 rad`), lantern flames breathe, volumetric light shafts pulse gently, and golden pollen / fireflies drift upward.

## 6. Camera grammar

Always look slightly **down** onto the diorama (`16°–38°` downward pitch) so the miniature scale and cast shadows read immediately. Keep the sightline between camera and hero 100% clear (foreground framing rocks/bushes stay strictly on outer left/right edges).

| Move | What it expresses | Fits |
|---|---|---|
| High 3/4 wide slow push-in, tilt-shift band on the hero | Precious miniature world, sense of wonder | Story opening, entering a new realm |
| Lateral tabletop tracking with soft blurred foreground leaves | A journey along a forest path or village road | Traveling, passage of time, quests |
| Gentle medium close-up with narrow tilt-shift band | Intimacy, warmth, emotional reaction | Dialogue beat, discovery, turning point |
| Rack focus from foreground Chibi to distant glowing landmark | Curiosity, foresight, mystery | Spotting a castle, shrine, or approaching shadow |
| Slow rising pull-back at dusk/night as lanterns ignite | Closure, reflection, moral takeaway | Ending beat, chapter transition |

## 7. Sound palette

- **Dynamic Acoustic Fantasy:** musical mood adapts freely to each film's story (warm pastoral adventure, gentle wonder, bittersweet nostalgia, playful mischief, quiet mystery), anchored strictly in **organic acoustic instruments** — harp, celesta/music box, wooden flute/recorder, warm acoustic guitar/lute, chamber strings, soft upright piano, light wooden percussion. Avoid harsh EDM synths or distorted rock guitars that break the handcrafted miniature feel.
- **Foley & ambience:** soft footsteps on dirt/stone/wood, gentle breeze through leaves, distant birdsong (day) or soft crickets & lantern crackle (night), subtle wooden pop/chime on magical reveals or paper-flips.
- **Mix:** warm storybook narration sitting cleanly at −14 LUFS with gentle music ducking (~−9 dB), zero harsh high-frequency sibilance.

## 8. Native moves

1. **Lantern-cast living shadows:** a glowing practical lantern (held by the hero or hanging along the path) casts real swinging shadows of the Chibi standee and arches across the clay path as the hero walks past.
2. **Tilt-shift rack-focus reveal:** the sharp miniature focus band glides seamlessly from a tiny foreground mushroom or Chibi face back to a glowing fantasy tower or spirit lantern in the mist.
3. **Chibi paper-flip reaction:** when surprised or turning to look back, the 2D standee flips crisply along `scale.x` like a real wooden/paper figurine with a tiny joyful hop.
4. **Golden beam & dust bloom:** slanted volumetric sunbeams (day) or glowing firefly trails (night) swell subtly on emotional story beats.

## 9. Pitfalls of the medium

- **Faint dark rectangle around 2D standees** → caused by `GTAOPass` overriding `scene.overrideMaterial` without respecting `alphaTest`. Always tag cutouts with `mesh.userData.isCutout = true` and use `post_cozy.js` (which hides cutouts during the GTAO pre-pass).
- **Character face blows out to pure white near a lantern** → keep practical `PointLight`s at least `0.55 m` away from the character face, cap `emissiveIntensity <= 2.2`, and keep `post_cozy.js` HDR knee (`> 3.5`) enabled.
- **Backlit Chibi turns muddy dark** → always keep the gentle hero front-fill light active in `applyMoodRig`.
- **Harsh cylinder light-beam edges or NaN black blocks** → always use alpha-faded billboard light-shaft planes from `diorama_kit.js`, never raw additive cones facing the lens.
- **Night scene unreadable or pitch black** → lift moonlight hemisphere fill + ambient floor bounce so every clay contour stays velvety indigo-blue, never flat black.
- **Foreground trees blocking the hero or subtitles** → keep center sightline (`|x| < 1.8`) clear in front of the hero and keep lower 16% of the frame uncluttered for warm Thai kinetic captions.

## 10. Engine (v2)

Reusable modules live in `demo/engine/` (auto-staged into `./engine/` by Lemo Studio) + shared `/core/three/cozy_boot.js`:
- `/core/three/cozy_boot.js` — `bootCozy({ makeCozyPost, createMoodRig, buildScenes, ... })` (complete zero-boilerplate runtime shell with 7 moods, auto-focus, StageLayout `window.SCENE_AUDIT`, smooth transitions, live `speaking` lip-sync flag, and warm Thai kinetic captions).
- `demo/engine/post_cozy.js` — `makeCozyPost(renderer, scene, camera, w, h, opts)` (SSAA, cutout-safe GTAO, HD-2D tilt-shift + physical DoF, HDR highlight knee, bloom, dreamy halation, Ghibli split-toning, warm vignette, paper grain, `setTransition`).
- `demo/engine/diorama_kit.js` — `makePaintedTex`, `makeBumpTex`, `makeMatteMat` (hand-painted clay/wood bumpMap!), `makeDefaultMats`, `createMoodRig` (7 moods: `day`/`dawn`/`dusk`/`night`/`mist`/`storm`/`interior` + soft PCF ±20m shadows + organic dappled outdoor breakup), `addStylizedWater`, `addWeatherFX` (`rain`/`snow`/`petals`/`groundMist`), `addSculptedTree` (wind sway), `addGrassCluster`, `addStoneArch`, `addLanternPost`, `addCozyCottage` (with chimney smoke), `addCampfire`, `addWoodenBridge`, `addCityBuilding`, `addStreetLamp`, `addMiniCar`, `addInteriorRoom`, `addLightShafts` (GLSL feathered Fresnel + ground-fade), `addFloatingMotes`, `addGlowSprite`, `createStageLayout`.
- `demo/engine/chibi_actor.js` — `createChibiActor(scene, opts)` (4 `stylePreset`s: `chibi`/`storybook`/`painterly`/`cloaked`, 6 outfits, 8 hairstyles, 6 hats, 8 props, 8 expressions, live lip-sync, 2-frame walk cycle, floating emote bubbles, Cast Bible visual variant overlays `rune_mark`/`scar`/`bandage`/`glasses`/`aura`).

## 11. Variation space

Every film directs its own story, fantasy world (enchanted forest, floating village, lantern harbor, snowy cottage, ancient library, desert oasis, mushroom glade), cast of Chibi characters and creatures, time-of-day lighting progression, camera choreography, pacing, voice, and acoustic score. Never reuse the demo's story, characters, or shot list.
