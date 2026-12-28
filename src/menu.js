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

/* Signs drawn over the pictures in How to play: dark with a pale edge, so they show on every theme. Each picture is
 * 300 by 250, whatever its real size, and `HowSign.on(canvas)` gives a drawing context that is set up for that. */
window.HowSign = (() => {
  'use strict';
  const INK = '#23282d', PALE = '#fffdf8', TAU = Math.PI * 2;
  function twice(c, draw, width) {
    c.save();
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = PALE; c.lineWidth = width + 5; draw();
    c.strokeStyle = INK; c.lineWidth = width; draw();
    c.restore();
  }
  const disc = (c, x, y, r) => {
    c.fillStyle = INK; c.strokeStyle = PALE; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke();
  };
  const head = (c, x, y, a, s = 14) => {
    c.beginPath(); c.moveTo(x - s * Math.cos(a - 0.62), y - s * Math.sin(a - 0.62)); c.lineTo(x, y); c.lineTo(x - s * Math.cos(a + 0.62), y - s * Math.sin(a + 0.62)); c.stroke();
  };
  return {
    on(canvas) {
      const c = canvas.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(canvas.width / 300, 0, 0, canvas.height / 250, 0, 0);
      return c;
    },
    /** A double-headed arrow curving under something that can be turned. */
    turn(c, y = 155) {
      const a = Math.PI * 0.16, rx = 120, ry = 75;
      twice(c, () => {
        c.beginPath(); c.ellipse(150, y, rx, ry, 0, Math.PI - a, a, true); c.stroke();
        for (const s of [-1, 1]) {
          const px = 150 + s * rx * Math.cos(a), py = y + ry * Math.sin(a);
          c.beginPath(); c.moveTo(px - s * 15, py - 3); c.lineTo(px, py); c.lineTo(px + s, py + 16); c.stroke();
        }
      }, 6);
    },
    /** Where to tap: a fingertip's ring. */
    touch(c, x, y) {
      c.save(); c.fillStyle = 'rgba(255,253,248,.55)'; c.beginPath(); c.arc(x, y, 17, 0, TAU); c.fill(); c.restore();
      twice(c, () => { c.beginPath(); c.arc(x, y, 17, 0, TAU); c.stroke(); }, 4);
    },
    /** An arrow from one place to another, bowed by `bend`. */
    arrow(c, x0, y0, x1, y1, bend = 0) {
      const mx = (x0 + x1) / 2 + (y1 - y0) * bend, my = (y0 + y1) / 2 - (x1 - x0) * bend;
      twice(c, () => { c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1); c.stroke(); head(c, x1, y1, Math.atan2(y1 - my, x1 - mx)); }, 6);
    },
    /** A number in a dot: which comes first. */
    badge(c, text, x, y) {
      c.save(); disc(c, x, y, 17);
      c.fillStyle = PALE; c.font = '700 21px "Cozy Manrope", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 1);
      c.restore();
    },
    /** A tick or a cross in a dot. */
    mark(c, yes, x, y) {
      c.save(); disc(c, x, y, 17);
      c.strokeStyle = PALE; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round'; c.beginPath();
      if (yes) { c.moveTo(x - 7, y + 1); c.lineTo(x - 2, y + 6); c.lineTo(x + 8, y - 6); } else { c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); }
      c.stroke(); c.restore();
    },
  };
})();
