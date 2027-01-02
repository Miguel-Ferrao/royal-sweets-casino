import { formatCount } from '../../core/formatMoney';
import { formatIntPt, formatMultiplierPt, formatPercentPt } from '../../core/formatPt';
import { getTodayKey, weekKey, useProgressionStore } from '../../core/progression/progressionStore';
import { formatCompactCoins } from '../../core/types/game';
import { Award, Check, Lock, Percent, Shield, TrendingUp } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import {
  BoltBoosterIcon,
  CrownVipIcon,
  DiamondIcon,
  TrophyIcon,
  VaultIcon,
} from '../../core/ui/CasinoIcons';

import {
  BET_TIER_MILESTONES,
  VIP_TIERS, benefits, nextBetTierInfo, cumulativeXpForLevel,
  getNextVipTier,
  getVipTierForXp,
  maxBetForLevel,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';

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

  const next = nextBetTierInfo(level);
  const perks = benefits(level);
  const claim = useProgressionStore(s => s.claimVip);
  const weekly = useProgressionStore(s => s.lastWeekly);
  const daily = useProgressionStore(s => s.lastLegend);
  const currentVip = getVipTierForXp(totalXp, level);
  const nextVip = getNextVipTier(totalXp, level);
  const xpNextLevel = xpRequiredForLevel(level);
  const lvlPct = Math.min(100, Math.round((xp / xpNextLevel) * 100));

  const progressXp = nextVip && nextVip.approxLevel >= 125
    ? cumulativeXpForLevel(level) + xp
    : totalXp;
  const vipPct = nextVip
    ? Math.min(
        100,
        Math.round(
          ((progressXp - currentVip.minTotalXp) /
            Math.max(1, nextVip.minTotalXp - currentVip.minTotalXp)) *
            100
        )
      )
    : 100;

  return (
    <div className="space-y-6">
      {/* VIP Status Header */}
      <section className="neo-glass-cyan relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/60 to-transparent" />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-coral/35 bg-night/85 shadow-[0_0_24px_rgba(58,12,163,0.16)]" style={{ color: currentVip.accentColor }}>
              <CrownVipIcon size={28} active />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-white">
                  {perks.legend ? '✦ Lenda Ferrão' : 'Clube VIP ' + currentVip.name}
                </h2>
                <span className="tabular whitespace-nowrap rounded-md border border-reward/40 bg-reward/12 px-2 py-0.5 text-[11px] font-bold text-reward">
                  {formatMultiplierPt(currentVip.rewardMultiplier, 2)} Prémios
                </span>
                <span className="tabular whitespace-nowrap rounded-md border border-reward/40 bg-reward/12 px-2 py-0.5 text-[11px] font-bold text-reward">
                  {formatPercentPt(currentVip.rakebackRate, 1)} Rakeback
                </span>
              </div>
              <p className="tabular mt-1 text-xs text-muted">
                Nível <span className="font-bold text-coral">{level}</span> • XP Total:{' '}
                <span className="font-semibold text-reward">
                  {formatCount(totalXp)} XP
                </span>{' '}
                • Max Bet{' '}
                <span className="font-bold text-white">
                  {formatCompactCoins(maxBetForLevel(level))}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:w-80 sm:shrink-0">
            <div className="rounded-xl border border-coral/18 bg-night/75 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Nível {level} → {level + 1}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-white">
                {formatCount(xp)}/{formatCount(xpNextLevel)} XP
              </div>
              <div className="neo-xp-track mt-1.5 h-1.5 overflow-hidden rounded-full">
                <div
                  className="neo-xp-fill h-full rounded-full"
                  style={{ width: `${Math.max(4, lvlPct)}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-reward/22 bg-night/75 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {nextVip ? `Próximo: ${nextVip.name}` : 'Escalão Máximo'}
              </div>
              <div className="tabular mt-1 text-xs font-bold text-reward">
                {nextVip
                  ? `${formatCount(Math.max(0, nextVip.minTotalXp - progressXp))} XP`
                  : `${currentVip.name.toUpperCase()} ★`}
              </div>
              <div className="neo-xp-track mt-1.5 h-1.5 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-reward to-reward"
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
              className="flex items-center justify-between gap-3 rounded-xl border border-reward/28 bg-night/80 p-3.5 text-left transition hover:border-reward/55"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-reward/35 bg-reward/12 text-reward">
                  <VaultIcon size={20} active />
                </div>
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-reward">
                    <Lock className="h-3 w-3" />
                    <span>Cofre VIP Protegido</span>
                  </div>
                  <div className="tabular text-base font-extrabold text-white">
                    {formatCompactCoins(vaultBalance)}
                  </div>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-lg border border-reward/35 bg-reward/12 px-2.5 py-1 text-xs font-bold text-reward">
                Gerir
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenVault('rakeback');
              }}
              className="flex items-center justify-between gap-3 rounded-xl border border-reward/30 bg-night/80 p-3.5 text-left transition hover:border-reward/55"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-reward/35 bg-reward/12 text-reward">
                  <Percent className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-reward">
                    Rakeback Acumulado ({formatPercentPt(currentVip.rakebackRate, 1)})
                  </div>
                  <div className="tabular text-base font-extrabold text-white">
                    {formatCompactCoins(rakebackBalance)}
                  </div>
                </div>
              </div>
              <span className="btn-action shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold">
                Resgatar
              </span>
            </button>
          </div>
        )}

        {/* Career Telemetry */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-reward/25 bg-night/80 p-3 text-xs text-reward">
          <span>{perks.freeSpins} {perks.freeSpins === 1 ? 'giro grátis' : 'giros grátis'}/dia · {perks.discount}% desconto · 1 XP/€ · Compra de bónus 0,5 XP/€</span>
          {perks.weekly && <button className="btn-action rounded-lg p-2 disabled:opacity-50" disabled={weekly === weekKey()} onClick={() => claim(true)}>
            Voucher semanal · {weekly === weekKey() ? 'Reclamado' : 'Reclamar'}
          </button>}
          {perks.legend && <button className="btn-action rounded-lg p-2 disabled:opacity-50" disabled={daily === getTodayKey()} onClick={() => claim(false)}>
            {formatCompactCoins(maxBetForLevel(level) * currentVip.rewardMultiplier)} + 250 ◆ · {daily === getTodayKey() ? 'Reclamado' : 'Reclamar hoje'}
          </button>}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-night/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <BoltBoosterIcon size={14} active className="text-coral" />
              <span>Rodadas Totais</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">{formatIntPt(totalSpins)}</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-night/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <TrendingUp className="h-3.5 w-3.5 text-[#8B5CF6]" />
              <span>Total Apostado</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">
              {formatCompactCoins(totalWagered)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-night/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <TrophyIcon size={14} active className="text-reward" />
              <span>Maior Prémio</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-reward">
              {formatCompactCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-night/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <DiamondIcon size={14} active className="text-coral" />
              <span>Melhor Mult. / ◆</span>
            </div>
            <div className="tabular mt-1 text-lg font-bold text-reward">
              {biggestMultiplier > 0 ? formatMultiplierPt(biggestMultiplier, 1) : '—'}{' '}
              <span className="text-xs font-semibold text-coral">• {formatIntPt(diamonds)}◆</span>
            </div>
          </div>
        </div>
      </section>

      {/* High Roller Progressive Max Bet Ladder */}
      <section className="neo-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-coral" />
            <h3 className="text-lg font-bold tracking-tight text-white">
              Aposta base máxima por nível
            </h3>
          </div>
          <span className="tabular rounded-lg border border-coral/30 bg-coral/10 px-2.5 py-1 text-xs font-bold text-coral">
            Atual {formatCompactCoins(maxBetForLevel(level))}
            {next && <> · Nv. {next.unlockLevel} → {formatCompactCoins(next.maxBet)}</>}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {BET_TIER_MILESTONES.map((m) => {
            const unlocked = level >= m.minLevel;
            const isCurrent = maxBetForLevel(level) === m.maxBaseBet;
            const isHighRoller = m.minLevel >= 75;
            return (
              <div
                key={m.range}
                className={`rounded-xl border p-3 transition ${
                  isCurrent
                    ? 'border-coral/55 bg-coral/[0.08] shadow-[0_0_20px_rgba(58,12,163,0.12)]'
                    : unlocked
                      ? 'border-reward/30 bg-night/75'
                      : isHighRoller
                        ? 'border-reward/18 bg-[#0B0E18]/70 opacity-75'
                        : 'border-white/[0.07] bg-night/55 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                  <span
                    className={
                      isCurrent
                        ? 'text-coral'
                        : isHighRoller
                          ? 'text-reward'
                          : 'text-muted'
                    }
                  >
                    {m.range}
                  </span>
                  {unlocked && <Check className="h-3 w-3 text-reward" />}
                </div>
                <div title={formatCompactCoins(m.maxBaseBet)} className="tabular mt-1 text-sm font-extrabold text-white">
                  {formatCompactCoins(m.maxBaseBet)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* VIP */}
      <section className="neo-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-reward" />
          <h3 className="text-lg font-bold tracking-tight text-white">
            Escalões VIP (Bronze → Lenda Ferrão)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {VIP_TIERS.map((tier) => {
            const isCurrent = tier.id === currentVip.id;
            const unlocked = tier.minTotalXp <= currentVip.minTotalXp;
            return (
              <div
                key={tier.id}
                className={`rounded-xl border p-4 transition ${
                  isCurrent
                    ? `bg-gradient-to-br ${tier.badgeBg} ${tier.badgeBorder} shadow-[0_0_24px_rgba(242,166,84,0.12)]`
                    : unlocked
                      ? 'border-reward/28 bg-night/75'
                      : 'border-white/[0.07] bg-night/55 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0" style={{ color: tier.accentColor }} />
                    <span className="text-sm font-bold text-white">{tier.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="tabular whitespace-nowrap rounded-md border border-reward/30 bg-reward/12 px-1.5 py-0.5 text-[10px] font-bold text-reward">
                      {formatPercentPt(tier.rakebackRate, 1)} RB
                    </span>
                    <span className="tabular whitespace-nowrap rounded-md border border-reward/25 bg-reward/10 px-1.5 py-0.5 text-[10px] font-bold text-reward">
                      {formatMultiplierPt(tier.rewardMultiplier, 2)}
                    </span>
                  </div>
                </div>

                <div className="tabular mt-2 text-xs text-muted">
                  Requisito:{' '}
                  <span className="font-semibold text-white">
                    {formatCount(tier.minTotalXp)} XP
                  </span>{' '}
                  <span className="text-[10px] text-muted">
                    {tier.approxLevel < 125 ? `(≈ Nv. ${tier.approxLevel})` :
                      `(Nv. ${tier.approxLevel} · ${formatCompactCoins(maxBetForLevel(tier.approxLevel))} de base)`}
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-[#CBD5E1]">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-reward" />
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
