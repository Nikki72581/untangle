import * as THREE from 'three';
import { V3, eq, exitLine, toWorld } from './cube';
import { shopLight } from './gloss';
import type { ArrowDef } from './level';
import type { CoverPath } from './cover';
import { headGrowth } from './crowded';
import { HEAD_PLACEMENT, CANDY_RADIUS, CUTOUT, isCutout, isRound, NEON_RADIUS, PETAL_STEM_RADIUS, PETAL_LIFT, petalHead, candyHead, creatureRadius, creatureThickness, animatedFaceGeometry, faceWeights, headGesture, FACE_TARGETS, caterpillarHeadGeometry, BEAD, HEAD_RADIUS, CATERPILLAR_SCALE, hasFace, shadeSkin, skinTone } from './creatures';
import type { PieceStyle, FaceActivity, FaceWeights } from './creatures';
import { PIECE_SCALE, ARROW_SCALE, EXIT_START_SPEED, advanceExit, exitOpacity } from './piece-motion';

const LIFT = 0.07; // how far the arrow's centre line sits above the cube face
const SPACING = 0.08; // arc-length distance between shaft cross-sections
const RING = 8; // vertices around each shaft cross-section
const BODY_R = 0.16 * ARROW_SCALE; // half-width of the arrow's shaft
const FLAT = 0.3; // shaft thickness relative to its width (lower = flatter)

const sphereGeo = shadeSkin(new THREE.SphereGeometry(1, 16, 10));
function arrowHead(depth: number, bevel: number, segments: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.44);
  s.lineTo(0.36, -0.06);
  s.quadraticCurveTo(0, 0.04, -0.36, -0.06);
  s.lineTo(0, 0.44);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segments });
  // Shape is drawn in XY pointing +Y; lay it flat so it points +Z with thickness on Y,
  // centred on the shaft's centre line.
  g.rotateX(Math.PI / 2);
  g.translate(0, depth / 2, 0);
  return g;
}
const headGeo = arrowHead(0.05, 0.016, 2);

