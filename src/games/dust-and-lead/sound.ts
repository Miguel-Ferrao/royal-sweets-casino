import { audioManager } from '../../core/audio/audioManager';
import type { BonusModeId } from '../wanted-dead-or-a-wild/config/symbols';

/**
 * Efeitos sonoros Western sintetizados em Web Audio API para a Dust & Lead.
 * Respeita integralmente o estado global de mute e os volumes do audioManager.
 * Nunca instancia AudioContext quando silenciado ou em ambientes sem Web Audio.
 */
let context: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function sfxGainLevel(): number {
  const s = audioManager.getSettings();
  return s.muted ? 0 : s.masterVolume * s.sfxVolume;
}

function getAudioContext(): AudioContext | null {
  if (sfxGainLevel() <= 0) return null;
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function env(ctx: AudioContext, volume: number, at: number, duration: number, attack = 0.005): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * sfxGainLevel()), at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  gain.connect(ctx.destination);
  return gain;
}

function tone(
  type: OscillatorType,
  freq: number,
  volume: number,
  duration: number,
  delay = 0,
  slideTo?: number,
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + duration);
  }
  osc.connect(env(ctx, volume, at, duration));
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

function noiseBurst(
  volume: number,
  duration: number,
  filterType: BiquadFilterType,
  freq: number,
  delay = 0,
  q = 1.0,
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuffer.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, at);
  filter.Q.value = q;
  src.connect(filter).connect(env(ctx, volume, at, duration, 0.003));
  src.start(at, Math.random() * 0.4);
  src.stop(at + duration + 0.02);
}

export const dustSound = {
  /** Arranque mecânico pesado: ferrolho de ferro + tambor dos rolos. */
  spin() {
    noiseBurst(0.2, 0.14, 'bandpass', 950, 0, 1.4);
    tone('sawtooth', 98, 0.09, 0.12, 0, 62);
    tone('square', 220, 0.04, 0.04, 0.02, 160);
  },

  /** Paragem pesada de cada rolo em ferro e madeira (mais grave para a direita). */
  reel(col: number) {
    const base = 155 - col * 11;
    tone('triangle', base, 0.24, 0.08, 0, base * 0.55);
    noiseBurst(0.14, 0.045, 'bandpass', 1700 - col * 120, 0, 1.5);
  },

  /** Queda de Scatter bónus: toque metálico de espora + tensão grave Western. */
  scatter(count: number) {
    const step = Math.min(Math.max(count, 1), 5);
    const pitch = 392 * 2 ** ((step - 1) * 2 / 12);
    tone('triangle', pitch, 0.18, 0.34, 0);
    tone('sine', pitch * 1.5, 0.12, 0.42, 0.04);
    noiseBurst(0.18, 0.18, 'bandpass', 2400 + step * 350, 0, 3.2);
    tone('sawtooth', 78, 0.08, 0.36, 0.03, 52);
  },

  /** Antecipação Western quando faltam rolos para o 3.º scatter. */
  anticipation(seconds = 0.75) {
    tone('sawtooth', 88, 0.075, seconds, 0, 152);
    noiseBurst(0.09, seconds, 'bandpass', 1400, 0, 4.5);
  },

  /** Engatilhar metálico duplo do revólver quando o símbolo VS aterra. */
  vsCock() {
    noiseBurst(0.22, 0.03, 'highpass', 3600, 0, 2);
    tone('square', 920, 0.07, 0.028, 0, 620);
    noiseBurst(0.25, 0.035, 'highpass', 4200, 0.075, 2.2);
    tone('square', 1180, 0.08, 0.03, 0.075, 780);
  },

  /** Expansão vertical 1×5 do rolo DuelReels™. */
  vsExpand() {
    tone('sawtooth', 110, 0.11, 0.32, 0, 290);
    noiseBurst(0.22, 0.28, 'bandpass', 1200, 0.02, 1.8);
  },

  /** Disparo seco de revólver no duelo VS com ricochete metálico. */
  duelShot() {
    noiseBurst(0.46, 0.08, 'lowpass', 2800, 0, 0.7);
    noiseBurst(0.32, 0.38, 'bandpass', 720, 0.02, 0.9);
    tone('sawtooth', 190, 0.22, 0.16, 0, 42);
    // Ricochete subtil metálico
    tone('sine', 1680, 0.09, 0.22, 0.055, 620);
  },

  /** Fixação do multiplicador vencedor no DuelReel. */
  duelLock() {
    [293.66, 369.99, 440, 587.33].forEach((freq, i) => {
      tone('triangle', freq, 0.11, 0.36, i * 0.03);
    });
  },

  /** Travão de ferro ao fixar um Wild Sticky (Iron Rail Robbery). */
  stickyWild(index = 0) {
    const f = 520 * 2 ** ((index % 4) * 2 / 12);
    noiseBurst(0.18, 0.06, 'bandpass', 2800, 0, 2.5);
    tone('triangle', f, 0.14, 0.22, 0.01, f * 0.92);
    tone('sine', f * 2, 0.07, 0.26, 0.02);
  },

  /** Acerto de Wild ou Multiplicador na Fase 1 do Dead Man's Hand (reinicia 3 vidas). */
  collectHit(kind: 'wild' | 'multiplier') {
    if (kind === 'multiplier') {
      [440, 554.37, 659.25].forEach((f, i) => tone('triangle', f, 0.13, 0.28, i * 0.035));
      noiseBurst(0.16, 0.09, 'highpass', 3200, 0, 2);
    } else {
      tone('triangle', 330, 0.15, 0.2, 0, 495);
      noiseBurst(0.14, 0.07, 'bandpass', 2200, 0.01, 2.2);
    }
  },

  /** Respin vazio (células mortas) na Fase 1 do Dead Man's Hand. */
  collectDead() {
    tone('triangle', 105, 0.14, 0.13, 0, 70);
    noiseBurst(0.1, 0.09, 'lowpass', 480, 0, 1);
  },

  /** Destaque de linha vencedora com dedilhar Western ascendente. */
  lineWin(step: number) {
    const scale = [293.66, 329.63, 349.23, 440, 493.88, 587.33, 659.25, 783.99];
    const f = scale[Math.min(Math.max(step, 0), scale.length - 1)];
    tone('triangle', f, 0.14, 0.24, 0);
    tone('sawtooth', f * 0.5, 0.05, 0.18, 0.01);
  },

  /** Tick rápido do contador de prémios em euros. */
  tick() {
    tone('square', 1420, 0.03, 0.025);
  },

  /** Fanfarra dramática Western para entrada ou transição de bónus. */
  bonusIntro(mode: BonusModeId) {
    const notes =
      mode === 'dead'
        ? [220, 261.63, 311.13, 329.63, 440]
        : mode === 'duel'
          ? [293.66, 349.23, 440, 523.25, 587.33]
          : [246.94, 293.66, 369.99, 440];
    notes.forEach((f, i) => {
      tone('sawtooth', f, 0.08, 0.48, i * 0.095);
      tone('triangle', f * 2, 0.06, 0.42, i * 0.095 + 0.02);
    });
    noiseBurst(0.2, 0.45, 'lowpass', 240, 0.05);
  },

  /** Acorde final ao recolher o prémio do bónus. */
  collect() {
    [293.66, 369.99, 440, 587.33, 739.99].forEach((f, i) => {
      tone('triangle', f, 0.12, 0.34, i * 0.055);
    });
  },
};
