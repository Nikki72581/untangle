import test from 'node:test';
import assert from 'node:assert/strict';
import { nearMiss, TAP_REACH } from '../src/tap.ts';
import { headGrowth } from '../src/crowded.ts';

test('a tap just beside a lone piece picks it', () => {
  assert.equal(nearMiss([[4, 9], [7, 30]]), 4);
  assert.equal(nearMiss([[4, 9]]), 4);
});

test('a tap between two pieces, or far from any, picks nothing', () => {
  assert.equal(nearMiss([[4, 9], [7, 11]]), undefined);
  assert.equal(nearMiss([[4, TAP_REACH + 1]]), undefined);
  assert.equal(nearMiss([]), undefined);
});

test('heads only grow on crowded cubes, and heads stay inside their cell', () => {
  assert.equal(headGrowth(5), 1);
  assert.ok(headGrowth(12) > 1 && headGrowth(21) > headGrowth(12));
  assert.ok(0.36 * headGrowth(30) < 0.45);
});
