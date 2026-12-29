import base from './card-base.webp';
import back from './card-back.webp';
import spades from './card-a-spades.webp';
import hearts from './card-a-hearts.webp';
import diamonds from './card-a-diamonds.webp';
import clubs from './card-a-clubs.webp';
import jackBlack from './card-j-black.webp';
import jackRed from './card-j-red.webp';
import queenBlack from './card-q-black.webp';
import queenRed from './card-q-red.webp';
import kingBlack from './card-k-black.webp';
import kingRed from './card-k-red.webp';
import lounge from './bg-lounge.webp';

export const aces = [spades, hearts, diamonds, clubs];
export const court = [[jackBlack, jackRed], [queenBlack, queenRed], [kingBlack, kingRed]];
export const artwork = [back, base, lounge, ...aces, ...court.flat()];
export { base };
