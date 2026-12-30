import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, lookById, lookFromLegacy } from '../src/themes.ts';
import { hasFace } from '../src/creatures.ts';
import { PALETTES, paletteById, themePalette } from '../src/palettes.ts';

test('every theme is complete and uses a real palette', () => {
  const ids = new Set();
  for (const look of LOOKS) {
    assert.ok(!ids.has(look.id), look.id);
    ids.add(look.id);
    assert.ok(look.name && look.description);
    assert.ok(['classic', 'cutout', 'painted', 'carved', 'botanical', 'candy', 'neon'].includes(look.pieces));
    assert.ok(PALETTES.some(p => p.id === look.palette), look.palette);
    assert.equal(paletteById(look.palette).id, look.palette);
  }
  assert.ok(!LOOKS.some(l => l.pieces === 'snake'));
});

test('botanical paths keep the original garden theme identity but remove faces', () => {
  const garden = lookById('garden');
  assert.equal(garden.name, 'Botanical Garden');
  assert.equal(garden.pieces, 'botanical');
  assert.ok(LOOKS.every(look => !hasFace(look.pieces)));
  assert.equal(garden.surface, 'garden');
});

test('Neon pairs glowing tubes with the dark glass cube and its own palette', () => {
  const neon = lookById('neon');
  assert.equal(neon.name, 'Neon');
  assert.equal(neon.pieces, 'neon');
  assert.equal(neon.surface, 'neon');
  assert.equal(neon.palette, 'neon');
  assert.ok(paletteById('neon').colors.length >= 6);
});

test('unknown themes fall back to Classic', () => {
  assert.equal(lookById(null).id, 'classic');
  assert.equal(lookById('snakes').id, 'classic');
});

test('old piece and material settings map to the closest theme', () => {
  assert.equal(lookFromLegacy(null, null).id, 'classic');
  assert.equal(lookFromLegacy('paper', 'classic').id, 'classic');
  assert.equal(lookFromLegacy('paper', 'caterpillar').pieces, 'botanical');
  assert.equal(lookFromLegacy('paper', 'botanical').id, 'garden');
  assert.equal(lookFromLegacy('stone', 'snake').id, 'garden');
  assert.equal(lookFromLegacy('garden', 'classic').id, 'garden');
  assert.equal(lookFromLegacy('wood', null).id, 'cabin');
  assert.equal(lookFromLegacy('frost', 'classic').id, 'winter');
  assert.equal(lookFromLegacy('stone', 'classic').id, 'zen');
  assert.equal(lookFromLegacy('marble', null).id, 'classic');
});

test('colors fitted to a theme keep the palette\'s order, stay different from each other, and leave chosen palettes alone', () => {
  for (const look of LOOKS) for (const theme of ['light', 'dark']) {
    const base = paletteById(look.palette), fitted = themePalette(look, theme);
    assert.equal(fitted.colors.length, base.colors.length);
    assert.equal(new Set(fitted.colors).size, fitted.colors.length);
    for (const c of fitted.colors) assert.match(c, /^#[0-9a-f]{6}$/);
  }
  assert.equal(paletteById('autumn').colors[2], '#f8b42c');
  assert.deepEqual(themePalette(lookById('neon'), 'dark').colors, paletteById('neon').colors);
});
