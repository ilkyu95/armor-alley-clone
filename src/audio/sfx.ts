import type { GameEventType } from '../world/world';

/**
 * Synthesized sound effects via Web Audio — no audio assets needed.
 * init() must be called from a user gesture (browser autoplay policy).
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  muted = false;

  init(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const len = this.ctx.sampleRate; // 1s of white noise, reused by all effects
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  play(type: GameEventType): void {
    if (!this.ctx || this.muted) return;
    const throttle: Partial<Record<GameEventType, number>> = {
      gun: 0.06,
      explosion: 0.08,
      build: 0.15,
    };
    const minGap = throttle[type] ?? 0.03;
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(type) ?? -1) < minGap) return;
    this.lastPlayed.set(type, now);

    switch (type) {
      case 'gun':
        this.noise(0.05, 2200, 0.12);
        break;
      case 'explosion':
        this.noise(0.45, 500, 0.4, 90);
        this.tone('triangle', 80, 30, 0.4, 0.3);
        break;
      case 'bomb':
        this.tone('sine', 500, 250, 0.15, 0.1); // release whistle blip
        break;
      case 'missile':
        this.tone('sawtooth', 620, 140, 0.4, 0.18);
        this.noise(0.35, 1200, 0.1);
        break;
      case 'pop':
        this.tone('square', 700, 500, 0.08, 0.15);
        break;
      case 'capture':
        this.tone('square', 392, 392, 0.09, 0.12);
        this.tone('square', 523, 523, 0.09, 0.12, 0.1);
        break;
      case 'repair':
        this.tone('square', 523, 523, 0.09, 0.12);
        this.tone('square', 659, 659, 0.09, 0.12, 0.1);
        break;
      case 'build':
        this.tone('square', 880, 880, 0.07, 0.08);
        break;
      case 'win':
        break; // handled via jingle()
    }
  }

  /** Victory/defeat jingle. */
  jingle(won: boolean): void {
    if (!this.ctx || this.muted) return;
    const notes = won ? [523, 659, 784, 1047] : [392, 330, 262, 196];
    notes.forEach((f, i) => this.tone('square', f, f, 0.18, 0.15, i * 0.18));
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    gain: number,
    delay = 0,
  ): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + duration);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noise(duration: number, cutoff: number, gain: number, cutoffEnd?: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);
    if (cutoffEnd) filter.frequency.exponentialRampToValueAtTime(cutoffEnd, t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t0, Math.random() * 0.5, duration + 0.05);
  }
}
