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

/** Multiply the chosen palette color with gentle dorsal/ventral shading. */
export function skinTone(up: number, detail = 0): [number, number, number] {
  const belly = Math.pow(Math.max(0, -up), 1.7);
  const crown = Math.pow(Math.max(0, up), 1.6);
  const value = 0.93 + crown * 0.13 - belly * 0.23 + detail;
  return [value + belly * 0.045, value + belly * 0.015, value - belly * 0.035];
}

/** Fill local geometry with palette-relative color, rather than replacing the palette. */
export function shadeSkin(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position');
  const rgb = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) rgb.set(skinTone(p.getY(i)), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geometry;
}

export const caterpillarHeadGeometry = shadeSkin(new THREE.SphereGeometry(1, 24, 16));
export const snakeHeadGeometry = (() => {
  const geometry = new THREE.SphereGeometry(1, 24, 16);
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
 * surface instead of floating on a flat overlay.
 */
const faces = new Map<string, THREE.BufferGeometry>();
export function faceGeometry(style: Creature, expression: Expression): THREE.BufferGeometry {
  const key = style + ':' + expression;
  const cached = faces.get(key);
  if (cached) return cached;
  const snake = style === 'snake';
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string) => {
    const solid = new THREE.Color(color);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = solid.r; colors[i + 1] = solid.g; colors[i + 2] = solid.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const oval = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string) => {
    const g = new THREE.SphereGeometry(1, 12, 8);
    g.scale(sx, sy, sz); g.translate(x, y, z); add(g, color);
  };
  const tube = (coords: number[][], radius: number, color: string) => {
    const curve = new THREE.CatmullRomCurve3(coords.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    add(new THREE.TubeGeometry(curve, 8, radius, 6, false), color);
  };
  const ink = '#26342e';
  const closed = expression === 'happy' || expression === 'blink';
  for (const side of [-1, 1]) {
    const x = side * (snake ? 0.143 : 0.145);
    const y = snake ? 0.211 : 0.251;
    const z = snake ? 0.155 : 0.15;
    if (closed) {
      tube([[x - 0.05, y + 0.018, z + 0.025],
        [x, y + (expression === 'happy' ? 0.046 : 0.022), z + 0.045],
        [x + 0.05, y + 0.018, z + 0.025]], 0.010, ink);
    } else {
      oval(x, y, z, 0.070, 0.065, 0.077, '#fff5df');
      oval(x, y + 0.044, z + 0.040, snake ? 0.025 : 0.042, 0.029, 0.044, ink);
      oval(x - 0.012, y + 0.068, z + 0.050, 0.013, 0.009, 0.013, '#ffffff');
    }
    if (expression === 'worried') {
      tube([[x - 0.036, y + 0.05, z - 0.05],
        [x, y + 0.066, z - 0.045],
        [x + 0.036, y + 0.047, z - 0.05]], 0.009, ink);
    }
    if (!snake) {
      // Small integrated blush and two curved feelers with rounded ends.
      oval(side * 0.209, 0.154, 0.177, 0.034, 0.018, 0.035, '#d99686');
      tube([[side * 0.115, 0.218, -0.105], [side * 0.15, 0.335, -0.10],
        [side * 0.176, 0.394, -0.065]], 0.022, '#78886a');
      oval(side * 0.176, 0.394, -0.065, 0.039, 0.039, 0.039, '#d5c18b');
    } else {
      oval(side * 0.054, 0.149, 0.351, 0.014, 0.010, 0.019, ink);
    }
  }
  const noseZ = snake ? 0.355 : 0.324;
  const mouthY = snake ? 0.105 : 0.135;
  if (expression === 'worried') {
    oval(0, mouthY, noseZ + 0.007, 0.023, 0.026, 0.012, ink);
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
