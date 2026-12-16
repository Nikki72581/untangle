import assert from 'node:assert/strict';
import test from 'node:test';
import { dayName, nextDailyTime } from '../src/daily.ts';

test('a date in words never shifts to another day', () => {
  assert.equal(dayName('2026-12-15'), 'Tuesday, December 15');
  assert.equal(dayName('2026-12-15', true), 'Dec 15');
  assert.equal(dayName('2027-01-01'), 'Friday, January 1');
});

test("the next daily's time is on the player's clock, also when clocks change", () => {
  const at = (iso, zone) => nextDailyTime(new Date(iso), zone).replace(' ', ' ');
  assert.equal(at('2026-12-15T21:00:00Z', 'America/New_York'), '7:00 PM');
  assert.equal(at('2026-07-15T21:00:00Z', 'America/New_York'), '8:00 PM');
  assert.equal(at('2026-12-15T21:00:00Z', 'Asia/Kolkata'), '5:30 AM');
  assert.equal(at('2026-11-01T01:00:00Z', 'America/New_York'), '7:00 PM');
});
