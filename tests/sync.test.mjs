import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as rules from '../src/sync-rules.ts';

const ctx = { Promise, JSON, Date, Error, Object, Number, String };
vm.runInNewContext(fs.readFileSync(new URL('../src/account.js', import.meta.url), 'utf8'), ctx);
const { createClient, createSync } = ctx.CozyAccount;

const storage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), all: () => Object.fromEntries(m) };
};
const NOW = Date.parse('2026-12-15T12:00:00Z'), TODAY = '2026-12-15';
const save = (level, removed, at = NOW) => JSON.stringify({ v: 1, set: 2, level, count: 50, removed, hearts: 3, undosLeft: 3, maxHearts: 3, maxUndos: 3, history: [], cam: [1, 2, 3], at });
const L = 'untangle.level', S = 'untangle.save', R = 'untangle.rewards.v1.challenge', D = 'untangle.daily.v1.completed';
const seen = (keys, now = NOW, before = null) => rules.track(keys, before, now);
/** Merged, and the same whichever way round. */
const both = (a, b) => { const x = rules.merge(a, b, TODAY); assert.deepEqual(rules.merge(b, a, TODAY), x); return x.keys; };

test('the further level wins, with its own puzzle and extras', () => {
  const far = { [L]: '12', [S]: save(12, [1, 2]), [R]: '{"bonusHearts":2,"bonusUndos":0,"streak":4,"bestStreak":4}' };
  const near = { [L]: '5', [S]: save(5, [1]), [R]: '{"bonusHearts":0,"bonusUndos":0,"streak":0,"bestStreak":9}' };
  const out = both(seen(far), seen(near));
  assert.equal(out[L], '12');
  assert.equal(out[S], far[S]);
  assert.deepEqual(JSON.parse(out[R]), { bonusHearts: 2, bonusUndos: 0, streak: 4, bestStreak: 9 });
});
test('at the same level the one played last wins, and an untouched one never does', () => {
  const older = seen({ [L]: '5', [S]: save(5, [1, 2, 3], NOW - 5000) }), newer = seen({ [L]: '5', [S]: save(5, [7], NOW - 10) });
  assert.equal(both(older, newer)[S], newer.keys[S]);
  const untouched = seen({ [L]: '5', [S]: save(5, [], NOW) });
  assert.equal(both(older, untouched)[S], older.keys[S]);
});
test('a new device starts from the account, not from its empty level 1', () => {
  const account = seen({ [L]: '1', [S]: save(1, [8], NOW - 9999) });
  assert.equal(both(account, seen({ [L]: '1', [S]: save(1, [], NOW) }))[S], account.keys[S]);
});
test('New Game is not undone by an older, further copy', () => {
  const before = seen({ [L]: '30' }), fresh = seen({ [L]: '1' }, NOW + 1000, before.runs);
  assert.equal(fresh.runs.challenge.reset, NOW + 1000);
  assert.equal(both(before, fresh)[L], '1');
  const on = seen({ [L]: '3' }, NOW + 2000, fresh.runs);
  assert.equal(both(before, on)[L], '3');
  assert.equal(both(seen({ [L]: '4' }, NOW + 3000, fresh.runs), on)[L], '4');
});
test('each mode and tier is kept apart, and dailies are combined', () => {
  const P = 'untangle.practice.v1.hard.level';
  const out = both(seen({ 'untangle.zen.level': '9', [L]: '2', [D]: '["2026-12-13"]' }), seen({ [P]: '6', [L]: '3', [D]: '["2026-12-14","2026-12-13","bad"]' }));
  assert.deepEqual(out, { [L]: '3', 'untangle.zen.level': '9', [P]: '6', [D]: '["2026-12-13","2026-12-14"]' });
});
test('unfinished dailies: the one played last, not finished or old ones', () => {
  const k = (d) => `untangle.daily.v1.save.${d}`, now = save(1, [1], NOW), then = save(1, [2], NOW - 999);
  const out = both(seen({ [k(TODAY)]: then, [k('2026-12-14')]: now, [k('2026-12-01')]: now }), seen({ [k(TODAY)]: now, [D]: '["2026-12-14"]' }));
  assert.deepEqual(out, { [D]: '["2026-12-14"]', [k(TODAY)]: now });
});
test('settings never leave the device, and looking around is not a change', () => {
  assert.deepEqual(rules.collect(storage({ 'untangle.theme': 'dark', 'untangle.sound': 'on', 'untangle.mode': 'zen', [L]: '4', 'cozy.account.session': 'x' })), { [L]: '4' });
  const a = seen({ [L]: '4', [S]: save(4, [1], NOW) }), b = seen({ [L]: '4', [S]: save(4, [1], NOW + 5000).replace('[1,2,3]', '[9,9,9]') }, NOW + 5000, a.runs);
  assert.ok(rules.same(a, b));
  assert.equal(b.runs.challenge.at, a.runs.challenge.at);
});
test('a damaged or foreign copy is cut down to what belongs', () => {
  assert.equal(rules.clean(null, NOW), null);
  assert.equal(rules.clean({ v: 2, keys: {} }, NOW), null);
  const c = rules.clean({ v: 1, keys: { [L]: '7', 'untangle.theme': 'dark', evil: 'x', [S]: 5 }, runs: { challenge: { at: 9e15, reset: 'no' } } }, NOW);
  assert.deepEqual(c.keys, { [L]: '7' });
  assert.deepEqual([c.runs.challenge.at, c.runs.challenge.reset], [NOW, 0]);
});

