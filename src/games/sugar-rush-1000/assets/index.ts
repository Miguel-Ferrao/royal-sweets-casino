import type { SugarRushSymbolId } from '../config/symbols';
import cabinetMetricsDesktop from './cabinet-metrics-desktop.json';
import cabinetMetrics from './cabinet-metrics.json';
import gummyOrangeUrl from './sprites/gummy_orange.webp';
import gummyPurpleUrl from './sprites/gummy_purple.webp';
import gummyRedUrl from './sprites/gummy_red.webp';
import heartOrangeUrl from './sprites/heart_orange.webp';
import jellyPinkUrl from './sprites/jelly_pink.webp';
import roundPinkUrl from './sprites/round_pink.webp';
import scatterUrl from './sprites/scatter.webp';
import starGreenUrl from './sprites/star_green.webp';
import sugarFactoryBgUrl from './sugar-factory-bg.webp';
import sugarFactoryFsBgUrl from './sugar-factory-fs-bg.webp';
import sugarMachineCabinetDesktopUrl from './sugar-machine-cabinet-desktop.webp';
import sugarMachineCabinetUrl from './sugar-machine-cabinet.webp';
import sugarMachineCanopyMobileUrl from './sugar-machine-canopy-mobile.webp';
import sugarRushLogoUrl from './sugar-rush-logo.webp';
import symbolsAtlasData from './symbols-atlas.json';
import symbolsAtlasUrl from './symbols-atlas.webp';

export const SUGAR_RUSH_BG_URL = sugarFactoryBgUrl;
export const SUGAR_RUSH_FS_BG_URL = sugarFactoryFsBgUrl;
export const SUGAR_RUSH_CABINET_URL = sugarMachineCabinetUrl;
export const SUGAR_RUSH_DESKTOP_CABINET_URL = sugarMachineCabinetDesktopUrl;
export const SUGAR_RUSH_MOBILE_CANOPY_URL = sugarMachineCanopyMobileUrl;
export const SUGAR_RUSH_CABINET_METRICS = cabinetMetrics;
export const SUGAR_RUSH_DESKTOP_CABINET_METRICS = cabinetMetricsDesktop;
export const SUGAR_RUSH_LOGO_URL = sugarRushLogoUrl;
export const SUGAR_RUSH_ATLAS_URL = symbolsAtlasUrl;
export const SUGAR_RUSH_ATLAS_DATA = symbolsAtlasData;

export const SUGAR_RUSH_SPRITE_URLS: Record<SugarRushSymbolId, string> = {
  gummy_orange: gummyOrangeUrl,
  gummy_purple: gummyPurpleUrl,
  gummy_red: gummyRedUrl,
  star_green: starGreenUrl,
  jelly_pink: jellyPinkUrl,
  heart_orange: heartOrangeUrl,
  round_pink: roundPinkUrl,
  scatter: scatterUrl,
};
