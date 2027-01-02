import type { BonusModeId, SymbolId } from '../wanted-dead-or-a-wild/config/symbols';
import coverArt from './assets/cover/cover.webp';
import bgBase from './assets/backgrounds/bg-base.webp';
import bgTrain from './assets/backgrounds/bg-bonus-iron-rail-robbery.webp';
import bgDuel from './assets/backgrounds/bg-bonus-high-noon-duel.webp';
import bgDead from './assets/backgrounds/bg-bonus-dead-mans-hand.webp';
import duelReelExpanded from './assets/reels/duel-reel-vs-expanded.webp';

import sym10 from './assets/symbols/10.webp';
import symJ from './assets/symbols/j.webp';
import symQ from './assets/symbols/q.webp';
import symK from './assets/symbols/k.webp';
import symA from './assets/symbols/a.webp';
import symSkull from './assets/symbols/skull.webp';
import symOutlaw from './assets/symbols/outlaw.webp';
import symMoneyBag from './assets/symbols/money-bag.webp';
import symWhiskey from './assets/symbols/whiskey.webp';
import symRevolver from './assets/symbols/revolver.webp';
import symWild from './assets/symbols/wild.webp';
import symVs from './assets/symbols/vs.webp';
import symBonusTrain from './assets/symbols/bonus-train.webp';
import symBonusDuel from './assets/symbols/bonus-duel.webp';
import symBonusDead from './assets/symbols/bonus-dead.webp';

import winBig from './assets/wins/win-big.webp';
import winMega from './assets/wins/win-mega.webp';
import winEpic from './assets/wins/win-epic.webp';
import winMax from './assets/wins/win-max.webp';

export const COVER_ART = coverArt;
export const DUEL_REEL_ART = duelReelExpanded;

export const BG_ART: Readonly<Record<'base' | BonusModeId, string>> = {
  base: bgBase,
  train: bgTrain,
  duel: bgDuel,
  dead: bgDead,
};

export const SYMBOL_ART: Readonly<Record<SymbolId, string>> = {
  '10': sym10,
  J: symJ,
  Q: symQ,
  K: symK,
  A: symA,
  skull: symSkull,
  outlaw: symOutlaw,
  moneyBag: symMoneyBag,
  whiskey: symWhiskey,
  revolver: symRevolver,
  wild: symWild,
  vs: symVs,
  bonusTrain: symBonusTrain,
  bonusDuel: symBonusDuel,
  bonusDead: symBonusDead,
};

export const WIN_BANNER_ART = {
  big: winBig,
  mega: winMega,
  epic: winEpic,
  max: winMax,
} as const;
