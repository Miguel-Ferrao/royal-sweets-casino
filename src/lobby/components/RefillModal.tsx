import {
  Clock,
  Coins,
  Crown,
  Gift,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { getVipTierForXp } from '../../core/progression/vipConfig';
import { formatCoins, formatWholeCoins } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import {
  EMERGENCY_REFILL_THRESHOLD,
  useWalletStore,
} from '../../core/wallet/walletStore';

interface RefillModalProps {
  open: boolean;
  onClose: () => void;
  onOpenWheel?: () => void;
}

function formatHms(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function RefillModal({ open, onClose, onOpenWheel }: RefillModalProps) {
  const balance = useWalletStore((s) => s.balance);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const claimTimedRefill = useProgressionStore((s) => s.claimTimedRefill);

  const [now, setNow] = useState(Date.now());
  const [claimedMessage, setClaimedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setClaimedMessage(null);
      return;
    }
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const status = walletService.getRefillStatus(now);
  const vip = getVipTierForXp(totalXp);
  const coinBoostActive =
    activeBoosters.coins_50 !== null && activeBoosters.coins_50 > now;
  const coinBoostMult = coinBoostActive ? 1.5 : 1.0;
  const effectiveAmount = Math.round(
    status.baseAmount * vip.rewardMultiplier * coinBoostMult
  );

  const handleClaim = () => {
    const res = claimTimedRefill();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setClaimedMessage(
        `+${formatWholeCoins(res.coinsAwarded ?? effectiveAmount)} moedas creditadas na tua carteira!`
      );
      setNow(Date.now());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/25 bg-[#111723] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Gift className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-amber-50">
              Bónus de Recarga Grátis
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

        <div className="space-y-4 p-6">
          <div className="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-500/15 via-amber-400/5 to-transparent p-5 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Coins className="h-7 w-7" />
            </div>
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300/85">
              {status.isEmergency
                ? 'Resgate de Emergência Desbloqueado'
                : 'Recarga Periódica (a cada 2 horas)'}
            </div>
            <div className="font-display mt-1 text-3xl font-extrabold text-amber-200">
              +{formatWholeCoins(effectiveAmount)}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-400/10 px-2.5 py-0.5 text-amber-200">
                <Crown className="h-3 w-3" />
                VIP {vip.name} {vip.rewardMultiplier.toFixed(2).replace(/\.00$/, '')}×
              </span>
              {coinBoostActive && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-200">
                  <Zap className="h-3 w-3" />
                  Booster +50%
                </span>
              )}
            </div>

            <p className="mt-2.5 text-xs text-slate-300">
              Saldo atual: <strong className="text-white">{formatCoins(balance)}</strong>
            </p>
          </div>

          {claimedMessage && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-center text-sm font-semibold text-emerald-200">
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
                : 'cursor-not-allowed border border-white/10 bg-white/[0.06] text-slate-400'
            }`}
          >
            {status.canRefill ? (
              <>
                <Gift className="h-5 w-5" />
                <span>
                  {status.isEmergency
                    ? 'Resgatar Emergência Agora'
                    : 'Resgatar Bónus de 2h'}
                </span>
              </>
            ) : (
              <>
                <Clock className="h-4 w-4" />
                <span>Próxima recarga em {formatHms(status.cooldownRemainingMs)}</span>
              </>
            )}
          </button>

          {onOpenWheel && (
            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                onClose();
                onOpenWheel();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20"
            >
              <Sparkles className="h-4 w-4" />
              <span>Abrir Roda da Fortuna & Bónus Diário (7 Dias)</span>
            </button>
          )}

          <div className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] p-3 text-xs text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>
              Moedas 100% fictícias para entretenimento social. A recarga regular fica
              disponível a cada 2 horas. Se o saldo cair abaixo da aposta mínima (
              {formatCoins(EMERGENCY_REFILL_THRESHOLD)}), o{' '}
              <strong className="text-slate-200">Resgate de Emergência</strong> ativa-se
              automaticamente.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
