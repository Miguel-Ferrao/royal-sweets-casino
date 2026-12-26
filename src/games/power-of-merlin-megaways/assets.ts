import bgChamberUrl from './assets/bg-chamber.webp';
import bgStormUrl from './assets/bg-storm.webp';
import cabinetFrameUrl from './assets/cabinet-frame.webp';
import merlinCharUrl from './assets/merlin-char.webp';
import aceUrl from './assets/symbols/ace.webp';
import jackUrl from './assets/symbols/jack.webp';
import kingUrl from './assets/symbols/king.webp';
import lightningUrl from './assets/symbols/lightning.webp';
import merlinUrl from './assets/symbols/merlin.webp';
import nineUrl from './assets/symbols/nine.webp';
import owlUrl from './assets/symbols/owl.webp';
import potionUrl from './assets/symbols/potion.webp';
import queenUrl from './assets/symbols/queen.webp';
import scatterUrl from './assets/symbols/scatter.webp';
import staffUrl from './assets/symbols/staff.webp';
import tenUrl from './assets/symbols/ten.webp';
import wildUrl from './assets/symbols/wild.webp';
import type { MerlinSymbolId } from './symbols';

export const MERLIN_SPRITE_URLS: Record<MerlinSymbolId, string> = {
  merlin: merlinUrl,
  owl: owlUrl,
  staff: staffUrl,
  potion: potionUrl,
  ace: aceUrl,
  king: kingUrl,
  queen: queenUrl,
  jack: jackUrl,
  ten: tenUrl,
  nine: nineUrl,
  wild: wildUrl,
  scatter: scatterUrl,
  lightning: lightningUrl,
};

export const MERLIN_STAGE_ASSETS = {
  bgChamberUrl,
  bgStormUrl,
  cabinetFrameUrl,
  merlinCharUrl,
};
