import test from 'node:test';
import assert from 'node:assert/strict';
import { isRepeat, markShows, parseMarks } from '../src/marks.ts';

test('a second tap blocked by the same piece is a repeat', () => {
  const marks = new Map([[3, 7]]);
  assert.equal(isRepeat(marks, 3, 7), true);
});

test('a different piece, or a new blocker for a marked piece, is a new mistake', () => {
  const marks = new Map([[3, 7]]);
  assert.equal(isRepeat(marks, 4, 7), false);
  assert.equal(isRepeat(marks, 3, 9), false);
});

test('a mark shows only while the piece and its blocker are both on the cube', () => {
  const marks = new Map([[3, 7]]);
  assert.equal(markShows(marks, 3, new Set()), true);
  assert.equal(markShows(marks, 3, new Set([7])), false);
  assert.equal(markShows(marks, 3, new Set([3])), false);
  assert.equal(markShows(marks, 5, new Set()), false);
});

test('saved marks parse, older saves have none, and bad data is rejected', () => {
  assert.deepEqual([...parseMarks([[1, 2], [4, 0]], 5)], [[1, 2], [4, 0]]);
  assert.equal(parseMarks(undefined, 5).size, 0);
  assert.equal(parseMarks([[1, 9]], 5), null);
  assert.equal(parseMarks([[2, 2]], 5), null);
  assert.equal(parseMarks('nope', 5), null);
});
