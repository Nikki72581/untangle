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

/** Raise smooth mounds on a unit sphere, around directions given in head-rig space
 * (so features line up with the eyes and cheeks placed by faceGeometry). */
function sculpt(geometry: THREE.BufferGeometry, style: Creature, mounds: { at: [number, number, number]; height: number; width: number }[]) {
  const { position, scale } = HEAD_PLACEMENT[style];
  const centers = mounds.map(m => ({
    dir: new THREE.Vector3((m.at[0] - position[0]) / scale[0], (m.at[1] - position[1]) / scale[1], (m.at[2] - position[2]) / scale[2]).normalize(),
    height: m.height, width: m.width,
  }));
  const p = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    n.copy(v).normalize();
    let bump = 0;
    for (const c of centers) bump += c.height * Math.exp(-(1 - n.dot(c.dir)) / c.width);
    v.addScaledVector(n, bump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
}

/** Fill local geometry with palette-relative color, rather than replacing the palette. */
export function shadeSkin(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  const rgb = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) rgb.set(skinTone(p.getY(i)), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

export const caterpillarHeadGeometry = (() => {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  // Soft brows that tuck in behind the eyes, and round cheeks under them.
  const mounds: { at: [number, number, number]; height: number; width: number }[] = [];
  for (const side of [-1, 1]) {
    mounds.push({ at: [side * 0.12, 0.29, 0.07], height: 0.12, width: 0.01 });
    mounds.push({ at: [side * 0.2, 0.15, 0.2], height: 0.06, width: 0.02 });
  }
  sculpt(geometry, 'caterpillar', mounds);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return shadeSkin(geometry);
})();
export const snakeHeadGeometry = (() => {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  // Ridged brows over the eyes (like a snake's supraocular scales) and a slight
  // bulge at the jaw hinge, so the head has planes for the light to catch.
  const mounds: { at: [number, number, number]; height: number; width: number }[] = [];
  for (const side of [-1, 1]) {
    mounds.push({ at: [side * 0.13, 0.25, 0.09], height: 0.18, width: 0.01 });
    mounds.push({ at: [side * 0.23, 0.08, -0.04], height: 0.05, width: 0.03 });
  }
  sculpt(geometry, 'snake', mounds);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    // Broad jaw behind the eyes, narrowed neck and a defined rounded snout.
    p.setX(i, p.getX(i) * (1 - Math.max(0, z) * 0.32 - Math.max(0, -z) * 0.16));
    p.setY(i, p.getY(i) * (1 - Math.max(0, z) * 0.22));
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return shadeSkin(geometry);
})();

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
  const iris = snake ? '#8a7a2e' : '#4a3626';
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
        [x + 0.05, y + 0.018, z + 0.025]], 0.011, ink);
    } else {
      // Sclera, slightly sunk into the head, shaded towards the socket.
      oval(x, y - 0.006, z, 0.068, 0.062, 0.074, '#fff6e4', 14, 0.42, inward);
      // Colored iris with a darker pupil and two catch-lights.
      const irisR = [snake ? 0.036 : 0.044, 0.032, 0.046];
      oval(x, y + 0.038, z + 0.036, irisR[0], irisR[1], irisR[2], iris, 12);
      oval(x, y + 0.047, z + 0.046, snake ? 0.012 : 0.026, snake ? 0.03 : 0.024, 0.04, ink, 10);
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
        [x + 0.036, y + 0.047, z - 0.05]], 0.009, ink);
    }
    if (!snake) {
      // Small integrated blush and two curved feelers with rounded ends.
      oval(side * 0.232, 0.16, 0.185, 0.034, 0.018, 0.035, '#d99686', 10);
      tube([[side * 0.115, 0.218, -0.105], [side * 0.15, 0.335, -0.10],
        [side * 0.176, 0.394, -0.065]], 0.022, '#7f9070');
      oval(side * 0.176, 0.394, -0.065, 0.039, 0.039, 0.039, '#dcc893', 12);
    } else {
      // Nostrils: small dark pits, darker on the inside.
      oval(side * 0.054, 0.149, 0.351, 0.015, 0.010, 0.019, ink, 8);
    }
  }
  const noseZ = snake ? 0.398 : 0.348;
  const mouthY = snake ? 0.105 : 0.135;
  if (expression === 'worried') {
    oval(0, mouthY, noseZ + 0.007, 0.023, 0.026, 0.012, ink, 8);
  } else {
    // A tiny curved smile across the front of the snout.
    tube([[-0.066, mouthY + 0.012, noseZ - 0.015],
      [0, mouthY - (expression === 'happy' ? 0.029 : 0.015), noseZ + 0.014],
      [0.066, mouthY + 0.012, noseZ - 0.015]], 0.009, ink);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not merge creature facial geometry');
  merged.computeBoundingSphere();
  faces.set(key, merged);
  return merged;
}