// ---------- Two devices and one account ----------
function server() {
  const rows = new Map(), log = [];
  const reply = (status, body) => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)) });
  const s = { rows, log, down: false, refreshes: 0, between: null };
  s.fetch = async (url, { method, headers, body }) => {
    if (s.down) throw new TypeError('network');
    const u = new URL(url), b = body ? JSON.parse(body) : null, who = headers.Authorization?.replace(/^Bearer t-/, '').split('#')[0];
    log.push(`${method} ${u.pathname}`);
    const session = (id) => ({ access_token: `t-${id}#${++s.refreshes}`, refresh_token: `r-${id}`, expires_in: 3600, user: { id, email: `${id}@x.com` } });
    if (u.pathname === '/auth/v1/verify') return b.token === '123456' ? reply(200, session(b.email.split('@')[0])) : reply(403, { msg: 'Token has expired or is invalid' });
    if (u.pathname === '/auth/v1/token') return /^r-/.test(b.refresh_token) ? reply(200, session(b.refresh_token.slice(2))) : reply(400, { msg: 'Invalid Refresh Token' });
    if (u.pathname !== '/rest/v1/saves') return reply(204);
    if (!who) return reply(401, {});
    const row = rows.get(who);
    if (method === 'GET') return reply(200, row ? [structuredClone(row)] : []);
    if (s.between) { const f = s.between; s.between = null; f(rows); }
    const cur = rows.get(who);
    if (method === 'POST') { if (cur) return reply(409, { message: 'duplicate key value' }); rows.set(who, { data: b.data, version: 1 }); return reply(201, [{}]); }
    if (!cur || `eq.${cur.version}` !== u.searchParams.get('version')) return reply(200, []);
    rows.set(who, { data: b.data, version: b.version });
    return reply(200, [{}]);
  };
  return s;
}
function device(srv, init, clock) {
  const st = storage(init), d = { st, playing: false, reloads: 0 };
  d.client = createClient({ storage: st, fetch: srv.fetch, now: () => clock.now });
  d.sync = createSync({ client: d.client, storage: st, game: 'untangle', rules, now: () => clock.now, idle: () => !d.playing, reload: () => { d.reloads++; } });
  d.in = async (who = 'ann') => { await d.client.signIn(`${who}@x.com`, '123456'); await d.sync.run(); };
  return d;
}

