import * as THREE from 'three';

export type PieceStyle = 'classic' | 'caterpillar' | 'snake';
export const PIECE_STYLES: { id: PieceStyle; name: string; description: string }[] = [
  { id: 'classic', name: 'Classic arrows', description: 'Clean and familiar' },
  { id: 'caterpillar', name: 'Caterpillars', description: 'Round, little garden friends' },
  { id: 'snake', name: 'Little snakes', description: 'Sleek, playful explorers' },
];
export const pieceStyleById = (id: string | null): PieceStyle => PIECE_STYLES.find(s => s.id === id)?.id ?? 'classic';

export type Expression = 'calm' | 'blink' | 'worried' | 'happy';

// Each expression is a small, shared decal, rather than individual meshes for
// eyes, pupils, mouth and cheeks. One extra draw call per creature.
const textures = new Map<string, THREE.CanvasTexture>();
export function faceTexture(style: Exclude<PieceStyle, 'classic'>, expression: Expression) {
  const key = style + ':' + expression;
  const cached = textures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const snake = style === 'snake';
  // The upper edge of the decal points in the direction of travel.
  // Keep the eyes forward of the head center so the direction reads at a glance.
  const eyeY = 49, eyeX = snake ? 31 : 34;
  const ellipse = (x: number, y: number, rx: number, ry: number, fill: string) => {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  };
  const curve = (color: string, width: number, path: () => void) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); path(); ctx.stroke();
  };
  for (const sign of [-1, 1]) {
    const x = 64 + sign * eyeX;
    if (expression === 'blink' || expression === 'happy') {
      curve('#28332f', 5, () => { ctx.moveTo(x - 9, eyeY + 1); ctx.quadraticCurveTo(x, eyeY + (expression === 'happy' ? -11 : 4), x + 9, eyeY + 1); });
    } else {
      ellipse(x, eyeY, 12, 15, '#fff9e9');
      ellipse(x, eyeY - 2, snake ? 5.5 : 8, 10, '#26332e');
      ellipse(x - 2, eyeY - 6, 2.6, 3, '#ffffff');
    }
    if (expression === 'worried') {
      curve('#35423b', 4, () => { ctx.moveTo(x - 8, eyeY - 19 + sign * 4); ctx.lineTo(x + 8, eyeY - 19 - sign * 4); });
    }
    ellipse(x + sign * 4, 65, 8, 4, 'rgba(229,125,119,.67)');
  }
  if (snake) {
    ellipse(57, 24, 2.6, 3, '#36443a');
    ellipse(71, 24, 2.6, 3, '#36443a');
  }
  if (expression === 'worried') ellipse(64, 33, 5, 6, '#35423b');
  else curve('#35423b', 4, () => { ctx.moveTo(56, 34); ctx.quadraticCurveTo(64, expression === 'happy' ? 47 : 42, 72, 34); });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textures.set(key, texture);
  return texture;
}

// An opaque head and a thin transparent face decal preserve picking and depth.
export const faceGeometry = (() => {
  const geometry = new THREE.PlaneGeometry(0.49, 0.52);
  geometry.rotateX(-Math.PI / 2);
  geometry.rotateY(Math.PI);
  return geometry;
})();

export const snakeHeadGeometry = (() => {
  const geometry = new THREE.SphereGeometry(1, 16, 12);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const z = positions.getZ(i);
    positions.setX(i, positions.getX(i) * (1 - Math.max(0, z) * 0.34));
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
})();

/** Radius profile along the existing centerline (0 tail, 1 head). */
export function creatureRadius(style: PieceStyle, s: number, length: number) {
  if (style === 'classic') return 0.16;
  const taper = Math.min(1, Math.max(0, s) / (style === 'snake' ? Math.min(1.2, length * 0.65) : 0.22));
  if (style === 'snake') return 0.175 * (0.30 + 0.70 * taper);
  // Soft scallops suggest a caterpillar's segments without more meshes.
  return 0.194 * (0.68 + 0.32 * taper) * (0.89 + 0.11 * Math.cos(s * Math.PI * 2 / 0.36));
}
