import { create } from 'zustand';

export type CloudStatus =
  /** Sem sessão: jogo 100% local */
  | 'anonymous'
  /** A validar sessão / carregar estado */
  | 'connecting'
  /** À espera da decisão do utilizador sobre importar progresso local */
  | 'awaiting_import'
  | 'syncing'
  | 'pending'
  | 'synced'
  /** Sem ligação ao servidor: continua local, tenta novamente automaticamente */
  | 'offline';

export interface CloudUser {
  id: number;
  email: string;
  username: string;
}

export interface PendingImportInfo {
  coins: number;
  diamonds: number;
  level: number;
}

export interface CloudState {
  status: CloudStatus;
  user: CloudUser | null;
  lastSyncAt: number | null;
  /** Mensagem informativa curta (conflitos, erros, cópia de segurança…) */
  notice: string | null;
  pendingImport: PendingImportInfo | null;

  _set: (patch: Partial<Omit<CloudState, '_set'>>) => void;
}

export const useCloudStore = create<CloudState>()((set) => ({
  status: 'anonymous',
  user: null,
  lastSyncAt: null,
  notice: null,
  pendingImport: null,

  _set: (patch) => set(patch),
}));
