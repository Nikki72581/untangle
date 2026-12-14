import * as THREE from 'three';
import { V3, eq, exitLine, toWorld } from './cube';
import type { ArrowDef } from './level';
import { creatureRadius, faceGeometry, faceTexture, snakeHeadGeometry } from './creatures';
import type { PieceStyle, Expression } from './creatures';

const LIFT = 0.07; // how far the arrow's centre line sits above the cube face
const SPACING = 0.08; // arc-length distance between shaft cross-sections
const RING = 8; // vertices around each shaft cross-section
const BODY_R = 0.16; // half-width of the arrow's shaft
const FLAT = 0.2; // shaft thickness relative to its width (lower = flatter)

const sphereGeo = new THREE.SphereGeometry(1, 16, 10);
const headGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.44);
  s.lineTo(0.36, -0.06);
  s.quadraticCurveTo(0, 0.04, -0.36, -0.06);
  s.lineTo(0, 0.44);
  const depth = 0.03;
  const bevel = 0.012;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  // Shape is drawn in XY pointing +Y; lay it flat so it points +Z with thickness on Y,
  // centred on the shaft's centre line.
  g.rotateX(Math.PI / 2);
  g.translate(0, depth / 2, 0);
  return g;
})();

const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
const FLASH = new THREE.Color('#c0674f');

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

  private offset = 0;
  private speed = 0;
  private bumpDist = 0;
  private bumpT = 0;
  private flashT = 0;
  private glowT = 0;

  private body: THREE.Mesh;
  private tail: THREE.Mesh;
  private head: THREE.Mesh;
  private headRig = new THREE.Group();
  private face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private expression: Expression | null = null;
  private style: PieceStyle = 'classic';
  private faceClock = 0;
  private mat: THREE.MeshStandardMaterial;
  private base: THREE.Color;
  private count: number;

  constructor(readonly def: ArrowDef, N: number, color: string, style: PieceStyle = 'classic') {
    this.buildPath(N);
    this.base = new THREE.Color(color);
    this.mat = new THREE.MeshStandardMaterial({ color: this.base, roughness: 0.6, metalness: 0, transparent: true });

    this.count = Math.ceil(this.bodyLen / SPACING) + 1;
    this.body = new THREE.Mesh(this.shaftGeometry(), this.mat);
    this.tail = new THREE.Mesh(sphereGeo, this.mat); // rounded end cap
    this.tail.scale.set(BODY_R, BODY_R * FLAT, BODY_R);
    this.head = new THREE.Mesh(headGeo, this.mat);
    for (const m of [this.body, this.tail, this.head]) m.userData.arrowId = def.id;
    this.headRig.add(this.head);
    this.group.add(this.body, this.tail, this.headRig);
    this.faceClock = (def.id * 1.61803398875) % 5;
    if (style === 'classic') this.layout();
    else this.setStyle(style);
  }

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
  }

  /** Index buffer for a tube of `count` rings; positions are filled in by layout(). */
  private shaftGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * RING * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.count * RING * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.count - 1; i++) {
      for (let j = 0; j < RING; j++) {
        const a = i * RING + j;
        const b = i * RING + ((j + 1) % RING);
        const c = a + RING;
        const d = b + RING;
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
    const creature = this.style !== 'classic';
    const flat = creature ? 0.56 : FLAT;
    for (let i = 0; i < this.count; i++) {
      const s = Math.min(i * SPACING, this.bodyLen);
      const smp = this.sample(this.offset + s);
      const radius = creatureRadius(this.style, s, this.bodyLen);
      if (creature) smp.pos.addScaledVector(smp.nrm, 0.085);
      const up = smp.nrm.addScaledVector(smp.tan, -smp.nrm.dot(smp.tan)).normalize();
      right.crossVectors(up, smp.tan).normalize();
      for (let j = 0; j < RING; j++) {
        const a = (j / RING) * Math.PI * 2;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        p.copy(smp.pos).addScaledVector(right, cx * radius).addScaledVector(up, cy * radius * flat);
        nv.copy(right).multiplyScalar(cx * flat).addScaledVector(up, cy).normalize();
        pos.setXYZ(i * RING + j, p.x, p.y, p.z);
        nor.setXYZ(i * RING + j, nv.x, nv.y, nv.z);
      }
      if (i === 0) {
        this.tail.scale.set(radius, radius * flat, radius);
        this.tail.position.copy(smp.pos);
        this.tail.quaternion.setFromUnitVectors(UP, up);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    this.body.geometry.computeBoundingSphere();

    const h = this.sample(this.offset + this.bodyLen + (creature ? 0.0001 : 0));
    if (creature) h.pos.addScaledVector(h.nrm, 0.085);
    const hUp = h.nrm.addScaledVector(h.tan, -h.nrm.dot(h.tan)).normalize();
    const hRight = new THREE.Vector3().crossVectors(hUp, h.tan);
    this.headRig.position.copy(h.pos);
    this.headRig.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hRight, hUp, h.tan));
  }

  /** Change only the render skin; keep the exact path, offset, state and progress. */
  setStyle(style: PieceStyle) {
    if (style === this.style) return;
    this.style = style;
    this.expression = null;
    if (style === 'classic') {
      this.head.geometry = headGeo;
      this.head.position.set(0, 0, 0);
      this.head.scale.setScalar(1);
      this.mat.roughness = 0.6;
      if (this.face) {
        this.headRig.remove(this.face);
        this.face.material.dispose();
        this.face = null;
      }
    } else {
      this.head.geometry = style === 'snake' ? snakeHeadGeometry : sphereGeo;
      this.head.position.set(0, 0.025, 0.045);
      this.head.scale.set(style === 'snake' ? 0.25 : 0.28, 0.145, style === 'snake' ? 0.38 : 0.31);
      this.mat.roughness = 0.72;
      if (!this.face) {
        const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, alphaTest: 0.03, toneMapped: false });
        this.face = new THREE.Mesh(faceGeometry, material);
        this.face.position.set(0, 0.177, 0.045);
        this.face.userData.arrowId = this.def.id;
        // Draw the decal after the translucent body/head (which fade during exits).
        this.face.renderOrder = 1;
        this.headRig.add(this.face);
      }
      this.face.scale.set(style === 'snake' ? 0.9 : 1, 1, style === 'snake' ? 1.16 : 1);
      this.updateFace(0, false);
    }
    this.layout();
  }

  private updateFace(dt: number, animate: boolean) {
    if (!this.face || this.style === 'classic') return;
    if (animate) this.faceClock = (this.faceClock + dt) % (4.8 + (this.def.id % 7) * 0.21);
    const expression: Expression = this.state === 'exiting' ? 'happy' : this.state === 'bump' || this.flashT > 0 ? 'worried' : animate && this.faceClock < 0.14 ? 'blink' : 'calm';
    if (this.expression !== expression) {
      this.face.material.map = faceTexture(this.style, expression);
      this.face.material.needsUpdate = true;
      this.expression = expression;
    }
    this.face.material.opacity = this.mat.opacity;
  }

  /** Release per-arrow GPU resources; head, tail and face geometry/textures are shared. */
  dispose() {
    this.body.geometry.dispose();
    this.face?.material.dispose();
    this.mat.dispose();
  }

  /** Slide off the cube. */
  exit() {
    this.state = 'exiting';
    this.speed = 4;
  }

  /** Slide forward `dist` units, hit something, and spring back. */
  bump(dist: number) {
    this.state = 'bump';
    this.bumpDist = dist;
    this.bumpT = 0;
  }

  flash() {
    this.flashT = 0.8;
  }

  glow() {
    this.glowT = 2.2;
  }

  /** Repaint (when the player picks another colour theme). */
  setColor(color: string) {
    this.base.set(color);
    this.mat.color.copy(this.base);
  }

  /** Already gone (restoring a saved game): hide without animating. */
  hide() {
    this.state = 'gone';
    this.group.visible = false;
  }

  reset() {
    this.state = 'idle';
    this.offset = 0;
    this.group.visible = true;
    this.mat.opacity = 1;
    this.flashT = this.glowT = 0;
    this.mat.emissive.setRGB(0, 0, 0);
    this.updateFace(0, false);
    this.layout();
  }

  update(dt: number, animateFaces = true) {
    if (this.state === 'gone') return;
    let moved = false;
    if (this.state === 'exiting') {
      this.speed += dt * 16;
      this.offset += this.speed * dt;
      const headS = this.offset + this.bodyLen;
      const past = Math.max(0, (headS - this.edgeS) / (this.totalLen - this.edgeS));
      this.mat.opacity = Math.max(0, 1 - past * past);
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

    // Feedback: a terracotta pulse when blocking, a soft colour pulse for hints.
    const e = this.mat.emissive.setRGB(0, 0, 0);
    if (this.flashT > 0) {
      this.flashT -= dt;
      e.copy(FLASH).multiplyScalar(0.7 * Math.max(0, this.flashT / 0.8) * (0.6 + 0.4 * Math.sin(this.flashT * 30)));
    } else if (this.glowT > 0) {
      this.glowT -= dt;
      e.copy(this.base).multiplyScalar(0.5 * (0.5 + 0.5 * Math.sin(this.glowT * 9)) * Math.min(1, this.glowT));
    }
  }

  /** Normal of the face the head sits on (for turning the camera to a hint). */
  headNormal() {
    return v3(this.def.cells[this.def.cells.length - 1].n);
  }
}
