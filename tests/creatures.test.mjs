import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECE_SCALE } from '../src/piece-motion.ts';
import { candyHead, creatureRadius, creatureThickness, skinTone, faceGeometry, animatedFaceGeometry, FACE_TARGETS, faceWeights, caterpillarHeadGeometry, hasFace, BEAD, HEAD_RADIUS, CATERPILLAR_SCALE } from '../src/creatures.ts';

test('sculpted profiles are dimensional, tapered, and inside the cell', () => {
  assert.equal(creatureThickness('classic'), 0.2);
  assert.equal(creatureRadius('classic', 0.5, 3), 0.16);
  // Silk inchworms rest on the leaf, still dimensional.
  assert.ok(creatureThickness('caterpillar') >= 0.5 && creatureThickness('caterpillar') < 0.8);
  assert.ok(creatureRadius('caterpillar', 0) < creatureRadius('caterpillar', BEAD * 5));
  for (const style of ['caterpillar', 'candy']) {
    for (let s = 0; s <= 3; s += 0.01) {
      const r = creatureRadius(style, s);
      assert.ok(Number.isFinite(r) && r > 0 && r < 0.28);
    }
  }
  const crest = creatureRadius('caterpillar', BEAD * 4), crease = creatureRadius('caterpillar', BEAD * 4.5);
  assert.ok(crest > crease);
  assert.ok(crease / crest > 0.94, 'continuous silk silhouette, not beads');
  // A head and a body in neighbouring cells don't touch.
  assert.ok((HEAD_RADIUS + creatureRadius('caterpillar', BEAD * 4)) * PIECE_SCALE * CATERPILLAR_SCALE < 0.40);
  // Visual footprint shrinks without changing the shared movement scale or other themes.
  assert.ok(CATERPILLAR_SCALE >= 0.64 && CATERPILLAR_SCALE <= 0.70);
  assert.ok(2 * HEAD_RADIUS * PIECE_SCALE * CATERPILLAR_SCALE < 0.36);
  assert.ok(2 * creatureRadius('caterpillar', BEAD * 4) * PIECE_SCALE * CATERPILLAR_SCALE < 0.29);
  assert.ok(BEAD >= 0.24 && BEAD <= 0.30);
  // Candy is a round rope that still fits within the cell.
  assert.ok(creatureThickness('candy') > 0.6 && creatureThickness('candy') <= 1);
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
  validate(caterpillarHeadGeometry);
  caterpillarHeadGeometry.computeBoundingBox();
  assert.ok(caterpillarHeadGeometry.boundingBox.max.y <= 1.001, 'smooth head without feelers');
  for (const style of ['caterpillar']) {
    for (const expression of ['calm', ...FACE_TARGETS.slice(0, -4)]) {
      const geometry = faceGeometry(style, expression);
      validate(geometry);
      assert.equal(geometry, faceGeometry(style, expression));
      assert.ok(geometry.boundingSphere.radius < 0.6);
    }
  }
});

test('shared morph targets match the base topology and really move the face', () => {
  for (const style of ['caterpillar']) {
    const g = animatedFaceGeometry(style);
    assert.equal(g, animatedFaceGeometry(style));
    const base = g.getAttribute('position');
    for (const attr of ['position', 'normal']) {
      assert.equal(g.morphAttributes[attr].length, FACE_TARGETS.length);
      for (const target of g.morphAttributes[attr]) {
        assert.equal(target.count, base.count);
        assert.ok(target.array.every(Number.isFinite));
      }
    }
    for (const target of g.morphAttributes.position) {
      assert.ok(target.array.some((v, i) => Math.abs(v - base.array[i]) > 0.001));
    }
    assert.ok(g.boundingSphere.radius < 0.7);
  }
});

test('idle animation has staggered gaze, gentle moods, and natural blinks', () => {
  const seen = new Set();
  for (let t = 0; t < 600; t += 0.02) {
    const w = faceWeights(t, 5, 'idle', true);
    for (const key of FACE_TARGETS) {
      assert.ok(Number.isFinite(w[key]) && w[key] >= 0 && w[key] <= 1);
      if (w[key] > 0.2) seen.add(key);
    }
    assert.ok(FACE_TARGETS.slice(0, -4).reduce((sum, key) => sum + w[key], 0) <= 1.00001);
    assert.equal(w.left * w.right, 0);
    assert.equal(w.up * w.down, 0);
  }
  for (const key of FACE_TARGETS.filter(k => k !== 'worried')) assert.ok(seen.has(key), key);
  assert.notDeepEqual(faceWeights(3.1, 1, 'idle', true), faceWeights(3.1, 2, 'idle', true));
});

