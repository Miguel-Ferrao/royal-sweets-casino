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
          : 'O giro grátis de hoje já foi usado!'
      );
      return;
    }

    setSpinning(true);
    setPrizeBanner(null);
    audioManager.play('spin_start');

    // Compute exact final angle so chosen slice lands cleanly under top pointer (0 deg / 12 o'clock)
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
          setPrizeBanner(`Ganhaste +${formatWholeCoins(result.coinsAwarded)} Moedas!`);
        } else if (result.diamondsAwarded > 0) {
          setPrizeBanner(`Ganhaste +${result.diamondsAwarded} Diamantes!`);
        } else if (result.boosterAwarded) {
          setPrizeBanner(
            `Ganhaste 1× ${BOOSTERS[result.boosterAwarded].name} (guardado no Inventário)!`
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
        `Bónus Diário resgatado: +${formatWholeCoins(res.coins ?? 0)} Moedas e +${res.diamonds ?? 0} Diamantes!`
      );
    }
  };

  const handleClaimRefill = () => {
    const res = claimTimedRefill();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setPrizeBanner(
        `Recarga creditada: +${formatWholeCoins(res.coinsAwarded ?? 0)} Moedas!`
      );
      setNow(Date.now());
    }
  };

  return (
    <div className="space-y-6">
      {prizeBanner && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-100">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300" />
            {prizeBanner}
          </span>
          <button
            type="button"
            onClick={() => setPrizeBanner(null)}
            className="text-xs text-emerald-200/80 hover:text-white"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Top Grid: Animated Fortune Wheel + 2h Timed Refill Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Fortune Wheel */}
        <section className="flex flex-col items-center justify-between rounded-3xl border border-amber-300/20 bg-gradient-to-b from-[#172032] to-[#0f1522] p-6 shadow-2xl lg:col-span-7">
          <div className="text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
              <Sparkles className="h-3 w-3" />
              <span>Roda da Fortuna Royal</span>
            </div>
            <h2 className="font-display mt-2 text-2xl font-bold text-white">
              Gira para Ganhar Moedas, Diamantes & Boosters
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Prémios de moedas multiplicados pelo teu escalão{' '}
              <strong className="text-amber-300">
                VIP {vip.name} ({vip.rewardMultiplier}×)
              </strong>
              .
            </p>
          </div>

          {/* Interactive SVG Wheel */}
          <div className="relative my-6 flex items-center justify-center">
            {/* Top Golden Pointer */}
            <div className="pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2">
              <div className="h-0 w-0 border-x-[13px] border-t-[24px] border-x-transparent border-t-amber-300 drop-shadow-[0_4px_8px_rgba(0,0,0,0.7)]" />
            </div>

            <div className="relative h-72 w-72 rounded-full border-[6px] border-amber-400/85 bg-[#0b101a] p-1.5 shadow-[0_0_50px_rgba(245,158,11,0.28)] sm:h-80 sm:w-80">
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

                  return (
                    <g key={slice.id}>
                      <path
                        d={`M 160 160 L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`}
                        fill={slice.color}
                        stroke="#fef08a"
                        strokeWidth="1.5"
                        strokeOpacity="0.45"
                      />
                      <text
                        x="160"
                        y="160"
                        fill={slice.textColor}
                        fontSize="13"
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${midDeg}, 160, 160) translate(102, 0)`}
                      >
                        {slice.label}
                      </text>
                    </g>
                  );
                })}
                {/* Center Cap */}
                <circle
                  cx="160"
                  cy="160"
                  r="30"
                  fill="#0f172a"
                  stroke="#fde047"
                  strokeWidth="4"
                />
                <text
                  x="160"
                  y="162"
                  fill="#fef08a"
                  fontSize="11"
                  fontWeight="800"
                  textAnchor="middle"
                >
                  ROYAL
                </text>
              </svg>
            </div>
          </div>

          <div className="flex w-full max-w-md flex-col gap-2.5 sm:flex-row">
            <button
              id="btn-wheel-free-spin"
              type="button"
              disabled={spinning || !freeAvailable}
              onClick={() => handleSpinWheel(false)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3.5 font-display text-sm font-bold transition ${
                freeAvailable && !spinning
                  ? 'btn-candy-spin text-slate-950'
                  : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              <Gift className="h-4 w-4" />
              <span>{freeAvailable ? 'Giro Grátis Diário' : 'Giro Grátis Usado Hoje'}</span>
            </button>

            <button
              id="btn-wheel-diamond-spin"
              type="button"
              disabled={spinning || diamonds < WHEEL_EXTRA_SPIN_DIAMONDS}
              onClick={() => handleSpinWheel(true)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3.5 font-display text-sm font-bold transition ${
                diamonds >= WHEEL_EXTRA_SPIN_DIAMONDS && !spinning
                  ? 'btn-candy-gold text-slate-950'
                  : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              <Gem className="h-4 w-4" />
              <span>Giro Extra ({WHEEL_EXTRA_SPIN_DIAMONDS} ◆)</span>
            </button>
          </div>
        </section>

        {/* Right Column: 2h Free Refill Chest */}
        <section className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#131b2a] p-6 shadow-xl lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Clock className="h-3.5 w-3.5" />
                <span>Recarga Ritmada 2h</span>
              </span>
              {coinBoost > 1 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold text-orange-300">
                  <Zap className="h-3 w-3" />
                  +50% Ativo
                </span>
              )}
            </div>

            <h3 className="font-display mt-4 text-2xl font-bold text-white">
              Bónus de Recarga Grátis
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Resgata moedas gratuitas a cada <strong>2 horas</strong>. Se o teu saldo
              cair abaixo da aposta mínima (2,00), o{' '}
              <strong className="text-emerald-300">Resgate de Emergência</strong> ativa
              automaticamente.
            </p>

            <div className="mt-5 rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-500/12 via-amber-400/5 to-transparent p-5 text-center">
              <Coins className="mx-auto h-9 w-9 text-amber-300" />
              <div className="mt-2 text-[11px] font-bold uppercase tracking-wider text-amber-200/80">
                {refillStatus.isEmergency
                  ? 'Resgate de Emergência'
                  : `Prémio Atual (VIP ${vip.name} ${vip.rewardMultiplier}×)`}
              </div>
              <div className="font-display mt-1 text-3xl font-extrabold text-amber-200">
                +{formatWholeCoins(expectedRefillCoins)}
              </div>
            </div>
          </div>

          <button
            id="btn-claim-2h-refill"
            type="button"
            disabled={!refillStatus.canRefill}
            onClick={handleClaimRefill}
            className={`mt-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-display text-base font-bold transition ${
              refillStatus.canRefill
                ? 'btn-candy-gold text-slate-950'
                : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
            }`}
          >
            {refillStatus.canRefill ? (
              <>
                <Gift className="h-5 w-5" />
                <span>
                  {refillStatus.isEmergency
                    ? 'Resgatar Emergência Agora'
                    : 'Resgatar Recarga 2h'}
                </span>
              </>
            ) : (
              <>
                <Clock className="h-4 w-4" />
                <span>Próxima Recarga em {formatTimer(refillStatus.cooldownRemainingMs)}</span>
              </>
            )}
          </button>
        </section>
      </div>

      {/* 7-Day Daily Streak Strip */}
      <section className="rounded-3xl border border-white/10 bg-[#131b2a] p-6 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">
                Bónus Diário — Streak de 7 Dias
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Entra todos os dias para multiplicar prémios de Moedas, Diamantes e Boosters
              (escala com VIP {vip.name} {vip.rewardMultiplier}×).
            </p>
          </div>

          <button
            id="btn-claim-daily-streak"
            type="button"
            disabled={!dailyAvailable}
            onClick={handleClaimDaily}
            className={`rounded-2xl px-5 py-2.5 font-display text-sm font-bold transition ${
              dailyAvailable
                ? 'btn-candy-spin text-slate-950'
                : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
            }`}
          >
            {dailyAvailable
              ? `Resgatar Dia ${nextStreakIdx + 1}`
              : `Dia ${streakDay} Resgatado Hoje ✓`}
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
                className={`relative flex flex-col items-center justify-between rounded-2xl border p-3 text-center transition ${
                  isCurrent
                    ? 'border-amber-300 bg-gradient-to-b from-amber-500/20 to-amber-900/20 shadow-lg shadow-amber-500/15'
                    : pastClaimed
                      ? 'border-emerald-400/30 bg-emerald-500/10 opacity-80'
                      : 'border-white/8 bg-[#0e1522]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  {item.label}
                </div>

                <div className="my-2.5 space-y-1">
                  <div className="font-display text-base font-bold text-amber-200">
                    +{formatWholeCoins(scaledCoins)}
                  </div>
                  <div className="flex items-center justify-center gap-1 text-xs font-bold text-cyan-300">
                    <Gem className="h-3 w-3" />
                    <span>+{item.diamonds}</span>
                  </div>
                  {item.booster && (
                    <div className="rounded-md bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                      +1 {BOOSTERS[item.booster].shortLabel}
                    </div>
                  )}
                </div>

                <div className="text-[10px] font-bold uppercase">
                  {pastClaimed || claimedToday ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Check className="h-3 w-3" /> Feito
                    </span>
                  ) : isCurrent ? (
                    <span className="text-amber-300">Disponível</span>
                  ) : (
                    <span className="text-slate-500">Bloqueado</span>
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
