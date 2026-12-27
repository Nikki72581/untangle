import * as THREE from 'three';
import { hedgeLayout, nearbyLeafCells, leafInfluence } from './hedge-layout.ts';
import type { LeafPlacement } from './hedge-layout.ts';
import type { Cover } from './cover.ts';
import { shadeHedge } from './cover.ts';

type Theme = 'light' | 'dark';

// The same greens as the picture of the hedge underneath (docs/art/hedge.py).
const LEAF_COLORS = ['#7fae35', '#8dbd3f', '#6f9f2e', '#a0cb4c'];
/** Multiplies every green: evening light in the dark theme. */
export const HEDGE_TINT = { light: '#ffffff', dark: '#8fa98f' };

/** Curved blade with a raised central vein and soft, shaded edges.
 * Vertex colors multiply the individual leaf's instance color.
 */
export function leafGeometry() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const rows = 7;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const width = 0.5 * Math.pow(Math.max(0.018, Math.sin(Math.PI * t)), 0.85) * (1.12 - 0.24 * t);
    for (const side of [-1, 0, 1]) {
      const ridge = Math.sin(t * Math.PI) * (side === 0 ? 0.19 : 0.045);
      positions.push(side * width, ridge + 0.045 * t * t, t - 0.5);
      const shade = (side === 0 ? 1.12 : side < 0 ? 0.78 : 0.92) * (0.88 + 0.12 * t);
      colors.push(shade, shade, shade * 0.95);
    }
    if (i < rows - 1) {
      for (let j = 0; j < 2; j++) {
        const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** A little boxwood sprig: a ring of rounded, cupped leaves around a few younger, brighter ones. */
export function sprigGeometry(detail: 'high' | 'low') {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const rows = detail === 'high' ? [0, 0.32, 0.72, 1] : [0, 0.66, 1];
  const rings = detail === 'high'
    ? [{ count: 5, reach: 1, lift: 0.24, light: 0.86 }, { count: 3, reach: 0.72, lift: 0.75, light: 1.1 }]
    : [{ count: 5, reach: 1, lift: 0.35, light: 0.95 }];
  const width = (t: number) => t <= 0 ? 0.03 : t >= 1 ? 0.15 : 0.33 * Math.pow(Math.sin(Math.PI * Math.pow(t, 1.45)), 0.6);
  rings.forEach(({ count, reach, lift, light }, ring) => {
    for (let k = 0; k < count; k++) {
      // Fixed, uneven turns: identical spokes would look stamped.
      const turn = (k + ring * 0.5 + 0.22 * Math.sin(k * 7.3 + ring)) / count * Math.PI * 2;
      const c = Math.cos(turn), n = Math.sin(turn), first = positions.length / 3;
      rows.forEach((t, i) => {
        for (const side of [-1, 0, 1]) {
          const x = side * width(t), cup = side ? 0.1 * Math.sin(Math.PI * t) : 0;
          const along = t * Math.cos(lift) - cup * Math.sin(lift);
          const y = t * Math.sin(lift) + cup + 0.07 * Math.sin(Math.PI * t) - 0.16 * t * t + ring * 0.05;
          positions.push((x * c + along * n) * reach, y * reach, (along * c - x * n) * reach);
          // Dark in the heart of the sprig, bright at the tips, with a pale rib.
          const shade = light * (0.3 + 0.84 * Math.pow(t, 0.8)) * (side === 0 ? 1.1 : 0.95);
          colors.push(shade, shade, shade * (side === 0 ? 1.1 : 0.9));
        }
        if (i) for (let j = 0; j < 2; j++) {
          const q = first + (i - 1) * 3 + j;
          indices.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
        }
      });
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

interface Leaf {
  placement: LeafPlacement;
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  amount: number;
  target: number;
}

/** A single instanced mesh for the whole hedge, with local, temporary
 * leaf deflection as puzzle pieces slide by. Foliage is purely decorative.
 */
export class Hedge {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly leaves: Leaf[];
  private readonly buckets: number[][] = [];
  private readonly active = new Set<number>();
  private readonly dummy = new THREE.Object3D();
  private readonly pitch = new THREE.Quaternion();
  private readonly xAxis = new THREE.Vector3(1, 0, 0);
  private theme: Theme | null = null;

  private readonly N: number;

  constructor(N: number, theme: Theme, cover?: Cover) {
    this.N = N;
    this.leaves = hedgeLayout(N).map((placement, index) => {
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...placement.up))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), placement.angle));
      (this.buckets[placement.cell] ??= []).push(index);
      return { placement, position: new THREE.Vector3(...placement.position), rotation, amount: 0, target: 0 };
    });
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
    if (cover) shadeHedge(material, cover.uniforms, true);
    this.mesh = new THREE.InstancedMesh(sprigGeometry(N <= 11 ? 'high' : 'low'), material, this.leaves.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Decorative leaves must not intercept a tap intended for a puzzle cell.
    this.mesh.raycast = () => {};
    for (let i = 0; i < this.leaves.length; i++) this.writeMatrix(i);
    this.mesh.instanceMatrix.needsUpdate = true;
    const palette = LEAF_COLORS.map(c => new THREE.Color(c));
    this.leaves.forEach((leaf, i) => this.mesh.setColorAt(i, palette[leaf.placement.shade]));
    this.setTheme(theme);
  }

  setTheme(theme: Theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.mesh.material.color.set(HEDGE_TINT[theme]);
  }

  private writeMatrix(i: number) {
    const { placement: p, position, rotation, amount } = this.leaves[i];
    this.dummy.position.copy(position);
    this.dummy.position.x -= p.normal[0] * amount * 0.026;
    this.dummy.position.y -= p.normal[1] * amount * 0.026;
    this.dummy.position.z -= p.normal[2] * amount * 0.026;
    this.pitch.setFromAxisAngle(this.xAxis, amount * 0.45);
    this.dummy.quaternion.copy(rotation).multiply(this.pitch);
    this.dummy.scale.set(p.size, p.size * p.height * (1 - 0.35 * amount), p.size);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
  }

  update(dt: number, points: readonly THREE.Vector3[], animate: boolean) {
    if (!this.active.size && (!animate || !points.length)) return;
    for (const i of this.active) this.leaves[i].target = 0;
    if (animate) {
      for (const point of points) {
        for (const cell of nearbyLeafCells(this.N, [point.x, point.y, point.z])) {
          for (const i of this.buckets[cell] ?? []) {
            const leaf = this.leaves[i];
            const strength = leafInfluence(leaf.position.distanceToSquared(point));
            if (strength > 0.015) {
              leaf.target = Math.max(leaf.target, strength);
              this.active.add(i);
            }
          }
        }
      }
    }
    // Smooth recovery, with a quick reaction while the creature is nearby.
    let changed = false;
    for (const i of this.active) {
      const leaf = this.leaves[i];
      const rate = leaf.target > leaf.amount ? 24 : 5;
      leaf.amount = animate ? THREE.MathUtils.lerp(leaf.amount, leaf.target, 1 - Math.exp(-dt * rate)) : 0;
      if (leaf.target === 0 && leaf.amount < 0.005) {
        leaf.amount = 0;
        this.active.delete(i);
      }
      this.writeMatrix(i);
      changed = true;
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.active.clear();
  }
}
