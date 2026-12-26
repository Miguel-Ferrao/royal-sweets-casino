import ankhImg from './assets/ankh.webp';
import anubisMultImg from './assets/anubis_mult.webp';
import anubisSkullImg from './assets/anubis_skull.webp';
import bgBaseImg from './assets/bg-base.webp';
import bgJudgmentImg from './assets/bg-judgment.webp';
import bgUnderworldImg from './assets/bg-underworld.webp';
import blueOrbImg from './assets/blue_orb.webp';
import cobraImg from './assets/cobra.webp';
import crusherImg from './assets/crusher.webp';
import epicAnubisMultImg from './assets/epic_anubis_mult.webp';
import epicAnubisSkullImg from './assets/epic_anubis_skull.webp';
import epicSkullImg from './assets/epic_skull.webp';
import eyeOfRaImg from './assets/eye_of_ra.webp';
import greenOrbImg from './assets/green_orb.webp';
import iceImg from './assets/ice.webp';
import pharaohImg from './assets/pharaoh.webp';
import redOrbImg from './assets/red_orb.webp';
import scarabImg from './assets/scarab.webp';
import scatterImg from './assets/scatter.webp';
import skullImg from './assets/skull.webp';
import type { JudgmentBlockKind, SymbolId } from './config/symbols';

export type StageTheme = 'base' | 'underworld' | 'judgment';

export const BG_ASSETS: Readonly<Record<StageTheme, string>> = {
  base: bgBaseImg,
  underworld: bgUnderworldImg,
  judgment: bgJudgmentImg,
};

/** Studio WebP art for high symbols, scatter, orbs, and Underworld Anubis multiplier. */
export const SYMBOL_ART: Readonly<Partial<Record<SymbolId, string>>> = {
  scarab: scarabImg,
  eye_of_ra: eyeOfRaImg,
  ankh: ankhImg,
  cobra: cobraImg,
  pharaoh: pharaohImg,
  scatter: scatterImg,
  red_orb: redOrbImg,
  blue_orb: blueOrbImg,
  green_orb: greenOrbImg,
  anubis_mult: anubisMultImg,
  epic_anubis_mult: epicAnubisMultImg,
};

/** Studio WebP art for Judgment bonus blocks (excluding blank). */
export const JUDGMENT_BLOCK_ART: Readonly<Partial<Record<JudgmentBlockKind, string>>> = {
  skull: skullImg,
  epic_skull: epicSkullImg,
  anubis_skull: anubisSkullImg,
  epic_anubis_skull: epicAnubisSkullImg,
  ice: iceImg,
  crusher: crusherImg,
};

export const ALL_ANUBIS_ASSET_URLS: readonly string[] = [
  ...Object.values(BG_ASSETS),
  ...Object.values(SYMBOL_ART).filter((u): u is string => Boolean(u)),
  ...Object.values(JUDGMENT_BLOCK_ART).filter((u): u is string => Boolean(u)),
];
