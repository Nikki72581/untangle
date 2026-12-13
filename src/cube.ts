// Surface grid math for an N×N×N cube.
//
// Coordinates are "doubled" so every cell centre is an integer:
// the cube spans [-N, N] on each axis, and a cell centre on the +X face
// sits at x = N with y, z ∈ {-N+1, -N+3, …, N-1}. Divide by 2 for world units
// (so one cell = 1 world unit and the cube spans [-N/2, N/2]).

export type V3 = [number, number, number];

export interface Cell {
  p: V3; // doubled-coordinate cell centre (on the surface)
  n: V3; // outward face normal (unit axis vector)
}

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];
export const eq = (a: V3, b: V3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
export const axisOf = (d: V3) => (d[0] !== 0 ? 0 : d[1] !== 0 ? 1 : 2);
export const cellKey = (c: Cell) => c.p.join(',');

export const DIRS: V3[] = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

/** The four directions a worm can travel along a face with normal n. */
export const tangents = (n: V3) => DIRS.filter((d) => axisOf(d) !== axisOf(n));

export function allCells(N: number): Cell[] {
  const out: Cell[] = [];
  for (const n of DIRS) {
    const a = axisOf(n);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const p: V3 = [0, 0, 0];
        p[a] = n[a] * N;
        p[b] = -N + 1 + 2 * i;
        p[c] = -N + 1 + 2 * j;
        out.push({ p, n });
      }
    }
  }
  return out;
}

/**
 * Move one cell in direction d. If that walks off the face, wrap over the
 * edge onto the neighbouring face; the travel direction then becomes -n.
 */
export function step(c: Cell, d: V3, N: number): { cell: Cell; dir: V3 } {
  const p = add(c.p, scale(d, 2));
  if (Math.abs(p[axisOf(d)]) <= N - 1) return { cell: { p, n: c.n }, dir: d };
  return { cell: { p: add(add(c.p, d), neg(c.n)), n: d }, dir: neg(c.n) };
}

/** Cells in front of a head, on the same face, up to the face edge. */
export function exitLine(c: Cell, d: V3, N: number): Cell[] {
  const out: Cell[] = [];
  const a = axisOf(d);
  let p = c.p;
  for (;;) {
    const q = add(p, scale(d, 2));
    if (Math.abs(q[a]) > N - 1) break;
    out.push({ p: q, n: c.n });
    p = q;
  }
  return out;
}

/** World-space position of a cell centre, lifted off the surface. */
export const toWorld = (c: Cell, lift: number): V3 => [
  c.p[0] / 2 + c.n[0] * lift,
  c.p[1] / 2 + c.n[1] * lift,
  c.p[2] / 2 + c.n[2] * lift,
];
