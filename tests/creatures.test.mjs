import test from 'node:test';
import assert from 'node:assert/strict';
import { creatureRadius, creatureThickness, skinTone, faceGeometry, skinFeatureGeometry, snakeHeadGeometry, caterpillarHeadGeometry } from '../src/creatures.ts';

test('sculpted profiles are dimensional, tapered, and inside the cell', () => {
  assert.equal(creatureThickness('classic'), 0.2);
  assert.equal(creatureRadius('classic', 0.5, 3), 0.16);
  for (const style of ['snake', 'caterpillar']) {
    assert.ok(creatureThickness(style) > 0.8);
    assert.ok(creatureRadius(style, 0, 3) < creatureRadius(style, 1.5, 3));
    for (let s = 0; s <= 3; s += 0.01) {
      const r = creatureRadius(style, s, 3);
      assert.ok(Number.isFinite(r) && r > 0 && r < 0.25);
    }
  }
  assert.ok(creatureRadius('caterpillar', 0.84, 3) > creatureRadius('caterpillar', 1.05, 3));
  assert.ok(skinTone(1)[0] > skinTone(-1)[0]);
});

test('shared expression geometries have finite positions, normals and vertex colors', () => {
  const validate = geometry => {
    const p = geometry.getAttribute('position');
    assert.ok(p.count > 0);
    for (const key of ['position', 'normal', 'color']) {
      const attr = geometry.getAttribute(key);
      assert.equal(attr.count, p.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
  };
  validate(snakeHeadGeometry);
  validate(caterpillarHeadGeometry);
  for (const style of ['snake', 'caterpillar']) {
    for (const expression of ['calm', 'blink', 'worried', 'happy']) {
      const geometry = faceGeometry(style, expression);
      validate(geometry);
      assert.equal(geometry, faceGeometry(style, expression));
      assert.ok(geometry.boundingSphere.radius < 0.6);
      // Carved snout: skin shading only (palette color comes from the material).
      const skin = skinFeatureGeometry(style, expression);
      validate(skin);
      assert.equal(skin, skinFeatureGeometry(style, expression));
      assert.ok(skin.boundingSphere.radius < 0.6);
      assert.ok(skin.getAttribute('color').array.every(c => c > 0 && c <= 1.2));
    }
  }
});
