import { allCells, axisOf } from './cube.ts';
import type { V3 } from './cube.ts';

export interface LeafPlacement {
  cell: number;
  position: V3;
  normal: V3;
  angle: number;
  pitch: number;
  width: number;
  length: number;
  height: number;
  shade: number;
}

/** Fixed seed and bounded density: foliage never affects procedural puzzles. */
export function hedgeLayout(N: number): LeafPlacement[] {
  let seed = (0x9e3779b9 ^ N) >>> 0;
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const leaves: LeafPlacement[] = [];
  // Two leaves per cell: enough to bend as caterpillars pass, few enough to stay calm.
  const perCell = 2;
  allCells(N).forEach(({ p, n }, cell) => {
    const a = axisOf(n), b = (a + 1) % 3, c = (a + 2) % 3;
    const start = Math.floor(random() * 4);
    for (let k = 0; k < perCell; k++) {
      const corner = (start + k) % 4;
      const sx = corner & 1 ? 1 : -1, sy = corner & 2 ? 1 : -1;
      const upper = k < 1;
      // Keep raised foliage in the corners of each cell. The centerlines
      // remain legible, including the thin Classic arrows.
      const u = sx * (0.29 + random() * 0.10);
      const v = sy * (0.29 + random() * 0.10);
      const position: V3 = [p[0] / 2, p[1] / 2, p[2] / 2];
      position[b] += u; position[c] += v;
      position[a] += n[a] * (upper ? 0.03 + random() * 0.02 : 0.018);
      leaves.push({
        cell, position, normal: n,
        angle: Math.atan2(v, u) + (random() - 0.5) * 1.1 + (upper ? 0 : Math.PI * 0.65),
        pitch: upper ? 0.08 + random() * 0.14 : 0.03,
        width: upper ? 0.22 + random() * 0.10 : 0.24 + random() * 0.10,
        length: upper ? 0.42 + random() * 0.18 : 0.45 + random() * 0.13,
        height: upper ? 0.22 + random() * 0.12 : 0.15,
        shade: Math.floor(random() * 6),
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
