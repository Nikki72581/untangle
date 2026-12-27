import * as THREE from 'three';

/** A stretch of a piece's body lying on one face: x and y run 0..N across it. */
export interface CoverPath { face: number; points: [number, number][] }
export interface CoverPiece { id: number; state: string; coverPaths(N: number): CoverPath[] }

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
  };
  private readonly N: number;
  private readonly size: number;
  private readonly still = document.createElement('canvas');
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private last = '';

  constructor(N: number) {
    this.N = N;
    this.size = Math.min(384, N * 24);
    for (const c of [this.still, this.canvas]) { c.width = this.size * COLS; c.height = this.size * ROWS; }
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.uniforms = { uCover: { value: this.texture }, uN: { value: N }, uGrid: { value: 0 }, uLight: { value: new THREE.Vector3(0, 1, 0) } };
  }

  update(pieces: readonly CoverPiece[]) {
    const idle = pieces.filter(p => p.state === 'idle');
    const moving = pieces.filter(p => p.state === 'exiting' || p.state === 'bump');
    const key = idle.map(p => p.id).join();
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
    const { size, N } = this, cell = size / N;
    const byFace: [number, number][][][] = [[], [], [], [], [], []];
    for (const piece of pieces) for (const path of piece.coverPaths(N)) byFace[path.face].push(path.points);
    g.lineCap = g.lineJoin = 'round';
    byFace.forEach((paths, face) => {
      if (!paths.length) return;
      const x0 = (face % COLS) * size, y0 = Math.floor(face / COLS) * size;
      g.save();
      g.beginPath(); g.rect(x0, y0, size, size); g.clip();
      g.beginPath();
      for (const points of paths) {
        points.forEach(([x, y], i) => i ? g.lineTo(x0 + x * cell, y0 + y * cell) : g.moveTo(x0 + x * cell, y0 + y * cell));
        if (points.length === 1) g.lineTo(x0 + points[0][0] * cell + 0.01, y0 + points[0][1] * cell);
      }
      // Keep the leaf depression just wider than the slimmer body (plus a soft shadow).
      // Wide and faint to narrow and solid: no blur filter, which Safari lacks.
      for (const [width, alpha] of [[0.64, 0.22], [0.50, 0.3], [0.38, 0.45], [0.28, 0.7]]) {
        g.strokeStyle = `rgba(255,255,255,${alpha})`;
        g.lineWidth = width * cell;
        g.stroke();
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
float hedgeCover(vec3 f) {
  vec2 half_ = vec2(.5) * vec2(3., 2.) / vec2(textureSize(uCover, 0));
  vec2 uv = clamp(f.yz, half_, 1. - half_);
  return texture2D(uCover, (vec2(mod(f.x, 3.), floor(f.x / 3.)) + uv) / vec2(3., 2.)).r;
}`;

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
