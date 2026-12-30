/* Where the web versions stop, and how players get to the app.
 *
 * On the web the numbered levels stop after level 20, like the free part of the
 * Cozy Hill app: 20 levels of Challenge, Zen and Journey, and Easy practice.
 * The daily puzzle is always free. The limit never applies to
 *   - players in the EU or mainland China, where the app isn't offered
 *   - players who were already past level 20 in this game when the limit began
 *   - anyone whose country can't be checked (offline, or an error)
 * Players already past level 20 see a short line about the app on a finished
 * level's card instead: at most once a day, and never again once they close it.
 *
 * The country: vercel.json answers /app-region.json with { "app": true } or
 * { "app": false }, using the country Vercel works out for each request. The
 * page never learns the country, and nothing is sent or stored elsewhere.
 * sw.js leaves that address alone, so the answer is never an old one.
 *
 * A game asks CozyWeb.gate(level, mode, tier) as play is about to start, in the
 * same places it asks the app's window.Cozy. Loaded before the game, so it can
 * see how far the player had got before this visit.
 *
 * To look at it on a preview or on this computer (never on the live sites),
 * add ?limit=stop, ?limit=note or ?limit=off to the address.
 *
 * This file and web-limit.css are the same in all five games: change one, copy
 * it to the others. Not used inside the Cozy Hill app.
 */
