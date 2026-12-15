import * as THREE from 'three';
import { leafGeometry } from './hedge.ts';
import type { MaterialId, Theme } from './board';

/**
 * The moment a level is cleared: a soft bloom of theme pieces lifts off the
 * empty cube and drifts down, a ring of light spreads out from it, and the
 * cube takes one slow breath.
 *
 * - calm: every clear. A small bloom and one ring.
 * - perfect: no blocked taps. A fuller bloom and a few twinkling glints.
 * - streak: three or more perfect levels in a row. A second wave and ring.
 *
 * Reduce Motion skips all of this (the card fades in instead). With Ambient
 * effects off, only the ring and the breath play, with no particles.
 */
export type Tier = 'calm' | 'perfect' | 'streak';

/** Perfect levels in a row needed for the strongest celebration. */
export const STREAK_TIER = 3;

export function celebrationTier(perfect: boolean, streak: number): Tier {
  if (!perfect) return 'calm';
  return streak >= STREAK_TIER ? 'streak' : 'perfect';
}

export interface TierStyle {
  /** Theme pieces per wave. */
  pieces: number;
  waves: number;
  glints: number;
  rings: number;
  /** How far the cube swells at the top of its breath. */
  breath: number;
}

export const TIERS: Record<Tier, TierStyle> = {
  calm: { pieces: 40, waves: 1, glints: 0, rings: 1, breath: .03 },
  perfect: { pieces: 70, waves: 1, glints: 12, rings: 1, breath: .045 },
  streak: { pieces: 62, waves: 2, glints: 20, rings: 2, breath: .055 },
};

export const PIECE_CAPACITY = 128;
export const GLINT_CAPACITY = 24;
const RING_COUNT = 2;
const TAU = Math.PI * 2;
const WAVE_GAP = .55;
const BREATH_TIME = 1.4;

type Shape = 'flake' | 'leaf' | 'rod' | 'mote';
interface Motion {
  /** Downward pull; negative values rise. */
  gravity: number;
  /** Starting speed away from the cube, and upwards. */
  out: number;
  up: number;
  flutter: number;
  life: number;
  size: number;
}

interface Look {
  shapes: Shape[];
  /** Colours per appearance. Empty means "use the arrow palette". */
  light: string[];
  dark: string[];
  ring: [string, string];
  motion: Motion;
}

const PAPER: Motion = { gravity: 1.1, out: 1.1, up: 2.2, flutter: 1.1, life: 2.8, size: .17 };
const LEAVES: Motion = { gravity: .8, out: 1, up: 1.9, flutter: 1.5, life: 3, size: .26 };

/** Each cube surface sheds something of its own. */
export const LOOKS: Record<MaterialId, Look> = {
  // Paper confetti in the arrow colours.
  paper: { shapes: ['flake'], light: [], dark: [], ring: ['#c0674f', '#d98a72'], motion: PAPER },
  // Hedge leaves with a few blossoms.
  garden: { shapes: ['leaf', 'flake', 'flake'], light: ['#a9c787', '#c0d395', '#f2a2b4', '#f0c24f', '#f4e2a6', '#c98ad6'], dark: ['#a9c07f', '#c8d89f', '#e7a3b3', '#e3bf5a', '#efe0b0', '#c49ad0'], ring: ['#7ea85d', '#9ab88a'], motion: LEAVES },
  // Sprinkles.
  icing: { shapes: ['rod'], light: ['#e2496f', '#3aa6d0', '#f29a2e', '#7d5cc6', '#2fa27a', '#f5a3b8'], dark: ['#d0607e', '#4f9cbd', '#d99440', '#8d74c9', '#46a284', '#c98a9c'], ring: ['#e98aa3', '#c98a9c'], motion: { ...PAPER, size: .13 } },
  // Autumn leaves off the woodpile.
  wood: { shapes: ['leaf'], light: ['#e2a33f', '#b4452e', '#d27a4a', '#c98a4b', '#8a5a3c'], dark: ['#d39a45', '#b0553c', '#c97a50', '#b8895a', '#8f6347'], ring: ['#c98a4b', '#c79a6a'], motion: LEAVES },
  // Slow snow.
  frost: { shapes: ['flake', 'mote'], light: ['#ffffff', '#a9cfe0', '#7fb0c9', '#cfe6f1'], dark: ['#f4fbff', '#cfe6f1', '#9fc3d4', '#e4f1f7'], ring: ['#8fb5c7', '#9fc3d4'], motion: { gravity: .38, out: .8, up: 1.35, flutter: .9, life: 3.4, size: .1 } },
  // Neon: bright sparks in the tube colours, quick and light, like a sign flickering on.
  neon: { shapes: ['mote'], light: [], dark: [], ring: ['#a855f7', '#ff5fc1'], motion: { gravity: .9, out: 1.45, up: 1.9, flutter: .35, life: 2.1, size: .045 } },
  // Zen: soft lights rising like lanterns over water.
  stone: { shapes: ['mote'], light: ['#b9a888', '#7eaea3', '#d2b77e', '#9cb8a6'], dark: ['#efe3c6', '#b5d6cc', '#f3dfa8', '#d4e3d8'], ring: ['#9a8a6a', '#b9a888'], motion: { gravity: -.18, out: .55, up: .55, flutter: .5, life: 3.4, size: .075 } },
};

