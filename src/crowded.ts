const ramp = (N: number) => Math.max(0, Math.min(1, (N - 7) / 8));
/** Heads grow a little on crowded cubes, where they'd otherwise be a few pixels across. They still fit their cell's width. */
export const headGrowth = (N: number) => 1 + 0.2 * ramp(N);
