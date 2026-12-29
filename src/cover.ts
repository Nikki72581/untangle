import * as THREE from 'three';
import { lineWidth } from './outline.ts';

/** A stretch of a piece's body lying on one face: x and y run 0..N across it. */
export interface CoverPath {
  face: number;
  points: [number, number][];
  /** Arrows only: which way the head points, at the last point. */
  tip?: [number, number];
  tipKind?: 'petal';
  /** How much larger than usual the head is. */
  tipScale?: number;
}
export interface CoverPiece { id: number; state: string; light: string; coverPaths(N: number): CoverPath[] }

/** Just wider than a caterpillar's body, plus a soft shadow. */
const HEDGE_STROKES: [number, number][] = [[0.64, 0.22], [0.50, 0.3], [0.38, 0.45], [0.28, 0.7]];
/** Candy ropes: rounder, so their shade spreads a little further. */
export const PETAL_STROKES: [number, number][] = [[0.34, 0.24], [0.26, 0.45], [0.18, 1]];
export const ROPE_STROKES: [number, number][] = [[0.44, 0.25], [0.35, 0.4], [0.25, 1]];
/** Felt cut-outs: the strip itself with a narrow soft edge. */
export const SHEET_STROKES: [number, number][] = [[0.42, 0.3], [0.35, 0.45], [0.28, 1]];

/** The outline round each piece, by what the pieces are: half the body's width and the heights, in cells, of its
 * lower and upper edges above the cube. The line is drawn where those edges are seen, so it hugs the piece from any angle. */
export interface LineShape { half: number; rise: [number, number]; head: [number, number, number] }
/** `head` is the arrowhead's tip, half-width and back. */
export const SHEET_LINE: LineShape = { half: 0.145, rise: [0.02, 0.115], head: [0.41, 0.31, -0.07] };
export const PETAL_LINE: LineShape = { half: 0.105, rise: [0.07, 0.12], head: [0.43, 0.32, -0.27] };
export const ROPE_LINE: LineShape = { half: 0.17, rise: [0.12, 0.17], head: [0.37, 0.31, -0.11] };

/** How far from a piece its outline can reach, in cells, and in how many steps it's drawn. */
const LINE_REACH = 0.14, LINE_STEPS = 3;

/** Neon tubes: light, spreading wide and fading out in small steps. */
export const LIGHT_STROKES: [number, number][] = Array.from({ length: 12 }, (_, i) => [2.3 - i * 0.185, 0.022 + i * 0.006]);

/** Faces are numbered as in allCells(): +X, -X, +Y, -Y, +Z, -Z. */
const COLS = 3, ROWS = 2;

/**
 * Where the pieces lie on the cube, as one small picture of all six faces.
 * The hedge reads it to press its leaves down and shade them under each
 * caterpillar. It follows pieces as they move, and is only redrawn then.
 */
export class Cover {
  readonly uniforms: {
    uCover: { value: THREE.Texture };
    uN: { value: number };
    uGrid: { value: number };
    uLight: { value: THREE.Vector3 };
    uLine: { value: THREE.Color };
    uLineMix: { value: number };
    uLineWidth: { value: number };
    uRise: { value: THREE.Vector2 };
  };
  private readonly N: number;
  private readonly size: number;
  private readonly still = document.createElement('canvas');
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private readonly strokes: [number, number][];
  private last = '';

  /** `lights`: draw each piece's light in its own color, adding up where they meet, rather than white shadows. */
  private readonly lights: boolean;
  private readonly line: LineShape | null;

