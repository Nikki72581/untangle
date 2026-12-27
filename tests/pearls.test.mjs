import test from 'node:test';
import assert from 'node:assert/strict';
import { pearlLayout, PEARL_LIMIT } from '../src/pearls.ts';

test('sugar pearls are the same every time, few, and clear of the paths and grooves', () => {
  for (const N of [3, 6, 11, 18, 24]) {
    const pearls = pearlLayout(N);
    assert.deepEqual(pearls, pearlLayout(N));
    assert.ok(pearls.length > 10 && pearls.length <= PEARL_LIMIT, `${N}: ${pearls.length}`);
    for (const { position, radius } of pearls) {
      const a = [0, 1, 2].find(k => Math.abs(position[k]) >= N / 2);
      assert.notEqual(a, undefined);
      for (const k of [0, 1, 2]) if (k !== a) {
        const inCell = Math.abs(((position[k] + N / 2) % 1) - 0.5);
        assert.ok(inCell - radius > 0.2 && inCell + radius < 0.46);
      }
    }
  }
});
