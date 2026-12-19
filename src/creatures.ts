import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** How the puzzle pieces are drawn. Chosen by the theme (src/themes.ts).
 * Classic: flat arrows. Caterpillar: sculpted creatures with faces.
 * Candy: round, glossy candy ropes with spiral stripes and a chunky arrow tip.
 * Neon: slim glowing tubes that cast a soft pool of coloured light on the cube. */
export type PieceStyle = 'classic' | 'caterpillar' | 'candy' | 'neon';
/** Round, vertex-shaded bodies (as opposed to the flat swept arrows). */
export const isRound = (style: PieceStyle) => style === 'caterpillar' || style === 'candy';
export type Expression = 'calm' | 'blink' | 'worried' | 'happy' | 'curious' | 'sleepy';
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

/** Where each creature's head sits on the head rig (+Z forward, +Y away from the cube). */
export const HEAD_PLACEMENT = {
  // Slightly smaller and lower so caterpillars feel less bulky.
  caterpillar: { position: [0, 0.038, 0.028], scale: [0.27, 0.24, 0.27] },
} as const;

type Mound = { at: [number, number, number]; height: number; width: number };
/** Sculpted mounds per creature, positioned in head-rig space (so they line up
 * with the eyes and cheeks placed by faceGeometry). Softer, less pronounced. */
