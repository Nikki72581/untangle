import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type PieceStyle = 'classic' | 'caterpillar' | 'snake';
export const PIECE_STYLES: { id: PieceStyle; name: string; description: string }[] = [
  { id: 'classic', name: 'Classic arrows', description: 'Clean and familiar' },
  { id: 'caterpillar', name: 'Caterpillars', description: 'Plump segments and little feelers' },
  { id: 'snake', name: 'Little snakes', description: 'Sculpted heads and subtle scales' },
];
export const pieceStyleById = (id: string | null): PieceStyle => PIECE_STYLES.find(s => s.id === id)?.id ?? 'classic';
export type Expression = 'calm' | 'blink' | 'worried' | 'happy' | 'curious' | 'sleepy';
type Creature = Exclude<PieceStyle, 'classic'>;

/** Multiply the chosen palette color with dorsal/ventral shading. The darker
 * underside stands in for ambient occlusion against the cube, which the scene's
 * soft lighting doesn't provide, so the bodies read as round rather than flat. */
export function skinTone(up: number, detail = 0): [number, number, number] {
  const belly = Math.pow(Math.max(0, -up), 1.4);
  const crown = Math.pow(Math.max(0, up), 1.8);
  const value = 0.92 + crown * 0.18 - belly * 0.28 + detail;
  return [value + belly * 0.12, value + belly * 0.055, value - belly * 0.035];
}

/** Where each creature's head sits on the head rig (+Z forward, +Y away from the cube). */
export const HEAD_PLACEMENT = {
  snake: { position: [0, 0.048, 0.035], scale: [0.31, 0.255, 0.365] },
  caterpillar: { position: [0, 0.048, 0.035], scale: [0.315, 0.285, 0.325] },
} as const;

type Mound = { at: [number, number, number]; height: number; width: number };
/** Sculpted mounds per creature, positioned in head-rig space (so they line up
 * with the eyes and cheeks placed by faceGeometry). */
const MOUNDS: Record<Creature, Mound[]> = {
  // Soft brows that tuck in behind the eyes, and round cheeks under them.
  caterpillar: [-1, 1].flatMap((side): Mound[] => [
    { at: [side * 0.12, 0.29, 0.07], height: 0.12, width: 0.01 },
    { at: [side * 0.2, 0.15, 0.2], height: 0.06, width: 0.02 },
  ]),
  // Ridged brows over the eyes and a slight bulge at the jaw hinge.
  snake: [-1, 1].flatMap((side): Mound[] => [
    { at: [side * 0.13, 0.25, 0.09], height: 0.18, width: 0.01 },
    { at: [side * 0.23, 0.08, -0.04], height: 0.05, width: 0.03 },
  ]),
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
  out.multiplyScalar(1 + bump);
  if (style === 'snake') {
    // Broad jaw behind the eyes, narrowed neck and a defined rounded snout.
    const z = out.z;
    out.x *= 1 - Math.max(0, z) * 0.19 - Math.max(0, -z) * 0.12;
    out.y *= 1 - Math.max(0, z) * 0.14;
  }
  return out;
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
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const p = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    headSurface(style, v, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return shadeSkin(geometry);
}
export const caterpillarHeadGeometry = headGeometry('caterpillar');
export const snakeHeadGeometry = headGeometry('snake');

/** All dimensions remain within the existing scaled piece footprint. */
export function creatureRadius(style: PieceStyle, s: number, length: number) {
  if (style === 'classic') return 0.16;
  const t = Math.min(1, Math.max(0, s) / (style === 'snake' ? Math.min(1.4, length * 0.72) : 0.24));
  const ease = t * t * (3 - 2 * t);
  if (style === 'snake') {
    const neck = Math.max(0, 1 - (length - s) / 0.38);
    return 0.213 * (0.19 + 0.81 * ease) * (1 - 0.12 * neck);
  }
  const segment = Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 2 / 0.42), 0.65);
  return (0.174 + 0.061 * segment) * (0.64 + 0.36 * ease);
}
export const creatureThickness = (style: PieceStyle) => style === 'classic' ? 0.2 : style === 'snake' ? 0.91 : 1;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const expressions = ['happy', 'worried', 'curious', 'sleepy', 'blink'] as const;
export const FACE_TARGETS = [...expressions, 'left', 'right', 'up', 'down'] as const;
export type FaceTarget = typeof FACE_TARGETS[number];
export type FaceWeights = Record<FaceTarget, number>;
export type FaceActivity = 'idle' | 'exiting' | 'bump' | 'hint';

