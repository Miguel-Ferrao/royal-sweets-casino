import { Clock, Coins, Gift, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { REFILL_AMOUNT, useWalletStore } from '../../core/wallet/walletStore';

interface RefillModalProps {
  open: boolean;
  onClose: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function RefillModal({ open, onClose }: RefillModalProps) {
  const balance = useWalletStore((s) => s.balance);
  const [now, setNow] = useState(Date.now());
  const [claimedMessage, setClaimedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setClaimedMessage(null);
      return;
    }
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const status = walletService.getRefillStatus(now);

  const handleClaim = () => {
    const res = walletService.freeRefill(Date.now());
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setClaimedMessage(
        `+${formatCoins(REFILL_AMOUNT)} moedas creditadas na tua carteira!`
      );
      setNow(Date.now());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/20 bg-[#141c28] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Gift className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-amber-50">
              Recarga Social Gratuita
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="rounded-2xl border border-amber-400/20 bg-gradient-to-br from-amber-500/15 via-amber-400/5 to-transparent p-5 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Coins className="h-7 w-7" />
            </div>
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300/80">
              Pacote de Moedas Fictícias
            </div>
            <div className="font-display mt-1 text-3xl font-bold text-amber-200">
              +{formatCoins(status.amount)}
            </div>
            <p className="mt-2 text-xs text-slate-300">
              Saldo atual: <strong className="text-white">{formatCoins(balance)}</strong>
            </p>
          </div>

          {claimedMessage && (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-center text-sm font-semibold text-emerald-200">
              {claimedMessage}
            </div>
          )}

          <button
            id="modal-claim-refill-btn"
            type="button"
            disabled={!status.canRefill}
            onClick={handleClaim}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 font-display text-base font-bold transition ${
              status.canRefill
                ? 'btn-candy-gold text-slate-950'
                : 'cursor-not-allowed bg-white/10 text-slate-400'
            }`}
          >
            {status.canRefill ? (
              <>
                <Gift className="h-5 w-5" />
                <span>
                  {status.isEmergency
                    ? 'Resgatar Recarga de Emergência'
                    : 'Resgatar Moedas Grátis'}
                </span>
              </>
            ) : (
              <>
                <Clock className="h-4 w-4" />
                <span>Disponível em {formatCountdown(status.cooldownRemainingMs)}</span>
              </>
            )}
          </button>

          <div className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] p-3 text-xs text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>
              Moedas 100% fictícias para entretenimento social. Sempre que o teu saldo
              ficar abaixo de 100,00 moedas, a recarga de emergência é desbloqueada de
              imediato.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
