import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** How the puzzle pieces are drawn. Chosen by the theme (src/themes.ts).
 * Classic: flat arrows. Caterpillar: sculpted creatures with faces.
 * Candy: round, glossy candy ropes with spiral stripes and a chunky arrow tip.
 * Neon: slim glowing tubes that cast a soft pool of coloured light on the cube. */
export type PieceStyle = 'classic' | 'caterpillar' | 'candy' | 'neon';
/** Round, vertex-shaded bodies (as opposed to the flat swept arrows). */
export const isRound = (style: PieceStyle) => style === 'caterpillar' || style === 'candy';
export type Expression = 'calm' | typeof expressions[number];
type Creature = 'caterpillar';
export const hasFace = (style: PieceStyle): style is Creature => style === 'caterpillar';

/** Multiply the chosen palette color with dorsal/ventral shading. The darker
 * underside stands in for ambient occlusion against the cube, which the scene's
 * soft lighting doesn't provide, so the bodies read as round rather than flat. */
export function skinTone(up: number, detail = 0): [number, number, number] {
  const belly = Math.pow(Math.max(0, -up), 1.4);
  const crown = Math.pow(Math.max(0, up), 1.8);
  const value = 0.92 + crown * 0.18 - belly * 0.28 + detail;
  return [value + belly * 0.12, value + belly * 0.055, value - belly * 0.035];
}

/** Before PIECE_SCALE, like everything else on the head. */
export const HEAD_RADIUS = 0.39;
/** Where each creature's head sits on its face rig (+Z out of the face, +Y the top of the head). */
export const HEAD_PLACEMENT = {
  caterpillar: { position: [0, 0, 0], scale: [HEAD_RADIUS, HEAD_RADIUS * 0.97, HEAD_RADIUS] },
} as const;

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

type Mound = { at: [number, number, number]; height: number; width: number };
/** Sculpted mounds per creature, positioned in head-rig space (so they line up
 * with the eyes and cheeks placed by faceGeometry). */
const MOUNDS: Record<Creature, Mound[]> = {
  // Soft cheeks on an otherwise round head.
  caterpillar: [-1, 1].map((side): Mound => ({ at: [side * 0.2, -0.08, 0.3], height: 0.045, width: 0.1 })),
};
const moundDirections = new Map<Creature, { dir: THREE.Vector3; height: number; width: number }[]>();
function mounds(style: Creature) {
  let list = moundDirections.get(style);
  if (!list) {
    const { position, scale } = HEAD_PLACEMENT[style];
    list = MOUNDS[style].map(m => ({
      dir: new THREE.Vector3((m.at[0] - position[0]) / scale[0], (m.at[1] - position[1]) / scale[1], (m.at[2] - position[2]) / scale[2]).normalize(),
      height: m.height, width: m.width,
    }));
    moundDirections.set(style, list);
  }
  return list;
}

/** The head's surface, in the head mesh's local space, along a direction from its centre.
 * Used both for the head mesh and for the finer mouth patch, so the two match exactly. */
function headSurface(style: Creature, dir: THREE.Vector3, out = new THREE.Vector3()) {
  out.copy(dir).normalize();
  let bump = 0;
  for (const c of mounds(style)) bump += c.height * Math.exp(-(1 - out.dot(c.dir)) / c.width);
  return out.multiplyScalar(1 + bump);
}

