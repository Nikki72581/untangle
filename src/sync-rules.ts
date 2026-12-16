/**
 * What of Untangle's progress goes into a player's account, and how two copies
 * of it are combined. account.js does the rest (signing in, sending, fetching).
 *
 * The further progress wins, run by run, along with its own unfinished puzzle
 * and banked extras. At the same level the run touched most recently wins. A
 * New Game is remembered with its time, so an older, further copy can't bring
 * the old run straight back. Settings (theme, sound, text size, mode) are left
 * out: they stay on each device.
 */
export type Keys = Record<string, string>;
/** When a run last changed, and when it was last started over. `seen` is a short form of it, to notice changes. */
export interface RunTimes { at: number; reset: number; level: number; seen: string }
export interface Progress { v: 1; keys: Keys; runs: Record<string, RunTimes> }

const DAILY_DONE = 'untangle.daily.v1.completed';
const DAILY_SAVE = 'untangle.daily.v1.save.';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIERS = ['easy', 'medium', 'hard', 'expert', 'extreme'];

interface Run { level: string; save: string; rewards?: string }
export const RUNS: Record<string, Run> = {
  challenge: { level: 'untangle.level', save: 'untangle.save', rewards: 'untangle.rewards.v1.challenge' },
  zen: { level: 'untangle.zen.level', save: 'untangle.zen.save' },
  ...Object.fromEntries(TIERS.map((t) => [`practice.${t}`, { level: `untangle.practice.v1.${t}.level`, save: `untangle.practice.v1.${t}.save`, rewards: `untangle.rewards.v1.practice.${t}` }])),
};
const runKeys = (r: Run) => [r.level, r.save, r.rewards].filter((k): k is string => !!k);