const GLINT = { light: '#e0a63a', dark: '#f3cf77' };

interface Piece {
  shape: Shape;
  delay: number;
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  spin: THREE.Vector3;
  phase: number;
  color: THREE.Color;
}

interface Glint { pos: THREE.Vector3; delay: number; age: number; life: number; size: number }

/** A point on the cube's surface (half-size `h`) with its outward face normal. */
function surfacePoint(h: number, rand: () => number) {
  // Mostly the upper faces, so the bloom lifts up and towards the player.
  const axis = rand() < .45 ? 1 : rand() < .5 ? 0 : 2;
  const sign = axis === 1 ? (rand() < .85 ? 1 : -1) : rand() < .5 ? 1 : -1;
  const normal = new THREE.Vector3();
  normal.setComponent(axis, sign);
  const pos = new THREE.Vector3((rand() * 2 - 1) * h, (rand() * 2 - 1) * h, (rand() * 2 - 1) * h);
  pos.setComponent(axis, sign * h * 1.02);
  return { pos, normal };
}

/** Fixed pools in world units, centred on the cube. Nothing is allocated per frame. */
export class Celebration {
  readonly group = new THREE.Group();
  private meshes: Record<Shape, THREE.InstancedMesh>;
  private glintMesh: THREE.InstancedMesh;
  private rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private pieces: Piece[] = [];
  private glints: Glint[] = [];
  private ringStarts: number[] = [];
  private time = 0;
  private active = false;
  private breath = 0;
  private dummy = new THREE.Object3D();
  private rand: () => number;

