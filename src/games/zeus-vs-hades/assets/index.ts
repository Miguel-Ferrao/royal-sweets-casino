import bgHadesUrl from './bg-hades.webp';
import bgOlympusUrl from './bg-olympus.webp';
import cabinetHadesUrl from './cabinet-hades.webp';
import cabinetMetrics from './cabinet-metrics.json';
import cabinetOlympusUrl from './cabinet-olympus.webp';
import expWildBattleUrl from './exp-wild-battle.webp';
import godHadesUrl from './god-hades.webp';
import godZeusUrl from './god-zeus.webp';
import aceUrl from './sprites/ace.webp';
import cerberusUrl from './sprites/cerberus.webp';
import chaliceHadesUrl from './sprites/chalice_hades.webp';
import chaliceOlympusUrl from './sprites/chalice_olympus.webp';
import eagleUrl from './sprites/eagle.webp';
import expWildHadesUrl from './sprites/exp_wild_hades.webp';
import expWildOlympusUrl from './sprites/exp_wild_olympus.webp';
import hadesUrl from './sprites/hades.webp';
import helmetHadesUrl from './sprites/helmet_hades.webp';
import helmetOlympusUrl from './sprites/helmet_olympus.webp';
import jackUrl from './sprites/jack.webp';
import kingUrl from './sprites/king.webp';
import pegasusUrl from './sprites/pegasus.webp';
import phoenixUrl from './sprites/phoenix.webp';
import queenUrl from './sprites/queen.webp';
import scatterHadesUrl from './sprites/scatter_hades.webp';
import scatterOlympusUrl from './sprites/scatter_olympus.webp';
import tenUrl from './sprites/ten.webp';
import wildHadesUrl from './sprites/wild_hades.webp';
import wildOlympusUrl from './sprites/wild_olympus.webp';
import zeusUrl from './sprites/zeus.webp';
import type { GodMode, ZvhSymbolId } from '../config/symbols';

export const ZVH_BG_URLS: Record<GodMode, string> = {
  olympus: bgOlympusUrl,
  hades: bgHadesUrl,
};

export const ZVH_CABINET_URLS: Record<GodMode, string> = {
  olympus: cabinetOlympusUrl,
  hades: cabinetHadesUrl,
};

export const ZVH_GOD_URLS: Record<GodMode, string> = {
  olympus: godZeusUrl,
  hades: godHadesUrl,
};

export const ZVH_EXP_WILD_BATTLE_URL = expWildBattleUrl;
export const ZVH_CABINET_METRICS = cabinetMetrics;

export const ZVH_SPRITE_URLS: Record<GodMode, Record<ZvhSymbolId, string>> = {
  olympus: {
    god: zeusUrl,
    beast: pegasusUrl,
    bird: eagleUrl,
    helmet: helmetOlympusUrl,
    chalice: chaliceOlympusUrl,
    ace: aceUrl,
    king: kingUrl,
    queen: queenUrl,
    jack: jackUrl,
    ten: tenUrl,
    wild: wildOlympusUrl,
    exp_wild: expWildOlympusUrl,
    scatter: scatterOlympusUrl,
  },
  hades: {
    god: hadesUrl,
    beast: cerberusUrl,
    bird: phoenixUrl,
    helmet: helmetHadesUrl,
    chalice: chaliceHadesUrl,
    ace: aceUrl,
    king: kingUrl,
    queen: queenUrl,
    jack: jackUrl,
    ten: tenUrl,
    wild: wildHadesUrl,
    exp_wild: expWildHadesUrl,
    scatter: scatterHadesUrl,
  },
};
