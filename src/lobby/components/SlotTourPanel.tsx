import { Check, Coins, Compass, Gem, Gift, Lock, Sparkles, Trophy } from 'lucide-react';
import { useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { BOOSTERS } from '../../core/progression/missionsConfig';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SLOT_TOUR_FINAL_CHEST, SLOT_TOUR_STAGES } from '../../core/progression/slotTourConfig';
import { getVipTierForXp } from '../../core/progression/vipConfig';
import { formatWholeCoins } from '../../core/types/game';

export function SlotTourPanel() {
  const tourSeason = useProgressionStore((s) => s.tourSeason);
  const tourPoints = useProgressionStore((s) => s.tourPoints);
  const claimedTourStages = useProgressionStore((s) => s.claimedTourStages);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const claimTourStage = useProgressionStore((s) => s.claimTourStage);
  const claimTourFinalChest = useProgressionStore((s) => s.claimTourFinalChest);
  const getActiveCoinMultiplier = useProgressionStore((s) => s.getActiveCoinMultiplier);

  const [banner, setBanner] = useState<string | null>(null);

  const maxPoints = SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
  const overallPct = Math.min(100, Math.round((tourPoints / maxPoints) * 100));
  const seasonScale = 1 + (tourSeason - 1) * 0.25;
  const vip = getVipTierForXp(totalXp);
  const coinBoost = getActiveCoinMultiplier();
  const canOpenFinal = tourPoints >= maxPoints;

  const finalCoins = Math.round(
    SLOT_TOUR_FINAL_CHEST.coins * seasonScale * vip.rewardMultiplier * coinBoost
  );
  const finalDiamonds = Math.round(SLOT_TOUR_FINAL_CHEST.diamonds * seasonScale);

  return (
    <div className="space-y-6">
      {banner && (
        <div className="rounded-xl border border-[#10B981]/35 bg-[#161C2C] px-4 py-3 text-xs font-semibold text-[#10B981]">
          {banner}
        </div>
      )}

      {/* Adventure Header */}
      <section className="vip-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E5B84B]">
              <Compass className="h-3.5 w-3.5" />
              <span>Temporada {tourSeason}</span>
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Slot Tour — Percurso de 5 Etapas
            </h2>
            <p className="mt-1 text-xs text-[#8B95A5]">
              Cada rodada em qualquer slot contribui para o percurso. Big Wins e Bónus
              aceleram o avanço.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111622] px-4 py-2.5 text-right">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Pontos do Tour
            </div>
            <div className="tabular mt-0.5 text-xl font-bold text-white">
              {formatWholeCoins(tourPoints)}{' '}
              <span className="text-xs font-medium text-[#8B95A5]">
                / {formatWholeCoins(maxPoints)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex justify-between text-xs font-semibold">
            <span className="text-[#8B95A5]">Progresso Geral</span>
            <span className="tabular text-[#E5B84B]">{overallPct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#0B0E14] ring-1 ring-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#E5B84B] transition-all duration-500"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 5 Checkpoints */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {SLOT_TOUR_STAGES.map((stage) => {
          const unlocked = tourPoints >= stage.pointsRequired;
          const claimed = claimedTourStages.includes(stage.stage);
          const coins = Math.round(stage.rewardCoins * seasonScale * coinBoost);
          const diamonds = Math.round(stage.rewardDiamonds * seasonScale);
          const stagePct = Math.min(
            100,
            Math.round((tourPoints / stage.pointsRequired) * 100)
          );

          return (
            <div
              key={stage.stage}
              className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                unlocked && !claimed
                  ? 'border-[#E5B84B]/50 bg-[#161C2C]'
                  : claimed
                    ? 'border-[#10B981]/30 bg-[#161C2C]/75'
                    : 'border-white/[0.08] bg-[#161C2C]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className={`tabular flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                      claimed
                        ? 'bg-[#10B981] text-[#04150E]'
                        : unlocked
                          ? 'bg-[#E5B84B] text-[#0B0E14]'
                          : 'bg-[#111622] text-[#8B95A5] ring-1 ring-white/[0.08]'
                    }`}
                  >
                    {claimed ? <Check className="h-3.5 w-3.5" /> : stage.stage}
                  </span>
                  <span className="tabular text-[11px] font-medium text-[#8B95A5]">
                    {stage.pointsRequired} pts
                  </span>
                </div>

                <h3 className="mt-3 text-sm font-bold text-white">{stage.title}</h3>
                <p className="mt-0.5 text-[11px] text-[#8B95A5]">{stage.subtitle}</p>

                <div className="tabular mt-3 space-y-1 rounded-lg bg-[#111622] p-2.5 text-xs font-semibold">
                  <div className="flex items-center gap-1.5 text-[#E5B84B]">
                    <Coins className="h-3.5 w-3.5" />+{formatWholeCoins(coins)}
                  </div>
                  <div className="flex items-center gap-1.5 text-white">
                    <Gem className="h-3 w-3 text-[#E5B84B]" />+{diamonds}◆
                  </div>
                  {stage.rewardBooster && (
                    <div className="flex items-center gap-1.5 text-[#10B981]">
                      <Sparkles className="h-3 w-3" />
                      +1 {BOOSTERS[stage.rewardBooster].shortLabel}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4">
                {claimed ? (
                  <div className="rounded-lg bg-[#10B981]/12 py-2 text-center text-xs font-semibold text-[#10B981]">
                    Resgatada ✓
                  </div>
                ) : unlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      const res = claimTourStage(stage.stage);
                      if (res.ok) {
                        audioManager.play('free_spins_trigger');
                        setBanner(
                          `Etapa ${stage.stage} resgatada: +${formatWholeCoins(res.coins ?? 0)} Moedas e +${res.diamonds ?? 0} Diamantes.`
                        );
                      }
                    }}
                    className="btn-primary-emerald w-full rounded-lg py-2 text-xs font-bold"
                  >
                    Resgatar
                  </button>
                ) : (
                  <div className="tabular flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#111622] py-2 text-[11px] font-medium text-[#8B95A5]">
                    <Lock className="h-3 w-3" />
                    <span>{stagePct}%</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Grand Final Chest */}
      <section
        className={`vip-card flex flex-col items-center justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:p-6 ${
          canOpenFinal ? 'border-[#E5B84B]/50' : ''
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E5B84B]">
              Grande Recompensa — Temporada {tourSeason}
            </div>
            <h3 className="text-base font-bold text-white">
              {SLOT_TOUR_FINAL_CHEST.title}
            </h3>
            <p className="tabular mt-0.5 text-xs text-[#8B95A5]">
              <span className="font-semibold text-[#E5B84B]">
                +{formatWholeCoins(finalCoins)} Moedas
              </span>{' '}
              • <span className="font-semibold text-white">+{finalDiamonds}◆</span> • 2×
              Boosters (avança para Temporada {tourSeason + 1})
            </p>
          </div>
        </div>

        <button
          id="btn-claim-tour-final"
          type="button"
          disabled={!canOpenFinal}
          onClick={() => {
            const res = claimTourFinalChest();
            if (res.ok) {
              audioManager.play('sensational_win');
              setBanner(
                `Baú Final aberto: +${formatWholeCoins(res.coins ?? 0)} Moedas, +${res.diamonds ?? 0} Diamantes e +2 Boosters.`
              );
            }
          }}
          className={`tabular flex shrink-0 items-center gap-2 rounded-xl px-5 py-3 text-xs font-bold transition ${
            canOpenFinal
              ? 'btn-vip-gold'
              : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#8B95A5]'
          }`}
        >
          <Gift className="h-4 w-4" />
          <span>
            {canOpenFinal
              ? 'Abrir Baú Final'
              : `Faltam ${formatWholeCoins(maxPoints - tourPoints)} pts`}
          </span>
        </button>
      </section>
    </div>
  );
}
