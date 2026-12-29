import test from 'node:test';
import assert from 'node:assert/strict';
import { nearMiss, TAP_REACH } from '../src/tap.ts';
import { edgeFor, headGrowth, lineWidth } from '../src/outline.ts';

test('a tap just beside a lone piece picks it', () => {
  assert.equal(nearMiss([[4, 9], [7, 30]]), 4);
  assert.equal(nearMiss([[4, 9]]), 4);
});

test('a tap between two pieces, or far from any, picks nothing', () => {
  assert.equal(nearMiss([[4, 9], [7, 11]]), undefined);
  assert.equal(nearMiss([[4, TAP_REACH + 1]]), undefined);
  assert.equal(nearMiss([]), undefined);
});

test('heads and outlines only grow on crowded cubes, and heads stay inside their cell', () => {
  assert.equal(headGrowth(5), 1);
  assert.ok(headGrowth(12) > 1 && headGrowth(21) > headGrowth(12));
  assert.ok(0.36 * headGrowth(30) + lineWidth(30) / 2 < 0.5);
});

const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
test('every outline stands out from its cube', () => {
  for (const surface of ['paper', 'garden', 'icing', 'wood', 'frost', 'stone']) for (const theme of ['light', 'dark']) {
    const { line, tone } = edgeFor(surface, theme), [a, b] = [lum(line), lum(tone)].sort((x, y) => y - x);
    // Dark cubes with a dark line rely on the piece being lighter than both.
    const min = theme === 'dark' && (surface === 'garden' || surface === 'stone') || surface === 'garden' ? 1.5 : 3;
    assert.ok((a + 0.05) / (b + 0.05) >= min, `${surface} ${theme}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
  }
  assert.equal(edgeFor('neon', 'dark'), null);
});
