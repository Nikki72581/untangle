import * as THREE from 'three';

const _eye = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * Turns the camera around the cube with no top or bottom limit.
 *
 * OrbitControls keeps "up" fixed, so it stops dead when you look straight down or
 * up at the cube and you have to drag back the other way. Here every drag turns
 * the view around the screen's own axes, carrying the camera's up along with it,
 * so you can keep rolling the cube over the top in any direction.
 *
 * One finger or the mouse turns, two fingers pinch to zoom, the wheel zooms.
 * The feel matches the old OrbitControls setup: the same turn per pixel and the
 * same eased glide after letting go.
 */
export class CubeControls {
  readonly target = new THREE.Vector3();
  minDistance = 0;
  maxDistance = Infinity;
  /** Ease turns out over a few frames, like OrbitControls' damping. */
  enableDamping = true;
  /** Share of the pending turn applied per 60 fps frame. */
  dampingFactor = 0.08;
  rotateSpeed = 1;
  zoomSpeed = 1;

  /** Turn still to apply, as a rotation vector (axis × angle) in world space. */
  private pending = new THREE.Vector3();
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private last = performance.now();

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement) {
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointercancel', this.onUp);
    dom.addEventListener('lostpointercapture', this.onUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Drop any glide still in progress. */
  stop() {
    this.pending.set(0, 0, 0);
  }

  /** Turn the view by a drag of dx, dy pixels. Exposed for tests. */
  drag(dx: number, dy: number) {
    const k = (2 * Math.PI * this.rotateSpeed) / (this.dom.clientHeight || 1);
    const angle = Math.hypot(dx, dy) * k;
    if (!angle) return;
    _eye.subVectors(this.camera.position, this.target).normalize();
    _right.crossVectors(this.camera.up, _eye).normalize();
    // Dragging right swings the camera left; dragging down swings it up,
    // so the cube's surface follows the finger.
    _move.copy(_right).multiplyScalar(-dx).addScaledVector(this.camera.up, dy);
    _axis.crossVectors(_eye, _move).normalize();
    this.pending.addScaledVector(_axis, angle);
  }

  update() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const share = this.enableDamping ? 1 - Math.pow(1 - this.dampingFactor, dt * 60) : 1;
    const angle = this.pending.length() * share;
    if (angle > 1e-6) {
      _axis.copy(this.pending).normalize();
      _q.setFromAxisAngle(_axis, angle);
      _eye.subVectors(this.camera.position, this.target).applyQuaternion(_q);
      this.camera.position.addVectors(this.target, _eye);
      this.camera.up.applyQuaternion(_q);
      this.pending.multiplyScalar(1 - share);
    } else {
      this.pending.set(0, 0, 0);
    }
    this.clampDistance();
    // Keep up square to the view so rounding never tilts it into the eye line.
    _eye.subVectors(this.camera.position, this.target).normalize();
    this.camera.up.addScaledVector(_eye, -this.camera.up.dot(_eye)).normalize();
    this.camera.lookAt(this.target);
  }

  /** Move closer (below 1) or further away (above 1). */
  zoom(scale: number) {
    _eye.subVectors(this.camera.position, this.target).multiplyScalar(scale);
    this.camera.position.addVectors(this.target, _eye);
    this.clampDistance();
  }

  private clampDistance() {
    _eye.subVectors(this.camera.position, this.target);
    const d = _eye.length();
    const clamped = THREE.MathUtils.clamp(d, this.minDistance, this.maxDistance);
    if (d > 0 && clamped !== d) this.camera.position.addVectors(this.target, _eye.setLength(clamped));
  }

  private pinchDistance() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { this.dom.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    this.pinch = this.pinchDistance();
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) this.drag(dx, dy);
    else if (this.pointers.size === 2) {
      const d = this.pinchDistance();
      if (this.pinch > 0 && d > 0) this.zoom(this.pinch / d);
      this.pinch = d;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.dom.hasPointerCapture?.(e.pointerId)) this.dom.releasePointerCapture(e.pointerId);
    this.pinch = this.pinchDistance();
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    this.zoom(Math.pow(0.95, (-px / 100) * this.zoomSpeed));
  };
}
