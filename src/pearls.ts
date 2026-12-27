import * as THREE from 'three';
import { allCells, axisOf } from './cube.ts';
import type { V3 } from './cube.ts';

const COLORS = ['#e8394a', '#f58a1f', '#f3bf1c', '#57ae3f', '#2f86d8', '#8a48c4'];
export const PEARL_LIMIT = 320;

export interface PearlPlacement { position: V3; radius: number; color: number }

/** Where the sugar pearls sit: a few, always in a cell's corner, clear of the pieces' path down its middle. */
export function pearlLayout(N: number): PearlPlacement[] {
  let seed = (0x2545f491 ^ (N * 7919)) >>> 0;
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const cells = allCells(N), share = Math.min(0.5, PEARL_LIMIT * 0.85 / cells.length);
  const pearls: PearlPlacement[] = [];
  for (const { p, n } of cells) {
    if (random() > share || pearls.length >= PEARL_LIMIT) continue;
    const a = axisOf(n), position: V3 = [p[0] / 2, p[1] / 2, p[2] / 2];
    for (const k of [(a + 1) % 3, (a + 2) % 3]) position[k] += (random() < 0.5 ? -1 : 1) * (0.29 + random() * 0.08);
    const radius = 0.042 + random() * 0.014;
    position[a] += n[a] * radius * 0.45;
    pearls.push({ position, radius, color: Math.floor(random() * COLORS.length) });
  }
  return pearls;
}

/** Tiny round sweets pressed into the icing. Purely decoration: taps pass through them. */
export function buildPearls(N: number, gloss: THREE.Texture | null) {
  const layout = pearlLayout(N);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.25, envMap: gloss, envMapIntensity: 0.9 });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), material, layout.length);
  const place = new THREE.Matrix4(), color = new THREE.Color();
  layout.forEach((pearl, i) => {
    mesh.setMatrixAt(i, place.makeScale(pearl.radius, pearl.radius, pearl.radius).setPosition(...pearl.position));
    mesh.setColorAt(i, color.set(COLORS[pearl.color]));
  });
  mesh.raycast = () => {};
  return mesh;
}
