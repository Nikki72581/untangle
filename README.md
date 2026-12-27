# Untangle

A calm 3D puzzle: coloured arrows wind around a cube. Turn the cube, then tap each arrow to slide it off — but an arrow can only leave if nothing is in its way between its tip and the edge of the face. Clear every arrow to finish the level.

Its look (paper tones, Cormorant Garamond, light and dark themes) matches our Sandfall game.

Built with [Three.js](https://threejs.org), TypeScript and Vite.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Levels

Level 1 is a small 3×3×3 warm-up. Levels 2 to 5 have 14, 20, 28 and 36 pieces. From there to level 29 the count climbs by about 7% a level to about 200, with some easier levels as breathers and none above the trend. From level 30 each level rolls a difficulty, mostly Extreme with easier ones mixed in. A puzzle begun before this climb was added (December 2026) reopens as it was.

| Difficulty | Arrows |
| --- | --- |
| Easy | 30–50 |
| Medium | 50–90 |
| Hard | 90–150 |
| Expert | 150–220 |
| Extreme | 220–300 |

The cube's grid grows with the arrow count while the cube stays the same size on screen, so arrows get smaller on harder levels. Harder tiers also pick arrow placements that block more of the other arrows. Every level is guaranteed solvable.

## How to play

- **Drag** to turn the cube, scroll or pinch to zoom. The reset view button restores the initial camera angle and fits the whole cube.
- **Tap an arrow** (anywhere on its squares) to slide it off. If another arrow blocks its path, Challenge mode costs a heart (3 per level); Zen has no penalty.
- **Perfect levels:** clear a Challenge or Practice level with no blocked taps and no hints to earn a bonus heart for the next level. Unused bonus hearts carry over (up to two, so five hearts max) and are spent first. Every three perfect levels in a row also adds one undo for the next level. Running out of hearts empties the bonus.
- **Undo** takes back your last move (3 per level in Challenge, unlimited successful moves in Zen).
- **Hint** (light bulb) turns the cube to an arrow that can leave right now.
- **Keyboard:** Tab to the cube, then the arrow keys turn it, N and P move between the pieces facing you, Enter slides one off. H is a hint, Cmd/Ctrl+Z undoes, Esc opens the menu.
- **Menu:** the game opens on a title screen (Play / Continue, Restart level, Settings, Install app, New game). The pause button (top left) or Esc opens the same menu during play.

**Play modes:** Challenge keeps the original rules. Zen offers the same puzzles without lost hearts or undo limits. Switch modes from the menu; each has separate saved progress and the last-used mode is remembered. New game and Restart apply only to the selected mode. A skippable guided introduction appears for first-time players on level 1. Open How to Play → Guide Me to repeat it on the current puzzle without resetting progress.

**Settings:**
- **Theme** — one choice sets the whole look: the puzzle pieces, the cube's surface, the scenery behind the cube and its default colours. Classic Paper (clean card arrows on a plain paper cube), Caterpillar Garden (caterpillars on a leafy hedge, with a background of leaves), Candy Shop (rainbow candy ropes on cream icing), Woodland Cabin (painted arrows on maple or walnut), Winter Frost (painted arrows on a block of ice) and Zen Stone (carved arrows on sandstone or basalt, raked-sand backdrop). Themes live in `src/themes.ts`; the backdrops are at the end of `src/style.css`.
- **Display** — Appearance (Auto / Light / Dark, works with every theme), Grid on cube (on / off), and Piece colors: *Match theme* (default) or a fixed palette, including High Contrast, which stays distinct for colorblind players. Palettes live in `src/palettes.ts`.
- **Feedback** — sound, haptics and ambient effects.

Choices are remembered and apply instantly, even mid-level. Players who had picked a piece style or cube material before themes existed are moved to the closest theme.

**Saving:** progress (including spent undos even if you undo every move) saves automatically after every move and whenever you switch away or close the game, so reopening picks up exactly where you left off: cleared arrows, hearts, undos left and even the camera angle. Finishing a level moves the save on to the next one; Restart level or running out of hearts clears it.

## Install it as an app

Untangle is a Progressive Web App (PWA), set up the same way as Sandfall: you can install it from the browser and it then opens from its own icon, full screen and offline.

- **iPhone / iPad (Safari):** tap **Install app** in the main menu, or tap Share → **Add to Home Screen** → **Add**.
- **Android, Chrome or Edge on a computer:** tap **Install app** in the main menu, or use the install icon in the address bar.

This needs the game to be served over https, e.g. deployed to Vercel. Installing does not work from `npm run dev` (the service worker is switched off there so it never caches development files); use `npm run build && npm run preview` to try it locally.

How it works:
- `public/manifest.webmanifest` gives the app's name, icons and colors, and asks for full screen (`"display": "standalone"`).
- `public/sw.js` is the service worker. It caches the game so it loads with no connection. The page is fetched fresh whenever you're online, so new deploys show up on the next launch. Vite puts a content hash in every built file name, so there's no version number to bump on release.
- `src/pwa.ts` registers the service worker and shows the install button (the browser's own prompt on Android and desktop, step-by-step instructions on iPhone, which has no install prompt).
- `vercel.json` makes browsers always check for a new `sw.js` and manifest.
- Icons are in `public/icons/` (`icon.svg` is the source; the PNGs are rendered from it).

## The move to untangle.cozyhillgames.com

Players on the old address (untangle-gules-three.vercel.app) are taken to the new one with their progress. `public/move-home.js` does this before the game starts: the old address packs the saves into the part of the link after `#` (never sent to a server), and the new address merges them in, keeping whichever progress is further. Old saves stay where they are as a backup, and copies installed on a home screen from the old address keep working there. Keep the old address active so late returners still get their progress.

`src/analytics.ts` counts visits with Vercel Web Analytics on the web only, never in the Cozy Hill app.

## Deploy to Vercel

Import the GitHub repo at vercel.com/new; it detects Vite (build `npm run build`, output `dist`). Or run `npx vercel --prod` from this folder.

## Code layout

- `src/more-games.js`, `src/more-games.css`: the small picture of a sibling game beside the progress bar, the line that sometimes shows on a finished level's card (its wording and how often), and the menu's link to cozyhillgames.com. The same in all five games
- `src/cube.ts` — surface grid of the cube, moving over edges, exit paths
- `src/level.ts` — level generator (always solvable), blocking check, arrow colours
- `src/arrow.ts` — arrow rendering and animation
- `src/palettes.ts` — arrow colour themes
- `src/board.ts` — the cube itself, per theme
- `src/main.ts` — game rules, input, menu, HUD, theme, saving
- `src/pwa.ts` — service worker registration and the install button

## Regression checks

- On a touch device, pinch and release both fingers over arrows: no move or heart should be consumed. Drag away and back before releasing: no move should occur. A single short tap should still work.
- Make one move, undo it, reload: the spent undo and camera position should be restored. Restart the level: hearts and undos should reset.
- Complete a level, then press Escape during the exit animation: the completion screen should still advance exactly one level. Repeat after losing the last heart; Retry should reload the same level.
- Trigger a hint, then restart: the hint should be available immediately in the new level. Keyboard activation during the cooldown should not trigger another hint.
- With system Reduce Motion enabled, the idle cube should not float, hint camera movement should snap, and decorative UI animations should be suppressed.
- In a production preview, install the PWA, reload, then switch offline and reload again. Verify the puzzle and saved progress load. Other applications' caches on the same origin should survive service-worker activation.

### Phase 2 checks

- Continue an existing Challenge save after upgrading: the level, removed arrows, hearts and undos should match. Switch to Zen: it starts at level 1 unless it has its own save. Make moves in each mode, switch between them, reload, and verify both saves are independent.
- In Zen, tap blocked arrows repeatedly: no hearts are lost, no loss screen appears, and mistakes do not create undo entries. Clear and undo more than three arrows. In Challenge, verify the original heart and undo limits still apply.
- Finish a level in each mode: only that mode advances. Restart or New Game in one mode must leave the other mode's save intact.
- In a fresh browser, select Play at level 1: the guide points to a clear arrow. Clear two arrows or press Skip, then reload; the guide should not appear automatically again. How to Play → Guide Me should restart it without changing the puzzle.
- Rotate and zoom to an extreme position, then press Reset View. Test narrow phone screens and landscape rotation: the whole cube should fit. Trigger a hint facing the opposite direction; the camera must rotate around the cube without passing through it.

## New graphics (2.0)

Caterpillar Garden is the first theme in the 2.0 look. The hedge is a repeating picture of dense boxwood with its own light directions (`public/art/garden`, drawn by `docs/art/hedge.py`), under real 3D sprigs (`src/hedge.ts`). `src/cover.ts` keeps a small map of where the caterpillars lie, which presses down and shades the leaves beneath them. Caterpillars turn their heads to look at the player, upright from every side, and lean toward the way they will go; the head is always the front end. Moods come at random and in each one's own time (happy, laughing, surprised, winking, cheeky, curious, sleepy, yawning, grumpy, sad), with a matching nod or tilt; Reduced Motion keeps them calm. The faces are the `POSES` table in `src/creatures.ts`. The pictures load only with this theme and are kept for offline play; without them the older painted moss shows instead.

Classic Paper is deliberately plain: a warm paper cube by day and deep teal by night, with a light grid and a dot in each cell, and arrows cut from thick card (the `cutout` piece style). Its paper grain is `public/art/classic/paper.webp`, drawn by `docs/art/paper.py`. `src/cover.ts` also gives the arrows their soft shadows.

Every theme's arrows share one shape: a slim strip with a plain rounded end, curved turns and a broad head. Caterpillars are the exception.

Candy Shop is cream fondant with rainbow candy: ropes with one cream stripe (drawn per pixel in `setEdgeShade`) and boiled-sweet tips that reflect a shop drawn in `src/gloss.ts`. The grid setting presses grooves into the fondant (`shadeSheet` in `src/cover.ts`), and `src/pearls.ts` scatters a few sugar pearls. The fondant's dents are in `public/art/candy`, drawn by `docs/art/fondant.py`.

Woodland Cabin is a block of honey maple by day and walnut by night, with grooves for the grid and arrows in smooth painted wood (the `painted` piece style, the same shape as Classic Paper's card). The boards and grain are in `public/art/cabin`, drawn by `docs/art/wood.py`; the maple branch's shadow is the one from Pour.

Winter Frost is a block of ice (the `ice` finish in `src/cover.ts`): a cloudy inside that shifts as the cube turns, as if it were below the surface, with white frost growing in from the corners and the grid etched on top. The pictures are in `public/art/winter`, drawn by `docs/art/ice.py`; the snowflakes behind are Pour's. The arrows are the painted ones from Woodland Cabin.

Zen Stone is sandstone by day and basalt by night, with grooves for the grid and arrows carved from flecked stone (the `carved` piece style). The stone, its grit and the raked sand behind are in `public/art/zen`, drawn by `docs/art/stone.py`; the bamboo's shadow is the one from Pour.

Neon is a cube of smoked glass, dark by day and by night so the tubes always glow. The tubes light themselves (`shadeTube` in `src/arrow.ts`). Their color spreads across the glass, and again more faintly below its surface, from a small picture of all the pieces that is redrawn as they move (`Cover` with `lights`, and `shadeGlass` in `src/cover.ts`). The haze in its edges is `public/art/neon/mist.webp`, drawn by `docs/art/glass.py`.

## Daily puzzles and progress

Daily mode uses a fixed medium-difficulty generator (v1), seeded by the UTC calendar date. A different puzzle becomes available at midnight UTC everywhere. Unlike the legacy numbered levels, the daily generator uses a deterministic Fisher–Yates shuffle so browser sorting algorithms cannot change the puzzle. It has three hearts and three undos per attempt; retries are unlimited. Each date has its own save slot. An unfinished attempt stays open until the end of the following UTC day, through the menu and reloads, and counts for the date it started; the menu offers a way to go to today's puzzle instead. Completing a date records it once; the completed puzzle cannot be played again that day. Challenge and Zen are independent.

My Progress displays unique completed dates, current and longest daily streaks, a 14-day UTC calendar, cleared levels in the current Challenge, Zen and Practice runs, and the best run of perfect levels. A streak remains active through the following day until that day is missed. Future-dated records are excluded from statistics. All data is local to the device, not synchronized between devices. Resetting a campaign resets only its own current-run count, not daily history.

### Daily regression checks

- Confirm two browsers generate the same daily layout for the same UTC date and a different layout the next day. Check reverse-order removal remains valid.
- Switch between all three modes after making moves. Reload, restart and retry Daily; confirm campaign saves remain intact. Spend three undos in Daily and verify the fourth is unavailable.
- Complete Daily, reopen the menu and reload. It must show Completed and count the date once. Switch modes and back. Try a new date and verify its own save and completion.
- Cross midnight UTC during a puzzle; pause and reload; the same puzzle continues and completion counts for the start date, then the menu offers the next date. Miss a day and verify the streak resets, but longest streak and total are preserved.
- Open My Progress on a narrow phone and with light/dark appearance. Check calendar labels and campaign reset behavior.

Run the pure calendar and puzzle generator tests with `npm test` (Node 22.6+ with type stripping support). Full browser/device validation remains separate.

## Practice and cube materials

Practice is a separate fixed-difficulty campaign. Select Easy, Medium, Hard, Expert or Extreme from the menu. Each difficulty has its own versioned puzzle sequence, save and level counter. Practice uses three hearts and three undos per attempt. Restart and New Game affect only that practice tier. Practice does not count toward daily or numbered campaign statistics.

Settings → Cube material offers Classic paper (the default), Garden hedge, Warm wood, Soft stone and Frosted glass. These are procedural surface textures, including an opaque frosted-glass effect, not new 3D models. Each adapts to light/dark appearance and the grid toggle. The selected material is shared across modes, saved locally and can be changed mid-puzzle without altering occupancy, geometry or saved progress. No extra image downloads are needed.

### Practice and materials checks

- Choose each of the five Practice tiers, clear arrows, switch between tiers and reload. Verify independent levels and saves; switching to Challenge, Zen or Daily does not reset them. Test three-heart and three-undo rules and completion in Practice.
- New Game resets only the selected Practice tier. Verify all other modes retain progress.
- In each material, switch appearance and grid on/off, rotate and select arrows, then reload. Check arrow legibility at Extreme difficulty with all color palettes. Classic paper should look unchanged. Profile texture updates on mobile.

## Creature skins

Settings → Puzzle pieces offers Classic arrows (default), Caterpillars (scalloped bodies, rounded heads), and Little snakes (tapered tails, shaped heads). The selected skin is independent of cube material and palette, persists locally, and can change mid-level without altering a single puzzle cell. Both creature styles use the original centerline animation and have forward-facing eyes, quiet staggered blinking, a worried reaction when blocked, and a happy expression when escaping. Reduce Motion disables decorative blinking. Shared low-poly facial expression geometries avoid extra per-feature meshes; each active creature adds one face draw call. Per-piece materials are released between levels.

### Creature regression checks

- In Settings, try each piece style with Garden hedge, Classic paper and light/dark appearance. Confirm colors follow the selected palette and faces visibly indicate the exit direction, including across cube edges.
- Clear a piece, attempt a blocked move, undo, switch skins, then reload: verify occupancy, remaining pieces, hearts and progress are unchanged. Switch repeatedly during an exit animation and with already-removed pieces; gone pieces should stay gone.
- Verify happy/worried/blink expressions and fading in both creature styles, including at close zoom. Enable Reduce Motion and confirm idle blinking stops. At Extreme, check readability, frame rate, memory after multiple level changes, and that the extra face decal does not obstruct picking.

### Creature sculpting pass

The creature skins now use rounder swept bodies, true sculpted segment folds, tapered snake tails and necks, palette-relative vertex shading, and solid 3D facial features rather than floating face decals. Caterpillars have curved feelers and little rounded tips; snakes have distinct snouts and subtle dorsal patterning. The four expression meshes are shared for each species and each creature still adds only one facial draw call. Classic arrows retain the original shaft resolution and material. The extra geometry is limited to the optional skins. Inspect edge bends, head direction, smiles, fading, and picking at close zoom and on Extreme levels; compare frame rate with Classic. No artwork downloads or game-rule changes are required.

### Compact pieces and faster exits

All three piece styles use a shared 0.75 visual scale for shaft width/thickness, tail caps and the complete head/face assembly. The centerline length is deliberately unchanged so pieces continue to occupy and follow their original cells, including bends. Creature lift is adjusted to match the smaller geometry. Existing cell-based picking remains available. Successful exits use a faster initial velocity and stronger acceleration, with a delayed fade so the piece stays visible as it flies beyond the edge. Blocked moves, hints, undo, difficulty, and saved progress retain their original rules. Check all skins on dense boards, verify cell taps and head/face alignment after switching styles, and compare successful exits and blocked feedback. See tests/piece-motion.test.mjs for scale, timing, integration and opacity checks.

## Sensory and environmental polish

Settings provides independent Sound effects, Haptic feedback and Ambient effects controls. Sound and vibration are off by default; ambient effects are on. Audio consists of short original Web Audio synthesized tones on successful moves, blocked moves, undo, hint and completion. Audio is initialized only on an interaction, and mute silences the master output. Haptics use the optional browser Vibration API; unsupported browsers (including typical iOS Safari/PWA environments) do not vibrate. System Reduce Motion disables haptics and decorative movement, not essential puzzle movement. Ambient effects off also disables floating, hedge deflection and all particle effects. Preferences persist locally.

A small pool of drifting motes surrounds the cube. Successful exits trigger a single localized burst at the edge; Garden uses tiny fluttering leaves, other surfaces use palette-colored motes. Fixed instance capacities bound rendering overhead regardless of puzzle size. Particles cannot be picked or change game rules. All effects reset on level or material changes.

### Sensory regression checks

- Fresh load: no audio or vibration before opt-in. Enable sound, then clear, block, undo, hint and finish a level. Mute during a completion cue and verify silence. Reload and verify preference persists. Try with unavailable Web Audio.
- Enable haptics on a supported device; verify subtle pulses and no vibration after disabling or with Reduce Motion. On iOS Safari the unavailable control should be disabled with an explanation.
- Clear a piece near an edge and another with a long exit path. Exactly one burst per successful exit; blocked moves do not emit bursts. Undo and clear again. Try all materials, dark/light, Extreme boards, fast simultaneous exits and camera rotation. Disable Ambient effects or enable Reduce Motion mid-burst; particles vanish and leaves settle. Restart or switch materials: no old particles remain. Check phone frame rate and battery use.
