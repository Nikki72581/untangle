import test from 'node:test';
import assert from 'node:assert/strict';
import { allCells } from '../src/cube.ts';
import { hedgeLayout, nearbyLeafCells, leafInfluence } from '../src/hedge-layout.ts';
import { leafGeometry, sprigGeometry, Hedge } from '../src/hedge.ts';
import { Vector3, Matrix4 } from 'three';

test('foliage is deterministic, bounded, and stays with its cell', () => {
  for (const N of [4, 9, 18, 24]) {
    const cells = allCells(N);
    const layout = hedgeLayout(N);
    assert.deepEqual(layout, hedgeLayout(N));
    assert.ok(layout.length >= cells.length);
    assert.ok(layout.length <= 3500);
    for (const leaf of layout) {
      const cell = cells[leaf.cell];
      for (let axis = 0; axis < 3; axis++) {
        const delta = leaf.position[axis] - cell.p[axis] / 2;
        if (cell.n[axis] === 0) assert.ok(Math.abs(delta) <= 0.5);
        else assert.ok(delta * cell.n[axis] >= 0 && delta * cell.n[axis] < 0.05 && leaf.up[axis] * cell.n[axis] > 0.5);
      }
      assert.ok(nearbyLeafCells(N, leaf.position).includes(leaf.cell));
    }
  }
});

test('leaf lookup includes neighboring faces at corners and rejects far-away pieces', () => {
  const N = 6;
  const near = nearbyLeafCells(N, [3, 3, 0]);
  assert.ok(near.some(i => i < N * N));
  assert.ok(near.some(i => i >= 2 * N * N && i < 3 * N * N));
  assert.deepEqual(nearbyLeafCells(N, [10, 10, 10]), []);
  assert.equal(leafInfluence(0), 1);
  assert.equal(leafInfluence(1), 0);
});

test('leaf mesh has curved lit geometry and finite normals', () => {
  const g = leafGeometry();
  const positions = g.getAttribute('position');
  assert.equal(positions.count, 21);
  assert.ok(g.getAttribute('normal').array.every(Number.isFinite));
  assert.ok(positions.array.some((value, i) => i % 3 === 1 && value > 0.1));
  g.dispose();
});

test('moving pieces bend nearby foliage and reduced motion restores it', () => {
  const N = 4;
  const hedge = new Hedge(N, 'light');
  const placement = hedgeLayout(N)[0];
  const original = new Matrix4(), after = new Matrix4(), reset = new Matrix4();
  hedge.mesh.getMatrixAt(0, original);
  hedge.update(0.05, [new Vector3(...placement.position)], true);
  hedge.mesh.getMatrixAt(0, after);
  assert.notDeepEqual(after.elements, original.elements);
  hedge.update(0.05, [], false);
  hedge.mesh.getMatrixAt(0, reset);
  assert.deepEqual(reset.elements, original.elements);
  hedge.dispose();
});

test('sprigs are finite, stand up from the hedge, and get simpler on big puzzles', () => {
  const [high, low] = ['high', 'low'].map(sprigGeometry);
  for (const g of [high, low]) {
    for (const key of ['position', 'normal', 'color']) assert.ok(g.getAttribute(key).array.every(Number.isFinite));
    assert.ok(g.getAttribute('position').array.some((v, i) => i % 3 === 1 && v > 0.2));
  }
  const triangles = N => hedgeLayout(N).length * (N <= 11 ? high : low).index.count / 3;
  for (let N = 3; N <= 24; N++) assert.ok(triangles(N) <= 215000, `${N}: ${triangles(N)}`);
});
