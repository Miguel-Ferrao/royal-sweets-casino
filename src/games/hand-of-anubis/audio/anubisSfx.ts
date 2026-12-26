import { audioManager } from '../../../core/audio/audioManager';

/**
 * Procedural dark-fantasy Web Audio SFX synthesizer for Hand of Anubis.
 * Strictly respects the global `audioManager` mute, masterVolume, and sfxVolume settings.
 */
class AnubisSfxEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const settings = audioManager.getSettings();
    if (settings.muted || settings.masterVolume <= 0.001 || settings.sfxVolume <= 0.001) {
      return null;
    }
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private gainScale(): number {
    const s = audioManager.getSettings();
    return s.muted ? 0 : Math.min(1, Math.max(0, s.masterVolume * s.sfxVolume));
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /** Heavy obsidian stone block drop thud with column pitch variation. */
  public stoneDrop(col: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.22;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 92 + col * 7;
    osc.frequency.setValueAtTime(baseFreq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.085);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Rising Phrygian-dark crystalline shatter + chime on cluster pop. */
  public clusterPop(cascadeIndex: number, clusterSize: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * Math.min(0.32, 0.18 + clusterSize * 0.012);
    const now = ctx.currentTime;

    // Dark Egyptian Phrygian scale steps (semitones: 0, 1, 4, 5, 7, 8, 10, 12)
    const phrygian = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
    const semi = phrygian[Math.min(cascadeIndex, phrygian.length - 1)];
    const root = 293.66 * Math.pow(2, semi / 12); // D4 Phrygian

    for (const [idx, ratio] of [1, 1.5, 2].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(root * ratio, now + idx * 0.018);
      osc.frequency.exponentialRampToValueAtTime(root * ratio * 1.03, now + 0.18 + idx * 0.018);

      const peak = vol * (idx === 0 ? 0.65 : idx === 1 ? 0.35 : 0.22);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.018);
      gain.gain.linearRampToValueAtTime(peak, now + 0.012 + idx * 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24 + idx * 0.02);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.018);
      osc.stop(now + 0.28 + idx * 0.02);
    }

    // Subtle obsidian gravel crackle
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 + cascadeIndex * 180, now);
    filter.Q.setValueAtTime(2.2, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.1);
  }

  /** Arcane energy beam sweep for Red / Blue / Green Soul Orbs. */
  public orbBeam(kind: 'red' | 'blue' | 'green'): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.24;
    const now = ctx.currentTime;

    const startHz = kind === 'red' ? 220 : kind === 'blue' ? 360 : 280;
    const endHz = kind === 'red' ? 520 : kind === 'blue' ? 780 : 660;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.18);
    osc2.frequency.setValueAtTime(startHz * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(endHz * 1.5, now + 0.18);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.22);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  /** Deep temple activation chord when a Green Orb unlocks a column +3 FS. */
  public greenOrbActivate(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.28;
    const now = ctx.currentTime;

    for (const [i, hz] of [196, 293.66, 392, 587.33].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, now);
      osc.frequency.setValueAtTime(hz, now + i * 0.03);
      gain.gain.setValueAtTime(0.0001, now + i * 0.03);
      gain.gain.linearRampToValueAtTime(vol * (0.45 / (i + 1) + 0.18), now + 0.04 + i * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45 + i * 0.03);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.03);
      osc.stop(now + 0.5 + i * 0.03);
    }
  }

  /** Metallic chime tick when an Underworld column multiplier increments or multiplies. */
  public columnBoost(multiplied = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * (multiplied ? 0.24 : 0.14);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = multiplied ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(multiplied ? 520 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(multiplied ? 880 : 760, now + 0.09);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (multiplied ? 0.18 : 0.09));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Ominous rising Pharaoh Skull scatter chime. */
  public scatterLand(count: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.28;
    const now = ctx.currentTime;
    const base = 240 + Math.min(4, count) * 65;

    for (const ratio of [1, 1.498, 2.0]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base * ratio, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol * 0.42, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  /** Crystalline glacial lock sound when a Judgment Ice block solidifies. */
  public iceFreeze(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.22;
    const now = ctx.currentTime;

    for (const [i, hz] of [1320, 1760, 2349].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + i * 0.02);
      gain.gain.setValueAtTime(vol * 0.4, now + i * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16 + i * 0.02);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.02);
      osc.stop(now + 0.2 + i * 0.02);
    }
  }

  /** Heavy seismic volcanic basalt slam for Judgment Crusher block. */
  public crusherSlam(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.36;
    const now = ctx.currentTime;

    // Sub-bass impact drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.26);
    subGain.gain.setValueAtTime(vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.34);

    // Volcanic crunch burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.26);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.72, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.3);
  }

  /** Dark arcane modifier hit for Judgment Skull / Anubis Skull. */
  public skullModifier(epic: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * (epic ? 0.3 : 0.2);
    const now = ctx.currentTime;
    const freqs = epic ? [261.6, 392, 523.25, 659.25] : [293.66, 440];
    for (const [i, hz] of freqs.entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = epic ? 'sawtooth' : 'triangle';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(epic ? 2200 : 1400, now);
      osc.frequency.setValueAtTime(hz, now + i * 0.022);
      gain.gain.setValueAtTime(0.0001, now + i * 0.022);
      gain.gain.linearRampToValueAtTime(vol * 0.45, now + 0.02 + i * 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (epic ? 0.36 : 0.18) + i * 0.022);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.022);
      osc.stop(now + 0.4 + i * 0.022);
    }
  }

  /** Dramatic chamber transition chord when entering Underworld or Judgment. */
  public bonusTransition(kind: 'underworld' | 'judgment'): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const vol = this.gainScale() * 0.32;
    const now = ctx.currentTime;
    const chord = kind === 'underworld' ? [110, 164.81, 220, 277.18] : [130.81, 196, 261.63, 311.13];

    for (const [i, hz] of chord.entries()) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, now + i * 0.04);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);
      filter.frequency.exponentialRampToValueAtTime(1900, now + 0.25);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.72);
      gain.gain.setValueAtTime(0.0001, now + i * 0.04);
      gain.gain.linearRampToValueAtTime(vol * 0.35, now + 0.08 + i * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.78);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.04);
      osc.stop(now + 0.8);
    }
  }
}

export const anubisSfx = new AnubisSfxEngine();