  /** `strokes` are [width in cells, strength], wide and faint to narrow and solid: a soft edge
   * without a blur filter, which Safari lacks. `detail` is pixels per cell. */
  constructor(N: number, strokes = HEDGE_STROKES, detail = 24, lights = false, line: LineShape | null = null) {
    this.line = line;
    this.N = N;
    this.lights = lights;
    this.strokes = strokes;
    this.size = Math.min(detail * 16, N * detail);
    for (const c of [this.still, this.canvas]) { c.width = this.size * COLS; c.height = this.size * ROWS; }
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false;
    if (lights) this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.uniforms = { uCover: { value: this.texture }, uN: { value: N }, uGrid: { value: 0 }, uLight: { value: new THREE.Vector3(0, 1, 0) },
      uLine: { value: new THREE.Color() }, uLineMix: { value: 0 }, uLineWidth: { value: lineWidth(N) }, uRise: { value: new THREE.Vector2(...(line?.rise ?? [0, 0])) } };
  }

  update(pieces: readonly CoverPiece[]) {
    const idle = pieces.filter(p => p.state === 'idle');
    const moving = pieces.filter(p => p.state === 'exiting' || p.state === 'bump');
    const key = idle.map(p => this.lights ? p.id + p.light : p.id).join();
    if (key === this.last && !moving.length) return;
    if (key !== this.last) {
      this.last = key;
      const g = this.still.getContext('2d')!;
      g.fillStyle = '#000';
      g.fillRect(0, 0, this.still.width, this.still.height);
      this.draw(g, idle);
    }
    const g = this.canvas.getContext('2d')!;
    g.drawImage(this.still, 0, 0);
    this.draw(g, moving);
    this.texture.needsUpdate = true;
  }

  private draw(g: CanvasRenderingContext2D, pieces: readonly CoverPiece[]) {
    if (this.lights) {
      g.globalCompositeOperation = 'lighter';
      for (const piece of pieces) if (piece.light) this.drawIn(g, this.byFace([piece]), new THREE.Color(piece.light));
      g.globalCompositeOperation = 'source-over';
    } else {
      const byFace = this.byFace(pieces);
      this.drawIn(g, byFace, null);
      if (this.line) this.drawLines(g, byFace, this.line);
    }
  }

  private byFace(pieces: readonly CoverPiece[]) {
    const byFace: CoverPath[][] = [[], [], [], [], [], []];
    for (const piece of pieces) for (const path of piece.coverPaths(this.N)) byFace[path.face].push(path);
    return byFace;
  }

  /** The pieces' outlines, in the picture's green channel; the shadows are in red. Green climbs from 0 at LINE_REACH
   * from a piece to full beside it, so the cube can draw the line finer as the player zooms in. */
  private drawLines(g: CanvasRenderingContext2D, byFace: CoverPath[][], line: LineShape) {
    const { size, N } = this, cell = size / N, petal = line === PETAL_LINE;
    g.save();
    g.globalCompositeOperation = 'lighten';
    g.lineCap = g.lineJoin = 'round';
    byFace.forEach((paths, face) => {
      if (!paths.length) return;
      const x0 = (face % COLS) * size, y0 = Math.floor(face / COLS) * size;
      const bodies = new Path2D(), heads = new Path2D();
      for (const { points, tip, tipScale = 1 } of paths) {
        points.forEach(([x, y], i) => i ? bodies.lineTo(x0 + x * cell, y0 + y * cell) : bodies.moveTo(x0 + x * cell, y0 + y * cell));
        if (points.length === 1) bodies.lineTo(x0 + points[0][0] * cell + 0.01, y0 + points[0][1] * cell);
        if (!tip) continue;
        const [x, y] = points[points.length - 1], [dx, dy] = tip, [front, half, back] = line.head;
        const at = (along: number, side: number): [number, number] => [x0 + (x + (dx * along - dy * side) * tipScale) * cell, y0 + (y + (dy * along + dx * side) * tipScale) * cell];
        if (petal) {
          heads.moveTo(...at(back, 0));
          heads.bezierCurveTo(...at(-0.12, half), ...at(0.15, half), ...at(front, 0));
          heads.bezierCurveTo(...at(0.15, -half), ...at(-0.12, -half), ...at(back, 0));
        } else { heads.moveTo(...at(front, 0)); heads.lineTo(...at(back, half)); heads.lineTo(...at(back, -half)); }
        heads.closePath();
      }
      g.save();
      g.beginPath(); g.rect(x0, y0, size, size); g.clip();
      for (let step = 1; step <= LINE_STEPS; step++) {
        const wide = LINE_REACH * (1 - step / LINE_STEPS);
        g.strokeStyle = g.fillStyle = `rgb(0,${Math.round(255 * step / LINE_STEPS)},0)`;
        g.lineWidth = (line.half + wide) * 2 * cell;
        g.stroke(bodies);
        if (step === LINE_STEPS) g.fill(heads);
        // The corners are drawn in from the head's own, and the round pen makes up the difference.
        g.lineWidth = Math.max(0.01, (wide + (petal ? 0 : 0.045)) * 2 * cell);
        g.stroke(heads);
      }
      g.restore();
    });
    g.restore();
  }

