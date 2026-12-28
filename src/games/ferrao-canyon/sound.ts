import { audioManager } from '../../core/audio/audioManager';
import type { Frame } from './motion';

export function canyonSound(frame: Frame) {
  switch (frame.phase) {
    case 'drop': audioManager.play('spin_start'); break;
    case 'win': audioManager.playCascade(frame.cascade ?? 0); break;
    case 'burst':
      audioManager.play('bomb_explode', { rate: 1 + Math.min(6, frame.cascade ?? 0) * .05, volumeScale: .65 });
      if (frame.impact) audioManager.playSpotCharge(frame.multiplier);
      break;
    case 'collect': audioManager.play('free_spins_trigger'); break;
    case 'apply': audioManager.playSpotCharge(frame.multiplier); break;
    case 'fall': audioManager.playDrop(); break;
    case 'scatter': audioManager.play('free_spins_trigger'); break;
  }
}
