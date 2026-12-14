import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type PieceStyle = 'classic' | 'caterpillar' | 'snake';
export const PIECE_STYLES: { id: PieceStyle; name: string; description: string }[] = [
  { id: 'classic', name: 'Classic arrows', description: 'Clean and familiar' },
  { id: 'caterpillar', name: 'Caterpillars', description: 'Plump segments and little feelers' },
  { id: 'snake', name: 'Little snakes', description: 'Sculpted heads and subtle scales' },
];
export const pieceStyleById = (id: string | null): PieceStyle => PIECE_STYLES.find(s => s.id === id)?.id ?? 'classic';
export type Expression = 'calm' | 'blink' | 'worried' | 'happy';
type Creature = Exclude<PieceStyle, 'classic'>;

/** Multiply the chosen palette color with dorsal/ventral shading. The darker
 * underside stands in for ambient occlusion against the cube, which the scene's
 * soft lighting doesn't provide, so the bodies read as round rather than flat. */
export function skinTone(up: number, detail = 0): [number, number, number] {
  const belly = Math.pow(Math.max(0, -up), 1.4);
  const crown = Math.pow(Math.max(0, up), 1.8);
  const value = 0.9 + crown * 0.2 - belly * 0.36 + detail;
  return [value + belly * 0.05, value + belly * 0.015, value - belly * 0.04];
}