export function faceWeights(clock: number, id: number, activity: FaceActivity, animate: boolean): FaceWeights {
  const weights: FaceWeights = { happy: 0, worried: 0, curious: 0, sleepy: 0, blink: 0, left: 0, right: 0, up: 0, down: 0 };
  if (activity === 'exiting') weights.happy = 1;
  else if (activity === 'bump') weights.worried = 1;
  else if (activity === 'hint') weights.curious = 1;
  if (!animate) return weights;
  const seed = id * 1.61803398875;
  const t = clock + seed;
  if (activity === 'idle') {
    // Long, gentle moods with different timing per creature.
    const mood = ((t % 17) + 17) % 17;
    const pulse = (a: number, b: number) => ease((mood - a) / 0.7) * ease((b - mood) / 0.7);
    weights.curious = pulse(2, 5);
    weights.happy = 0.75 * pulse(7, 10);
    weights.sleepy = 0.65 * pulse(12, 15);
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
  const strength = (1 - blink) * (1 - weights.sleepy * 0.65) * (activity === 'exiting' ? 0.15 : activity === 'bump' ? 0.3 : 0.9);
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

type Pose = Expression | 'left' | 'right' | 'up' | 'down';
const faces = new Map<string, THREE.BufferGeometry>();

/** All poses deliberately have identical topology. Shared morph targets make
 * blinking, looking and emoting smooth without allocations in the render loop. */
function poseGeometry(style: Creature, pose: Pose): THREE.BufferGeometry {
  const key = style + ':' + pose;
  const cached = faces.get(key);
  if (cached) return cached;
  const snake = style === 'snake';
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string) => {
    const c = new THREE.Color(color);
    const normals = g.getAttribute('normal');
    const rgb = new Float32Array(normals.count * 3);
    for (let i = 0; i < normals.count; i++) {
      const k = 0.88 + 0.15 * normals.getY(i) + 0.04 * normals.getZ(i);
      rgb.set([c.r * k, c.g * k, c.b * k], i * 3);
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
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, radius, 8, false), color);

  const ink = '#302322', lid = '#65443c';
  const close = pose === 'blink' ? 0.045 : pose === 'sleepy' ? 0.46 : pose === 'happy' ? 0.82 : pose === 'curious' ? 1.12 : 1;
  const gazeX = pose === 'left' ? -0.034 : pose === 'right' ? 0.034 : 0;
  const gazeY = pose === 'up' ? 0.032 : pose === 'down' ? -0.032 : 0;
  for (const side of [-1, 1]) {
    // Eyes face diagonally upward so they can be read at the normal cube angle.
    const normal = vec(side * 0.15, 0.79, 0.60).normalize();
    const right = vec(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();
    const center = surface(style, side * 0.49, 0.91, 0.53, -0.009);
    const at = (x: number, y: number, z: number) => center.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(normal, z);
    const eyeOval = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, detail = 10) => {
      // Apply the local frame, preserving the vertical axis even on side faces.
      const g = new THREE.SphereGeometry(1, detail * 2, detail);
      const depthScale = pose === 'blink' ? 0.15 : 1;
      g.scale(sx, sy * close, sz * depthScale);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, normal));
      const p = at(x, y * close, z * depthScale); g.translate(p.x, p.y, p.z);
      add(g, color);
    };
    // Warm sclera, colored iris, oversized pupils and paired specular glints.
    eyeOval(0, 0, 0, 0.096, 0.108, 0.064, '#fff8e9', 12);
    const depth = 0.064 * Math.sqrt(Math.max(0.1, 1 - (gazeX / 0.096) ** 2 - (gazeY / 0.108) ** 2));
    const iris = snake ? '#667b36' : '#956544';
    eyeOval(gazeX, gazeY, depth - 0.008, 0.058, 0.066, 0.021, snake ? '#394c29' : '#50352d');
    eyeOval(gazeX, gazeY + 0.002, depth + 0.002, 0.049, 0.057, 0.018, iris);
    eyeOval(gazeX, gazeY + 0.003, depth + 0.015, 0.035, 0.043, 0.014, '#201c20');
    eyeOval(gazeX - 0.018, gazeY + 0.024, depth + 0.026, 0.015, 0.016, 0.007, '#ffffff', 6);
    eyeOval(gazeX + 0.017, gazeY - 0.016, depth + 0.026, 0.0065, 0.007, 0.004, '#fffaf2', 6);
    // Expressive upper lids and independent brow arches; shape changes on each mood.
    tube([at(-0.086, 0.025 * close, 0.035), at(0, 0.103 * close, 0.031), at(0.086, 0.025 * close, 0.035)], 0.009, lid);
    const inner = pose === 'worried' ? 0.039 : pose === 'curious' && side === 1 ? 0.032 : 0;
    const outer = pose === 'happy' ? 0.012 : pose === 'sleepy' ? -0.018 : 0;
    tube([at(-side * 0.062, 0.126 + inner, -0.004), at(0, 0.144 + (inner + outer) / 2, -0.009), at(side * 0.062, 0.12 + outer, -0.009)], 0.012, lid);
    // Subtle cheeks follow the skin contour.
    oval(surface(style, side * 0.68, 0.55, 1, 0.003), vec(0.039, 0.024, 0.010),
      snake ? '#d3a37b' : '#e3a093', vec(side * 0.58, 0.42, 0.69).normalize(), 8);
    if (snake) {
      oval(surface(style, side * 0.16, 0.72, 1, 0.003), vec(0.013, 0.010, 0.005), lid, vec(side * 0.15, 0.52, 0.84).normalize(), 6);
    } else {
      const sway = pose === 'curious' ? side * 0.018 : pose === 'sleepy' ? -side * 0.012 : 0;
      const base = surface(style, side * 0.38, 1, -0.48, -0.016);
      const tip = vec(side * 0.171 + sway, 0.412, -0.092);
      tube([base, vec(side * 0.15, 0.351, -0.12), tip], 0.019, '#7b9064');
      oval(tip, vec(0.038, 0.043, 0.038), '#e6c88a');
    }
  }
  if (!snake) {
    oval(surface(style, 0, 0.78, 1, 0.008), vec(0.033, 0.027, 0.025), '#e4ba8e', vec(0, 0.52, 0.85).normalize());
  }

  // Mouth is a curved surface patch fitted to the sculpted head. Identical
  // vertex layout for smile, gasp, grin and sleepy little pout.
  const mouth = (tongue: boolean) => {
    const cols = 24, rows = 4;
    const pos: number[] = [], idx: number[] = [];
    const worried = pose === 'worried', happy = pose === 'happy', curious = pose === 'curious', sleepy = pose === 'sleepy';
    const width = worried ? 0.20 : happy ? 0.51 : curious ? 0.35 : sleepy ? 0.29 : 0.44;
    const opening = worried ? 0.24 : happy ? 0.22 : curious ? 0.12 : sleepy ? 0.05 : 0.035;
    const smile = worried ? -0.025 : happy ? 0.17 : curious ? 0.06 : sleepy ? 0.015 : 0.12;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols * 2 - 1;
        const x = u * width * (tongue ? (happy || worried || curious ? 0.54 : 0.001) : 1);
        const a = x / width;
        const envelope = Math.sqrt(Math.max(0.0001, 1 - a * a));
        const mid = 0.49 - smile * (1 - a * a);
        const half = opening * 0.5 * envelope;
        const v = j / rows;
        const y = tongue ? mid - half * 0.75 + (v - 0.5) * half * (happy || worried || curious ? 0.65 : 0.001) * Math.sqrt(Math.max(0.0001, 1 - u * u)) : mid + (2 * v - 1) * half;
        const p = surface(style, x, y, 1, tongue ? (happy || worried || curious ? 0.012 : 0.005) : 0.008);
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
    add(g, tongue ? '#df8f88' : ink);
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
