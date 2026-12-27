import nexo_crm from './nexo-crm.webp';
import nexo_proposta from './nexo-proposta.webp';
import nexo_hub from './nexo-hub.webp';
import nexo_connect from './nexo-connect.webp';
import nexo_growth from './nexo-growth.webp';
import nexo_wallet from './nexo-wallet.webp';
import nexo_lite from './nexo-lite.webp';
import wild_core from './wild-core.webp';
import bonus_phoenix from './bonus-phoenix.webp';
import type { SymbolId } from '../config/symbols';

export { default as wordmark } from './logo-ferrao-solucoes.png';
export { default as brandSymbol } from './brand-emblem.webp';
export { default as forgeWordmark } from './wordmark-forge.webp';
export { default as crownArch } from './crown-arch.webp';
export const art: Record<SymbolId, string> = {
  nexo_crm, nexo_proposta, nexo_hub, nexo_connect, nexo_growth, nexo_wallet, nexo_lite,
  bonus: bonus_phoenix, wild: wild_core,
};
