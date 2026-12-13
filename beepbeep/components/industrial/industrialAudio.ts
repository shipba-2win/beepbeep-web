import type { SafetyMode } from "./safetyEngine";

/**
 * Lightweight Web Audio synthesizer for industrial safety state transitions.
 * Produces clean, restrained control-room alerts (never intrusive, muted by default).
 */
class IndustrialAudioEngine {
  private ctx: AudioContext | null = null;
  enabled = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setEnabled(next: boolean) {
    this.enabled = next;
    if (next) this.ensureContext();
  }

  playTransition(mode: SafetyMode) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (mode === "estop") {
      // Crisp 3-pulse safety interlock brake alert
      for (let i = 0; i < 3; i++) {
        this.tone(ctx, i % 2 === 0 ? 860 : 620, now + i * 0.13, 0.095, 0.085, "sawtooth");
      }
    } else if (mode === "caution" || mode === "failsafe") {
      // Restrained double amber warning chime
      this.tone(ctx, 640, now, 0.09, 0.06, "triangle");
      this.tone(ctx, 510, now + 0.13, 0.11, 0.055, "triangle");
    } else {
      // Calm ascending all-clear production chime
      this.tone(ctx, 440, now, 0.08, 0.045, "sine");
      this.tone(ctx, 660, now + 0.09, 0.12, 0.045, "sine");
    }
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    start: number,
    duration: number,
    peak: number,
    type: OscillatorType,
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}

export const industrialAudio = new IndustrialAudioEngine();
