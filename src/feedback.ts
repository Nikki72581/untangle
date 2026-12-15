/** Short original synthesized cues. No audio assets, music, or autoplay. */
export type Cue = 'clear' | 'blocked' | 'undo' | 'hint' | 'complete' | 'perfect' | 'streak';
type Note = { hz: number; at: number; duration: number; volume: number };
export const CUES: Record<Cue, readonly Note[]> = {
  clear: [{ hz: 660, at: 0, duration: .13, volume: .055 }, { hz: 880, at: .045, duration: .19, volume: .035 }],
  blocked: [{ hz: 196, at: 0, duration: .095, volume: .055 }],
  undo: [{ hz: 587, at: 0, duration: .12, volume: .035 }, { hz: 440, at: .055, duration: .13, volume: .025 }],
  hint: [{ hz: 784, at: 0, duration: .20, volume: .035 }],
  complete: [{ hz: 523.25, at: 0, duration: .32, volume: .045 }, { hz: 659.25, at: .09, duration: .33, volume: .04 }, { hz: 783.99, at: .18, duration: .40, volume: .035 }, { hz: 1046.5, at: .27, duration: .42, volume: .025 }],
  // A perfect level lifts through a major seventh before it settles.
  perfect: [{ hz: 659.25, at: 0, duration: .32, volume: .045 }, { hz: 783.99, at: .08, duration: .34, volume: .04 }, { hz: 987.77, at: .16, duration: .38, volume: .03 }, { hz: 1046.5, at: .28, duration: .48, volume: .028 }],
  // A streak rings out on open fifths.
  streak: [{ hz: 392, at: 0, duration: .5, volume: .04 }, { hz: 587.33, at: .08, duration: .46, volume: .038 }, { hz: 783.99, at: .17, duration: .46, volume: .032 }, { hz: 1174.66, at: .28, duration: .5, volume: .024 }],
};
export const HAPTICS: Record<Cue, number | number[]> = {
  clear: 12, blocked: 24, undo: 10, hint: 8, complete: [15, 45, 20], perfect: [15, 40, 15, 25], streak: [12, 30, 12, 30, 12],
};

/**
 * Safari on iOS 18+ plays a system haptic tick when an `<input type="checkbox" switch>`
 * is toggled. This is unofficial (Apple may change it), so it is only used where the
 * standard vibration API is missing. iPadOS reports a Mac user agent, hence the touch check.
 * Since iOS 26.5 the tick only plays when a real tap toggles the switch, so taps on the
 * board and buttons are routed through a hidden switch's label (see Feedback.tickOnTap).
 */
export function iosTickSupported(userAgent: string, maxTouchPoints: number) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!ios) return false;
  const version = /OS (\d+)_/.exec(userAgent) ?? /Version\/(\d+)/.exec(userAgent);
  return !!version && Number(version[1]) >= 18;
}

/** A label tied to a hidden switch. A tap on the label toggles the switch, and Safari ticks. */
function tickLabel() {
  const label = document.createElement('label');
  label.dataset.hapticTick = '';
  label.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  Object.assign(input.style, { position: 'absolute', width: '1px', height: '1px', margin: '0', opacity: '0', visibility: 'hidden', pointerEvents: 'none' });
  // The switch's own click must not reach the page, or the button under it would fire twice.
  input.addEventListener('click', (e) => e.stopPropagation());
  label.append(input);
  return label;
}

export class Feedback {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private lastCue = -Infinity;
  /** iPhone: set when a cue asks for a tick, used up by the tap that is still in progress. */
  private tickArmed = false;
  private tickGate = false;
  sound = false;
  haptics = false;

  private readonly vibrates = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  private readonly ticks = !this.vibrates && typeof navigator !== 'undefined' && iosTickSupported(navigator.userAgent, navigator.maxTouchPoints ?? 0);

  get hapticsSupported() { return this.vibrates || this.ticks; }
  /** True when haptics are the iPhone's light ticks rather than vibration patterns. */
  get hapticsAreTicks() { return this.ticks; }

