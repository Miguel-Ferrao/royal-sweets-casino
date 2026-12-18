import aceUrl from './ace.webp';
import alleyBgUrl from './alley-bg.webp';
import baguettesUrl from './baguettes.webp';
import beerUrl from './beer.webp';
import cabinetFrameUrl from './cabinet-frame.webp';
import cheeseUrl from './cheese.webp';
import cloverUrl from './clover.webp';
import coinBronzeUrl from './coin_bronze.webp';
import coinGoldUrl from './coin_gold.webp';
import coinSilverUrl from './coin_silver.webp';
import jackUrl from './jack.webp';
import kingUrl from './king.webp';
import mascotUrl from './mascot.webp';
import potUrl from './pot.webp';
import queenUrl from './queen.webp';
import rainbowUrl from './rainbow.webp';
import scatterUrl from './scatter.webp';
import tenUrl from './ten.webp';
import tophatUrl from './tophat.webp';
import trapUrl from './trap.webp';
import wildUrl from './wild.webp';
import type { LeBanditRevealId, LeBanditSymbolId } from '../config/symbols';

export const LE_BANDIT_SPRITE_URLS: Record<LeBanditSymbolId, string> = {
  tophat: tophatUrl,
  baguettes: baguettesUrl,
  beer: beerUrl,
  cheese: cheeseUrl,
  trap: trapUrl,
  ace: aceUrl,
  king: kingUrl,
  queen: queenUrl,
  jack: jackUrl,
  ten: tenUrl,
  wild: wildUrl,
  scatter: scatterUrl,
  rainbow: rainbowUrl,
};

export const LE_BANDIT_REVEAL_URLS: Record<LeBanditRevealId, string> = {
  coin_bronze: coinBronzeUrl,
  coin_silver: coinSilverUrl,
  coin_gold: coinGoldUrl,
  clover: cloverUrl,
  pot: potUrl,
};

export { alleyBgUrl, cabinetFrameUrl, mascotUrl };
