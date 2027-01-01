/** Clear, user-facing explanation for a failed cloud save (shown next to the struck cloud icon). */
export function describeSyncError(code: string, message: string, field?: string): string {
  if (code === 'out_of_range' && (field === 'coins' || field === undefined)) {
    return 'A nuvem recusou o saldo: o servidor ainda tem um limite de moedas antigo. O progresso continua guardado neste dispositivo e volta a sincronizar quando o servidor for atualizado.';
  }
  if (code === 'out_of_range' && field) {
    return `A nuvem recusou o campo "${field}" (fora dos limites do servidor). O progresso continua guardado neste dispositivo.`;
  }
  if (code === 'db_schema_outdated') {
    return 'A base de dados da nuvem ainda não suporta saldos tão altos (é preciso aplicar o ALTER TABLE do servidor). O progresso continua guardado neste dispositivo.';
  }
  return message ? `Falha na sincronização: ${message}` : 'Falha na sincronização com a nuvem. O progresso continua guardado neste dispositivo.';
}

/** Coin values are only invalid when not finite or negative: T, Qa, Qi and Sx are all valid. */
export function isSyncableCoins(n: unknown): boolean {
  return (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e48)
    || (typeof n === 'string' && /^\d{1,48}\.\d{2}$/.test(n));
}
