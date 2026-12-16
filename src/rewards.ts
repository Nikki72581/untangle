/**
 * Rewards for clean play in Challenge and Practice.
 *
 * - A level cleared without a single blocked tap is "perfect" and banks one
 *   bonus heart for the next level. Unused bonus hearts carry over, up to
 *   MAX_BONUS_HEARTS, so a player can start a level with up to 5 hearts.
 * - Bonus hearts are spent first: whatever is left above the base hearts at
 *   the end of a level stays in the bank.
 * - Every STREAK_FOR_UNDO perfect levels in a row also grants one extra undo
 *   for the next level.
 * - Running out of hearts empties the bank and resets the streak.
 *
 * Daily stays out of this so the shared puzzle is the same for everyone, and
 * Zen has no hearts to win.
 */
export const BASE_HEARTS = 3;
export const BASE_UNDOS = 3;
export const MAX_BONUS_HEARTS = 2;
export const MAX_BONUS_UNDOS = 1;
export const STREAK_FOR_UNDO = 3;

export interface RunRewards {
  /** Bonus hearts banked for the next level. */
  bonusHearts: number;
  /** Bonus undos banked for the next level. */
  bonusUndos: number;
  /** Perfect levels in a row. */
  streak: number;
  bestStreak: number;
}

export const EMPTY_REWARDS: RunRewards = { bonusHearts: 0, bonusUndos: 0, streak: 0, bestStreak: 0 };

const count = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0;

/** Read stored rewards, falling back to empty for anything missing or odd. */
export function parseRewards(value: unknown): RunRewards {
  if (!value || typeof value !== 'object') return { ...EMPTY_REWARDS };
  const v = value as Record<string, unknown>;
  const streak = count(v.streak);
  return {
    bonusHearts: count(v.bonusHearts, MAX_BONUS_HEARTS),
    bonusUndos: count(v.bonusUndos, MAX_BONUS_UNDOS),
    streak,
    bestStreak: Math.max(streak, count(v.bestStreak)),
  };
}

export interface LevelResult {
  next: RunRewards;
  perfect: boolean;
  /** A bonus heart was added to the bank (false when perfect but the bank was full). */
  earnedHeart: boolean;
  /** This clear hit a streak milestone and banked an extra undo. */
  earnedUndo: boolean;
}

/** Work out the bank for the next level after clearing one. */
export function finishLevel(r: RunRewards, heartsLeft: number, clean: boolean): LevelResult {
  const kept = Math.max(0, heartsLeft - BASE_HEARTS);
  const bonusHearts = Math.min(MAX_BONUS_HEARTS, kept + (clean ? 1 : 0));
  const streak = clean ? r.streak + 1 : 0;
  const earnedUndo = clean && streak % STREAK_FOR_UNDO === 0;
  return {
    next: {
      bonusHearts,
      bonusUndos: earnedUndo ? MAX_BONUS_UNDOS : 0,
      streak,
      bestStreak: Math.max(r.bestStreak, streak),
    },
    perfect: clean,
    earnedHeart: clean && bonusHearts > kept,
    earnedUndo,
  };
}

/** Running out of hearts empties the bank and ends the streak. */
export function failLevel(r: RunRewards): RunRewards {
  return { bonusHearts: 0, bonusUndos: 0, streak: 0, bestStreak: r.bestStreak };
}

/** One friendly sentence for the level-complete card. `hinted`: a hint is all that kept it from being perfect. */
export function rewardMessage(res: LevelResult, hinted = false): string {
  if (hinted) return 'Solved with a little help. Without a hint, it would have been perfect.';
  if (!res.perfect) {
    return res.next.bonusHearts > 0
      ? `${res.next.bonusHearts} bonus ${res.next.bonusHearts === 1 ? 'heart carries' : 'hearts carry'} over.`
      : 'Clear a level with no blocked taps and no hints to earn a bonus heart.';
  }
  const parts = [`Perfect! ${res.next.streak > 1 ? `${res.next.streak} in a row. ` : ''}`];
  parts.push(res.earnedHeart ? '+1 heart for the next level.' : 'Your bonus hearts are full.');
  if (res.earnedUndo) parts.push(' Streak bonus: +1 undo.');
  return parts.join('');
}
