import {
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Gem,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { pluralPt } from '../../core/formatPt';
import type { WinRecordMode } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  ACHIEVEMENTS_CATALOG,
  type AchievementDefinition,
} from '../../core/progression/vipEconomyConfig';
import {
  CASINO_GAMES,
  formatCoins,
  formatCompactCoins,
} from '../../core/types/game';
import { CrownVipIcon, TrophyIcon } from '../../core/ui/CasinoIcons';
import { NotificationBadge } from '../../core/ui/NotificationBadge';
import { useWalletStore } from '../../core/wallet/walletStore';

export type RecordsModalTab = 'records' | 'achievements';

interface RecordsAchievementsModalProps {
  open: boolean;
  initialTab?: RecordsModalTab;
  onClose: () => void;
}

const MODE_LABELS: Record<WinRecordMode, { label: string; cls: string }> = {
  base: {
    label: 'Base',
    cls: 'border-white/[0.12] bg-white/[0.05] text-[#CBD5E1]',
  },
  free_spins: {
    label: 'Free Spins',
    cls: 'border-coral/35 bg-coral/12 text-coral',
  },
  super_bonus: {
    label: 'Super Bónus',
    cls: 'border-reward/45 bg-reward/15 text-reward',
  },
};

function formatMult(mult: number): string {
  if (!Number.isFinite(mult) || mult <= 0) return '0×';
  if (mult >= 100) return `${Math.round(mult).toLocaleString('pt-PT')}×`;
  return `${mult.toFixed(2).replace('.', ',')}×`;
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatProgressValue(def: AchievementDefinition, value: number): string {
  const clamped = Math.min(value, def.target);
  if (def.unit === 'mult') {
    return `${Math.floor(clamped).toLocaleString('pt-PT')}× / ${def.target.toLocaleString('pt-PT')}×`;
  }
  if (def.unit === 'coins') {
    return `${formatCompactCoins(clamped)} / ${formatCompactCoins(def.target)}`;
  }
  return `${Math.floor(clamped).toLocaleString('pt-PT')} / ${def.target.toLocaleString('pt-PT')}`;
}

export function RecordsAchievementsModal(props: RecordsAchievementsModalProps) {
  return props.open ? <RecordsAchievementsModalBody key={props.initialTab} {...props} /> : null;
}

function RecordsAchievementsModalBody({
  open,
  initialTab = 'records',
  onClose,
}: RecordsAchievementsModalProps) {
  const totalWagered = useWalletStore((s) => s.totalWagered);
  const totalWon = useWalletStore((s) => s.totalWon);
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const biggestWin = useWalletStore((s) => s.biggestWin);

  const records = useProgressionStore((s) => s.records);
  const achievements = useProgressionStore((s) => s.achievements);
  const claimAchievement = useProgressionStore((s) => s.claimAchievement);
  const evaluateAchievements = useProgressionStore((s) => s.evaluateAchievements);

  const [tab, setTab] = useState<RecordsModalTab>(initialTab);
  const [sortBy, setSortBy] = useState<'multiplier' | 'win'>('multiplier');
  const [claimBanner, setClaimBanner] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      evaluateAchievements({ silent: true });
    }
  }, [open, initialTab, evaluateAchievements]);

  const gameTitleMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const g of CASINO_GAMES) {
      map[g.id] = g.title;
    }
    return map;
  }, []);

  const top10 = useMemo(() => {
    const list = [...(records.topWins ?? [])];
    if (sortBy === 'multiplier') {
      list.sort((a, b) => b.multiplier - a.multiplier || b.win - a.win);
    } else {
      list.sort((a, b) => b.win - a.win || b.multiplier - a.multiplier);
    }
    return list.slice(0, 10);
  }, [records.topWins, sortBy]);

  const bestOverallMultiplier = useMemo(() => {
    let best = 0;
    for (const e of records.topWins ?? []) {
      if (e.multiplier > best) best = e.multiplier;
    }
    for (const st of Object.values(records.perSlot ?? {})) {
      if (st.bestMultiplier > best) best = st.bestMultiplier;
    }
    return best;
  }, [records.topWins, records.perSlot]);

  const claimableCount = useMemo(
    () =>
      ACHIEVEMENTS_CATALOG.filter((def) => {
        const st = achievements[def.id];
        return Boolean(st && st.unlockedAt && !st.claimed);
      }).length,
    [achievements]
  );

  const completedCount = useMemo(
    () =>
      ACHIEVEMENTS_CATALOG.filter((def) => Boolean(achievements[def.id]?.unlockedAt))
        .length,
    [achievements]
  );

  if (!open) return null;

  const playableSlots = CASINO_GAMES.filter((g) => g.status === 'playable');

  const handleClaim = (def: AchievementDefinition) => {
    const res = claimAchievement(def.id);
    if (!res.ok) return;
    audioManager.play('free_spins_trigger');
    setClaimBanner(
      `Conquista "${def.title}" resgatada: +${pluralPt(res.diamonds ?? def.rewardDiamonds, 'Diamante', 'Diamantes')}!`
    );
  };

  return (
    <div
      id="records-achievements-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-reward/26 shadow-[0_24px_80px_rgba(0,0,0,0.8)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-reward/70 to-transparent" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-reward/38 bg-reward/12 text-reward">
              <TrophyIcon size={20} active />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                Hall of Fame & Conquistas
              </h2>
              <p className="text-xs text-muted">
                Mural de recordes da tua conta e troféus permanentes com prémios em Diamantes
              </p>
            </div>
          </div>

          <button
            id="records-modal-close-btn"
            type="button"
            onClick={onClose}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
            aria-label="Fechar Recordes"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] bg-night/80 p-2 sm:px-5">
          <button
            id="records-tab-records"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setTab('records');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              tab === 'records'
                ? 'border border-reward/42 bg-panel text-white shadow-[0_0_16px_rgba(242,166,84,0.14)]'
                : 'border border-transparent text-muted hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <CrownVipIcon
              size={15}
              active={tab === 'records'}
              className={tab === 'records' ? 'text-reward' : 'text-muted'}
            />
            <span>Hall of Fame (Recordes)</span>
          </button>

          <button
            id="records-tab-achievements"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setTab('achievements');
            }}
            className={`relative flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              tab === 'achievements'
                ? 'border border-coral/42 bg-panel text-white shadow-[0_0_16px_rgba(58,12,163,0.14)]'
                : 'border border-transparent text-muted hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <Award
              className={`h-3.5 w-3.5 ${
                tab === 'achievements' ? 'text-coral' : 'text-muted'
              }`}
            />
            <span>
              Conquistas ({completedCount}/{ACHIEVEMENTS_CATALOG.length})
            </span>
            <NotificationBadge
              count={claimableCount}
              tone="gold"
              cutout="none"
              placement="inline"
            />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {claimBanner && (
            <div
              id="achievement-claim-banner"
              className="flex items-center gap-2 rounded-xl border border-reward/40 bg-reward/12 px-3.5 py-2.5 text-xs font-semibold text-reward"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-reward" />
              <span>{claimBanner}</span>
            </div>
          )}

          {/* TAB 1: HALL OF FAME & RECORDS */}
          {tab === 'records' && (
            <>
              {/* Global Summary KPI Grid */}
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
                    Resumo Global da Conta
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Total Apostado
                    </div>
                    <div
                      id="records-total-wagered"
                      className="tabular mt-1 text-sm font-bold text-white"
                      title={formatCoins(totalWagered)}
                    >
                      {formatCompactCoins(totalWagered)}
                    </div>
                  </div>
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Total Ganho
                    </div>
                    <div
                      id="records-total-won"
                      className="tabular mt-1 text-sm font-bold text-reward"
                      title={formatCoins(totalWon)}
                    >
                      {formatCompactCoins(totalWon)}
                    </div>
                  </div>
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Total de Spins
                    </div>
                    <div
                      id="records-total-spins"
                      className="tabular mt-1 text-sm font-bold text-white"
                    >
                      {totalSpins.toLocaleString('pt-PT')}
                    </div>
                  </div>
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Maior Ganho
                    </div>
                    <div
                      id="records-biggest-win"
                      className="tabular mt-1 text-sm font-bold text-reward"
                      title={formatCoins(biggestWin)}
                    >
                      {formatCompactCoins(biggestWin)}
                    </div>
                  </div>
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Maior Mult.
                    </div>
                    <div
                      id="records-best-mult"
                      className="tabular mt-1 text-sm font-bold text-coral"
                    >
                      {formatMult(bestOverallMultiplier)}
                    </div>
                  </div>
                  <div className="neo-glass rounded-xl p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Bónus Jogados
                    </div>
                    <div
                      id="records-total-bonuses"
                      className="tabular mt-1 text-sm font-bold text-[#A78BFA]"
                    >
                      {(records.totalBonusSessions ?? 0).toLocaleString('pt-PT')}
                    </div>
                  </div>
                </div>
              </section>

              {/* Top 10 Hall of Fame */}
              <section>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-reward" />
                    <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-white">
                      Top 10 Melhores Jogadas
                    </h3>
                  </div>

                  <div className="inline-flex rounded-lg border border-white/[0.1] bg-night/90 p-0.5 text-[11px]">
                    <button
                      id="records-sort-mult"
                      type="button"
                      onClick={() => {
                        audioManager.play('click');
                        setSortBy('multiplier');
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold transition ${
                        sortBy === 'multiplier'
                          ? 'bg-reward/20 text-reward'
                          : 'text-muted hover:text-white'
                      }`}
                    >
                      Maior Multiplicador (×)
                    </button>
                    <button
                      id="records-sort-win"
                      type="button"
                      onClick={() => {
                        audioManager.play('click');
                        setSortBy('win');
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold transition ${
                        sortBy === 'win'
                          ? 'bg-reward/20 text-reward'
                          : 'text-muted hover:text-white'
                      }`}
                    >
                      Maior Valor (Euros virtuais)
                    </button>
                  </div>
                </div>

                {top10.length === 0 ? (
                  <div className="neo-glass rounded-xl p-6 text-center text-xs text-muted">
                    Ainda sem prémios registados nesta sessão. Faz um spin em qualquer slot
                    para inaugurar o teu Hall of Fame!
                  </div>
                ) : (
                  <div className="neo-glass overflow-x-auto rounded-xl">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-3.5 py-2.5">#</th>
                          <th className="px-3 py-2.5">Slot</th>
                          <th className="px-3 py-2.5">Modo</th>
                          <th className="px-3 py-2.5 text-right">Mult.</th>
                          <th className="px-3 py-2.5 text-right">Ganho</th>
                          <th className="px-3 py-2.5 text-right">Aposta</th>
                          <th className="px-3.5 py-2.5 text-right">Data</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {top10.map((entry, index) => {
                          const modeMeta = MODE_LABELS[entry.mode] ?? MODE_LABELS.base;
                          return (
                            <tr
                              key={entry.id}
                              className="transition hover:bg-white/[0.025]"
                            >
                              <td className="tabular px-3.5 py-2.5 font-bold text-muted">
                                {index === 0 ? (
                                  <span className="text-reward">#1</span>
                                ) : index === 1 ? (
                                  <span className="text-[#CBD5E1]">#2</span>
                                ) : index === 2 ? (
                                  <span className="text-[#D97706]">#3</span>
                                ) : (
                                  `#${index + 1}`
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-white">
                                {gameTitleMap[entry.gameId] ?? entry.gameId}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${modeMeta.cls}`}
                                >
                                  {modeMeta.label}
                                </span>
                              </td>
                              <td className="tabular px-3 py-2.5 text-right font-extrabold text-coral">
                                {formatMult(entry.multiplier)}
                              </td>
                              <td className="tabular px-3 py-2.5 text-right font-bold text-reward">
                                {formatCoins(entry.win)}
                              </td>
                              <td className="tabular px-3 py-2.5 text-right text-muted">
                                {formatCoins(entry.bet)}
                              </td>
                              <td className="tabular px-3.5 py-2.5 text-right text-[11px] text-[#64748B]">
                                {formatDateTime(entry.timestamp)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Per-Slot Compact Record Cards */}
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <Coins className="h-4 w-4 text-coral" />
                  <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-white">
                    Recordes por Slot
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {playableSlots.map((slot) => {
                    const stats = records.perSlot?.[slot.id] ?? {
                      bestMultiplier: 0,
                      biggestWin: 0,
                      spins: 0,
                    };
                    return (
                      <div
                        key={slot.id}
                        className="neo-glass flex items-center gap-3 rounded-xl p-3"
                      >
                        <img
                          src={slot.thumbnail}
                          alt={slot.title}
                          className="h-14 w-14 shrink-0 rounded-lg border border-white/[0.1] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-white">
                            {slot.title}
                          </div>
                          <div className="mt-1.5 grid grid-cols-3 gap-1 text-[10px]">
                            <div>
                              <div className="text-muted">Melhor ×</div>
                              <div className="tabular font-bold text-coral">
                                {formatMult(stats.bestMultiplier)}
                              </div>
                            </div>
                            <div>
                              <div className="text-muted">Maior Prémio</div>
                              <div
                                className="tabular font-bold text-reward"
                                title={formatCoins(stats.biggestWin)}
                              >
                                {formatCompactCoins(stats.biggestWin)}
                              </div>
                            </div>
                            <div>
                              <div className="text-muted">Spins</div>
                              <div className="tabular font-bold text-white">
                                {stats.spins.toLocaleString('pt-PT')}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* TAB 2: CONQUISTAS DE CAÇADOR (12 TROPHIES) */}
          {tab === 'achievements' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ACHIEVEMENTS_CATALOG.map((def) => {
                const st = achievements[def.id] ?? {
                  progress: 0,
                  unlockedAt: null,
                  claimed: false,
                };
                const unlocked = Boolean(st.unlockedAt);
                const claimed = Boolean(st.claimed);
                const pct = Math.min(
                  100,
                  Math.round((Math.min(st.progress, def.target) / def.target) * 100)
                );

                return (
                  <div
                    key={def.id}
                    id={`achievement-card-${def.id}`}
                    className={`neo-glass flex flex-col justify-between gap-3 rounded-xl p-4 transition ${
                      unlocked && !claimed
                        ? 'border-reward/50 shadow-[0_0_24px_rgba(242,166,84,0.14)]'
                        : claimed
                          ? 'border-reward/28 opacity-90'
                          : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                              claimed
                                ? 'border-reward/40 bg-reward/14 text-reward'
                                : unlocked
                                  ? 'border-reward/45 bg-reward/16 text-reward'
                                  : 'border-white/[0.1] bg-white/[0.04] text-muted'
                            }`}
                          >
                            {claimed ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : (
                              <TrophyIcon size={16} active />
                            )}
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-white sm:text-sm">
                              {def.title}
                            </h3>
                            <p className="text-[11px] leading-snug text-muted">
                              {def.description}
                            </p>
                          </div>
                        </div>

                        <span className="tabular inline-flex shrink-0 items-center gap-1 rounded-lg border border-coral/32 bg-coral/12 px-2 py-0.5 text-[11px] font-bold text-coral">
                          <Gem className="h-3 w-3 text-coral" />+{def.rewardDiamonds}
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div>
                        <div className="mb-1 flex items-center justify-between text-[10px]">
                          <span className="tabular font-medium text-muted">
                            {formatProgressValue(def, st.progress)}
                          </span>
                          <span className="tabular font-semibold text-white">{pct}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              claimed
                                ? 'bg-reward'
                                : unlocked
                                  ? 'bg-reward'
                                  : 'neo-xp-fill'
                            }`}
                            style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end">
                      {claimed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-reward">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resgatado
                        </span>
                      ) : unlocked ? (
                        <button
                          id={`claim-achievement-${def.id}`}
                          type="button"
                          onClick={() => handleClaim(def)}
                          className="btn-action inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold"
                        >
                          <Gem className="h-3.5 w-3.5" />
                          <span>Resgatar +{def.rewardDiamonds}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-[#64748B]">
                          Em progresso
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
