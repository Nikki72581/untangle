import * as THREE from 'three';
import { hedgeLayout, nearbyLeafCells, leafInfluence } from './hedge-layout.ts';
import type { LeafPlacement } from './hedge-layout.ts';

type Theme = 'light' | 'dark';

const LEAF_COLORS = {
  // A narrow range close to the moss surface, so the hedge reads as one soft bed.
  light: ['#5c8445', '#618949', '#668e4d', '#6b9251', '#709655', '#769a5a'],
  dark: ['#36573d', '#395b3f', '#3d5f42', '#416345', '#456748', '#496b4b'],
};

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

  constructor(N: number, theme: Theme) {
    this.N = N;
    this.leaves = hedgeLayout(N).map((placement, index) => {
      const up = new THREE.Vector3(...placement.normal);
      const axis = placement.normal.findIndex(n => n !== 0);
      const f = [0, 0, 0];
      f[(axis + 1) % 3] = Math.cos(placement.angle);
      f[(axis + 2) % 3] = Math.sin(placement.angle);
      const forward = new THREE.Vector3(f[0], f[1], f[2]);
      const right = new THREE.Vector3().crossVectors(up, forward);
      const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward));
      (this.buckets[placement.cell] ??= []).push(index);
      return { placement, position: new THREE.Vector3(...placement.position), rotation, amount: 0, target: 0 };
    });
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79, metalness: 0, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(leafGeometry(), material, this.leaves.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Decorative leaves must not intercept a tap intended for a puzzle cell.
    this.mesh.raycast = () => {};
    for (let i = 0; i < this.leaves.length; i++) this.writeMatrix(i);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.setTheme(theme);
  }

  setTheme(theme: Theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    const palette = LEAF_COLORS[theme].map(c => new THREE.Color(c));
    this.leaves.forEach((leaf, i) => this.mesh.setColorAt(i, palette[leaf.placement.shade]));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private writeMatrix(i: number) {
    const { placement: p, position, rotation, amount } = this.leaves[i];
    this.dummy.position.copy(position);
    this.dummy.position.x -= p.normal[0] * amount * 0.026;
    this.dummy.position.y -= p.normal[1] * amount * 0.026;
    this.dummy.position.z -= p.normal[2] * amount * 0.026;
    this.pitch.setFromAxisAngle(this.xAxis, -p.pitch + amount * 0.56);
    this.dummy.quaternion.copy(rotation).multiply(this.pitch);
    this.dummy.scale.set(p.width, p.height * (1 - 0.43 * amount), p.length);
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
