import { audioManager } from '../../core/audio/audioManager';

let context: AudioContext | undefined;
let bus: GainNode | undefined;

export function sound(kind: 'deal' | 'hit' | 'lost' | 'paid', hits = 0) {
  const settings = audioManager.getSettings();
  if (settings.muted || !settings.masterVolume || !settings.sfxVolume || !window.AudioContext) return;
  const ctx = context ??= new AudioContext();
  if (!bus) {
    bus = ctx.createGain();
    bus.connect(ctx.destination);
    const gain = bus.gain;
    audioManager.subscribe(s => { gain.value = s.muted ? 0 : s.masterVolume * s.sfxVolume; });
  }
  const output = bus;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  function note(hz: number, end: number, length: number, volume: number, delay = 0) {
    const t = ctx.currentTime + delay;
    const tone = ctx.createOscillator();
    const env = ctx.createGain();
    tone.frequency.setValueAtTime(hz, t);
    tone.frequency.exponentialRampToValueAtTime(end, t + length);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + .005);
    env.gain.exponentialRampToValueAtTime(.0001, t + length);
    tone.connect(env).connect(output);
    tone.start(t);
    tone.stop(t + length);
  }
  if (kind === 'deal') {
    // A short filtered paper brush, followed by the edge touching the felt.
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .12), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() - .5) * .23 * (1 - i / data.length);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    source.buffer = noise;
    source.connect(filter).connect(output);
    source.start();
    note(660, 130, .055, .085, .12);
  } else if (kind === 'lost') {
    note(146, 48, .32, .22);
    note(185, 64, .2, .08);
  } else if (kind === 'paid') {
    [392, 494, 587, 784].forEach((hz, i) => note(hz, hz, .52, .115, i * .046));
  } else {
    const step = Math.min(14, hits - 1);
    const hz = 330 * 2 ** (Math.floor(step / 7) + [0, 2, 4, 5, 7, 9, 11][step % 7] / 12);
    note(hz, hz, .33, .15);
    note(hz * 2, hz * 2, .25, .04, .035);
  }
}