  private drawIn(g: CanvasRenderingContext2D, byFace: CoverPath[][], color: THREE.Color | null) {
    const rgb = color ? color.getStyle().slice(4, -1) : '255,0,0';
    const { size, N } = this, cell = size / N;
    g.lineCap = g.lineJoin = 'round';
    byFace.forEach((paths, face) => {
      if (!paths.length) return;
      const x0 = (face % COLS) * size, y0 = Math.floor(face / COLS) * size;
      g.save();
      g.beginPath(); g.rect(x0, y0, size, size); g.clip();
      g.beginPath();
      for (const { points } of paths) {
        points.forEach(([x, y], i) => i ? g.lineTo(x0 + x * cell, y0 + y * cell) : g.moveTo(x0 + x * cell, y0 + y * cell));
        if (points.length === 1) g.lineTo(x0 + points[0][0] * cell + 0.01, y0 + points[0][1] * cell);
      }
      const core = this.strokes[this.strokes.length - 1][0];
      for (const [width, alpha] of this.strokes) {
        g.strokeStyle = `rgba(${rgb},${alpha})`;
        g.lineWidth = width * cell;
        g.stroke();
      }
      for (const { points, tip, tipKind, tipScale = 1 } of paths) {
        if (this.lights || !tip) continue; // the strokes are wide enough
        for (const [width, alpha] of this.strokes) {
          const soft = (width - core) * cell;
          g.fillStyle = g.strokeStyle = `rgba(${rgb},${alpha})`;
          const [x, y] = points[points.length - 1], [dx, dy] = tip;
          const at = (along: number, side: number): [number, number] => [x0 + (x + (dx * along - dy * side) * tipScale) * cell, y0 + (y + (dy * along + dx * side) * tipScale) * cell];
          g.beginPath();
          if (tipKind === 'petal') {
            g.moveTo(...at(-0.27, 0));
            g.bezierCurveTo(...at(-0.12, 0.32), ...at(0.15, 0.32), ...at(0.43, 0));
            g.bezierCurveTo(...at(0.15, -0.32), ...at(-0.12, -0.32), ...at(-0.27, 0));
          } else {
            g.moveTo(...at(0.42, 0)); g.lineTo(...at(-0.08, 0.32)); g.lineTo(...at(-0.08, -0.32));
          }
          g.closePath();
          g.fill();
          if (soft) { g.lineWidth = soft; g.stroke(); }
        }
      }
      g.restore();
    });
  }

  dispose() { this.texture.dispose(); }
}

const LOOKUP = `
uniform sampler2D uCover;
uniform float uN;
varying vec3 vHedge;
varying vec3 vHedgeRoot;
// A point on the cube as (face, x, y), with x and y running 0..1 across that face.
vec3 hedgeFace(vec3 root, vec3 p) {
  vec3 a = abs(root);
  vec3 r = a.x >= a.y && a.x >= a.z ? vec3(root.x < 0. ? 1. : 0., p.yz) : a.y >= a.z ? vec3(root.y < 0. ? 3. : 2., p.zx) : vec3(root.z < 0. ? 5. : 4., p.xy);
  return vec3(r.x, r.yz / uN + .5);
}
vec3 hedgeColor(vec3 f) {
  vec2 half_ = vec2(.5) * vec2(3., 2.) / vec2(textureSize(uCover, 0));
  vec2 uv = clamp(f.yz, half_, 1. - half_);
  return texture2D(uCover, (vec2(mod(f.x, 3.), floor(f.x / 3.)) + uv) / vec2(3., 2.)).rgb;
}
float hedgeCover(vec3 f) { return hedgeColor(f).r; }`;

