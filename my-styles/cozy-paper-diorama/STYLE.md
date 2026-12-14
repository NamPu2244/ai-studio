# Cozy Paper Diorama 2.5D

Based on the user's Cozy Painted Diorama (`cozy-diorama`). This is the confirmed paper-and-cardboard edition.

## 1. Essence

A filmed tabletop miniature assembled from painted paper and folded cardboard. Upright Chibi cards, layered foliage, folded objects and soft sculpted terrain share one 3D stage. The camera sees the depth between physical pieces, and warm practical lights really illuminate and cast shadows on the set. The authority for the look is [the user-selected frame](references/approved-look.png), followed by the [situation](references/three-scenes.jpg) and [atmosphere](references/weather-comparison.jpg) sheets.

## 2. Materials & rendering

- Flat and layered cutouts: illustrated 2.5-head Chibi characters, trees, leaves, grass, flowers, front-facing building facades, signs and cloud shapes. Use a warm ink line and a narrow, irregular cream cut edge. Keep a small real depth offset between visible layers. Match each object’s illustration, silhouette and scale to its role.
- Folded and laminated cardboard: lamp posts with visible faces, paper lantern housings, faceted mushrooms with tiered caps and stems, fabricated arches, separate steps and stones with card edges, bridges, furniture, crates, and other freestanding props that need volume. Model the necessary thickness and seams. A fully flat silhouette is suitable only for the first group. Attach small tabletop bases to character cards where they make sense.
- Stage surfaces are dimensional. Use shaped terrain, clearings, river surfaces, banks, snow and hills as the backdrop and floor. Keep their continuous depth and texture. Do not flatten the whole frame into a sheet.
- Use matte paper grain, translucent gouache variation and contact shadows. Show a narrow warm-white cut rim on the face and a thin kraft edge in profile. Offset foliage, roof and facade layers in depth. The leaves cast a small soft shadow onto the crown or trunk, and the roof casts one under the eaves. Clip any supplemental contact shading to the receiving silhouette and keep world shadows enabled. Light glowing lanterns with real, separately controlled lights. Keep ambient shadow detail, use restrained bloom and let the figure, its feet and the selected prop stay legible.
- Paper standees cast their silhouette through alpha-tested maps. Exclude their rectangular cards from the GTAO depth override, keep bases in contact with terrain and prefer real occlusion between pieces.

## 3. Colour logic

Keep warm cream, ochre, sage, dusty teal, indigo, terracotta and chocolate ink as the shared palette. For evening, use indigo or teal ambient shadows and amber practical lights. For morning use pale apricot and warm sunlight. After rain, try cool pale blue and sage with readable contrast. For a snowy night, use blue snow and darker trees against a warm, lit threshold. One bright accent guides the eye. Allow the subject and emotional beat to choose the season and colours.

## 4. Type & subtitles

- Character dialogue appears in a cream paper speech bubble, one readable phrase at a time. Aim the tail at the actual speaking character. Keep the bubble stable while the head bobs, away from faces and the frame edges. Thai words wrap with the shared Thai segmenter.
- Narration from outside the cast appears as restrained Thai subtitles at the bottom. Give the same line only one display location. Silent reactions are told through performance.
- A visual speaker ID is independent of a TTS voice ID. Use `[actor:cast-slug]` in a spoken shot’s `visual` field, or `[narrator]` for narration. Keep the audible text in `voice`, and its measured timing in the runtime timeline. Assign the correct character even when two characters use the same TTS voice. In a dialogue shot allow room for a stable on-screen anchor or a tail toward the off-screen speaker.

## 5. Motion quality

