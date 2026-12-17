import candylandBgUrl from './candyland-bg.webp';
import appleUrl from './sprites/apple.webp';
import bananaUrl from './sprites/banana.webp';
import blueCandyUrl from './sprites/blue_candy.webp';
import grapesUrl from './sprites/grapes.webp';
import greenCandyUrl from './sprites/green_candy.webp';
import multiplierBombUrl from './sprites/multiplier_bomb.webp';
import plumUrl from './sprites/plum.webp';
import purpleCandyUrl from './sprites/purple_candy.webp';
import redHeartUrl from './sprites/red_heart.webp';
import scatterUrl from './sprites/scatter.webp';
import watermelonUrl from './sprites/watermelon.webp';
import symbolsAtlasJson from './symbols-atlas.json';
import symbolsAtlasUrl from './symbols-atlas.webp';

export { candylandBgUrl, symbolsAtlasJson, symbolsAtlasUrl };

export const SYMBOL_SPRITE_URLS = {
  banana: bananaUrl,
  grapes: grapesUrl,
  watermelon: watermelonUrl,
  plum: plumUrl,
  apple: appleUrl,
  blue_candy: blueCandyUrl,
  green_candy: greenCandyUrl,
  purple_candy: purpleCandyUrl,
  red_heart: redHeartUrl,
  scatter: scatterUrl,
  multiplier_bomb: multiplierBombUrl,
} as const;
