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

Level 1 is a small 3×3×3 warm-up. From level 2 on, each level rolls a difficulty that trends upwards but varies, so a hard level can be followed by an easier one:

| Difficulty | Arrows |
| --- | --- |
| Easy | 30–50 |
| Medium | 50–90 |
| Hard | 90–150 |
| Expert | 150–220 |
| Extreme | 220–300 |

The cube's grid grows with the arrow count while the cube stays the same size on screen, so arrows get smaller on harder levels. Harder tiers also pick arrow placements that block more of the other arrows. Every level is guaranteed solvable.

## How to play

- **Drag** to turn the hedge, scroll or pinch to zoom.
- **Tap an arrow** (anywhere on its squares) to slide it off. If another arrow blocks its path, you lose a heart (3 per level).
- **Undo** takes back your last move (3 per level).
- **Hint** (light bulb) turns the cube to an arrow that can leave right now.
- **Menu** (pause button) has restart, new game, and light / dark / auto appearance.

## Code layout

- `src/cube.ts` — surface grid of the cube, moving over edges, exit paths
- `src/level.ts` — level generator (always solvable), blocking check, arrow colours
- `src/arrow.ts` — arrow rendering and animation
- `src/board.ts` — the cube itself, per theme
- `src/main.ts` — game rules, input, menu, HUD, theme