- Animate the actor as a deck of illustrated pose cards. Hold the front-facing speaking pose, let the eyes lead the turn, rotate until the paper edge shows and swap to a genuine side-facing illustration at the thinnest edge. Walk with two or three deliberately held foot poses with matching grounded travel. When the character turns back, reverse the card change. The card should never read as a smoothly deforming 3D body.
- A held paper card can rock gently throughout the shot. Change the illustration when the action changes and reverse the flip when the actor faces front again. Use a single bare body template per proportion, then attach face, hair, clothes, hat and any prop from a named cast recipe. Pin that recipe per character across poses and shots. Save a neutral full-body front and true side reference with the same scale, visible grain and warm-white cut edge before the actor is animated. Preserve wardrobe, physical marks and carried items on the correct side across card changes.
- Rest the sleeves at the sides of the coat, with the shoulder tucked under the collar and the round, fingerless paper hands near the hem. In a reach, curve the sleeve continuously and lift the hand clear of the surface before following the actual grip on the prop. Keep the hinge and controls on the side the character can use, and include back and left-profile cards where the action calls for them.
- Give eyes, eyebrows and mouth separate cues. A character can listen, startle, relax or become wary before the mouth moves. Lips belong to the timed speaking character only. Give listeners a matching look, grip, step back or pause.
- Give wind one coherent direction. A breeze barely tips grass/reeds and nudges a paper sign. A gust responds with a stronger lean, wavelets and staggered return according to weight, with readable pauses between bursts. Fallen leaves are small cards with face-to-edge-to-face flips in near, middle and far planes.
- Tune wind direction and force, rain density, and leaf abundance separately. Rain uses sparse near/far streaks, cooler sky, water strikes and soft concentric ripples with the warm lights still visible. Strong wind is readable with few leaves. A leafy fall can happen in a light breeze.
- Animated implementations must expose time-addressable poses and effects. The approved weather gallery fixes one instant per composition.

## 6. Camera grammar

Use a high three-quarter tabletop viewpoint, near/subject/far layers, parallax, and restrained optical tilt-shift. Keep a clear path to the speaker. Frame a wide as a miniature scene, a close-up as visible paper acting, and a short profile angle as the opportunity to show a real cut edge. Keep enough sharpness on the selected prop to read a folded seam. Position sky pieces at depth: warm cut-paper clouds and distant birds for morning, pale cloud layers after rain, dark indigo cloud layers and restrained paper stars around the moon at night.

## 7. Sound palette

For a future motion piece, use quiet tactile Foley for the paper turn, cloth sign, footsteps, leaves and prop set-downs. Distinguish close rain impacts from distant ambience, and gradual breeze from wind gusts. Give speaker, narrator and handmade textures room in the mix. Keep these sounds contextual and sparse. This lock is a silent still-image edition.

## 8. Native moves

1. Front-speaking card → glance → edge-on paper flip → profile step cards.
2. The practical lantern reveals the corrugation of a stepping tile and the faceted seams of a folded prop.
3. A breeze bends foreground grass before a light leaf crosses the card actor.
4. A rain strike on the water grows into a ring, while warm miniature lights keep the scene inviting.

## 9. Pitfalls

A rounded sculpted lobe behind a thin paper overlay still reads as clay; build cutout trees from illustrated cards. Giving every prop a flat billboard loses the cardboard folds the user selected. Keep terrain volumetric and scenes composed in depth. Avoid uniformly thick white seams, glossy toy surfaces, outline rectangles in the AO pass, blocked faces, yellow-white bloom and duplicates of dialogue in both subtitle and bubble. Let objects fit the story; do not place a lantern or mushroom in every setting to signal the style. Maintain lighting and prop materials across settings. Keep layered sky elements secondary to the characters.

## 10. Engine

`demo/engine/` ships the Chibi actor, painted cutout foundations, paper weather frame composer, lighting/post modules, and the performance helpers. Build cards from `PAPER_BODY` with `createPaperActor` in `paper-actor.js`, and sample shot cues with `samplePaperActing` in `paper-acting.js`. Use `updatePaperActor` with the active shot, time and cast slug to apply pose cues and the measured dialogue window. `paper-depth.js` supplies the silhouette edge geometry and local contact shading. Use `paper-cutouts.js` for cards and layered scene art, `paper-post.js` for cutout-safe post, `paper-weather.js` for sample atmosphere and `paper-performance.js` for speaker routing and pose timing. The reviewed folded structures and scene placement are illustrated in `demo/examples/scenes.js`. Props shown here are proven examples, with story-specific additions expected.

For story-specific props, use `prop: null`, pass the Three.js camera in the actor options and build the prop separately on the stage. During `updatePaperActor`, pass `contacts.left` or `contacts.right` as `{ point, amount }`, where `point` is a world-space `THREE.Vector3` at the grip and `amount` goes from zero at rest to one at contact. Use the actor's own left and right. Each omitted contact returns to the resting pose. Keep the same camera object and update its transform before sampling the arms. Cards with painted stock props already include their grip.

## 11. Variation space

The visual grammar is portable between daylight and night, dry and wet settings, quiet and windy moments, and different eras and story worlds. Select practical props for the scene before choosing a shape. The approved review includes a market at dawn, a bridge after rain, a snowy teahouse, and the same bridge in rain, breeze, gust, and airborne leaves. Treat these as reference proofs for materials and effects.
