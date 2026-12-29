import { audioManager } from '../../core/audio/audioManager';

// Efeitos sintetizados em Web Audio. Não há ficheiros: cada som é criado no
// momento e respeita o silêncio e os volumes globais do casino.
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function level() {
  const s = audioManager.getSettings();
  return s.muted ? 0 : s.masterVolume * s.sfxVolume;
}

function audio() {
  if (level() <= 0) return null;
  const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function out(ctx: AudioContext, volume: number, at: number, length: number) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * level()), at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx.destination);
  return gain;
}

function tone(type: OscillatorType, freq: number, volume: number, length: number, delay = 0, slide?: number) {
  const ctx = audio();
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, at + length);
  osc.connect(out(ctx, volume, at, length));
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function hiss(volume: number, length: number, filter: BiquadFilterType, freq: number, delay = 0, q = 0.8) {
  const ctx = audio();
  if (!ctx) return;
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = filter;
  band.frequency.setValueAtTime(freq, at);
  band.Q.value = q;
  src.connect(band).connect(out(ctx, volume, at, length));
  src.start(at, Math.random() * 0.5);
  src.stop(at + length + 0.02);
}

export const stickySound = {
  /** Arranque: alavanca e engrenagem dos cinco rolos. */
  spin() {
    hiss(0.18, 0.16, 'bandpass', 1800);
    tone('square', 140, 0.05, 0.09);
  },
  /** Batente mecânico de cada rolo, ligeiramente mais grave da esquerda para a direita. */
  reel(col: number) {
    tone('triangle', 210 - col * 14, 0.22, 0.07);
    hiss(0.12, 0.05, 'highpass', 3200);
  },
  /** Faísca e trovão de um Raio; o tom sobe com cada Raio visível. */
  scatter(count: number) {
    hiss(0.32, 0.28, 'bandpass', 2600 + count * 500, 0, 3);
    hiss(0.36, 0.9, 'lowpass', 160, 0.05);
    tone('sawtooth', 70, 0.12, 0.7, 0.04, 40);
  },
  /** Zumbido elétrico de antecipação nos rolos que faltam. */
  anticipation(length = 0.8) {
    tone('sawtooth', 110, 0.07, length, 0, 220);
    hiss(0.08, length, 'bandpass', 4200, 0, 6);
  },
  /** Acorde cristalino ao fixar um Diamante. */
  sticky(index = 0) {
    const root = 1046.5 * 2 ** ((index % 3) * 2 / 12);
    [1, 1.25, 1.5, 2].forEach((ratio, i) => tone('sine', root * ratio, 0.11, 0.9 - i * 0.12, i * 0.035));
    tone('triangle', root * 4, 0.04, 0.35, 0.02);
  },
  /** Linha vencedora destacada. */
  line(step: number) {
    tone('triangle', 660 * 2 ** (Math.min(step, 9) / 12), 0.12, 0.22);
  },
  /** Contagem de prémio. */
  tick() {
    tone('square', 1760, 0.035, 0.03);
  },
  /** Bips alternados da Escada de Risco. */
  ladder(high: boolean) {
    tone('square', high ? 988 : 659, 0.09, 0.1);
  },
  ladderWin() {
    [784, 988, 1319].forEach((f, i) => tone('square', f, 0.1, 0.12, i * 0.07));
  },
  ladderLose() {
    tone('square', 330, 0.1, 0.32, 0, 165);
  },
  card() {
    hiss(0.22, 0.09, 'highpass', 2400);
    tone('triangle', 520, 0.05, 0.06, 0.04);
  },
  collect() {
    [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, 0.11, 0.2, i * 0.06));
  },
  /** Fanfarra das Rodadas Grátis e do Mystery Retrigger. */
  fanfare(mystery = false) {
    const notes = mystery ? [392, 523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      tone('sawtooth', f, 0.07, 0.4, i * 0.11);
      tone('sine', f * 2, 0.06, 0.5, i * 0.11);
    });
    if (mystery) hiss(0.3, 1.2, 'lowpass', 140, 0.1);
  },
};
