/**
 * How far away the camera should be when a saved puzzle is opened, so the cube
 * looks as big as it did, whatever shape the screen is now. `fit` is the
 * distance that just fits the cube: then, and now.
 *
 * Saves from before `fit` was kept don't say which way the phone was held. One
 * from further away than fits here opens at the usual size instead.
 */
export const DEFAULT_ZOOM = 0.93; // from the default angle the corners leave a little room to spare
/** One tap on the zoom button: this many times closer than the usual view. */
export const CLOSE_UP = 0.5;
/** Nearer than halfway to the close-up counts as zoomed in, however the player got there. */
export const isCloseUp = (distance: number, fit: number) => distance < fit * DEFAULT_ZOOM * 0.74;
/** Close to the cube a drag turns it less, so its surface keeps pace with the finger. */
export const turnSpeed = (distance: number, fit: number) => Math.max(0.45, Math.min(1, distance / (fit * DEFAULT_ZOOM)));
/** Squares narrower than this many CSS pixels are hard to tap: the zoom button shows. */
export const SMALL_SQUARE = 17;
export function refit(distance: number, then: number | undefined, now: number): number {
  if (then) return distance * now / then;
  return distance > now * 1.05 ? now * DEFAULT_ZOOM : distance;
}
