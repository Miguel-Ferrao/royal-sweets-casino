import gsap from 'gsap';
import {
  Calendar,
  Check,
  Clock,
  Coins,
  Gem,
  Gift,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import {
  BOOSTERS,
  DAILY_STREAK_REWARDS,
  FORTUNE_WHEEL_SLICES,
  WHEEL_EXTRA_SPIN_DIAMONDS,
} from '../../core/progression/missionsConfig';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { getVipTierForXp } from '../../core/progression/vipConfig';
import { formatWholeCoins } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Refined dark-luxury alternating roulette palette */
const LUXURY_SLICE_FILLS = [
  '#161C2C',
  '#1E263B',
  '#23201A',
  '#152320',
  '#1C1B2E',
];

export function FortuneWheelPanel() {
  const diamonds = useWalletStore((s) => s.diamonds);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const canFreeWheelSpin = useProgressionStore((s) => s.canFreeWheelSpin);
  const prepareFortuneWheelSpin = useProgressionStore((s) => s.prepareFortuneWheelSpin);
  const applyFortuneWheelPrize = useProgressionStore((s) => s.applyFortuneWheelPrize);

  const canClaimDailyStreak = useProgressionStore((s) => s.canClaimDailyStreak);
  const getNextStreakDayIndex = useProgressionStore((s) => s.getNextStreakDayIndex);
  const claimDailyStreak = useProgressionStore((s) => s.claimDailyStreak);
  const streakDay = useProgressionStore((s) => s.streakDay);
  const lastDailyClaimDate = useProgressionStore((s) => s.lastDailyClaimDate);
  const claimTimedRefill = useProgressionStore((s) => s.claimTimedRefill);
  const getActiveCoinMultiplier = useProgressionStore((s) => s.getActiveCoinMultiplier);

  const wheelRef = useRef<SVGSVGElement | null>(null);
  const currentAngleRef = useRef(0);

  const [spinning, setSpinning] = useState(false);
  const [prizeBanner, setPrizeBanner] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vip = getVipTierForXp(totalXp);
  const coinBoost = getActiveCoinMultiplier(now);
  const freeAvailable = canFreeWheelSpin();
  const dailyAvailable = canClaimDailyStreak();
  const nextStreakIdx = getNextStreakDayIndex();
  const refillStatus = walletService.getRefillStatus(now);
  const expectedRefillCoins = Math.round(
    refillStatus.baseAmount * vip.rewardMultiplier * coinBoost
  );

  const sliceCount = FORTUNE_WHEEL_SLICES.length;
  const sliceAngle = 360 / sliceCount;

  const handleSpinWheel = (useDiamonds: boolean) => {
    if (spinning) return;
    audioManager.unlockAndStartMusic();
    const prep = prepareFortuneWheelSpin(useDiamonds);
    if (!prep.ok || prep.sliceIndex === undefined || !prep.slice) {
      setPrizeBanner(
        prep.reason === 'INSUFFICIENT_DIAMONDS'
          ? `Precisas de ${WHEEL_EXTRA_SPIN_DIAMONDS} Diamantes para um giro extra.`
          : 'O giro grátis de hoje já foi usado.'
      );
      return;
    }

    setSpinning(true);
    setPrizeBanner(null);
    audioManager.play('spin_start');

    const sliceCenterAngle = prep.sliceIndex * sliceAngle + sliceAngle / 2;
    const jitter = (Math.random() - 0.5) * (sliceAngle * 0.52);
    const desiredMod = (360 - (sliceCenterAngle + jitter) + 360) % 360;
    const currentMod = ((currentAngleRef.current % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const extraSpins = 5 * 360;
    const targetRotation = currentAngleRef.current + extraSpins + deltaMod;

    let lastTickSlice = Math.floor(currentAngleRef.current / sliceAngle);
    const stateObj = { rot: currentAngleRef.current };

    gsap.to(stateObj, {
      rot: targetRotation,
      duration: 4.5,
      ease: 'power4.out',
      onUpdate: () => {
        if (wheelRef.current) {
          wheelRef.current.style.transform = `rotate(${stateObj.rot}deg)`;
        }
        const curSlice = Math.floor(stateObj.rot / sliceAngle);
        if (curSlice !== lastTickSlice) {
          lastTickSlice = curSlice;
          audioManager.play('click', { volumeScale: 0.45 });
        }
      },
      onComplete: () => {
        currentAngleRef.current = targetRotation;
        const result = applyFortuneWheelPrize(prep.slice!);
        audioManager.play('free_spins_trigger');
        if (result.coinsAwarded > 0) {
          setPrizeBanner(`Ganhaste +${formatWholeCoins(result.coinsAwarded)} Moedas.`);
        } else if (result.diamondsAwarded > 0) {
          setPrizeBanner(`Ganhaste +${result.diamondsAwarded} Diamantes.`);
        } else if (result.boosterAwarded) {
          setPrizeBanner(
            `Ganhaste 1× ${BOOSTERS[result.boosterAwarded].name} (guardado no Inventário).`
          );
        }
        setSpinning(false);
      },
    });
  };

  const handleClaimDaily = () => {
    const res = claimDailyStreak();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setPrizeBanner(
        `Bónus Diário resgatado: +${formatWholeCoins(res.coins ?? 0)} Moedas e +${res.diamonds ?? 0} Diamantes.`
      );
    }
  };

  const handleClaimRefill = () => {
    const res = claimTimedRefill();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setPrizeBanner(
        `Recarga creditada: +${formatWholeCoins(res.coinsAwarded ?? 0)} Moedas.`
      );
      setNow(Date.now());
    }
  };

  return (
    <div className="space-y-6">
      {prizeBanner && (
        <div className="flex items-center justify-between rounded-xl border border-[#10B981]/35 bg-[#161C2C] px-4 py-3 text-xs font-semibold text-[#10B981]">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E5B84B]" />
            {prizeBanner}
          </span>
          <button
            type="button"
            onClick={() => setPrizeBanner(null)}
            className="text-xs text-[#8B95A5] hover:text-white"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Top Grid: Luxury Fortune Wheel + 2h Timed Refill */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="vip-card flex flex-col items-center justify-between rounded-2xl p-6 lg:col-span-7">
          <div className="text-center">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E5B84B]">
              Roda da Fortuna Royal
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-white">
              Moedas, Diamantes & Boosters
            </h2>
            <p className="mt-1 text-xs text-[#8B95A5]">
              Prémios de moedas escalados pelo teu escalão{' '}
              <span className="font-semibold text-[#E5B84B]">
                VIP {vip.name} ({vip.rewardMultiplier}×)
              </span>
            </p>
          </div>

          <div className="relative my-6 flex items-center justify-center">
            {/* Pointer */}
            <div className="pointer-events-none absolute -top-2.5 left-1/2 z-20 -translate-x-1/2">
              <div className="h-0 w-0 border-x-[10px] border-t-[20px] border-x-transparent border-t-[#E5B84B]" />
            </div>

            <div className="relative h-68 w-68 rounded-full border-2 border-[#E5B84B]/60 bg-[#0B0E14] p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.6)] sm:h-76 sm:w-76">
              <svg
                ref={wheelRef}
                viewBox="0 0 320 320"
                className="h-full w-full will-change-transform"
              >
                {FORTUNE_WHEEL_SLICES.map((slice, i) => {
                  const startDeg = i * sliceAngle - 90;
                  const endDeg = startDeg + sliceAngle;
                  const rad1 = (startDeg * Math.PI) / 180;
                  const rad2 = (endDeg * Math.PI) / 180;
                  const r = 152;
                  const x1 = 160 + r * Math.cos(rad1);
                  const y1 = 160 + r * Math.sin(rad1);
                  const x2 = 160 + r * Math.cos(rad2);
                  const y2 = 160 + r * Math.sin(rad2);
                  const midDeg = startDeg + sliceAngle / 2;

                  const isJackpot = slice.amount >= 5000 || slice.kind === 'diamonds';
                  const fillHex = isJackpot
                    ? '#262014'
                    : LUXURY_SLICE_FILLS[i % LUXURY_SLICE_FILLS.length];
                  const txtHex =
                    slice.kind === 'booster'
                      ? '#10B981'
                      : isJackpot
                        ? '#E5B84B'
                        : '#F8FAFC';

                  return (
                    <g key={slice.id}>
                      <path
                        d={`M 160 160 L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`}
                        fill={fillHex}
                        stroke="rgba(229,184,75,0.28)"
                        strokeWidth="1.2"
                      />
                      <text
                        x="160"
                        y="160"
                        fill={txtHex}
                        fontSize="12"
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midDeg}, 160, 160) translate(102, 0)`}
                      >
                        {slice.label}
                      </text>
                    </g>
                  );
                })}
                <circle
                  cx="160"
                  cy="160"
                  r="28"
                  fill="#0B0E14"
                  stroke="#E5B84B"
                  strokeWidth="2.5"
                />
                <text
                  x="160"
                  y="162"
                  fill="#E5B84B"
                  fontSize="10"
                  fontWeight="700"
                  letterSpacing="1"
                  textAnchor="middle"
                >
                  VIP
                </text>
              </svg>
            </div>
          </div>

          <div className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
            <button
              id="btn-wheel-free-spin"
              type="button"
              disabled={spinning || !freeAvailable}
              onClick={() => handleSpinWheel(false)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                freeAvailable && !spinning
                  ? 'btn-primary-emerald'
                  : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#8B95A5]'
              }`}
            >
              <Gift className="h-4 w-4" />
              <span>{freeAvailable ? 'Giro Grátis Diário' : 'Giro Grátis Usado'}</span>
            </button>

            <button
              id="btn-wheel-diamond-spin"
              type="button"
              disabled={spinning || diamonds < WHEEL_EXTRA_SPIN_DIAMONDS}
              onClick={() => handleSpinWheel(true)}
              className={`tabular flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                diamonds >= WHEEL_EXTRA_SPIN_DIAMONDS && !spinning
                  ? 'btn-vip-gold'
                  : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#8B95A5]'
              }`}
            >
              <Gem className="h-4 w-4" />
              <span>Giro Extra ({WHEEL_EXTRA_SPIN_DIAMONDS}◆)</span>
            </button>
          </div>
        </section>

        {/* 2h Timed Refill Card */}
        <section className="vip-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                <Clock className="h-3.5 w-3.5" />
                <span>Recarga Ritmada 2h</span>
              </span>
              {coinBoost > 1 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-semibold text-[#10B981]">
                  <Zap className="h-3 w-3" />
                  +50% Ativo
                </span>
              )}
            </div>

            <h3 className="mt-3 text-xl font-bold tracking-tight text-white">
              Bónus de Recarga Grátis
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8B95A5]">
              Disponível a cada 2 horas. Se o saldo baixar da aposta mínima (2,00), o
              Resgate de Emergência é desbloqueado automaticamente.
            </p>

            <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#111622] p-5 text-center">
              <Coins className="mx-auto h-7 w-7 text-[#E5B84B]" />
              <div className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                {refillStatus.isEmergency
                  ? 'Resgate de Emergência'
                  : `Prémio Atual • VIP ${vip.name} ${vip.rewardMultiplier}×`}
              </div>
              <div className="tabular mt-1 text-3xl font-bold text-white">
                +{formatWholeCoins(expectedRefillCoins)}
              </div>
            </div>
          </div>

          <button
            id="btn-claim-2h-refill"
            type="button"
            disabled={!refillStatus.canRefill}
            onClick={handleClaimRefill}
            className={`tabular mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition ${
              refillStatus.canRefill
                ? 'btn-vip-gold'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#8B95A5]'
            }`}
          >
            {refillStatus.canRefill ? (
              <>
                <Gift className="h-4 w-4" />
                <span>
                  {refillStatus.isEmergency
                    ? 'Resgatar Emergência'
                    : 'Resgatar Recarga 2h'}
                </span>
              </>
            ) : (
              <>
                <Clock className="h-4 w-4 text-[#E5B84B]" />
                <span>Próxima em {formatTimer(refillStatus.cooldownRemainingMs)}</span>
              </>
            )}
          </button>
        </section>
      </div>

      {/* 7-Day Daily Streak */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#E5B84B]" />
              <h3 className="text-lg font-bold tracking-tight text-white">
                Bónus Diário — Streak de 7 Dias
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#8B95A5]">
              Prémios crescentes multiplicados pelo teu escalão VIP {vip.name} (
              {vip.rewardMultiplier}×).
            </p>
          </div>

          <button
            id="btn-claim-daily-streak"
            type="button"
            disabled={!dailyAvailable}
            onClick={handleClaimDaily}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              dailyAvailable
                ? 'btn-primary-emerald'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#8B95A5]'
            }`}
          >
            {dailyAvailable
              ? `Resgatar Dia ${nextStreakIdx + 1}`
              : `Dia ${streakDay} Resgatado ✓`}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {DAILY_STREAK_REWARDS.map((item, idx) => {
            const claimedToday = !dailyAvailable && idx === streakDay - 1;
            const pastClaimed =
              lastDailyClaimDate !== null &&
              ((!dailyAvailable && idx < streakDay) ||
                (dailyAvailable && idx < nextStreakIdx));
            const isCurrent = dailyAvailable && idx === nextStreakIdx;
            const scaledCoins = Math.round(item.coins * vip.rewardMultiplier * coinBoost);

            return (
              <div
                key={item.day}
                className={`flex flex-col items-center justify-between rounded-xl border p-3 text-center transition ${
                  isCurrent
                    ? 'border-[#E5B84B]/55 bg-[#111622]'
                    : pastClaimed
                      ? 'border-[#10B981]/30 bg-[#111622]/70 opacity-75'
                      : 'border-white/[0.07] bg-[#111622]'
                }`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                  {item.label}
                </div>

                <div className="tabular my-2.5 space-y-1">
                  <div className="text-sm font-bold text-white">
                    +{formatWholeCoins(scaledCoins)}
                  </div>
                  <div className="flex items-center justify-center gap-1 text-xs font-semibold text-[#E5B84B]">
                    <Gem className="h-3 w-3" />
                    <span>+{item.diamonds}</span>
                  </div>
                  {item.booster && (
                    <div className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#CBD5E1]">
                      +1 {BOOSTERS[item.booster].shortLabel}
                    </div>
                  )}
                </div>

                <div className="text-[10px] font-semibold uppercase">
                  {pastClaimed || claimedToday ? (
                    <span className="inline-flex items-center gap-1 text-[#10B981]">
                      <Check className="h-3 w-3" /> Feito
                    </span>
                  ) : isCurrent ? (
                    <span className="text-[#E5B84B]">Disponível</span>
                  ) : (
                    <span className="text-[#8B95A5]/60">Bloqueado</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
