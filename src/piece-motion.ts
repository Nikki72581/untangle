/** Visual scale only; never apply to the occupied grid cells or movement path. */
export const PIECE_SCALE = 0.75;
/** Classic arrows are drawn bolder, so they stay easy to read on the biggest cubes. */
export const ARROW_SCALE = 0.96;
export const EXIT_START_SPEED = 6.5;
export const EXIT_ACCELERATION = 32;

/** Constant acceleration integrated over the frame, independent of refresh rate. */
export function advanceExit(offset: number, speed: number, dt: number) {
  return {
    offset: offset + speed * dt + 0.5 * EXIT_ACCELERATION * dt * dt,
    speed: speed + EXIT_ACCELERATION * dt,
  };
}

/** Stay solid through the first quarter of the airborne path, then fade. */
export function exitOpacity(head: number, edge: number, end: number) {
  const progress = Math.max(0, Math.min(1, (head - edge) / (end - edge)));
  const fade = Math.max(0, (progress - 0.25) / 0.75);
  return 1 - fade * fade;
}