/** Give a flat cut-out picture coordinates in cells, so its grain matches the strip's. */
function grainCoords(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) uv.set([p.getX(i) + p.getY(i), p.getZ(i)], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const CUTOUT_BEVEL = 0.022;
/** Lay a drawn shape flat, as thick as the strip and centred on it. */
function cutout(shape: THREE.Shape) {
  const depth = (CUTOUT.thick - CUTOUT_BEVEL) * 2;
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: CUTOUT_BEVEL, bevelSize: CUTOUT_BEVEL, bevelOffset: -CUTOUT_BEVEL, bevelSegments: 3, curveSegments: 20 });
  g.rotateX(Math.PI / 2);
  g.translate(0, depth / 2, 0);
  return grainCoords(g);
}
/** A broad arrowhead with softly rounded corners, pointing +Y. */
function roundedHead(tip: number, half: number, back: number, r: number) {
  const s = new THREE.Shape(), corners: [number, number][] = [[0, tip], [half, back], [-half, back]];
  corners.forEach((c, i) => {
    const before = corners[(i + 2) % 3], after = corners[(i + 1) % 3];
    const toward = (to: [number, number]) => { const d = Math.hypot(to[0] - c[0], to[1] - c[1]); return [c[0] + (to[0] - c[0]) / d * r, c[1] + (to[1] - c[1]) / d * r]; };
    const [a, b] = [toward(before), toward(after)];
    if (i) s.lineTo(a[0], a[1]); else s.moveTo(a[0], a[1]);
    s.quadraticCurveTo(c[0], c[1], b[0], b[1]);
  });
  s.closePath();
  return s;
}
const cutoutHeadGeo = cutout(roundedHead(0.45, 0.36, -0.1, 0.07));
/** The tail is a plain rounded end, as wide as the strip. */
const cutoutTailGeo = cutout(new THREE.Shape().absarc(0, 0, CUTOUT.half, 0, Math.PI * 2, false));
/** How far a neon tube's glass curves in from its outline before it's flat, in cells, and how high. */
const NEON_RIM = 0.07, NEON_CURVE = 0.036;
/** A flat glass shape with rounded sides. `aDeep` runs from 0 at its outline to 1 just inside the rim. */
function glassShape(shape: THREE.Shape) {
  const half = NEON_RADIUS * creatureThickness('neon'), depth = (half - NEON_CURVE) * 2;
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: NEON_CURVE, bevelSize: NEON_RIM, bevelOffset: -NEON_RIM, bevelSegments: 7, curveSegments: 24 });
  g.rotateX(Math.PI / 2);
  g.translate(0, depth / 2, 0);
  const p = g.getAttribute('position'), deep = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const up = THREE.MathUtils.clamp((Math.abs(p.getY(i)) - depth / 2) / NEON_CURVE, 0, 1);
    deep[i] = 1 - Math.sqrt(1 - up * up);
  }
  g.setAttribute('aDeep', new THREE.BufferAttribute(deep, 1));
  return g;
}
const neonHeadGeo = glassShape(roundedHead(0.47, 0.32, -0.08, 0.05));
/** A rounded end that carries on the tube's own curve and lit rim. */
const neonTailGeo = (() => {
  const g = new THREE.SphereGeometry(1, 40, 24), p = g.getAttribute('position'), deep = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) deep[i] = (1 - Math.min(1, Math.hypot(p.getX(i), p.getZ(i)))) * NEON_RADIUS / NEON_RIM;
  g.setAttribute('aDeep', new THREE.BufferAttribute(deep, 1));
  return g;
})();
const CUTOUT_BEND = 0.34;
/** The strip's cross-section: flat on top with rounded edges, as [across, up, normal across, normal up]. */
const CUTOUT_RING = Array.from({ length: 16 }, (_, j) => {
  // Four points round each edge, two on each flat side.
  const quarter = Math.floor(j / 4), t = (j % 4) / 3 * Math.PI / 2 + quarter * Math.PI / 2;
  const sx = quarter === 0 || quarter === 3 ? 1 : -1, sy = quarter < 2 ? 1 : -1;
  const c = Math.cos(t), s = Math.sin(t);
  return [sx * (CUTOUT.half - CUTOUT_BEVEL) + c * CUTOUT_BEVEL, sy * (CUTOUT.thick - CUTOUT_BEVEL) + s * CUTOUT_BEVEL, c, s];
});
/** Paper or painted grain or flecks of stone, shared by every arrow and loaded the first time they're needed. */
type Skin = { normalMap: THREE.Texture; map: THREE.Texture | null };
const skins = new Map<PieceStyle, Promise<Skin>>();
function loadSkin(style: PieceStyle) {
  if (typeof document === 'undefined') return Promise.reject(new Error('no document'));
  const load = (name: string, repeat: [number, number]) => new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}art/${name}.webp`).then(t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.repeat.set(...repeat);
    return t;
  });
  let skin = skins.get(style);
  if (!skin) {
    const both = (normal: string, tone: string, repeat: [number, number]) =>
      Promise.all([load(normal, repeat), load(tone, repeat)]).then(([normalMap, map]) => ({ normalMap, map }));
    skin = style === 'carved' ? both('zen/chisel', 'zen/speckle', [0.62, 0.62])
      : (style === 'cutout' ? load('classic/paper', [0.45, 0.45]) : load('cabin/paint', [0.7, 0.7])).then(normalMap => ({ normalMap, map: null }));
    skins.set(style, skin);
  }
  return skin;
}

/**
 * Neon glow: a soft ribbon of light lying on the cube under each tube. Its
 * alpha falls off across the ribbon (u) and fades out at both rounded ends (v).
 * One small shared texture; no post-processing, so it stays cheap on phones.
 */
const GLOW_HALF = 0.4; // half-width of the light pool, in cells
const GLOW_CAP = 0.3; // how far the pool runs past the tail, in cells
const NEON_BEND = 0.32; // radius of a neon tube's turns, in cells
const NEON_BEND_STEPS = 8;
const CATERPILLAR_BEND = 0.46; // caterpillars take wider, softer turns
/** How far a caterpillar's head may turn away from straight out of its face, to look at the player. */
const LOOK_LIMIT = 0.95;
/** Height of the leaves a caterpillar's body rests on, in cells. */
const LEAF_BED = 0.014;
let glowTexture: THREE.Texture | null = null;
function glowMap() {
  if (glowTexture) return glowTexture;
  const W = 64, H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    // Ends: 0..0.25 and 0.75..1 ramp in and out; the middle is full.
    const end = v < 0.25 ? v / 0.25 : v > 0.75 ? (1 - v) / 0.25 : 1;
    for (let x = 0; x < W; x++) {
      const u = Math.abs(x / (W - 1) * 2 - 1);
      // Round the ends: distance from the centre line, stretched by the end ramp.
      const d = Math.min(1, Math.hypot(u, 1 - end));
      const a = Math.pow(Math.max(0, 1 - d), 2.2);
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(a * 255);
      data[i + 3] = 255;
    }
  }
  glowTexture = new THREE.DataTexture(data, W, H);
  glowTexture.magFilter = glowTexture.minFilter = THREE.LinearFilter;
  glowTexture.needsUpdate = true;
  return glowTexture;
}
const GLOW_TAN = new THREE.Vector3();
const LOOK_BASIS = new THREE.Matrix4(), LOOK_TURN = new THREE.Quaternion(), LOOK_NOD = new THREE.Euler();
const LOOK_OUT = new THREE.Vector3(), LOOK_AHEAD = new THREE.Vector3(), LOOK_TO = new THREE.Vector3(), LOOK_RIGHT = new THREE.Vector3(), LOOK_UP = new THREE.Vector3();
const candyHeadGeo = candyHead();
const petalHeadGeo = petalHead();
const PETAL_BEND = 0.34;
const candyTailGeo = shadeSkin(new THREE.SphereGeometry(1, 24, 16));
const CANDY_BEND = 0.36;

const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
const FLASH = new THREE.Color('#c0674f');
/** Marked (known-blocked) pieces lose most of their colour. */
const MARK_GREY = new THREE.Color();
const MARK_FADE = 0.7;
/** How much a piece fades while a hint lights another one. */
const BACK_FADE = 0.74;

/**
 * Darken a surface where it turns away from the camera, like a soft drawn edge.
 * The scene's light is mostly ambient, which makes rounded bodies read as flat
 * cutouts against the pale cube; this restores the sense of volume on any
 * background. `strength` 0 leaves the stock shader untouched.
 */
export function setEdgeShade(mat: THREE.MeshPhysicalMaterial, strength: number, striped = false) {
  const key = `edge${strength}${striped ? 'striped' : ''}`;
  if (mat.userData.edgeShade === key) return;
  mat.userData.edgeShade = key;
  mat.onBeforeCompile = strength > 0 ? (shader) => {
    if (striped) {
      // One cream stripe winding round the rope, worked out per pixel so it stays crisp up close.
      // aRope is (cos, sin) round the rope and the distance along it; the tail and tip don't have it.
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRope;\nvarying vec3 vRope;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRope = aRope;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRope;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (dot(vRope.xy, vRope.xy) > .1) {
          float turn = atan(vRope.y, vRope.x) / 6.2831853 + vRope.z / .6;
          float f = fract(turn), g = fract(turn + .5);
          float soft = max(.012, min(fwidth(f), fwidth(g)));
          float band = 1. - smoothstep(.13 - soft, .13 + soft, abs(f - .5));
          float shade = vColor.g;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1., .93, .8) * shade, uCream), band);
        }`)
        .replace('#include <common>', '#include <common>\nuniform float uCream;');
      shader.uniforms.uCream = (mat.userData.cream ??= { value: 1 });
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      float edgeFacing = abs(dot(normal, normalize(vViewPosition)));
      diffuseColor.rgb *= mix(${(1 - strength).toFixed(3)}, 1.0, smoothstep(0.0, 0.75, edgeFacing));
      #include <lights_physical_fragment>
      #ifdef USE_COLOR
        // Shadowed hollows (dark vertex color, e.g. inside a mouth) lose their sheen and gloss.
        float cavityLight = smoothstep(0.3, 0.8, max(vColor.r, max(vColor.g, vColor.b)));
        #ifdef USE_SHEEN
          material.sheenColor *= cavityLight;
        #endif
        #ifdef USE_CLEARCOAT
          material.clearcoat *= cavityLight;
        #endif
      #endif`);
  } : () => {};
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
}

/** Surface finish per style. Classic stays matte; caterpillars get a soft velvet
 * sheen at their edges and candy a glossy sugar coat, so light shows their curvature. */
