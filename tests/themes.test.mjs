import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, lookById, lookFromLegacy } from '../src/themes.ts';
import { PALETTES, paletteById } from '../src/palettes.ts';

test('every theme is complete and uses a real palette', () => {
  const ids = new Set();
  for (const look of LOOKS) {
    assert.ok(!ids.has(look.id), look.id);
    ids.add(look.id);
    assert.ok(look.name && look.description);
    assert.ok(['classic', 'cutout', 'painted', 'carved', 'caterpillar', 'candy', 'neon'].includes(look.pieces));
    assert.ok(PALETTES.some(p => p.id === look.palette), look.palette);
    assert.equal(paletteById(look.palette).id, look.palette);
  }
  assert.ok(!LOOKS.some(l => l.pieces === 'snake'));
});

test('silk inchworms keep the original garden theme identity', () => {
  const garden = lookById('garden');
  assert.equal(garden.pieces, 'caterpillar');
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
  assert.equal(lookFromLegacy('paper', 'caterpillar').id, 'garden');
  assert.equal(lookFromLegacy('stone', 'snake').id, 'garden');
  assert.equal(lookFromLegacy('garden', 'classic').id, 'garden');
  assert.equal(lookFromLegacy('wood', null).id, 'cabin');
  assert.equal(lookFromLegacy('frost', 'classic').id, 'winter');
  assert.equal(lookFromLegacy('stone', 'classic').id, 'zen');
  assert.equal(lookFromLegacy('marble', null).id, 'classic');
});
