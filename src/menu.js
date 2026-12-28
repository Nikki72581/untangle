/* The menu screen, the same file in all five games: change one, copy it to the others. Its styles are in menu.css.
 *
 * The menu has no picture of its own. While it's open the puzzle itself moves up into the space above the title
 * (.menu-hero), and it settles back into place when play starts. The other panes (Settings, How to play...) hide it.
 *
 * <html data-menu> says what's open: "main", "pane", or nothing during play.
 * On <section id="stage">, one of these says what to show:
 *   data-art="0.85"           the middle of the stage: how much of its shorter side the puzzle fills
 *   data-focus="x y w h"      one part of the stage, in pixels. The game sets it each time it lays out its board.
 *                             With data-cut, the rest is hidden.
 *   data-art="none"           nothing: the game has its own picture inside .menu-hero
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
    if (root.dataset.menu !== 'main' || stage.dataset.art === 'none') { stage.style.transform = stage.style.clipPath = ''; return; }
    const s = box(stage), to = box(hero), side = Math.min(s.w, s.h) * (Number(stage.dataset.art) || 0.85);
    const [fx, fy, w, h] = stage.dataset.focus ? stage.dataset.focus.split(' ').map(Number) : [(s.w - side) / 2, (s.h - side) / 2, side, side];
    if (!s.w || !s.h || !to.h) return;
    const k = Math.min(1, to.w / w, to.h / h);
    // It scales around the stage's own middle, so first find how far the shown part is from there.
    const x = to.x + to.w / 2 - (s.x + s.w / 2) - (fx + w / 2 - s.w / 2) * k, y = to.y - main.scrollTop + to.h / 2 - (s.y + s.h / 2) - (fy + h / 2 - s.h / 2) * k;
    stage.style.clipPath = 'cut' in stage.dataset ? `inset(${fy}px ${s.w - fx - w}px ${s.h - fy - h}px ${fx}px)` : '';
    stage.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(4)})`;
  }
  function sync() {
    const now = menu.hidden ? '' : main.hidden ? 'pane' : 'main';
    if (now) root.dataset.menu = now; else delete root.dataset.menu;
    place();
  }
  const seen = new MutationObserver(sync);
  for (const el of [menu, main]) seen.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(place).observe(stage, { attributes: true, attributeFilter: ['data-focus'] });
  const sized = new ResizeObserver(place);
  for (const el of [stage, hero]) sized.observe(el);
  main.addEventListener('scroll', place, { passive: true });
  sync();
  // The puzzle is already in its place when the game opens. After that it glides.
  setTimeout(() => { root.dataset.menuMoves = ''; }, 400);
})();
