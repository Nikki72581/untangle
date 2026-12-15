/* Moves Untangle players from the old address to the new one, progress included.
 *
 * Browsers keep saves separate for each web address, so a plain redirect would
 * leave everyone back at level 1. Instead, this runs before the game starts:
 *
 * - On the OLD address it checks that the new one can be reached, then goes
 *   there with the player's saves in the part of the link after "#". That part
 *   stays in the browser and is never sent to a server. If the new address
 *   can't be reached (no connection), the game simply opens here as before.
 * - On the NEW address it merges those saves in, tidies the link and shows a
 *   short note. Merging never replaces further progress with less.
 *
 * The old saves are left where they are, as a backup. Copies installed on a
 * home screen from the old address are left alone: an installed iPhone app
 * keeps its own storage, so moving it could lose progress.
 *
 * If you change this file, raise the ?v= number in index.html and public/sw.js.
 */
(function (root) {
  'use strict';

  var OLD_HOSTS = ['untangle-gules-three.vercel.app'];
  var NEW_HOME = 'https://untangle.cozyhillgames.com';
  var TAG = '#move=';
  var REACH_MS = 2500; // how long to wait for the new address to answer

  var LAST = 'untangle.move.last'; // the progress already brought over, so it's only merged once
  var KEY = /^untangle\.[A-Za-z0-9._-]+$/;
  var DAILY_DONE = 'untangle.daily.v1.completed';
  var DATE = /^\d{4}-\d{2}-\d{2}$/;

  // ---------- Packing the saves into a link ----------
  function collect(storage) {
    var data = {};
    for (var i = 0; i < storage.length; i++) {
      var k = storage.key(i);
      if (KEY.test(k) && k.indexOf('untangle.move.') !== 0) data[k] = storage.getItem(k);
    }
    return data;
  }
  function pack(data) {
    var bytes = new TextEncoder().encode(JSON.stringify({ v: 1, data: data }));
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unpack(text) {
    try {
      var s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      var parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || parsed.v !== 1 || !parsed.data || typeof parsed.data !== 'object') return null;
      var data = {};
      Object.keys(parsed.data).forEach(function (k) {
        if (KEY.test(k) && k.indexOf('untangle.move.') !== 0 && typeof parsed.data[k] === 'string') data[k] = parsed.data[k];
      });
      return data;
    } catch (e) { return null; }
  }

  // ---------- Merging ----------
  function levelOf(v) {
    var n = Number(v);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }
  function dates(v) {
    try {
      var list = JSON.parse(v);
      return Array.isArray(list) ? list.filter(function (d) { return typeof d === 'string' && DATE.test(d); }) : [];
    } catch (e) { return []; }
  }
  /** Each run's level key, with the saves that belong to that level. */
  function runOf(levelKey) {
    if (levelKey === 'untangle.level') return ['untangle.save', 'untangle.rewards.v1.challenge'];
    if (levelKey === 'untangle.zen.level') return ['untangle.zen.save'];
    var m = /^untangle\.practice\.v1\.([A-Za-z0-9_-]+)\.level$/.exec(levelKey);
    return m ? ['untangle.practice.v1.' + m[1] + '.save', 'untangle.rewards.v1.practice.' + m[1]] : null;
  }
  /** What makes one trip different from another: levels reached and dailies finished. */
  function fingerprint(data) {
    return Object.keys(data).filter(function (k) { return runOf(k) || k === DAILY_DONE; }).sort()
      .map(function (k) { return k + '=' + data[k]; }).join(';');
  }
  /** True when there's something worth mentioning: past level 1, moves made, or a finished daily. */
  function hasProgress(data) {
    return Object.keys(data).some(function (k) {
      if (runOf(k)) return levelOf(data[k]) > 1;
      if (k === DAILY_DONE) return dates(data[k]).length > 0;
      if (!/\.save(\.|$)/.test(k)) return false;
      try { return (JSON.parse(data[k]).removed || []).length > 0; } catch (e) { return false; }
    });
  }
  function merge(storage, data) {
    var handled = {};
    Object.keys(data).forEach(function (k) {
      var parts = runOf(k);
      if (!parts) return;
      handled[k] = true;
      parts.forEach(function (p) { handled[p] = true; });
      var theirs = levelOf(data[k]);
      var here = levelOf(storage.getItem(k));
      if (!theirs || theirs <= here) return; // already as far, or further, here
      storage.setItem(k, String(theirs));
      parts.forEach(function (p) {
        if (data[p] !== undefined) storage.setItem(p, data[p]);
        else storage.removeItem(p); // belonged to the lower level
      });
    });
    if (data[DAILY_DONE] !== undefined) {
      handled[DAILY_DONE] = true;
      var all = dates(storage.getItem(DAILY_DONE)).concat(dates(data[DAILY_DONE]));
      var unique = all.filter(function (d, i) { return all.indexOf(d) === i; }).sort();
      if (unique.length) storage.setItem(DAILY_DONE, JSON.stringify(unique));
    }
    // Settings and unfinished dailies: keep what's here, fill in what's missing.
    Object.keys(data).forEach(function (k) {
      if (!handled[k] && storage.getItem(k) === null) storage.setItem(k, data[k]);
    });
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { collect: collect, pack: pack, unpack: unpack, merge: merge, fingerprint: fingerprint, hasProgress: hasProgress };
    return;
  }
  if (root.COZY_GAME) return; // inside the Cozy Hill app there's nothing to move

  // ---------- Old address: take the player to the new one ----------
  function leave() {
    var installed = navigator.standalone === true || (root.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (installed) return;
    var html = document.documentElement;
    var show = function () { html.style.visibility = ''; root.UNTANGLE_MOVING = false; };
    root.UNTANGLE_MOVING = true;    // analytics waits, so a visit isn't counted at both addresses
    html.style.visibility = 'hidden'; // no flash of the game before it moves
    var gone = false;
    var timer = setTimeout(function () { gone = true; show(); }, REACH_MS);
    fetch(NEW_HOME + '/favicon.svg', { mode: 'no-cors', cache: 'no-store' }).then(function () {
      if (gone) return;
      clearTimeout(timer);
      var saves = '';
      try { saves = TAG + pack(collect(localStorage)); } catch (e) { saves = TAG + pack({}); }
      location.replace(NEW_HOME + '/' + location.search + saves);
      setTimeout(show, 4000); // in case the browser refuses to go
    }).catch(function () { clearTimeout(timer); show(); });
  }

  // ---------- New address: bring the saves in ----------
  function arrive() {
    var data = unpack(location.hash.slice(TAG.length));
    history.replaceState(null, '', location.pathname + location.search);
    if (!data) return;
    var first = true;
    try {
      var print = fingerprint(data);
      var last = localStorage.getItem(LAST);
      first = last === null;
      if (last !== print) {
        merge(localStorage, data);
        localStorage.setItem(LAST, print);
      }
    } catch (e) { return; /* storage blocked or full: nothing to bring in */ }
    if (first) document.addEventListener('DOMContentLoaded', function () { welcome(hasProgress(data)); });
  }
  function welcome(withProgress) {
    var note = document.createElement('div');
    note.className = 'moved-note';
    note.setAttribute('role', 'status');
    var text = document.createElement('p');
    var title = document.createElement('b');
    title.textContent = 'Untangle has a new home';
    text.append(title, (withProgress ? 'Your progress came with you. ' : '') + 'If you bookmarked the game, save this page instead.');
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = 'GOT IT';
    ok.addEventListener('click', function () { note.remove(); });
    note.append(text, ok);
    document.body.append(note);
  }

  if (OLD_HOSTS.indexOf(location.hostname) >= 0) leave();
  else if (location.hash.indexOf(TAG) === 0) arrive();
})(typeof window === 'undefined' ? globalThis : window);
