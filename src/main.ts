import { cozyGate, cozyLevelDone } from './cozy';
import * as THREE from 'three';
import { CubeControls } from './cube-controls';
import { ArrowView } from './arrow';
import { Theme, buildCube } from './board';
import { LOOKS, Look, lookById, lookFromLegacy } from './themes';
import { cellKey } from './cube';
import { drawHow } from './how';
import { TAP_REACH, nearMiss } from './tap';
import { setupPwa } from './pwa';
import { setupAnalytics } from './analytics';
import { MATCH_THEME, PALETTES, arrowColor, paletteById, themePalette } from './palettes';
import { ArrowDef, Level, findBlocker, generateLevel, generateDailyLevel, generatePracticeLevel, occupancy } from './level';
import { completedDates, dailyDate, dayName, nextDailyTime, dailyStats, dailyToOpen } from './daily';
import type { Difficulty } from './level';
import * as syncRules from './sync-rules';
import { Feedback } from './feedback';
import { CLOSE_UP, DEFAULT_ZOOM, isCloseUp, refit, SMALL_SQUARE, turnSpeed } from './fit';
import { Effects } from './effects';
import { Celebration, Tier, celebrationTier } from './celebration';
import { Marks, isRepeat, markShows, parseMarks } from './marks';
import { BASE_HEARTS, BASE_UNDOS, MAX_BONUS_HEARTS, MAX_BONUS_UNDOS, LevelResult, RunRewards, STREAK_FOR_UNDO, failLevel, finishLevel, parseRewards, rewardMessage } from './rewards';

