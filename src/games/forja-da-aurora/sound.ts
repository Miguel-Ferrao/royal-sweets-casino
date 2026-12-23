import { Howler } from 'howler';
import { audioManager } from '../../core/audio/audioManager';

export class Sound {
  private bus?: GainNode;
  private ctx?: AudioContext;
  start() {
    const ctx = Howler.ctx;
    if (!ctx || !Howler.masterGain) return;
    if (ctx.state === 'suspended') void ctx.resume();
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.connect(Howler.masterGain);
  }
  dispose() {
    this.bus?.disconnect();
  }
  play(kind: 'stop' | 'strike' | 'rune' | 'tease' | 'cascade' | 'tick' | 'bonus', n = 0) {
    const { muted, sfxVolume } = audioManager.getSettings();
    const ctx = this.ctx;
    const bus = this.bus;
    if (muted || !ctx || !bus || ctx.state !== 'running') return;
    const tone = (from: number, to: number, length: number, volume: number, delay = 0) => {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = from < 180 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, start + length);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume * sfxVolume, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain).connect(bus);
      osc.start(start);
      osc.stop(start + length);
    };
    if (kind === 'stop') {
      tone(162, 46, 0.23, 0.55);
      tone(640, 175, 0.07, 0.12);
    } else if (kind === 'tick') tone(1200, 445, 0.047, 0.16);
    else if (kind === 'strike' || kind === 'tease') {
      const rising = kind === 'tease';
      for (let i = 0; i < 12; i++)
        tone(rising ? 45 + i : 174 - i * 8, rising ? 152 + i * 3 : 29, 0.65, 0.16, i * 0.035);
      if (!rising) tone(1800, 60, 0.32, 0.25);
    } else {
      const note = 293.66 * 2 ** ((kind === 'rune' ? 3 * n : n % 12) / 12);
      tone(note, note, 0.8, 0.24);
      tone(note * 2.01, note * 2, 0.5, 0.08);
      tone(note * 3.15, note * 3, 0.25, 0.07);
      if (kind === 'bonus')
        [1.5, 2, 2.5, 3].forEach((k, i) => tone(note * k, note * k, 1, 0.17, 0.1 + i * 0.14));
    }
  }
}
