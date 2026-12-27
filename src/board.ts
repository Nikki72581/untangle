import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Hedge, HEDGE_TINT } from './hedge';
import { shopLight } from './gloss';
import { buildPearls } from './pearls';
import { Cover, ROPE_STROKES, SHEET_STROKES, shadeHedge, shadeSheet } from './cover';
import type { CoverPiece, IceUniforms, SheetFinish } from './cover';

export type Theme = 'light' | 'dark';
/** Cube surfaces. Each theme (src/themes.ts) picks one. */
export type MaterialId = 'paper' | 'garden' | 'wood' | 'stone' | 'frost' | 'icing' | 'neon';

// Notebook paper: the sheet, its ruled lines, the margin, and the pencil grid across the rules.
const PALETTE = {
  light: { face: '#f7ecdc', line: '#8fb0d6', margin: '#e58478', dot: '#b9ac9b', shadow: '78,52,26' },
  dark: { face: '#58585c', line: '#7ba0d6', margin: '#ea7c70', dot: '#98989e', shadow: '0,0,0' },
};

const SURFACES = {
  // Garden's painted moss only shows until the hedge picture has loaded.
  garden: { light: ['#628a4b', '#557c41', '#6b9354', '#86a96c'], dark: ['#32503a', '#2a4531', '#395a40', '#4b6d4e'], roughness: 0.96 },
  // Neon: smoked glass. Near-black indigo in the dark so the tubes' light pools read; pale lilac glass in light mode.
  neon: { light: ['#e9e6f1', '#d6d0e4', '#e1dcec', '#f8f6fc'], dark: ['#15122a', '#0c0a19', '#1c1836', '#2b2552'], roughness: 0.42 },
};
// Procedural, opaque surface textures. Garden also adds a separate leaf mesh.
// A fixed seed makes changing settings or themes visually consistent.
function paintSurface(g: CanvasRenderingContext2D, size: number, theme: Theme, id: Exclude<MaterialId, 'paper' | 'icing' | 'wood' | 'frost' | 'stone'>, N: number) {
  const [base, shade, mid, light] = SURFACES[id][theme];
  let seed = 0x9e3779b9;
  const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  if (id === 'garden') {
    // A few large, faint leaf shapes give texture without the busy foliage bed.
    const count = Math.min(900, Math.max(60, N * N * 3));
    for (let i = 0; i < count; i++) {
      const x = rand() * size, y = rand() * size, angle = rand() * Math.PI * 2;
      const r = size / N * (0.28 + rand() * 0.22);
      g.save(); g.translate(x, y); g.rotate(angle);
      g.fillStyle = [shade, mid, light][Math.floor(rand() * 3)]; g.globalAlpha = 0.3;
      g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.8, r, 0); g.quadraticCurveTo(0, r * 0.8, -r, 0); g.fill();
      g.restore();
    }
  } else {
    // Neon: a soft diagonal sheen across the glass, and nothing else: the light comes from the tubes.
    const sheen = g.createLinearGradient(0, 0, size, size);
    sheen.addColorStop(0, light); sheen.addColorStop(.5, base); sheen.addColorStop(1, shade);
    g.globalAlpha = theme === 'dark' ? .55 : .5; g.fillStyle = sheen; g.fillRect(0, 0, size, size);
  }
  g.globalAlpha = 1;
}

/** A school notebook's page: blue rules on the cell borders (and between them while cells are large)
 * and a red margin. The grid setting adds light pencil lines the other way, making it squared paper. */
