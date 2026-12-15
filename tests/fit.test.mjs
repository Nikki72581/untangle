import test from 'node:test';
import assert from 'node:assert/strict';
import { refit } from '../src/fit.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
test('a saved zoom means the same on a screen of another shape', () => {
  near(refit(9.3, 10, 10), 9.3);   // the same screen: nothing moves
  near(refit(18.6, 20, 10), 9.3);  // saved upright, opened sideways
  near(refit(5, 10, 20), 10);      // zoomed in stays zoomed in
});
test('an older save never opens as a thumbnail', () => {
  near(refit(18.6, undefined, 10), 9.3);
  near(refit(6, undefined, 10), 6);
});
