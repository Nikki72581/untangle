import * as THREE from 'three';
import { V3, eq, exitLine, toWorld } from './cube';
import type { WormDef } from './level';

const LIFT = 0.36; // how far worm centres float above the hedge surface
const SPACING = 0.11; // arc-length distance between body spheres
const BODY_R = 0.22;
const HEAD_R = 0.3;

const sphereGeo = new THREE.SphereGeometry(1, 20, 14);
const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const WHITE = new THREE.Color(0xffffff);
const RED = new THREE.Color(0xff2a3a);

export type WormState = 'idle' | 'exiting' | 'bump' | 'gone';

/**
 * Visual worm. It is drawn as a chain of spheres placed along a polyline:
 * the body path (tail → head) followed by the exit path (straight ahead to the
 * face edge, then off into the air). Moving the worm = sliding every sphere
 * forward along that polyline, so the body follows the head like a snake.
 */
export class WormView {
  readonly group = new THREE.Group();
  state: WormState = 'idle';

  private pts: THREE.Vector3[] = [];
  private nrms: THREE.Vector3[] = [];
  private cum: number[] = [];
  private bodyLen = 0;
  private edgeS = 0; // arc length at which the head leaves the hedge
  private totalLen = 0;

  private offset = 0;
  private speed = 0;
  private bumpDist = 0;
  private bumpT = 0;
  private flashT = 0;
  private glowT = 0;

  private body: THREE.InstancedMesh;
  private head: THREE.Group;
  private bodyMat: THREE.MeshPhysicalMaterial;
  private headMat: THREE.MeshPhysicalMaterial;
  private base: THREE.Color;
  private count: number;

