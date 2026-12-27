import { audioManager } from '../../core/audio/audioManager';
import type { Frame } from './motion';

let context: AudioContext | undefined;
const tones = { drop: 126, win: 440, burst: 660, fall: 196, scatter: 880, rest: 0 };

export function canyonSound(phase: Frame['phase']) {
  const { muted, sfxVolume } = audioManager.getSettings();
  if (!tones[phase] || muted || !sfxVolume || !window.AudioContext) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  const osc = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(tones[phase], now);
  osc.frequency.exponentialRampToValueAtTime(tones[phase] * (phase === 'drop' ? .5 : 1.5), now + .16);
  gain.gain.setValueAtTime(.18 * sfxVolume, now);
  gain.gain.exponentialRampToValueAtTime(.0001, now + .32);
  osc.connect(gain).connect(context.destination);
  const stop = audioManager.subscribe(settings => {
    if (settings.muted) gain.gain.cancelScheduledValues(0).setValueAtTime(0, context!.currentTime);
  });
  osc.onended = stop;
  osc.start();
  osc.stop(now + .33);
}
