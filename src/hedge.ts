import * as THREE from 'three';
import { DIRS, axisOf } from './cube';
import { mulberry32 } from './level';

function leafTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#244a17';
  g.fillRect(0, 0, 256, 256);
  const rng = mulberry32(42);
  for (let i = 0; i < 220; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    g.save();
    g.translate(x, y);
    g.rotate(rng() * Math.PI * 2);
    const l = 30 + rng() * 35;
    g.fillStyle = `hsl(${85 + rng() * 25}, ${45 + rng() * 25}%, ${18 + rng() * 22}%)`;
    g.beginPath();
    g.ellipse(0, 0, l * 0.5, l * 0.22, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function leafGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.quadraticCurveTo(0.42, -0.05, 0, 0.5);
  s.quadraticCurveTo(-0.42, -0.05, 0, -0.5);
  return new THREE.ShapeGeometry(s, 6);
}

function flowerGeometry() {
  const s = new THREE.Shape();
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = 0.3 + 0.2 * Math.abs(Math.cos(a * 2.5));
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return new THREE.ShapeGeometry(s);
}

/**
 * A leafy hedge cube of side N (world units), centred on the origin.
 * `freeCells` are doubled-coordinate cell centres with no worm on them; a few get flowers.
 */
export function buildHedge(N: number, freeCells: { p: number[]; n: number[] }[]) {
  const group = new THREE.Group();
  const rng = mulberry32(N * 101 + freeCells.length);

  const tex = leafTexture();
  tex.repeat.set(N / 2, N / 2);
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(N - 0.04, N - 0.04, N - 0.04),
    new THREE.MeshStandardMaterial({ map: tex, color: 0xb6d98a, roughness: 0.9 }),
  );
  group.add(core);

  // Leaves scattered over each face (and spilling a little over the edges).
  const perFace = N * N * 20;
  const leaves = new THREE.InstancedMesh(
    leafGeometry(),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, metalness: 0 }),
    perFace * 6,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const col = new THREE.Color();
  let idx = 0;
  const half = N / 2;
  for (const nArr of DIRS) {
    const n = new THREE.Vector3(...nArr);
    const a = axisOf(nArr);
    const u = new THREE.Vector3().setComponent((a + 1) % 3, 1);
    const v = new THREE.Vector3().setComponent((a + 2) % 3, 1);
    for (let i = 0; i < perFace; i++) {
      const su = (rng() * 2 - 1) * (half + 0.08);
      const sv = (rng() * 2 - 1) * (half + 0.08);
      const h = 0.01 + rng() * 0.08;
      pos.copy(n).multiplyScalar(half + h).addScaledVector(u, su).addScaledVector(v, sv);
      // Lean leaves over the edge near borders so the cube looks rounded.
      const tilt = new THREE.Vector3()
        .addScaledVector(u, Math.sign(su) * Math.max(0, Math.abs(su) - half + 0.35) * 2)
        .addScaledVector(v, Math.sign(sv) * Math.max(0, Math.abs(sv) - half + 0.35) * 2)
        .addScaledVector(u, (rng() - 0.5) * 1.1)
        .addScaledVector(v, (rng() - 0.5) * 1.1);
      const normal = n.clone().add(tilt).normalize();
      q.setFromUnitVectors(Z, normal);
      q2.setFromAxisAngle(normal, rng() * Math.PI * 2);
      q.premultiply(q2);
      const s = 0.32 + rng() * 0.26;
      sc.set(s, s, s);
      m.compose(pos, q, sc);
      leaves.setMatrixAt(idx, m);
      col.setHSL(0.22 + rng() * 0.08, 0.55 + rng() * 0.25, 0.28 + rng() * 0.22);
      leaves.setColorAt(idx, col);
      idx++;
    }
  }
  leaves.instanceMatrix.needsUpdate = true;
  group.add(leaves);

  // A sprinkling of little white flowers on empty cells.
  const flowerCells = freeCells.filter(() => rng() < 0.35);
  if (flowerCells.length) {
    const petals = new THREE.InstancedMesh(
      flowerGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xfff6ee, side: THREE.DoubleSide, roughness: 0.5, emissive: 0x332a22 }),
      flowerCells.length,
    );
    const centres = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0x553300 }),
      flowerCells.length,
    );
    flowerCells.forEach((c, i) => {
      const n = new THREE.Vector3(...c.n);
      const a = axisOf(c.n as [number, number, number]);
      const jitter = new THREE.Vector3()
        .setComponent((a + 1) % 3, (rng() - 0.5) * 0.5)
        .setComponent((a + 2) % 3, (rng() - 0.5) * 0.5);
      pos.set(c.p[0] / 2, c.p[1] / 2, c.p[2] / 2).add(jitter).addScaledVector(n, 0.12);
      q.setFromUnitVectors(Z, n);
      q2.setFromAxisAngle(n, rng() * Math.PI);
      q.premultiply(q2);
      const s = 0.45 + rng() * 0.2;
      m.compose(pos, q, sc.set(s, s, s));
      petals.setMatrixAt(i, m);
      m.compose(pos.addScaledVector(n, 0.02), q, sc.set(1, 1, 1));
      centres.setMatrixAt(i, m);
    });
    group.add(petals, centres);
  }

  return { group, core };
}