/** Fill local geometry with palette-relative color, rather than replacing the palette. */
export function shadeSkin(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  const rgb = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) rgb.set(skinTone(p.getY(i)), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

// A continuous head surface; facial features are fitted to it, not cut out.
function headGeometry(style: Creature) {
  const geometry = new THREE.SphereGeometry(1, 28, 18);
  const p = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    headSurface(style, v, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  // Feelers with round tips, in the caterpillar's own color.
  const parts: THREE.BufferGeometry[] = [geometry];
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([vec(side * 0.3, 0.86, -0.05), vec(side * 0.34, 1.18, -0.06), vec(side * 0.47, 1.42, 0), vec(side * 0.62, 1.5, 0.05)]);
    parts.push(new THREE.TubeGeometry(curve, 7, 0.062, 6, false));
    const tip = new THREE.SphereGeometry(0.125, 10, 7);
    tip.translate(side * 0.64, 1.51, 0.05);
    parts.push(tip);
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Could not merge creature head geometry');
  merged.computeBoundingSphere();
  return shadeSkin(merged);
}
export const caterpillarHeadGeometry = headGeometry('caterpillar');

/** All dimensions remain within the existing scaled piece footprint. */
export function creatureRadius(style: PieceStyle, s: number) {
  if (style === 'classic') return 0.16;
  if (style === 'neon') return NEON_RADIUS;
  if (style === 'candy') return CANDY_RADIUS;
  // A row of round beads, smaller toward the tail.
  const t = Math.min(1, Math.max(0, s) / 0.9);
  const off = Math.abs(s / BEAD - Math.round(s / BEAD)) * BEAD;
  return BEAD_RADIUS * Math.sqrt(1 - (off / 0.21) ** 2) * (0.7 + 0.3 * t * t * (3 - 2 * t));
}
/** Distance between the caterpillar's beads, in cells. */
export const BEAD = 0.33;
const BEAD_RADIUS = 0.272;
export const CANDY_RADIUS = 0.15;
// Caterpillars are nearly round, pressed a little into the leaves.
export const creatureThickness = (style: PieceStyle) => style === 'classic' ? 0.2 : style === 'candy' ? 0.82 : style === 'neon' ? 0.45 : 0.78;
/** Neon tubes are slimmer than classic arrows, so the glow around them reads as light. */
export const NEON_RADIUS = 0.12;
/** Candy rope stripes: 0 on the base colour, 1 on a cream stripe. The stripes
 * spiral around the rope, softened at their edges so they don't alias. */
export function candyStripe(s: number, ring: number, rings: number) {
  const phase = s / 0.2 + ring / rings;
  const f = phase - Math.floor(phase);
  return ease((0.5 - Math.abs(f - 0.5) - 0.22) / 0.06);
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const expressions = ['happy', 'worried', 'curious', 'sleepy', 'blink', 'laugh', 'surprised', 'wink', 'cheeky', 'yawn', 'grumpy', 'sad'] as const;
/** What an idle caterpillar may feel next. Listed more often means it comes up more often. */
const MOODS = [
  'happy', 'happy', 'happy', 'laugh', 'laugh', 'surprised', 'surprised', 'wink', 'wink', 'cheeky', 'cheeky',
  'curious', 'curious', 'sleepy', 'yawn', 'grumpy', 'sad',
] as const;
/** Each caterpillar has a new chance at a mood this often, in seconds. */
const MOOD_EVERY = 4.6;
/** Successes and bumps get a mix of reactions, so a crowd doesn't move as one. */
const CHEERS = ['happy', 'laugh', 'wink'] as const;
const OUCHES = ['worried', 'surprised', 'grumpy'] as const;
/** A repeatable random number from 0 to 1. */
function chance(a: number, b: number) {
  let h = (Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const FACE_TARGETS = [...expressions, 'left', 'right', 'up', 'down'] as const;
export type FaceTarget = typeof FACE_TARGETS[number];
export type FaceWeights = Record<FaceTarget, number>;
export type FaceActivity = 'idle' | 'exiting' | 'bump' | 'hint';

export function faceWeights(clock: number, id: number, activity: FaceActivity, animate: boolean): FaceWeights {
  const weights = Object.fromEntries(FACE_TARGETS.map(target => [target, 0])) as FaceWeights;
  if (activity === 'exiting') weights[animate ? CHEERS[id % CHEERS.length] : 'happy'] = 1;
  else if (activity === 'bump') weights[animate ? OUCHES[id % OUCHES.length] : 'worried'] = 1;
  else if (activity === 'hint') weights.curious = 1;
  if (!animate) return weights;
  const seed = id * 1.61803398875;
  const t = clock + seed;
  if (activity === 'idle') {
    // Now and then a mood comes over it, at random and in its own time, and passes.
    const turn = Math.floor(t / MOOD_EVERY), since = t - turn * MOOD_EVERY;
    if (chance(id, turn * 4) < 0.62) {
      const mood = MOODS[Math.floor(chance(id, turn * 4 + 1) * MOODS.length)];
      const from = 0.2 + chance(id, turn * 4 + 2) * 1.2, to = from + 1.7 + chance(id, turn * 4 + 3) * 1.2;
      weights[mood] = ease((since - from) / 0.28) * ease((to - since) / 0.4);
    }
  }
  const period = 3.8 + (id % 7) * 0.27;
  const blinkPhase = ((t % period) + period) % period;
  // Blink is a short close-hold-open, and temporarily overrides the mood.
  const blink = ease(blinkPhase / 0.075) * ease((0.24 - blinkPhase) / 0.105);
  for (const mood of expressions) weights[mood] *= 1 - blink;
  weights.blink = blink;
  // Ease between held gaze directions rather than continuously rolling the eyes.
  const gazePhase = t / 2.6;
  const step = Math.floor(gazePhase);
  const mix = ease((gazePhase - step) / 0.24);
  const gx = (n: number) => Math.sin(n * 2.39 + seed * 0.37);
  const gy = (n: number) => Math.cos(n * 1.73 + seed * 0.21) * 0.62;
  const strength = (1 - blink) * (1 - weights.sleepy * 0.65) * (1 - weights.laugh) * (1 - weights.yawn) * (1 - weights.wink * 0.7) * (activity === 'exiting' ? 0.15 : activity === 'bump' ? 0.3 : 0.9);
  const x = (gx(step - 1) * (1 - mix) + gx(step) * mix) * strength;
  const y = (gy(step - 1) * (1 - mix) + gy(step) * mix) * strength;
  weights.left = Math.max(0, -x); weights.right = Math.max(0, x);
  weights.up = Math.max(0, y); weights.down = Math.max(0, -y);
  return weights;
}

function surface(style: Creature, x: number, y: number, z = 1, lift = 0) {
  const { position, scale } = HEAD_PLACEMENT[style];
  const d = vec(x, y, z).normalize();
  const p = headSurface(style, d);
  return p.multiply(vec(scale[0], scale[1], scale[2])).add(vec(position[0], position[1], position[2])).addScaledVector(
    vec(d.x / scale[0], d.y / scale[1], d.z / scale[2]).normalize(), lift);
}

/** The nods and tilts that go with a mood, in radians. */
export function headGesture(w: FaceWeights, clock: number, id: number) {
  const side = id % 2 ? 1 : -1, giggle = Math.sin(clock * 15) * w.laugh;
  return {
    roll: side * (0.2 * w.curious + 0.15 * w.wink + 0.18 * w.cheeky) + 0.05 * giggle,
    nod: 0.17 * w.sad + 0.12 * w.grumpy + 0.12 * w.sleepy - 0.12 * w.surprised - 0.2 * w.yawn + 0.07 * giggle,
  };
}

type Pose = Expression | 'left' | 'right' | 'up' | 'down';
/** How each pose shapes the face. Eyes are [left, right] as we see them. */
interface PoseShape {
  /** Eye height, or 0 for a shut eye drawn as a curve. */
  eyes: [number, number];
  /** How far the curve of a shut eye arches up. */
  arch: number;
  tilt: number;
  brow: number;
  /** Positive: worried brows. Negative: cross ones. */
  slant: number;
  width: number;
  opening: number;
  /** Positive: a smile. Negative: a frown. */
  smile: number;
  /** One corner of the mouth higher than the other. */
  lean: number;
  tongue: boolean;
  /** How far the tongue pokes out below the mouth. */
  poke: number;
}
const CALM: PoseShape = { eyes: [1, 1], arch: 0.026, tilt: 0, brow: 0, slant: -0.006, width: 0.33, opening: 0.2, smile: 0.17, lean: 0, tongue: true, poke: 0 };
const POSES: Partial<Record<Pose, Partial<PoseShape>>> = {
  blink: { eyes: [0, 0], brow: -0.016 },
  happy: { eyes: [0.83, 0.83], tilt: 0.08, brow: 0.014, width: 0.38, opening: 0.34, smile: 0.2 },
  worried: { eyes: [1.04, 1.04], tilt: -0.15, brow: 0.022, slant: 0.022, width: 0.13, opening: 0.2, smile: 0, tongue: false },
  curious: { eyes: [0.94, 1.08], tilt: 0.05, brow: 0.028, width: 0.26, opening: 0.07, smile: 0.12, lean: 0.045, tongue: false },
  sleepy: { eyes: [0.62, 0.62], brow: -0.016, width: 0.2, opening: 0.05, smile: 0.07, tongue: false },
  laugh: { eyes: [0, 0], arch: 0.07, brow: 0.024, width: 0.44, opening: 0.5, smile: 0.16 },
  surprised: { eyes: [1.2, 1.2], brow: 0.06, width: 0.15, opening: 0.34, smile: -0.02, tongue: false },
  wink: { eyes: [1, 0], arch: 0.055, brow: 0.012, width: 0.36, opening: 0.2, smile: 0.19, lean: 0.06 },
  cheeky: { eyes: [1.04, 0.72], brow: 0.02, width: 0.36, opening: 0.12, smile: 0.17, poke: 0.3 },
  yawn: { eyes: [0, 0], arch: -0.03, brow: 0.03, slant: 0.012, width: 0.22, opening: 0.62, smile: 0, tongue: true },
  grumpy: { eyes: [0.72, 0.72], tilt: 0.12, brow: -0.03, slant: -0.045, width: 0.24, opening: 0.055, smile: -0.12, tongue: false },
  sad: { eyes: [0.86, 0.86], tilt: -0.16, brow: 0.016, slant: 0.034, width: 0.2, opening: 0.055, smile: -0.1, tongue: false },
};
const faces = new Map<string, THREE.BufferGeometry>();

/** All poses deliberately have identical topology. Shared morph targets make
 * blinking, looking and emoting smooth without allocations in the render loop. */
function poseGeometry(style: Creature, pose: Pose): THREE.BufferGeometry {
  const key = style + ':' + pose;
  const cached = faces.get(key);
  if (cached) return cached;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, tint?: (i: number) => THREE.Color) => {
    const c = new THREE.Color(color);
    const normals = g.getAttribute('normal');
    const rgb = new Float32Array(normals.count * 3);
    for (let i = 0; i < normals.count; i++) {
      const k = 0.88 + 0.15 * normals.getY(i) + 0.04 * normals.getZ(i);
      const tone = tint ? tint(i) : c;
      rgb.set([tone.r * k, tone.g * k, tone.b * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    // mergeGeometries requires matching attributes (the mouth patch has no UVs).
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const oval = (center: THREE.Vector3, size: THREE.Vector3, color: string, normal?: THREE.Vector3, detail = 10) => {
    const g = new THREE.SphereGeometry(1, detail * 2, detail);
    g.scale(size.x, size.y, size.z);
    if (normal) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), normal));
    g.translate(center.x, center.y, center.z);
    add(g, color);
  };
  const tube = (points: THREE.Vector3[], radius: number, color: string) =>
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 6, radius, 5, false), color);

  const shape: PoseShape = { ...CALM, ...POSES[pose] };
  const ink = '#3a2023', lid = '#4a2c2c';
  // A single soft iris/pupil surface, no stacked rings or decorative eye lines.
  const gazeX = pose === 'left' ? -0.22 : pose === 'right' ? 0.22 : 0;
  const gazeY = pose === 'up' ? 0.18 : pose === 'down' ? -0.18 : 0;
  for (const side of [-1, 1]) {
    const height = shape.eyes[side < 0 ? 0 : 1], shut = height === 0;
    const close = shut ? 0.035 : height;
    const normal = vec(side * 0.3, 0.14, 0.94).normalize();
    const right = vec(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();
    const tilt = side * shape.tilt;
    right.applyAxisAngle(normal, tilt); up.applyAxisAngle(normal, tilt);
    const center = surface(style, side * 0.4, 0.2, 0.92, -0.016);
    const rx = 0.106, ry = 0.128, rz = 0.05;
    const sink = shut ? -0.045 : 0;
    const depthScale = shut ? 0.12 : 1;
    const at = (x: number, y: number, z: number) => center.clone().addScaledVector(right, x)
      .addScaledVector(up, y * close).addScaledVector(normal, z * depthScale + sink);
    const sclera = new THREE.SphereGeometry(1, 20, 12);
    sclera.scale(rx, ry * close, rz * depthScale);
    sclera.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, normal));
    const origin = at(0, 0, 0);
    sclera.translate(origin.x, origin.y, origin.z);
    add(sclera, '#ffffff');

    // Project the colored cap onto the same ellipsoid as the white. The
    // gradient makes the pupil and iris read as one warm, glossy feature.
    const capDir = vec(gazeX, gazeY + 0.025, 1).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), capDir);
    const capPoint = (x: number, y: number, lift = 0.0018) => {
      const d = vec(x, y, Math.sqrt(Math.max(0, 1 - x*x - y*y))).applyQuaternion(rotation);
      return at(d.x * rx, d.y * ry, d.z * rz + lift);
    };
    const segments = 24, rings = 6, capRadius = 0.74;
    const pos: number[] = [], idx: number[] = [], colors: THREE.Color[] = [];
    const pupil = new THREE.Color('#1c1216');
    const iris = new THREE.Color('#6b4028');
    const rim = new THREE.Color('#3c241c');
    for (let j = 0; j <= rings; j++) {
      const r = j / rings;
      for (let i = 0; i <= segments; i++) {
        const a = i / segments * Math.PI * 2;
        const p = capPoint(Math.cos(a) * r * capRadius, Math.sin(a) * r * capRadius);
        pos.push(p.x, p.y, p.z);
        const tone = pupil.clone().lerp(iris, ease((r - 0.78) / 0.16));
        tone.lerp(rim, 0.22 * ease((r - 0.91) / 0.09));
        colors.push(tone);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segments; i++) {
      const a = j * (segments + 1) + i, b = a + 1, c = a + segments + 1, d = c + 1;
      idx.push(a, c, d, a, d, b);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cap.setIndex(idx); cap.computeVertexNormals();
    add(cap, '#1c1216', i => colors[i]);
    // A large catchlight high on the eye and a small one opposite.
    oval(capPoint(-0.22, 0.34, 0.0038), vec(0.027, 0.032 * close, 0.004 * depthScale), '#ffffff', normal, 5);
    oval(capPoint(0.22, -0.26, 0.0038), vec(0.012, 0.014 * close, 0.004 * depthScale), '#ffffff', normal, 5);
    // A small brow, close to the eye, that lifts and tilts with the mood.
    const browAt = (x: number, y: number) => surface(style, side * 0.4 + x, 0.62 + (y + shape.brow - side * x / 0.17 * shape.slant) * 2.4, 0.92, 0.004);
    tube([browAt(-0.17, -0.012), browAt(0, 0.018), browAt(0.17, -0.012)], 0.0105, ink);
    // A small closed-eye smile appears ONLY when that eye is shut; the curve is
    // otherwise buried in the head. No upper outline or floating eyebrow.
    const lidAt = (x: number, y: number) => center.clone().addScaledVector(right, x)
      .addScaledVector(up, y).addScaledVector(normal, shut ? 0.03 : -0.075);
    tube([lidAt(-0.08, -shape.arch / 3), lidAt(0, shape.arch), lidAt(0.08, -shape.arch / 3)], 0.016, lid);

    // Rosy cheeks, low and to the sides.
    oval(surface(style, side * 0.8, -0.24, 0.85, 0.004), vec(0.05, 0.034, 0.009),
      '#ff9c94', vec(side * 0.68, -0.18, 0.7).normalize(), 6);
  }

  // Mouth is a curved surface patch fitted to the sculpted head. Identical
  // vertex layout for smile, gasp, grin and sleepy little pout.
  const mouth = (tongue: boolean) => {
    const cols = 16, rows = 3;
    const pos: number[] = [], idx: number[] = [];
    const { width, opening, smile, lean, tongue: open, poke } = shape;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols * 2 - 1;
        const x = u * width * (tongue ? (open ? 0.6 : 0.001) : 1);
        const a = x / width;
        const envelope = Math.sqrt(Math.max(0.0001, 1 - a * a));
        const mid = -0.2 - smile * (1 - a * a) + lean * a;
        const half = opening * 0.5 * envelope;
        const v = j / rows;
        const round = Math.sqrt(Math.max(0.0001, 1 - u * u));
        const y = !tongue ? mid + (2 * v - 1) * half
          : poke ? mid - (1 - v) * poke * round
          : mid - half * 0.75 + (v - 0.5) * half * (open ? 0.7 : 0.001) * round;
        const p = surface(style, x, y, 1, tongue ? (poke ? 0.02 : open ? 0.011 : -0.014) : 0.007);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    add(g, tongue ? '#f0706c' : ink);
  };
  mouth(false); mouth(true);
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not merge creature face geometry');
  merged.computeBoundingSphere();
  faces.set(key, merged);
  return merged;
}
export const faceGeometry = (style: Creature, expression: Expression) => poseGeometry(style, expression);

const animatedFaces = new Map<Creature, THREE.BufferGeometry>();
export function animatedFaceGeometry(style: Creature) {
  let geometry = animatedFaces.get(style);
  if (!geometry) {
    geometry = faceGeometry(style, 'calm').clone();
    geometry.morphAttributes.position = FACE_TARGETS.map(p => poseGeometry(style, p).getAttribute('position') as THREE.BufferAttribute);
    geometry.morphAttributes.normal = FACE_TARGETS.map(p => poseGeometry(style, p).getAttribute('normal') as THREE.BufferAttribute);
    // Absolute targets are blended relative to the base. Bounds are conservative
    // for combined gaze and expression changes.
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.08;
    animatedFaces.set(style, geometry);
  }
  return geometry;
}
