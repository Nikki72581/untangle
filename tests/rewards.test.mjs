import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_REWARDS, MAX_BONUS_HEARTS, failLevel, finishLevel, parseRewards, rewardMessage } from '../src/rewards.ts';

test('a perfect level banks one heart for the next level', () => {
  const res = finishLevel(EMPTY_REWARDS, 3, true);
  assert.equal(res.next.bonusHearts, 1);
  assert.equal(res.earnedHeart, true);
  assert.equal(res.next.streak, 1);
});

test('unused bonus hearts carry over and cap at the max', () => {
  let r = EMPTY_REWARDS;
  r = finishLevel(r, 3, true).next;           // 1 bonus
  r = finishLevel(r, 4, true).next;           // kept 1 + 1 = 2
  assert.equal(r.bonusHearts, 2);
  const full = finishLevel(r, 5, true);       // already full
  assert.equal(full.next.bonusHearts, MAX_BONUS_HEARTS);
  assert.equal(full.earnedHeart, false);
});

test('bonus hearts are spent first; a slip keeps what is left but resets the streak', () => {
  const r = { bonusHearts: 2, bonusUndos: 0, streak: 4, bestStreak: 4 };
  const res = finishLevel(r, 4, false);       // started with 5, lost one
  assert.equal(res.next.bonusHearts, 1);
  assert.equal(res.next.streak, 0);
  assert.equal(res.next.bestStreak, 4);
  assert.equal(finishLevel(r, 2, false).next.bonusHearts, 0);
});

test('every third perfect level in a row grants an undo for the next level only', () => {
  let r = EMPTY_REWARDS;
  const results = [];
  for (let i = 0; i < 4; i++) { const res = finishLevel(r, 3, true); results.push(res); r = res.next; }
  assert.deepEqual(results.map((x) => x.earnedUndo), [false, false, true, false]);
  assert.equal(results[2].next.bonusUndos, 1);
  assert.equal(results[3].next.bonusUndos, 0);
});

test('running out of hearts clears the bank but keeps the best streak', () => {
  assert.deepEqual(failLevel({ bonusHearts: 2, bonusUndos: 1, streak: 5, bestStreak: 7 }), { bonusHearts: 0, bonusUndos: 0, streak: 0, bestStreak: 7 });
});

test('stored rewards are validated', () => {
  assert.deepEqual(parseRewards(null), EMPTY_REWARDS);
  assert.deepEqual(parseRewards({ bonusHearts: 99, bonusUndos: -1, streak: 3, bestStreak: 1 }), { bonusHearts: 2, bonusUndos: 0, streak: 3, bestStreak: 3 });
  assert.deepEqual(parseRewards({ bonusHearts: '2', streak: 1.5 }), EMPTY_REWARDS);
});

test('messages', () => {
  assert.match(rewardMessage(finishLevel(EMPTY_REWARDS, 3, true)), /^Perfect! \+1 heart/);
  assert.match(rewardMessage(finishLevel({ ...EMPTY_REWARDS, streak: 2 }, 3, true)), /3 in a row.*\+1 undo/);
  assert.match(rewardMessage(finishLevel(EMPTY_REWARDS, 2, false)), /no blocked taps/);
});

test('a hint keeps a level from being perfect, and the card says so kindly', () => {
  const before = { ...EMPTY_REWARDS, bonusHearts: 1, streak: 2, bestStreak: 2 };
  const res = finishLevel(before, 4, false);
  assert.equal(res.perfect, false);
  assert.equal(res.next.streak, 0);
  assert.equal(res.next.bonusHearts, 1); // what was banked is kept
  assert.match(rewardMessage(res, true), /a little help/);
});
