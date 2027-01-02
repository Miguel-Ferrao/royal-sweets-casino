import { dailyStreakReward, refillReward } from '../../core/progression/progressionConfig';
import { formatIntPt, formatMultiplierPt } from '../../core/formatPt';
import gsap from 'gsap';
import { Calendar, Check, Coins, Gem, Gift, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import {
  BOOSTERS,
  DAILY_STREAK_REWARDS,
  wheelSlices,
  type WheelSlice,
  wheelCost,
} from '../../core/progression/missionsConfig';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel, getVipTierForXp } from '../../core/progression/vipConfig';
import { formatCompactCoins } from '../../core/types/game';
import {
  BoltBoosterIcon,
  DiamondIcon,
  FortuneWheelIcon,
  GiftBonusIcon,
  GoldCoinIcon,
  TimerClockIcon,
} from '../../core/ui/CasinoIcons';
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

function polar(angle: number, radius: number) {
  const radians = (angle * Math.PI) / 180;
  return [180 + radius * Math.sin(radians), 180 - radius * Math.cos(radians)];
}

export function FortuneWheelPanel() {
  const diamonds = useWalletStore((s) => s.diamonds);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const canFreeWheelSpin = useProgressionStore((s) => s.canFreeWheelSpin);
  const prepareFortuneWheelSpin = useProgressionStore((s) => s.prepareFortuneWheelSpin);
  const premiumSpins = useProgressionStore((s) => s.premiumSpins);
  const level = useProgressionStore((s) => s.level);
  const freeRemaining = useProgressionStore((s) => s.freeRemaining());
  const [played, setPlayed] = useState<WheelSlice[]>();
  const [premium, setPremium] = useState(false);
  const pointer = useRef<SVGGElement>(null);
  const tween = useRef<gsap.core.Tween | null>(null);
  useEffect(
    () => () => {
      tween.current?.kill();
    },
    []
  );

  const canClaimDailyStreak = useProgressionStore((s) => s.canClaimDailyStreak);
  const getNextStreakDayIndex = useProgressionStore((s) => s.getNextStreakDayIndex);
  const claimDailyStreak = useProgressionStore((s) => s.claimDailyStreak);
  const streakDay = useProgressionStore((s) => s.streakDay);
  const lastDailyClaimDate = useProgressionStore((s) => s.lastDailyClaimDate);
  const claimTimedRefill = useProgressionStore((s) => s.claimTimedRefill);
  const getActiveCoinMultiplier = useProgressionStore((s) => s.getActiveCoinMultiplier);

  const wheelRef = useRef<SVGGElement | null>(null);
  const currentAngleRef = useRef(0);

  const [spinning, setSpinning] = useState(false);
  const [prizeBanner, setPrizeBanner] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vip = getVipTierForXp(totalXp, level);
  const extraCost = wheelCost(vip.rewardMultiplier);
  const coinBoost = getActiveCoinMultiplier(now);
  const freeAvailable = canFreeWheelSpin();
  const dailyAvailable = canClaimDailyStreak();
  const nextStreakIdx = getNextStreakDayIndex();
  const refillStatus = walletService.getRefillStatus(now);
  const expectedRefillCoins = refillReward(refillStatus, level, vip.rewardMultiplier, coinBoost);

  const slices =
    (spinning && played) ||
    wheelSlices(maxBetForLevel(level), vip.rewardMultiplier, coinBoost, premium);
  const sliceCount = slices.length;
  const sliceAngle = 360 / sliceCount;

  const handleSpinWheel = (useDiamonds: boolean) => {
    if (spinning) return;
    audioManager.unlockAndStartMusic();
    const prep = prepareFortuneWheelSpin(premium ? 'premium' : useDiamonds);
    if (!prep.ok || prep.sliceIndex === undefined || !prep.slice) {
      setPrizeBanner(
        prep.reason === 'INSUFFICIENT_DIAMONDS'
          ? `Precisas de ${extraCost} Diamantes para um giro extra.`
          : 'O giro grátis de hoje já foi usado.'
      );
      return;
    }

    setPlayed(prep.slices);
    setSpinning(true);
    setPrizeBanner(null);
    audioManager.play('spin_start');

    const sliceCenterAngle = prep.sliceIndex * sliceAngle + sliceAngle / 2;
    const desiredMod = 360 - sliceCenterAngle;
    const currentMod = ((currentAngleRef.current % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const extraSpins = 5 * 360;
    const targetRotation = currentAngleRef.current + extraSpins + deltaMod;

    let lastTickSlice = Math.floor(currentAngleRef.current / sliceAngle);
    const stateObj = { rot: currentAngleRef.current };

    tween.current = gsap.to(stateObj, {
      rot: targetRotation,
      duration: 4.5,
      ease: 'power4.out',
      onUpdate: () => {
        if (wheelRef.current) {
          // Rotate the label around its own origin in the opposite direction.
          wheelRef.current.setAttribute('transform', `rotate(${stateObj.rot} 180 180)`);
          wheelRef.current
            .querySelectorAll('[data-label]')
            .forEach((node) => node.setAttribute('transform', `rotate(${-stateObj.rot})`));
        }
        const curSlice = Math.floor(stateObj.rot / sliceAngle);
        if (curSlice !== lastTickSlice) {
          lastTickSlice = curSlice;
          pointer.current?.animate(
            [
              { transform: 'rotate(-13deg)' },
              { transform: 'rotate(4deg)' },
              { transform: 'rotate(0deg)' },
            ],
            { duration: 150 }
          );
          audioManager.play('click', { volumeScale: 0.45 });
        }
      },
      onComplete: () => {
        currentAngleRef.current = targetRotation;
        audioManager.play('free_spins_trigger');
        const prize = prep.slice!;
        setPrizeBanner(
          `Ganhaste ${prize.kind === 'coins' ? formatCompactCoins(prize.amount) : prize.amount} ${prize.booster ? BOOSTERS[prize.booster].name + ' · Inventário' : prize.label}`
        );
        setSpinning(false);
      },
    });
  };

  const handleClaimDaily = () => {
    const res = claimDailyStreak();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setPrizeBanner(
        `Bónus Diário resgatado: +${formatCompactCoins(res.coins ?? 0)} e +${res.diamonds ?? 0} Diamantes.`
      );
    }
  };

  const handleClaimRefill = () => {
    const res = claimTimedRefill();
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      setPrizeBanner(`Recarga creditada: +${formatCompactCoins(res.coinsAwarded ?? 0)}.`);
      setNow(Date.now());
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Grid: Luxury Fortune Wheel + 2h Timed Refill */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="vip-card flex flex-col items-center justify-between rounded-2xl p-6 lg:col-span-7">
          <div className="text-center">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-reward">
              <FortuneWheelIcon size={14} active />
              <span>Roda da Fortuna</span>
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-white">
              {premium ? 'Giros VIP · Prémios 10×' : 'Euros virtuais, diamantes, boosters e vouchers'}
            </h2>
            <p className="mt-1 text-xs text-muted">
              Euros virtuais e diamantes com multiplicador{' '}
              <span className="font-semibold text-reward">
                VIP {vip.name} ({formatMultiplierPt(vip.rewardMultiplier, 2)})
              </span>
            </p>
          </div>

          <div className="relative my-3 w-full max-w-[420px]">
            <svg
              viewBox="0 -5 360 365"
              className="block w-full drop-shadow-xl"
              style={{ fontFamily: 'Inter, sans-serif' }}
              aria-label="Roda da Fortuna"
            >
              <defs>
                <linearGradient id="steel" x2="0.3" y2="1">
                  {['#8595b6', '#273452', '#090f24', '#526187', '#162345'].map((color, i) => (
                    <stop key={color} offset={i / 4} stopColor={color} />
                  ))}
                </linearGradient>
                <linearGradient id="pin">
                  <stop stopColor="#785334" />
                  <stop offset=".5" stopColor="#fff4cd" />
                  <stop offset="1" stopColor="#c18950" />
                </linearGradient>
                {slices.map((slice, i) => (
                  <radialGradient
                    key={i}
                    id={'slice' + i}
                    gradientUnits="userSpaceOnUse"
                    cx="180"
                    cy="180"
                    r="155"
                  >
                    <stop stopColor="#0B132B" />
                    <stop offset=".72" stopColor={slice.color} />
                    <stop offset=".96" stopColor={slice.color} />
                    <stop offset="1" stopColor="#131B36" />
                  </radialGradient>
                ))}
              </defs>
              <circle cx="180" cy="180" r="177" fill="url(#steel)" stroke="#66799a" />
              <circle cx="180" cy="180" r="160" fill="#0b132b" stroke="#8a96b0" />
              {Array.from({ length: 36 }, (_, i) => (
                <circle
                  key={i}
                  cx="180"
                  cy="12"
                  r="2.6"
                  transform={`rotate(${i * 10} 180 180)`}
                  fill={i % 2 ? '#ff846f' : '#fff0bc'}
                  style={{ filter: 'drop-shadow(0 0 3px #ff9c57)' }}
                >
                  {spinning && (
                    <animate
                      attributeName="opacity"
                      values="1;.15;1"
                      dur=".44s"
                      begin={i % 2 ? '-.22s' : '0s'}
                      repeatCount="indefinite"
                    />
                  )}
                </circle>
              ))}
              <g ref={wheelRef}>
                {slices.map((slice, i) => {
                  const a = i * sliceAngle;
                  const [x, y] = polar(a + sliceAngle / 2, 112);
                  const Icon =
                    slice.kind === 'coins'
                      ? Coins
                      : slice.kind === 'diamonds'
                        ? Gem
                        : slice.booster
                          ? Zap
                          : Gift;
                  const ink = i === 8 || i === 3 ? '#0B132B' : '#fff';
                  return (
                    <g key={i}>
                      <title>
                        {slice.kind === 'coins' ? formatCompactCoins(slice.amount) : slice.amount} {slice.label}
                      </title>
                      <path
                        d={`M180 180 L${polar(a, 155)} A155 155 0 0 1 ${polar(a + sliceAngle, 155)} Z`}
                        fill={`url(#slice${i})`}
                        stroke="#b6c6ed"
                        strokeWidth=".85"
                      />
                      <g transform={`translate(${x} ${y})`}>
                        <g data-label="" fill={ink} textAnchor="middle" fontWeight="800">
                          <Icon x="-9" y="-20" width="18" height="18" color={ink} />
                          <text y="12" fontSize={slice.booster ? 11 : 13}>
                            {slice.booster ? slice.label : slice.kind === 'coins' ? formatCompactCoins(slice.amount) : slice.amount}
                          </text>
                          <text y="23" fontSize="8.8">
                            {slice.booster
                              ? `${slice.amount} ${slice.amount === 1 ? 'booster' : 'boosters'}`
                              : slice.label}
                          </text>
                        </g>
                      </g>
                    </g>
                  );
                })}
                {slices.map((_, i) => (
                  <circle
                    key={i}
                    cx="180"
                    cy="25"
                    r="4.2"
                    transform={`rotate(${i * sliceAngle} 180 180)`}
                    fill="url(#pin)"
                    stroke="#352839"
                  />
                ))}
              </g>
              <circle
                cx="180"
                cy="180"
                r="44"
                fill="url(#steel)"
                stroke="#F2A654"
                strokeWidth="2"
              />
              <g
                ref={pointer}
                style={{ transformOrigin: '180px 9px', filter: 'drop-shadow(0 3px 3px #000b)' }}
              >
                <path d="M165 5 Q180 -4 195 5 L180 39Z" stroke="#fff3cd" fill="url(#pin)" />
                <circle cx="180" cy="10" r="5" fill="#ff5e4b" stroke="#592b39" />
              </g>
            </svg>
            <button
              aria-label="Girar roda"
              className="btn-action absolute left-1/2 top-[50.68%] aspect-square w-[20%] -translate-x-1/2 -translate-y-1/2 rounded-full text-xs font-black shadow-[0_0_20px_#ff5e4b77]"
              disabled={spinning || (premium ? !premiumSpins : !freeAvailable)}
              onClick={() => handleSpinWheel(false)}
            >
              {spinning ? '•••' : premium ? 'VIP' : 'GIRAR'}
            </button>
          </div>
          {prizeBanner && (
            <div role="status" className="mb-3 text-center text-sm font-bold text-reward">
              {prizeBanner}
            </div>
          )}
          {(premiumSpins > 0 || premium) && (
            <button
              className="mb-3 rounded-full border border-reward/50 px-4 py-2 text-xs text-reward"
              disabled={spinning}
              onClick={() => {
                setPremium(!premium);
                setPlayed(undefined);
                setPrizeBanner(null);
              }}
            >
              {premium ? 'Voltar à roda normal' : `Roda VIP · Prémios 10× · ${premiumSpins} giros`}
            </button>
          )}
          {premium ? (
            <button
              disabled={spinning || !premiumSpins}
              className="btn-action rounded-xl px-5 py-3 text-sm"
              onClick={() => handleSpinWheel(false)}
            >
              Giro VIP · {premiumSpins} disponíveis
            </button>
          ) : (
            <div className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
              <button
                id="btn-wheel-free-spin"
                type="button"
                disabled={spinning || !freeAvailable}
                onClick={() => handleSpinWheel(false)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                  freeAvailable && !spinning
                    ? 'btn-action'
                    : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
                }`}
              >
                <GiftBonusIcon size={16} active />
                <span>{freeAvailable ? `Giro grátis · ${freeRemaining}` : 'Sem giros grátis'}</span>
              </button>

              <button
                id="btn-wheel-diamond-spin"
                type="button"
                disabled={spinning || diamonds < extraCost}
                onClick={() => handleSpinWheel(true)}
                className={`tabular flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                  diamonds >= extraCost && !spinning
                    ? 'btn-action'
                    : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
                }`}
              >
                <DiamondIcon size={15} active />
                <span>Giro Extra ({formatIntPt(extraCost)}◆)</span>
              </button>
            </div>
          )}
        </section>

        {/* 2h Timed Refill Card */}
        <section className="vip-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-reward">
                <TimerClockIcon size={14} active />
                <span>Recarga grátis · 2h</span>
              </span>
              {coinBoost > 1 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-reward/15 px-2 py-0.5 text-[11px] font-semibold text-reward">
                  <BoltBoosterIcon size={12} active />
                  +50% Ativo
                </span>
              )}
            </div>

            <h3 className="mt-3 text-xl font-bold tracking-tight text-white">
              Bónus de Recarga Grátis
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Recarga a cada 2 h. Com saldo inferior a €1,00, o Resgate de Banca dá €250,00 a cada 2 h, até 3 vezes por dia (UTC).
            </p>

            <div className="mt-5 rounded-xl border border-white/[0.08] bg-night p-5 text-center">
              <GoldCoinIcon size={28} active className="mx-auto text-reward" />
              <div className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {refillStatus.isEmergency
                  ? 'Resgate de Banca'
                  : `Prémio Atual • VIP ${vip.name} ${formatMultiplierPt(vip.rewardMultiplier, 2)}`}
              </div>
              <div className="tabular mt-1 text-3xl font-bold text-white">
                +{formatCompactCoins(expectedRefillCoins)}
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
                ? 'btn-action'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
            }`}
          >
            {refillStatus.canRefill ? (
              <>
                <GiftBonusIcon size={16} active />
                <span>
                  {refillStatus.isEmergency ? 'Resgatar Banca' : 'Resgatar Recarga 2h'}
                </span>
              </>
            ) : (
              <>
                <TimerClockIcon size={16} active className="text-reward" />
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
              <Calendar className="h-4 w-4 text-reward" />
              <h3 className="text-lg font-bold tracking-tight text-white">
                Bónus Diário · 7 dias seguidos
              </h3>
            </div>
            <p className="mt-1 text-xs text-muted">
              A partir do nível 50, os prémios acompanham a base VIP do teu nível. Valores multiplicados pelo teu escalão VIP {vip.name} (
              {formatMultiplierPt(vip.rewardMultiplier, 2)}).
            </p>
          </div>

          <button
            id="btn-claim-daily-streak"
            type="button"
            disabled={!dailyAvailable}
            onClick={handleClaimDaily}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              dailyAvailable
                ? 'btn-action'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
            }`}
          >
            {dailyAvailable ? `Resgatar Dia ${nextStreakIdx + 1}` : `Dia ${streakDay} Resgatado ✓`}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {DAILY_STREAK_REWARDS.map((item, idx) => {
            const claimedToday = !dailyAvailable && idx === streakDay - 1;
            const pastClaimed =
              lastDailyClaimDate !== null &&
              ((!dailyAvailable && idx < streakDay) || (dailyAvailable && idx < nextStreakIdx));
            const isCurrent = dailyAvailable && idx === nextStreakIdx;
            const scaledCoins = dailyStreakReward(idx, { level, totalXp, getActiveCoinMultiplier: () => coinBoost }).coins;

            return (
              <div
                key={item.day}
                className={`flex flex-col items-center justify-between rounded-xl border p-3 text-center transition ${
                  isCurrent
                    ? 'border-reward/55 bg-night'
                    : pastClaimed
                      ? 'border-reward/30 bg-night/70 opacity-75'
                      : 'border-white/[0.07] bg-night'
                }`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  {item.label}
                </div>

                <div className="tabular min-w-0 max-w-full overflow-hidden whitespace-nowrap my-2.5 space-y-1">
                  <div className="text-sm font-bold text-white">
                    +{formatCompactCoins(scaledCoins)}
                  </div>
                  <div className="flex items-center justify-center gap-1 text-xs font-semibold text-reward">
                    <DiamondIcon size={12} active />
                    <span>+{formatIntPt(item.diamonds)}</span>
                  </div>
                  {item.booster && (
                    <div className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#CBD5E1]">
                      +1 {BOOSTERS[item.booster].shortLabel}
                    </div>
                  )}
                </div>

                <div className="text-[10px] font-semibold uppercase">
                  {pastClaimed || claimedToday ? (
                    <span className="inline-flex items-center gap-1 text-reward">
                      <Check className="h-3 w-3" /> Feito
                    </span>
                  ) : isCurrent ? (
                    <span className="text-reward">Disponível</span>
                  ) : (
                    <span className="text-muted/60">Bloqueado</span>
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
