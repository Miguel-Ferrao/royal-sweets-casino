import { formatMissionProgress } from '../../core/formatMoney';
import { formatIntPt, pluralPt } from '../../core/formatPt';
import {
  CheckCircle2,
  RefreshCw,
  ShoppingBag,
  Sparkles,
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
import { missionReward, maxBetForLevel, shopPrice, getVipTierForXp } from '../../core/progression/vipConfig';
import { formatWholeCoins, formatCompactCoins } from '../../core/types/game';
import {
  BoltBoosterIcon,
  DiamondIcon,
  GiftBonusIcon,
  GoldCoinIcon,
  MissionsIcon,
} from '../../core/ui/CasinoIcons';
import { pushToast } from '../../core/ui/toastBus';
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

  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const level = useProgressionStore(s => s.level);
  const vip = getVipTierForXp(totalXp, level);
  const coinBoost = getActiveCoinMultiplier(now);
  const claimedCount = missions.filter((m) => m.claimed).length;
  const remainingMissions = Math.max(0, 3 - claimedCount);
  const canOpenDailyChest = claimedCount === 3 && !dailyChestClaimed;

  const notify = (
    title: string,
    detail: string,
    tone: 'emerald' | 'coral' | 'gold' = 'emerald',
    icon: 'gift' | 'mission' | 'diamond' | 'check' = 'check'
  ) => {
    pushToast({
      tone,
      kicker: tone === 'coral' ? 'Aviso' : 'Recompensa',
      title,
      detail,
      icon,
    });
  };

  return (
    <div className="space-y-6">
      {/* Daily Missions */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <MissionsIcon size={18} active className="text-reward" />
              <h2 className="tabular text-lg font-bold tracking-tight text-white sm:text-xl">
                Missões Diárias ({claimedCount}/3)
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Progresso sincronizado automaticamente em todas as slots. Completa as 3 para
              abrir o Baú Diário.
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
                  notify('Missões renovadas', 'Novo conjunto de 3 missões ativado.', 'gold', 'mission');
                } else {
                  notify('Diamantes insuficientes', 'Acumula mais diamantes para renovar.', 'coral', 'diamond');
                }
              }}
              className="btn-ghost-dark flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5 text-reward" />
              <span>Renovar ({formatIntPt(MISSION_SET_REFRESH_COST_DIAMONDS)}◆)</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const { coins: scaledCoins, diamonds: gems } = missionReward(m, { level, totalXp, getActiveCoinMultiplier });

            return (
              <div
                key={m.uid}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  m.completed && !m.claimed
                    ? 'border-reward/50 bg-night'
                    : m.claimed
                      ? 'border-white/[0.06] bg-night/60 opacity-65'
                      : 'border-white/[0.08] bg-night'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">{m.title}</h3>
                    {!m.claimed && !m.completed && (
                      <button
                        type="button"
                        disabled={diamonds < MISSION_REROLL_COST_DIAMONDS}
                        onClick={() => {
                          const res = rerollMission(m.uid);
                          if (res.ok) {
                            audioManager.play('click');
                            notify('Missão substituída', 'Foi atribuído um novo objetivo diário.', 'gold', 'mission');
                          }
                        }}
                        className="btn-ghost-dark flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold disabled:opacity-35"
                        title={`Trocar missão (${formatIntPt(MISSION_REROLL_COST_DIAMONDS)} Diamantes)`}
                      >
                        <RefreshCw className="h-2.5 w-2.5 text-reward" />
                        <span className="tabular">{formatIntPt(MISSION_REROLL_COST_DIAMONDS)}◆</span>
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted">{m.description}</p>

                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-[11px]">
                      <span className="text-muted">Progresso</span>
                      <span className="tabular font-semibold text-white">
                        {formatMissionProgress(m)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-reward transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                  <div className="tabular flex items-center gap-2.5 text-xs font-semibold">
                    <span title={formatWholeCoins(scaledCoins)} className="flex items-center gap-1 text-reward">
                      <GoldCoinIcon size={14} active />+{formatCompactCoins(scaledCoins)}
                    </span>
                    <span className="flex items-center gap-1 text-white">
                      <DiamondIcon size={13} active className="text-reward" />+{formatIntPt(gems)}
                    </span>
                  </div>

                  {m.claimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-reward">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resgatada
                    </span>
                  ) : m.completed ? (
                    <button
                      type="button"
                      onClick={() => {
                        const res = claimMission(m.uid);
                        if (res.ok) {
                          audioManager.play('free_spins_trigger');
                          notify(
                            'Missão resgatada',
                            `+${formatWholeCoins(res.coins ?? 0)} e +${formatIntPt(res.diamonds ?? 0)} Diamantes.`,
                            'emerald',
                            'gift'
                          );
                        }
                      }}
                      className="btn-action rounded-lg px-3 py-1.5 text-xs font-bold"
                    >
                      Resgatar
                    </button>
                  ) : (
                    <span className="tabular text-[11px] font-medium text-muted">
                      {pct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Daily Chest */}
        <div
          className={`mt-5 flex flex-col items-center justify-between gap-4 rounded-xl border p-4 sm:flex-row ${
            canOpenDailyChest
              ? 'border-reward/45 bg-night'
              : 'border-white/[0.08] bg-night'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-reward/30 bg-reward/10 text-reward">
              <GiftBonusIcon size={20} active />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Baú Diário de Missões</div>
              <div className="tabular mt-0.5 text-xs text-muted">
                <span className="font-semibold text-reward">
                  +{formatCompactCoins(Math.max(level >= 50 ? maxBetForLevel(level) / 5 : 0, DAILY_CHEST_REWARD.coins) * vip.rewardMultiplier * coinBoost)}{' '}
                  Euros virtuais
                </span>{' '}
                • <span className="font-semibold text-white">+{formatIntPt(Math.round(DAILY_CHEST_REWARD.diamonds * vip.rewardMultiplier))}◆</span>{' '}
                • 1× XP 2× (15 min)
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
                notify(
                  'Baú Diário aberto',
                  `+${formatWholeCoins(res.coins ?? 0)}, +${formatIntPt(res.diamonds ?? 0)}◆ e +1 XP 2×.`,
                  'emerald',
                  'gift'
                );
              }
            }}
            className={`shrink-0 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              canOpenDailyChest
                ? 'btn-action'
                : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-muted'
            }`}
          >
            {dailyChestClaimed
              ? 'Baú Aberto ✓'
              : canOpenDailyChest
                ? 'Abrir Baú Diário'
                : `${remainingMissions === 1 ? 'Falta' : 'Faltam'} ${pluralPt(remainingMissions, 'missão', 'missões')}`}
          </button>
        </div>
      </section>

      {/* Boosters Inventory & Shop */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <BoltBoosterIcon size={18} active className="text-reward" />
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                Inventário & Loja de Boosters
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Ativa Boosters do teu inventário ou adquire extras com Diamantes.
            </p>
          </div>
          <div className="tabular inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-night px-3 py-1.5 text-xs font-semibold text-white">
            <DiamondIcon size={14} active className="text-reward" />
            <span>{formatIntPt(diamonds)} Diamantes</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(Object.keys(BOOSTERS) as BoosterType[]).map((type) => {
            const def = BOOSTERS[type];
            const stock = inventory[type] ?? 0;
            const exp = activeBoosters[type];
            const remainingMs = exp && exp > now ? exp - now : 0;

            return (
              <div
                key={type}
                className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-night p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-reward/30 bg-reward/10 text-reward">
                      {type === 'xp_2x' ? (
                        <Sparkles className="h-5 w-5" />
                      ) : (
                        <GoldCoinIcon size={20} active />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">{def.name}</h3>
                      <p className="mt-0.5 text-xs text-muted">{def.description}</p>
                    </div>
                  </div>
                  <span className="tabular shrink-0 whitespace-nowrap rounded-md border border-white/[0.08] bg-panel px-2.5 py-1 text-xs font-semibold text-white">
                    Stock: {formatIntPt(stock)}
                  </span>
                </div>

                {remainingMs > 0 && (
                  <div className="tabular mt-3 rounded-lg border border-reward/30 bg-reward/10 px-3 py-1.5 text-xs font-semibold text-reward">
                    Ativo — tempo restante: {formatMinSec(remainingMs)}
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    id={`btn-activate-${type}`}
                    type="button"
                    disabled={stock <= 0}
                    onClick={() => {
                      const res = activateBooster(type);
                      if (res.ok) {
                        audioManager.play('free_spins_trigger');
                        notify(`${def.name} ativado`, 'Duração prolongada em +15 minutos.', 'emerald', 'check');
                      }
                    }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                      stock > 0
                        ? 'btn-action'
                        : 'cursor-not-allowed border border-white/[0.06] bg-white/[0.03] text-muted'
                    }`}
                  >
                    <BoltBoosterIcon size={14} active />
                    <span>{remainingMs > 0 ? 'Prolongar (+15m)' : 'Ativar'}</span>
                  </button>

                  <button
                    id={`btn-buy-${type}`}
                    type="button"
                    disabled={diamonds < shopPrice(def.diamondCost, level)}
                    onClick={() => {
                      const res = buyBooster(type);
                      if (res.ok) {
                        audioManager.play('click');
                        notify('Booster adquirido', `Compraste 1× ${def.name}.`, 'emerald', 'diamond');
                      } else {
                        notify('Diamantes insuficientes', 'Acumula mais diamantes para comprar.', 'coral', 'diamond');
                      }
                    }}
                    className={`tabular flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                      diamonds >= shopPrice(def.diamondCost, level)
                        ? 'btn-action'
                        : 'cursor-not-allowed border border-white/[0.06] bg-white/[0.03] text-muted'
                    }`}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Comprar ({formatIntPt(shopPrice(def.diamondCost, level))}◆)</span>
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