test('progress reaches a second device and comes back', async () => {
  const clock = { now: NOW }, srv = server(), phone = device(srv, { [L]: '8', [S]: save(8, [1]) }, clock), tablet = device(srv, { [L]: '1', 'untangle.theme': 'dark' }, clock);
  await phone.in(); await tablet.in();
  assert.equal(tablet.st.getItem(L), '8');
  assert.equal(tablet.st.getItem(S), save(8, [1]));
  assert.equal(tablet.st.getItem('untangle.theme'), 'dark');
  assert.equal(tablet.reloads, 1);
  clock.now += 1000; tablet.st.setItem(L, '9'); tablet.st.removeItem(S);
  await tablet.sync.run(); await phone.sync.run();
  assert.deepEqual([phone.st.getItem(L), phone.st.getItem(S)], ['9', null]);
  const writes = srv.log.length; await phone.sync.run(); // nothing new: only a look
  assert.deepEqual(srv.log.slice(writes), ['GET /rest/v1/saves']);
});
test('New Game on one device reaches the other', async () => {
  const clock = { now: NOW }, srv = server(), a = device(srv, { [L]: '20' }, clock), b = device(srv, {}, clock);
  await a.in(); await b.in();
  clock.now += 1000; b.st.setItem(L, '1'); await b.sync.run(); await a.sync.run();
  assert.equal(a.st.getItem(L), '1');
});
test('nothing changes under a puzzle being played', async () => {
  const clock = { now: NOW }, srv = server(), a = device(srv, { [L]: '20' }, clock), b = device(srv, { [L]: '3', [S]: save(3, [1]) }, clock);
  await a.in(); b.playing = true; await b.in();
  assert.equal(b.st.getItem(L), '3');
  b.playing = false; await b.sync.run();
  assert.equal(b.st.getItem(L), '20');
});
test('two devices saving at once lose nothing', async () => {
  const clock = { now: NOW }, srv = server(), a = device(srv, { [L]: '6' }, clock);
  await a.in(); clock.now += 1000; a.st.setItem(L, '7');
  srv.between = (rows) => { const r = rows.get('ann'); rows.set('ann', { version: r.version + 1, data: { ...r.data, keys: { ...r.data.keys, 'untangle.zen.level': '4' } } }); };
  await a.sync.run();
  assert.deepEqual([a.st.getItem(L), a.st.getItem('untangle.zen.level')], ['7', '4']);
  assert.equal(srv.rows.get('ann').data.keys[L], '7');
});
test('with no connection nothing is lost and nobody is signed out', async () => {
  const clock = { now: NOW }, srv = server(), a = device(srv, { [L]: '6' }, clock);
  await a.in(); srv.down = true; clock.now += 7200_000; a.st.setItem(L, '7');
  await assert.rejects(a.sync.run(), { kind: 'offline' });
  assert.equal(a.st.getItem(L), '7'); assert.ok(a.client.session());
  srv.down = false; await a.sync.run(); // the old token ran out meanwhile, so it's renewed
  assert.equal(srv.rows.get('ann').data.keys[L], '7');
});
test('a wrong code signs nobody in, and a dead session signs out', async () => {
  const clock = { now: NOW }, a = device(server(), {}, clock);
  await assert.rejects(a.client.signIn('ann@x.com', '000000'), { kind: 'refused' });
  assert.equal(a.client.session(), null);
  await a.in(); a.st.setItem('cozy.account.session', JSON.stringify({ ...a.client.session(), refresh: 'gone', until: 0 }));
  await assert.rejects(a.sync.run(), { kind: 'signed-out' });
  assert.equal(a.client.session(), null);
});
test("a second person on a shared device doesn't get the first one's progress", async () => {
  const clock = { now: NOW }, srv = server(), shared = device(srv, { [L]: '20' }, clock);
  await shared.in('ann'); await shared.client.signOut(); await shared.in('bob');
  assert.equal(shared.st.getItem(L), null);
  assert.equal(srv.rows.get('ann').data.keys[L], '20');
  await shared.client.signOut(); await shared.in('ann');
  assert.equal(shared.st.getItem(L), '20');
});
