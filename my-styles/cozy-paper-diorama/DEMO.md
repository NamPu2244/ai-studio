# Reviewed still gallery

One example among many. Design new stories, staging, props and camera moves independently.

The user chose the exact painted-paper reference stored in [references/approved-look.png](references/approved-look.png) and confirmed the final treatment after seeing the [scenes sheet](references/three-scenes.jpg) and [weather sheet](references/weather-comparison.jpg). The original PNG is the image authority. Its authored source was not supplied with the PNG. The scene and weather JPGs are repeatable local Lemo-Opuscar renders.

`index.html` opens on the paper-acting preview. Named scenes use the same character cards and paper depths by default. Append `edition=reference` to reproduce the approved stills from the original review.

| Query | What to inspect |
|---|---|
| `scene=market` | Folded market awnings, baskets, cutouts, warm clouds and birds |
| `scene=bridge` | Built-up cardboard deck and rails, wet water, pale clouds |
| `scene=tea` | Layered snowy stage, warm lanterns, indigo paper clouds, moon and stars |
| `scene=bridge&weather=rain` | Rain depth layers, impact rings, cool stage and warm lantern contrast |
| `scene=bridge&weather=breeze` | Slightly tilted paper foliage and ribbon, a few leaves |
| `scene=bridge&weather=gust` | Leaning trees and grass in one direction, water ruffles and moving leaves |
| `scene=bridge&weather=leaves` | Warm paper leaves near, across and behind the cast |
| `view=cast-sheet` | Neutral full-body blank, Lantern Keeper and Traveler, each in front and right profile |
| `view=performance&scene=market` | One continuous scene with front, eye lead, edge-on handoff, two step cards, stop, return to front, speaker bubble and narrator subtitle |
| `scene=market&edition=reference` or `scene=tea&edition=reference` | Original review staging for a before/after comparison |

Rebuild the seven reviewed samples with `OUT=/absolute/output/folder sh my-styles/cozy-paper-diorama/demo/build.sh` from the checkout. Each is a 1600 × 900 JPG. Render the [model sheet](references/cast-model-sheet.jpg) with `node core/render/still.mjs my-styles/cozy-paper-diorama/demo 0 --q view=cast-sheet --size 1920x1080`. The [pose sequence](references/paper-pose-sequence.jpg) samples the continuous performance at 1.2, 3.05, 3.50, 3.79, 4.03, 4.83, 5.22, and 6.1 seconds. The [depth comparison](references/paper-depth-comparison.jpg) uses the same scene camera with standard paper depths and with the earlier visual reference in the comparison. Run a performance check with `node core/render/preflight.mjs my-styles/cozy-paper-diorama/demo --q 'view=performance&scene=market' --size 960x540 --times 1.2,3.5,3.79,4.03,6.1`. Scene controls live in the demo query string. The weather gallery fixes a sampled state, and the weather composer accepts a direction plus independent wind, rain and leaf overrides for other stills.

Studio stages the modules under `demo/engine`. Story-specific scene reuse starts with the prop and construction rules in STYLE.md. The starter cards share a body template. Configure `face: true` and choose skin, hair, coat, scarf, boots, hat and prop values as needed. The built-in hats are `wizard` and `beret`, and the built-in props are `staff`, `book`, `bag` and `coffee`. Bespoke silhouettes and left-profile art are authored for the character when needed. Store one recipe per cast slug and keep the same recipe when drawing the model sheet and creating the actor. Provide a shot-relative cue list in increasing time order from `at: 0` with `pose` of `front`, `glance`, `profile` or `walk`. A cue can include `expression`, `speaking`, `turnSeconds` and `stepSeconds`. Call `updatePaperActor(actor, t, {id, shot, cues, heading})` with global frame time, the cast slug and its active shot. It samples the pose and limits speaking to the same `[actor:slug]` and measured voice window used for speech bubbles. Stage travel along the floor from the same time. The motion demo was rendered locally. AI Cinema is an image-based path and may require additional identity review.
