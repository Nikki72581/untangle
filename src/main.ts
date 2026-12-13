import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { allCells, cellKey } from './cube';
import { buildHedge } from './hedge';
import { Level, WormDef, findBlocker, generateLevel, occupancy } from './level';
import { WormView } from './worm';

const MAX_HEARTS = 3;
const MAX_UNDOS = 3;
const STORAGE_KEY = 'untangle.level';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Move = { kind: 'exit'; id: number; hearts: number } | { kind: 'hit'; hearts: number };

class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private controls: OrbitControls;
  private root = new THREE.Group(); // hedge + worms, gently floats
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();

  level!: Level;
  private views: WormView[] = [];
  private hedgeCore: THREE.Object3D | null = null;
  private removed = new Set<number>();
  private hearts = MAX_HEARTS;
  private undosLeft = MAX_UNDOS;
  private history: Move[] = [];
  private over = false;

  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private fireflies!: THREE.Points;

  constructor() {
    const canvas = $<HTMLCanvasElement>('scene');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.8;

    this.setupLights();
    this.setupFireflies();
    this.scene.add(this.root);
    this.setupInput(canvas);
    this.setupUI();

    addEventListener('resize', () => this.resize());
    const saved = Number(localStorage.getItem(STORAGE_KEY)) || 1;
    this.loadLevel(saved);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ---------- scene ----------

  private setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xd8ecff, 0x2b3a1c, 1.4));
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
    sun.position.set(5, 9, 7);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xb89cff, 1.2);
    rim.position.set(-6, 3, -7);
    this.scene.add(rim);
    const lantern = new THREE.PointLight(0xffb870, 30, 30, 1.6);
    lantern.position.set(6, 5, 2);
    this.scene.add(lantern);
  }

  private setupFireflies() {
    const count = 70;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 6 + Math.random() * 10;
      const a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, (Math.random() - 0.4) * 12, Math.sin(a) * r], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,240,180,1)');
    grad.addColorStop(0.3, 'rgba(255,210,120,0.6)');
    grad.addColorStop(1, 'rgba(255,200,100,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    this.fireflies = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.35,
        map: new THREE.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(this.fireflies);
  }

  private loadLevel(n: number) {
    this.level = generateLevel(n);
    localStorage.setItem(STORAGE_KEY, String(n));

    for (const v of this.views) this.root.remove(v.group);
    this.root.clear();
    this.views = [];
    this.removed.clear();
    this.history = [];
    this.hearts = MAX_HEARTS;
    this.undosLeft = MAX_UNDOS;
    this.over = false;

    const { N, worms } = this.level;
    const occ = occupancy(worms);
    const free = allCells(N).filter((c) => !occ.has(cellKey(c)));
    const hedge = buildHedge(N, free);
    this.hedgeCore = hedge.core;
    this.root.add(hedge.group);

    for (const w of worms) {
      const v = new WormView(w, N);
      this.views.push(v);
      this.root.add(v.group);
    }

    const d = this.fitDistance();
    this.camera.position.set(1, 0.85, 1.25).normalize().multiplyScalar(d);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = N * 1.3;
    this.controls.maxDistance = N * 4;
    this.camAnim = null;

    $('tip').classList.toggle('hide', n > 2);
    this.hideOverlay();
    this.resize();
    this.updateHUD();
  }

  private fitDistance() {
    const aspect = innerWidth / innerHeight;
    return (this.level.N * 3.2 + 3) / Math.min(1, aspect * 1.05);
  }

  private resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // ---------- gameplay ----------

  remaining(): WormDef[] {
    return this.level.worms.filter((w) => !this.removed.has(w.id));
  }

  tap(id: number) {
    if (this.over) return;
    const view = this.views[id];
    if (view.state !== 'idle' || this.removed.has(id)) return;
    $('tip').classList.add('hide');

    const occ = occupancy(this.remaining());
    const blocker = findBlocker(view.def, occ, this.level.N);

    if (!blocker) {
      this.history.push({ kind: 'exit', id, hearts: this.hearts });
      this.removed.add(id);
      view.exit();
      if (this.removed.size === this.level.worms.length) {
        this.over = true;
        setTimeout(() => this.showOverlay('Untangled! 🌸', 'Every worm found its way out.', 'Next level', () => this.loadLevel(this.level.number + 1)), 1100);
      }
    } else {
      this.history.push({ kind: 'hit', hearts: this.hearts });
      view.bump(blocker.index + 0.3);
      this.views[blocker.id].flash();
      this.hearts--;
      const hearts = document.querySelectorAll('.heart');
      hearts[this.hearts]?.classList.add('shake');
      this.toast('Blocked!');
      if (this.hearts <= 0) {
        this.over = true;
        setTimeout(() => this.showOverlay('Out of hearts', 'The worms got a little tangled.', 'Try again', () => this.loadLevel(this.level.number)), 800);
      }
    }
    this.updateHUD();
  }

  private undo() {
    if (this.over || this.undosLeft <= 0) return;
    const move = this.history.pop();
    if (!move) return;
    if (move.kind === 'exit') {
      this.removed.delete(move.id);
      this.views[move.id].reset();
    }
    this.hearts = move.hearts;
    this.undosLeft--;
    this.updateHUD();
  }

  /** Highlight a worm that can leave right now, and turn the hedge towards it. */
  private hint() {
    if (this.over) return;
    const rest = this.remaining();
    const occ = occupancy(rest);
    const free = rest.filter((w) => this.views[w.id].state === 'idle' && !findBlocker(w, occ, this.level.N));
    if (!free.length) return;
    const v = this.views[free[Math.floor(Math.random() * free.length)].id];
    v.glow();
    const n = v.headNormal();
    // Look at that face from a slight angle so it still reads as a cube.
    const tilt = new THREE.Vector3(0.35, 0.3, 0.35).projectOnPlane(n);
    const to = n.add(tilt).normalize().multiplyScalar(this.camera.position.length());
    this.camAnim = { from: this.camera.position.clone(), to, t: 0 };
  }

  // ---------- input & UI ----------

  private setupInput(canvas: HTMLCanvasElement) {
    let down: { x: number; y: number; t: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.camAnim = null;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 500;
      down = null;
      if (moved < 8 && quick) this.pick(e.clientX, e.clientY);
    });
  }

  private pick(x: number, y: number) {
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = this.views.filter((v) => v.state === 'idle').map((v) => v.group);
    if (this.hedgeCore) targets.push(this.hedgeCore);
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && o.userData.wormId === undefined) o = o.parent;
    if (o) this.tap(o.userData.wormId);
  }

  private setupUI() {
    $('undo').addEventListener('click', () => this.undo());
    $('untangle').addEventListener('click', () => this.hint());
    $('settings').addEventListener('click', () => $('settings-panel').classList.remove('hidden'));
    $('close-settings').addEventListener('click', () => $('settings-panel').classList.add('hidden'));
    $('restart').addEventListener('click', () => {
      $('settings-panel').classList.add('hidden');
      this.loadLevel(this.level.number);
    });
    $('reset-progress').addEventListener('click', () => {
      $('settings-panel').classList.add('hidden');
      this.loadLevel(1);
    });
  }

  private updateHUD() {
    $('level-num').textContent = String(this.level.number);
    const heartSvg = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.2 0 3.7 1.3 5.4 3.2 1.7-1.9 3.2-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>';
    $('hearts').innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) =>
      `<span class="heart ${i >= this.hearts ? 'lost' : ''}">${heartSvg}</span>`).join('');
    const left = this.level.worms.length - this.removed.size;
    $('remaining').textContent = `${left} worm${left === 1 ? '' : 's'} left`;
    $('undo-count').textContent = String(this.undosLeft);
    $<HTMLButtonElement>('undo').disabled = this.undosLeft <= 0 || this.history.length === 0 || this.over;
  }

  private toastTimer = 0;
  private toast(msg: string) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('show'), 700);
  }

  private showOverlay(title: string, text: string, btn: string, action: () => void) {
    $('overlay-title').textContent = title;
    $('overlay-text').textContent = text;
    const b = $('overlay-btn');
    b.textContent = btn;
    b.onclick = action;
    $('overlay').classList.remove('hidden');
  }

  private hideOverlay() {
    $('overlay').classList.add('hidden');
  }

  // ---------- loop ----------

  private tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    for (const v of this.views) v.update(dt);
    this.root.position.y = Math.sin(t * 1.1) * 0.08;
    this.root.rotation.z = Math.sin(t * 0.7) * 0.01;

    const fp = this.fireflies.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      fp.setY(i, fp.getY(i) + Math.sin(t * 0.8 + i) * 0.004);
      fp.setX(i, fp.getX(i) + Math.cos(t * 0.5 + i * 1.3) * 0.003);
    }
    fp.needsUpdate = true;
    (this.fireflies.material as THREE.PointsMaterial).opacity = 0.7 + 0.3 * Math.sin(t * 2);

    if (this.camAnim) {
      this.camAnim.t = Math.min(1, this.camAnim.t + dt / 0.7);
      const k = 1 - Math.pow(1 - this.camAnim.t, 3);
      const len = this.camAnim.from.length();
      this.camera.position.copy(this.camAnim.from).normalize().lerp(this.camAnim.to.clone().normalize(), k).normalize().multiplyScalar(len);
      if (this.camAnim.t >= 1) this.camAnim = null;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

const game = new Game();
// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) Object.assign(window, { game });
