import { SYMBOL_LABELS } from './symbols';

export const UNDERWORLD_MODIFIERS = [
  ['anubis_mult', SYMBOL_LABELS.anubis_mult, 'Multiplica o valor da sua coluna.'],
  ['epic_anubis_mult', SYMBOL_LABELS.epic_anubis_mult, 'Multiplica as cinco colunas em simultâneo.'],
] as const;

export const JUDGMENT_MODIFIERS = [
  ['skull', 'Caveira', 'Soma ao topo da sua coluna.'],
  ['epic_skull', 'Caveira Épica', 'Soma aos cinco topos.'],
  ['anubis_skull', 'Anubis', 'Multiplica o topo da sua coluna.'],
  ['epic_anubis_skull', 'Anubis Épico', 'Multiplica os cinco topos.'],
] as const;
