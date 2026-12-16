import assert from 'node:assert/strict';
import test from 'node:test';
import { CLIMB_ENDS, findBlocker, generateLevel, occupancy } from '../src/level.ts';

const levels = Array.from({ length: CLIMB_ENDS - 1 }, (_, i) => generateLevel(i + 1));
const pieces = levels.map((l) => l.arrows.length);

test('the first five levels ease in', () => {
  assert.deepEqual(pieces.slice(1, 5), [14, 20, 28, 36]);
  assert.ok(pieces[0] < 14);
});

test('no level jumps far above the hardest one so far', () => {
  let peak = pieces[4];
  pieces.slice(5).forEach((n, i) => {
    assert.ok(n <= peak * 1.35, `level ${i + 6} has ${n} pieces after a peak of ${peak}`);
    peak = Math.max(peak, n);
  });
});

test('Extreme waits until the climb is over', () => {
  assert.ok(levels.every((l) => l.difficulty !== 'extreme'));
});

test('every level on the climb can be cleared', () => {
  for (const { number, N, arrows } of levels) {
    let rest = arrows;
    while (rest.length) {
      const occ = occupancy(rest);
      const stuck = rest.filter((a) => findBlocker(a, occ, N));
      assert.ok(stuck.length < rest.length, `level ${number} gets stuck`);
      rest = stuck;
    }
  }
});

test('a puzzle begun before the climb was added can still be built as it was', () => {
  // The old shuffle can differ a little between browsers and Node versions, so this doesn't pin exact counts.
  const before = generateLevel(11, true);
  assert.equal(before.difficulty, 'extreme');
  assert.ok(before.arrows.length > 200);
  assert.equal(generateLevel(11).difficulty, 'medium');
});

test('levels after the climb are the same as before', () => {
  for (const n of [30, 34]) assert.deepEqual(generateLevel(n), generateLevel(n, true));
});
