# Playling art style guide

**Style: HD ("hi-bit") pixel art, an isometric island and modern lighting.** Cosy, readable and
premium, in the family of Sea of Stars and Eastward. Pixel art stays real pixel art: hard pixels,
no blur, whole-number scaling. The modern feel comes from resolution, clean rendering and effects
layered on top in the app.

## 1. Rendering rules (all art)

- **Resolution:** roughly 2x classic 16-bit. See the sizes table below.
- **Outline:** 1 px dark ink (`#1F1724`) round characters, items and icons. Big buildings use a
  selective outline (a darker shade of their own colour).
- **Light:** soft, from the top left. Shadows lean cool, highlights lean warm. Eyes are glossy with
  white catchlights.
- **Colour:** clean clusters with clear shade steps. No noise, dithering, speckle or stray pixels.
- **Scaling:** whole numbers only (x2, x3). The one exception is the island, which is fitted to the
  screen width.
- **No anti-aliasing** in sprites. Soft gradients only appear in app effects (light, tint, glow).

## 2. Sizes

| Asset | Canvas | On screen |
| --- | --- | --- |
| Hatchling | 64 x 64 | x3 (192) |
| Juvenile | 80 x 80 | x3 (240) |
| Adult | 128 x 128 | x2 (256) |
| Adult emotes | 160 x 160 (body at 16, 32) | x2 |
| Worn items | 64 x 64 | drawn at 30 / 33 / 48 HD px per stage |
| Island tile (iso diamond) | 64 x 32 top, 64 x 64 canvas | fitted |
| Small island object | 64 x 64 (1 cell) | island scale |
| Landmark | 192 x 192 (3 x 3 cells) | island scale |
| Large decoration | 128 x 128 (2 x 2 cells) | island scale |
| Icons | 24 x 24 | x2 (48) |
| UI kit | drawn on a 2 dp grid | x2 |
| Egg | 80 x 80 | x2 (160) |
| App icon master | 128 x 128 | x8 (1024) |

## 3. Creatures

- **Masters:** `art/source/hd/<stage>_<body>.png`. One design across stages: a round mint body, a
  curl or tuft on the head, big blue eyes, pink cheeks, a pale belly and a small tail.
- **Palette genes:** skin uses the 9-step HD ramp (`HD_RAMP` in `tools/hd-body.mjs`, also in
  `data/palettes.json` `master_skin_ramp`). Every palette recolours those colours. Never paint skin
  outside the ramp.
- **Parts** (ears, tails, eyes) are separate layers in `art/parts`, painted directly on each HD body
  with PixelLab inpaint (`tools/hd-parts-inpaint.mjs`). Parts never cover the eyes, and eye layers
  replace the whole eye area.
- **Animation:** a code-made breathing idle (`tools/hd-sheets.mjs`), plus walk, hop (happy) and sleep
  rows for every stage and body, drawn by the API on the finished creature (`apps/api/src/creature/anim.ts`,
  `sprite.png?anim=walk|hop|sleep`): the legs (where the silhouette splits into feet) step on their own,
  the body sways and bobs over them, the tail wags as its own layer, and worn items ride on the body.
  Working on the finished creature keeps every palette, pattern and part lined up in every frame.
  PixelLab's image animation was tried on the bare bodies and rejected: it closed the eyes at random and
  moved the head, so ears, eyes and tails could not be laid on top. Previews: `art/previews/anim-*.gif`.

## 4. Island

- **Isometric** 2:1 diamond grid. Grass and beach are raised tiles with earth sides over a sea that
  is one calm colour. Theme ground (dirt, desert) surrounds each landmark, and the coast wanders.
- **Objects** are 3/4 isometric, lit from the top left, sitting on a small base patch. Each gets a
  soft contact shadow.
- **Art:** tiles in `art/source/tiles/iso`, objects in `art/source/objects-hd`, normal maps in
  `art/source/objects-hd-normals` (`tools/normal-maps.mjs`). Geometry lives in
  `apps/api/src/island/ground.ts`, mirrored by `apps/mobile/src/ui/iso.ts`.

## 5. Modern effects (app)

