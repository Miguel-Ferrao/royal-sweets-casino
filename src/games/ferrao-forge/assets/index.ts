import nexo_crm from './nexo-crm.webp';
import nexo_proposta from './nexo-proposta.webp';
import nexo_hub from './nexo-hub.webp';
import nexo_connect from './nexo-connect.webp';
import nexo_growth from './nexo-growth.webp';
import nexo_wallet from './nexo-wallet.webp';
import nexo_lite from './nexo-lite.png';
import symbol from './simbolo-ferrao-solucoes.png';
import type { SymbolId } from '../config/symbols';

export { default as wordmark } from './logo-ferrao-solucoes.png';
export const art: Record<SymbolId, string> = {
  nexo_crm, nexo_proposta, nexo_hub, nexo_connect, nexo_growth, nexo_wallet, nexo_lite,
  bonus: symbol, wild: symbol,
};
