/* Optional accounts: the same progress on a new phone or a second device.
 *
 * Nobody needs one and nothing ever asks. There is one quiet button in
 * Settings; the email box appears only after it's pressed. Signed out, this
 * file sends nothing anywhere.
 *
 * Signing in is an email address and the code sent to it. Supabase keeps the
 * accounts and the progress (cozy-hill-games/accounts/setup.sql). Every game
 * still saves on the device first and plays the same with no connection; this
 * only sends a copy along and brings the other device's copy in.
 *
 * A game takes part by setting window.COZY_SYNC before this runs:
 *   game          its name in the database
 *   rules         collect, track, clean, merge, same, apply, NOTHING
 *   idle()        true when no puzzle is being played, so progress can change
 *   reload()      read the progress again after it has changed
 *
 * For now it's hidden: ?account=on in the address shows it in that browser,
 * ?account=off hides it again. It never runs inside the Cozy Hill app.
 */
(function (root) {
  'use strict';

  // Both are meant to be public. What a player can reach is decided by the
  // database's own rules, and the secret key must never be put in a game.
  var URL_ = 'https://hpfolcidsdibazhiuqje.supabase.co';
  var KEY = 'sb_publishable_dhu6LDXr-pj2juut2TD78A_Mth3b_C0';
  var SESSION = 'cozy.account.session', META = 'cozy.account.sync', PREVIEW = 'cozy.account.preview', BACKUP = 'cozy.account.backup';

  function Problem(kind, message) { var e = new Error(message || kind); e.kind = kind; return e; }

  // ---------- Talking to Supabase ----------
  function createClient(o) {
    var storage = o.storage, fetch_ = o.fetch, now = o.now || Date.now;
    var read = function () { try { return JSON.parse(storage.getItem(SESSION)); } catch (e) { return null; } };
    function keep(t) {
      storage.setItem(SESSION, JSON.stringify({
        access: t.access_token, refresh: t.refresh_token, until: now() + (Number(t.expires_in) || 3600) * 1000, email: t.user.email, id: t.user.id,
      }));
      return read();
    }
    function call(path, method, body, token, more) {
      var headers = { apikey: KEY, 'Content-Type': 'application/json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      Object.keys(more || {}).forEach(function (k) { headers[k] = more[k]; });
      return fetch_(URL_ + path, { method: method, headers: headers, body: body === undefined ? undefined : JSON.stringify(body) })
        .catch(function () { throw Problem('offline'); })
        .then(function (res) {
          return res.text().then(function (text) {
            var data = null;
            try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
            if (res.ok) return data;
            var said = (data && (data.msg || data.message || data.error_description || data.error)) || '';
            throw Problem(res.status === 429 ? 'wait' : res.status === 401 ? 'signed-out' : res.status >= 500 ? 'offline' : 'refused', said);
          });
        });
    }
    // One tab at a time, since each refresh code works once.
    var alone = function (work) { return root.navigator && navigator.locks ? navigator.locks.request(SESSION, work) : work(); };
    /** A working token, renewed when it's about to run out. */
    function token() {
      var s = read();
      if (!s) return Promise.reject(Problem('signed-out'));
      if (s.until - now() > 60000) return Promise.resolve(s.access);
      return alone(function () {
        var fresh = read(); // another tab may have renewed it while this one waited
        if (!fresh) throw Problem('signed-out');
        if (fresh.until - now() > 60000) return fresh.access;
        return call('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: fresh.refresh }).then(function (t) { return keep(t).access; }, function (e) {
          if (e.kind === 'offline' || e.kind === 'wait') throw e;
          storage.removeItem(SESSION);
          throw Problem('signed-out');
        });
      });
    }
    var rest = function (path, method, body) { return token().then(function (t) { return call('/rest/v1' + path, method, body, t, { Prefer: 'return=representation' }); }); };
    return {
      session: read,
      sendCode: function (email) { return call('/auth/v1/otp', 'POST', { email: email, create_user: true }); },
      signIn: function (email, code) { return call('/auth/v1/verify', 'POST', { type: 'email', email: email, token: code }).then(keep); },
      signOut: function () {
        var s = read();
        storage.removeItem(SESSION);
        return s ? call('/auth/v1/logout?scope=local', 'POST', undefined, s.access).catch(function () { /* signed out here either way */ }) : Promise.resolve();
      },
      deleteAccount: function () { return rest('/rpc/delete_account', 'POST', {}).then(function () { storage.removeItem(SESSION); }); },
      load: function (game) { return rest('/saves?select=data,version&game=eq.' + game, 'GET').then(function (rows) { return rows[0] || null; }); },
      /** Saves over version `was`, or adds the first copy. False if another device got there first. */
      save: function (game, data, was) {
        if (was) return rest('/saves?game=eq.' + game + '&version=eq.' + was, 'PATCH', { data: data, version: was + 1 }).then(function (rows) { return rows.length > 0; });
        return rest('/saves', 'POST', { user_id: read().id, game: game, data: data }).then(function () { return true; }, function (e) {
          if (/duplicate/i.test(e.message)) return false;
          throw e;
        });
      },
    };
  }

  // ---------- Keeping the two copies alike ----------
  function createSync(o) {
    var client = o.client, storage = o.storage, game = o.game, rules = o.rules, now = o.now || Date.now;
    var name = META + '.' + game;
    var meta = function () { try { return JSON.parse(storage.getItem(name)) || {}; } catch (e) { return {}; } };
    var note = function (m) { storage.setItem(name, JSON.stringify(m)); };
    var busy = null, again = false;

    function once(tries) {
      var s = client.session();
      if (!s) return Promise.reject(Problem('signed-out'));
      return client.load(game).then(function (row) {
        var m = meta(), time = now();
        // Progress synced to somebody else's account stays with that account.
        var stranger = m.who && m.who !== s.id;
        var here = rules.collect(storage);
        var local = stranger ? rules.NOTHING : rules.track(here, m.runs, time);
        var remote = row && rules.clean(row.data, time);
        if (row && !remote) throw Problem('refused', 'This game needs an update'); // saved by a newer version
        var both = remote ? rules.merge(local, remote, new Date(time).toISOString().slice(0, 10)) : local;
        var sent = remote && rules.same(both, remote) ? Promise.resolve(true) : client.save(game, both, row && row.version);
        return sent.then(function (ok) {
          if (!ok) { if (tries > 0) return once(tries - 1); throw Problem('offline'); }
          // Played on while this was under way: leave it, the next round picks it up.
          if (JSON.stringify(rules.collect(storage)) !== JSON.stringify(here)) { again = true; return; }
          if (!stranger && rules.same(both, local)) { note({ who: s.id, runs: both.runs, synced: time }); return; }
          if (!o.idle()) { if (!stranger) note({ who: s.id, runs: local.runs, synced: time }); return; } // brought in when the menu opens
          if (stranger) storage.setItem(BACKUP + '.' + game, JSON.stringify(here));
          rules.apply(storage, both);
          note({ who: s.id, runs: both.runs, synced: time });
          o.reload();
        });
      });
    }
    return {
      /** One round at a time. A call during a round asks for one more after it. */
      run: function () {
        if (busy) { again = true; return busy; }
        again = false;
        busy = once(3).then(function () { busy = null; }, function (e) { busy = null; throw e; });
        return busy.then(function () { if (again) { again = false; return this_.run(); } });
      },
      syncedAt: function () { return meta().synced || 0; },
      /** After an account is deleted, what's on this device belongs to no account. */
      forget: function () { storage.removeItem(name); },
    };
  }
  // (named so run() can call itself)
  var this_;
  var makeSync = function (o) { this_ = createSync(o); return this_; };

  // Outside a page, for the tests. (Not module.exports: a bundler would supply one in the game too.)
  if (!root.document) { root.CozyAccount = { createClient: createClient, createSync: makeSync }; return; }

  // ---------- In the game ----------
  var asked = new URLSearchParams(location.search).get('account');
  var store;
  try {
    store = localStorage;
    if (asked === 'on') store.setItem(PREVIEW, '1');
    if (asked === 'off') store.removeItem(PREVIEW);
    if (store.getItem(PREVIEW) !== '1') return;
  } catch (e) { return; } // no storage, so nothing to keep
  var part = root.COZY_SYNC, pane = document.getElementById('menuSettings');
  if (root.COZY_GAME || !part || !pane) return;

  var client = createClient({ storage: store, fetch: function (u, i) { return fetch(u, i); } });
  var sync = makeSync({ client: client, storage: store, game: part.game, rules: part.rules, idle: part.idle, reload: part.reload });

  var WORDS = {
    offline: "Couldn't connect. Your progress is safe on this device.",
    wait: 'Too many tries for now. Wait a minute, then try again.',
    'signed-out': 'You were signed out. Sign in again to keep syncing.',
    refused: "That didn't work. Please try again.",
  };
  var box = document.createElement('section');
  box.className = 'account';
  box.setAttribute('aria-labelledby', 'accountTitle');
  var view = 'closed', email = '', message = '', working = false;
  var inside = false; // the keyboard was in here before a redraw

  function el(tag, props, children) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (children || []).forEach(function (c) { n.append(c); });
    return n;
  }
  var button = function (text, act, kind) { return el('button', { type: 'button', className: 'menu-btn ' + (kind || ''), textContent: text, disabled: working, onclick: act }); };
  var note = function (text) { return el('p', { className: 'setting-note', textContent: text }); };
  function show(next, say) { view = next; message = say || ''; draw(true); }

  function when(t) {
    if (!t) return 'Not synced yet.';
    var m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'Synced just now.' : m < 60 ? 'Synced ' + m + (m === 1 ? ' minute ago.' : ' minutes ago.') : 'Last synced ' + new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.';
  }
  function act(work, done) {
    working = true; message = ''; draw();
    return work().then(function () { working = false; done(); }, function (e) {
      working = false;
      message = e.said || WORDS[e.kind] || WORDS.refused;
      if (e.kind === 'signed-out') view = 'email';
      draw(true);
    });
  }
  function form(label, props, go, text) {
    var input = el('input', props), id = 'accountInput';
    input.id = id;
    var f = el('form', { noValidate: true }, [el('label', { htmlFor: id, textContent: label }), input, el('button', { type: 'submit', className: 'menu-btn primary', textContent: text, disabled: working })]);
    f.addEventListener('submit', function (e) { e.preventDefault(); if (!working) go(input.value.trim()); });
    return f;
  }
  function draw(focus) {
    var s = client.session(), parts = [el('h3', { className: 'setting-group', id: 'accountTitle', textContent: 'Changing devices' })];
    if (s && view !== 'delete') view = 'in';
    if (!s && (view === 'in' || view === 'delete')) view = 'closed';
    if (view === 'closed') parts.push(
      note('Getting a new phone, or playing in two places? You can bring your progress along. Otherwise there’s nothing to do: it’s already saved on this device.'),
      button('Move or share my progress', function () { show('email'); }));
    if (view === 'email') parts.push(
      note('Enter your email and we’ll send a code. Do the same on your other device. We use your email only for this.'),
      form('Email', { type: 'email', name: 'email', autocomplete: 'email', inputMode: 'email', value: email }, function (v) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { message = 'Check the email address.'; email = v; draw(true); return; }
        email = v;
        act(function () { return client.sendCode(email); }, function () { show('code'); });
      }, working ? 'Sending…' : 'Send me a code'),
      button('Not now', function () { show('closed'); }, 'quiet'));
    if (view === 'code') parts.push(
      note('We sent a code to ' + email + '. It can take a minute to arrive.'),
      form('Code', { type: 'text', name: 'code', autocomplete: 'one-time-code', inputMode: 'numeric', maxLength: 12 }, function (v) {
        var code = v.replace(/\D/g, '');
        if (code.length < 6) { message = 'Enter the whole code from the email.'; draw(true); return; }
        act(function () {
          return client.signIn(email, code).catch(function (e) { if (e.kind === 'refused' || e.kind === 'signed-out') { e.kind = 'refused'; e.said = 'That code didn’t work. Check it, or ask for a new one.'; } throw e; });
        }, function () { show('in'); go(); });
      }, working ? 'Checking…' : 'Continue'),
      button('Use a different email or get a new code', function () { show('email'); }, 'quiet'));
    if (view === 'in') parts.push(
      note('Signed in as ' + s.email + '. ' + (working ? 'Syncing…' : when(sync.syncedAt()))),
      note('On your other device, open this same screen and sign in with the same email.'),
      button('Sync now', function () { go(); }),
      button('Sign out', function () { act(client.signOut, function () { show('closed', 'Signed out. Your progress is still on this device.'); }); }, 'quiet'),
      button('Delete my account', function () { show('delete'); }, 'quiet'));
    if (view === 'delete') parts.push(
      note('This deletes your email address and the copy of your progress for every Cozy Hill game. What’s on this device stays here. It can’t be undone.'),
      button('Keep my account', function () { show('in'); }, 'primary'),
      button('Delete my account', function () { act(client.deleteAccount, function () { sync.forget(); show('closed', 'Your account is deleted. Your progress is still on this device.'); }); }));
    var said = el('p', { className: 'account-message', role: 'status', textContent: message });
    parts.splice(parts.findIndex(function (n) { return n.tagName === 'FORM' || n.tagName === 'BUTTON'; }), 0, said); // above the box, where it's seen on a phone
    inside = inside || box.contains(document.activeElement);
    box.replaceChildren.apply(box, parts);
    if (focus && inside) { inside = false; var f = box.querySelector('input') || box.querySelector('.menu-btn'); if (f) f.focus({ preventScroll: true }); }
  }
  /** Quietly, unless the player asked. */
  function go(quiet) {
    if (!client.session()) return Promise.resolve();
    if (quiet) return sync.run().then(function () { if (view === 'in') draw(); }, function () { if (!client.session()) draw(); });
    return act(sync.run, function () { draw(true); });
  }
  pane.querySelector('.menu-btn.back').before(box);
  draw();

  // In step when the game opens, the menu opens, a level is finished and the game is put away.
  var menu = document.getElementById('menu'), done = document.getElementById('done');
  var watch = new MutationObserver(function (list) { if (list.some(function (m) { return !m.target.hidden; })) go(true); });
  [menu, done].forEach(function (n) { if (n) watch.observe(n, { attributes: true, attributeFilter: ['hidden'] }); });
  document.addEventListener('visibilitychange', function () { setTimeout(function () { go(true); }, 0); }); // after the game's own save
  addEventListener('online', function () { go(true); });
  go(true);
})(typeof window === 'undefined' ? globalThis : window);
