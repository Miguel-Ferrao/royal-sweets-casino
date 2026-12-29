import type { SymbolId } from './strips';

const art = import.meta.glob<string>('./assets/sym-*.webp', { eager: true, import: 'default' });
export const sprite = (symbol: SymbolId) => art['./assets/sym-' + symbol + '.webp'];
/** Abertura transparente de frame.webp (1344×756): X 96–1247, Y 99–656, em % da imagem. */
export const FRAME = {
  width: 1344, height: 756,
  left: 96 / 1344 * 100, top: 99 / 756 * 100,
  innerWidth: 1152 / 1344 * 100, innerHeight: 558 / 756 * 100,
} as const;
export const NAMES: Record<SymbolId, string> = {
  seven: 'Sete', bell: 'Sino', watermelon: 'Melancia', grapes: 'Uvas', plum: 'Ameixa',
  orange: 'Laranja', lemon: 'Limão', cherries: 'Cerejas', wild: 'Diamante', scatter: 'Raio',
};