function ruledPaper(c: HTMLCanvasElement, g: CanvasRenderingContext2D, N: number, cell: number, theme: Theme, grid: boolean) {
  const p = PALETTE[theme], size = c.width;
  const line = (color: string, width: number, alpha: number, x0: number, y0: number, x1: number, y1: number) => {
    g.strokeStyle = color; g.lineWidth = width; g.globalAlpha = alpha;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  const width = Math.max(1.5, cell / 30);
  for (let i = 1; i < N * 2; i++) {
    const whole = i % 2 === 0;
    if (!whole && N > 8) continue;
    line(p.line, width, whole ? 0.9 : grid ? 0.4 : 0.9, 0, i * cell / 2, size, i * cell / 2);
  }
  if (grid) for (let i = 1; i < N; i++) line(p.dot, width * 0.8, 0.7, i * cell, 0, i * cell, size);
  line(p.margin, width * 1.3, 0.95, size * 0.052, 0, size * 0.052, size);
  g.globalAlpha = 1;
  return c;
}

function faceTexture(N: number, theme: Theme, grid: boolean, material: Exclude<MaterialId, 'icing' | 'wood' | 'frost' | 'stone'>) {
  const p = PALETTE[theme];
  const cell = Math.max(24, Math.min(64, Math.floor(2048 / N)));
  const c = document.createElement('canvas');
  c.width = c.height = cell * N;
  const g = c.getContext('2d')!;
  g.fillStyle = p.face;
  g.fillRect(0, 0, c.width, c.height);
  if (material === 'paper') return finish(ruledPaper(c, g, N, cell, theme, grid));
  paintSurface(g, c.width, theme, material, N);
  if (!grid) return finish(c);
  const neon = material === 'neon';
  g.strokeStyle = neon ? (theme === 'light' ? 'rgba(90,70,150,.16)' : 'rgba(150,130,255,.16)')
    : theme === 'light' ? 'rgba(35,40,31,.20)' : 'rgba(245,245,230,.22)';
  g.lineWidth = 2;
  for (let i = 1; i < N; i++) {
    g.beginPath();
    g.moveTo(i * cell, 4);
    g.lineTo(i * cell, c.height - 4);
    g.moveTo(4, i * cell);
    g.lineTo(c.width - 4, i * cell);
    g.stroke();
  }
  g.fillStyle = neon ? (theme === 'light' ? 'rgba(90,70,150,.16)' : 'rgba(150,130,255,.2)')
    : theme === 'light' ? 'rgba(35,40,31,.18)' : 'rgba(245,245,230,.25)';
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

/** The shadow below the cube takes on the color of the light theme's background. */
const FLOOR_SHADOW: Partial<Record<MaterialId, string>> = { garden: '40,62,18', frost: '24,58,84' };

/** Dark under the cube and gone well before the edge of the screen. `color` is "r,g,b". */
function shadowTexture(color: string, strength: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, fall = (1 - t * t) ** 2;
    grad.addColorStop(t, `rgba(${color},${(strength * fall).toFixed(3)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** A crisper cube, folded like card, with each face's page laid flat so its rules run to the edge.
 * `vary` turns the picture over differently on each face, so one board looks like six. */
function foldedCard(N: number, vary = false) {
  const g: THREE.BufferGeometry = new RoundedBoxGeometry(N, N, N, 4, vary ? 0.13 : 0.09), p = g.getAttribute('position'), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const across: ((x: number, y: number, z: number) => [number, number])[] = [
    (_, y, z) => [-z, y], (_, y, z) => [z, y], (x, _, z) => [x, -z], (x, _, z) => [x, z], (x, y) => [x, y], (x, y) => [-x, y],
  ];
  for (const { start, count, materialIndex } of g.groups) for (let i = start; i < start + count; i++) {
    const [u, v] = across[materialIndex!](p.getX(i), p.getY(i), p.getZ(i));
    const flip = vary ? materialIndex! : 0;
    uv.setXY(i, (flip & 1 ? -u : u) / N + 0.5, (flip & 2 ? -v : v) / N + 0.5);
  }
  return g;
}

/** Pictures from public/art, each fetched once and kept: `times` is how often it repeats across a face. */
const artwork = new Map<string, Promise<THREE.Texture>>();
function loadArt(name: string, times: number, color = false) {
  let art = artwork.get(name);
  if (!art) {
    art = new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}art/${name}.webp`).then(t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      t.repeat.setScalar(times);
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    // Offline before it was ever fetched: go without, and try again next time.
    art.catch(() => artwork.delete(name));
    artwork.set(name, art);
  }
  return art;
}

/** A cube of paper, icing, wood, ice or stone: soft shadows under the arrows, over a surface with real relief. */
function sheetSurface(cover: Cover, depth: { value: number }, relief: string, times: number, roughness: number, finish: SheetFinish = 'plain', ice?: IceUniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness, metalness: 0 });
  shadeSheet(mat, cover.uniforms, depth, finish, ice);
  mat.addEventListener('dispose', () => { mat.userData.gone = true; if (mat.map instanceof THREE.CanvasTexture) mat.map.dispose(); });
  loadArt(relief, times).then(t => {
    if (mat.userData.gone) return;
    mat.normalMap = t;
    mat.needsUpdate = true;
  }, () => { /* a smooth surface */ });
  return mat;
}

/** Give a sheet its picture. `plain` is the color that stands in until it has loaded. */
function dress(mat: THREE.MeshStandardMaterial, name: string, times: number, plain: string) {
  mat.userData.picture = name;
  mat.map = null;
  mat.color.set(plain);
  loadArt(name, times, true).then(picture => {
    if (mat.userData.gone || mat.userData.picture !== name) return;
    mat.map = picture;
    mat.color.set('#ffffff');
    mat.needsUpdate = true;
  }, () => { /* the plain color stays */ });
}

/** The hedge under the sprigs: a picture of dense boxwood that repeats every few
 * cells. Until it has loaded (or if it can't), the painted moss stands in. */
