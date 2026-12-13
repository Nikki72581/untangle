# Untangle

A cozy 3D puzzle game: worms are wrapped around a leafy hedge cube. Turn the cube, then tap each worm to send it crawling off the hedge — but a worm can only leave if nothing is in its way between its head and the edge of the face. Clear every worm to finish the level.

Built with [Three.js](https://threejs.org), TypeScript and Vite.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## How to play

- **Drag** to turn the hedge, scroll or pinch to zoom.
- **Tap a worm** to send it off. If another worm blocks its path, you lose a heart (3 per level).
- **Undo** takes back your last move (3 per level).
- **Untangle** shows a worm that can leave right now.

## Code layout

- `src/cube.ts` — surface grid of the cube, moving over edges, exit paths
- `src/level.ts` — level generator (always solvable) and blocking check
- `src/worm.ts` — worm rendering and animation
- `src/hedge.ts` — the hedge cube
- `src/main.ts` — game rules, input, HUD