/** What else is drawn on a sheet: nothing, the grid pressed in as grooves, or a block of ice with the grid etched on it. */
export type SheetFinish = 'plain' | 'grooves' | 'ice';
export interface IceUniforms {
  [name: string]: THREE.IUniform;
  uFrost: { value: THREE.Texture | null };
  uInside: { value: THREE.Texture | null };
  uDeep: { value: THREE.Color };
  uCloud: { value: THREE.Color };
  uRime: { value: THREE.Color };
  /** 1 once the pictures have loaded. */
  uReady: { value: number };
}

/** Ice: a cloudy inside that shifts as you turn it, as if it were below the surface, under white frost. */
const ICE = `
      vec3 gaze = hedgeFace(vHedgeRoot, normalize(vHedge - vEye) * uN);
      float into = max(.35, abs(dot(normalize(vHedge - vEye), step(vec3(max(abs(vHedgeRoot.x), max(abs(vHedgeRoot.y), abs(vHedgeRoot.z)))), abs(vHedgeRoot)))));
      vec2 below = (gaze.yz - .5) / into;
      // Slopes taken along the block, not the picture, which jumps where two faces meet.
      vec2 along = hedgeFace(vHedgeRoot, dFdx(vHedge)).yz - .5, down = hedgeFace(vHedgeRoot, dFdy(vHedge)).yz - .5;
      float cloud = mix(textureGrad(uInside, spot.yz + below * .035, along, down).r, textureGrad(uInside, spot.zy * .7 + .13 + below * .13, along, down).r, .45);
      float frost = textureGrad(uFrost, clamp(spot.yz, .002, .998), along, down).r;
      cloud = mix(.36, cloud, uReady); frost *= uReady;
      diffuseColor.rgb = mix(uDeep, uCloud, smoothstep(.12, .68, cloud));`;

/** The same shadows on a flat sheet of paper or icing: thinner, closer and with crisper edges.
 */