function applyFinish(mat: THREE.MeshPhysicalMaterial, style: PieceStyle) {
  if (style === 'neon') shadeTube(mat);
  else setEdgeShade(mat, style === 'classic' || isCutout(style) ? 0 : style === 'candy' ? 0.34 : style === 'botanical' ? 0.22 : 0.38, style === 'candy');
  mat.roughness = style === 'candy' ? 0.16 : style === 'caterpillar' ? 0.48 : style === 'botanical' ? 0.42 : style === 'neon' ? 0.3 : style === 'cutout' ? 0.9 : style === 'painted' ? 0.55 : style === 'carved' ? 0.8 : 0.6;
  mat.toneMapped = style !== 'neon'; // tone mapping would wash out the light
  mat.sheen = style === 'caterpillar' ? 0.12 : 0;
  mat.sheenRoughness = 0.45;
  mat.sheenColor.set('#fff4e0');
  mat.clearcoat = style === 'candy' ? 1 : style === 'painted' ? 0.35 : style === 'caterpillar' ? 0.18 : style === 'botanical' ? 0.25 : 0;
  mat.clearcoatRoughness = style === 'painted' || style === 'caterpillar' || style === 'botanical' ? 0.4 : 0.06;
  mat.envMap = style === 'candy' && typeof document !== 'undefined' ? shopLight() : null;
  mat.envMapIntensity = 1.15;
}

/** Neon: a glass tube filled with light. Pale and bright along its rim, deep color inside.
 * It lights itself, so the scene's lamps only add a little gloss. */
