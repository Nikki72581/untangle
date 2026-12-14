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

export class Feedback {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private lastCue = -Infinity;
  sound = false;
  haptics = false;

  get hapticsSupported() { return typeof navigator.vibrate === 'function'; }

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
    if (!on && this.hapticsSupported) {
      try { navigator.vibrate(0); } catch { /* optional API */ }
    }
  }

  /** Only called from a user gesture, including the explicit settings preview. */
  play(cue: Cue, reduceMotion: boolean) {
    if (this.haptics && !reduceMotion && this.hapticsSupported && !document.hidden) {
      try { navigator.vibrate(HAPTICS[cue]); } catch { /* optional API */ }
    }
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
