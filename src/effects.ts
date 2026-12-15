import * as THREE from 'three';
import { leafGeometry } from './hedge.ts';
import type { MaterialId, Theme } from './board';

export const AMBIENT_COUNT = 14;
export const BURST_CAPACITY = 48;
export const RELEASE_COUNT = 7;
const TAU = Math.PI * 2;

interface Particle {
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  spin: number;
  phase: number;
  leaf: boolean;
  color: THREE.Color;
}

const GARDEN = ['#95b76b', '#c0d395', '#6a944b', '#d5c38c'];
/** Drifting motes per cube surface [light, dark]: pollen, sugar, sawdust, snow. */
const AMBIENT_TINTS: Partial<Record<MaterialId, [string, string]>> = {
  garden: ['#9fb06c', '#c0ce8d'],
  icing: ['#e9a5b9', '#d99bb0'],
  wood: ['#c9a06a', '#c4a47a'],
  frost: ['#a9c6d6', '#dbe9f2'],
  neon: ['#b9a6e6', '#9fe8ff'],
};

/** Fixed pools, no per-frame mesh allocation. Coordinates are in world units
 * relative to the floating cube, not the puzzle's cell coordinates.
 */
export class Effects {
  readonly group = new THREE.Group();
  private dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), BURST_CAPACITY);
  private leaves = new THREE.InstancedMesh(leafGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .82 }), BURST_CAPACITY);
  private ambient = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), AMBIENT_COUNT);
  private particles: Particle[] = [];
  private dummy = new THREE.Object3D();
  private material: MaterialId = 'paper';
  private theme: Theme = 'light';
  private ambientTint = new THREE.Color('#b9aa93');
  private ambientColorDirty = true;
  private time = 0;
  private enabled = true;
  private radius = 1.5;

  constructor() {
    for (const mesh of [this.dust, this.leaves, this.ambient]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
    }
  }

  configure(material: MaterialId, theme: Theme, enabled: boolean) {
    if (this.material !== material) { this.clear(); this.ambientColorDirty = true; }
    this.material = material;
    if (this.theme !== theme || this.material !== material || this.ambientColorDirty) {
      this.ambientColorDirty = true;
      this.ambientTint.set(AMBIENT_TINTS[material]?.[theme === 'dark' ? 1 : 0] ?? (theme === 'dark' ? '#a4b0bd' : '#b9aa93'));
    }
    this.theme = theme;
    this.enabled = enabled;
    this.group.visible = enabled;
    if (!enabled) this.clear();
  }

  clear() {
    this.particles.length = 0;
    this.dust.count = this.leaves.count = this.ambient.count = 0;
  }

  /** A small localized burst when a successful piece crosses the cube edge. */
  release(position: THREE.Vector3, direction: THREE.Vector3, normal: THREE.Vector3, color: string) {
    if (!this.enabled) return;
    const side = new THREE.Vector3().crossVectors(normal, direction).normalize();
    for (let i = 0; i < RELEASE_COUNT; i++) {
      if (this.particles.length >= BURST_CAPACITY) this.particles.shift();
      const angle = Math.random() * TAU;
      const leaf = this.material === 'garden' && i < 5;
      const pos = position.clone().addScaledVector(normal, .025);
      const velocity = direction.clone().multiplyScalar(.15 + Math.random() * .55)
        .addScaledVector(normal, .17 + Math.random() * .45)
        .addScaledVector(side, Math.cos(angle) * (.1 + Math.random() * .4));
      this.particles.push({
        pos, velocity, age: 0, life: .52 + Math.random() * .38,
        size: leaf ? .075 + Math.random() * .045 : .016 + Math.random() * .017,
        spin: (Math.random() - .5) * 7, phase: angle, leaf,
        color: new THREE.Color(leaf ? GARDEN[i % GARDEN.length] : color).lerp(new THREE.Color('#ffffff'), leaf ? .04 : .25),
      });
    }
  }

  update(dt: number, animate: boolean) {
    if (!this.enabled || !animate) {
      this.group.visible = false;
      this.clear();
      return;
    }
    this.group.visible = true;
    this.time += dt;
    // A handful of slow, small dust/pollen motes, outside the cube silhouette.
    this.ambient.count = AMBIENT_COUNT;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const angle = i * 2.399963 + this.time * (.08 + i % 3 * .025);
      const radius = this.radius * (1.52 + .23 * Math.sin(i * 1.7));
      const y = Math.sin(i * 2.13 + this.time * .26) * this.radius * 1.13;
      const size = (.009 + (i % 4) * .0025) * (.65 + .35 * Math.sin(this.time * .8 + i) ** 2);
      this.dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(size);
      this.dummy.updateMatrix();
      this.ambient.setMatrixAt(i, this.dummy.matrix);
      if (this.ambientColorDirty) this.ambient.setColorAt(i, this.ambientTint);
    }
    this.ambient.instanceMatrix.needsUpdate = true;
    if (this.ambientColorDirty && this.ambient.instanceColor) this.ambient.instanceColor.needsUpdate = true;
    this.ambientColorDirty = false;
    let dustCount = 0, leafCount = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) { this.particles.splice(i, 1); continue; }
      p.pos.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(Math.exp(-dt * 1.5));
      // Leaf fragments flutter downward while the finer motes drift.
      if (p.leaf) p.velocity.y -= dt * .42;
      const fade = Math.min(1, (1 - p.age / p.life) * 2.5);
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.phase + p.age * p.spin, p.age * p.spin * .7, p.phase + p.age * 2);
      const size = p.size * fade;
      this.dummy.scale.set(p.leaf ? size * .65 : size, size, size);
      this.dummy.updateMatrix();
      const mesh = p.leaf ? this.leaves : this.dust;
      const index = p.leaf ? leafCount++ : dustCount++;
      mesh.setMatrixAt(index, this.dummy.matrix);
      mesh.setColorAt(index, p.color);
    }
    this.dust.count = dustCount;
    this.leaves.count = leafCount;
    for (const mesh of [this.dust, this.leaves]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