const HEDGE_CELLS = 3;
let hedgeArt: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;
function hedgeBed(N: number, theme: Theme, cover: Cover) {
  const plain = faceTexture(N, theme, false, 'garden');
  const mat = new THREE.MeshStandardMaterial({ map: plain, roughness: 0.78, metalness: 0 });
  shadeHedge(mat, cover.uniforms, false);
  let gone = false;
  mat.addEventListener('dispose', () => { gone = true; plain.dispose(); });
  const apply = (art: NonNullable<typeof hedgeArt>) => {
    if (gone) return;
    for (const t of [art.map, art.normalMap]) t.repeat.setScalar(N / HEDGE_CELLS);
    Object.assign(mat, art);
    mat.color.set(mat.userData.tint);
    mat.needsUpdate = true;
  };
  mat.userData.tint = '#ffffff';
  if (hedgeArt) apply(hedgeArt);
  else {
    const loader = new THREE.TextureLoader();
    // The app serves the game from a folder, so the address follows Vite's base.
    Promise.all(['hedge', 'hedge-normal'].map(name => loader.loadAsync(`${import.meta.env.BASE_URL}art/garden/${name}.webp`))).then(([map, normalMap]) => {
      map.colorSpace = THREE.SRGBColorSpace;
      for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
      hedgeArt = { map, normalMap };
      apply(hedgeArt);
    }, () => { /* offline before the art was ever fetched: the painted moss stays */ });
  }
  return mat;
}

/**
 * A soft, paper-coloured cube with a faint N×N cell grid on every face
 * (the grid can be switched off in Settings).
 * `core` is built in cell units (side N) and gets scaled by the caller;
 * `shadow` is in world units, for a cube that appears `size` wide.
 */
