// UTC calendar dates keep the daily puzzle identical across time zones.
const DAY_MS = 86_400_000;

export function dailyDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function dayOffset(date: string, offset: number): string {
  return dailyDate(new Date(Date.parse(date + 'T00:00:00Z') + offset * DAY_MS));
}

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && dailyDate(new Date(ms)) === value;
}

/** A daily puzzle's date in words: "Tuesday, December 15", or "Dec 15" where space is short. */
export function dayName(date: string, short = false): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', short ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** When the next daily arrives (midnight UTC), on the player's own clock: "7:00 PM". */
export function nextDailyTime(now = new Date(), timeZone?: string): string {
  return new Date(Date.parse(dayOffset(dailyDate(now), 1) + 'T00:00:00Z')).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).replace(/\s/g, '\u00a0');
}

export function completedDates(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(validDate))].sort() : [];
}

/**
 * Which date Daily should open on. Normally today, but a puzzle begun yesterday
 * and not finished stays open: midnight UTC falls in the evening in the Americas.
 * `begun` says whether a date has an unfinished attempt worth keeping.
 */
export function dailyToOpen(today: string, completed: ReadonlySet<string>, begun: (date: string) => boolean): string {
  const yesterday = dayOffset(today, -1);
  return !completed.has(yesterday) && begun(yesterday) ? yesterday : today;
}

export function dailyStats(value: unknown, today = dailyDate()) {
  const dates = completedDates(value).filter((date) => date <= today);
  const done = new Set(dates);
  let longest = 0;
  let run = 0;
  let previous: string | undefined;
  for (const date of dates) {
    run = previous && dayOffset(previous, 1) === date ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  let current = 0;
  let cursor = done.has(today) ? today : dayOffset(today, -1);
  while (done.has(cursor)) {
    current++;
    cursor = dayOffset(cursor, -1);
  }
  const calendar = Array.from({ length: 14 }, (_, i) => {
    const date = dayOffset(today, i - 13);
    return { date, complete: done.has(date), today: date === today };
  });
  return { total: dates.length, current, longest, calendar, todayComplete: done.has(today) };
}
