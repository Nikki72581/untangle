import test from 'node:test';
import assert from 'node:assert/strict';
import { CUES, HAPTICS, IOS_TICKS, iosTickSupported } from '../src/feedback.ts';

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

test('iPhone tick fallback is detected only on iOS 18 or later', () => {
  const iphone = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v.split('_')[0]}.0 Mobile/15E148 Safari/604.1`;
  assert.equal(iosTickSupported(iphone('18_1'), 5), true);
  assert.equal(iosTickSupported(iphone('26_0'), 5), true);
  assert.equal(iosTickSupported(iphone('17_5'), 5), false);
  // Chrome on iPhone uses Safari's engine and reports the iOS version too.
  assert.equal(iosTickSupported('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1', 5), true);
  // iPadOS reports a Mac; only a touch screen tells them apart.
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
  assert.equal(iosTickSupported(mac, 5), true);
  assert.equal(iosTickSupported(mac, 0), false);
  assert.equal(iosTickSupported('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', 5), false);
  for (const ticks of Object.values(IOS_TICKS)) assert.ok(ticks >= 1 && ticks <= 3);
});
