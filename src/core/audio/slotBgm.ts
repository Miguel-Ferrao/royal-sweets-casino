import type { BgmTrackId } from './audioManager';

/** Base-game track the lobby starts when a slot opens. Free Spins tracks stay in each slot view. */
export const SLOT_BGM: Readonly<Record<string, BgmTrackId>> = Object.freeze({
  'sweet-bonanza-2500': 'sweet-bonanza',
  'sugar-rush-1000': 'sugar-rush',
  '5-lions-megaways': 'five-lions',
  'le-bandit': 'le-bandit',
  'zeus-vs-hades': 'zeus-olympus',
  'power-of-merlin-megaways': 'merlin',
  // RIP City only switches to its Free Spins track; its base music comes from here.
  'rip-city': 'le-bandit',
  'hand-of-anubis': 'zeus-hades',
  'ferrao-canyon': 'le-bandit',
  'ferrao-forge': 'merlin',
  'sticky-diamonds': 'merlin',
  'dust-and-lead': 'zeus-hades',
});

/** Track for a slot, or null so the lobby starts no music for a slot without an entry. */
export function bgmTrackForGame(gameId: string): BgmTrackId | null {
  return Object.hasOwn(SLOT_BGM, gameId) ? SLOT_BGM[gameId] : null;
}
