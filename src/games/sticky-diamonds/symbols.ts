import type { SymbolId } from './strips';

const art = import.meta.glob<string>('./assets/sym-*.webp', { eager: true, import: 'default' });
export const sprite = (symbol: SymbolId) => art['./assets/sym-' + symbol + '.webp'];
/** Margens simétricas em píxeis, medidas no limite alfa de 50% dos troços retos. */
export const FRAME = {
  width: 1344, height: 756,
  mobileWidth: 960, mobileHeight: 800,
  insetX: 42, insetY: 40,
} as const;
export const NAMES: Record<SymbolId, string> = {
  seven: 'Sete', bell: 'Sino', watermelon: 'Melancia', grapes: 'Uvas', plum: 'Ameixa',
  orange: 'Laranja', lemon: 'Limão', cherries: 'Cerejas', wild: 'Diamante', scatter: 'Raio',
};
