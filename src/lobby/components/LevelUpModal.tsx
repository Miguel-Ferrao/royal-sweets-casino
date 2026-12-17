import { Coins, Crown, Gem, Sparkles, TrendingUp } from 'lucide-react';
import { useEffect } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { formatCoins, formatWholeCoins } from '../../core/types/game';

interface LevelUpModalProps {
  /** Hold display while a spin animation is actively playing */
  suppress?: boolean;
}

export function LevelUpModal({ suppress = false }: LevelUpModalProps) {
  const pendingLevelUp = useProgressionStore((s) => s.pendingLevelUp);
  const dismissLevelUp = useProgressionStore((s) => s.dismissLevelUp);

  useEffect(() => {
    if (pendingLevelUp && !suppress) {
      audioManager.play('free_spins_trigger');
    }
  }, [pendingLevelUp, suppress]);

  if (!pendingLevelUp || suppress) return null;

  return (
    <div
      id="level-up-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={dismissLevelUp}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-3xl border-2 border-amber-300/75 bg-gradient-to-b from-[#231932] via-[#151828] to-[#0d111b] p-7 text-center shadow-[0_0_80px_rgba(251,191,36,0.38)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-amber-500 to-rose-500 shadow-lg shadow-amber-500/30">
          <Crown className="h-9 w-9 text-slate-950" strokeWidth={2.5} />
        </div>

        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-200">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Subida de Nível</span>
        </div>

        <h2 className="font-display mt-2 text-4xl font-extrabold text-white text-stroke-dark">
          NÍVEL {pendingLevelUp.newLevel}!
        </h2>

        {pendingLevelUp.vipUpgraded && (
          <div className="mt-2 rounded-xl border border-cyan-300/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200">
            Novo Escalão VIP Desbloqueado: <strong>VIP {pendingLevelUp.vipTierName}</strong>!
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3.5">
            <Coins className="mx-auto h-5 w-5 text-amber-300" />
            <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-amber-200/80">
              Moedas Ganhas
            </div>
            <div className="font-display mt-0.5 text-xl font-bold text-amber-200">
              +{formatWholeCoins(pendingLevelUp.coinsAwarded)}
            </div>
          </div>

          <div className="rounded-2xl border border-cyan-300/25 bg-cyan-400/10 p-3.5">
            <Gem className="mx-auto h-5 w-5 text-cyan-300" />
            <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-cyan-200/80">
              Diamantes
            </div>
            <div className="font-display mt-0.5 text-xl font-bold text-cyan-200">
              +{pendingLevelUp.diamondsAwarded}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs">
          <span className="flex items-center gap-1.5 text-slate-300">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            Limite de Aposta Máxima
          </span>
          <span className="font-display text-sm font-bold text-emerald-300">
            {formatCoins(pendingLevelUp.newMaxBet)}
          </span>
        </div>

        <button
          id="level-up-continue-btn"
          type="button"
          onClick={() => {
            audioManager.play('click');
            dismissLevelUp();
          }}
          className="btn-candy-spin mt-6 w-full rounded-2xl py-3.5 font-display text-base font-bold text-slate-950"
        >
          Recolher e Continuar
        </button>
      </div>
    </div>
  );
}
