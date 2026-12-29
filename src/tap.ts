/** How far, in pixels, a tap that lands on an empty cell may be from the piece it was meant for. */
export const TAP_REACH = 14;
/** The next nearest piece has to be at least this much further away, or it's a guess, and a wrong guess costs a heart. */
export const TAP_MARGIN = 8;

/** The one piece a near miss was clearly meant for. `near` holds each piece's distance from the tap, in pixels. */
export function nearMiss(near: Iterable<readonly [number, number]>): number | undefined {
  let id: number | undefined, best = Infinity, second = Infinity;
  for (const [piece, d] of near) {
    if (d < best) { second = best; best = d; id = piece; } else if (d < second) second = d;
  }
  return best <= TAP_REACH && second - best >= TAP_MARGIN ? id : undefined;
}