function shadeTube(mat: THREE.MeshPhysicalMaterial) {
  if (mat.userData.edgeShade === 'tube') return;
  mat.userData.edgeShade = 'tube';
  const lit = (mat.userData.lit ??= { value: 1 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uLit = lit;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeep;\nvarying float vDeep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = aDeep;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit;\nvarying float vDeep;')
      .replace('#include <opaque_fragment>', `
      float rim = smoothstep(.02, .24, vDeep) * (1. - smoothstep(.36, .74, vDeep));
      vec3 tube = mix(diffuse * mix(.8, 1.02, smoothstep(0., .3, vDeep)) + .02, mix(diffuse, vec3(1.), .62) * 1.1, rim) * uLit;
      outgoingLight = tube + totalEmissiveRadiance + totalSpecular * .35;
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'tube';
  mat.needsUpdate = true;
}

export type ArrowState = 'idle' | 'exiting' | 'bump' | 'gone';

/**
 * A flat arrow lying on the cube. The shaft is a flattened tube swept along
 * a polyline: the body path (tail → head) followed by the exit
 * path (straight ahead to the face edge, then off into the air). Moving the
 * arrow = sliding every cross-section forward along that polyline, so the tail follows
 * the head around corners.
 */
export class ArrowView {
  readonly group = new THREE.Group();
  state: ArrowState = 'idle';

  private pts: THREE.Vector3[] = [];
  private nrms: THREE.Vector3[] = [];
  private cum: number[] = [];
  private bodyLen = 0;
  private edgeS = 0; // arc length at which the head leaves the cube
  private totalLen = 0;
  /** The path with square corners, as built from the cells. Neon tubes and caterpillars swap in a
   * copy with rounded corners; the glow keeps using this one. */
  private sharp = { pts: [] as THREE.Vector3[], nrms: [] as THREE.Vector3[], cum: [] as number[], bodyLen: 0, edgeS: 0, totalLen: 0 };
  /** For each vertex of the current path, its arc length along the sharp path. */
  private sharpAt: number[] = [];
  /** Rounded corners (by sharp vertex index): how far the glow's corner moves to sit on the curve. */
  private glowShift = new Map<number, THREE.Vector3>();

  private offset = 0;
  private releasePending = false;
  private released = false;
  private speed = 0;
  private bumpDist = 0;
  private bumpT = 0;
  private flashT = 0;
  private glowT = 0;
  private glowLift = 1;
  private back = 0; // how far it has faded back while a hint lights another piece, 0 to 1
  /** Fade back, so a hinted piece stands out by more than its color. */
  behind = false;
  private marked = false;
  private growth: number;

  private body: THREE.Mesh;
  private tail: THREE.Mesh;
  private head: THREE.Mesh;
  private headRig = new THREE.Group();
  /** Inside the head rig: turns a caterpillar's head toward the player. */
  private look = new THREE.Group();
  private face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> | null = null;
  private style: PieceStyle = 'classic';
  private faceClock = 0;
  private roll = 0;
  private nod = 0;
  private mat: THREE.MeshPhysicalMaterial;
  private base: THREE.Color;
  private count: number;
  private rings = RING;
  private spacing = SPACING;
  private skinColorsReady = false;
  /** Neon only: the pool of light under the tube. */
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private glowPhase = 0;
  private hum = 0;

  constructor(readonly def: ArrowDef, N: number, color: string, style: PieceStyle = 'classic') {
    this.buildPath(N);
    this.growth = headGrowth(N);
    this.base = new THREE.Color(color);
    this.mat = new THREE.MeshPhysicalMaterial({ color: this.base, roughness: 0.6, metalness: 0, transparent: true });

    this.count = Math.ceil(this.bodyLen / SPACING) + 1;
    this.body = new THREE.Mesh(this.shaftGeometry(), this.mat);
    this.tail = new THREE.Mesh(sphereGeo, this.mat); // rounded end cap
    this.tail.scale.set(BODY_R, BODY_R * FLAT, BODY_R);
    this.head = new THREE.Mesh(headGeo, this.mat);
    for (const m of [this.body, this.tail, this.head]) m.userData.arrowId = def.id;
    // Scale the complete head assembly, including faces, feelers and offsets.
    this.headRig.scale.setScalar(this.pieceScale() * this.headScale());
    this.look.add(this.head);
    this.headRig.add(this.look);
    this.group.add(this.body, this.tail, this.headRig);
    // Start at a random moment, so moods differ from one game to the next.
    this.faceClock = Math.random() * 5000;
    this.glowPhase = (def.id * 2.399) % (Math.PI * 2);
    if (style === 'classic') this.layout();
    else this.setStyle(style);
  }

  private pieceScale() {
    return this.style === 'classic' ? ARROW_SCALE : isCutout(this.style) || this.style === 'neon' || this.style === 'botanical' ? 1 : this.style === 'caterpillar' ? PIECE_SCALE * CATERPILLAR_SCALE : PIECE_SCALE;
  }

  /** Petals are slimmer than arrowheads, so they get a little more. Caterpillars' heads already fill their cell. */
  private headScale() { return this.style === 'caterpillar' ? 1 : this.style === 'botanical' ? this.growth * 1.1 : this.growth; }

  private buildPath(N: number) {
    const { cells, dir } = this.def;
    const push = (p: THREE.Vector3, n: THREE.Vector3) => {
      const last = this.pts[this.pts.length - 1];
      this.cum.push(last ? this.cum[this.cum.length - 1] + last.distanceTo(p) : 0);
      this.pts.push(p);
      this.nrms.push(n);
    };

    push(v3(toWorld(cells[0], LIFT)), v3(cells[0].n));
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1];
      const b = cells[i];
      if (!eq(a.n, b.n)) {
        // Crossing a cube edge: bend around it. The step that wrapped was along b's normal.
        const bend = v3(a.n).add(v3(b.n)).normalize();
        const edge = v3(a.p).multiplyScalar(0.5).addScaledVector(v3(b.n), 0.5).addScaledVector(bend, LIFT + 0.03);
        push(edge, bend);
      }
      push(v3(toWorld(b, LIFT)), v3(b.n));
    }
    this.bodyLen = this.cum[this.cum.length - 1];

    // Exit path: straight ahead across the face, past the edge, and away.
    const headCell = cells[cells.length - 1];
    const n = v3(headCell.n);
    const line = exitLine(headCell, dir, N);
    for (const c of line) push(v3(toWorld(c, LIFT)), n);
    const last = line.length ? line[line.length - 1] : headCell;
    const edge = v3(last.p).multiplyScalar(0.5).addScaledVector(v3(dir), 0.5).addScaledVector(n, LIFT);
    push(edge, n);
    this.edgeS = this.cum[this.cum.length - 1];
    push(edge.clone().addScaledVector(v3(dir), this.bodyLen + 4).addScaledVector(n, 0.6), n);
    this.totalLen = this.cum[this.cum.length - 1];
    this.sharp = { pts: this.pts, nrms: this.nrms, cum: this.cum, bodyLen: this.bodyLen, edgeS: this.edgeS, totalLen: this.totalLen };
    this.sharpAt = this.cum;
  }

  /**
   * Neon tubes curve round their turns like bent glass instead of folding like a
   * ribbon, and caterpillars curl round theirs. Each turn within a face gets a circular-ish fillet; folds over a cube
   * edge stay as they are, since rounding those would cut into the cube.
   */
  private usePath(bend: number) {
    const sh = this.sharp;
    if (!bend) {
      this.pts = sh.pts; this.nrms = sh.nrms; this.cum = sh.cum; this.sharpAt = sh.cum;
      this.bodyLen = sh.bodyLen; this.edgeS = sh.edgeS; this.totalLen = sh.totalLen;
      this.glowShift.clear();
      return;
    }
    const pts: THREE.Vector3[] = [], nrms: THREE.Vector3[] = [], at: number[] = [];
    this.glowShift.clear();
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let k = 0; k < sh.pts.length; k++) {
      const V = sh.pts[k];
      // A turn on a cell centre, with both sides lying (nearly) in that face.
      const n = sh.nrms[k];
      if (k > 0 && k < sh.pts.length - 1 && Math.abs(n.x) + Math.abs(n.y) + Math.abs(n.z) === 1) {
        a.copy(V).sub(sh.pts[k - 1]);
        b.copy(sh.pts[k + 1]).sub(V);
        const la = a.length(), lb = b.length();
        a.normalize(); b.normalize();
        const turn = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
        if (turn > 0.05 && Math.abs(a.dot(n)) < 0.3 && Math.abs(b.dot(n)) < 0.3) {
          // Trim each side by t, keeping clear of the neighbouring corners.
          const t = Math.min(bend * Math.tan(turn / 2), la * 0.5, lb * 0.5);
          const p0 = V.clone().addScaledVector(a, -t), p2 = V.clone().addScaledVector(b, t);
          // The glow's corner moves in to the middle of the curve.
          this.glowShift.set(k, b.clone().sub(a).multiplyScalar(0.25 * t));
          for (let j = 0; j <= NEON_BEND_STEPS; j++) {
            const u = j / NEON_BEND_STEPS;
            // Quadratic Bézier with the corner as its control point: a smooth, near-circular arc.
            pts.push(p0.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(V, 2 * u * (1 - u)).addScaledVector(p2, u * u));
            nrms.push(sh.nrms[k]);
            at.push(sh.cum[k] - t + 2 * t * u);
          }
          continue;
        }
      }
      pts.push(V); nrms.push(sh.nrms[k]); at.push(sh.cum[k]);
    }
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k - 1].distanceTo(pts[k]));
    this.pts = pts; this.nrms = nrms; this.cum = cum; this.sharpAt = at;
    const fromSharp = (d: number) => {
      let k = 0;
      while (k < at.length - 2 && at[k + 1] < d) k++;
      const span = at[k + 1] - at[k];
      return cum[k] + (span > 0 ? (d - at[k]) / span : 0) * (cum[k + 1] - cum[k]);
    };
    this.bodyLen = fromSharp(sh.bodyLen);
    this.edgeS = fromSharp(sh.edgeS);
    this.totalLen = cum[cum.length - 1];
  }

  /** Where an arc length on the current path falls on the sharp path. */
  private toSharp(d: number) {
    if (d <= 0) return d;
    const { cum, sharpAt: at } = this;
    if (d >= this.totalLen) return this.sharp.totalLen + d - this.totalLen;
    let k = 0;
    while (k < cum.length - 2 && cum[k + 1] < d) k++;
    const span = cum[k + 1] - cum[k];
    return at[k] + (span > 0 ? (d - cum[k]) / span : 0) * (at[k + 1] - at[k]);
  }

  /** Index buffer for a tube of `count` rings; positions are filled in by layout(). */
  private shaftGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * this.rings * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.count * this.rings * 3), 3));
    if (isCutout(this.style)) {
      // The grain runs along the strip and moves with it. Across: the outline, unrolled.
      const uv = new Float32Array(this.count * this.rings * 2);
      for (let i = 0; i < this.count; i++) for (let j = 0; j < this.rings; j++) {
        const [x, y] = CUTOUT_RING[j];
        uv.set([x + y, Math.min(i * this.spacing, this.bodyLen)], (i * this.rings + j) * 2);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    if (this.style === 'neon') {
      const deep = new Float32Array(this.count * this.rings);
      for (let i = 0; i < deep.length; i++) deep[i] = (1 - Math.abs(Math.cos((i % this.rings) / this.rings * Math.PI * 2))) * NEON_RADIUS / NEON_RIM;
      g.setAttribute('aDeep', new THREE.BufferAttribute(deep, 1));
    }
    if (this.style === 'candy') {
      const rope = new Float32Array(this.count * this.rings * 3);
      for (let i = 0; i < this.count; i++) for (let j = 0; j < this.rings; j++) {
        const a = j / this.rings * Math.PI * 2;
        rope.set([Math.cos(a), Math.sin(a), this.bodyLen * i / (this.count - 1)], (i * this.rings + j) * 3);
      }
      g.setAttribute('aRope', new THREE.BufferAttribute(rope, 3));
    }
    if (isRound(this.style)) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.count * this.rings * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.count - 1; i++) {
      for (let j = 0; j < this.rings; j++) {
        const a = i * this.rings + j;
        const b = i * this.rings + ((j + 1) % this.rings);
        const c = a + this.rings;
        const d = b + this.rings;
        idx.push(a, b, c, b, d, c);
      }
    }
    g.setIndex(idx);
    return g;
  }

  private sample(s: number) {
    s = THREE.MathUtils.clamp(s, 0, this.totalLen);
    let i = 0;
    while (i < this.cum.length - 2 && this.cum[i + 1] < s) i++;
    const seg = this.cum[i + 1] - this.cum[i];
    const t = seg > 0 ? (s - this.cum[i]) / seg : 0;
    return {
      pos: this.pts[i].clone().lerp(this.pts[i + 1], t),
      tan: this.pts[i + 1].clone().sub(this.pts[i]).normalize(),
      nrm: this.nrms[i].clone().lerp(this.nrms[i + 1], t).normalize(),
    };
  }

  private layout() {
    // Sweep a flattened ellipse along the centre line.
    const pos = this.body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.body.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const right = new THREE.Vector3();
    const p = new THREE.Vector3();
    const nv = new THREE.Vector3();
    // Caterpillars and candy are round, shaded bodies; classic arrows are flat
    // and neon tubes are slim, slightly rounded ribbons.
    const round = isRound(this.style), cut = isCutout(this.style);
    const flat = this.style === 'classic' ? FLAT : creatureThickness(this.style);
    const colors = this.skinColorsReady ? undefined : this.body.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < this.count; i++) {
      const s = round ? this.bodyLen * i / (this.count - 1) : Math.min(i * this.spacing, this.bodyLen);
      const distance = this.offset + s;
      const smp = this.sample(distance);
      const radius = creatureRadius(this.style, s) * this.pieceScale();
      if (round) {
        // Smooth the frame through right-angle bends without moving the path.
        const tangent = this.sample(distance + 0.12).pos.sub(this.sample(distance - 0.12).pos);
        if (tangent.lengthSq() > 1e-8) smp.tan.copy(tangent.normalize());
        // Keep the underside above the cube, even on the fullest segments.
        smp.pos.addScaledVector(smp.nrm, radius * flat + (this.style === 'caterpillar' ? LEAF_BED : this.style === 'botanical' ? PETAL_LIFT : 0.024 * PIECE_SCALE) - LIFT);
      }
      const up = smp.nrm.addScaledVector(smp.tan, -smp.nrm.dot(smp.tan)).normalize();
      right.crossVectors(up, smp.tan).normalize();
      for (let j = 0; j < this.rings; j++) {
        const a = (j / this.rings) * Math.PI * 2;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        p.copy(smp.pos).addScaledVector(right, cx * radius).addScaledVector(up, cy * radius * flat);
        nv.copy(right).multiplyScalar(cx * flat).addScaledVector(up, cy).normalize();
        if (cut) {
          const [x, y, nx, ny] = CUTOUT_RING[j];
          p.copy(smp.pos).addScaledVector(right, x).addScaledVector(up, y);
          nv.copy(right).multiplyScalar(nx).addScaledVector(up, ny);
        }
        const index = i * this.rings + j;
        pos.setXYZ(index, p.x, p.y, p.z);
        nor.setXYZ(index, nv.x, nv.y, nv.z);
        if (colors) {
          // Darker creases between the caterpillar's segments; candy is smooth.
          const [r, g, b] = skinTone(cy, this.style === 'candy' ? 0.04 : this.style === 'botanical' ? 0.018 : caterpillarDetail(s, cy));
          colors.setXYZ(index, r, g, b);
        }
      }
      if (i === 0) {
        if (cut) this.tail.scale.setScalar(1);
        else this.tail.scale.set(radius, radius * flat, radius);
        // The tail and head sit a hair proud of the strip, so their tops don't flicker into it.
        this.tail.position.copy(smp.pos).addScaledVector(up, cut ? 0.001 : 0);
        this.tail.quaternion.setFromUnitVectors(UP, up);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    if (colors) { colors.needsUpdate = true; this.skinColorsReady = true; }
    // Geometry normals account for the caterpillar's sculpted folds.
    if (round) this.body.geometry.computeVertexNormals();
    this.body.geometry.computeBoundingSphere();

    const h = this.sample(this.offset + this.bodyLen + (round ? 0.0001 : 0));
    // Raise the head to the body's centre line (candy: radius × thickness + clearance).
    if (round) h.pos.addScaledVector(h.nrm, (this.style === 'candy' ? CANDY_RADIUS * creatureThickness('candy') + 0.024 : this.style === 'botanical' ? PETAL_STEM_RADIUS * creatureThickness('botanical') + PETAL_LIFT : HEAD_RADIUS * 0.94) * this.pieceScale() + (this.style === 'caterpillar' ? LEAF_BED : 0) - LIFT);
    const hUp = h.nrm.addScaledVector(h.tan, -h.nrm.dot(h.tan)).normalize();
    const hRight = new THREE.Vector3().crossVectors(hUp, h.tan);
    this.headRig.position.copy(h.pos);
    this.headRig.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hRight, hUp, h.tan));
    if (this.halo) this.layoutGlow();
  }

  /** Sideways direction of the light ribbon along path segment `k` (pts[k] → pts[k+1]). */
  private segRight(k: number, out: THREE.Vector3): THREE.Vector3 {
    k = THREE.MathUtils.clamp(k, 0, this.sharp.pts.length - 2);
    const tan = GLOW_TAN.copy(this.sharp.pts[k + 1]).sub(this.sharp.pts[k]);
    if (tan.lengthSq() < 1e-10) return k > 0 ? this.segRight(k - 1, out) : out.set(1, 0, 0);
    return out.copy(this.sharp.nrms[k]).add(this.sharp.nrms[k + 1]).cross(tan).normalize();
  }

  /**
   * Lay the neon light pool on the cube under the tube, from just behind the
   * tail to just past the arrow tip. The ribbon only has rows at its ends and
   * at the path's corners. Each corner gets a mitred row, so the light turns
   * the bend cleanly: no overlapping, extra-bright wedge where it folds.
   */
  private layoutGlow() {
    const halo = this.halo!;
    const tail = this.toSharp(this.offset);
    const head = this.toSharp(this.offset + this.bodyLen);
    const L = head - tail;
    const from = tail - GLOW_CAP;
    const to = head + 0.44 * PIECE_SCALE + GLOW_CAP * 0.6;
    // Texture rows: 0..0.25 over the tail cap, 0.25..0.75 along the body, 0.75..1 past the tip.
    const vAt = (d: number) => d <= tail ? 0.25 * (d - from) / (tail - from)
      : d <= head ? 0.25 + 0.5 * (d - tail) / Math.max(1e-6, L)
      : 0.75 + 0.25 * (d - head) / (to - head);
    const rows: { d: number; corner: number }[] = [];
    const add = (d: number, corner = -1) => {
      const near = rows.find(r => Math.abs(r.d - d) < 1e-4);
      if (near) { if (corner >= 0) near.corner = corner; return; }
      rows.push({ d, corner });
    };
    add(from); add(tail); add(head); add(to);
    for (let k = 1; k < this.sharp.pts.length - 1; k++) if (this.sharp.cum[k] > from && this.sharp.cum[k] < to) add(this.sharp.cum[k], k);
    rows.sort((a, b) => a.d - b.d);

    const pos = halo.geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = halo.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const p = new THREE.Vector3(), n = new THREE.Vector3(), side = new THREE.Vector3(), other = new THREE.Vector3();
    rows.forEach(({ d, corner }, i) => {
      let half = GLOW_HALF;
      if (d < 0) {
        // Behind the path's start: carry on straight.
        p.copy(this.sharp.pts[1]).sub(this.sharp.pts[0]).normalize().multiplyScalar(d).add(this.sharp.pts[0]);
        n.copy(this.sharp.nrms[0]);
        this.segRight(0, side);
      } else if (corner >= 0) {
        // Mitre: the bisector of the two sides, lengthened so the edges stay parallel.
        p.copy(this.sharp.pts[corner]);
        const shift = this.glowShift.get(corner);
        if (shift) p.add(shift);
        n.copy(this.sharp.nrms[corner]);
        this.segRight(corner - 1, side);
        this.segRight(corner, other);
        const dot = side.dot(other);
        side.add(other);
        if (side.lengthSq() < 1e-6) this.segRight(corner, side);
        else { side.normalize(); half = GLOW_HALF / Math.max(0.5, Math.sqrt((1 + dot) / 2)); }
      } else {
        let k = 0;
        while (k < this.sharp.cum.length - 2 && this.sharp.cum[k + 1] < d) k++;
        const seg = this.sharp.cum[k + 1] - this.sharp.cum[k];
        const t = seg > 0 ? THREE.MathUtils.clamp((d - this.sharp.cum[k]) / seg, 0, 1) : 0;
        p.copy(this.sharp.pts[k]).lerp(this.sharp.pts[k + 1], t);
        n.copy(this.sharp.nrms[k]).lerp(this.sharp.nrms[k + 1], t).normalize();
        this.segRight(k, side);
      }
      // Rest the light on the cube face, just above it.
      p.addScaledVector(n, 0.012 - LIFT);
      pos.setXYZ(i * 2, p.x - side.x * half, p.y - side.y * half, p.z - side.z * half);
      pos.setXYZ(i * 2 + 1, p.x + side.x * half, p.y + side.y * half, p.z + side.z * half);
      const v = vAt(d);
      uv.setXY(i * 2, 0, v);
      uv.setXY(i * 2 + 1, 1, v);
    });
    halo.geometry.setDrawRange(0, (rows.length - 1) * 6);
    pos.needsUpdate = uv.needsUpdate = true;
    halo.geometry.computeBoundingSphere();
  }


  /** Change only the render skin; keep the exact path, offset, state and progress. */
  setStyle(style: PieceStyle) {
    if (style === this.style) return;
    this.style = style;
    this.usePath(style === 'neon' ? NEON_BEND : isCutout(style) ? CUTOUT_BEND : style === 'candy' ? CANDY_BEND : style === 'botanical' ? PETAL_BEND : style === 'caterpillar' ? CATERPILLAR_BEND : 0);
    const round = isRound(style);
    // More samples only for the round bodies ; Classic remains unchanged.
    this.rings = style === 'candy' ? 20 : style === 'botanical' ? 12 : round || isCutout(style) || style === 'neon' ? 16 : RING;
    this.spacing = style === 'candy' ? 0.06 : style === 'botanical' ? 0.075 : round ? BEAD / 8 : SPACING;
    this.count = Math.ceil(this.bodyLen / this.spacing) + 1;
    this.body.geometry.dispose();
    this.body.geometry = this.shaftGeometry();
    this.skinColorsReady = false;
    this.mat.vertexColors = round;
    this.mat.needsUpdate = true;
    applyFinish(this.mat, style);
    this.tail.geometry = isCutout(style) ? cutoutTailGeo : style === 'neon' ? neonTailGeo : style === 'candy' ? candyTailGeo : sphereGeo;
    this.setSkin(style);
    this.setHalo(style === 'neon');
    this.paint();
    if (!hasFace(style)) {
      this.head.geometry = style === 'candy' ? candyHeadGeo : style === 'botanical' ? petalHeadGeo : style === 'neon' ? neonHeadGeo : isCutout(style) ? cutoutHeadGeo : headGeo;
      this.head.position.set(0, isCutout(style) || style === 'neon' ? 0.006 : 0, 0);
      this.head.scale.setScalar(1);
      this.headRig.scale.setScalar((style === 'candy' ? 1 : this.pieceScale()) * this.headScale());
      if (this.face) {
        this.look.remove(this.face);
        this.look.quaternion.identity();
        this.look.visible = true;
        this.face.material.dispose();
        this.face = null;
      }
    } else {
      this.head.geometry = caterpillarHeadGeometry;
      const place = HEAD_PLACEMENT[style];
      this.head.position.set(place.position[0], place.position[1], place.position[2]);
      this.head.scale.set(place.scale[0], place.scale[1], place.scale[2]);
      this.headRig.scale.setScalar(this.pieceScale());
      if (!this.face) {
        // A gentle satin gloss keeps the eyes lively without harsh reflections.
        const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4, transparent: true });
        setEdgeShade(material, 0.2);
        this.face = new THREE.Mesh(animatedFaceGeometry(style), material);
        this.face.userData.arrowId = this.def.id;
        this.look.add(this.face);
      }
      this.face.geometry = animatedFaceGeometry(style);
      this.face.updateMorphTargets();
      this.updateFace(0, false);
    }
    this.layout();
  }

  private updateFace(dt: number, animate: boolean) {
    if (!this.face || !hasFace(this.style)) return;
    if (animate) this.faceClock += Math.max(0, dt);
    const activity: FaceActivity = this.state === 'exiting' ? 'exiting'
      : this.state === 'bump' || this.flashT > 0 ? 'bump'
      : this.glowT > 0 ? 'hint' : 'idle';
    const weights = faceWeights(this.faceClock, this.def.id, activity, animate);
    const influences = this.face.morphTargetInfluences;
    if (influences) {
      // Smooth reactions to input, with a faster eyelid response. Snap when
      // reduced motion is enabled or a piece is being reset/restyled.
      for (let i = 0; i < FACE_TARGETS.length; i++) {
        const target = FACE_TARGETS[i];
        const blend = animate ? 1 - Math.exp(-dt * (target === 'blink' ? 38 : 18)) : 1;
        influences[i] = weights[target] = THREE.MathUtils.lerp(influences[i], weights[target], blend);
      }
      const gesture = headGesture(weights as FaceWeights, this.faceClock, this.def.id);
      this.roll = animate ? gesture.roll : 0;
      this.nod = animate ? gesture.nod : 0;
    }
    this.face.material.opacity = this.mat.opacity;
  }

  /** Release per-arrow GPU resources; head, tail and facial geometries are shared. */
  dispose() {
    this.body.geometry.dispose();
    this.face?.material.dispose();
    this.halo?.geometry.dispose();
    this.halo?.material.dispose();
    this.mat.dispose();
  }

  /** Slide off the cube. */
  exit() {
    this.state = 'exiting';
    this.releasePending = this.released = false;
    this.speed = EXIT_START_SPEED;
  }

  /** Slide forward `dist` units, hit something, and spring back. */
  bump(dist: number) {
    this.state = 'bump';
    this.bumpDist = dist;
    this.bumpT = 0;
  }

  /** Fade a piece that is known to be blocked, so a second tap reads as already counted. */
  setMarked(on: boolean) {
    if (this.marked === on) return;
    this.marked = on;
    this.paint();
  }

  private paint() {
    this.mat.color.copy(this.base);
    if (this.marked) this.mat.color.lerp(MARK_GREY.setScalar(this.base.r * .3 + this.base.g * .59 + this.base.b * .11), MARK_FADE);
    // A marked rope's cream stripe fades with the rest of it.
    if (this.mat.userData.cream) this.mat.userData.cream.value = this.marked ? 0.3 : 1;
    if (this.halo) this.halo.material.color.copy(this.base);
  }

  /** How strongly a neon tube is lit when nothing is happening to it. A marked
   * (known-blocked) tube is switched almost off: dim core, faint glow. */
  private neonRest() {
    const rest = this.marked ? { core: 0.42, glow: 0.05 } : { core: 1, glow: 0.62 };
    return { core: rest.core * (1 - 0.72 * this.back), glow: rest.glow * (1 - 0.95 * this.back) };
  }

  private setSkin(style: PieceStyle) {
    this.mat.map = this.mat.normalMap = null;
    if (!isCutout(style)) return;
    loadSkin(style).then(skin => {
      if (this.style !== style) return;
      Object.assign(this.mat, skin);
      this.mat.needsUpdate = true;
    }, () => { /* offline before the art was ever fetched: a smooth surface */ });
  }

  private setHalo(on: boolean) {
    if (on && !this.halo) {
      const material = new THREE.MeshBasicMaterial({
        color: this.base, alphaMap: glowMap(), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      this.halo = new THREE.Mesh(glowGeometry(this.sharp.pts.length + 4), material);
      this.halo.raycast = () => {};
      this.halo.renderOrder = -1;
      this.halo.frustumCulled = false;
      this.group.add(this.halo);
    } else if (!on && this.halo) {
      this.group.remove(this.halo);
      this.halo.geometry.dispose();
      this.halo.material.dispose();
      this.halo = null;
      this.mat.emissive.setRGB(0, 0, 0);
    }
  }

  flash() {
    this.flashT = 0.8;
  }

  /** `lift`: how much it brightens as it pulses. Little under a spotlight, or it would fade towards a pale cube. */
  glow(seconds = 2.2, lift = 1) {
    this.glowT = seconds;
    this.glowLift = lift;
  }

  /** Repaint (when the player picks another colour theme). */
  setColor(color: string) {
    this.base.set(color);
    this.paint();
  }

  /** Already gone (restoring a saved game): hide without animating. */
  hide() {
    this.state = 'gone';
    this.releasePending = false;
    this.group.visible = false;
  }

  reset() {
    this.state = 'idle';
    this.releasePending = this.released = false;
    this.offset = 0;
    this.group.visible = true;
    this.mat.opacity = 1;
    this.flashT = this.glowT = this.back = 0;
    this.behind = false;
    this.mat.emissive.setRGB(0, 0, 0);
    this.updateFace(0, false);
    this.layout();
  }

  /** `ambient` allows the gentle idle hum of neon tubes (Ambient effects on, no Reduce Motion). */
  update(dt: number, animateFaces = true, ambient = animateFaces) {
    if (this.state === 'gone') return;
    let moved = false;
    if (this.state === 'exiting') {
      const motion = advanceExit(this.offset, this.speed, dt);
      this.speed = motion.speed;
      this.offset = motion.offset;
      const headS = this.offset + this.bodyLen;
      if (!this.released && headS >= this.edgeS) {
        this.released = true;
        this.releasePending = true;
      }
      this.mat.opacity = exitOpacity(headS, this.edgeS, this.totalLen);
      if (headS >= this.totalLen) {
        this.state = 'gone';
        this.group.visible = false;
      }
      moved = true;
    } else if (this.state === 'bump') {
      this.bumpT += dt;
      const phase = Math.min(this.bumpT / 0.5, 1);
      // Quick lunge forward, slower recoil.
      const k = phase < 0.4 ? Math.sin(((phase / 0.4) * Math.PI) / 2) : Math.cos((((phase - 0.4) / 0.6) * Math.PI) / 2);
      this.offset = this.bumpDist * k;
      if (phase >= 1) {
        this.offset = 0;
        this.state = 'idle';
      }
      moved = true;
    }
    if (moved && this.state !== 'gone') this.layout();
    this.updateFace(dt, animateFaces);

    const back = this.behind && this.state === 'idle' ? 1 : 0;
    if (this.back !== back) {
      this.back = back > this.back ? Math.min(1, this.back + dt * 5) : Math.max(0, this.back - dt * 4);
      if (this.state !== 'exiting') this.mat.opacity = 1 - BACK_FADE * this.back;
      if (this.face) this.face.material.opacity = this.mat.opacity;
    }

    // Feedback: a terracotta pulse when blocking, a soft colour pulse for hints.
    const e = this.mat.emissive.setRGB(0, 0, 0);
    let boost = 0;
    if (this.flashT > 0) {
      this.flashT -= dt;
      e.copy(FLASH).multiplyScalar(0.7 * Math.max(0, this.flashT / 0.8) * (0.6 + 0.4 * Math.sin(this.flashT * 15)));
    } else if (this.glowT > 0) {
      this.glowT -= dt;
      boost = (0.5 + 0.5 * Math.sin(this.glowT * 9)) * Math.min(1, this.glowT);
      e.copy(this.base).multiplyScalar(0.5 * boost * this.glowLift);
    }
    if (this.halo) {
      // Neon: the tube lights itself, with a slow, barely-there hum when ambient effects are on.
      if (ambient) this.hum += dt; else this.hum = 0;
      const hum = ambient ? 1 + 0.07 * Math.sin(this.hum * 2.1 + this.glowPhase) : 1;
      const rest = this.neonRest();
      this.mat.userData.lit.value = rest.core * hum;
      this.halo.material.opacity = Math.min(1, (rest.glow * hum + boost * 0.5)) * this.mat.opacity;
    }
  }

  /** Consume the one-shot edge-crossing event, even if a fast exit is now gone. */
  takeRelease(): THREE.Vector3 | null {
    if (!this.releasePending) return null;
    this.releasePending = false;
    return this.sample(this.edgeS).pos;
  }

  /**
   * Turn a caterpillar's head so its face is upright and looks at the player,
   * leaning a little toward where it is going. `eye` and `up` are the camera's
   * position and up direction in the cube's own space.
   */
  lookAt(eye: THREE.Vector3, up: THREE.Vector3) {
    if (!hasFace(this.style) || this.state === 'gone') return;
    const basis = LOOK_BASIS.makeRotationFromQuaternion(this.headRig.quaternion);
    const out = LOOK_OUT.setFromMatrixColumn(basis, 1);
    const ahead = LOOK_AHEAD.setFromMatrixColumn(basis, 2);
    const to = LOOK_TO.copy(eye).sub(this.headRig.position).normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(to.dot(out), -1, 1));
    // Heads round the back can't be seen, so they aren't drawn.
    this.look.visible = angle < 1.9 || this.state !== 'idle';
    if (!this.look.visible) return;
    if (angle > LOOK_LIMIT) to.lerp(out, 1 - Math.sin(LOOK_LIMIT) / (Math.sin(LOOK_LIMIT) + Math.sin(angle - LOOK_LIMIT))).normalize();
    to.addScaledVector(ahead, 0.28).normalize();
    const right = LOOK_RIGHT.crossVectors(up, to);
    if (right.lengthSq() < 1e-4) return;
    right.normalize();
    basis.makeBasis(right, LOOK_UP.crossVectors(to, right), to);
    this.look.quaternion.copy(this.headRig.quaternion).invert().multiply(LOOK_TURN.setFromRotationMatrix(basis))
      .multiply(LOOK_TURN.setFromEuler(LOOK_NOD.set(this.nod, 0, this.roll)));
  }

  get id() { return this.def.id; }

  /** The color a neon tube throws on the glass; none from a marked one, which is switched off. */
  get light() { return this.marked ? '' : '#' + this.base.getHexString(); }

  /** Where the body lies on the cube right now, face by face (see cover.ts). */
  coverPaths(N: number): CoverPath[] {
    const paths: CoverPath[] = [];
    const count = Math.max(1, Math.ceil(this.bodyLen / 0.2));
    for (let i = 0; i <= count; i++) {
      const distance = this.offset + this.bodyLen * i / count;
      if (distance > this.edgeS) break;
      const { pos, nrm } = this.sample(distance);
      const n = [nrm.x, nrm.y, nrm.z], p = [pos.x, pos.y, pos.z];
      const a = [0, 1, 2].reduce((m, k) => Math.abs(n[k]) > Math.abs(n[m]) ? k : m, 0);
      const face = a * 2 + (n[a] < 0 ? 1 : 0);
      if (paths[paths.length - 1]?.face !== face) paths.push({ face, points: [] });
      const path = paths[paths.length - 1];
      path.points.push([p[(a + 1) % 3] + N / 2, p[(a + 2) % 3] + N / 2]);
      if (isCutout(this.style) || this.style === 'candy' || this.style === 'neon' || this.style === 'botanical') {
        if (i === count) {
          const t = this.sample(Math.max(0, distance - 0.01)).tan, d = [t.x, t.y, t.z];
          path.tip = [d[(a + 1) % 3], d[(a + 2) % 3]];
          path.tipScale = this.headScale();
          if (this.style === 'botanical') path.tipKind = 'petal';
        }
      }
    }
    return paths;
  }

  /** Points along the piece from its tail to its tip, each with the way its face looks, in cells. For the keyboard outline. */
  trace(): { at: THREE.Vector3; out: THREE.Vector3 }[] {
    const count = Math.max(1, Math.ceil(this.bodyLen / 0.25));
    const line = Array.from({ length: count + 1 }, (_, i) => { const s = this.sample(this.offset + this.bodyLen * i / count); return { at: s.pos, out: s.nrm }; });
    const { at, out } = line[count];
    line.push({ at: at.clone().addScaledVector(v3(this.def.dir), 0.3 * this.headScale()), out: out.clone() });
    return line;
  }

  /** Normal of the face the head sits on (for turning the camera to a hint). */
  headNormal() {
    return v3(this.def.cells[this.def.cells.length - 1].n);
  }
}

/** Caterpillar: shade the shallow creases and a light crest on top of each. */
function caterpillarDetail(s: number, cy: number) {
  const fold = 0.5 - 0.5 * Math.cos(s * Math.PI * 2 / BEAD); // 0 on a bead, 1 in a crease
  const crest = (1 - fold) * Math.pow(Math.max(0, cy), 2);
  return -0.065 * Math.pow(fold, 4) + 0.025 * crest;
}

/** A two-vertex-wide ribbon with `stations` rows; positions and UVs are set by layoutGlow(). */
function glowGeometry(stations: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stations * 6), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(stations * 4), 2));
  const idx: number[] = [];
  for (let i = 0; i < stations - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  g.setIndex(idx);
  return g;
}