function parse(v: string | undefined): Record<string, unknown> | null {
  try { const o = JSON.parse(v ?? 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
}
const whole = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);
export const levelOf = (v: string | undefined) => whole(Number(v));
const dates = (v: string | undefined): string[] => {
  try { const l = JSON.parse(v ?? '[]'); return Array.isArray(l) ? l.filter((d) => typeof d === 'string' && DATE.test(d)) : []; } catch { return []; }
};

/** A saved puzzle without what changes by just looking at it, or '' when no move has been made. */
export function essence(save: string | undefined): string {
  const s = parse(save);
  if (!s) return '';
  const { at, cam, up, fit, ...rest } = s;
  void at; void cam; void up; void fit;
  const list = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const begun = list(rest.removed) || list(rest.history) || rest.hinted === true || whole(rest.undosLeft) < (whole(rest.maxUndos) || 3);
  return begun ? JSON.stringify(rest) : '';
}
const seenOf = (keys: Keys, r: Run) => {
  const text = [levelOf(keys[r.level]) || 1, essence(keys[r.save]), r.rewards ? keys[r.rewards] ?? '' : ''].join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}.${h.toString(36)}`;
};

/** The part of this device's storage that belongs in an account. */
export function collect(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): Keys {
  const keys: Keys = {};
  for (const r of Object.values(RUNS)) for (const k of runKeys(r)) { const v = storage.getItem(k); if (v !== null) keys[k] = v; }
  const done = storage.getItem(DAILY_DONE);
  if (done !== null) keys[DAILY_DONE] = done;
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(DAILY_SAVE) && DATE.test(k.slice(DAILY_SAVE.length))) keys[k] = storage.getItem(k)!;
  }
  return keys;
}

/** This device's progress with its times: compared with the times noted last time, what changed was touched now. */
export function track(keys: Keys, before: Record<string, RunTimes> | null, now: number): Progress {
  const runs: Progress['runs'] = {};
  for (const [name, r] of Object.entries(RUNS)) {
    const level = levelOf(keys[r.level]) || 1, seen = seenOf(keys, r), was = before?.[name];
    if (!was) {
      // The first time: an unfinished puzzle knows when it was last played. An untouched run never counts as recent.
      if (keys[r.level] === undefined && keys[r.save] === undefined) continue;
      const begun = essence(keys[r.save]) !== '';
      runs[name] = { at: begun ? Math.min(now, whole(parse(keys[r.save])?.at)) : 0, reset: 0, level, seen };
    } else if (was.seen === seen) runs[name] = was;
    else runs[name] = { at: now, reset: level < was.level ? now : was.reset, level, seen }; // levels only go down with New Game
  }
  return { v: 1, keys, runs };
}

/** The account's copy, as it came over the network: anything unexpected is dropped. */
export function clean(value: unknown, now: number): Progress | null {
  const p = value as Partial<Progress> | null;
  if (!p || p.v !== 1 || !p.keys || typeof p.keys !== 'object') return null;
  const known = new Set(Object.values(RUNS).flatMap(runKeys).concat(DAILY_DONE));
  const keys: Keys = {};
  for (const [k, v] of Object.entries(p.keys)) if (typeof v === 'string' && (known.has(k) || (k.startsWith(DAILY_SAVE) && DATE.test(k.slice(DAILY_SAVE.length))))) keys[k] = v;
  const runs: Progress['runs'] = {};
  for (const [name, r] of Object.entries(RUNS)) {
    if (keys[r.level] === undefined && keys[r.save] === undefined) continue;
    const t = (p.runs as Progress['runs'] | undefined)?.[name];
    // A device whose clock runs ahead can't win for longer than that.
    runs[name] = { at: Math.min(now, whole(t?.at)), reset: Math.min(now, whole(t?.reset)), level: levelOf(keys[r.level]) || 1, seen: seenOf(keys, r) };
  }
  return { v: 1, keys, runs };
}

/** Both copies combined. The order makes no difference. */
export function merge(a: Progress, b: Progress, today: string): Progress {
  const keys: Keys = {}, runs: Progress['runs'] = {};
  for (const [name, r] of Object.entries(RUNS)) {
    const x = a.runs[name], y = b.runs[name];
    if (!x && !y) continue;
    const order = !x ? -1 : !y ? 1 : x.reset - y.reset || x.level - y.level || x.at - y.at || (x.seen < y.seen ? -1 : x.seen > y.seen ? 1 : 0);
    const win = order >= 0 ? a : b, other = order >= 0 ? b : a;
    for (const k of runKeys(r)) if (win.keys[k] !== undefined) keys[k] = win.keys[k];
    if (r.rewards) { // the best run of perfects is a record, so it's kept whichever side wins
      const mine = parse(keys[r.rewards]), best = whole(parse(other.keys[r.rewards])?.bestStreak);
      if (best > whole(mine?.bestStreak)) keys[r.rewards] = JSON.stringify({ bonusHearts: 0, bonusUndos: 0, streak: 0, ...mine, bestStreak: best });
    }
    runs[name] = { ...win.runs[name], seen: seenOf(keys, r) };
  }
  const done = [...new Set([...dates(a.keys[DAILY_DONE]), ...dates(b.keys[DAILY_DONE])])].sort();
  if (done.length) keys[DAILY_DONE] = JSON.stringify(done);
  // Unfinished dailies: today's, and yesterday's, which can still be finished.
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);
  for (const k of new Set([...Object.keys(a.keys), ...Object.keys(b.keys)])) {
    if (!k.startsWith(DAILY_SAVE)) continue;
    const day = k.slice(DAILY_SAVE.length);
    if (day < yesterday || done.includes(day)) continue;
    const [p, q] = [a.keys[k], b.keys[k]];
    const score = (s: string | undefined) => (s === undefined ? -1 : essence(s) ? 1 + whole(parse(s)?.at) : 0);
    keys[k] = score(p) > score(q) || (score(p) === score(q) && (p ?? '') >= (q ?? '')) ? p! : q!;
  }
  return { v: 1, keys, runs };
}

/** Whether two copies hold the same progress, whatever the camera angle or the time of saving. */
export function same(a: Progress, b: Progress): boolean {
  const short = (p: Progress) => JSON.stringify([
    Object.keys(RUNS).map((n) => (p.runs[n] ? [p.runs[n].seen, p.runs[n].reset] : 0)),
    dates(p.keys[DAILY_DONE]).sort(),
    Object.keys(p.keys).filter((k) => k.startsWith(DAILY_SAVE) && essence(p.keys[k])).sort().map((k) => [k, essence(p.keys[k])]),
  ]);
  return short(a) === short(b);
}

/** Put combined progress on this device. */
export function apply(storage: Storage, p: Progress) {
  for (const k of Object.keys(collect(storage))) if (p.keys[k] === undefined) storage.removeItem(k);
  for (const [k, v] of Object.entries(p.keys)) if (storage.getItem(k) !== v) storage.setItem(k, v);
}

export const NOTHING: Progress = { v: 1, keys: {}, runs: {} };
