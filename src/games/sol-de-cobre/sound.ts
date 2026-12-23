import { audioManager } from '../../core/audio/audioManager';

export class CopperSound {
  private ctx?: AudioContext;
  private gain?: GainNode;
  private music?: GainNode;
  private interval?: number;
  private bar = 0;
  private update = () => {
    const s = audioManager.getSettings();
    if (this.music)
      this.music.gain.value = s.muted || !s.musicEnabled ? 0 : s.masterVolume * s.musicVolume;
    if (this.gain) this.gain.gain.value = s.muted ? 0 : s.masterVolume * s.sfxVolume;
  };
  private unsubscribe = audioManager.subscribe(this.update);
  unlock() {
    if (!window.AudioContext) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.gain = this.ctx.createGain();
        this.gain.connect(this.ctx.destination);
        this.music = this.ctx.createGain();
        this.music.connect(this.ctx.destination);
        this.update();
        this.interval = window.setInterval(() => this.strum(), 2800);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = undefined;
    }
  }
  close() {
    clearInterval(this.interval);
    this.unsubscribe();
    void this.ctx?.close().catch(() => {});
  }
  // Sparse finger-picked bass and double stops. No loop or track survives exit.
  private strum() {
    if (document.hidden || !this.music?.gain.value) return;
    const base = [110, 110, 98, 82.41, 110, 130.81, 98, 82.41][this.bar++ % 8];
    for (const [ratio, delay] of [
      [1, 0],
      [3, 0.36],
      [4, 0.72],
      [2, 1.4],
      [3, 1.76],
      [6, 2.12],
    ]) {
      const hz = ratio * base;
      this.note(hz * 1.012, hz, 1.38, 0.26, delay, this.music);
      this.note(hz * 2.01, hz * 2, 0.35, 0.09, delay, this.music);
    }
  }
  private note(
    hz: number,
    end: number,
    duration: number,
    volume: number,
    delay = 0,
    bus = this.gain
  ) {
    const c = this.ctx;
    if (!c || !bus || c.state !== 'running') return;
    const start = c.currentTime + delay;
    const amp = c.createGain(),
      osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(end, start + duration);
    amp.gain.setValueAtTime(volume, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(bus);
    osc.start(start);
    osc.stop(start + duration);
  }
  stop(i: number) {
    this.note(230 + i * 18, 58, 0.14, 0.6);
    this.note(1400, 720, 0.055, 0.33, 0.028);
  }
  bell(i = 0) {
    const hz = 440 * 2 ** (i / 12);
    this.note(hz * 1.05, hz, 0.65, 0.43);
    this.note(hz * 2.7, hz * 2.65, 0.25, 0.16);
  }
  strike() {
    this.note(180, 38, 0.55, 0.9);
    for (let i = 0; i < 12; i++) this.note(1817 + i * 249, 96 + i * 28, 0.14, 0.15, i * 0.003);
    this.bell(7);
  }
  chord() {
    [0, 3, 7, 12].forEach((n, i) =>
      this.note(220 * 2 ** (n / 12), 217 * 2 ** (n / 12), 1, 0.44, i * 0.105)
    );
  }
}
