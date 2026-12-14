import test from 'node:test';
import assert from 'node:assert/strict';
import { CUES, HAPTICS } from '../src/feedback.ts';

test('sound and haptic cues stay brief and gentle', () => {
  for (const [name, notes] of Object.entries(CUES)) {
    assert.ok(notes.length > 0 && notes.length <= 4);
    for (const n of notes) {
      assert.ok(n.hz >= 100 && n.hz <= 1200);
      assert.ok(n.volume > 0 && n.volume <= .06);
      assert.ok(n.at + n.duration < .8);
      assert.ok(n.duration > .012);
    }
    const vibration = [HAPTICS[name]].flat();
    assert.ok(vibration.every(n => n >= 0 && n <= 45));
    assert.ok(vibration.reduce((a,b) => a+b,0) < 100);
  }
});