const MOUNDS: Record<Creature, Mound[]> = {
  caterpillar: [-1, 1].flatMap((side): Mound[] => [
    { at: [side * 0.15, 0.15, 0.18], height: 0.07, width: 0.06 },
    { at: [side * 0.09, 0.22, 0.08], height: 0.025, width: 0.065 },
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

/** All dimensions remain within the existing scaled piece footprint. */
export function creatureRadius(style: PieceStyle, s: number) {
  if (style === 'classic') return 0.16;
  if (style === 'neon') return NEON_RADIUS;
  if (style === 'candy') return CANDY_RADIUS;
  const t = Math.min(1, Math.max(0, s) / 0.24);
  const ease = t * t * (3 - 2 * t);
  const segment = Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 2 / 0.42), 0.65);
  // Slightly smaller body so caterpillars feel lighter on the cube.
  return (0.145 + 0.05 * segment) * (0.64 + 0.36 * ease);
}
export const CANDY_RADIUS = 0.15;
// Caterpillars lie low on the hedge (a soft oval, not a full tube), so on an edge
// it is clear which ones sit in a path and which only overhang from the next face.
export const creatureThickness = (style: PieceStyle) => style === 'classic' ? 0.2 : style === 'candy' ? 0.82 : style === 'neon' ? 0.45 : 0.42;
/** Neon tubes are slimmer than classic arrows, so the glow around them reads as light. */
export const NEON_RADIUS = 0.12;
/** Vertical squash of the caterpillar's head, matching the lower body. */
export const CATERPILLAR_HEAD_SQUASH = 0.72;

/** Candy rope stripes: 0 on the base colour, 1 on a cream stripe. The stripes
 * spiral around the rope, softened at their edges so they don't alias. */
export function candyStripe(s: number, ring: number, rings: number) {
  const phase = s / 0.2 + ring / rings;
  const f = phase - Math.floor(phase);
  return ease((0.5 - Math.abs(f - 0.5) - 0.22) / 0.06);
}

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
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, radius, 8, false), color);

  const ink = '#49302b', lid = '#775649';
  // A single soft iris/pupil surface, no stacked rings or decorative eye lines.
  const gazeX = pose === 'left' ? -0.22 : pose === 'right' ? 0.22 : 0;
  const gazeY = pose === 'up' ? 0.18 : pose === 'down' ? -0.18 : 0;
  for (const side of [-1, 1]) {
    const blink = pose === 'blink';
    const close = blink ? 0.035 : pose === 'sleepy' ? 0.67 : pose === 'happy' ? 0.83
      : pose === 'curious' ? (side === 1 ? 1.08 : 0.94) : pose === 'worried' ? 1.04 : 1;
    const normal = vec(side * 0.16, 0.76, 0.63).normalize();
    const right = vec(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();
    const tilt = side * (pose === 'worried' ? -0.15 : pose === 'happy' ? 0.08 : pose === 'curious' ? 0.05 : 0);
    right.applyAxisAngle(normal, tilt); up.applyAxisAngle(normal, tilt);
    const center = surface(style, side * 0.45, 0.94, 0.66, -0.012);
    // Slightly smaller eyes for a cleaner face.
    const rx = 0.09, ry = 0.098, rz = 0.042;
    const sink = blink ? -0.045 : 0;
    const depthScale = blink ? 0.12 : 1;
    const at = (x: number, y: number, z: number) => center.clone().addScaledVector(right, x)
      .addScaledVector(up, y * close).addScaledVector(normal, z * depthScale + sink);
    const sclera = new THREE.SphereGeometry(1, 24, 16);
    sclera.scale(rx, ry * close, rz * depthScale);
    sclera.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, normal));
    const origin = at(0, 0, 0);
    sclera.translate(origin.x, origin.y, origin.z);
    add(sclera, '#fff4df');

    // Project the colored cap onto the same ellipsoid as the white. The
    // gradient makes the pupil and iris read as one warm, glossy feature.
    const capDir = vec(gazeX, gazeY + 0.025, 1).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(vec(0, 0, 1), capDir);
    const capPoint = (x: number, y: number, lift = 0.0018) => {
      const d = vec(x, y, Math.sqrt(Math.max(0, 1 - x*x - y*y))).applyQuaternion(rotation);
      return at(d.x * rx, d.y * ry, d.z * rz + lift);
    };
    const segments = 32, rings = 12, capRadius = 0.77;
    const pos: number[] = [], idx: number[] = [], colors: THREE.Color[] = [];
    const pupil = new THREE.Color('#322525');
    const iris = new THREE.Color('#9a6745');
    const rim = new THREE.Color('#765039');
    for (let j = 0; j <= rings; j++) {
      const r = j / rings;
      for (let i = 0; i <= segments; i++) {
        const a = i / segments * Math.PI * 2;
        const p = capPoint(Math.cos(a) * r * capRadius, Math.sin(a) * r * capRadius);
        pos.push(p.x, p.y, p.z);
        const tone = pupil.clone().lerp(iris, ease((r - 0.66) / 0.21));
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
    add(cap, '#322525', i => colors[i]);
    // One soft catchlight, not a pair of staring, bulging highlights.
    oval(capPoint(-0.24, 0.29, 0.0038), vec(0.014, 0.016 * close, 0.0035 * depthScale),
      '#fffaf0', normal, 8);
    // A small closed-eye smile appears ONLY during a blink; the curve is
    // otherwise buried in the head. No upper outline or floating eyebrow.
    const lidAt = (x: number, y: number) => center.clone().addScaledVector(right, x)
      .addScaledVector(up, y).addScaledVector(normal, blink ? 0.019 : -0.065);
    tube([lidAt(-0.058, 0), lidAt(0, 0.012), lidAt(0.058, 0)], 0.0042, lid);

    // A restrained blush, positioned lower and farther from the eyes.
    oval(surface(style, side * 0.72, 0.42, 1, -0.002), vec(0.024, 0.013, 0.006),
      '#e4a394', vec(side * 0.58, 0.42, 0.69).normalize(), 8);
    {
      // Smaller, softer feelers.
      const sway = pose === 'curious' ? side * 0.014 : pose === 'sleepy' ? -side * 0.01 : 0;
      const base = surface(style, side * 0.32, 0.92, -0.42, -0.012);
      const tip = vec(side * 0.145 + sway, 0.36, -0.075);
      tube([base, vec(side * 0.125, 0.30, -0.1), tip], 0.015, '#7b9064');
      oval(tip, vec(0.03, 0.034, 0.03), '#e6c88a');
    }
  }
  oval(surface(style, 0, 0.72, 1, 0.006), vec(0.02, 0.018, 0.014), '#e4ba8e', vec(0, 0.52, 0.85).normalize());

  // Mouth is a curved surface patch fitted to the sculpted head. Identical
  // vertex layout for smile, gasp, grin and sleepy little pout.
  const mouth = (tongue: boolean) => {
    const cols = 24, rows = 4;
    const pos: number[] = [], idx: number[] = [];
    const worried = pose === 'worried', happy = pose === 'happy', curious = pose === 'curious', sleepy = pose === 'sleepy';
    const width = worried ? 0.16 : happy ? 0.52 : curious ? 0.40 : sleepy ? 0.33 : 0.46;
    const opening = worried ? 0.13 : happy ? 0.21 : curious ? 0.06 : sleepy ? 0.038 : 0.046;
    const smile = worried ? 0.012 : happy ? 0.17 : curious ? 0.12 : sleepy ? 0.075 : 0.145;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols * 2 - 1;
        const x = u * width * (tongue ? (happy ? 0.54 : 0.001) : 1);
        const a = x / width;
        const envelope = Math.sqrt(Math.max(0.0001, 1 - a * a));
        const mid = 0.52 - smile * (1 - a * a) + (curious ? 0.04 * a : 0);
        const half = opening * 0.5 * envelope;
        const v = j / rows;
        const y = tongue ? mid - half * 0.75 + (v - 0.5) * half * (happy ? 0.65 : 0.001) * Math.sqrt(Math.max(0.0001, 1 - u * u)) : mid + (2 * v - 1) * half;
        const p = surface(style, x, y, 1, tongue ? (happy ? 0.01 : -0.012) : 0.006);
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
