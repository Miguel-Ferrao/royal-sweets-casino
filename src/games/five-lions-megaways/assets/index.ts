import aceUrl from './ace.webp';
import cabinetFrameUrl from './cabinet-frame.webp';
import dragonUrl from './dragon.webp';
import frogUrl from './frog.webp';
import imperialTempleBgUrl from './imperial-temple-bg.webp';
import jackUrl from './jack.webp';
import kingUrl from './king.webp';
import koiUrl from './koi.webp';
import lanternUrl from './lantern.webp';
import phoenixUrl from './phoenix.webp';
import queenUrl from './queen.webp';
import scatterUrl from './scatter.webp';
import tenUrl from './ten.webp';
import turtleUrl from './turtle.webp';
import wildUrl from './wild.webp';
import type { FiveLionsSymbolId } from '../config/symbols';

export const FIVE_LIONS_SPRITE_URLS: Record<FiveLionsSymbolId, string> = {
  dragon: dragonUrl,
  phoenix: phoenixUrl,
  frog: frogUrl,
  koi: koiUrl,
  turtle: turtleUrl,
  ace: aceUrl,
  king: kingUrl,
  queen: queenUrl,
  jack: jackUrl,
  ten: tenUrl,
  wild: wildUrl,
  scatter: scatterUrl,
};

export { cabinetFrameUrl, imperialTempleBgUrl, lanternUrl };
