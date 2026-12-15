import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { module: { exports: {} }, TextEncoder, TextDecoder, btoa, atob };
vm.runInNewContext(fs.readFileSync(new URL('../public/move-home.js', import.meta.url), 'utf8'), ctx);
const { collect, pack, unpack, merge, fingerprint, hasProgress } = ctx.module.exports;

const storage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i],
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    all: () => Object.fromEntries(m),
  };
};
const trip = (from, to = {}) => { const s = storage(to); merge(s, unpack(pack(collect(storage(from))))); return s.all(); };
const SAVE = '{"removed":[1,2],"note":"é ✓"}';

test('a new visitor gets everything exactly as it was', () => {
  const old = { 'untangle.level': '23', 'untangle.save': SAVE, 'untangle.rewards.v1.challenge': '{"streak":2}', 'untangle.theme': 'dark',
    'untangle.practice.v1.hard.level': '4', 'untangle.practice.v1.hard.save': SAVE, 'untangle.daily.v1.completed': '["2026-12-14"]', 'untangle.daily.v1.save.2026-12-15': SAVE };
  assert.deepEqual(trip({ ...old, 'other.site': 'x', 'untangle.move.last': 'x' }), old);
});
test('further progress always wins, along with its own save', () => {
  assert.deepEqual(trip({ 'untangle.level': '5', 'untangle.save': 'old' }, { 'untangle.level': '9', 'untangle.save': 'new' }), { 'untangle.level': '9', 'untangle.save': 'new' });
  assert.deepEqual(trip({ 'untangle.level': '12' }, { 'untangle.level': '9', 'untangle.save': 'for level 9' }), { 'untangle.level': '12' });
});
test('finished dailies are combined and settings already chosen here stay', () => {
  assert.deepEqual(trip({ 'untangle.daily.v1.completed': '["2026-12-13","2026-12-14"]', 'untangle.theme': 'dark' }, { 'untangle.daily.v1.completed': '["2026-12-14","2026-12-15"]', 'untangle.theme': 'light' }),
    { 'untangle.daily.v1.completed': '["2026-12-13","2026-12-14","2026-12-15"]', 'untangle.theme': 'light' });
});
test('damaged or foreign links are ignored', () => {
  for (const bad of ['', '%%%', 'abc', btoa('{"v":2}')]) assert.equal(unpack(bad), null);
  assert.deepEqual({ ...unpack(btoa(JSON.stringify({ v: 1, data: { 'evil.key': 'x', 'untangle.level': 5 } }))) }, {});
  assert.deepEqual(trip({ 'untangle.level': 'banana' }, { 'untangle.level': '3' }), { 'untangle.level': '3' });
});
test('only real progress changes the fingerprint and the message', () => {
  assert.equal(fingerprint({ 'untangle.level': '3', 'untangle.save': 'a' }), fingerprint({ 'untangle.level': '3', 'untangle.save': 'b' }));
  assert.notEqual(fingerprint({ 'untangle.level': '3' }), fingerprint({ 'untangle.level': '4' }));
  assert.equal(hasProgress({ 'untangle.level': '1', 'untangle.save': '{"removed":[]}' }), false);
  assert.equal(hasProgress({ 'untangle.level': '1', 'untangle.save': '{"removed":[4]}' }), true);
});
