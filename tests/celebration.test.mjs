import test from 'node:test';
import assert from 'node:assert/strict';
import { Celebration, celebrationTier, LOOKS, PIECE_CAPACITY, TIERS } from '../src/celebration.ts';

test('celebration grows with perfect levels and streaks', () => {
  assert.equal(celebrationTier(false, 0), 'calm');
  assert.equal(celebrationTier(false, 5), 'calm');
  assert.equal(celebrationTier(true, 1), 'perfect');
  assert.equal(celebrationTier(true, 2), 'perfect');
  assert.equal(celebrationTier(true, 3), 'streak');
  const size = t => TIERS[t].pieces * TIERS[t].waves + TIERS[t].glints;
  assert.ok(size('calm') < size('perfect') && size('perfect') < size('streak'));
  assert.ok(TIERS.calm.breath < TIERS.perfect.breath && TIERS.perfect.breath < TIERS.streak.breath);
});

test('every cube surface has its own look in light and dark', () => {
  for (const id of ['paper', 'garden', 'wood', 'stone', 'frost', 'icing', 'neon']) {
    const look = LOOKS[id];
    assert.ok(look.shapes.length > 0);
    assert.equal(look.light.length, look.dark.length);
    assert.equal(look.ring.length, 2);
  }
});

test('celebration pool is bounded, settles and clears itself', () => {
  const c = new Celebration();
  c.play('streak', 'garden', 'dark', 3, ['#ff0000'], true);
  assert.ok(c.playing);
  assert.ok(c.pieceCount > 0 && c.pieceCount <= PIECE_CAPACITY);
  c.update(.3);
  assert.ok(c.scale > 1, 'the cube breathes out');
  assert.ok(c.group.children.some(m => m.count > 0));
  for (let i = 0; i < 400; i++) c.update(.02);
  assert.equal(c.playing, false);
  assert.equal(c.scale, 1);
  assert.ok(c.group.children.every(m => !m.isInstancedMesh || m.count === 0));
});

test('with ambient effects off only the ring and breath play', () => {
  const c = new Celebration();
  c.play('perfect', 'paper', 'light', 3, ['#ff0000'], false);
  assert.equal(c.pieceCount, 0);
  c.update(.4);
  assert.ok(c.scale > 1);
  assert.ok(c.group.children.some(m => !m.isInstancedMesh && m.visible));
});