  setSound(on: boolean) {
    this.sound = on;
    if (this.context && this.gain) {
      const t = this.context.currentTime;
      this.gain.gain.cancelScheduledValues(t);
      this.gain.gain.setValueAtTime(on ? 0.8 : 0, t);
    }
  }

  setHaptics(on: boolean) {
    this.haptics = on;
    if (!on && this.vibrates) {
      try { navigator.vibrate(0); } catch { /* optional API */ }
    }
  }

  /** Only called from a user gesture, including the explicit settings preview. */
  play(cue: Cue, reduceMotion: boolean) {
    if (this.haptics && !reduceMotion && !document.hidden) this.buzz(cue);
    if (!this.sound || document.hidden) return;
    try {
      if (!this.context) {
        const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Audio) return;
        this.context = new Audio();
        this.gain = this.context.createGain();
        this.gain.gain.value = .8;
        this.gain.connect(this.context.destination);
      }
      const context = this.context;
      if (context.state === 'closed') return;
      if (context.state !== 'running') {
        // Resume only in a gesture. Drop a stale cue if unlocking takes too long.
        const requested = performance.now();
        void context.resume().then(() => {
          if (this.sound && !document.hidden && context.state === 'running' && performance.now() - requested < 250) this.tone(cue, context);
        }).catch(() => {});
        return;
      }
      this.tone(cue, context);
    } catch { /* unavailable audio must never interrupt gameplay */ }
  }

  /** Vibrate (Android) or tick (iPhone). Haptics must never interrupt gameplay. */
  buzz(cue: Cue) {
    try {
      if (this.vibrates) navigator.vibrate(HAPTICS[cue]);
      else if (this.ticks) this.tickArmed = true;
    } catch { /* optional API */ }
  }

  /**
   * iPhone: let real taps on `el` tick. Safari only ticks when a tap toggles a switch,
   * so the tap passes through a hidden switch's label, and the toggle is cancelled
   * unless that tap played a cue (an arrow tap on the board, or a button's action).
   * A canvas is wrapped in the label (display: contents keeps the layout); anything
   * else, such as a button, gets the label laid over it as a child.
   */
  tickOnTap(el: HTMLElement) {
    if (!this.ticks) return;
    this.installTickGate();
    const label = tickLabel();
    if (el instanceof HTMLCanvasElement) {
      label.style.display = 'contents';
      el.replaceWith(label);
      label.prepend(el);
      // Safari only sends clicks to elements that listen for them.
      el.addEventListener('click', () => {});
    } else {
      Object.assign(label.style, { position: 'absolute', inset: '0', borderRadius: 'inherit', touchAction: 'manipulation' });
      label.style.setProperty('-webkit-tap-highlight-color', 'transparent');
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.append(label);
    }
  }

  /** Each tap starts unarmed. The last click listener lets the switch toggle only if the tap armed it. */
  private installTickGate() {
    if (this.tickGate) return;
    this.tickGate = true;
    window.addEventListener('pointerdown', () => { this.tickArmed = false; }, true);
    document.addEventListener('click', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('label[data-haptic-tick]')) return;
      if (this.tickArmed) this.tickArmed = false;
      else e.preventDefault();
    });
  }

  private tone(cue: Cue, context: AudioContext) {
    try {
      const time = context.currentTime;
      if (cue !== 'complete' && cue !== 'perfect' && cue !== 'streak' && time - this.lastCue < .065) return;
      this.lastCue = time;
      for (const note of CUES[cue]) {
        const start = time + note.at;
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = cue === 'blocked' ? 'triangle' : 'sine';
        oscillator.frequency.value = note.hz;
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.exponentialRampToValueAtTime(note.volume, start + .012);
        envelope.gain.exponentialRampToValueAtTime(.0001, start + note.duration);
        oscillator.connect(envelope);
        envelope.connect(this.gain!);
        oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
        oscillator.start(start);
        oscillator.stop(start + note.duration + .015);
      }
    } catch { /* unavailable audio must never interrupt gameplay */ }
  }
}