- **Time of day:** dawn, day, sunset, dusk and night from the phone's local time (`GRADE` in
  `src/ui/fx.tsx`). The island's own colours are graded through a colour matrix (less saturation,
  a soft tint, a little navy in the shadows), never a coloured wash on top; the open sea goes deeper
  than the land and a soft sky gradient darkens the top of the screen. Phases fade into each other.
  Day is drawn as it is.
- **Real-time lighting:** after sunset, lamps, fires, crystals and landmarks light nearby objects
  through their normal maps and cast warm pools on the ground, the moon (or a low sun) lights every
  object from one side, and lit windows, lamp glass and flames glow (emissive maps from
  `tools/emissive-maps.mjs`). Skia, native only; `src/ui/lighting.tsx`.
- **Testing a phase:** the time chip on the island cycles phases, and a visit link takes
  `?time=dawn|day|golden|dusk|night`.
- **Life:** sea glints, swaying grass blades, fireflies at night, and theme particles round
  landmarks (petals, leaves, dust, sparks, embers).
- **Gilded items** pulse with a gold glow and twinkle.
- Effects stay subtle: they support the art and never hide it.

## 5b. Sound and feel

- **Music and sound effects** are made with PixelLab's audio tools on Playling's PixelLab account:
  a cozy chiptune day loop and a night lullaby (`make_music_loop`, the loop section cut out so it repeats
  cleanly), and 14 short effects (tap, panel open and close, place, remove, happy chirp, wake-up yawn,
  equip, unlock, evolve, hatch, gentle error, materials gained, footsteps). Files in
  `apps/mobile/assets/sound`, levelled with ffmpeg; played through `src/lib/sound.ts` (expo-audio).
- **Haptics:** light taps on buttons, a medium thud on placing, success on unlocks (expo-haptics).
- **Settings:** music, sound effects, vibration, and a cleaner-font switch (Accessibility) that shows
  every text in Nunito instead of the pixel face (`src/lib/prefs.ts`).

## 6. UI

- **Kit:** wood panels with grain and brass corner rivets, parchment panels, gradient buttons that
  press in, dark insets and slots, rounded bars, chips and tabs (`tools/build-ui.mjs`).
- **Backdrop:** a dusk sky gradient with a soft glow and twinkling pixel stars (`ScreenBackground`).
- **Type:** Pixelify Sans for titles, buttons and big numbers; Nunito for body text and labels
  (13 pt minimum). Creature codes use Nunito ExtraBold, because the pixel font makes B/8 and 5/S
  look alike.
- **Colours** come from the style ramps in `tools/build-ui.mjs` (ink, wood, stone, ember, gold,
  grass).
- **Layout:** landscape only. The island fills the screen as the home screen, with the Playling standing
  on it. A game HUD sits on top (`src/ui/hud.tsx`): portrait badge top left, a column of wooden
  buttons on the right that open side panels sliding in from the right, and settings, time of day
  and Decorate bottom left. Pinch to zoom and drag to pan (mouse wheel on web). Decorate is a build mode on the island with a tray along the
  bottom. Inside side panels, sections drop their wood frame so wood never sits on wood.
- **Share page** (`/c/:code`): the same kit, inlined as CSS border-images from `art/source/ui-web`.

## 7. Making new art

1. Use PixelLab `create_image_pro` with a current HD asset as the style image and the old or rough
   art as the design reference. A 256 px "2 x 2 / 4 x 4 grid sprite sheet" prompt gives 4–16
   matching assets for 10 generations; cut them with `tools/split-sheet.mjs`.
2. Creature parts and faces: use inpaint on the HD body (`tools/hd-parts-inpaint.mjs`).
3. Run the matching build (`npm run sprites`, `npm run ui`, `node build-icons.mjs`) and bump
   `SPRITE_VERSION` (`Creature.tsx`) or `ART_VERSION` (`island.service.ts`) so phones fetch the
   new art.

## 8. Next

- Hand-drawn idle details (blink, ear twitch) could replace the code-made breathing later; the puppet
  rig in `anim.ts` takes per-frame layers if that art is ever made.
