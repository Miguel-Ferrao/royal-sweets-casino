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
        <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-100">
          {banner}
        </div>
      )}

      {/* Adventure Hero Progress Header */}
      <section className="rounded-3xl border border-amber-300/25 bg-gradient-to-br from-[#192236] via-[#131a29] to-[#0d121d] p-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
              <Compass className="h-3.5 w-3.5" />
              <span>Temporada {tourSeason}</span>
            </div>
            <h2 className="font-display mt-2 text-2xl font-bold text-white sm:text-3xl">
              Slot Tour — Percurso de 5 Etapas
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Cada spin em qualquer slot enche a tua barra de aventura. Big Wins e Bónus
              dão saltos extra de progresso!
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Pontos do Tour
            </div>
            <div className="font-display text-2xl font-extrabold text-amber-300">
              {formatWholeCoins(tourPoints)}{' '}
              <span className="text-sm text-slate-400">/ {formatWholeCoins(maxPoints)}</span>
            </div>
          </div>
        </div>

        {/* Overall Adventure Track Progress Bar */}
        <div className="mt-6">
          <div className="mb-1.5 flex justify-between text-xs font-bold">
            <span className="text-slate-300">Progresso Geral da Aventura</span>
            <span className="text-amber-300">{overallPct}%</span>
          </div>
          <div className="h-3.5 overflow-hidden rounded-full border border-white/10 bg-[#0a0f18]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-500"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 5 Adventure Checkpoints */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
              className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                unlocked && !claimed
                  ? 'border-amber-300 bg-gradient-to-b from-amber-500/20 to-[#141c2c] shadow-lg shadow-amber-500/15'
                  : claimed
                    ? 'border-emerald-400/35 bg-emerald-500/10'
                    : 'border-white/8 bg-[#121927]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl font-display text-sm font-bold ${
                      claimed
                        ? 'bg-emerald-500 text-slate-950'
                        : unlocked
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {claimed ? <Check className="h-4 w-4" /> : stage.stage}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400">
                    {stage.pointsRequired} pts
                  </span>
                </div>

                <h3 className="font-display mt-3 text-base font-bold text-white">
                  {stage.title}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">{stage.subtitle}</p>

                <div className="mt-3 space-y-1 rounded-xl bg-black/25 p-2.5 text-xs font-bold">
                  <div className="flex items-center gap-1.5 text-amber-200">
                    <Coins className="h-3.5 w-3.5 text-amber-400" />+
                    {formatWholeCoins(coins)}
                  </div>
                  <div className="flex items-center gap-1.5 text-cyan-200">
                    <Gem className="h-3.5 w-3.5 text-cyan-400" />+{diamonds} ◆
                  </div>
                  {stage.rewardBooster && (
                    <div className="flex items-center gap-1.5 text-sky-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      +1 {BOOSTERS[stage.rewardBooster].shortLabel}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4">
                {claimed ? (
                  <div className="rounded-xl bg-emerald-500/20 py-2 text-center text-xs font-bold text-emerald-300">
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
                          `Etapa ${stage.stage} resgatada: +${formatWholeCoins(res.coins ?? 0)} Moedas e +${res.diamonds ?? 0} Diamantes!`
                        );
                      }
                    }}
                    className="btn-candy-spin w-full rounded-xl py-2 font-display text-xs font-bold text-slate-950"
                  >
                    Resgatar Etapa
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl border border-white/8 bg-white/[0.03] py-2 text-[11px] font-semibold text-slate-400">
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
        className={`flex flex-col items-center justify-between gap-5 rounded-3xl border p-6 sm:flex-row ${
          canOpenFinal
            ? 'border-amber-300 bg-gradient-to-r from-amber-500/25 via-rose-500/20 to-amber-500/25 shadow-2xl'
            : 'border-white/10 bg-[#131b2a]'
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-amber-500 to-rose-600 text-slate-950 shadow-lg">
            <Trophy className="h-8 w-8" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Grande Recompensa — Temporada {tourSeason}
            </div>
            <h3 className="font-display text-xl font-bold text-white">
              {SLOT_TOUR_FINAL_CHEST.title}
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Inclui <strong className="text-amber-300">+{formatWholeCoins(finalCoins)} Moedas</strong>,{' '}
              <strong className="text-cyan-300">+{finalDiamonds} Diamantes</strong> e{' '}
              <strong className="text-sky-300">1× XP 2× + 1× Moedas +50%</strong> (desbloqueia
              Temporada {tourSeason + 1} com prémios +25% maiores!).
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
                `Baú Final aberto! +${formatWholeCoins(res.coins ?? 0)} Moedas, +${res.diamonds ?? 0} Diamantes e +2 Boosters! Bem-vindo à Temporada ${tourSeason + 1}!`
              );
            }
          }}
          className={`flex shrink-0 items-center gap-2 rounded-2xl px-6 py-3.5 font-display text-sm font-bold transition ${
            canOpenFinal
              ? 'btn-candy-gold text-slate-950'
              : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-400'
          }`}
        >
          <Gift className="h-4 w-4" />
          <span>{canOpenFinal ? 'Abrir Baú Final' : `Faltam ${formatWholeCoins(maxPoints - tourPoints)} pts`}</span>
        </button>
      </section>
    </div>
  );
}
