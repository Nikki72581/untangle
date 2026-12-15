/* A quiet pointer to the sibling games, on the game screen itself.
 *
 * A small picture of another game sits at the start of the progress row. Now
 * and then, as a new level begins, it slides open with a short line. It only
 * ever covers the progress bar, never the board, and tucks itself away again.
 * Tapping either one pauses the game and opens More Games; Back returns to play.
 *
 * The games, names and pictures come from the More Games list in index.html.
 * This file and more-games.css are the same in all five games: change one,
 * copy it to the others.
 */
(() => {
  'use strict';

  // ---------- Tuning ----------
  const LINES = ['Bored? Try', 'Fancy a change? Try', 'Something different? Try'];
  const WAIT_MS = 1400;          // after a new level begins, before it slides open
  const OPEN_MS = 8000;          // how long it stays open
  const DAY = 86400000;
  const REST_DAYS = 1;           // open by itself at most once in this many days
  const CLOSED_REST_DAYS = 14;   // after the player closes it with the x
  const VISITED_REST_DAYS = 7;   // after the player taps it

  const $ = (id) => document.getElementById(id);
  const row = document.querySelector('.progress');
  const menu = $('menu'), done = $('done'), pane = $('menuGames');
  const games = [...document.querySelectorAll('#menuGames a.game-link')].map((a) => ({
    name: a.querySelector('b').textContent,
    icon: a.querySelector('img').getAttribute('src'),
  }));
  if (!row || !menu || !done || !pane || !games.length) return;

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
  const line = document.createElement('button');
  line.type = 'button';
  line.className = 'mg-line';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mg-close';
  close.setAttribute('aria-label', 'Close this suggestion');
  close.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  note.append(line, close);
  row.prepend(button);
  row.append(note);

  // A different game each visit, and again each time a level is finished.
  let turn = read('turn');
  function pick() {
    const game = games[turn % games.length];
    picture.src = game.icon;
    const b = document.createElement('b');
    b.textContent = game.name;
    line.replaceChildren(LINES[turn % LINES.length] + ' ', b);
    turn += 1;
    write('turn', turn % (games.length * LINES.length));
  }
  pick();

  const shown = (el) => el && !el.hidden;
  const busy = () => document.hidden || shown(menu) || shown(done) || shown($('guide')) || shown($('coach'));

  let timer = 0;
  function tuck() {
    clearTimeout(timer);
    note.hidden = true;
  }
  const rest = (days) => write('restUntil', Date.now() + days * DAY);
  function open() {
    if (busy() || Date.now() < read('restUntil')) return;
    rest(REST_DAYS);
    note.hidden = false;
    timer = setTimeout(tuck, OPEN_MS);
  }

  // Slide open only after a finished level's card has been closed.
  let finished = shown(done);
  new MutationObserver(() => {
    if (shown(done)) { finished = true; tuck(); return; }
    if (!finished) return;
    finished = false;
    pick();
    clearTimeout(timer);
    timer = setTimeout(open, WAIT_MS);
  }).observe(done, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { if (shown(menu)) tuck(); }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });

  // Back goes straight to the game when More Games was opened from here.
  let fromGame = false;
  function visit() {
    rest(VISITED_REST_DAYS);
    tuck();
    ($('menuBtn') || $('pauseBtn')).click();
    $('mGames').click();
    fromGame = true;
  }
  button.addEventListener('click', visit);
  line.addEventListener('click', visit);
  close.addEventListener('click', () => { rest(CLOSED_REST_DAYS); tuck(); });
  $('mGames').addEventListener('click', () => { fromGame = false; });
  pane.querySelector('[data-back]').addEventListener('click', () => {
    if (!fromGame) return;
    fromGame = false;
    setTimeout(() => { const resume = $('mContinue'); if (shown(menu) && !resume.disabled) resume.click(); });
  });
})();