const MAX_HEARTS = BASE_HEARTS;
/** On-screen width of the cube in world units, whatever its grid size. */
const CUBE_SIZE = 3;
const TURN = 0.8; // how far a drag turns the cube, in the usual view
const MAX_UNDOS = BASE_UNDOS;
const LEVEL_KEY = 'untangle.level';
const THEME_KEY = 'untangle.theme';
const SAVE_KEY = 'untangle.save';
const PALETTE_KEY = 'untangle.palette';
const GRID_KEY = 'untangle.grid';
const SAVE_VERSION = 1;
/** The board runs to the card's edges, past its side padding, but the cube is fitted inside it. */
const SIDE_PADDING = 14;
/** Messages read as ordinary writing, not capitals. */
const sentence = (text: string) => text.toLowerCase().replace(/(^|· )([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
const MODE_KEY = 'untangle.mode';
const GUIDE_KEY = 'untangle.guideSeen';
const ZEN_LEVEL_KEY = 'untangle.zen.level';
const ZEN_SAVE_KEY = 'untangle.zen.save';
const DAILY_COMPLETED_KEY = 'untangle.daily.v1.completed';
const PRACTICE_DIFFICULTY_KEY = 'untangle.practice.difficulty';
const LOOK_KEY = 'untangle.look';
// Before themes, pieces and cube surface were two separate settings.
const LEGACY_MATERIAL_KEY = 'untangle.material';
const LEGACY_PIECE_STYLE_KEY = 'untangle.pieceStyle';
const SOUND_KEY = 'untangle.sound';
const HAPTICS_KEY = 'untangle.haptics';
const EFFECTS_KEY = 'untangle.effects';
const TEXT_KEY = 'untangle.text';
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert', 'extreme'];
const practiceDifficulty = (value: string | null): Difficulty => DIFFICULTIES.find(d => d === value) ?? 'easy';
const HINT_TEXT = 'DRAG TO TURN · TAP A PIECE · IT SLIDES WHERE IT FACES';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const HEART_SVG =
  '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.2 0 3.7 1.3 5.4 3.2 1.7-1.9 3.2-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>';

/** A hit may carry the piece it marked and that piece's earlier mark, so undo can put the mark back. Older saves lack both. */
type Move = { kind: 'exit'; id: number; hearts: number } | { kind: 'hit'; hearts: number; id?: number; prev?: number };
type ThemePref = 'auto' | 'light' | 'dark';
type PlayMode = 'challenge' | 'zen' | 'daily' | 'practice';

/** An in-progress level, saved after every move and when the app is closed. */
interface Save {
  v: number;
  level: number;
  count: number; // arrow count, to check the saved level still matches the generator
  removed: number[];
  hearts: number;
  undosLeft: number;
  /** 2 once the level came from the gentler climb. Missing in older saves. */
  set?: number;
  /** Hearts and undos this level started with, including bonuses. Missing in older saves. */
  maxHearts?: number;
  maxUndos?: number;
  /** No blocked tap yet this level. Missing in older saves. */
  clean?: boolean;
  /** A hint was used this attempt. Missing in older saves. */
  hinted?: boolean;
  /** Blocked pieces as [piece, blocker] pairs. Missing in older saves. */
  marks?: [number, number][];
  history: Move[];
  cam: [number, number, number];
  /** The distance that just fitted the cube when this was saved, so it can be fitted to another screen. Missing in older saves. */
  fit?: number;
  /** Camera up, since free turning can roll the view. Missing in older saves. */
  up?: [number, number, number];
  at: number;
}

const store = {
  read(k: string): string | null {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  write(k: string, v: string) {
    try { localStorage.setItem(k, v); } catch { /* private mode or full */ }
  },
  get<T>(k: string): T | null {
    try { const v = localStorage.getItem(k); return v === null ? null : (JSON.parse(v) as T); } catch { return null; }
  },
  set(k: string, v: unknown) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode or full */ }
  },
  remove(k: string) {
    try { localStorage.removeItem(k); } catch { /* private mode */ }
  },
};

class Game {
  private canvas = $<HTMLCanvasElement>('scene');
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private controls: CubeControls;
  private root = new THREE.Group(); // cube + arrows, gently floats
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private ambient = new THREE.AmbientLight(0xfff8ee, 1.2);
  private keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
  private lightDir = new THREE.Vector3();
  private lookEye = new THREE.Vector3();
  private lookUp = new THREE.Vector3();

  level!: Level;
  private views: ArrowView[] = [];
  private feedback = new Feedback();
  private effects = new Effects();
  private celebration = new Celebration();
  private rootScale = 1;
  private showEffects = store.read(EFFECTS_KEY) !== 'off';
  private cube: ReturnType<typeof buildCube> | null = null;
  private removed = new Set<number>();
  private hearts = MAX_HEARTS;
  private undosLeft = MAX_UNDOS;
  private maxHearts = MAX_HEARTS;
  private maxUndos = MAX_UNDOS;
  /** True until the player makes a blocked tap this level (undo does not wash it out). */
  private clean = true;
  /** A hint was used on this attempt, so it can't be perfect. Restarting clears it, as in the other games. */
  private hinted = false;
  /** Piece id → the piece that blocked it. A repeat tap against the same blocker costs nothing. */
  private marks: Marks = new Map();
  private history: Move[] = [];
  private over = false;
  private mode: PlayMode = (() => {
    const mode = store.read(MODE_KEY);
    return mode === 'zen' || mode === 'daily' || mode === 'practice' ? mode : 'challenge';
  })();
  private practiceTier = practiceDifficulty(store.read(PRACTICE_DIFFICULTY_KEY));
  private look: Look = (() => {
    const saved = store.read(LOOK_KEY);
    if (saved) return lookById(saved);
    const look = lookFromLegacy(store.read(LEGACY_MATERIAL_KEY), store.read(LEGACY_PIECE_STYLE_KEY));
    store.write(LOOK_KEY, look.id);
    store.remove(LEGACY_MATERIAL_KEY);
    store.remove(LEGACY_PIECE_STYLE_KEY);
    return look;
  })();
  private dailyDay = dailyDate();
  private completed = new Set(completedDates(store.get<unknown>(DAILY_COMPLETED_KEY)));
  private guideStep = 0;
  private guideSeen = store.read(GUIDE_KEY) === 'yes';
  private themePref: ThemePref = (() => {
    const value = store.read(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'auto';
  })();
  /** A palette id, or MATCH_THEME to use the theme's own colours (the default). */
  private paletteChoice = (() => {
    const saved = store.read(PALETTE_KEY);
    return saved && PALETTES.some(p => p.id === saved) ? saved : MATCH_THEME;
  })();
  private get palette() {
    return this.paletteChoice === MATCH_THEME ? themePalette(this.look, this.theme()) : paletteById(this.paletteChoice);
  }
  private showGrid = store.read(GRID_KEY) !== 'off';
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private doneTimer = 0;
  private hintCooldown = 0;

  /** The distance that just fits the cube on this screen, as of the last resize. */
  private fit = 0;
  private zoomTo: number | null = null; // the distance the zoom button is easing towards
  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; up: THREE.Vector3; t: number } | null = null;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;

    // Free turning in every direction (no stop at the top or bottom), see cube-controls.ts.
    this.controls = new CubeControls(this.camera, this.canvas);
    this.controls.rotateSpeed = TURN;

    // Lights ride along with the camera, so whichever side of the cube you turn
    // towards is lit the same way (no permanently dark underside).
    this.scene.add(this.ambient, this.camera);
    const key = this.keyLight;
    key.position.set(3, 5, 2); // above-right of the viewer
    const fill = new THREE.DirectionalLight(0xf0e6ff, 0.45);
    fill.position.set(-4, -1, 1);
    this.camera.add(key, fill);
    this.scene.add(this.root, this.celebration.group);

    this.feedback.setSound(store.read(SOUND_KEY) === 'on');
    this.feedback.setHaptics(store.read(HAPTICS_KEY) !== 'off');
    this.setupInput();
    this.setupKeys();
    this.setupUI();
    new ResizeObserver(() => this.resize()).observe($('stage'));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());

    document.fonts?.ready.then(() => this.showLabel()); // measure again in the real font

    // Pick up exactly where the player left off, then open on the title screen.
    this.loadModeProgress();
    this.openMenu();
    this.moveFocus = true;
    // Save when switching away or closing, so the camera angle is kept too.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
    addEventListener('pagehide', () => this.save());
    // Refresh an already-open daily menu across midnight without interrupting play.
    window.setInterval(() => {
      if (this.mode === 'daily' && !this.over && !$('menu').hidden && !$('menuMain').hidden && this.dailyDay !== this.dailyToOpen()) this.openMenu();
    }, 15000);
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
    document.querySelectorAll<HTMLElement>('#segTheme button').forEach((b) => {
      const on = b.dataset.v === this.themePref;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.documentElement.dataset.look = this.look.id;
    // Soft directional light lends the smooth leaf and inchworms depth.
    const sunny = this.look.id === 'garden';
    this.ambient.intensity = sunny ? (dark ? 0.95 : 1.15) : dark ? 1.25 : 1.3;
    this.keyLight.intensity = sunny ? (dark ? 1.8 : 2.2) : 1.85;
    this.cube?.setLook(t, this.showGrid, this.look.surface);
    for (const v of this.views) v.setColor(arrowColor(this.palette, v.def.id)); // the theme's colors are fitted to light and dark
    this.showThemeDots();
    this.effects.configure(this.look.surface, t, this.showEffects);
    if (!$('menu').hidden && !$('menuHelp').hidden) this.drawHelp(); // light or dark changed while it was open
  }

  /** The colors beside "Match theme" in Settings. */
  private showThemeDots() {
    const match = document.querySelector<HTMLElement>(`#paletteList [data-id="${MATCH_THEME}"] .palette-dots`);
    if (match) match.innerHTML = themePalette(this.look, this.theme()).colors.map((c) => `<i style="background:${c}"></i>`).join('');
  }

  private drawHelp() {
    void drawHow($('menuHelp'), this.renderer, {
      look: this.look, theme: this.theme(), grid: this.showGrid, color: (id) => arrowColor(this.palette, id),
      ambient: this.ambient.intensity, key: this.keyLight.intensity,
    }, () => this.resize());
  }

  // ---------- level and mode ----------

  // Keep the original keys for Challenge so existing saves continue to work.
  private levelKey() {
    return this.mode === 'practice' ? `untangle.practice.v1.${this.practiceTier}.level` : this.mode === 'zen' ? ZEN_LEVEL_KEY : LEVEL_KEY;
  }
  private saveKey() {
    return this.mode === 'daily' ? 'untangle.daily.v1.save.' + this.dailyDay : this.mode === 'practice' ? `untangle.practice.v1.${this.practiceTier}.save` : this.mode === 'zen' ? ZEN_SAVE_KEY : SAVE_KEY;
  }

  /** Bonus hearts and perfect streaks are kept per run: Challenge and each Practice tier. */
  private rewardsKey() {
    return this.mode === 'challenge' ? 'untangle.rewards.v1.challenge' : this.mode === 'practice' ? `untangle.rewards.v1.practice.${this.practiceTier}` : null;
  }
  private rewards(): RunRewards {
    const key = this.rewardsKey();
    return parseRewards(key ? store.get<unknown>(key) : null);
  }
  private setRewards(r: RunRewards) {
    const key = this.rewardsKey();
    if (key) store.set(key, r);
  }

  private refreshCompletions() {
    for (const date of completedDates(store.get<unknown>(DAILY_COMPLETED_KEY))) this.completed.add(date);
  }

  /** Inside the Cozy Hill app, a level past the free ones opens the app's paywall as play is about to start. */
  private cozyGate() { return cozyGate(this.level.number, this.mode, this.practiceTier); }
  private dailyComplete() { return this.mode === 'daily' && this.completed.has(this.dailyDay); }

  private recordDailyCompletion() {
    this.refreshCompletions();
    this.completed.add(this.dailyDay);
    store.set(DAILY_COMPLETED_KEY, [...this.completed].sort());
  }

  /** Today, or yesterday while its puzzle is still unfinished. */
  private dailyToOpen() {
    this.refreshCompletions();
    return dailyToOpen(dailyDate(), this.completed, (date) => {
      const s = store.get<Partial<Save>>('untangle.daily.v1.save.' + date);
      return !!s && ((s.history?.length ?? 0) > 0 || (s.removed?.length ?? 0) > 0 || (s.undosLeft ?? MAX_UNDOS) < MAX_UNDOS);
    });
  }
  /** Older unfinished dailies can't be opened any more, so they needn't take up space. */
  private tidyDaily() {
    const prefix = 'untangle.daily.v1.save.';
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(prefix) && k.slice(-10) < this.dailyDay) localStorage.removeItem(k);
    } catch { /* private mode */ }
  }

  private loadModeProgress() {
    if (this.mode === 'daily') {
      this.dailyDay = this.dailyToOpen();
      this.tidyDaily();
      this.loadLevel(Number(this.dailyDay.replaceAll('-', '')), true);
      return;
    }
    const savedLevel = Number(store.read(this.levelKey()));
    this.loadLevel(Number.isSafeInteger(savedLevel) && savedLevel > 0 ? savedLevel : 1, true);
  }

  /** On the menu, with nothing being played: progress from another device can come in (account.js). */
  idle() { return !$('menu').hidden && !this.over && $('menuConfirm').hidden; }
  /** Read the progress again after it changed, staying on the same menu screen. */
  reloadProgress() {
    const pane = [...document.querySelectorAll<HTMLElement>('#menu .menu-pane')].find((p) => !p.hidden), move = this.moveFocus;
    this.moveFocus = false;
    this.completed.clear();
    this.refreshCompletions();
    this.loadModeProgress();
    this.openMenu();
    if (pane && pane.id !== 'menuMain') this.showPane(pane.id);
    this.moveFocus = move;
  }

  private switchMode(mode: PlayMode) {
    if (this.over) return;
    if (this.mode === mode) { if (mode === 'daily') this.openMenu(); return; }
    this.save();
    this.mode = mode;
    store.write(MODE_KEY, mode);
    this.loadModeProgress();
    this.openMenu();
  }

  private setPracticeTier(tier: Difficulty) {
    if (this.mode !== 'practice' || this.over || tier === this.practiceTier) return;
    this.save();
    this.practiceTier = tier;
    store.write(PRACTICE_DIFFICULTY_KEY, tier);
    this.loadModeProgress();
    this.openMenu();
  }

  /** This level is the version from before the gentler climb (see level.ts), because it was already under way. */
  private before = false;
  private begunBefore(n: number) {
    if (this.mode !== 'challenge' && this.mode !== 'zen') return false;
    const s = store.get<Partial<Save>>(this.saveKey());
    return !!s && s.set === undefined && s.level === n && (!!s.removed?.length || !!s.history?.length || (s.undosLeft ?? MAX_UNDOS) < (s.maxUndos ?? MAX_UNDOS));
  }

  private loadLevel(n: number, restore = false) {
    this.hideGuide();
    clearTimeout(this.doneTimer);
    clearTimeout(this.hintCooldown);
    this.restHint(false);
    $<HTMLButtonElement>('hintBtn').disabled = false;
    this.before = restore && this.begunBefore(n);
    this.level = this.mode === 'daily' ? generateDailyLevel(this.dailyDay) : this.mode === 'practice' ? generatePracticeLevel(n, this.practiceTier) : generateLevel(n, this.before);
    if (this.mode !== 'daily') store.write(this.levelKey(), String(n));
    if (!restore) store.remove(this.saveKey());

    for (const view of this.views) view.dispose();
    this.root.clear();
    this.effects.clear();
    this.celebration.clear();
    if (this.cube) {
      this.cube.disposeFoliage();
      this.scene.remove(this.cube.shadow);
      for (const mesh of [this.cube.core, this.cube.shadow]) {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
    }
    this.views = [];
    this.removed.clear();
    this.history = [];
    this.marks.clear();
    this.picked = null;
    const bank = this.rewards();
    this.maxHearts = MAX_HEARTS + bank.bonusHearts;
    this.maxUndos = MAX_UNDOS + bank.bonusUndos;
    this.hearts = this.maxHearts;
    this.undosLeft = this.maxUndos;
    this.clean = true;
    this.hinted = false;
    this.over = false;

    const { N, arrows } = this.level;
    // Bigger grids are scaled down so the cube stays the same size and the arrows get smaller.
    this.root.scale.setScalar(CUBE_SIZE / N);
    this.rootScale = CUBE_SIZE / N;
    this.effects.group.scale.setScalar(N / CUBE_SIZE);
    this.root.add(this.effects.group);
    this.cube = buildCube(N, CUBE_SIZE, this.theme(), this.showGrid, this.look.surface);
    this.root.add(this.cube.core, this.cube.foliage);
    this.scene.add(this.cube.shadow);

    for (const a of arrows) {
      const v = new ArrowView(a, N, arrowColor(this.palette, a.id), this.look.pieces);
      this.views.push(v);
      this.root.add(v.group);
    }

    // Allow zooming in close on dense cubes; fit the full cube on narrow screens.
    this.controls.minDistance = CUBE_SIZE * (N > 6 ? 1.2 : 1.4);
    this.resetCamera();

    if (this.dailyComplete()) {
      for (const view of this.views) { this.removed.add(view.def.id); view.hide(); }
    } else if (restore) this.restore();

    $('done').hidden = true;
    this.setHint(HINT_TEXT);
    this.applyTheme();
    this.resize();
    this.updateHUD();
  }

  // ---------- saving ----------

  private save(then: Partial<Save> = {}) {
    if (this.over || this.dailyComplete()) return;
    const c = this.camera.position;
    const u = this.camera.up;
    store.set(this.saveKey(), {
      v: SAVE_VERSION, ...(this.before ? {} : { set: 2 }), level: this.level.number, count: this.level.arrows.length,
      removed: [...this.removed], hearts: this.hearts, undosLeft: this.undosLeft,
      maxHearts: this.maxHearts, maxUndos: this.maxUndos, clean: this.clean, hinted: this.hinted,
      marks: [...this.marks], history: this.history, cam: [c.x, c.y, c.z], up: [u.x, u.y, u.z], fit: this.fitDistance(), at: Date.now(), ...then,
    } satisfies Save);
  }

  private loadSave(): Save | null {
    const s = store.get<Save>(this.saveKey());
    if (!s || s.v !== SAVE_VERSION || s.level !== this.level.number || s.count !== this.level.arrows.length) return null;
    const validId = (id: number) => Number.isInteger(id) && id >= 0 && id < this.level.arrows.length;
    const maxHearts = s.maxHearts ?? MAX_HEARTS;
    const maxUndos = s.maxUndos ?? MAX_UNDOS;
    if (!Number.isInteger(maxHearts) || maxHearts < MAX_HEARTS || maxHearts > MAX_HEARTS + MAX_BONUS_HEARTS ||
        !Number.isInteger(maxUndos) || maxUndos < MAX_UNDOS || maxUndos > MAX_UNDOS + MAX_BONUS_UNDOS ||
        (s.clean !== undefined && typeof s.clean !== 'boolean') || !parseMarks(s.marks, s.count)) return null;
    const validHearts = (h: number) => Number.isInteger(h) && h > 0 && h <= maxHearts;
    if (!Array.isArray(s.removed) || !s.removed.every(validId) || new Set(s.removed).size !== s.removed.length || s.removed.length >= s.count ||
        !validHearts(s.hearts) || !Number.isInteger(s.undosLeft) || s.undosLeft < 0 || s.undosLeft > maxUndos ||
        !Array.isArray(s.history) || !s.history.every((move) => move && validHearts(move.hearts) &&
          ((move.kind === 'hit' && (move.id === undefined || validId(move.id)) && (move.prev === undefined || validId(move.prev))) ||
            (move.kind === 'exit' && validId(move.id)))) ||
        !Array.isArray(s.cam) || s.cam.length !== 3 || !s.cam.every(Number.isFinite) ||
        (s.fit !== undefined && !(Number.isFinite(s.fit) && s.fit > 0)) ||
        (s.up !== undefined && (!Array.isArray(s.up) || s.up.length !== 3 || !s.up.every(Number.isFinite)))) return null;
    return s;
  }

  /** Put back a saved level: cleared arrows, hearts, undos and camera angle. */
  private restore() {
    const s = this.loadSave();
    if (!s) return;
    for (const id of s.removed) {
      if (!this.views[id]) continue;
      this.removed.add(id);
      this.views[id].hide();
    }
    this.maxHearts = s.maxHearts ?? MAX_HEARTS;
    this.maxUndos = s.maxUndos ?? MAX_UNDOS;
    this.hearts = s.hearts;
    this.undosLeft = s.undosLeft;
    this.history = s.history;
    this.clean = s.clean ?? !s.history.some((move) => move.kind === 'hit');
    this.hinted = s.hinted === true;
    this.marks = parseMarks(s.marks, s.count) ?? new Map();
    this.showMarks();
    const cam = new THREE.Vector3(...s.cam);
    if (cam.lengthSq() > 0) {
      this.fit = this.fitDistance();
      this.camera.position.copy(cam).setLength(refit(cam.length(), s.fit, this.fit));
      const up = s.up ? new THREE.Vector3(...s.up) : new THREE.Vector3(0, 1, 0);
      // An up along the eye line would leave the view undefined, so fall back to the default view's up.
      if (up.lengthSq() > 0 && up.clone().normalize().cross(cam.clone().normalize()).lengthSq() > 1e-4) this.camera.up.copy(up).normalize();
      else if (up.lengthSq() > 0) this.camera.up.set(0, 0, -Math.sign(cam.y) || -1);
      this.controls.stop();
      this.controls.update();
    }
  }

  private fitDistance() {
    const { clientWidth: w, clientHeight: h } = $('stage');
    const aspect = w && h ? (w - 2 * SIDE_PADDING) / h : 0.75;
    // Fit the cube's bounding sphere into the narrower camera field of view.
    const vertical = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfAngle = Math.min(vertical, Math.atan(Math.tan(vertical) * aspect));
    const radius = CUBE_SIZE * Math.sqrt(3) / 2 + 0.22;
    return radius / Math.sin(halfAngle);
  }

  private resetCamera() {
    this.camAnim = this.zoomTo = null;
    this.fit = this.fitDistance();
    const distance = this.fit * DEFAULT_ZOOM;
    // Drop any glide still in progress, then set the default upright view.
    this.controls.stop();
    this.controls.target.set(0, 0, 0);
    this.controls.maxDistance = Math.max(CUBE_SIZE * 5, distance * 1.4);
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(1, 0.85, 1.25).normalize().multiplyScalar(distance);
    this.controls.update();
    this.showZoom();
  }

  /** How wide one square of the nearest face is in the usual view, in CSS pixels. */
  private squareSize() {
    const h = $('stage').clientHeight, front = this.fit * DEFAULT_ZOOM - CUBE_SIZE / 2;
    return (h / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) * (CUBE_SIZE / this.level.N) / front;
  }
  /** The zoom button: shown where the squares are small, with a minus once zoomed in. */
  private showZoom() {
    const b = $('zoomView'), close = isCloseUp(this.zoomTo ?? this.camera.position.length(), this.fit), name = close ? 'Zoom out' : 'Zoom in';
    b.hidden = this.squareSize() >= SMALL_SQUARE;
    if (b.title === name) return;
    b.classList.toggle('on', close);
    b.title = name;
    b.setAttribute('aria-label', name);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = $('stage');
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Keep the cube the same size against the screen, at the player's own angle and zoom, when the screen turns.
    const fit = this.fitDistance(), k = this.fit ? fit / this.fit : 1;
    this.fit = fit;
    if (Math.abs(k - 1) > 1e-4) {
      this.camera.position.multiplyScalar(k);
      if (this.zoomTo) this.zoomTo *= k;
      this.camAnim?.from.multiplyScalar(k);
      this.camAnim?.to.multiplyScalar(k);
    }
    this.controls.maxDistance = Math.max(CUBE_SIZE * 5, this.fitDistance() * 1.4);
    this.showLabel();
    this.showZoom();
    // Resizing empties the canvas, so draw again at once or the cube would vanish for a frame.
    this.renderer.render(this.scene, this.camera);
  }

  // ---------- gameplay ----------

  remaining(): ArrowDef[] {
    return this.level.arrows.filter((a) => !this.removed.has(a.id));
  }

  tap(id: number) {
    if (!this.canPlay()) return;
    const view = this.views[id];
    if (view.state !== 'idle' || this.removed.has(id)) return;
    this.spotlight(null);

    const blocker = findBlocker(view.def, occupancy(this.remaining()), this.level.N);
    if (!blocker) {
      this.history.push({ kind: 'exit', id, hearts: this.hearts });
      this.removed.add(id);
      view.exit();
      this.showMarks();
      const finished = this.removed.size === this.level.arrows.length;
      // Rewards are settled now so the final tap's sound and buzz can match the celebration.
      const result = finished && this.mode !== 'daily' && this.rewardsKey() ? finishLevel(this.rewards(), this.hearts, this.clean && !this.hinted) : null;
      const tier = celebrationTier(!!result?.perfect, result?.next.streak ?? 0);
      this.feedback.play(finished ? (tier === 'calm' ? 'complete' : tier) : 'clear', this.reducedMotion.matches);
      this.advanceGuide();
      if (finished) {
        this.over = true;
        // Move on now, so closing the app on the "complete" card still lands on the next level.
        store.remove(this.saveKey());
        if (this.guideStep) this.finishGuide();
        this.celebrate(tier);
        // Give the bloom a moment before the card covers the cube.
        const cardDelay = tier === 'calm' ? 1200 : tier === 'perfect' ? 1500 : 1800;
        if (this.mode === 'daily') {
          this.recordDailyCompletion();
          cozyLevelDone(0, 'daily');
          const stats = dailyStats([...this.completed]);
          const day = this.dailyDay;
          this.doneTimer = window.setTimeout(() => this.showDone('DAILY · COMPLETE', 'A moment of calm',
            `${dayName(day)} · ${stats.current} day streak. The next puzzle arrives at ${nextDailyTime()}.`, 'BACK TO MENU',
            () => { this.loadModeProgress(); this.openMenu(); }, { tier }), cardDelay);
        } else {
          store.write(this.levelKey(), String(this.level.number + 1));
          cozyLevelDone(this.level.number, this.mode, this.practiceTier);
          let text = `All ${this.level.arrows.length} pieces found their way out.`;
          let eyebrow = this.mode === 'zen' ? 'ZEN · COMPLETE' : `${this.level.difficulty.toUpperCase()} · COMPLETE`;
          if (result) {
            this.setRewards(result.next);
            text += ' ' + rewardMessage(result, this.hinted && this.clean);
            if (result.perfect) eyebrow = `PERFECT · ${eyebrow}`;
          }
          this.doneTimer = window.setTimeout(() => this.showDone(eyebrow, `Level ${this.level.number}`,
            text, 'NEXT LEVEL',
            () => { this.loadLevel(this.level.number + 1); if ($('menu').hidden) this.cozyGate(); }, { tier, result }), cardDelay);
        }
      }
    } else {
      this.feedback.play('blocked', this.reducedMotion.matches);
      view.bump(blocker.index + 0.3);
      this.views[blocker.id].flash();
      const repeat = isRepeat(this.marks, id, blocker.id);
      const prev = this.marks.get(id);
      this.marks.set(id, blocker.id);
      view.setMarked(true);
      if (this.mode === 'zen') {
        this.setHint('BLOCKED · TAKE YOUR TIME AND TRY ANOTHER', true);
        this.save();
        return;
      }
      if (repeat) {
        // Same piece, same blocker: the player already paid for this one.
        this.setHint('ALREADY MARKED · NO HEART LOST', true);
        return;
      }
      this.history.push({ kind: 'hit', hearts: this.hearts, id, prev });
      this.hearts--;
      this.clean = false;
      this.updateHUD();
      document.querySelectorAll('.heart')[this.hearts]?.classList.add('shake');
      this.setHint(this.hearts > 0 ? 'BLOCKED · ANOTHER PIECE IS IN THE WAY' : 'OUT OF HEARTS', true);
      if (this.hearts <= 0) {
        this.outOfHearts();
        return;
      }
      this.save();
      return;
    }
    this.save();
    this.updateHUD();
  }

  /** The last heart is gone. Nothing is lost while an undo can still save the puzzle. */
  private outOfHearts() {
    const giveUp = () => {
      store.remove(this.saveKey());
      if (this.rewardsKey()) this.setRewards(failLevel(this.rewards()));
    };
    const again = () => this.loadLevel(this.level.number);
    const move = this.history[this.history.length - 1];
    const rescue = this.undosLeft > 0 && move.kind === 'hit' && move.id !== undefined;
    if (rescue) {
      // If the app is closed on the card, the puzzle reopens with that undo already spent.
      const marks = new Map(this.marks);
      if (move.prev === undefined) marks.delete(move.id!);
      else marks.set(move.id!, move.prev);
      this.save({ hearts: move.hearts, undosLeft: this.undosLeft - 1, history: this.history.slice(0, -1), marks: [...marks] });
    } else giveUp();
    this.over = true;
    this.updateHUD();
    this.doneTimer = window.setTimeout(() => {
      if (rescue) {
        this.showDone('OUT OF HEARTS', 'A little tangled', `You still have ${this.undosLeft} undo${this.undosLeft === 1 ? '' : 's'}. Take that move back, or start the puzzle again.`,
          'UNDO THAT MOVE', () => {
            $('done').hidden = true;
            this.over = false;
            this.undo();
            $<HTMLButtonElement>('hintBtn').disabled = false;
            this.canvas.focus({ preventScroll: true });
          }, undefined, { label: 'TRY AGAIN', action: () => { giveUp(); again(); } });
      } else this.showDone('OUT OF HEARTS', 'A little tangled', 'Take another look and try again.', 'TRY AGAIN', again);
    }, 800);
  }

  /** Fade the pieces whose mark still applies; clear the rest. */
  private showMarks() {
    for (const view of this.views) view.setMarked(markShows(this.marks, view.def.id, this.removed));
  }

  private undo() {
    if (!this.canPlay() || (this.mode !== 'zen' && this.undosLeft <= 0)) return;
    const move = this.history.pop();
    if (!move) return;
    this.feedback.play('undo', this.reducedMotion.matches);
    if (move.kind === 'exit') {
      this.removed.delete(move.id);
      this.views[move.id].reset();
    } else if (move.id !== undefined) {
      if (move.prev === undefined) this.marks.delete(move.id);
      else this.marks.set(move.id, move.prev);
    }
    this.showMarks();
    this.hearts = move.hearts;
    if (this.mode !== 'zen') this.undosLeft--;
    this.setHint(HINT_TEXT);
    this.updateHUD();
    this.save();
  }

  /** While the hint button rests it says so. `disabled` would drop the keyboard focus. */
  private restHint(on: boolean) {
    $('hintBtn').classList.toggle('cooling', on);
    $('hintBtn').setAttribute('aria-disabled', String(on));
  }

  /** Pulse an arrow that can leave right now, and turn the cube towards it. */
  private hint() {
    const btn = $<HTMLButtonElement>('hintBtn');
    if (!this.canPlay() || btn.disabled || btn.classList.contains('cooling') || !this.pointToFreeArrow(true)) return;
    this.feedback.play('hint', this.reducedMotion.matches);
    this.setHint('THIS PIECE CAN SLIDE OFF', true);
    this.hinted = true;
    this.save();
    // Short cooldown, like Sandfall's hint button.
    this.restHint(true);
    this.hintCooldown = window.setTimeout(() => this.restHint(false), 2500);
  }

  private spotTimer = 0;
  /** The rest of the pieces fade back for a moment, or come forward again. */
  private spotlight(on: ArrowView | null) {
    clearTimeout(this.spotTimer);
    for (const v of this.views) v.behind = !!on && v !== on;
    if (on) this.spotTimer = window.setTimeout(() => this.spotlight(null), 3200);
  }

  private pointToFreeArrow(spot = false) {
    const rest = this.remaining();
    const occ = occupancy(rest);
    const free = rest.filter((a) => this.views[a.id].state === 'idle' && !findBlocker(a, occ, this.level.N));
    if (!free.length) return false;
    const v = this.views[free[Math.floor(Math.random() * free.length)].id];
    v.glow(spot ? 3.4 : 2.2, spot ? 0.12 : 1);
    if (spot) this.spotlight(v);
    const n = v.headNormal();
    // Look at that face from a slight angle so it still reads as a cube.
    const tilt = new THREE.Vector3(0.35, 0.3, 0.35).projectOnPlane(n);
    const to = n.add(tilt).normalize().multiplyScalar(this.camera.position.length());
    this.controls.stop();
    this.zoomTo = null;
    this.camAnim = { from: this.camera.position.clone(), to, up: this.camera.up.clone(), t: 0 };

    return true;
  }

  // ---------- guided play ----------

  private startGuide() {
    if (!this.canPlay()) return;
    this.guideStep = 1;
    $('guide').hidden = false;
    $('guideTitle').textContent = '1 · Find a clear path';
    $('guideText').textContent = 'Tap a highlighted piece. It can slide off the cube if nothing is in front of its head. Drag to look around.';
    this.pointToFreeArrow();
  }

  private advanceGuide() {
    if (this.guideStep === 1) {
      this.guideStep = 2;
      $('guideTitle').textContent = '2 · Make room';
      $('guideText').textContent = this.mode === 'zen'
        ? 'Find another piece with a clear path. Blocked pieces stay put without a penalty. Use the light bulb for help.'
        : 'Find another piece with a clear path. A blocked piece costs a heart once, then fades so you know. Use the light bulb for help, or undo a move.';
    } else if (this.guideStep === 2) this.finishGuide();
  }

  private hideGuide() {
    this.guideStep = 0;
    $('guide').hidden = true;
  }

  private finishGuide() {
    this.hideGuide();
    this.guideSeen = true;
    store.write(GUIDE_KEY, 'yes');
  }

  // ---------- input ----------

  private canPlay() {
    return !this.over && !this.dailyComplete() && $('menu').hidden && $('done').hidden && $('installSheet').hidden;
  }

  private setupInput() {
    // iPhone haptics need the real tap to pass through a hidden switch.
    this.feedback.tickOnTap(this.canvas);
    const pointers = new Set<number>();
    let down: { id: number; x: number; y: number; t: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      pointers.add(e.pointerId);
      this.camAnim = this.zoomTo = null;
      down = pointers.size === 1 && e.button === 0 && this.canPlay()
        ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (down?.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 8) down = null;
    });
    // Listen in the capture phase before the camera controls release pointer capture.
    window.addEventListener('pointerup', (e) => {
      if (!pointers.delete(e.pointerId)) return;
      const tap = down;
      down = null;
      if (tap?.id === e.pointerId && pointers.size === 0 && e.button === 0 &&
          Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && performance.now() - tap.t < 500 &&
          this.canPlay()) this.pick(e.clientX, e.clientY);
    }, true);
    const cancel = (e: PointerEvent) => {
      if (pointers.delete(e.pointerId)) down = null;
    };
    window.addEventListener('pointercancel', cancel, true);
    this.canvas.addEventListener('lostpointercapture', cancel);
    window.addEventListener('blur', () => { pointers.clear(); down = null; });
  }

  // ---------- keyboard ----------

  /** The piece picked with the keyboard, ringed on the cube. */
  private picked: number | null = null;

  private setupKeys() {
    this.canvas.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !this.canPlay()) return;
      const turns: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      const turn = turns[e.key], key = e.key.toLowerCase();
      if (turn) {
        // About an eighth of a turn per press, whatever the size of the screen.
        const step = this.canvas.clientHeight / 8 / this.controls.rotateSpeed;
        this.camAnim = null;
        this.controls.drag(turn[0] * step, turn[1] * step);
      } else if (key === '+' || key === '=' || key === '-' || key === '_') {
        this.camAnim = this.zoomTo = null;
        this.controls.zoom(key === '+' || key === '=' ? 0.85 : 1 / 0.85);
      } else if (key === '0') this.resetCamera();
      else if (key === 'n' || key === 'p') this.pickNext(key === 'n' ? 1 : -1);
      else if (key === 'enter' || key === ' ') {
        if (e.repeat) { e.preventDefault(); return; } // holding the key mustn't spend hearts
        if (this.picked === null || this.removed.has(this.picked) || !this.ahead(this.picked)) this.pickNext(1);
        else this.slidePicked(this.picked);
      } else return;
      e.preventDefault();
    });
    this.canvas.addEventListener('pointerdown', () => { this.picked = null; });
  }

  /** Is the head of this piece on a side that faces the player? */
  private ahead(id: number) {
    return this.views[id].headNormal().dot(this.camera.position.clone().normalize()) > 0.2;
  }
  /** Where the head of a piece is on the canvas, in pixels. */
  private headOnScreen(id: number) {
    const { cells } = this.views[id].def, p = cells[cells.length - 1].p;
    const at = this.root.localToWorld(new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(0.5)).project(this.camera);
    return { x: ((at.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - at.y) / 2) * this.canvas.clientHeight };
  }

  /** Step through the pieces facing the player, from the top of the screen down. */
  private pickNext(step: number) {
    const row = this.canvas.clientHeight / 24;
    const list = this.remaining().filter((a) => this.views[a.id].state === 'idle' && this.ahead(a.id))
      .map((a) => { const at = this.headOnScreen(a.id); return { id: a.id, x: at.x, y: Math.round(at.y / row) }; })
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (!list.length) { this.picked = null; this.tell('No pieces on this side. Turn the cube with the arrow keys.'); return; }
    const at = list.findIndex((a) => a.id === this.picked);
    const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
    this.picked = list[next].id;
    const clear = !findBlocker(this.views[this.picked].def, occupancy(this.remaining()), this.level.N);
    this.tell(`Piece ${next + 1} of ${list.length} on this side, ${clear ? 'path clear' : 'blocked'}`);
  }

  private slidePicked(id: number) {
    this.tap(id);
    if (this.removed.has(id)) {
      this.picked = null;
      this.tell(this.over ? 'All pieces are off' : `It slid off. ${this.remaining().length} left`);
    }
  }

  private tell(text: string) { $('say').textContent = text; }

  /** Outline the whole picked piece as the cube turns. Only shown while the cube has keyboard focus. */
  private drawKeyRing() {
    const ring = $('keyRing'), id = this.picked;
    const show = id !== null && !this.removed.has(id) && document.activeElement === this.canvas && this.canPlay() && this.ahead(id);
    if (ring.hasAttribute('hidden') === show) ring.toggleAttribute('hidden', !show);
    if (!show) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const eye = this.root.worldToLocal(this.camera.position.clone());
    let path = '', pen = false;
    for (const { at, out } of this.views[id].trace()) {
      // The part round the back is left out.
      if (eye.clone().sub(at).dot(out) <= 0) { pen = false; continue; }
      const p = this.root.localToWorld(at).project(this.camera);
      path += `${pen ? 'L' : 'M'}${((p.x + 1) / 2 * w).toFixed(1)} ${((1 - p.y) / 2 * h).toFixed(1)}`;
      pen = true;
    }
    if (path === this.ringPath) return;
    this.ringPath = path;
    // As wide as a cell looks from here, so the lines run beside the piece and not over it.
    const cell = CUBE_SIZE / this.level.N / this.camera.position.length() / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * h / 2;
    ring.style.setProperty('--piece', `${Math.max(8, cell * 0.95).toFixed(1)}px`);
    ring.querySelectorAll('path').forEach((el) => el.setAttribute('d', path));
  }
  private ringPath = '';

  private pick(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = this.views.filter((v) => v.state === 'idle').map((v) => v.group);
    if (this.cube) targets.push(this.cube.core); // so arrows behind the cube can't be tapped
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    let id: number | undefined = hit?.object.userData.arrowId;
    // Arrows on big cubes are thin, so a tap anywhere in an arrow's cell counts.
    if (id === undefined && hit) id = this.arrowAt(this.root.worldToLocal(hit.point.clone()));
    // Cells on the biggest cubes are smaller than a fingertip, so a near miss counts when only one piece is close.
    if (id === undefined) id = nearMiss(this.near(x - r.left, y - r.top));
    if (id !== undefined) this.tap(id);
  }

  /** How far each piece in view is from a point on the canvas, in pixels, leaving out those well away from it. */
  private near(x: number, y: number) {
    const found = new Map<number, number>(), p = new THREE.Vector3(), n = new THREE.Vector3();
    const eye = this.root.worldToLocal(this.camera.position.clone()), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    for (const { def, state } of this.views) {
      if (state !== 'idle' || this.removed.has(def.id)) continue;
      for (const cell of def.cells) {
        p.set(cell.p[0], cell.p[1], cell.p[2]).multiplyScalar(0.5);
        if (n.set(cell.n[0], cell.n[1], cell.n[2]).dot(eye) <= p.dot(n)) continue; // on a side facing away
        this.root.localToWorld(p).project(this.camera);
        const d = Math.hypot((p.x + 1) / 2 * w - x, (1 - p.y) / 2 * h - y);
        if (d <= TAP_REACH * 2 && d < (found.get(def.id) ?? Infinity)) found.set(def.id, d);
      }
    }
    return found;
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

  private paneOpener: HTMLElement | null = null;
  /** False until the title screen first shows, so launch doesn't draw a focus ring on Play. */
  private moveFocus = false;

  private showPane(id: string) {
    // Remember which main-menu button opened a sub-pane, to return focus there on Back.
    const active = document.activeElement as HTMLElement | null;
    if (id !== 'menuMain' && active && $('menuMain').contains(active)) this.paneOpener = active;
    for (const p of ['menuMain', 'menuSettings', 'menuGames', 'menuConfirm', 'menuHelp', 'menuStats']) $(p).hidden = p !== id;
    const pane = $(id);
    pane.scrollTop = 0;
    // Move keyboard focus into the new pane, so Tab starts there and screen readers announce it.
    const back = id === 'menuMain' && this.paneOpener && !this.paneOpener.hidden ? this.paneOpener : null;
    if (id === 'menuMain') this.paneOpener = null;
    const target = back ?? pane.querySelector<HTMLElement>('[tabindex="-1"]') ??
      pane.querySelector<HTMLElement>('.menu-btn.primary:not([disabled])') ??
      pane.querySelector<HTMLElement>('button:not([disabled]):not([hidden]), a[href], select');
    if (this.moveFocus) target?.focus({ preventScroll: true });
  }

  /** The title screen at launch and the pause screen during play (like Sandfall's). */
  private openMenu() {
    if (this.over) return;
    if (this.mode === 'daily') {
      const was = this.dailyComplete();
      this.save();
      // A new day's puzzle, unless yesterday's is still being played.
      if (this.dailyToOpen() !== this.dailyDay || this.dailyComplete() !== was) this.loadModeProgress();
    }
    const started = this.history.length > 0 || this.hinted || this.undosLeft < this.maxUndos;
    const pct = Math.round((this.removed.size / this.level.arrows.length) * 100);
    $('mContinueLabel').textContent = started ? 'Continue' : 'Play';
    const label = sentence(this.levelLabel());
    $('mContinueSub').textContent = started ? `${label} · ${pct}%` : label;
    const daily = this.mode === 'daily';
    const complete = this.dailyComplete();
    $('mRestart').hidden = !started || complete;
    const late = this.mode === 'daily' && !complete && this.dailyDay !== dailyDate();
    $('mRestart').classList.toggle('quiet', !late); // the way to today's stands out
    $('mRestart').textContent = late ? "Go to today's puzzle" : this.mode === 'daily' ? 'Restart puzzle' : 'Restart level';
    const practice = this.mode === 'practice';
    $('mNew').hidden = daily;
    $('practicePicker').hidden = !practice;
    $<HTMLSelectElement>('practiceTier').value = this.practiceTier;
    $<HTMLButtonElement>('mContinue').disabled = complete;
    $<HTMLButtonElement>('guideStart').disabled = complete;
    if (complete) {
      $('mContinueLabel').textContent = 'Completed';
      $('mContinueSub').textContent = `Next puzzle at ${nextDailyTime()}`;
    }
    document.querySelectorAll<HTMLButtonElement>('#modePicker button').forEach((b) => {
      const active = b.dataset.mode === this.mode;
      b.classList.toggle('on', active);
      b.setAttribute('aria-pressed', String(active));
    });
    $('modeDescription').textContent = late ? `${dayName(this.dailyDay)} · Yesterday's puzzle is still open. It counts for its own day.` : daily ? `${dayName(this.dailyDay)} · One shared puzzle a day. The next one arrives at ${nextDailyTime()}.` : practice ? 'Choose a difficulty. Each tier saves separately and banks its own bonus hearts.' : this.mode === 'zen' ? 'No lives to lose. No limits on undo.' : 'Three hearts and three undos per level. Play it perfectly to earn a bonus heart.';
    $('menu').hidden = false;
    this.showPane('menuMain');
  }

  private confirmAction: (() => void) | null = null;
  private askConfirm(title: string, text: string, yes: string, action: () => void) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmYes').textContent = sentence(yes);
    this.confirmAction = action;
    this.showPane('menuConfirm');
  }

  /** `close` puts the menu away. Yesterday's daily can't be restarted, only left for today's. */
  private askRestart(close: () => void) {
    if (this.mode === 'daily' && this.dailyDay !== dailyDate()) {
      this.askConfirm("Go to today's puzzle?", "Yesterday's puzzle will be put away unfinished.", "TODAY'S PUZZLE", () => {
        store.remove(this.saveKey());
        this.loadModeProgress();
        this.openMenu(); // keeps the menu right if today's is already solved
        close();
      });
      return;
    }
    this.askConfirm(this.mode === 'daily' ? "Restart today's puzzle?" : `Restart level ${this.level.number}?`,
      'Your progress on it will be cleared.', 'RESTART', () => { close(); this.loadLevel(this.level.number); });
  }

  private askNewGame(close: () => void) {
    const tier = this.practiceTier[0].toUpperCase() + this.practiceTier.slice(1);
    const run = this.mode === 'practice' ? `${tier} Practice` : this.mode === 'zen' ? 'Zen' : 'Challenge';
    this.askConfirm(`Start ${run} over from level 1?`, `Only your ${run} progress will be reset.`, 'START OVER', () => { close(); this.loadLevel(1); });
  }

  private showStats() {
    this.refreshCompletions();
    const stats = dailyStats([...this.completed]);
    $('statTotal').textContent = String(stats.total);
    $('statCurrent').textContent = String(stats.current);
    $('statLongest').textContent = String(stats.longest);
    const campaign = (key: string) => {
      const n = Number(store.read(key));
      return String(Number.isSafeInteger(n) && n > 0 ? n - 1 : 0);
    };
    // For the active campaign, use live progress if storage is unavailable.
    $('statChallenge').textContent = this.mode === 'challenge' ? String(this.level.number - 1) : campaign(LEVEL_KEY);
    $('statZen').textContent = this.mode === 'zen' ? String(this.level.number - 1) : campaign(ZEN_LEVEL_KEY);
    const tiers = DIFFICULTIES.map((d) => `untangle.practice.v1.${d}.level`);
    $('statPractice').textContent = String(tiers.reduce((sum, key) => sum + Number(campaign(key)), 0));
    const runs = ['challenge', ...DIFFICULTIES.map((d) => `practice.${d}`)];
    $('statPerfect').textContent = String(Math.max(...runs.map((r) => parseRewards(store.get<unknown>(`untangle.rewards.v1.${r}`)).bestStreak)));
    const calendar = $('dailyCalendar');
    calendar.replaceChildren();
    for (const day of stats.calendar) {
      const cell = document.createElement('span');
      cell.className = 'calendar-day' + (day.complete ? ' complete' : '') + (day.today ? ' today' : '');
      cell.textContent = day.date.slice(8);
      cell.title = `${dayName(day.date)} · ${day.complete ? 'Completed' : 'Not completed'}`;
      cell.setAttribute('aria-label', cell.title + (day.today ? ' · Today' : ''));
      cell.setAttribute('role', 'listitem');
      calendar.append(cell);
    }
    this.showPane('menuStats');
  }

  private setupUI() {
    const close = () => {
      if (this.dailyComplete()) { this.showPane('menuMain'); return; }
      if (!this.cozyGate()) return;
      const hadFocus = $('menu').contains(document.activeElement);
      $('menu').hidden = true;
      if (hadFocus) this.canvas.focus({ preventScroll: true });
    };

    $('menuBtn').addEventListener('click', () => this.openMenu());
    $('mContinue').addEventListener('click', () => {
      if (this.mode === 'daily' && this.dailyDay !== this.dailyToOpen()) this.openMenu();
      if (this.dailyComplete()) return;
      close();
      if ((this.mode === 'challenge' || this.mode === 'zen') && !this.guideSeen && !this.guideStep && this.level.number === 1 && this.history.length === 0) this.startGuide();
    });
    document.querySelectorAll<HTMLButtonElement>('#modePicker button').forEach((b) =>
      b.addEventListener('click', () => this.switchMode(b.dataset.mode === 'practice' ? 'practice' : b.dataset.mode === 'daily' ? 'daily' : b.dataset.mode === 'zen' ? 'zen' : 'challenge')));
    $<HTMLSelectElement>('practiceTier').addEventListener('change', (event) => this.setPracticeTier(practiceDifficulty((event.target as HTMLSelectElement).value)));
    $('mStats').addEventListener('click', () => this.showStats());
    $('mHelp').addEventListener('click', () => { this.showPane('menuHelp'); this.drawHelp(); });
    $('guideStart').addEventListener('click', () => { close(); this.startGuide(); });
    $('guideSkip').addEventListener('click', () => this.finishGuide());
    $('zoomView').addEventListener('click', () => {
      if (!this.canPlay()) return;
      const close = isCloseUp(this.zoomTo ?? this.camera.position.length(), this.fit);
      this.camAnim = null;
      this.zoomTo = Math.max(this.controls.minDistance, this.fit * DEFAULT_ZOOM * (close ? 1 : CLOSE_UP));
      this.showZoom();
      this.setHint(close ? 'ZOOMED OUT · DRAG TO TURN' : 'ZOOMED IN · DRAG TO LOOK AROUND', true);
    });
    $('resetView').addEventListener('click', () => {
      if (!this.canPlay()) return;
      this.resetCamera();
      this.save();
      this.setHint('VIEW RESET · DRAG TO TURN', true);
    });
    $('mRestart').addEventListener('click', () => this.askRestart(close));
    $('mSettings').addEventListener('click', () => this.showPane('menuSettings'));
    $('mGames').addEventListener('click', () => this.showPane('menuGames'));
    $('mNew').addEventListener('click', () => this.askNewGame(close));
    $('confirmYes').addEventListener('click', () => { const yes = this.confirmAction; this.confirmAction = null; yes?.(); });
    $('menu').querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => this.showPane('menuMain')));
    // Esc opens and closes the menu, Cmd/Ctrl+Z undoes, H asks for a hint.
    addEventListener('keydown', (e) => {
      if (!$('done').hidden || !$('installSheet').hidden) return;
      const key = e.key.toLowerCase(), command = e.metaKey || e.ctrlKey;
      if (command && !e.shiftKey && key === 'z') { e.preventDefault(); this.undo(); return; }
      if (key === 'h' && !command && !e.altKey && $('menu').hidden) { this.hint(); return; }
      if (e.key !== 'Escape') return;
      if ($('menu').hidden) this.openMenu();
      else if ($('menuMain').hidden) this.showPane('menuMain');
      else close();
    });

    document.querySelectorAll<HTMLElement>('#segTheme button').forEach((b) =>
      b.addEventListener('click', () => this.setThemePref(b.dataset.v as ThemePref)));
    $('soundBtn').addEventListener('click', () => this.setSound(!this.feedback.sound));
    $('themeBtn').addEventListener('click', () => this.setThemePref(this.theme() === 'dark' ? 'light' : 'dark'));

    document.querySelectorAll<HTMLElement>('#segGrid button').forEach((b) =>
      b.addEventListener('click', () => {
        this.showGrid = b.dataset.v === 'on';
        store.write(GRID_KEY, this.showGrid ? 'on' : 'off');
        this.applyTheme();
        this.updateSettings();
      }));

    // Text size: Large bumps the small caps labels and notes for easier reading.
    document.querySelectorAll<HTMLElement>('#segText button').forEach((b) =>
      b.addEventListener('click', () => {
        const large = b.dataset.v === 'large';
        store.write(TEXT_KEY, large ? 'large' : 'standard');
        if (large) document.documentElement.dataset.text = 'large';
        else delete document.documentElement.dataset.text;
        this.updateSettings();
      }));

    for (const [id, handler] of [
      ['segSound', (on: boolean) => this.setSound(on)],
      // Turning haptics on gives a sample tap, like the sound preview.
      ['segHaptics', (on: boolean) => { this.feedback.setHaptics(on); store.write(HAPTICS_KEY, on ? 'on' : 'off'); if (on && !this.reducedMotion.matches) this.feedback.buzz('clear'); }],
      ['segEffects', (on: boolean) => { this.showEffects = on; store.write(EFFECTS_KEY, on ? 'on' : 'off'); this.applyTheme(); }],
    ] as const) {
      document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach(b => b.addEventListener('click', () => {
        handler(b.dataset.v === 'on');
        this.updateSettings();
      }));
    }
    for (const el of [$('hintBtn'), $('undoBtn'), document.querySelector<HTMLElement>('#segHaptics button[data-v="on"]')]) if (el) this.feedback.tickOnTap(el);
    $('hapticsNote').textContent = !this.feedback.hapticsSupported ? 'Haptics are not available on this device or browser.'
      : this.feedback.hapticsAreTicks ? 'On iPhone, haptics are one light tap as you play (iOS 18 or later). Off when Reduce Motion is active.'
      : 'Vibration is disabled when Reduce Motion is active.';
    // One card per theme, with a picture of the game in it.
    const lookList = $('lookList');
    for (const look of LOOKS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'look-choice';
      button.dataset.id = look.id;
      button.setAttribute('role', 'radio');
      const art = document.createElement('span');
      art.className = `look-preview look-${look.id}`;
      art.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'look-label';
      const name = document.createElement('strong'); name.textContent = look.name;
      const description = document.createElement('small'); description.textContent = look.description;
      label.append(name, description);
      button.append(art, label);
      button.addEventListener('click', () => this.setLook(look));
      lookList.append(button);
    }

    // Piece colours: follow the theme (dots filled in by updateSettings), or a fixed palette.
    const list = $('paletteList');
    for (const p of [{ id: MATCH_THEME, name: 'Match theme', colors: [] as string[] }, ...PALETTES]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'palette';
      b.dataset.id = p.id;
      b.setAttribute('role', 'radio');
      b.innerHTML = `<span class="palette-name">${p.name}</span><span class="palette-dots">${
        p.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`;
      b.addEventListener('click', () => this.setPalette(p.id));
      list.append(b);
    }
    this.updateSettings();

    $('hintBtn').addEventListener('click', () => this.hint());
    $('undoBtn').addEventListener('click', () => this.undo());
  }

  private setPalette(id: string) {
    this.paletteChoice = id === MATCH_THEME ? MATCH_THEME : paletteById(id).id;
    store.write(PALETTE_KEY, this.paletteChoice);
    this.recolor();
    this.updateSettings();
  }

  private recolor() {
    for (const v of this.views) v.setColor(arrowColor(this.palette, v.def.id));
  }

  /** Switch theme instantly, keeping the puzzle, progress and camera as they are. */
  private setLook(look: Look) {
    if (look.id === this.look.id) return;
    this.look = look;
    store.write(LOOK_KEY, look.id);
    for (const view of this.views) view.setStyle(look.pieces);
    this.recolor();
    this.applyTheme();
    this.updateSettings();
  }

  private setSound(on: boolean) {
    this.feedback.setSound(on);
    store.write(SOUND_KEY, on ? 'on' : 'off');
    if (on) this.feedback.play('hint', true);
    this.updateSettings();
  }

  /** Reflect the theme, grid and colour choices in the Settings pane, and the sound button. */
  private updateSettings() {
    $('soundBtn').classList.toggle('muted', !this.feedback.sound);
    $('soundBtn').setAttribute('aria-label', this.feedback.sound ? 'Turn sound off' : 'Turn sound on');
    for (const [id, on] of [['segSound', this.feedback.sound], ['segHaptics', this.feedback.haptics], ['segEffects', this.showEffects]] as const) {
      document.querySelectorAll<HTMLButtonElement>(`#${id} button`).forEach(b => {
        const selected = (b.dataset.v === 'on') === on;
        b.classList.toggle('on', selected);
        b.setAttribute('aria-pressed', String(selected));
        if (id === 'segHaptics') b.disabled = !this.feedback.hapticsSupported;
      });
    }
    // "Match theme" previews the current theme's colours.
    this.showThemeDots();
    document.querySelectorAll<HTMLElement>('#lookList button').forEach((button) => {
      const selected = button.dataset.id === this.look.id;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-checked', String(selected));
    });
    const large = document.documentElement.dataset.text === 'large';
    document.querySelectorAll<HTMLElement>('#segText button').forEach((b) => {
      const on = (b.dataset.v === 'large') === large;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll<HTMLElement>('#segGrid button').forEach((b) => {
      const on = (b.dataset.v === 'on') === this.showGrid;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll<HTMLElement>('#paletteList .palette').forEach((b) => {
      const on = b.dataset.id === this.paletteChoice;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
  }

  private setThemePref(p: ThemePref) {
    this.themePref = p;
    store.write(THEME_KEY, p);
    this.applyTheme();
  }

  private updateHUD() {
    const total = this.level.arrows.length;
    const left = total - this.removed.size;
    this.showLabel(left);
    const pct = Math.round((this.removed.size / total) * 100);
    $('barFill').style.width = `${pct}%`;
    $('pct').textContent = `${pct}%`;
    $('barFill').parentElement?.setAttribute('aria-valuenow', String(pct));
    const zen = this.mode === 'zen';
    const bonus = this.maxHearts - MAX_HEARTS;
    $('hearts').setAttribute('aria-label', zen ? 'Zen mode: unlimited mistakes'
      : `${this.hearts} of ${this.maxHearts} hearts left${bonus > 0 ? `, including ${bonus} bonus` : ''}`);
    if (this.over || this.dailyComplete()) $<HTMLButtonElement>('hintBtn').disabled = true;
    $('hearts').innerHTML = zen ? '<span class="zen-mark" aria-hidden="true">∞</span>' : Array.from({ length: this.maxHearts }, () => HEART_SVG).join('');
    // Bonus hearts sit at the end and are spent first.
    document.querySelectorAll('.heart').forEach((h, i) => {
      h.classList.toggle('lost', i >= this.hearts);
      h.classList.toggle('bonus', i >= MAX_HEARTS);
    });
    $('undoCount').textContent = zen ? '∞' : String(this.undosLeft);
    $('undoBtn').setAttribute('aria-label', zen ? 'Undo last cleared arrow (unlimited)' : `Undo the last move (${this.undosLeft} left)`);
    $<HTMLButtonElement>('undoBtn').disabled = (!zen && this.undosLeft <= 0) || this.history.length === 0 || this.over || this.dailyComplete();
  }

  /** The line under the title, in a shorter form when it would run into the buttons beside it. */
  private showLabel(left = this.remaining().length) {
    const el = $('sub'), label = this.levelLabel(), text = document.createRange();
    for (const form of [`${label} · ${left} LEFT`, label, label.split(' · ').slice(0, -1).join(' · ') || label]) {
      el.textContent = sentence(form);
      text.selectNodeContents(el);
      // It may use the little gap beside the buttons, but not go under them.
      if (text.getBoundingClientRect().width <= el.clientWidth + 10) break;
    }
  }

  /** e.g. "LEVEL 7 · HARD" */
  private levelLabel() {
    if (this.mode === 'daily') return `DAILY · ${dayName(this.dailyDay, true).toUpperCase()}`;
    if (this.mode === 'practice') return `PRACTICE ${this.level.number} · ${this.practiceTier.toUpperCase()}`;
    return `${this.mode === 'zen' ? 'ZEN · ' : ''}LEVEL ${this.level.number} · ${this.level.difficulty.toUpperCase()}`;
  }

  private hintTimer = 0;
  private setHint(text: string, flash = false) {
    const h = $('hint');
    h.textContent = sentence(text);
    h.classList.toggle('flash', flash);
    clearTimeout(this.hintTimer);
    if (flash && !this.over) {
      // Long enough to read at a relaxed pace.
      this.hintTimer = window.setTimeout(() => this.setHint(HINT_TEXT), 2800);
    }
  }

  private showDone(eyebrow: string, title: string, text: string, btn: string, action: () => void, win?: { tier: Tier; result?: LevelResult | null }, alt?: { label: string; action: () => void }) {
    $('doneEyebrow').textContent = sentence(eyebrow);
    $('doneTitle').textContent = title;
    $('doneText').textContent = text;
    const card = $('doneCard');
    if (win) card.dataset.tier = win.tier;
    else delete card.dataset.tier;
    this.renderBadges(win?.result ?? null);
    const b = $('doneBtn');
    b.textContent = sentence(btn);
    b.onclick = action;
    const other = $<HTMLButtonElement>('doneAlt');
    other.hidden = !alt;
    other.textContent = sentence(alt?.label ?? '');
    other.onclick = () => { if (alt) alt.action(); };
    $('done').hidden = false;
    b.focus({ preventScroll: true });
  }

  /** Visual extras on the level-complete card: what was earned, and progress to the streak undo. The text says the same for screen readers. */
  private renderBadges(result: LevelResult | null) {
    const row = $('doneBadges');
    row.replaceChildren();
    row.hidden = !result?.perfect;
    if (!result?.perfect) return;
    const chip = (label: string, kind: string) => {
      const el = document.createElement('span');
      el.className = `done-chip ${kind}`;
      el.textContent = label;
      row.append(el);
    };
    if (result.earnedHeart) chip('+1 ♥', 'chip-heart');
    if (result.earnedUndo) chip('+1 undo', 'chip-undo');
    const streak = result.next.streak;
    const pips = document.createElement('span');
    pips.className = 'done-pips';
    const filled = result.earnedUndo ? STREAK_FOR_UNDO : streak % STREAK_FOR_UNDO;
    for (let i = 0; i < STREAK_FOR_UNDO; i++) {
      const pip = document.createElement('i');
      if (i < filled) pip.className = 'on';
      pip.style.setProperty('--i', String(i));
      pips.append(pip);
    }
    const label = document.createElement('b');
    label.textContent = streak > 1 ? `${streak} in a row` : 'Streak';
    pips.append(label);
    row.append(pips);
  }

  /** The 3D part of a level clear. Reduce Motion skips it; the card still fades in. */
  private celebrate(tier: Tier) {
    if (this.reducedMotion.matches) return;
    this.celebration.play(tier, this.look.surface, this.theme(), CUBE_SIZE, this.palette.colors, this.showEffects);
  }

  // ---------- loop ----------

  private tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    const animate = !this.reducedMotion.matches;
    const environmental = animate && this.showEffects;
    for (const v of this.views) {
      v.update(dt, animate, environmental);
      const edge = v.takeRelease();
      if (edge && environmental) this.effects.release(edge.multiplyScalar(CUBE_SIZE / this.level.N), new THREE.Vector3(...v.def.dir), v.headNormal(), arrowColor(this.palette, v.def.id));
    }
    this.effects.update(dt, environmental);
    this.cube?.updateCover(this.views, this.lightDir.copy(this.keyLight.position).applyQuaternion(this.camera.quaternion).normalize());
    this.root.position.y = environmental ? Math.sin(t * 1.1) * 0.06 : 0;
    if (animate) this.celebration.update(dt);
    else this.celebration.clear();
    this.celebration.group.position.y = this.root.position.y;
    this.root.scale.setScalar(this.rootScale * this.celebration.scale);

    // With Reduced Motion, jump straight to the end of the turn.
    if (this.camAnim && this.reducedMotion.matches) this.camAnim.t = 1;
    if (this.camAnim) {
      this.camAnim.t = Math.min(1, this.camAnim.t + dt / 0.7);
      const k = 1 - Math.pow(1 - this.camAnim.t, 3);
      // Rotate on a sphere instead of interpolating through the cube's center.
      // This also handles a hint on the exactly opposite face.
      const from = this.camAnim.from.clone().normalize();
      const to = this.camAnim.to.clone().normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
      const rotation = new THREE.Quaternion().slerp(turn, k);
      this.camera.position.copy(this.camAnim.from).applyQuaternion(rotation);
      // Carry up along with the turn so the view never flips mid-swing.
      this.camera.up.copy(this.camAnim.up).applyQuaternion(rotation);
      if (this.camAnim.t >= 1) this.camAnim = null;
    }

    if (this.zoomTo) {
      const d = this.camera.position.length(), left = this.zoomTo - d;
      if (this.reducedMotion.matches || Math.abs(left) < 0.01) { this.camera.position.setLength(this.zoomTo); this.zoomTo = null; this.save(); }
      else this.camera.position.setLength(d + left * (1 - Math.exp(-dt * 9)));
    }
    if (this.level) {
      this.controls.rotateSpeed = TURN * turnSpeed(this.camera.position.length(), this.fit);
      this.showZoom();
    }
    this.controls.update();
    // The floor shadow only makes sense when looking down at the cube.
    if (this.cube) {
      const up = this.camera.position.clone().normalize().y;
      (this.cube.shadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.smoothstep(up, 0.05, 0.45);
    }
    if (this.look.pieces === 'caterpillar') {
      this.root.updateMatrixWorld();
      const eye = this.root.worldToLocal(this.lookEye.copy(this.camera.position));
      const up = this.lookUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      for (const v of this.views) v.lookAt(eye, up);
    }
    this.renderer.render(this.scene, this.camera);
    this.drawKeyRing();
  }
}

const game = new Game();
setupPwa();
// For account.js, which runs after this file.
Object.assign(window, { COZY_SYNC: { game: 'untangle', rules: syncRules, idle: () => game.idle(), reload: () => game.reloadProgress() } });
setupAnalytics();
// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) Object.assign(window, { game });
