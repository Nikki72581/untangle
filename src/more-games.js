/* Quiet pointers to the sibling games and the Cozy Hill Games home page.
 *
 * - A small picture of another game sits at the start of the progress row.
 *   Tapping it pauses the game and opens More Games; Back returns to play.
 * - Now and then the card shown after a finished level has a short line under
 *   its button, linking to another game. Never during play, never for a new
 *   player's first few levels, and never when a level is lost.
 * - The menu and More Games each end with a link to the home page.
 *
 * The games, names, pictures and links come from the More Games list in
 * index.html. None of this runs inside the Cozy Hill app, which has its own
 * home screen. This file and more-games.css are the same in all five games:
 * change one, copy it to the others.
 */
(() => {
  'use strict';
  if (window.COZY_GAME) return; // the Cozy Hill app

  // ---------- Tuning ----------
  const LINES = ['Bored? Try', 'Fancy a change? Try', 'Something different? Try'];
  const FROM_LEVEL = 5;          // levels finished before the first suggestion
  const DAY = 86400000;
  const REST_DAYS = 1;           // suggest at most once in this many days
  const CLOSED_REST_DAYS = 14;   // after the player closes it with the x
  const VISITED_REST_DAYS = 7;   // after the player follows one

  const HOME = 'https://cozyhillgames.com/';

  const $ = (id) => document.getElementById(id);
  const row = document.querySelector('.progress');
  const menu = $('menu'), done = $('done'), card = $('doneCard'), pane = $('menuGames');
  const games = [...document.querySelectorAll('#menuGames a.game-link')].map((a) => ({
    href: a.href,
    name: a.querySelector('b').textContent,
    icon: a.querySelector('img').getAttribute('src'),
  }));
  if (!row || !menu || !done || !card || !pane || !games.length) return;

  // Each game has its own web address, so these don't clash between games.
  const read = (k) => { try { return Number(localStorage.getItem('moreGames.' + k)) || 0; } catch { return 0; } };
  const write = (k, v) => { try { localStorage.setItem('moreGames.' + k, String(v)); } catch { /* private mode */ } };

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mg-button';
  button.title = 'Our other games';
  button.setAttribute('aria-label', 'Try our other games');
  const picture = document.createElement('img');
  picture.alt = '';
  button.append(picture);

  const note = document.createElement('div');
  note.className = 'mg-note';
  note.hidden = true;
  const line = document.createElement('a');
  line.className = 'mg-line';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mg-close';
  close.setAttribute('aria-label', 'Close this suggestion');
  close.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  note.append(line, close);
  row.prepend(button);
  card.append(note);

  // A different game each visit, and again each time a level is finished.
  let turn = read('turn');
  function pick() {
    const game = games[turn % games.length];
    picture.src = game.icon;
    line.href = game.href;
    const b = document.createElement('b');
    b.textContent = game.name;
    line.replaceChildren(LINES[turn % LINES.length] + ' ', b);
    turn += 1;
    write('turn', turn % (games.length * LINES.length));
  }
  pick();

  const shown = (el) => !el.hidden;
  const rest = (days) => write('restUntil', Date.now() + days * DAY);

  // Each time the card opens. Games set data-tier on it only for a finished level.
  function suggest() {
    note.hidden = true;
    if (!card.dataset.tier) return;
    const finished = read('finished') + 1;
    write('finished', finished);
    pick();
    if (finished < FROM_LEVEL || Date.now() < read('restUntil')) return;
    rest(REST_DAYS);
    note.hidden = false;
  }
  let open = shown(done);
  new MutationObserver(() => {
    if (shown(done) === open) return;
    open = !open;
    if (open) suggest();
  }).observe(done, { attributes: true, attributeFilter: ['hidden'] });

  // Back goes straight to the game when More Games was opened from here.
  let fromGame = false;
  function visit() {
    rest(VISITED_REST_DAYS);
    ($('menuBtn') || $('pauseBtn')).click();
    $('mGames').click();
    fromGame = true;
  }
  button.addEventListener('click', visit);
  line.addEventListener('click', () => rest(VISITED_REST_DAYS));
  close.addEventListener('click', () => { rest(CLOSED_REST_DAYS); note.hidden = true; card.querySelector('button').focus({ preventScroll: true }); });
  $('mGames').addEventListener('click', () => { fromGame = false; });
  pane.querySelector('[data-back]').addEventListener('click', () => {
    if (!fromGame) return;
    fromGame = false;
    setTimeout(() => { const resume = $('mContinue'); if (shown(menu) && !resume.disabled) resume.click(); });
  });

  // ---------- The way home ----------
  const home = document.createElement('a');
  home.className = 'mg-home';
  home.href = HOME;
  home.innerHTML = '<svg viewBox="0 0 512 512" width="26" height="26" aria-hidden="true"><rect width="512" height="512" fill="#f1c08d"/><circle cx="256" cy="292" r="128" fill="#fbecd3"/><path d="M0 330C100 280 190 282 256 300 330 320 430 300 512 270V512H0Z" fill="#7eaea3"/><path d="M0 400C120 352 260 350 512 392V512H0Z" fill="#2f5d52"/><path d="M203 305V258l53-42 53 42v47z" fill="#2f3b37" stroke="#2f3b37" stroke-width="6" stroke-linejoin="round"/><rect x="244" y="263" width="24" height="24" rx="3" fill="#f6c06f"/></svg><span>Cozy Hill Games</span>';
  $('menuMain').append(home);
  pane.querySelector('[data-back]').before(home.cloneNode(true)); // and in More Games, as small phones have to scroll the menu
})();
