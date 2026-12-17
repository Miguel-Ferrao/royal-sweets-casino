import { Coins, Crown, Gem, TrendingUp } from 'lucide-react';
import { useEffect } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { formatCoins, formatWholeCoins } from '../../core/types/game';

interface LevelUpModalProps {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={dismissLevelUp}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E5B84B]/40 bg-[#161C2C] p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]">
          <Crown className="h-7 w-7" strokeWidth={2.2} />
        </div>

        <div className="mt-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E5B84B]">
          Subida de Nível
        </div>

        <h2 className="tabular mt-1 text-3xl font-bold tracking-tight text-white">
          Nível {pendingLevelUp.newLevel}
        </h2>

        {pendingLevelUp.vipUpgraded && (
          <div className="mt-3 rounded-lg border border-[#E5B84B]/35 bg-[#E5B84B]/10 px-3 py-2 text-xs font-semibold text-[#E5B84B]">
            Novo Escalão VIP Desbloqueado: VIP {pendingLevelUp.vipTierName}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-3.5">
            <Coins className="mx-auto h-4 w-4 text-[#E5B84B]" />
            <div className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Moedas
            </div>
            <div className="tabular mt-0.5 text-lg font-bold text-white">
              +{formatWholeCoins(pendingLevelUp.coinsAwarded)}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-3.5">
            <Gem className="mx-auto h-4 w-4 text-[#E5B84B]" />
            <div className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Diamantes
            </div>
            <div className="tabular mt-0.5 text-lg font-bold text-white">
              +{pendingLevelUp.diamondsAwarded}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#111622] px-4 py-3 text-xs">
          <span className="flex items-center gap-1.5 text-[#8B95A5]">
            <TrendingUp className="h-3.5 w-3.5 text-[#10B981]" />
            Limite de Aposta Máxima
          </span>
          <span className="tabular font-bold text-white">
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
          className="btn-primary-emerald mt-5 w-full rounded-xl py-3 text-sm font-bold"
        >
          Continuar
        </button>
      </div>
    </div>
  );
}
