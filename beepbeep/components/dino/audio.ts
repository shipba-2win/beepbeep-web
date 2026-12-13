import { SPECIES_CATALOG, type DinoSpecies } from "./types";

/**
 * Lightweight procedural 8-bit chiptune synthesizer using Web Audio API.
 * Zero external audio files; unlocks automatically on first user gesture.
 */
class DinoAudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    duration: number,
    opts: {
      type?: OscillatorType;
      gain?: number;
      delay?: number;
      slideTo?: number;
    } = {},
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? "square";
    osc.frequency.setValueAtTime(freq, now);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.slideTo), now + duration);
    }
    const peak = opts.gain ?? 0.055;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPet(species: DinoSpecies) {
    const base = SPECIES_CATALOG[species].voiceHz;
    this.tone(base, 0.08, { type: "triangle", gain: 0.09, slideTo: base * 1.35 });
    this.tone(base * 1.45, 0.11, { type: "triangle", gain: 0.08, delay: 0.07, slideTo: base * 1.75 });
  }

  playTalk(species: DinoSpecies) {
    const base = SPECIES_CATALOG[species].voiceHz;
    const jitter = 0.92 + Math.random() * 0.18;
    this.tone(base * jitter, 0.055, { type: "square", gain: 0.032, slideTo: base * jitter * 1.18 });
    this.tone(base * jitter * 1.24, 0.055, { type: "square", gain: 0.028, delay: 0.055, slideTo: base * jitter * 0.96 });
  }

  playCoin() {
    this.tone(988, 0.07, { type: "square", gain: 0.045 });
    this.tone(1319, 0.16, { type: "square", gain: 0.045, delay: 0.065 });
  }

  playChest() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      this.tone(n, 0.11, { type: "square", gain: 0.045, delay: i * 0.07 });
    });
  }

  playCurious() {
    this.tone(420, 0.08, { type: "triangle", gain: 0.07, slideTo: 690 });
  }

  playPortalCross() {
    const notes = [392, 523, 659, 784, 1046];
    notes.forEach((n, i) => {
      this.tone(n, 0.09, { type: "triangle", gain: 0.075, delay: i * 0.045 });
    });
  }

  playDizzy() {
    this.tone(360, 0.14, { type: "sawtooth", gain: 0.035, slideTo: 180 });
    this.tone(240, 0.16, { type: "sawtooth", gain: 0.03, delay: 0.11, slideTo: 120 });
  }

  playChirp() {
    // Playful audible nod to BeepBeep's acoustic sweep
    this.tone(660, 0.09, { type: "sine", gain: 0.07, slideTo: 1480 });
    this.tone(1120, 0.1, { type: "sine", gain: 0.045, delay: 0.08, slideTo: 1760 });
  }

  playTapGrass() {
    this.tone(320, 0.05, { type: "triangle", gain: 0.05, slideTo: 480 });
  }

  playWaterSplash() {
    this.tone(540, 0.06, { type: "sine", gain: 0.055, slideTo: 820 });
    this.tone(720, 0.09, { type: "sine", gain: 0.04, delay: 0.045, slideTo: 420 });
  }
}

export const dinoAudio = new DinoAudioEngine();
