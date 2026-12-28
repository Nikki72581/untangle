/**
 * The pictures in How to play: small scenes of the real game, drawn when the page opens, so they always match the
 * player's theme and colors. They borrow the game's own renderer, whose canvas is out of sight while a menu page is open.
 */
import * as THREE from 'three';
import { ArrowView } from './arrow';
import { Theme, buildCube } from './board';
import type { V3 } from './cube';
import type { ArrowDef } from './level';
import type { Look } from './themes';

export interface HowStyle { look: Look; theme: Theme; grid: boolean; color(id: number): string; ambient: number; key: number }

const N = 3, SIZE = 4, W = 300, H = 250;
const FRONT: V3 = [0, 0, 1], SIDE: V3 = [1, 0, 0], TOP: V3 = [0, 1, 0];
const piece = (id: number, n: V3, dir: V3, ps: V3[]): ArrowDef => ({ id, dir, cells: ps.map((p) => ({ p, n })) });

const RISING = piece(0, FRONT, [0, 1, 0], [[-2, -2, 3], [-2, 0, 3], [0, 0, 3], [2, 0, 3], [2, 2, 3]]);
const FALLING = piece(1, SIDE, [0, -1, 0], [[3, 2, 2], [3, 2, 0], [3, 0, 0], [3, -2, 0]]);
const ACROSS = piece(2, TOP, [-1, 0, 0], [[2, 3, -2], [2, 3, 0], [0, 3, 0], [-2, 3, 0]]);
/** `out` is how far, in seconds, a piece has slid away. */
const SCENES: Record<string, { pieces: ArrowDef[]; out?: number }> = {
  turn: { pieces: [RISING, FALLING, ACROSS] },
  slide: { pieces: [piece(0, FRONT, [0, 1, 0], [[0, -2, 3], [0, 0, 3], [0, 2, 3]]), FALLING, ACROSS], out: 0.12 },
  // The first one points straight at the second, so the second has to go before it.
  wait: { pieces: [piece(0, FRONT, [1, 0, 0], [[-2, -2, 3], [-2, 0, 3], [0, 0, 3]]), piece(3, FRONT, [0, 1, 0], [[2, -2, 3], [2, 0, 3], [2, 2, 3]])] },
};

let latest = 0;
/** Draws every <canvas data-how="..."> inside `page`. `after` puts the game's own picture back. */
export async function drawHow(page: HTMLElement, renderer: THREE.WebGLRenderer, style: HowStyle, after: () => void) {
  const run = ++latest;
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
  camera.position.set(1, 0.72, 1.35).normalize().multiplyScalar(12.4);
  camera.lookAt(0, -0.12, 0);
  const key = new THREE.DirectionalLight(0xfff4e6, style.key), fill = new THREE.DirectionalLight(0xf0e6ff, 0.45);
  key.position.set(3, 5, 2);
  fill.position.set(-4, -1, 1);
  camera.add(key, fill);
  camera.updateMatrixWorld();

  const shots = [...page.querySelectorAll<HTMLCanvasElement>('canvas[data-how]')].filter((c) => SCENES[c.dataset.how!]).map((canvas) => {
    const { pieces, out = 0 } = SCENES[canvas.dataset.how!], scene = new THREE.Scene(), root = new THREE.Group();
    const cube = buildCube(N, SIZE, style.theme, style.grid, style.look.surface);
    cube.setLook(style.theme, style.grid, style.look.surface);
    const views = pieces.map((p) => new ArrowView(p, N, style.color(p.id), style.look.pieces));
    root.scale.setScalar(SIZE / N);
    root.add(cube.core, cube.foliage, ...views.map((v) => v.group));
    (cube.shadow.material as THREE.MeshBasicMaterial).opacity = 1;
    scene.add(new THREE.AmbientLight(0xfff8ee, style.ambient), camera.clone(), root, cube.shadow);
    if (out) { views[0].exit(); for (let t = 0; t < out; t += 0.02) views[0].update(0.02, false); }
    for (const v of views) v.update(0.001, false);
    return { canvas, scene, root, cube, views };
  });
  await new Promise((done) => setTimeout(done, 80)); // the theme's textures are ready by now, but arrive a moment later
  if (run === latest) {
    renderer.setSize(W, H, false);
    const light = key.position.clone().applyQuaternion(camera.quaternion).normalize();
    for (const { canvas, scene, root, cube, views } of shots) {
      cube.updateCover(views, light);
      renderer.render(scene, camera);
      canvas.width = renderer.domElement.width;
      canvas.height = renderer.domElement.height;
      const c = canvas.getContext('2d')!;
      c.drawImage(renderer.domElement, 0, 0);
      c.scale(canvas.width / W, canvas.height / H);
      const at = (x: number, y: number, z: number) => {
        const p = root.localToWorld(new THREE.Vector3(x / 2, y / 2, z / 2)).project(camera);
        return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H] as const;
      };
      if (canvas.dataset.how === 'turn') turnSign(c);
      if (canvas.dataset.how === 'slide') touch(c, ...at(0, -2, 3));
      if (canvas.dataset.how === 'wait') { badge(c, '1', ...at(2, -2, 3)); badge(c, '2', ...at(-2, -2, 3)); }
    }
    after();
  }
  for (const { cube, views } of shots) {
    for (const v of views) v.dispose();
    cube.disposeFoliage();
    for (const mesh of [cube.core, cube.shadow]) { mesh.geometry.dispose(); (mesh.material as THREE.MeshStandardMaterial).map?.dispose(); mesh.material.dispose(); }
  }
}

// ---------- Signs drawn over the scene: dark with a pale edge, so they show on every theme ----------
const INK = '#23282d', PALE = '#fffdf8';
function twice(c: CanvasRenderingContext2D, draw: () => void, width: number) {
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = PALE; c.lineWidth = width + 5; draw();
  c.strokeStyle = INK; c.lineWidth = width; draw();
}
/** A double-headed arrow curving under the cube. */
function turnSign(c: CanvasRenderingContext2D) {
  twice(c, () => {
    c.beginPath(); c.ellipse(W / 2, H * 0.62, W * 0.4, H * 0.3, 0, Math.PI * 0.84, Math.PI * 0.16, true); c.stroke();
    for (const s of [-1, 1]) {
      const x = W / 2 + s * W * 0.4 * Math.cos(Math.PI * 0.16), y = H * 0.62 + H * 0.3 * Math.sin(Math.PI * 0.16);
      c.beginPath(); c.moveTo(x - s * 15, y - 3); c.lineTo(x, y); c.lineTo(x + s * 1, y + 16); c.stroke();
    }
  }, 6);
}
/** Where to tap: a fingertip's ring. */
function touch(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = 'rgba(255,253,248,.55)'; c.beginPath(); c.arc(x, y, 17, 0, Math.PI * 2); c.fill();
  twice(c, () => { c.beginPath(); c.arc(x, y, 17, 0, Math.PI * 2); c.stroke(); }, 4);
}
function badge(c: CanvasRenderingContext2D, text: string, x: number, y: number) {
  c.fillStyle = INK; c.strokeStyle = PALE; c.lineWidth = 3;
  c.beginPath(); c.arc(x, y, 17, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = PALE; c.font = '700 21px "Cozy Manrope", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, x, y + 1);
}
