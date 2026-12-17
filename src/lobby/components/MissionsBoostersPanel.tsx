import {
  CheckCircle2,
  Coins,
  Gem,
  Gift,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import {
  BOOSTERS,
  DAILY_CHEST_REWARD,
  MISSION_REROLL_COST_DIAMONDS,
  MISSION_SET_REFRESH_COST_DIAMONDS,
  type BoosterType,
} from '../../core/progression/missionsConfig';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { getVipTierForXp } from '../../core/progression/vipConfig';
import { formatWholeCoins } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';

function formatMinSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MissionsBoostersPanel() {
  const diamonds = useWalletStore((s) => s.diamonds);
  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const inventory = useProgressionStore((s) => s.inventory);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const totalXp = useProgressionStore((s) => s.totalXp);

  const claimMission = useProgressionStore((s) => s.claimMission);
  const rerollMission = useProgressionStore((s) => s.rerollMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const refreshMissionSet = useProgressionStore((s) => s.refreshMissionSet);
  const buyBooster = useProgressionStore((s) => s.buyBooster);
  const activateBooster = useProgressionStore((s) => s.activateBooster);
  const getActiveCoinMultiplier = useProgressionStore((s) => s.getActiveCoinMultiplier);

  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vip = getVipTierForXp(totalXp);
  const coinBoost = getActiveCoinMultiplier(now);
  const claimedCount = missions.filter((m) => m.claimed).length;
  const canOpenDailyChest = claimedCount === 3 && !dailyChestClaimed;

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 3500);
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-2xl border border-amber-300/35 bg-amber-400/15 px-4 py-3 text-sm font-semibold text-amber-100">
          {notice}
        </div>
      )}

      {/* Daily Missions Section */}
      <section className="rounded-3xl border border-white/10 bg-[#131b2a] p-6 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-amber-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Missões Diárias ({claimedCount}/3)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Progresso atualizado em tempo real pelo Event Bus em todas as slots.
              Completa as 3 missões para abrir o <strong>Baú Diário</strong>!
            </p>
          </div>

          {dailyChestClaimed && (
            <button
              type="button"
              disabled={diamonds < MISSION_SET_REFRESH_COST_DIAMONDS}
              onClick={() => {
                const res = refreshMissionSet();
                if (res.ok) {
                  audioManager.play('click');
                  flash('Novo conjunto de 3 missões diárias ativado!');
                } else {
                  flash('Diamantes insuficientes.');
                }
              }}
              className="flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Novas Missões ({MISSION_SET_REFRESH_COST_DIAMONDS} ◆)</span>
            </button>
          )}
        </div>

        {/* 3 Active Mission Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const scaledCoins = Math.round(m.rewardCoins * coinBoost);

            return (
              <div
                key={m.uid}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  m.completed && !m.claimed
                    ? 'border-emerald-400/60 bg-emerald-500/10 shadow-lg shadow-emerald-500/10'
                    : m.claimed
                      ? 'border-white/8 bg-[#0d1420]/70 opacity-75'
                      : 'border-white/10 bg-[#0e1523]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-white">
                      {m.title}
                    </h3>
                    {!m.claimed && !m.completed && (
                      <button
                        type="button"
                        disabled={diamonds < MISSION_REROLL_COST_DIAMONDS}
                        onClick={() => {
                          const res = rerollMission(m.uid);
                          if (res.ok) {
                            audioManager.play('click');
                            flash('Missão renovada!');
                          }
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:bg-white/10 disabled:opacity-35"
                        title={`Trocar missão por ${MISSION_REROLL_COST_DIAMONDS} Diamantes`}
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        <span>{MISSION_REROLL_COST_DIAMONDS} ◆</span>
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{m.description}</p>

                  {/* Progress Bar */}
                  <div className="mt-4">
                    <div className="mb-1 flex justify-between text-[11px] font-semibold">
                      <span className="text-slate-300">Progresso</span>
                      <span className="text-amber-200">
                        {formatWholeCoins(m.progress)} / {formatWholeCoins(m.target)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          m.completed
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                            : 'bg-gradient-to-r from-amber-400 to-rose-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/8 pt-3">
                  <div className="flex items-center gap-2.5 text-xs font-bold">
                    <span className="flex items-center gap-1 text-amber-300">
                      <Coins className="h-3.5 w-3.5" />+{formatWholeCoins(scaledCoins)}
                    </span>
                    <span className="flex items-center gap-1 text-cyan-300">
                      <Gem className="h-3.5 w-3.5" />+{m.rewardDiamonds}
                    </span>
                  </div>

                  {m.claimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" /> Resgatada
                    </span>
                  ) : m.completed ? (
                    <button
                      type="button"
                      onClick={() => {
                        const res = claimMission(m.uid);
                        if (res.ok) {
                          audioManager.play('free_spins_trigger');
                          flash(
                            `Missão concluída: +${formatWholeCoins(res.coins ?? 0)} Moedas e +${res.diamonds ?? 0} Diamantes!`
                          );
                        }
                      }}
                      className="btn-candy-spin rounded-xl px-3.5 py-1.5 font-display text-xs font-bold text-slate-950"
                    >
                      Resgatar
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">
                      {pct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Daily Chest Banner */}
        <div
          className={`mt-5 flex flex-col items-center justify-between gap-4 rounded-2xl border p-4 sm:flex-row ${
            canOpenDailyChest
              ? 'border-amber-300 bg-gradient-to-r from-amber-500/20 via-rose-500/15 to-amber-500/20'
              : 'border-white/10 bg-[#0d1420]'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Gift className="h-6 w-6" />
            </div>
            <div>
              <div className="font-display text-base font-bold text-white">
                Baú Diário de Missões
              </div>
              <div className="text-xs text-slate-300">
                Recompensa:{' '}
                <strong className="text-amber-300">
                  +{formatWholeCoins(DAILY_CHEST_REWARD.coins * vip.rewardMultiplier * coinBoost)}{' '}
                  Moedas
                </strong>
                ,{' '}
                <strong className="text-cyan-300">
                  +{DAILY_CHEST_REWARD.diamonds} Diamantes
                </strong>{' '}
                e <strong className="text-sky-300">1× XP 2× (15 min)</strong>.
              </div>
            </div>
          </div>

          <button
            id="btn-claim-daily-chest"
            type="button"
            disabled={!canOpenDailyChest}
            onClick={() => {
              const res = claimDailyChest();
              if (res.ok) {
                audioManager.play('big_win');
                flash(
                  `Baú Diário aberto! +${formatWholeCoins(res.coins ?? 0)} Moedas, +${res.diamonds ?? 0} Diamantes e +1 XP 2×!`
                );
              }
            }}
            className={`shrink-0 rounded-2xl px-5 py-2.5 font-display text-sm font-bold transition ${
              canOpenDailyChest
                ? 'btn-candy-gold text-slate-950'
                : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
            }`}
          >
            {dailyChestClaimed
              ? 'Baú Aberto ✓'
              : canOpenDailyChest
                ? 'Abrir Baú Diário'
                : `Completa ${3 - claimedCount} Missões`}
          </button>
        </div>
      </section>

      {/* Boosters Inventory & Diamond Shop */}
      <section className="rounded-3xl border border-white/10 bg-[#131b2a] p-6 shadow-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-cyan-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Inventário & Loja de Boosters
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Usa os teus <strong>Diamantes</strong> para comprar Boosters ou ativa os que
              ganhaste em Missões, Baús e na Roda da Fortuna.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-sm font-bold text-cyan-200">
            <Gem className="h-4 w-4 text-cyan-300" />
            <span>{diamonds} Diamantes</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(['xp_2x', 'coins_50'] as BoosterType[]).map((type) => {
            const def = BOOSTERS[type];
            const stock = inventory[type] ?? 0;
            const exp = activeBoosters[type];
            const remainingMs = exp && exp > now ? exp - now : 0;

            return (
              <div
                key={type}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0e1523] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${def.accentClass} text-slate-950 shadow-lg`}
                    >
                      {type === 'xp_2x' ? (
                        <Sparkles className="h-6 w-6" />
                      ) : (
                        <Coins className="h-6 w-6" />
                      )}
                    </div>
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        {def.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400">{def.description}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-bold text-amber-200">
                    Stock: {stock}
                  </span>
                </div>

                {remainingMs > 0 && (
                  <div className="mt-3 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200">
                    Ativo agora — tempo restante: {formatMinSec(remainingMs)}
                  </div>
                )}

                <div className="mt-4 flex gap-2.5">
                  <button
                    id={`btn-activate-${type}`}
                    type="button"
                    disabled={stock <= 0}
                    onClick={() => {
                      const res = activateBooster(type);
                      if (res.ok) {
                        audioManager.play('free_spins_trigger');
                        flash(`${def.name} ativado! +15 minutos adicionados.`);
                      }
                    }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 font-display text-xs font-bold transition ${
                      stock > 0
                        ? 'btn-candy-spin text-slate-950'
                        : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-500'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>{remainingMs > 0 ? 'Prolongar (+15m)' : 'Ativar'}</span>
                  </button>

                  <button
                    id={`btn-buy-${type}`}
                    type="button"
                    disabled={diamonds < def.diamondCost}
                    onClick={() => {
                      const res = buyBooster(type);
                      if (res.ok) {
                        audioManager.play('click');
                        flash(`Compraste 1× ${def.name}!`);
                      } else {
                        flash('Diamantes insuficientes.');
                      }
                    }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 font-display text-xs font-bold transition ${
                      diamonds >= def.diamondCost
                        ? 'btn-candy-gold text-slate-950'
                        : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-500'
                    }`}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Comprar ({def.diamondCost} ◆)</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
