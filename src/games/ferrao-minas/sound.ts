import { audioManager } from '../../core/audio/audioManager';

let context: AudioContext | undefined;
let bus: GainNode | undefined;

export function sound(kind: 'gem' | 'mine' | 'paid', found: number, factor: number) {
  const settings = audioManager.getSettings();
  if (settings.muted || !settings.masterVolume || !settings.sfxVolume) return;
  if (kind === 'mine') audioManager.play('bomb_explode', { volumeScale: .68 });
  if (kind === 'paid') audioManager.play('coin_tick');
  if (!window.AudioContext) return;
  const ctx = context ??= new AudioContext();
  if (!bus) {
    bus = ctx.createGain();
    bus.connect(ctx.destination);
    const gain = bus.gain;
    audioManager.subscribe(s => { gain.value = s.muted ? 0 : s.masterVolume * s.sfxVolume; });
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  const output = bus;
  function note(hz: number, volume: number, length: number, delay = 0, end = hz) {
    const start = ctx.currentTime + delay;
    const tone = ctx.createOscillator();
    const env = ctx.createGain();
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(end, start + length);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(volume, start + .006);
    env.gain.exponentialRampToValueAtTime(.0001, start + length);
    tone.connect(env).connect(output);
    tone.start(start);
    tone.stop(start + length);
  }
  if (kind === 'mine') {
    note(168, .46, .34, 0, 35);
    note(640, .12, .12, 0, 90);
  } else if (kind === 'paid') {
    [523.25, 659.25, 784, 1046.5].forEach((hz, i) => note(hz, .18, .4, i * .053));
  } else {
    const step = found - 1;
    const semitones = 12 * Math.floor(step / 7) + [0, 2, 4, 5, 7, 9, 11][step % 7];
    const hz = 220 * 2 ** (semitones / 12);
    note(hz, .23, .37);
    note(hz * 2.01, .076, .23);
    if (factor > 5) note(hz * 3, .045, .32, .03);
  }
}
