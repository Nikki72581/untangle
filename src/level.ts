import { allCells, cellKey, eq, exitLine, neg, step, tangents } from './cube.ts';
import type { Cell, V3 } from './cube.ts';
import { validDate } from './daily.ts';

export interface ArrowDef {
  id: number;
  cells: Cell[]; // tail → head
  dir: V3; // direction the head is facing
}

export interface Level {
  number: number;
  N: number;
  arrows: ArrowDef[];
  difficulty: Difficulty;
}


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

export const head = (w: ArrowDef) => w.cells[w.cells.length - 1];

/** Map of occupied cell key → arrow id, for the given arrows. */
export function occupancy(arrows: ArrowDef[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of arrows) for (const c of w.cells) m.set(cellKey(c), w.id);
  return m;
}

/** The first arrow in this arrow's way, or null if its path off the cube is clear. */
export function findBlocker(w: ArrowDef, occ: Map<string, number>, N: number) {
  const line = exitLine(head(w), w.dir, N);
  for (let i = 0; i < line.length; i++) {
    const id = occ.get(cellKey(line[i]));
    if (id !== undefined) return { id, index: i };
  }
  return null;
}

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert' | 'extreme';

interface Tier {
  label: Difficulty;
  arrows: [number, number]; // how many arrows a level of this tier has
  minLen: number; // arrow length range, in cells
  maxLen: number;
  tries: number; // candidate arrows considered per placement; more = more tangled
  fill: number; // rough share of the cube's cells covered by arrows
}

const TIERS: Tier[] = [
  { label: 'easy', arrows: [30, 50], minLen: 2, maxLen: 6, tries: 1, fill: 0.68 },
  { label: 'medium', arrows: [50, 90], minLen: 2, maxLen: 7, tries: 3, fill: 0.74 },
  { label: 'hard', arrows: [90, 150], minLen: 2, maxLen: 8, tries: 6, fill: 0.78 },
  { label: 'expert', arrows: [150, 220], minLen: 3, maxLen: 8, tries: 10, fill: 0.8 },
  { label: 'extreme', arrows: [220, 300], minLen: 3, maxLen: 9, tries: 14, fill: 0.82 },
];

/**
 * Pieces in levels 2 to 5: a short walk up from the tiny first level.
 */
const FIRST_LEVELS: Record<number, number> = { 2: 14, 3: 20, 4: 28, 5: 36 };
/** Levels before this one climb gently. From here on, tiers are rolled as they always were. */
export const CLIMB_ENDS = 30;

/**
 * How many pieces a level on the way up has. The trend grows by about 7% a
 * level, from 36 pieces at level 5 to about 200 at level 29. Some levels sit
 * below it as breathers; none sits above it, so there are no sudden spikes.
 */
export function climbTarget(number: number): number {
  if (FIRST_LEVELS[number]) return FIRST_LEVELS[number];
  const rng = mulberry32(number * 104729 + 7);
  const trend = 36 * (200 / 36) ** ((number - 5) / (CLIMB_ENDS - 1 - 5));
  const roll = rng();
  const ease = roll < 0.2 ? 0.6 : roll < 0.45 ? 0.78 : 0.94 + rng() * 0.06;
  return Math.max(28, Math.round(trend * ease));
}

/**
 * Which tier a level uses from CLIMB_ENDS on: Extreme, with Hard and Expert as
 * breathers. Before that it's only for puzzles begun before the gentler climb,
 * which are finished as they were.
 */
export function tierIndex(number: number): number {
  if (number <= 2) return 0;
  const rng = mulberry32(number * 104729 + 7);
  const base = Math.min(4, Math.floor((number - 2) / 3));
  const roll = rng();
  const offset = roll < 0.2 ? -2 : roll < 0.45 ? -1 : roll < 0.85 ? 0 : 1;
  return Math.max(0, Math.min(4, base + offset));
}

interface BuildOptions {
  maxArrows: number;
  fill: number;
  minLen: number;
  maxLen: number;
  tries: number;
  stableShuffle?: boolean;
}

/**
 * Places arrows on an N-cube. Always solvable: each new arrow's exit line must
 * avoid every arrow placed before it, so removing arrows in reverse placement
 * order is a valid solution. Later arrows are free to sit in earlier arrows'
 * paths, which is what creates the puzzle. With `tries` > 1 the generator
 * looks at several candidates and keeps the one that blocks the most earlier
 * arrows, which makes for longer chains of "this one has to go first".
 */
