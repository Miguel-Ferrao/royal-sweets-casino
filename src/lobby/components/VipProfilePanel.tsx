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
      {/* VIP Status Header */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#111622]">
              <Crown className="h-7 w-7" style={{ color: currentVip.accentColor }} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Clube VIP {currentVip.name}
                </h2>
                <span className="tabular rounded-md border border-[#E5B84B]/35 bg-[#E5B84B]/10 px-2 py-0.5 text-[11px] font-semibold text-[#E5B84B]">
                  {currentVip.rewardMultiplier}× Prémios
                </span>
              </div>
              <p className="tabular mt-1 text-xs text-[#8B95A5]">
                Nível <span className="font-semibold text-white">{level}</span> • XP Total:{' '}
                <span className="font-semibold text-[#E5B84B]">
                  {formatWholeCoins(totalXp)} XP
                </span>{' '}
                • Aposta Máx.:{' '}
                <span className="font-semibold text-white">
                  {formatCoins(maxBetForLevel(level))}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:w-80">
            <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-3">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Nível {level} → {level + 1}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-white">
                {xp}/{xpNextLevel} XP
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#E5B84B]"
                  style={{ width: `${lvlPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-3">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                {nextVip ? `Próximo: ${nextVip.name}` : 'Escalão Máximo'}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-[#E5B84B]">
                {nextVip ? `${formatWholeCoins(nextVip.minTotalXp - totalXp)} XP` : 'ELITE ★'}
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#10B981]"
                  style={{ width: `${vipPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Career Telemetry */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#111622] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8B95A5]">
              <Zap className="h-3.5 w-3.5 text-[#E5B84B]" />
              <span>Rodadas Totais</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">{totalSpins}</div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#111622] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8B95A5]">
              <TrendingUp className="h-3.5 w-3.5 text-[#8B95A5]" />
              <span>Total Apostado</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">
              {formatWholeCoins(totalWagered)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#111622] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8B95A5]">
              <Trophy className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Maior Prémio</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#10B981]">
              {formatCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#111622] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8B95A5]">
              <Gem className="h-3.5 w-3.5 text-[#E5B84B]" />
              <span>Melhor Mult. / ◆</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#E5B84B]">
              {biggestMultiplier > 0 ? `${biggestMultiplier.toFixed(1)}×` : '—'}{' '}
              <span className="text-xs font-semibold text-white">• {diamonds}◆</span>
            </div>
          </div>
        </div>
      </section>

      {/* 6-Tier VIP Ladder */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-[#E5B84B]" />
          <h3 className="text-lg font-bold tracking-tight text-white">
            Escalões VIP (Bronze → Elite)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {VIP_TIERS.map((tier) => {
            const isCurrent = tier.id === currentVip.id;
            const unlocked = totalXp >= tier.minTotalXp;
            return (
              <div
                key={tier.id}
                className={`rounded-xl border p-4 transition ${
                  isCurrent
                    ? 'border-[#E5B84B]/55 bg-[#111622]'
                    : unlocked
                      ? 'border-[#10B981]/25 bg-[#111622]/85'
                      : 'border-white/[0.07] bg-[#111622]/60 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4" style={{ color: tier.accentColor }} />
                    <span className="text-sm font-bold text-white">{tier.name}</span>
                  </div>
                  <span className="tabular rounded-md bg-[#161C2C] px-2 py-0.5 text-xs font-bold text-[#E5B84B] ring-1 ring-white/[0.08]">
                    {tier.rewardMultiplier}×
                  </span>
                </div>

                <div className="tabular mt-2 text-xs text-[#8B95A5]">
                  Requisito:{' '}
                  <span className="font-semibold text-white">
                    {formatWholeCoins(tier.minTotalXp)} XP
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-[#CBD5E1]">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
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
