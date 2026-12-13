import { Cell, V3, allCells, cellKey, eq, exitLine, neg, step, tangents } from './cube';

export interface WormDef {
  id: number;
  cells: Cell[]; // tail → head
  dir: V3; // direction the head is facing
  color: string;
}

export interface Level {
  number: number;
  N: number;
  worms: WormDef[];
}

export const WORM_COLORS = [
  '#ff8fb1', // pink
  '#ffd166', // yellow
  '#b48cff', // purple
  '#7fb2ff', // blue
  '#6fe3c8', // teal
  '#ffa56b', // orange
  '#ff7a8a', // coral
];

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const head = (w: WormDef) => w.cells[w.cells.length - 1];

/** Map of occupied cell key → worm id, for the given worms. */
export function occupancy(worms: WormDef[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of worms) for (const c of w.cells) m.set(cellKey(c), w.id);
  return m;
}

/** The first worm in this worm's way, or null if its path off the hedge is clear. */
export function findBlocker(w: WormDef, occ: Map<string, number>, N: number) {
  const line = exitLine(head(w), w.dir, N);
  for (let i = 0; i < line.length; i++) {
    const id = occ.get(cellKey(line[i]));
    if (id !== undefined) return { id, index: i };
  }
  return null;
}

/**
 * Builds a level that is guaranteed solvable.
 *
 * Worms are placed one at a time, and each new worm's exit line must avoid
 * every worm placed before it. Removing worms in reverse placement order is
 * therefore always a valid solution. Later worms are free to sit in earlier
 * worms' paths, which is what creates the puzzle.
 */
export function generateLevel(number: number): Level {
  const N = Math.min(3 + Math.floor((number - 1) / 2), 7);
  const fill = Math.min(0.5 + number * 0.03, 0.8);
  const rng = mulberry32(number * 7919 + 13);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];

  const cells = allCells(N);
  const total = cells.length;
  const occ = new Map<string, number>();
  const worms: WormDef[] = [];
  let filled = 0;

  for (let attempt = 0; attempt < 4000 && filled < fill * total; attempt++) {
    const start = pick(cells);
    if (occ.has(cellKey(start))) continue;

    const targetLen = 2 + Math.floor(rng() * (N + 2));
    const path: Cell[] = [start];
    const own = new Set([cellKey(start)]);
    let cur = start;
    let dir = pick(tangents(start.n));

    for (let i = 1; i < targetLen; i++) {
      const options = tangents(cur.n).filter((d) => !eq(d, neg(dir)));
      // Prefer going straight a bit less than half the time; otherwise turn.
      options.sort(() => rng() - 0.5);
      const straight = options.findIndex((d) => eq(d, dir));
      if (straight > 0 && rng() < 0.45) options.unshift(options.splice(straight, 1)[0]);

      let moved = false;
      for (const d of options) {
        const s = step(cur, d, N);
        const k = cellKey(s.cell);
        if (occ.has(k) || own.has(k)) continue;
        path.push(s.cell);
        own.add(k);
        cur = s.cell;
        dir = s.dir;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    if (path.length < 2) continue;

    const line = exitLine(cur, dir, N);
    if (line.some((c) => occ.has(cellKey(c)) || own.has(cellKey(c)))) continue;

    const id = worms.length;
    worms.push({ id, cells: path, dir, color: WORM_COLORS[id % WORM_COLORS.length] });
    for (const c of path) occ.set(cellKey(c), id);
    filled += path.length;
  }

  return { number, N, worms };
}