function build(N: number, rng: () => number, o: BuildOptions): ArrowDef[] {
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];
  const cells = allCells(N);
  const total = cells.length;
  const occ = new Map<string, number>();
  const lineOwners = new Map<string, number[]>(); // cell → arrows whose exit line crosses it
  const arrows: ArrowDef[] = [];
  let filled = 0;

  const walk = () => {
    const start = pick(cells);
    if (occ.has(cellKey(start))) return null;
    const targetLen = o.minLen + Math.floor(rng() * (o.maxLen - o.minLen + 1));
    const path: Cell[] = [start];
    const own = new Set([cellKey(start)]);
    let cur = start;
    let dir = pick(tangents(start.n));

    for (let i = 1; i < targetLen; i++) {
      const options = tangents(cur.n).filter((d) => !eq(d, neg(dir)));
      // Prefer going straight a bit less than half the time; otherwise turn.
      // Legacy numbered levels retain their original shuffle to preserve saves.
      // Daily puzzles use Fisher-Yates: random sort comparators are engine-dependent.
      if (o.stableShuffle) {
        for (let j = options.length - 1; j > 0; j--) {
          const k = Math.floor(rng() * (j + 1));
          [options[j], options[k]] = [options[k], options[j]];
        }
      } else options.sort(() => rng() - 0.5);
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
    if (path.length < 2) return null;

    const line = exitLine(cur, dir, N);
    if (line.some((c) => occ.has(cellKey(c)) || own.has(cellKey(c)))) return null;
    return { path, dir, line };
  };

  const blocks = (path: Cell[]) => {
    const ids = new Set<number>();
    for (const c of path) for (const id of lineOwners.get(cellKey(c)) ?? []) ids.add(id);
    return ids.size;
  };

  const maxAttempts = o.tries > 1 ? o.maxArrows * 120 : 4000;
  for (let attempt = 0; attempt < maxAttempts && filled < o.fill * total && arrows.length < o.maxArrows; attempt++) {
    let best = walk();
    if (!best) continue;
    if (o.tries > 1) {
      let bestScore = blocks(best.path);
      for (let t = 1; t < o.tries; t++) {
        const c = walk();
        if (!c) continue;
        const sc = blocks(c.path);
        if (sc > bestScore) [best, bestScore] = [c, sc];
      }
    }

    const id = arrows.length;
    arrows.push({ id, cells: best.path, dir: best.dir });
    for (const c of best.path) occ.set(cellKey(c), id);
    for (const c of best.line) {
      const k = cellKey(c);
      lineOwners.set(k, [...(lineOwners.get(k) ?? []), id]);
    }
    filled += best.path.length;
  }
  return arrows;
}

/**
 * A numbered level. `before` builds the version from before the gentler climb
 * (December 2026), so a puzzle that was under way then can still be finished.
 */
export function generateLevel(number: number, before = false): Level {
  // Level 1: a small, gentle introduction on a 3×3×3 cube.
  if (number <= 1) {
    const arrows = build(3, mulberry32(number * 7919 + 13), { maxArrows: Infinity, fill: 0.53, minLen: 2, maxLen: 6, tries: 1 });
    return { number, N: 3, arrows, difficulty: 'easy' };
  }

  const climbing = number < CLIMB_ENDS && !before;
  const rng = mulberry32(number * 7919 + 13);
  const climb = climbing ? climbTarget(number) : 0;
  const tier = climbing ? TIERS.find((t) => climb < t.arrows[1])! : TIERS[tierIndex(number)];
  const target = climb || Math.round(tier.arrows[0] + rng() * (tier.arrows[1] - tier.arrows[0]));
  // Size the cube so the target number of arrows fills it to about `fill`.
  const avgLen = ((tier.minLen + tier.maxLen) / 2) * 0.85;
  let N = Math.max(climbing ? 3 : 4, Math.round(Math.sqrt((target * avgLen) / (tier.fill * 6))));

  for (;;) {
    const arrows = build(N, rng, { maxArrows: target, fill: 0.95, minLen: tier.minLen, maxLen: tier.maxLen, tries: tier.tries, stableShuffle: climbing });
    // Crowded cubes can stall before reaching the target; give them more room.
    if (arrows.length >= target * 0.95 || N >= 24) return { number, N, arrows, difficulty: tier.label };
    N++;
  }
}

/** Version 1 daily generator: keep this algorithm stable for saved daily puzzles. */
export function generateDailyLevel(date: string): Level {
  if (!validDate(date)) throw new Error('Invalid daily puzzle date');
  const number = Number(date.replaceAll('-', ''));
  const rng = mulberry32(number * 7919 + 0x6d2b79f5);
  const target = 60 + Math.floor(rng() * 16);
  let N = 9;
  for (;;) {
    const arrows = build(N, rng, { maxArrows: target, fill: 0.95, minLen: 2, maxLen: 7, tries: 3, stableShuffle: true });
    if (arrows.length >= target * 0.95 || N >= 24) return { number, N, arrows, difficulty: 'medium' };
    N++;
  }
}

/** Fixed-tier practice puzzles have their own versioned seeds, independent of campaigns. */
export function generatePracticeLevel(number: number, difficulty: Difficulty): Level {
  const index = TIERS.findIndex((tier) => tier.label === difficulty);
  if (index < 0 || !Number.isSafeInteger(number) || number < 1) throw new Error('Invalid practice puzzle');
  const tier = TIERS[index];
  const rng = mulberry32(number * 7919 + (index + 1) * 104729 + 0x1234abcd);
  const target = Math.round(tier.arrows[0] + rng() * (tier.arrows[1] - tier.arrows[0]));
  const avgLen = ((tier.minLen + tier.maxLen) / 2) * 0.85;
  let N = Math.max(4, Math.round(Math.sqrt(target * avgLen / (tier.fill * 6))));
  for (;;) {
    const arrows = build(N, rng, { maxArrows: target, fill: 0.95, minLen: tier.minLen, maxLen: tier.maxLen, tries: tier.tries, stableShuffle: true });
    if (arrows.length >= target * 0.95 || N >= 24) return { number, N, arrows, difficulty };
    N++;
  }
}
