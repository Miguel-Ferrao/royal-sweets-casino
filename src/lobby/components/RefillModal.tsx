import { refillReward } from '../../core/progression/progressionConfig';
import { formatMultiplierPt } from '../../core/formatPt';
import { ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { getVipTierForXp } from '../../core/progression/vipConfig';
import { formatCompactCoins } from '../../core/types/game';
import {
  BoltBoosterIcon,
  CrownVipIcon,
  FortuneWheelIcon,
  GiftBonusIcon,
  GoldCoinIcon,
  TimerClockIcon,
} from '../../core/ui/CasinoIcons';
import { pushToast } from '../../core/ui/toastBus';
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

export function RefillModal(props: RefillModalProps) {
  return props.open ? <RefillModalBody {...props} /> : null;
}

function RefillModalBody({ open, onClose, onOpenWheel }: RefillModalProps) {
  const balance = useWalletStore((s) => s.balance);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const level = useProgressionStore(s => s.level);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const claimTimedRefill = useProgressionStore((s) => s.claimTimedRefill);

  const [now, setNow] = useState(Date.now);
  const [claimedMessage, setClaimedMessage] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const status = walletService.getRefillStatus(now);
  const vip = getVipTierForXp(totalXp, level);
  const coinBoostActive =
    activeBoosters.coins_50 !== null && activeBoosters.coins_50 > now;
  const coinBoostMult = coinBoostActive ? 1.5 : 1.0;
  const effectiveAmount = refillReward(status, level, vip.rewardMultiplier, coinBoostMult);

  const handleClaim = () => {
    const res = claimTimedRefill();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      const credited = formatCompactCoins(res.coinsAwarded ?? effectiveAmount);
      setClaimedMessage(`+${credited} creditados na carteira.`);
      pushToast({
        tone: 'emerald',
        kicker: status.isEmergency ? 'Resgate de Banca' : 'Recarga Creditada',
        title: `+${credited} na carteira`,
        detail: 'Saldo pronto para jogar em todas as slots.',
        icon: 'gift',
      });
      setNow(Date.now());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="glass-panel relative w-full max-w-md overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/60 to-transparent" />
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <GiftBonusIcon size={18} active className="text-reward" />
            <h2 className="text-base font-bold text-white">Bónus de Recarga Grátis</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-coral/16 bg-night/80 p-5 text-center">
            <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl border border-reward/30 bg-reward/10 text-reward">
              <GoldCoinIcon size={22} active />
            </div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
              {status.isEmergency
                ? 'Resgate de Banca'
                : 'Recarga grátis (2h)'}
            </div>
            <div className="tabular mt-1 text-3xl font-bold text-white">
              +{formatCompactCoins(effectiveAmount)}
            </div>

            <div hidden={status.isEmergency} className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-md border border-reward/30 bg-reward/10 px-2 py-0.5 text-reward">
                <CrownVipIcon size={12} active />
                VIP {vip.name} {formatMultiplierPt(vip.rewardMultiplier, 2)}
              </span>
              {coinBoostActive && (
                <span className="inline-flex items-center gap-1 rounded-md border border-reward/30 bg-reward/10 px-2 py-0.5 text-reward">
                  <BoltBoosterIcon size={12} active />
                  Booster +50%
                </span>
              )}
            </div>

            <p className="tabular mt-2.5 text-xs text-muted">
              Saldo atual: <span className="font-semibold text-white">{formatCompactCoins(balance)}</span>
            </p>
          </div>

          {claimedMessage && (
            <div className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-4 py-2.5 text-center text-xs font-semibold text-emerald-200">
              {claimedMessage}
            </div>
          )}

          <button
            id="modal-claim-refill-btn"
            type="button"
            disabled={!status.canRefill}
            onClick={handleClaim}
            className={`tabular flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition ${
              status.canRefill
                ? 'btn-action'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
            }`}
          >
            {status.canRefill ? (
              <>
                <GiftBonusIcon size={16} active />
                <span>
                  {status.isEmergency
                    ? 'Resgatar Banca Agora'
                    : 'Resgatar Bónus de 2h'}
                </span>
              </>
            ) : (
              <>
                <TimerClockIcon size={16} active className="text-reward" />
                <span>Disponível em {formatHms(status.cooldownRemainingMs)}</span>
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
              className="btn-ghost-dark flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <FortuneWheelIcon size={15} active className="text-reward" />
              <span>Abrir Roda da Fortuna & Streak de 7 Dias</span>
            </button>
          )}

          <div className="flex items-start gap-2.5 rounded-lg bg-night p-3 text-[11px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-reward" />
            <p>
              Com saldo inferior a{' '}
              {formatCompactCoins(EMERGENCY_REFILL_THRESHOLD)}, o Resgate de Banca dá €250,00 a cada 2 horas, até 3 vezes por dia (UTC).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