/** Where each creature's head sits on the head rig (+Z forward, +Y away from the cube). */
export const HEAD_PLACEMENT = {
  snake: { position: [0, 0.048, 0.035], scale: [0.275, 0.22, 0.385] },
  caterpillar: { position: [0, 0.048, 0.035], scale: [0.285, 0.25, 0.335] },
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
    out.x *= 1 - Math.max(0, z) * 0.32 - Math.max(0, -z) * 0.16;
    out.y *= 1 - Math.max(0, z) * 0.22;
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

/** The snout window, as directions (x/z, y/z) from the head's centre. The finer
 * skinFeatureGeometry patch covers it, so the head leaves a hole there. */
const SNOUT_WINDOW: Record<Creature, { x0: number; x1: number; y0: number; y1: number }> = {
  snake: { x0: -0.55, x1: 0.55, y0: -0.2, y1: 0.85 },
  caterpillar: { x0: -0.42, x1: 0.42, y0: -0.05, y1: 0.9 },
};
const inSnout = (style: Creature, d: THREE.Vector3) => {
  const w = SNOUT_WINDOW[style];
  return d.z > 0.05 && d.x / d.z > w.x0 && d.x / d.z < w.x1 && d.y / d.z > w.y0 && d.y / d.z < w.y1;
};

function headGeometry(style: Creature) {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const p = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const inside: boolean[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inside.push(inSnout(style, v));
    headSurface(style, v, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Open the snout so the carved patch (mouth, nostrils) isn't hidden behind it.
  // Triangles straddling the window edge stay, and the patch overlaps them.
  const index = geometry.getIndex()!.array;
  const kept: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    if (!(inside[index[t]] && inside[index[t + 1]] && inside[index[t + 2]])) kept.push(index[t], index[t + 1], index[t + 2]);
  }
  geometry.setIndex(kept);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return shadeSkin(geometry);
}
export const caterpillarHeadGeometry = headGeometry('caterpillar');
export const snakeHeadGeometry = headGeometry('snake');

/** Body radius from tail to head. All shapes stay inside a single grid cell. */
export function creatureRadius(style: PieceStyle, s: number, length: number) {
  if (style === 'classic') return 0.16;
  const t = Math.min(1, Math.max(0, s) / (style === 'snake' ? Math.min(1.4, length * 0.72) : 0.24));
  const ease = t * t * (3 - 2 * t);
  if (style === 'snake') {
    const neck = Math.max(0, 1 - (length - s) / 0.38);
    return 0.205 * (0.17 + 0.83 * ease) * (1 - 0.16 * neck);
  }
  // Full lobes and narrow soft folds, not a chain of intersecting spheres.
  const segment = Math.pow(0.5 + 0.5 * Math.cos(s * Math.PI * 2 / 0.42), 0.65);
  return (0.157 + 0.069 * segment) * (0.64 + 0.36 * ease);
}

export const creatureThickness = (style: PieceStyle) => style === 'classic' ? 0.2 : style === 'snake' ? 0.86 : 0.96;

const SNAKE_NOSTRIL = { x: 0.054, y: 0.149 };
const CATERPILLAR_NOSE = { y: 0.178, r: 0.026 };
const mouthPlacement = (style: Creature) => style === 'snake' ? { y: 0.105, z: 0.398, w: 0.066 } : { y: 0.135, z: 0.348, w: 0.06 };
const gauss = (d: number, sigma: number) => Math.exp(-(d / sigma) * (d / sigma));
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far to push the skin out (+) or in (-) at a point on the snout, and how
 * much to darken it there (1 = unchanged). Coordinates are head-rig x and y. */
function sculptSnout(style: Creature, expression: Expression, x: number, y: number): { push: number; shade: number } {
  const m = mouthPlacement(style);
  let push = 0;
  let shade = 1;
  const w = m.w;
  const xc = Math.max(-w, Math.min(w, x));
  const across = 1 - (xc / w) * (xc / w); // 1 at the middle of the mouth, 0 at its corners
  const beyond = Math.abs(x) - Math.abs(xc); // distance past a corner
  if (expression === 'worried') {
    // A small pursed "o": a soft rim around a shadowed opening.
    const r = Math.hypot(x / 0.016, (y - m.y) / 0.02);
    const inside = (1 - r) * 0.018; // > 0 inside the opening
    push += -0.016 * smooth(-0.002, 0.006, inside) + 0.005 * gauss(inside + 0.006, 0.0055);
    shade *= 1 - 0.75 * smooth(-0.003, 0.006, inside);
  } else if (expression === 'happy') {
    // An open smile: a deep crescent between an arched upper lip and a full lower lip.
    const upper = m.y + 0.01 - 0.012 * across;
    const lower = m.y + 0.008 - 0.056 * across;
    const inside = Math.min(upper - y, y - lower) - beyond; // > 0 inside the opening
    push += -0.02 * smooth(-0.003, 0.009, inside) + 0.0045 * gauss(inside + 0.0065, 0.0058);
    shade *= 1 - 0.84 * smooth(-0.003, 0.006, inside);
  } else {
    // Closed smile: a soft groove with gently rolled lips either side.
    const curve = m.y + 0.012 - 0.027 * across;
    const dy = y - curve;
    const d = Math.hypot(dy, beyond);
    const fade = gauss(beyond, 0.008);
    push += -0.009 * gauss(d, 0.008) + (0.0042 * gauss(dy - 0.0135, 0.0085) + 0.0036 * gauss(dy + 0.0145, 0.009)) * fade;
    shade *= 1 - 0.5 * gauss(d, 0.0075);
  }
  // Smiles get dimples at the corners and a slight lift of the cheeks below and beyond them.
  const cornerY = m.y + 0.012;
  for (const side of expression === 'worried' ? [] : [-1, 1]) {
    const corner = Math.hypot(x - side * w * 1.02, y - cornerY);
    push += -0.0035 * gauss(corner, 0.0075) + 0.003 * gauss(Math.hypot(x - side * (w + 0.018), y - cornerY + 0.004), 0.012);
    shade *= 1 - 0.18 * gauss(corner, 0.006);
  }
  if (style === 'snake') {
    // Nostrils: small pits with a raised rim.
    for (const side of [-1, 1]) {
      const r = Math.hypot(x - side * SNAKE_NOSTRIL.x, (y - SNAKE_NOSTRIL.y) * 1.3);
      push += -0.011 * gauss(r, 0.0062) + 0.0035 * gauss(r - 0.011, 0.0045);
      shade *= 1 - 0.7 * gauss(r, 0.0058);
    }
  } else {
    // A small rounded button nose, with a soft shadow tucked under it.
    const r = Math.hypot(x, (y - CATERPILLAR_NOSE.y) * 1.2);
    push += 0.02 * gauss(r, CATERPILLAR_NOSE.r);
    shade *= 1 - 0.22 * gauss(Math.hypot(x * 0.8, y - CATERPILLAR_NOSE.y + 0.026), 0.012);
  }
  return { push, shade };
}

/**
 * The snout, re-sculpted in finer detail: a patch that follows the head's own
 * surface and carves the mouth, nostrils and nose into it. It is drawn with the
 * body material, so it takes the palette color and sheen or gloss and blends
 * into the head without a visible edge. Vertex colors only add shading.
 */
const skinFeatures = new Map<string, THREE.BufferGeometry>();
export function skinFeatureGeometry(style: Creature, expression: Expression): THREE.BufferGeometry {
  const key = style + ':' + (expression === 'blink' ? 'calm' : expression);
  const cached = skinFeatures.get(key);
  if (cached) return cached;
  const { position, scale } = HEAD_PLACEMENT[style];
  const cols = 60;
  const rows = 52;
  const { x0, x1, y0, y1 } = SNOUT_WINDOW[style];
  const count = (cols + 1) * (rows + 1);
  const pos = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      headSurface(style, dir.set(x0 + (x1 - x0) * i / cols, y0 + (y1 - y0) * j / rows, 1), v);
      pos.set([v.x * scale[0] + position[0], v.y * scale[1] + position[1], v.z * scale[2] + position[2]], (j * (cols + 1) + i) * 3);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Push along the surface normal. A hair of lift keeps the patch just in front of the head.
  const normal = geometry.getAttribute('normal');
  const rgb = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1];
    const sculpted = sculptSnout(style, expression, x, y);
    // Fade the sculpting out towards the patch border, so it meets the head seamlessly.
    const i = k % (cols + 1), j = Math.floor(k / (cols + 1));
    const edge = smooth(2, 9, Math.min(i, cols - i, j, rows - j));
    const push = sculpted.push * edge;
    const shade = 1 - (1 - sculpted.shade) * edge;
    const lift = 0.0006 + push;
    pos[k * 3] += normal.getX(k) * lift;
    pos[k * 3 + 1] += normal.getY(k) * lift;
    pos[k * 3 + 2] += normal.getZ(k) * lift;
    const [r, g, b] = skinTone((y - position[1]) / scale[1]);
    // Shadowed hollows lean warm, like light scattering in skin.
    rgb.set([r * shade, g * (0.12 + 0.88 * shade) * shade, b * (0.1 + 0.9 * shade) * shade], k * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  skinFeatures.set(key, geometry);
  return geometry;
}

/** Shared solid facial parts, merged into one draw call per head.
 * +Z is forward, +Y is away from the cube. Parts follow the curved head
 * surface instead of floating on a flat overlay. Each part carries baked
 * shading (lighter on top, darker underneath and where it meets the head),
 * so eyes and feelers look round even in the scene's soft light.
 */
const faces = new Map<string, THREE.BufferGeometry>();
export function faceGeometry(style: Creature, expression: Expression): THREE.BufferGeometry {
  const key = style + ':' + expression;
  const cached = faces.get(key);
  if (cached) return cached;
  const snake = style === 'snake';
  const parts: THREE.BufferGeometry[] = [];
  /** Color a part with a top-lit gradient; `depth` darkens the side facing into the head. */
  const add = (g: THREE.BufferGeometry, color: string, depth = 0, into?: THREE.Vector3) => {
    const solid = new THREE.Color(color);
    const n = g.getAttribute('normal');
    const colors = new Float32Array(n.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i);
      let k = 0.84 + 0.2 * v.y + 0.06 * v.z;
      if (into) k -= depth * Math.max(0, v.dot(into));
      colors[i * 3] = solid.r * k; colors[i * 3 + 1] = solid.g * k; colors[i * 3 + 2] = solid.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const oval = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, detail = 12, depth = 0, into?: THREE.Vector3) => {
    const g = new THREE.SphereGeometry(1, detail * 2, detail);
    g.scale(sx, sy, sz); g.translate(x, y, z); add(g, color, depth, into);
  };
  const tube = (coords: number[][], radius: number, color: string) => {
    const curve = new THREE.CatmullRomCurve3(coords.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    add(new THREE.TubeGeometry(curve, 12, radius, 8, false), color);
  };
  const ink = '#1f2a26';
  // Softer warm brown for lids and brows, so no harsh black lines on the face.
  const line = '#5a3b30';
  const iris = snake ? ['#4d6a2c', '#a4ad4c'] : ['#3a2416', '#86552f'];
  const closed = expression === 'happy' || expression === 'blink';
  for (const side of [-1, 1]) {
    const x = side * (snake ? 0.143 : 0.145);
    const y = snake ? 0.211 : 0.251;
    const z = snake ? 0.155 : 0.15;
    // Direction from the eye back into the head, for the socket shadow.
    const inward = new THREE.Vector3(-side * 0.6, -0.55, -0.6).normalize();
    if (closed) {
      tube([[x - 0.05, y + 0.018, z + 0.025],
        [x, y + (expression === 'happy' ? 0.046 : 0.022), z + 0.045],
        [x + 0.05, y + 0.018, z + 0.025]], 0.011, line);
    } else {
      // Sclera, slightly sunk into the head, shaded towards the socket.
      oval(x, y - 0.006, z, 0.068, 0.062, 0.074, '#fff6e4', 14, 0.42, inward);
      // Colored iris with a darker pupil and two catch-lights.
      // Big round iris with a darker outer ring and a lighter centre, then a round pupil.
      const irisR = [0.045, 0.034, 0.047];
      oval(x, y + 0.038, z + 0.036, irisR[0], irisR[1], irisR[2], iris[0], 14);
      oval(x, y + 0.041, z + 0.04, irisR[0] * 0.8, irisR[1] * 0.8, irisR[2] * 0.85, iris[1], 14);
      oval(x, y + 0.047, z + 0.046, 0.024, 0.022, 0.04, ink, 12);
      // Catch-lights sit on the iris surface, up and slightly towards the face's centre.
      const glint = (dx: number, dy: number, dz: number, r: number) => {
        const d = new THREE.Vector3(dx * -side, dy, dz).normalize();
        oval(x + irisR[0] * d.x, y + 0.038 + irisR[1] * d.y, z + 0.036 + irisR[2] * d.z, r, r * 0.8, r * 0.6, '#ffffff', 6);
      };
      glint(0.35, 0.8, 0.5, 0.013);
      glint(-0.2, 0.55, 0.8, 0.006);
    }
    if (expression === 'worried') {
      tube([[x - 0.036, y + 0.05, z - 0.05],
        [x, y + 0.066, z - 0.045],
        [x + 0.036, y + 0.047, z - 0.05]], 0.009, line);
    }
    if (!snake) {
      // Small integrated blush and two curved feelers with rounded ends.
      oval(side * 0.232, 0.16, 0.185, 0.034, 0.018, 0.035, '#d99686', 10);
      tube([[side * 0.115, 0.218, -0.105], [side * 0.15, 0.335, -0.10],
        [side * 0.176, 0.394, -0.065]], 0.022, '#7f9070');
      oval(side * 0.176, 0.394, -0.065, 0.039, 0.039, 0.039, '#dcc893', 12);
    }
  }
  // The mouth and nostrils are carved into the skin (skinFeatureGeometry); only the tongue is separate.
  if (expression === 'happy') {
    const m = mouthPlacement(style);
    // Resting on the floor of the open mouth, so the shadowed opening shows above it.
    oval(0, m.y - 0.036, m.z - 0.013, 0.024, 0.0085, 0.013, '#e08a80', 10);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not merge creature facial geometry');
  merged.computeBoundingSphere();
  faces.set(key, merged);
  return merged;
}
