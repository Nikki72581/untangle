import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ArrowView } from './arrow';
import { Theme, buildCube } from './board';
import { cellKey } from './cube';
import { ArrowDef, Level, findBlocker, generateLevel, occupancy } from './level';

const MAX_HEARTS = 3;
/** On-screen width of the cube in world units, whatever its grid size. */
const CUBE_SIZE = 3;
const MAX_UNDOS = 3;
const LEVEL_KEY = 'untangle.level';
const THEME_KEY = 'untangle.theme';
const HINT_TEXT = 'DRAG TO TURN · TAP AN ARROW · IT SLIDES WHERE IT POINTS';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HEART_SVG =
  '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.2 0 3.7 1.3 5.4 3.2 1.7-1.9 3.2-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>';

type Move = { kind: 'exit'; id: number; hearts: number } | { kind: 'hit'; hearts: number };
type ThemePref = 'auto' | 'light' | 'dark';

class Game {
  private canvas = $<HTMLCanvasElement>('scene');
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private controls: OrbitControls;
  private root = new THREE.Group(); // cube + arrows, gently floats
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private hemi = new THREE.HemisphereLight(0xffffff, 0xe8dccb, 1.6);

  level!: Level;
  private views: ArrowView[] = [];
  private cube: ReturnType<typeof buildCube> | null = null;
  private removed = new Set<number>();
  private hearts = MAX_HEARTS;
  private undosLeft = MAX_UNDOS;
  private history: Move[] = [];
  private over = false;
  private themePref: ThemePref = (localStorage.getItem(THEME_KEY) as ThemePref) || 'auto';

  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.8;

    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff4e6, 1.6);
    key.position.set(4, 9, 6);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xf0e6ff, 0.5);
    fill.position.set(-6, -2, -5);
    this.scene.add(fill);
    this.scene.add(this.root);

    this.setupInput();
    this.setupUI();
    new ResizeObserver(() => this.resize()).observe($('stage'));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());

    this.loadLevel(Number(localStorage.getItem(LEVEL_KEY)) || 1);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ---------- theme ----------

  private theme(): Theme {
    if (this.themePref === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    return this.themePref;
  }

  private applyTheme() {
    const t = this.theme();
    const dark = t === 'dark';
    if (dark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#23201c' : '#f8f1e7');
    $('themeBtn').classList.toggle('is-dark', dark);
    document.querySelectorAll('#segTheme button').forEach((b) =>
      b.classList.toggle('on', (b as HTMLElement).dataset.v === this.themePref));
    this.hemi.intensity = dark ? 1.5 : 1.6;
    this.hemi.groundColor.set(dark ? 0x1b1916 : 0xe8dccb);
    this.cube?.setTheme(t);
  }

  // ---------- level ----------

  private loadLevel(n: number) {
    this.level = generateLevel(n);
    localStorage.setItem(LEVEL_KEY, String(n));

    this.root.clear();
    if (this.cube) this.scene.remove(this.cube.shadow);
    this.views = [];
    this.removed.clear();
    this.history = [];
    this.hearts = MAX_HEARTS;
    this.undosLeft = MAX_UNDOS;
    this.over = false;

    const { N, arrows } = this.level;
    // Bigger grids are scaled down so the cube stays the same size and the arrows get smaller.
    this.root.scale.setScalar(CUBE_SIZE / N);
    this.cube = buildCube(N, CUBE_SIZE, this.theme());
    this.root.add(this.cube.core);
    this.scene.add(this.cube.shadow);

    for (const a of arrows) {
      const v = new ArrowView(a, N);
      this.views.push(v);
      this.root.add(v.group);
    }

    this.camera.position.set(1, 0.85, 1.25).normalize().multiplyScalar(this.fitDistance());
    this.controls.target.set(0, 0, 0);
    // Allow zooming in close on dense cubes.
    this.controls.minDistance = CUBE_SIZE * (N > 6 ? 1.2 : 1.4);
    this.controls.maxDistance = CUBE_SIZE * 5;
    this.camAnim = null;

    $('done').hidden = true;
    this.setHint(HINT_TEXT);
    this.applyTheme();
    this.resize();
    this.updateHUD();
  }

  private fitDistance() {
    const { clientWidth: w, clientHeight: h } = $('stage');
    const aspect = w && h ? w / h : 0.75;
    // Keep the cube's diagonal inside the narrower side of the stage.
    return (CUBE_SIZE * 2.9 + 1.5) / Math.min(1, aspect * 1.25);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = $('stage');
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- gameplay ----------

  remaining(): ArrowDef[] {
    return this.level.arrows.filter((a) => !this.removed.has(a.id));
  }

  tap(id: number) {
    if (this.over) return;
    const view = this.views[id];
    if (view.state !== 'idle' || this.removed.has(id)) return;

    const blocker = findBlocker(view.def, occupancy(this.remaining()), this.level.N);
    if (!blocker) {
      this.history.push({ kind: 'exit', id, hearts: this.hearts });
      this.removed.add(id);
      view.exit();
      if (this.removed.size === this.level.arrows.length) {
        this.over = true;
        setTimeout(() => this.showDone(`${this.level.difficulty.toUpperCase()} · COMPLETE`, `Level ${this.level.number}`,
          `All ${this.level.arrows.length} arrows found their way out.`, 'NEXT LEVEL',
          () => this.loadLevel(this.level.number + 1)), 1000);
      }
    } else {
      this.history.push({ kind: 'hit', hearts: this.hearts });
      view.bump(blocker.index + 0.3);
      this.views[blocker.id].flash();
      this.hearts--;
      this.updateHUD();
      document.querySelectorAll('.heart')[this.hearts]?.classList.add('shake');
      this.setHint(this.hearts > 0 ? 'BLOCKED · ANOTHER ARROW IS IN THE WAY' : 'OUT OF HEARTS', true);
      if (this.hearts <= 0) {
        this.over = true;
        setTimeout(() => this.showDone('OUT OF HEARTS', 'A little tangled', 'Take another look and try again.', 'TRY AGAIN',
          () => this.loadLevel(this.level.number)), 800);
      }
      return;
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
    this.setHint(HINT_TEXT);
    this.updateHUD();
  }

  /** Pulse an arrow that can leave right now, and turn the cube towards it. */
  private hint() {
    if (this.over) return;
    const rest = this.remaining();
    const occ = occupancy(rest);
    const free = rest.filter((a) => this.views[a.id].state === 'idle' && !findBlocker(a, occ, this.level.N));
    if (!free.length) return;
    const v = this.views[free[Math.floor(Math.random() * free.length)].id];
    v.glow();
    const n = v.headNormal();
    // Look at that face from a slight angle so it still reads as a cube.
    const tilt = new THREE.Vector3(0.35, 0.3, 0.35).projectOnPlane(n);
    const to = n.add(tilt).normalize().multiplyScalar(this.camera.position.length());
    this.camAnim = { from: this.camera.position.clone(), to, t: 0 };

    // Short cooldown, like Sandfall's hint button.
    const btn = $('hintBtn');
    btn.classList.add('cooling');
    setTimeout(() => btn.classList.remove('cooling'), 2500);
  }

  // ---------- input ----------

  private setupInput() {
    let down: { x: number; y: number; t: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.camAnim = null;
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 500;
      down = null;
      if (moved < 8 && quick) this.pick(e.clientX, e.clientY);
    });
  }

  private pick(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = this.views.filter((v) => v.state === 'idle').map((v) => v.group);
    if (this.cube) targets.push(this.cube.core); // so arrows behind the cube can't be tapped
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (!hit) return;
    let id: number | undefined = hit.object.userData.arrowId;
    // Arrows on big cubes are thin, so a tap anywhere in an arrow's cell counts.
    if (id === undefined) id = this.arrowAt(this.root.worldToLocal(hit.point.clone()));
    if (id !== undefined) this.tap(id);
  }

  /** The remaining arrow covering the cube cell at a point on the cube (in cell units). */
  private arrowAt(p: THREE.Vector3): number | undefined {
    const N = this.level.N;
    const c = [p.x, p.y, p.z];
    const a = [0, 1, 2].reduce((m, i) => (Math.abs(c[i]) > Math.abs(c[m]) ? i : m), 0);
    const cell: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (i === a) cell[i] = Math.sign(c[i]) * N;
      else cell[i] = -N + 1 + 2 * THREE.MathUtils.clamp(Math.floor(c[i] + N / 2), 0, N - 1);
    }
    const id = occupancy(this.remaining()).get(cellKey({ p: cell, n: [0, 0, 0] }));
    return id !== undefined && this.views[id].state === 'idle' ? id : undefined;
  }

  // ---------- UI ----------

  private setupUI() {
    const menu = $('menu');
    const panes = ['menuMain', 'menuSettings', 'menuConfirm'];
    const show = (id: string) => panes.forEach((p) => ($(p).hidden = p !== id));
    const close = () => (menu.hidden = true);

    $('menuBtn').addEventListener('click', () => {
      $('mContinueSub').textContent = this.levelLabel();
      show('menuMain');
      menu.hidden = false;
    });
    $('mContinue').addEventListener('click', close);
    $('mRestart').addEventListener('click', () => { close(); this.loadLevel(this.level.number); });
    $('mSettings').addEventListener('click', () => show('menuSettings'));
    $('mNew').addEventListener('click', () => show('menuConfirm'));
    $('confirmYes').addEventListener('click', () => { close(); this.loadLevel(1); });
    menu.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show('menuMain')));

    document.querySelectorAll<HTMLElement>('#segTheme button').forEach((b) =>
      b.addEventListener('click', () => this.setThemePref(b.dataset.v as ThemePref)));
    $('themeBtn').addEventListener('click', () => this.setThemePref(this.theme() === 'dark' ? 'light' : 'dark'));

    $('hintBtn').addEventListener('click', () => this.hint());
    $('undoBtn').addEventListener('click', () => this.undo());
  }

  private setThemePref(p: ThemePref) {
    this.themePref = p;
    localStorage.setItem(THEME_KEY, p);
    this.applyTheme();
  }

  private updateHUD() {
    const total = this.level.arrows.length;
    const left = total - this.removed.size;
    $('sub').textContent = `${this.levelLabel()} · ${left} LEFT`;
    const pct = Math.round((this.removed.size / total) * 100);
    $('barFill').style.width = `${pct}%`;
    $('pct').textContent = `${pct}%`;
    $('hearts').innerHTML = Array.from({ length: MAX_HEARTS }, () => HEART_SVG).join('');
    document.querySelectorAll('.heart').forEach((h, i) => h.classList.toggle('lost', i >= this.hearts));
    $('undoCount').textContent = String(this.undosLeft);
    $<HTMLButtonElement>('undoBtn').disabled = this.undosLeft <= 0 || this.history.length === 0 || this.over;
  }

  /** e.g. "LEVEL 7 · HARD" */
  private levelLabel() {
    return `LEVEL ${this.level.number} · ${this.level.difficulty.toUpperCase()}`;
  }

  private hintTimer = 0;
  private setHint(text: string, flash = false) {
    const h = $('hint');
    h.textContent = text;
    h.classList.toggle('flash', flash);
    clearTimeout(this.hintTimer);
    if (flash && !this.over) {
      this.hintTimer = window.setTimeout(() => this.setHint(HINT_TEXT), 1600);
    }
  }

  private showDone(eyebrow: string, title: string, text: string, btn: string, action: () => void) {
    $('doneEyebrow').textContent = eyebrow;
    $('doneTitle').textContent = title;
    $('doneText').textContent = text;
    const b = $('doneBtn');
    b.textContent = btn;
    b.onclick = action;
    $('done').hidden = false;
  }

  // ---------- loop ----------

  private tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    for (const v of this.views) v.update(dt);
    this.root.position.y = Math.sin(t * 1.1) * 0.06;

    if (this.camAnim) {
      this.camAnim.t = Math.min(1, this.camAnim.t + dt / 0.7);
      const k = 1 - Math.pow(1 - this.camAnim.t, 3);
      const len = this.camAnim.from.length();
      this.camera.position.copy(this.camAnim.from).normalize()
        .lerp(this.camAnim.to.clone().normalize(), k).normalize().multiplyScalar(len);
      if (this.camAnim.t >= 1) this.camAnim = null;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

const game = new Game();
// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) Object.assign(window, { game });
