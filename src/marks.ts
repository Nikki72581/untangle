/**
 * Blocked-tap marks. When a tap is blocked, the piece is marked with the id of
 * the piece in its way. Tapping it again while that same piece is still in the
 * way is a repeat, not a new mistake, so it costs nothing. Once the blocker
 * slides off, the mark lapses: if something else is now in the way, that is a
 * new mistake.
 */
export type Marks = Map<number, number>;

/** True when a blocked tap on `id` by `blocker` repeats the mistake already marked. */
export function isRepeat(marks: Marks, id: number, blocker: number): boolean {
  return marks.get(id) === blocker;
}

/** True while a piece's mark still applies: the piece and its blocker are both on the cube. */
export function markShows(marks: Marks, id: number, removed: ReadonlySet<number>): boolean {
  const blocker = marks.get(id);
  return blocker !== undefined && !removed.has(id) && !removed.has(blocker);
}

/** Parse saved marks, dropping anything that is not a pair of valid piece ids. */
export function parseMarks(value: unknown, count: number): Marks | null {
  if (value === undefined) return new Map();
  if (!Array.isArray(value)) return null;
  const valid = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < count;
  const marks: Marks = new Map();
  for (const pair of value) {
    if (!Array.isArray(pair) || pair.length !== 2 || !valid(pair[0]) || !valid(pair[1]) || pair[0] === pair[1]) return null;
    marks.set(pair[0], pair[1]);
  }
  return marks;
}
