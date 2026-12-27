import * as THREE from 'three';

let room: THREE.Texture | null = null;

/** A bright sweet shop to reflect in glossy pieces: soft windows all round, warm above and cooler below.
 * Drawn once in code and shared; three.js blurs it to suit each surface. */
export function shopLight() {
  if (room) return room;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const wall = g.createLinearGradient(0, 0, 0, 256);
  wall.addColorStop(0, '#fff6ea'); wall.addColorStop(0.3, '#8d8480'); wall.addColorStop(0.6, '#575152'); wall.addColorStop(1, '#6e6460');
  g.fillStyle = wall;
  g.fillRect(0, 0, 512, 256);
  // Windows, higher and lower in turn, so there is a highlight from any side.
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(255,255,255,.8)'; g.shadowBlur = 10;
  for (let i = 0; i < 6; i++) {
    const x = i * 85 + 14, y = i % 2 ? 62 : 96;
    g.beginPath(); g.roundRect(x, y, 40, 46, 8); g.fill();
  }
  room = new THREE.CanvasTexture(c);
  room.colorSpace = THREE.SRGBColorSpace;
  room.mapping = THREE.EquirectangularReflectionMapping;
  return room;
}