  constructor(rand: () => number = Math.random) {
    this.rand = rand;
    const standard = () => new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: .75 });
    const flake = new THREE.PlaneGeometry(1, .62);
    const rod = new THREE.CapsuleGeometry(.16, .7, 2, 6);
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .8 });
    this.meshes = {
      flake: new THREE.InstancedMesh(flake, standard(), PIECE_CAPACITY),
      leaf: new THREE.InstancedMesh(leafGeometry(), leafMat, PIECE_CAPACITY),
      rod: new THREE.InstancedMesh(rod, standard(), PIECE_CAPACITY),
      mote: new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), PIECE_CAPACITY),
    };
    this.glintMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: GLINT.light, transparent: true }), GLINT_CAPACITY);
    for (const mesh of [...Object.values(this.meshes), this.glintMesh]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
    }
    for (let i = 0; i < RING_COUNT; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .012, 6, 96), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      ring.rotation.x = Math.PI / 2;
      ring.visible = false;
      ring.raycast = () => {};
      this.rings.push(ring);
      this.group.add(ring);
    }
  }

  get playing() { return this.active; }

  /** The cube's scale multiplier for its breath (1 when idle). */
  get scale() { return 1 + this.breath; }

  get pieceCount() { return this.pieces.length; }

  clear() {
    this.active = false;
    this.pieces.length = 0;
    this.glints.length = 0;
    this.ringStarts.length = 0;
    this.breath = 0;
    for (const mesh of Object.values(this.meshes)) mesh.count = 0;
    this.glintMesh.count = 0;
    for (const ring of this.rings) ring.visible = false;
  }

  /**
   * Start a celebration around a cube of side `size`.
   * `palette` colours the paper confetti.
   */
  play(tier: Tier, material: MaterialId, theme: Theme, size: number, palette: string[], particles: boolean) {
    this.clear();
    this.active = true;
    this.time = 0;
    const style = TIERS[tier];
    const look = LOOKS[material];
    const dark = theme === 'dark';
    const colors = (dark ? look.dark : look.light).length ? (dark ? look.dark : look.light) : palette;
    const h = size / 2;
    const rand = this.rand;
    this.breathAmount = style.breath;
    this.motion = look.motion;

    for (let r = 0; r < style.rings; r++) {
      const ring = this.rings[r];
      ring.material.color.set(look.ring[dark ? 1 : 0]);
      ring.position.y = -h * .35 + r * h * .5;
      this.ringStarts[r] = r * WAVE_GAP;
    }
    (this.glintMesh.material as THREE.MeshBasicMaterial).color.set(dark ? GLINT.dark : GLINT.light);
    if (!particles) return;

    const m = look.motion;
    for (let wave = 0; wave < style.waves; wave++) {
      for (let i = 0; i < style.pieces && this.pieces.length < PIECE_CAPACITY; i++) {
        const { pos, normal } = surfacePoint(h, rand);
        const outward = pos.clone().setY(0).normalize();
        const velocity = normal.multiplyScalar(m.out * (.55 + rand() * .7))
          .addScaledVector(outward, m.out * .35 * rand())
          .add(new THREE.Vector3(0, m.up * (.6 + rand() * .55), 0));
        const shape = look.shapes[Math.floor(rand() * look.shapes.length)];
        this.pieces.push({
          shape,
          delay: wave * WAVE_GAP + rand() * .45,
          pos, velocity, age: 0,
          life: m.life * (.75 + rand() * .45),
          size: m.size * (.7 + rand() * .6) * (shape === 'leaf' ? 1 : shape === 'mote' ? .8 : 1),
          spin: new THREE.Vector3((rand() - .5) * 7, (rand() - .5) * 7, (rand() - .5) * 5),
          phase: rand() * TAU,
          color: new THREE.Color(colors[Math.floor(rand() * colors.length)]),
        });
      }
    }
    for (let i = 0; i < Math.min(style.glints, GLINT_CAPACITY); i++) {
      const a = rand() * TAU, y = (rand() * 2 - 1) * h * 1.2, r = h * (1.45 + rand() * .55);
      this.glints.push({ pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), delay: .25 + rand() * 1.6, age: 0, life: .7 + rand() * .5, size: .1 + rand() * .07 });
    }
  }

  private breathAmount = 0;
  private motion: Motion = PAPER;

  update(dt: number) {
    if (!this.active) return;
    this.time += dt;
    const t = this.time;
    // One slow breath: a quick swell, then a long settle.
    const b = Math.min(1, t / BREATH_TIME);
    this.breath = this.breathAmount * Math.sin(Math.PI * Math.pow(b, .55)) ** 2;

    let alive = false;
    this.rings.forEach((ring, r) => {
      const start = this.ringStarts[r];
      if (start === undefined) { ring.visible = false; return; }
      const k = (t - start) / 1.8;
      ring.visible = k > 0 && k < 1;
      if (k < 1) alive = true;
      if (!ring.visible) return;
      const ease = 1 - Math.pow(1 - k, 3);
      ring.scale.setScalar(1.6 + ease * 2.2);
      ring.material.opacity = .55 * Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k);
    });

    const counts: Record<Shape, number> = { flake: 0, leaf: 0, rod: 0, mote: 0 };
    for (const p of this.pieces) {
      if (t < p.delay || p.age >= p.life) { if (p.age < p.life) alive = true; continue; }
      alive = true;
      p.age += dt;
      const v = p.velocity;
      p.pos.addScaledVector(v, dt);
      v.multiplyScalar(Math.exp(-dt * 1.6));
      v.y -= dt * this.motion.gravity;
      // A gentle side-to-side sway as pieces drift down.
      const sway = dt * .18 * this.motion.flutter;
      p.pos.x += Math.cos(p.phase + p.age * 2.4) * sway;
      p.pos.z += Math.sin(p.phase + p.age * 2.1) * sway;
      const grow = Math.min(1, p.age / .18);
      const fade = Math.min(1, (1 - p.age / p.life) * 3);
      const s = p.size * grow * fade;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.phase + p.age * p.spin.x, p.age * p.spin.y, p.phase + p.age * p.spin.z);
      this.dummy.scale.setScalar(Math.max(s, 1e-4));
      this.dummy.updateMatrix();
      const mesh = this.meshes[p.shape];
      const index = counts[p.shape]++;
      mesh.setMatrixAt(index, this.dummy.matrix);
      mesh.setColorAt(index, p.color);
    }
    for (const shape of Object.keys(counts) as Shape[]) {
      const mesh = this.meshes[shape];
      mesh.count = counts[shape];
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    let g = 0;
    for (const glint of this.glints) {
      if (t < glint.delay) { alive = true; continue; }
      glint.age += dt;
      if (glint.age >= glint.life) continue;
      alive = true;
      const k = glint.age / glint.life;
      const s = glint.size * Math.sin(Math.PI * k) ** 2;
      this.dummy.position.copy(glint.pos);
      this.dummy.rotation.set(0, k * 2, Math.PI / 4);
      // A thin four-pointed twinkle.
      this.dummy.scale.set(s * .35, s * 1.4, s * .35);
      this.dummy.updateMatrix();
      this.glintMesh.setMatrixAt(g++, this.dummy.matrix);
    }
    this.glintMesh.count = g;
    if (g) this.glintMesh.instanceMatrix.needsUpdate = true;

    if (!alive && t > BREATH_TIME) this.clear();
  }

}
