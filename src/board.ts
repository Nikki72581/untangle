import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Theme = 'light' | 'dark';

// Matches Sandfall's paper tones (frame / line / yard dot) in each theme.
const PALETTE = {
  light: { face: '#fffaf3', line: '#e4dacb', dot: '#e3d8c8', shadow: 'rgba(70,45,20,0.28)' },
  dark: { face: '#5e564c', line: '#72695e', dot: '#81776b', shadow: 'rgba(0,0,0,0.6)' },
};

function faceTexture(N: number, theme: Theme, grid: boolean) {
  const p = PALETTE[theme];
  const cell = Math.max(24, Math.min(64, Math.floor(2048 / N)));
  const c = document.createElement('canvas');
  c.width = c.height = cell * N;
  const g = c.getContext('2d')!;
  g.fillStyle = p.face;
  g.fillRect(0, 0, c.width, c.height);
  if (!grid) return finish(c);
  g.strokeStyle = p.line;
  g.lineWidth = 2;
  for (let i = 1; i < N; i++) {
    g.beginPath();
    g.moveTo(i * cell, 4);
    g.lineTo(i * cell, c.height - 4);
    g.moveTo(4, i * cell);
    g.lineTo(c.width - 4, i * cell);
    g.stroke();
  }
  g.fillStyle = p.dot;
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
export function buildCube(N: number, size: number, theme: Theme, grid: boolean) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const core = new THREE.Mesh(new RoundedBoxGeometry(N, N, N, 4, 0.18), mat);

  const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size * 2.2, size * 2.2), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -size / 2 - 0.9;

  const setLook = (t: Theme, showGrid: boolean) => {
    mat.map?.dispose();
    mat.map = faceTexture(N, t, showGrid);
    mat.needsUpdate = true;
    shadowMat.map?.dispose();
    shadowMat.map = shadowTexture(PALETTE[t].shadow);
    shadowMat.needsUpdate = true;
  };
  setLook(theme, grid);

  return { core, shadow, setLook };
}
