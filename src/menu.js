/* The menu screen, the same file in all five games: change one, copy it to the others. Its styles are in menu.css.
 *
 * The menu has no picture of its own. While it's open the puzzle itself moves up into the space above the title
 * (.menu-hero), and it settles back into place when play starts. The other panes (Settings, How to play...) hide it.
 *
 * <html data-menu> says what's open: "main", "pane", or nothing during play.
 * <section id="stage" data-art="0.85"> says how much of the stage's shorter side the puzzle fills. data-art="1 0.6"
 * gives width and height separately, for a puzzle that isn't square, as shares of the stage's own width and height.
 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), root = document.documentElement;
  const menu = $('menu'), main = $('menuMain'), stage = $('stage'), card = $('card') || menu.parentElement;
  const hero = main.querySelector('.menu-hero');

  // Where something sits in the card, whatever is moving or animating it just now.
  function box(el) {
    let x = 0, y = 0;
    for (let e = el; e && e !== card; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }
  function place() {
    if (root.dataset.menu !== 'main') { stage.style.transform = ''; return; }
    const s = box(stage), to = box(hero), art = (stage.dataset.art || '0.85').split(' ').map(Number);
    const w = art.length > 1 ? s.w * art[0] : Math.min(s.w, s.h) * art[0], h = art.length > 1 ? s.h * art[1] : w;
    if (!s.w || !s.h || !to.h) return;
    const k = Math.min(1, to.w / w, to.h / h);
    const x = to.x + to.w / 2 - (s.x + s.w / 2), y = to.y - main.scrollTop + to.h / 2 - (s.y + s.h / 2);
    stage.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(4)})`;
  }
  function sync() {
    const now = menu.hidden ? '' : main.hidden ? 'pane' : 'main';
    if (now) root.dataset.menu = now; else delete root.dataset.menu;
    place();
  }
  const seen = new MutationObserver(sync);
  for (const el of [menu, main]) seen.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const sized = new ResizeObserver(place);
  for (const el of [stage, hero]) sized.observe(el);
  main.addEventListener('scroll', place, { passive: true });
  sync();
  // The puzzle is already in its place when the game opens. After that it glides.
  setTimeout(() => { root.dataset.menuMoves = ''; }, 400);
})();
