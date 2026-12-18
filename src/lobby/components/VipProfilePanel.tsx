import { Award, Check, Crown, Gem, Lock, Percent, Shield, TrendingUp, Trophy, Vault, Zap } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  BET_TIER_MILESTONES,
  VIP_TIERS,
  getNextVipTier,
  getVipTierForXp,
  maxBetForLevel,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';
import { formatCoins, formatWholeCoins } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import type { VipVaultModalTab } from './VipVaultModal';

interface VipProfilePanelProps {
  onOpenVault?: (tab?: VipVaultModalTab) => void;
}

export function VipProfilePanel({ onOpenVault }: VipProfilePanelProps) {
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const totalWagered = useWalletStore((s) => s.totalWagered);
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const biggestMultiplier = useWalletStore((s) => s.biggestMultiplier);
  const diamonds = useWalletStore((s) => s.diamonds);
  const vaultBalance = useWalletStore((s) => s.vaultBalance);
  const rakebackBalance = useWalletStore((s) => s.rakebackBalance);

  const level = useProgressionStore((s) => s.level);
  const xp = useProgressionStore((s) => s.xp);
  const totalXp = useProgressionStore((s) => s.totalXp);

  const currentVip = getVipTierForXp(totalXp, level);
  const nextVip = getNextVipTier(totalXp, level);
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
      <section className="neo-glass-cyan relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00E5FF]/60 to-transparent" />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#00E5FF]/35 bg-[#060913]/85 shadow-[0_0_24px_rgba(0,229,255,0.16)]">
              <Crown className="h-7 w-7" style={{ color: currentVip.accentColor }} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-white">
                  Clube VIP {currentVip.name}
                </h2>
                <span className="tabular rounded-md border border-[#E5B84B]/40 bg-[#E5B84B]/12 px-2 py-0.5 text-[11px] font-bold text-[#E5B84B]">
                  {currentVip.rewardMultiplier}× Prémios
                </span>
                <span className="tabular rounded-md border border-[#10B981]/40 bg-[#10B981]/12 px-2 py-0.5 text-[11px] font-bold text-[#10B981]">
                  {(currentVip.rakebackRate * 100).toFixed(1)}% Rakeback
                </span>
              </div>
              <p className="tabular mt-1 text-xs text-[#94A3B8]">
                Nível <span className="font-bold text-[#00E5FF]">{level}</span> • XP Total:{' '}
                <span className="font-semibold text-[#E5B84B]">
                  {formatWholeCoins(totalXp)} XP
                </span>{' '}
                • Aposta Máx.:{' '}
                <span className="font-bold text-white">
                  {formatWholeCoins(maxBetForLevel(level))}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:w-80">
            <div className="rounded-xl border border-[#00E5FF]/18 bg-[#060913]/75 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Nível {level} → {level + 1}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-white">
                {formatWholeCoins(xp)}/{formatWholeCoins(xpNextLevel)} XP
              </div>
              <div className="neo-xp-track mt-1.5 h-1.5 overflow-hidden rounded-full">
                <div
                  className="neo-xp-fill h-full rounded-full"
                  style={{ width: `${Math.max(4, lvlPct)}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#E5B84B]/22 bg-[#060913]/75 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {nextVip ? `Próximo: ${nextVip.name}` : 'Escalão Máximo'}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-[#E5B84B]">
                {nextVip
                  ? `${formatWholeCoins(Math.max(0, nextVip.minTotalXp - totalXp))} XP`
                  : `${currentVip.name.toUpperCase()} ★`}
              </div>
              <div className="neo-xp-track mt-1.5 h-1.5 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#E5B84B]"
                  style={{ width: `${Math.max(4, vipPct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* High Roller Economy Quick Strip: Vault & Rakeback */}
        {onOpenVault && (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenVault('vault');
              }}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E5B84B]/28 bg-[#060913]/80 p-3.5 text-left transition hover:border-[#E5B84B]/55"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]">
                  <Vault className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                    <Lock className="h-3 w-3" />
                    <span>Cofre VIP Protegido</span>
                  </div>
                  <div className="tabular text-base font-extrabold text-white">
                    {formatCoins(vaultBalance)}
                  </div>
                </div>
              </div>
              <span className="rounded-lg border border-[#E5B84B]/35 bg-[#E5B84B]/12 px-2.5 py-1 text-xs font-bold text-[#E5B84B]">
                Gerir
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenVault('rakeback');
              }}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#10B981]/30 bg-[#060913]/80 p-3.5 text-left transition hover:border-[#10B981]/55"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]">
                  <Percent className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
                    Rakeback Acumulado ({(currentVip.rakebackRate * 100).toFixed(1)}%)
                  </div>
                  <div className="tabular text-base font-extrabold text-white">
                    {formatCoins(rakebackBalance)}
                  </div>
                </div>
              </div>
              <span className="btn-primary-emerald rounded-lg px-2.5 py-1 text-xs font-bold">
                Resgatar
              </span>
            </button>
          </div>
        )}

        {/* Career Telemetry */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#060913]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <Zap className="h-3.5 w-3.5 text-[#00E5FF]" />
              <span>Rodadas Totais</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">{totalSpins}</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#060913]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <TrendingUp className="h-3.5 w-3.5 text-[#8B5CF6]" />
              <span>Total Apostado</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">
              {formatWholeCoins(totalWagered)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#060913]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <Trophy className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Maior Prémio</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#10B981]">
              {formatCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#060913]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
              <span>Melhor Mult. / ◆</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#E5B84B]">
              {biggestMultiplier > 0 ? `${biggestMultiplier.toFixed(1)}×` : '—'}{' '}
              <span className="text-xs font-semibold text-[#00E5FF]">• {diamonds}◆</span>
            </div>
          </div>
        </div>
      </section>

      {/* High Roller Progressive Max Bet Ladder (up to 10,000,000) */}
      <section className="neo-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#00E5FF]" />
            <h3 className="text-lg font-bold tracking-tight text-white">
              Escala High Roller — Aposta Máxima por Nível
            </h3>
          </div>
          <span className="tabular rounded-lg border border-[#00E5FF]/30 bg-[#00E5FF]/10 px-2.5 py-1 text-xs font-bold text-[#00E5FF]">
            Atual: {formatWholeCoins(maxBetForLevel(level))}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {BET_TIER_MILESTONES.map((m) => {
            const unlocked = level >= m.minLevel;
            const isCurrent = maxBetForLevel(level) === m.maxBet;
            const isHighRoller = m.minLevel >= 75;
            return (
              <div
                key={m.range}
                className={`rounded-xl border p-3 transition ${
                  isCurrent
                    ? 'border-[#00E5FF]/55 bg-[#00E5FF]/[0.08] shadow-[0_0_20px_rgba(0,229,255,0.12)]'
                    : unlocked
                      ? 'border-[#10B981]/30 bg-[#060913]/75'
                      : isHighRoller
                        ? 'border-[#E5B84B]/18 bg-[#0B0E18]/70 opacity-75'
                        : 'border-white/[0.07] bg-[#060913]/55 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                  <span
                    className={
                      isCurrent
                        ? 'text-[#00E5FF]'
                        : isHighRoller
                          ? 'text-[#E5B84B]'
                          : 'text-[#8B95A5]'
                    }
                  >
                    {m.range}
                  </span>
                  {unlocked && <Check className="h-3 w-3 text-[#10B981]" />}
                </div>
                <div className="tabular mt-1 text-sm font-extrabold text-white">
                  {formatWholeCoins(m.maxBet)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 9-Tier VIP Ladder (Bronze -> Soberano) */}
      <section className="neo-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-[#E5B84B]" />
          <h3 className="text-lg font-bold tracking-tight text-white">
            Escalões VIP (Bronze → Soberano)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {VIP_TIERS.map((tier) => {
            const isCurrent = tier.id === currentVip.id;
            const unlocked = totalXp >= tier.minTotalXp || level >= tier.approxLevel;
            return (
              <div
                key={tier.id}
                className={`rounded-xl border p-4 transition ${
                  isCurrent
                    ? `bg-gradient-to-br ${tier.badgeBg} ${tier.badgeBorder} shadow-[0_0_24px_rgba(229,184,75,0.12)]`
                    : unlocked
                      ? 'border-[#10B981]/28 bg-[#060913]/75'
                      : 'border-white/[0.07] bg-[#060913]/55 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0" style={{ color: tier.accentColor }} />
                    <span className="text-sm font-bold text-white">{tier.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="tabular rounded-md border border-[#10B981]/30 bg-[#10B981]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                      {(tier.rakebackRate * 100).toFixed(1)}% RB
                    </span>
                    <span className="tabular rounded-md border border-[#E5B84B]/25 bg-[#E5B84B]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B]">
                      {tier.rewardMultiplier}×
                    </span>
                  </div>
                </div>

                <div className="tabular mt-2 text-xs text-[#8B95A5]">
                  Requisito:{' '}
                  <span className="font-semibold text-white">
                    {formatWholeCoins(tier.minTotalXp)} XP
                  </span>{' '}
                  <span className="text-[10px] text-[#94A3B8]">
                    (~Nv.{tier.approxLevel})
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
