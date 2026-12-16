/**
 * How far away the camera should be when a saved puzzle is opened, so the cube
 * looks as big as it did, whatever shape the screen is now. `fit` is the
 * distance that just fits the cube: then, and now.
 *
 * Saves from before `fit` was kept don't say which way the phone was held. One
 * from further away than fits here opens at the usual size instead.
 */
export const DEFAULT_ZOOM = 0.93; // from the default angle the corners leave a little room to spare
export function refit(distance: number, then: number | undefined, now: number): number {
  if (then) return distance * now / then;
  return distance > now * 1.05 ? now * DEFAULT_ZOOM : distance;
}