test('reduced motion suppresses idle animation but preserves gameplay expressions', () => {
  for (const [activity, mood] of [['idle', null], ['bump', 'worried'], ['exiting', 'happy'], ['hint', 'curious']]) {
    const w = faceWeights(4.2, 7, activity, false);
    for (const key of FACE_TARGETS) assert.equal(w[key], key === mood ? 1 : 0);
  }
});

test('only caterpillars have faces', () => {
  assert.ok(hasFace('caterpillar'));
  assert.ok(!hasFace('candy') && !hasFace('classic') && !hasFace('cutout'));
});

test('moods come at random: a crowd is mixed, mostly mid-expression or calm, and never in step', () => {
  const moods = FACE_TARGETS.slice(0, -4).filter(k => k !== 'blink');
  const feeling = (t, id) => { const w = faceWeights(t, id, 'idle', true); return moods.find(k => w[k] > 0.5) ?? 'calm'; };
  let calm = 0, total = 0;
  for (let t = 3; t < 200; t += 7) {
    const crowd = Array.from({ length: 40 }, (_, id) => feeling(t, id));
    assert.ok(new Set(crowd).size >= 5, crowd.join());
    calm += crowd.filter(m => m === 'calm').length; total += crowd.length;
  }
  assert.ok(calm / total > 0.4 && calm / total < 0.85, String(calm / total));
  const one = new Set(Array.from({ length: 60 }, (_, i) => feeling(i * 4.6 + 2, 3)));
  assert.ok(one.size >= 6);
});

test('the boiled-sweet arrowhead is closed, faces outward and stays in its cell', () => {
  const g = candyHead();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)];
  for (let t = 0; t < g.index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => at(p, g.index.getX(t + k)));
    const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...face) < 1e-9) continue;
    const normal = at(n, g.index.getX(t));
    assert.ok(face.reduce((s, w, k) => s + w * normal[k], 0) > 0);
  }
  for (let i = 0; i < p.count; i++) assert.ok(at(p, i).every(v => Math.abs(v) < 0.46));
});

test('botanical stem and sculpted petal are slim, directional and faceless', async () => {
  const { petalHead, PETAL_STEM_RADIUS, PETAL_LIFT, isRound } = await import('../src/creatures.ts');
  assert.ok(isRound('botanical'));
  assert.ok(!hasFace('botanical'));
  assert.ok(creatureRadius('botanical', 0) < PETAL_STEM_RADIUS);
  assert.equal(creatureRadius('botanical', 1), PETAL_STEM_RADIUS);
  const petal = petalHead();
  petal.computeBoundingBox();
  const { min, max } = petal.boundingBox;
  assert.ok(max.x > PETAL_STEM_RADIUS * 1.9 && max.x < 0.28);
  assert.ok(max.z > 0.4 && max.z < 0.5);
  assert.ok(-min.y < PETAL_STEM_RADIUS * creatureThickness('botanical') + PETAL_LIFT);
  for (const attr of ['position', 'normal', 'color']) {
    assert.ok(petal.getAttribute(attr).array.every(Number.isFinite));
  }
  const p = petal.getAttribute('position'), n = petal.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) > 0.15) assert.ok(n.getX(i) > 0, 'outward-facing petal normals');
    if (p.getZ(i) > 0.42) assert.ok(Math.abs(p.getX(i)) < 0.01, 'sharp directional tip');
  }
});

test('botanical petals have a deep folded crown and three pairs of relief veins', async () => {
  const { petalHead } = await import('../src/creatures.ts');
  const g = petalHead();
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.y > 0.14, 'raised, sculpted crown');
  assert.ok(g.boundingBox.max.y < 0.18, 'does not become a bulky head');
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  const rings = 36;
  const at = (row, ring) => row * rings + ring;
  assert.ok(p.getY(at(20, 9)) - p.getY(at(20, 6)) > 0.04, 'central fold stands proud of the lobes');
  assert.ok(c.getX(at(20, 9)) - c.getX(at(20, 7)) > 0.14, 'visible midrib tint');
  // Sample both wings at the three vein intersections. Normalizing out the
  // longitudinal swell tests actual embossed relief, not the broad leaf shape.
  const relief = (row, ring) => p.getY(at(row, ring)) / Math.pow(Math.sin(Math.PI * row / 40), 0.65);
  for (const ring of [5, 13]) {
    for (const row of [13, 21, 29]) {
      assert.ok(c.getX(at(row, ring)) - c.getX(at(row - 2, ring)) > 0.14, 'vein contrasts with adjacent tissue');
      assert.ok(relief(row, ring) - relief(row - 2, ring) > 0.005, 'vein is raised, not just painted');
    }
  }
  g.dispose();
});