  constructor(readonly def: WormDef, N: number) {
    this.buildPath(N);
    this.base = new THREE.Color(def.color);

    const matOpts = { roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.2, transparent: true };
    this.bodyMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, ...matOpts });
    this.headMat = new THREE.MeshPhysicalMaterial({ color: this.base.clone().lerp(WHITE, 0.08), ...matOpts });

    this.count = Math.ceil(this.bodyLen / SPACING) + 1;
    this.body = new THREE.InstancedMesh(sphereGeo, this.bodyMat, this.count);
    const c = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      // Lighter towards the tail, with a soft stripe for a gummy look.
      const t = i / (this.count - 1);
      const stripe = 0.06 * Math.sin(i * 0.9);
      this.body.setColorAt(i, c.copy(this.base).lerp(WHITE, 0.3 * (1 - t) + stripe));
    }
    this.body.userData.wormId = def.id;
    this.group.add(this.body);

    this.head = this.buildHead();
    this.group.add(this.head);
    this.layout();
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
        // Crossing a cube edge: add a rounded corner point. The step direction
        // that caused the wrap is b's normal.
        const bend = v3(a.n).add(v3(b.n)).normalize();
        const edge = v3(a.p).multiplyScalar(0.5).addScaledVector(v3(b.n), 0.5).addScaledVector(bend, LIFT);
        push(edge, bend);
      }
      push(v3(toWorld(b, LIFT)), v3(b.n));
    }
    this.bodyLen = this.cum[this.cum.length - 1];

    // Exit path: straight ahead across the face, over the edge, and away.
    const headCell = cells[cells.length - 1];
    const n = v3(headCell.n);
    const line = exitLine(headCell, dir, N);
    for (const c of line) push(v3(toWorld(c, LIFT)), n);
    const last = line.length ? line[line.length - 1] : headCell;
    const edge = v3(last.p).multiplyScalar(0.5).addScaledVector(v3(dir), 0.5).addScaledVector(n, LIFT);
    push(edge, n);
    this.edgeS = this.cum[this.cum.length - 1];
    push(edge.clone().addScaledVector(v3(dir), this.bodyLen + 4).addScaledVector(n, 1.2), n);
    this.totalLen = this.cum[this.cum.length - 1];
  }

  private buildHead() {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(sphereGeo, this.headMat);
    ball.scale.setScalar(HEAD_R);
    g.add(ball);
    // Face details are authored for a 0.34-radius head; scale them to fit.
    const face = new THREE.Group();
    face.scale.setScalar(HEAD_R / 0.34);
    g.add(face);

    const dark = new THREE.MeshBasicMaterial({ color: 0x3a2030 });
    const arc = new THREE.TorusGeometry(0.055, 0.016, 8, 16, Math.PI);
    // Local frame: +z = forward (crawl direction), +y = away from the hedge.
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(arc, dark);
      eye.position.set(sx * 0.12, 0.315, 0.07);
      eye.rotation.x = Math.PI / 2; // ∩ happy closed eye
      face.add(eye);
      const cheek = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: 0xff7fa0, transparent: true, opacity: 0.7 }));
      cheek.scale.set(0.055, 0.02, 0.035);
      cheek.position.set(sx * 0.2, 0.265, -0.04);
      face.add(cheek);
    }
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 16, Math.PI), dark);
    mouth.position.set(0, 0.33, -0.05);
    mouth.rotation.x = -Math.PI / 2; // ∪ smile
    face.add(mouth);

    // Leaf sprout on top of the head.
    const sprout = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x9be05a, roughness: 0.5 });
    for (const sx of [-1, 1]) {
      const leaf = new THREE.Mesh(sphereGeo, leafMat);
      leaf.scale.set(0.045, 0.11, 0.02);
      leaf.position.set(sx * 0.07, 0.08, 0);
      leaf.rotation.z = -sx * 0.8;
      sprout.add(leaf);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 6), leafMat);
    stem.position.y = 0.03;
    sprout.add(stem);
    sprout.position.set(0, 0.2, 0.26);
    sprout.rotation.x = Math.PI / 4;
    face.add(sprout);

    g.traverse((o) => (o.userData.wormId = this.def.id));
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
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    for (let i = 0; i < this.count; i++) {
      const s = this.offset + Math.min(i * SPACING, this.bodyLen);
      const t = i / (this.count - 1);
      const r = BODY_R * (0.55 + 0.45 * Math.min(1, t / 0.35));
      m.compose(this.sample(s).pos, q, sc.setScalar(r));
      this.body.setMatrixAt(i, m);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.body.computeBoundingSphere();

    const { pos, tan, nrm } = this.sample(this.offset + this.bodyLen);
    const up = nrm.addScaledVector(tan, -nrm.dot(tan)).normalize();
    const right = new THREE.Vector3().crossVectors(up, tan);
    this.head.position.copy(pos);
    this.head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, tan));
  }

  /** Slide off the hedge. */
  exit() {
    this.state = 'exiting';
    this.speed = 4;
  }

  /** Crawl forward `dist` units, hit something, and spring back. */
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

  reset() {
    this.state = 'idle';
    this.offset = 0;
    this.group.visible = true;
    this.setOpacity(1);
    this.layout();
  }

  private setOpacity(o: number) {
    this.bodyMat.opacity = this.headMat.opacity = o;
    this.head.traverse((c) => {
      const mat = (c as THREE.Mesh).material as THREE.Material | undefined;
      if (mat && mat !== this.headMat) {
        mat.transparent = true;
        mat.opacity = Math.min(o, mat.userData.baseOpacity ?? (mat.userData.baseOpacity = mat.opacity));
      }
    });
  }

  update(dt: number) {
    let moved = false;
    if (this.state === 'exiting') {
      this.speed += dt * 16;
      this.offset += this.speed * dt;
      const headS = this.offset + this.bodyLen;
      const past = Math.max(0, (headS - this.edgeS) / (this.totalLen - this.edgeS));
      this.setOpacity(1 - past * past);
      if (headS >= this.totalLen) {
        this.state = 'gone';
        this.group.visible = false;
      }
      moved = true;
    } else if (this.state === 'bump') {
      this.bumpT += dt;
      const phase = Math.min(this.bumpT / 0.5, 1);
      // Quick lunge forward, slower recoil.
      const k = phase < 0.4 ? Math.sin((phase / 0.4) * Math.PI / 2) : Math.cos(((phase - 0.4) / 0.6) * Math.PI / 2);
      this.offset = this.bumpDist * k;
      if (phase >= 1) {
        this.offset = 0;
        this.state = 'idle';
      }
      moved = true;
    }
    if (moved) this.layout();

    // Emissive feedback: red flash when blocking, colour pulse for hints.
    const e = new THREE.Color(0, 0, 0);
    if (this.flashT > 0) {
      this.flashT -= dt;
      e.copy(RED).multiplyScalar(0.6 * Math.max(0, this.flashT / 0.8) * (0.6 + 0.4 * Math.sin(this.flashT * 30)));
    } else if (this.glowT > 0) {
      this.glowT -= dt;
      e.copy(this.base).multiplyScalar(0.55 * (0.5 + 0.5 * Math.sin(this.glowT * 9)) * Math.min(1, this.glowT));
    }
    this.bodyMat.emissive.copy(e);
    this.headMat.emissive.copy(e);
  }

  /** World-space normal of the face the head sits on (for camera hints). */
  headNormal() {
    return v3(this.def.cells[this.def.cells.length - 1].n);
  }
}
