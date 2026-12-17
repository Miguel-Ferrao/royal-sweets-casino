import { Award, Check, Crown, Gem, Shield, TrendingUp, Trophy, Zap } from 'lucide-react';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  VIP_TIERS,
  getNextVipTier,
  getVipTierForXp,
  maxBetForLevel,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';
import { formatCoins, formatWholeCoins } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';

export function VipProfilePanel() {
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const totalWagered = useWalletStore((s) => s.totalWagered);
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const biggestMultiplier = useWalletStore((s) => s.biggestMultiplier);
  const diamonds = useWalletStore((s) => s.diamonds);

  const level = useProgressionStore((s) => s.level);
  const xp = useProgressionStore((s) => s.xp);
  const totalXp = useProgressionStore((s) => s.totalXp);

  const currentVip = getVipTierForXp(totalXp);
  const nextVip = getNextVipTier(totalXp);
  const xpNextLevel = xpRequiredForLevel(level);
  const lvlPct = Math.min(100, Math.round((xp / xpNextLevel) * 100));

  const vipPct = nextVip
    ? Math.min(
        100,
        Math.round(
          ((totalXp - currentVip.minTotalXp) /
            Math.max(1, nextVip.minTotalXp - currentVip.minTotalXp)) *
            100
        )
      )
    : 100;

  return (
    <div className="space-y-6">
      {/* Player Profile & VIP Status Card */}
      <section className="rounded-3xl border border-amber-300/25 bg-gradient-to-br from-[#192234] via-[#131a28] to-[#0c111b] p-6 shadow-2xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 bg-gradient-to-br ${currentVip.badgeBg} ${currentVip.badgeBorder} shadow-lg`}
            >
              <Crown className="h-8 w-8" style={{ color: currentVip.accentColor }} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-bold text-white">
                  Clube VIP {currentVip.name}
                </h2>
                <span className="rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                  {currentVip.rewardMultiplier}× Prémios Permanentes
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Nível <strong>{level}</strong> • XP Total Acumulado:{' '}
                <strong className="text-amber-300">{formatWholeCoins(totalXp)} XP</strong> •
                Aposta Máxima Desbloqueada:{' '}
                <strong className="text-emerald-300">
                  {formatCoins(maxBetForLevel(level))}
                </strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:w-80">
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Nível {level} → {level + 1}
              </div>
              <div className="mt-1 text-xs font-bold text-white">
                {xp}/{xpNextLevel} XP
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400"
                  style={{ width: `${lvlPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {nextVip ? `Próximo: VIP ${nextVip.name}` : 'Escalão Máximo'}
              </div>
              <div className="mt-1 text-xs font-bold text-cyan-200">
                {nextVip ? `${formatWholeCoins(nextVip.minTotalXp - totalXp)} XP` : 'ELITE ★'}
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-amber-300"
                  style={{ width: `${vipPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Career Telemetry */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/8 bg-[#0e1522] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>Rodadas Totais</span>
            </div>
            <div className="font-display mt-1 text-xl font-bold text-white">
              {totalSpins}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-[#0e1522] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
              <span>Total Apostado</span>
            </div>
            <div className="font-display mt-1 text-xl font-bold text-slate-100">
              {formatWholeCoins(totalWagered)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-[#0e1522] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Trophy className="h-3.5 w-3.5 text-emerald-400" />
              <span>Maior Prémio</span>
            </div>
            <div className="font-display mt-1 text-xl font-bold text-emerald-300">
              {formatCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-[#0e1522] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Gem className="h-3.5 w-3.5 text-cyan-400" />
              <span>Melhor Mult. / ◆</span>
            </div>
            <div className="font-display mt-1 text-xl font-bold text-amber-300">
              {biggestMultiplier > 0 ? `${biggestMultiplier.toFixed(1)}×` : '—'}{' '}
              <span className="text-sm text-cyan-300">• {diamonds}◆</span>
            </div>
          </div>
        </div>
      </section>

      {/* 6-Tier VIP Ladder */}
      <section className="rounded-3xl border border-white/10 bg-[#131b2a] p-6 shadow-xl">
        <div className="mb-5 flex items-center gap-2">
          <Award className="h-5 w-5 text-amber-400" />
          <h3 className="font-display text-xl font-bold text-white">
            Escalões VIP (Bronze → Elite)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {VIP_TIERS.map((tier) => {
            const isCurrent = tier.id === currentVip.id;
            const unlocked = totalXp >= tier.minTotalXp;
            return (
              <div
                key={tier.id}
                className={`rounded-2xl border p-4 transition ${
                  isCurrent
                    ? `bg-gradient-to-br ${tier.badgeBg} ${tier.badgeBorder} shadow-lg`
                    : unlocked
                      ? 'border-emerald-400/25 bg-emerald-500/5'
                      : 'border-white/8 bg-[#0d1420] opacity-80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="h-5 w-5" style={{ color: tier.accentColor }} />
                    <span className="font-display text-lg font-bold text-white">
                      {tier.name}
                    </span>
                  </div>
                  <span className="rounded-lg bg-black/30 px-2.5 py-0.5 font-display text-xs font-bold text-amber-300">
                    {tier.rewardMultiplier}×
                  </span>
                </div>

                <div className="mt-2 text-xs text-slate-400">
                  Requisito:{' '}
                  <strong className="text-slate-200">
                    {formatWholeCoins(tier.minTotalXp)} XP Total
                  </strong>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-slate-300">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