(() => {
  'use strict';
  if (window.COZY_GAME) return; // the Cozy Hill app has its own rules
  const FREE_LEVELS = 20;
  const DAY = 86400000;
  const STORES = {
    apple: ['App Store', 'https://apps.apple.com/app/id6848231515'],
    google: ['Google Play', 'https://play.google.com/store/apps/details?id=com.cozyhillgames.app'],
  };
  const game = document.currentScript.dataset.game;

  // ---------- What's saved ----------
  const raw = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const save = (k, v) => { try { localStorage.setItem('webLimit.' + k, v); } catch { /* private mode */ } };
  const saved = (k) => raw('webLimit.' + k);
  const value = (k) => { try { return JSON.parse(raw(`${game}.${k}`)); } catch { return null; } };
  const num = (k) => { const n = Number(value(k)); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

  // The furthest level reached in any numbered run. `best` counts levels finished.
  const reached = {
    untangle: () => Math.max(num('level'), num('zen.level')),
    spheresweeper: () => Math.max(num('challenge.v1.level'), num('zen.v1.level')),
    pour: () => Math.max(num('level'), num('zen.v1.level'), num('best') + 1),
    kindred: () => Math.max(num('level'), num('zen.v1.level'), num('best') + 1, num('zen.v1.best') + 1),
    // Scenes count from 0.
    sandfall: () => {
      const done = value('completed');
      return Math.max(num('scene'), num('unlocked'), ...(Array.isArray(done) ? done.map((d) => (Number(d) || 0) + 1) : [])) + 1;
    },
  }[game];

  // Finishing level 20 saves "level 21", so reaching 21 only counts on the first
  // visit with the limit. Further than that is only possible without the limit.
  const furthest = reached();
  if (saved('past') === null) save('past', furthest > FREE_LEVELS ? '1' : '0');
  const past = saved('past') === '1' || furthest > FREE_LEVELS + 1;
  if (past) save('past', '1');

  // ---------- Trying it out ----------
  const testing = /^(localhost|127\.0\.0\.1)$|-git-[a-z0-9-]+\.vercel\.app$/.test(location.hostname);
  const trial = testing ? new URLSearchParams(location.search).get('limit') : null;

  // ---------- Is the app offered here? ----------
  let offered = saved('app'); // 'yes', 'no', or null: not known yet
  if (location.protocol.startsWith('http')) {
    fetch('/app-region.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => { if (a && typeof a.app === 'boolean') { offered = a.app ? 'yes' : 'no'; save('app', offered); } })
      .catch(() => { /* offline: keep what we knew */ });
  }

  // ---------- The two shops ----------
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const shops = apple ? ['apple'] : /Android/.test(ua) ? ['google'] : ['apple', 'google'];
  const link = (id, className) => {
    const a = document.createElement('a');
    [a.textContent, a.href] = STORES[id];
    a.className = className;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };

  // ---------- The stop ----------
  let card = null;
  function build() {
    card = document.createElement('dialog');
    card.className = 'wl-card';
    card.setAttribute('aria-labelledby', 'wlTitle');
    card.innerHTML = '<h2 id="wlTitle"></h2><p id="wlText"></p><div class="wl-shops"></div>' +
      '<p class="wl-small">The app is a fresh start: your progress here can’t move over yet. Its first 20 levels of every game are free, and one purchase opens the rest.</p>' +
      '<p class="wl-small">Still free here: the daily puzzle and Easy practice.</p>' +
      '<button type="button" class="wl-back">Back to the menu</button><p class="wl-marks"></p>';
    card.querySelector('.wl-marks').textContent = shops.map((id) => (id === 'apple'
      ? 'Apple, the Apple logo and App Store are trademarks of Apple Inc.' : 'Google Play and the Google Play logo are trademarks of Google LLC.')).join(' ');
    card.querySelector('.wl-shops').append(...shops.map((id) => {
      const a = link(id, 'wl-shop'), badge = document.createElement('img');
      // The shops' own badges. Don't recolor, crop or redraw them.
      [badge.src, badge.width] = id === 'apple' ? ['/badges/app-store.svg', 132] : ['/badges/google-play.png', 148];
      badge.height = 44;
      badge.alt = (id === 'apple' ? 'Download on the ' : 'Get it on ') + a.textContent;
      a.replaceChildren(badge);
      return a;
    }));
    card.querySelector('.wl-back').addEventListener('click', () => card.close());
    card.addEventListener('keydown', (e) => e.stopPropagation()); // the game's own keys stay out of it
    document.body.append(card);
  }
  function stop(mode) {
    if (!card) build();
    const practice = mode === 'practice';
    card.querySelector('h2').textContent = practice ? 'More practice in the app' : 'Keep going in the app';
    card.querySelector('#wlText').textContent = practice
      ? 'On the web, practice comes in Easy. The harder ones are in the Cozy Hill Games app.'
      : `You’ve finished all ${FREE_LEVELS} levels on the web. There are many more in the Cozy Hill Games app.`;
    // Wait behind the menu, so nothing is being played underneath.
    const menu = document.getElementById('menu');
    if (menu.hidden) (document.getElementById('menuBtn') || document.getElementById('pauseBtn')).click();
    if (!card.open) card.showModal();
  }

  window.CozyWeb = {
    // Can this be played on the web? Levels count from 1.
    canPlay(level, mode = 'challenge', tier = '') {
      if (mode === 'daily') return true;
      if (trial !== 'stop' && (trial || past || offered !== 'yes')) return true;
      if (mode === 'practice') return tier === 'easy';
      return trial !== 'stop' && !(Number(level) > FREE_LEVELS);
    },
    // As play is about to start: true to go ahead, or false after pointing to the app.
    gate(level, mode = 'challenge', tier = '') {
      if (CozyWeb.canPlay(level, mode, tier)) return true;
      stop(mode);
      return false;
    },
  };

  // ---------- The line for players already past level 20 ----------
  function setUpNote() {
    const done = document.getElementById('done'), finished = document.getElementById('doneCard');
    if (!done || !finished) return;
    const note = document.createElement('div');
    note.className = 'wl-note';
    note.hidden = true;
    const text = document.createElement('p');
    text.append('Cozy Hill is now an app: ', ...shops.flatMap((id, i) => (i ? [' or ', link(id, '')] : [link(id, '')])), '. ');
    const small = document.createElement('small');
    small.textContent = 'You can keep playing here. Progress doesn’t move over yet.';
    text.append(small);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'wl-close';
    close.setAttribute('aria-label', 'Close this note about the app');
    close.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    close.addEventListener('click', () => {
      save('noteClosed', '1');
      note.hidden = true;
      finished.querySelector('button').focus({ preventScroll: true });
    });
    note.append(text, close);
    finished.append(note);

    const wanted = () => {
      if (!finished.dataset.tier) return false; // only for a finished level
      if (trial) return trial === 'note';
      return past && offered === 'yes' && saved('noteClosed') !== '1' && Date.now() - (Number(saved('noteSeen')) || 0) > DAY;
    };
    let open = !done.hidden;
    new MutationObserver(() => {
      if (!done.hidden === open) return;
      open = !open;
      if (!open) return;
      note.hidden = !wanted();
      if (!note.hidden) save('noteSeen', String(Date.now()));
    }).observe(done, { attributes: true, attributeFilter: ['hidden'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setUpNote); else setUpNote();
})();
