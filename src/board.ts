import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Theme = 'light' | 'dark';
export type MaterialId = 'paper' | 'garden' | 'wood' | 'stone' | 'frost';
export const MATERIALS: { id: MaterialId; name: string }[] = [
  { id: 'paper', name: 'Classic paper' }, { id: 'garden', name: 'Garden hedge' },
  { id: 'wood', name: 'Warm wood' }, { id: 'stone', name: 'Soft stone' },
  { id: 'frost', name: 'Frosted glass' },
];
export const materialById = (id: string | null) => MATERIALS.find(m => m.id === id) ?? MATERIALS[0];

// Matches Sandfall's paper tones (frame / line / yard dot) in each theme.
const PALETTE = {
  light: { face: '#fffaf3', line: '#e4dacb', dot: '#e3d8c8', shadow: 'rgba(70,45,20,0.28)' },
  dark: { face: '#5e564c', line: '#72695e', dot: '#81776b', shadow: 'rgba(0,0,0,0.6)' },
};

const SURFACES = {
  garden: { light: ['#c5d9ac', '#728c58', '#96ae79', '#e4efd0'], dark: ['#435840', '#2d412c', '#6b865b', '#95ab7b'], roughness: 0.96 },
  wood: { light: ['#e3c8a6', '#b88f65', '#cba67e', '#f5dfbe'], dark: ['#69503b', '#493829', '#93714e', '#b09372'], roughness: 0.82 },
  stone: { light: ['#d5d5cf', '#a2a59d', '#bcc0b6', '#f4f2e9'], dark: ['#535b5c', '#333e40', '#78817f', '#a0aaa5'], roughness: 0.94 },
  frost: { light: ['#d7e9e8', '#a7c8cf', '#c3dfe0', '#f6ffff'], dark: ['#435c65', '#2d424c', '#69878e', '#a8c7c7'], roughness: 0.48 },
};

// Procedural, opaque surface textures: no downloads and no geometry changes.
// A fixed seed makes changing settings or themes visually consistent.
function paintSurface(g: CanvasRenderingContext2D, size: number, theme: Theme, id: Exclude<MaterialId, 'paper'>) {
  const [base, shade, mid, light] = SURFACES[id][theme];
  let seed = 0x9e3779b9;
  const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  if (id === 'garden') {
    const count = Math.min(1800, Math.max(260, Math.round(size * size / 1000)));
    for (let i = 0; i < count; i++) {
      const x = rand() * size, y = rand() * size, angle = rand() * Math.PI * 2;
      const r = size * (0.015 + rand() * 0.017);
      g.save(); g.translate(x, y); g.rotate(angle);
      g.fillStyle = [shade, mid, light][Math.floor(rand() * 3)];
      g.globalAlpha = 0.48;
      g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.75, r, 0); g.quadraticCurveTo(0, r * 0.75, -r, 0); g.fill();
      g.strokeStyle = shade; g.globalAlpha = 0.25; g.lineWidth = Math.max(0.7, size / 1700);
      g.beginPath(); g.moveTo(-r * 0.65, 0); g.lineTo(r * 0.65, 0); g.stroke();
      g.restore();
    }
  } else if (id === 'wood') {
    for (let i = 0; i < 100; i++) {
      const y = rand() * size, a = size * (0.004 + rand() * 0.018);
      g.strokeStyle = rand() < 0.55 ? shade : light; g.globalAlpha = 0.2 + rand() * 0.15;
      g.lineWidth = Math.max(0.8, rand() * size * 0.004);
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(size * .25, y + a, size * .7, y - a, size, y + a * .4); g.stroke();
    }
  } else {
    const count = id === 'stone' ? 850 : 420;
    for (let i = 0; i < count; i++) {
      const x = rand() * size, y = rand() * size, r = size * (0.001 + rand() * (id === 'stone' ? .013 : .025));
      g.fillStyle = [shade, mid, light][Math.floor(rand() * 3)]; g.globalAlpha = id === 'stone' ? .17 : .09;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    if (id === 'frost') {
      const glow = g.createLinearGradient(0, 0, size, size);
      glow.addColorStop(0, light); glow.addColorStop(.55, base); glow.addColorStop(1, shade);
      g.globalAlpha = .35; g.fillStyle = glow; g.fillRect(0, 0, size, size);
    }
  }
  g.globalAlpha = 1;
}

function faceTexture(N: number, theme: Theme, grid: boolean, material: MaterialId) {
  const p = PALETTE[theme];
  const cell = Math.max(24, Math.min(64, Math.floor(2048 / N)));
  const c = document.createElement('canvas');
  c.width = c.height = cell * N;
  const g = c.getContext('2d')!;
  g.fillStyle = p.face;
  g.fillRect(0, 0, c.width, c.height);
  if (material !== 'paper') paintSurface(g, c.width, theme, material);
  if (!grid) return finish(c);
  g.strokeStyle = material === 'paper' ? p.line : theme === 'light' ? 'rgba(35,40,31,.20)' : 'rgba(245,245,230,.22)';
  g.lineWidth = 2;
  for (let i = 1; i < N; i++) {
    g.beginPath();
    g.moveTo(i * cell, 4);
    g.lineTo(i * cell, c.height - 4);
    g.moveTo(4, i * cell);
    g.lineTo(c.width - 4, i * cell);
    g.stroke();
  }
  g.fillStyle = material === 'paper' ? p.dot : theme === 'light' ? 'rgba(35,40,31,.18)' : 'rgba(245,245,230,.25)';
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      g.beginPath();
      g.arc((i + 0.5) * cell, (j + 0.5) * cell, cell / 20, 0, Math.PI * 2);
      g.fill();
    }
  }
  return finish(c);
}

function finish(c: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function shadowTexture(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * A soft, paper-coloured cube with a faint N×N cell grid on every face
 * (the grid can be switched off in Settings).
 * `core` is built in cell units (side N) and gets scaled by the caller;
 * `shadow` is in world units, for a cube that appears `size` wide.
 */
export function buildCube(N: number, size: number, theme: Theme, grid: boolean, material: MaterialId = 'paper') {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const core = new THREE.Mesh(new RoundedBoxGeometry(N, N, N, 4, 0.18), mat);

  const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size * 2.2, size * 2.2), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -size / 2 - 0.9;

  let currentLook = '';
  const setLook = (t: Theme, showGrid: boolean, surface: MaterialId = material) => {
    const look = `${t}:${showGrid}:${surface}`;
    if (look === currentLook) return;
    currentLook = look;
    mat.map?.dispose();
    mat.map = faceTexture(N, t, showGrid, surface);
    mat.roughness = surface === 'paper' ? 0.95 : SURFACES[surface].roughness;
    mat.needsUpdate = true;
    shadowMat.map?.dispose();
    shadowMat.map = shadowTexture(PALETTE[t].shadow);
    shadowMat.needsUpdate = true;
  };
  setLook(theme, grid);

  return { core, shadow, setLook };
}