export function buildCube(N: number, size: number, theme: Theme, grid: boolean, material: MaterialId = 'paper') {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0 });
  const core = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new RoundedBoxGeometry(N, N, N, 4, 0.18), mat);

  const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.75, size * 1.75), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -size / 2 - 0.5;

  const foliage = new THREE.Group();
  let hedge: Hedge | null = null;
  let cover: Cover | null = null;
  let bed: THREE.MeshStandardMaterial | null = null;
  let sheet: THREE.MeshStandardMaterial | null = null;
  let sheetOf: MaterialId | null = null;
  let pearls: ReturnType<typeof buildPearls> | null = null;
  const sheetDepth = { value: 0.4 };
  const ice: IceUniforms = {
    uFrost: { value: null }, uInside: { value: null }, uReady: { value: 0 },
    uDeep: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() }, uRime: { value: new THREE.Color() },
  };
  const box = core.geometry;
  const disposeFoliage = () => {
    hedge?.dispose(); cover?.dispose(); bed?.dispose(); sheet?.dispose();
    if (pearls) { pearls.removeFromParent(); pearls.geometry.dispose(); pearls.material.dispose(); pearls.dispose(); }
    hedge = null; cover = null; bed = null; sheet = null; sheetOf = null; pearls = null;
    core.material = mat;
    if (core.geometry !== box) { core.geometry.dispose(); core.geometry = box; }
  };
  let currentLook = '';
  const setLook = (t: Theme, showGrid: boolean, surface: MaterialId = material) => {
    const look = `${t}:${showGrid}:${surface}`;
    if (look === currentLook) return;
    currentLook = look;
    if (surface === 'garden') {
      if (!hedge) {
        disposeFoliage();
        cover = new Cover(N);
        hedge = new Hedge(N, t, cover);
        bed = hedgeBed(N, t, cover);
        foliage.add(hedge.mesh);
      } else hedge.setTheme(t);
      bed!.userData.tint = HEDGE_TINT[t];
      bed!.color.set(HEDGE_TINT[t]);
      cover!.uniforms.uGrid.value = showGrid ? 0.6 : 0;
    } else if (surface === 'paper') {
      if (!sheet || sheetOf !== 'paper') {
        disposeFoliage();
        cover = new Cover(N, SHEET_STROKES, 40);
        sheet = sheetSurface(cover, sheetDepth, 'classic/paper', 3, 0.95);
        sheetOf = 'paper';
        core.geometry = foldedCard(N);
      }
      sheet.map?.dispose();
      sheet.map = sheet.emissiveMap = faceTexture(N, t, showGrid, 'paper');
      // Light paper skips tone mapping, which would grey it down.
      sheet.toneMapped = t === 'dark';
      sheet.emissive.set(t === 'light' ? '#3a3835' : '#000000');
      sheetDepth.value = t === 'light' ? 0.42 : 0.7;
      sheet.needsUpdate = true;
    } else if (surface === 'icing') {
      if (!sheet || sheetOf !== 'icing') {
        disposeFoliage();
        cover = new Cover(N, ROPE_STROKES, 40);
        sheet = sheetSurface(cover, sheetDepth, 'candy/fondant', 1.4, 0.55, 'grooves');
        sheet.envMap = shopLight();
        sheet.envMapIntensity = 0.3;
        sheetOf = 'icing';
        pearls = buildPearls(N, shopLight());
        foliage.add(pearls);
      }
      // Cream fondant in both themes, so every candy color shows; a little dimmer at night.
      sheet.color.set(t === 'light' ? '#fbead8' : '#eedccb');
      sheet.toneMapped = false;
      sheetDepth.value = t === 'light' ? 0.5 : 0.55;
      cover!.uniforms.uGrid.value = showGrid ? 0.3 : 0;
      sheet.needsUpdate = true;
    } else if (surface === 'wood') {
      if (!sheet || sheetOf !== 'wood') {
        disposeFoliage();
        cover = new Cover(N, SHEET_STROKES, 40);
        sheet = sheetSurface(cover, sheetDepth, 'cabin/grain', 1.6, 0.6, 'grooves');
        sheet.envMap = shopLight();
        sheet.envMapIntensity = 0.22;
        sheetOf = 'wood';
        core.geometry = foldedCard(N, true);
      }
      // Honey maple by day, walnut by night.
      if (t === 'light') dress(sheet, 'cabin/maple', 1, '#e3b172');
      else dress(sheet, 'cabin/walnut', 1, '#74482c');
      sheet.toneMapped = false;
      sheetDepth.value = t === 'light' ? 0.55 : 0.72;
      cover!.uniforms.uGrid.value = showGrid ? 0.55 : 0;
      sheet.needsUpdate = true;
    } else if (surface === 'stone') {
      if (!sheet || sheetOf !== 'stone') {
        disposeFoliage();
        cover = new Cover(N, SHEET_STROKES, 40);
        sheet = sheetSurface(cover, sheetDepth, 'zen/grit', 1.3, 0.92, 'grooves');
        sheetOf = 'stone';
      }
      // Warm sandstone by day, basalt by night.
      if (t === 'light') dress(sheet, 'zen/sandstone', 1.3, '#f0dfc7');
      else dress(sheet, 'zen/basalt', 1.3, '#4c4945');
      sheet.toneMapped = false;
      sheetDepth.value = t === 'light' ? 0.5 : 0.72;
      cover!.uniforms.uGrid.value = showGrid ? (t === 'light' ? 0.36 : 0.55) : 0;
      sheet.needsUpdate = true;
    } else if (surface === 'frost') {
      if (!sheet || sheetOf !== 'frost') {
        disposeFoliage();
        cover = new Cover(N, SHEET_STROKES, 40);
        sheet = sheetSurface(cover, sheetDepth, 'winter/ice', 3, 0.3, 'ice', ice);
        sheet.envMap = shopLight();
        sheetOf = 'frost';
        Promise.all([loadArt('winter/frost', 1), loadArt('winter/inside', 1)]).then(([frost, inside]) => {
          ice.uFrost.value = frost; ice.uInside.value = inside; ice.uReady.value = 1;
        }, () => { /* clear ice, without the frost */ });
      }
      const day = t === 'light';
      ice.uDeep.value.set(day ? '#84b0d2' : '#1b3a5a');
      ice.uCloud.value.set(day ? '#cce3f6' : '#4d7596');
      ice.uRime.value.set(day ? '#ffffff' : '#dceefb');
      sheet.envMapIntensity = day ? 0.4 : 0.32;
      sheet.toneMapped = false;
      sheetDepth.value = day ? 0.5 : 0.62;
      cover!.uniforms.uGrid.value = showGrid ? 0.38 : 0;
      sheet.needsUpdate = true;
    } else disposeFoliage();
    core.material = bed ?? sheet ?? mat;
    if (surface === 'garden' || surface === 'neon') {
      mat.map?.dispose();
      mat.map = faceTexture(N, t, showGrid, surface);
      mat.roughness = SURFACES[surface].roughness;
      mat.needsUpdate = true;
    }
    shadowMat.map?.dispose();
    shadowMat.map = shadowTexture(t === 'light' && FLOOR_SHADOW[surface] || PALETTE[t].shadow, t === 'light' ? 0.5 : 0.75);
    shadowMat.needsUpdate = true;
  };
  setLook(theme, grid);

  const updateFoliage = (dt: number, points: readonly THREE.Vector3[], animate: boolean) => hedge?.update(dt, points, animate);
  /** Shade the surface under the pieces. `light` points from the cube toward the light. */
  const updateCover = (pieces: readonly CoverPiece[], light: THREE.Vector3) => {
    if (!cover) return;
    cover.uniforms.uLight.value.copy(light);
    cover.update(pieces);
  };
  return { core, shadow, foliage, setLook, updateFoliage, updateCover, disposeFoliage };
}
