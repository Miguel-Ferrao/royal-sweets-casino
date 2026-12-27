import { useState } from 'react';
import { preload } from 'react-dom';
import type { WinCelebrationModalProps } from './WinCelebrationModal';
import type { WinCelebrationTier } from './winCelebrationConfig';

type Emblems = Record<'big' | 'mega' | 'super' | 'epic' | 'freeSpins', string>;
type Prize = Pick<WinCelebrationModalProps, 'amount' | 'multiplier' | 'kind' | 'tierOverride'
  | 'titleOverride' | 'metaLine' | 'emblemSrc' | 'emblemAlt' | 'bannerSrc' | 'onClose'>;

// Canyon and Forge use their own presentation thresholds. Compare cents to
// avoid losing an exact threshold when subtracting the previous spin's total.
export function ferraoTier(amount: number, bet: number, cap = false): WinCelebrationTier {
  if (cap) return 'max_win';
  const win = Math.round(amount * 100);
  const stake = Math.round(bet * 100);
  if (stake <= 0 || !Number.isFinite(win)) return 'summary';
  if (win >= 100 * stake) return 'legendary';
  if (win >= 50 * stake) return 'super';
  if (win >= 25 * stake) return 'mega';
  return win >= 10 * stake ? 'big' : 'summary';
}

export function ferraoPrize(art: Emblems, amount: number, bet: number, spins = 0, cap = false) {
  const tier = ferraoTier(amount, bet, cap);
  if (tier === 'summary' && !spins) return null;
  const epic = tier === 'legendary' || tier === 'max_win';
  return {
    amount,
    multiplier: amount / bet,
    kind: spins || cap ? 'bonus_summary' : 'celebration',
    tierOverride: tier,
    emblemSrc: epic ? art.epic : tier === 'summary' ? art.freeSpins : art[tier],
    emblemAlt: tier === 'summary' ? 'Jogadas grátis' : '',
    bannerSrc: spins && tier !== 'summary' ? art.freeSpins : undefined,
    titleOverride: tier === 'legendary' ? 'Ganho Épico' : undefined,
    metaLine: spins ? `Total da ronda · ${spins} jogadas grátis` : undefined,
  } satisfies Omit<Prize, 'onClose'>;
}

export function useFerraoPrize(art: Emblems, bet: number) {
  const [prize, setPrize] = useState<Prize | null>(null);
  // Start loading on slot entry, before the first (possibly turbo) award.
  for (const href of Object.values(art)) preload(href, { as: 'image', fetchPriority: 'low' });

  // Playback waits here; closing a spin's panel never settles the round.
  function celebrate(amount: number, spins = 0, cap = false) {
    const panel = ferraoPrize(art, amount, bet, spins, cap);
    if (!panel) return;
    return new Promise<void>(resume => {
      setPrize({ ...panel, onClose: () => { setPrize(null); resume(); } });
    });
  }

  return { prize, celebrate };
}
