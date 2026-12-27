import { allCells, axisOf } from './cube.ts';
import type { V3 } from './cube.ts';

/** One raised sprig of leaves. The flat bed beneath it is a picture (see board.ts). */
export interface LeafPlacement {
  cell: number;
  position: V3;
  normal: V3;
  /** Which way the sprig points: out of its face, leaning over the cube's edges. */
  up: V3;
  angle: number;
  size: number;
  height: number;
  shade: number;
}

export const LEAF_SHADES = 4;
/** Sprigs on each cell. Bigger puzzles have smaller cells, so they need fewer. */
export const sprigsPerCell = (N: number) => N <= 8 ? 4 : N <= 11 ? 3 : N <= 15 ? 2 : 1;

/** Fixed seed and bounded density: foliage never affects procedural puzzles. */
export function hedgeLayout(N: number): LeafPlacement[] {
  let seed = (0x9e3779b9 ^ N) >>> 0;
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const leaves: LeafPlacement[] = [];
  const perCell = sprigsPerCell(N), half = N / 2;
  // Lean outward close to an edge, so the hedge has a soft, leafy outline.
  const lean = (v: number) => {
    const t = Math.max(0, Math.min(1, (Math.abs(v) - half + 0.7) / 0.7));
    return Math.sign(v) * t * t * 0.9 + (random() - 0.5) * 0.45;
  };
  allCells(N).forEach(({ p, n }, cell) => {
    const a = axisOf(n), b = (a + 1) % 3, c = (a + 2) % 3;
    const start = Math.floor(random() * 4);
    for (let k = 0; k < perCell; k++) {
      const corner = (start + k * (perCell === 2 ? 3 : 1)) % 4;
      const u = (corner & 1 ? 1 : -1) * (0.12 + random() * 0.3);
      const v = (corner & 2 ? 1 : -1) * (0.12 + random() * 0.3);
      const position: V3 = [p[0] / 2, p[1] / 2, p[2] / 2];
      position[b] += u; position[c] += v;
      position[a] += n[a] * (random() * 0.035);
      const up: V3 = [n[0], n[1], n[2]];
      up[b] = lean(position[b]); up[c] = lean(position[c]);
      const length = Math.hypot(...up);
      leaves.push({
        cell, position, normal: n, up: [up[0] / length, up[1] / length, up[2] / length],
        angle: random() * Math.PI * 2,
        size: 0.27 + random() * 0.09,
        height: 0.85 + random() * 0.4,
        shade: Math.floor(random() * LEAF_SHADES),
      });
    }
  });
  return leaves;
}

/** Nearby face cells, including the adjacent face at a cube edge. */
export function nearbyLeafCells(N: number, point: V3): number[] {
  const half = N / 2;
  const result: number[] = [];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(Math.abs(point[a]) - half) > 0.82) continue;
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const i = Math.floor(point[b] + half), j = Math.floor(point[c] + half);
    const face = a * 2 + (point[a] < 0 ? 1 : 0);
    for (let u = Math.max(0, i - 1); u <= Math.min(N - 1, i + 1); u++) {
      for (let v = Math.max(0, j - 1); v <= Math.min(N - 1, j + 1); v++) {
        result.push(face * N * N + u * N + v);
      }
    }
  }
  return result;
}

export function leafInfluence(distanceSquared: number) {
  const t = Math.max(0, 1 - Math.sqrt(distanceSquared) / 0.83);
  return t * t * (3 - 2 * t);
}
