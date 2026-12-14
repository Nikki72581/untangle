import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECE_SCALE, EXIT_START_SPEED, EXIT_ACCELERATION, advanceExit, exitOpacity } from '../src/piece-motion.ts';

test('visual scale and launch tuning', () => {
  assert.equal(PIECE_SCALE, 0.75);
  assert.ok(EXIT_START_SPEED > 4);
  assert.ok(EXIT_ACCELERATION > 16);
  for (const distance of [4, 8, 16, 30]) {
    const oldTime = (-4 + Math.sqrt(16 + 32 * distance)) / 16;
    const newTime = (-EXIT_START_SPEED + Math.sqrt(EXIT_START_SPEED ** 2 + 2 * EXIT_ACCELERATION * distance)) / EXIT_ACCELERATION;
    assert.ok(newTime < oldTime * 0.75);
  }
});

test('exit integration does not depend on refresh rate', () => {
  function travel(frames) {
    let state = { offset: 0, speed: EXIT_START_SPEED };
    for (let i = 0; i < frames; i++) state = advanceExit(state.offset, state.speed, 1 / frames);
    return state;
  }
  const a = travel(30), b = travel(120);
  assert.ok(Math.abs(a.offset - b.offset) < 1e-9);
  assert.ok(Math.abs(a.speed - b.speed) < 1e-9);
});

test('remain visible at the edge and fade smoothly to zero', () => {
  assert.equal(exitOpacity(3, 4, 12), 1);
  assert.equal(exitOpacity(6, 4, 12), 1);
  assert.ok(exitOpacity(9, 4, 12) > 0);
  assert.ok(exitOpacity(9, 4, 12) < 1);
  assert.equal(exitOpacity(12, 4, 12), 0);
  assert.equal(exitOpacity(14, 4, 12), 0);
});