export function shadeSheet(material: THREE.Material, uniforms: Cover['uniforms'], depth: { value: number }, finish: SheetFinish = 'plain', ice?: IceUniforms) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { uDepth: depth }, ice);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${LOOKUP}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHedge = vHedgeRoot = transformed;\nvEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;')
      .replace('#include <common>', '#include <common>\nvarying vec3 vEye;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uLight;
      uniform float uDepth;
      uniform float uGrid;
      uniform vec3 uLine;
      uniform float uLineMix, uLineWidth;
      uniform vec2 uRise;
      varying vec3 vEye;
      ${finish === 'ice' ? 'uniform sampler2D uFrost, uInside;\nuniform vec3 uDeep, uCloud, uRime;\nuniform float uReady;' : ''}
      ${LOOKUP}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 spot = hedgeFace(vHedgeRoot, vHedge);${finish === 'ice' ? ICE : ''}
      vec2 sun = hedgeFace(vHedgeRoot, uLight * uN).yz - .5;
      float under = hedgeCover(spot);
      float near = hedgeCover(vec3(spot.x, spot.yz + sun * .09 / uN));
      float far_ = hedgeCover(vec3(spot.x, spot.yz + sun * .19 / uN));
      diffuseColor.rgb *= 1. - uDepth * max(.5 * under, .65 * near + .35 * far_);
      ${finish === 'grooves' ? `if (uGrid > 0.) {
        // Each groove has a shaded wall and, on the side facing the sun, a bright one.
        vec2 q = fract(spot.yz * uN + .5) - .5;
        vec2 inside = step(vec2(.5), spot.yz * uN) * step(spot.yz * uN, vec2(uN - .5));
        vec2 soft = min(fwidth(spot.yz * uN), vec2(.03)); // it jumps where two faces meet
        vec2 cut = (1. - smoothstep(vec2(.006), vec2(.016) + soft, abs(q))) * inside;
        vec2 lit = (1. - smoothstep(vec2(.0), vec2(.016) + soft, abs(q + sign(sun) * .028))) * inside;
        diffuseColor.rgb *= 1. - uGrid * max(cut.x, cut.y);
        diffuseColor.rgb *= 1. + .3 * uGrid * max(lit.x, lit.y);
      }` : ''}
      ${finish === 'ice' ? `// Fine white lines, etched.
      vec2 q = fract(spot.yz * uN + .5) - .5;
      vec2 inside = step(vec2(.5), spot.yz * uN) * step(spot.yz * uN, vec2(uN - .5));
      vec2 soft = min(fwidth(spot.yz * uN), vec2(.03));
      vec2 etch = (1. - smoothstep(vec2(.002), vec2(.007) + soft, abs(q))) * inside;
      frost = max(frost, uGrid * max(etch.x, etch.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, uRime, frost);` : ''}
      // Each piece's outline, looked up where this line of sight passes the piece's lower and upper edges.
      vec3 sight = normalize(vHedge - vEye), big = abs(vHedgeRoot);
      float steep = max(.2, abs(dot(sight, step(vec3(max(big.x, max(big.y, big.z))), big))));
      vec2 slant = (hedgeFace(vHedgeRoot, sight * uN).yz - .5) / steep;
      float line = max(hedgeColor(vec3(spot.x, spot.yz - slant * uRise.x / uN)).g, hedgeColor(vec3(spot.x, spot.yz - slant * uRise.y / uN)).g);
      // A line a couple of pixels wide, but never wider than suits the grid.
      vec2 step_ = fwidth(vHedge.xy) + fwidth(vHedge.yz) + fwidth(vHedge.zx);
      float dot_ = max(step_.x, step_.y) * .5;
      float edge = 1. - clamp(3.2 * dot_, .035, uLineWidth) / ${LINE_REACH.toFixed(2)};
      float blur = clamp(dot_ / ${LINE_REACH.toFixed(2)} * .5, .03, .2);
      diffuseColor.rgb = mix(diffuseColor.rgb, uLine, smoothstep(edge - blur, edge + blur, line) * uLineMix);`);
    if (finish === 'ice') {
      // Frost catches light from everywhere, so it stays white on the shaded sides.
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRime * frost * .2;');
    }
  };
  material.customProgramCacheKey = () => 'sheet-' + finish;
}

export interface GlassUniforms {
  [name: string]: THREE.IUniform;
  /** Light caught in the edges of each face, and 1 once it has loaded. */
  uMist: { value: THREE.Texture | null };
  uReady: { value: number };
  uEdge: { value: THREE.Color };
}

/** Smoked glass: the tubes' light spread over it and again, fainter, deeper inside; hazy bright edges; a hairline grid. */
export function shadeGlass(material: THREE.Material, uniforms: Cover['uniforms'], glass: GlassUniforms) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, glass);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vEye;\nvarying float vBend;\n${LOOKUP}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vHedge = vHedgeRoot = transformed;
      vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
      vBend = 1. - max(abs(normal.x), max(abs(normal.y), abs(normal.z)));`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uGrid, uReady;
      uniform sampler2D uMist;
      uniform vec3 uEdge;
      varying vec3 vEye;
      varying float vBend;
      ${LOOKUP}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 spot = hedgeFace(vHedgeRoot, vHedge);
      vec3 gaze = normalize(vHedge - vEye);
      float into = max(.35, abs(dot(gaze, step(vec3(max(abs(vHedgeRoot.x), max(abs(vHedgeRoot.y), abs(vHedgeRoot.z)))), abs(vHedgeRoot)))));
      vec2 below = (hedgeFace(vHedgeRoot, gaze * uN).yz - .5) / into;
      vec3 pool = hedgeColor(spot);
      vec3 deep = hedgeColor(vec3(spot.x, spot.yz + below * .42 / uN));
      vec2 along = hedgeFace(vHedgeRoot, dFdx(vHedge)).yz - .5, down = hedgeFace(vHedgeRoot, dFdy(vHedge)).yz - .5;
      float mist = textureGrad(uMist, clamp(spot.yz, .002, .998), along, down).r * uReady;
      vec2 q = fract(spot.yz * uN + .5) - .5;
      vec2 inside = step(vec2(.5), spot.yz * uN) * step(spot.yz * uN, vec2(uN - .5));
      vec2 soft = min(fwidth(spot.yz * uN), vec2(.03));
      vec2 fine = (1. - smoothstep(vec2(.002), vec2(.006) + soft, abs(q))) * inside;
      totalEmissiveRadiance += pool * .42 + deep * .24
        + uEdge * (mist * mist * .42 + mist * .035 + smoothstep(.0, .26, vBend) * .42)
        + (uEdge * .3 + pool * 1.2) * uGrid * max(fine.x, fine.y);`);
  };
  material.customProgramCacheKey = () => 'smoked-glass';
}

/** Shade a hedge material under and beside the pieces, and trim the grid into it. */
export function shadeHedge(material: THREE.Material, uniforms: Cover['uniforms'], sprigs: boolean) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nuniform float uGrid;\n${LOOKUP}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${sprigs ? `vHedgeRoot = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
      transformed.y *= 1. - .62 * hedgeCover(hedgeFace(vHedgeRoot, vHedgeRoot));
      vHedge = (instanceMatrix * vec4(transformed, 1.)).xyz;
      if (uGrid > 0.) {
        // Clip each sprig to its own cell, like a trimmed hedge, but let it hang over the cube's edges.
        vec3 side = abs(vHedgeRoot), cell = floor(vHedgeRoot + uN * .5);
        vec3 low = mix(cell + .05, vec3(-9.), lessThan(cell, vec3(.5))) - uN * .5;
        vec3 high = mix(cell + .95, vec3(uN + 9.), greaterThan(cell, vec3(uN - 1.5))) - uN * .5;
        vec3 flat_ = step(side + .001, vec3(max(side.x, max(side.y, side.z))));
        vec3 clipped = mix(vHedge, clamp(vHedge, low, high), flat_);
        transformed += inverse(mat3(instanceMatrix)) * (clipped - vHedge);
        vHedge = clipped;
      }` : 'vHedge = vHedgeRoot = transformed;'}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uGrid;
      uniform vec3 uLight;
      ${LOOKUP}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 spot = hedgeFace(vHedgeRoot, vHedge);
      // The sun's direction, seen from this face.
      vec3 sun = hedgeFace(vHedgeRoot, uLight * uN);
      float rise = max(.55, dot(uLight, sign(vHedgeRoot) * step(vec3(max(abs(vHedgeRoot.x), max(abs(vHedgeRoot.y), abs(vHedgeRoot.z)))), abs(vHedgeRoot))));
      vec3 behind = vec3(spot.x, spot.yz + (sun.yz - .5) / rise * .3 / uN);
      float touch = hedgeCover(spot), shadow_ = hedgeCover(behind);
      diffuseColor.rgb *= (1. - .6 * touch) * (1. - .62 * shadow_);
      vec2 trim = abs(fract(spot.yz * uN) - .5);
      diffuseColor.rgb *= 1. - uGrid * smoothstep(.41, .47, max(trim.x, trim.y));`);
  };
  material.customProgramCacheKey = () => sprigs ? 'hedge-sprigs' : 'hedge-bed';
}
