import test from 'node:test';
import assert from 'node:assert/strict';
import { Effects, AMBIENT_COUNT, BURST_CAPACITY } from '../src/effects.ts';
import { Vector3 } from 'three';

test('effects pool is bounded and reduced motion clears all instances', () => {
  const fx = new Effects();
  fx.configure('garden', 'light', true);
  for (let i = 0; i < 30; i++) fx.release(new Vector3(1.5, 0, 0), new Vector3(0, 1, 0), new Vector3(1, 0, 0), '#ffbb88');
  fx.update(.02, true);
  const [dust, leaves, ambient] = fx.group.children;
  assert.ok(leaves.count > 0);
  assert.ok(dust.count + leaves.count <= BURST_CAPACITY);
  assert.equal(ambient.count, AMBIENT_COUNT);
  fx.update(.02, false);
  assert.equal(fx.group.visible, false);
  assert.ok(fx.group.children.every(m => m.count === 0));
  fx.update(.02, true);
  assert.equal(ambient.count, AMBIENT_COUNT);
  assert.equal(leaves.count, 0);
  fx.configure('paper', 'light', false);
  assert.ok(fx.group.children.every(m => m.count === 0));
});
