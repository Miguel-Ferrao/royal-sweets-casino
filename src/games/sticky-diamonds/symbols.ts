import type { SymbolId } from './strips';

const art = import.meta.glob<string>('./assets/sym-*.webp', { eager: true, import: 'default' });
export const sprite = (symbol: SymbolId) => art['./assets/sym-' + symbol + '.webp'];
export const NAMES: Record<SymbolId, string> = {
  seven: 'Sete', bell: 'Sino', watermelon: 'Melancia', grapes: 'Uvas', plum: 'Ameixa',
  orange: 'Laranja', lemon: 'Limão', cherries: 'Cerejas', wild: 'Diamante', scatter: 'Raio',
};