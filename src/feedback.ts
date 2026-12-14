/** Short original synthesized cues. No audio assets, music, or autoplay. */
export type Cue = 'clear' | 'blocked' | 'undo' | 'hint' | 'complete';
type Note = { hz: number; at: number; duration: number; volume: number };
export const CUES: Record<Cue, readonly Note[]> = {
  clear: [{ hz: 660, at: 0, duration: .13, volume: .055 }, { hz: 880, at: .045, duration: .19, volume: .035 }],
  blocked: [{ hz: 196, at: 0, duration: .095, volume: .055 }],
  undo: [{ hz: 587, at: 0, duration: .12, volume: .035 }, { hz: 440, at: .055, duration: .13, volume: .025 }],
  hint: [{ hz: 784, at: 0, duration: .20, volume: .035 }],
  complete: [{ hz: 523.25, at: 0, duration: .32, volume: .045 }, { hz: 659.25, at: .09, duration: .33, volume: .04 }, { hz: 783.99, at: .18, duration: .40, volume: .035 }, { hz: 1046.5, at: .27, duration: .42, volume: .025 }],
};
export const HAPTICS: Record<Cue, number | number[]> = {
  clear: 12, blocked: 24, undo: 10, hint: 8, complete: [15, 45, 20],
};

/** iPhone fallback: Safari has no vibration API, so cues become one or more
 * light system ticks instead of patterns. */
export const IOS_TICKS: Record<Cue, number> = { clear: 1, blocked: 2, undo: 1, hint: 1, complete: 3 };
const IOS_TICK_GAP = 110; // ms between ticks, so repeated ticks feel separate

/**
 * Safari on iOS 18+ plays a system haptic tick when an `<input type="checkbox" switch>`
 * is toggled. This is unofficial (Apple may change it), so it is only used where the
 * standard vibration API is missing. iPadOS reports a Mac user agent, hence the touch check.
 */
export function iosTickSupported(userAgent: string, maxTouchPoints: number) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!ios) return false;
  const version = /OS (\d+)_/.exec(userAgent) ?? /Version\/(\d+)/.exec(userAgent);
  return !!version && Number(version[1]) >= 18;
}

/** Toggle a hidden switch through its label: Safari answers with a haptic tick. */
function iosTick() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}

export class Feedback {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private lastCue = -Infinity;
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
      else if (this.ticks) {
        iosTick();
        for (let i = 1; i < IOS_TICKS[cue]; i++) setTimeout(() => { try { iosTick(); } catch { /* optional */ } }, i * IOS_TICK_GAP);
      }
    } catch { /* optional API */ }
  }

  private tone(cue: Cue, context: AudioContext) {
    try {
      const time = context.currentTime;
      if (cue !== 'complete' && time - this.lastCue < .065) return;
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
