import { symbols } from './math';

export const path = import.meta.env.BASE_URL + 'assets/rip-city/';
export const images = symbols.map((s) => path + s + '.png');
export const stretched = path + 'wild-cat-stretched.png';
