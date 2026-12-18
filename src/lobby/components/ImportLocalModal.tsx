import { CloudUpload, Coins, Gem } from 'lucide-react';
import { useState } from 'react';
import { cloudSync } from '../../core/api/cloudSyncService';
import { useCloudStore } from '../../core/api/cloudStore';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins } from '../../core/types/game';

/**
 * Modal crítico de migração segura: surge no primeiro login num dispositivo com progresso local
 * quando a conta cloud ainda está nova. Nunca importa nem substitui nada sem confirmação.
 */
export function ImportLocalModal() {
  const pending = useCloudStore((s) => s.pendingImport);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!pending) return null;

  const onImport = async () => {
    if (busy) return;
    audioManager.play('click');
    setBusy(true);
    setError(null);
    const res = await cloudSync.confirmImport();
    setBusy(false);
    if (!res.ok) setError(res.message ?? 'Não foi possível importar o progresso.');
  };

  const onDecline = () => {
    if (busy) return;
    audioManager.play('click');
    cloudSync.declineImport();
  };

  return (
    <div
      id="import-local-modal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#03050C]/85 p-4 backdrop-blur-md"
    >
      <div
        className="glass-panel relative w-full max-w-md overflow-hidden rounded-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="import-local-title"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5B84B]/70 to-transparent" />

        <div className="px-5 pb-2 pt-5">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/10 text-[#E5B84B]">
            <CloudUpload className="h-5 w-5" />
          </div>
          <h2 id="import-local-title" className="text-base font-bold text-white">
            Importar progresso local
          </h2>
          <p id="import-local-text" className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
            Encontrámos progresso local neste dispositivo (Saldo:{' '}
            <strong className="tabular text-[#E5B84B]">{formatCoins(pending.coins)}</strong> moedas).
            Queres importar este saldo para a tua conta?
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-2.5">
              <Coins className="mx-auto h-4 w-4 text-[#E5B84B]" />
              <div className="tabular mt-1 text-sm font-bold text-white">
                {formatCoins(pending.coins)}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-[#8B95A5]">Moedas</div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-2.5">
              <Gem className="mx-auto h-4 w-4 text-[#00E5FF]" />
              <div className="tabular mt-1 text-sm font-bold text-white">{pending.diamonds}</div>
              <div className="text-[10px] uppercase tracking-wider text-[#8B95A5]">Diamantes</div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-2.5">
              <div className="text-sm font-extrabold text-[#00E5FF]">Nv.</div>
              <div className="tabular mt-1 text-sm font-bold text-white">{pending.level}</div>
              <div className="text-[10px] uppercase tracking-wider text-[#8B95A5]">Nível</div>
            </div>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-[#8B95A5]">
            Se escolheres “Não importar”, o progresso local fica guardado como cópia de segurança
            neste dispositivo e a conta começa do zero.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FDA4AF]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 px-5 pb-5 pt-3">
          <button
            type="button"
            id="import-local-decline"
            onClick={onDecline}
            disabled={busy}
            className="btn-ghost-dark rounded-xl px-4 py-3 text-xs font-semibold disabled:opacity-60"
          >
            Não importar
          </button>
          <button
            type="button"
            id="import-local-confirm"
            onClick={() => void onImport()}
            disabled={busy}
            className="btn-primary-emerald rounded-xl px-4 py-3 text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            {busy ? 'A importar…' : 'Importar'}
          </button>
        </div>
      </div>
    </div>
  );
}
