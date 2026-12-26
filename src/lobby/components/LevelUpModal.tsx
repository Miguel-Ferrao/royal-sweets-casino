import { ArrowRight, Coins, Crown, Gem, Sparkles, TrendingUp, Zap } from 'lucide-react';
import { useEffect } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { BOOSTERS } from '../../core/progression/missionsConfig';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { formatWholeCoins } from '../../core/types/game';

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

  const boostersAwarded = pendingLevelUp.boostersAwarded ?? [];

  return (
    <div
      id="level-up-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050a]/80 p-4 backdrop-blur-md"
      onClick={dismissLevelUp}
    >
      <div
        className="neo-glass relative w-full max-w-md overflow-hidden rounded-2xl border border-coral/35 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute -top-24 left-1/2 h-44 w-64 -translate-x-1/2 rounded-full bg-coral/15 blur-3xl" />

        <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-reward/45 bg-reward/12 text-reward shadow-[0_0_24px_rgba(242,166,84,0.2)]">
          <Crown className="h-7 w-7" strokeWidth={2.2} />
        </div>

        <div className="relative mt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-coral">
          Subida de Nível
        </div>

        <h2 className="tabular relative mt-1 text-3xl font-bold tracking-tight text-white">
          Nível {pendingLevelUp.newLevel}
        </h2>

        {(pendingLevelUp.levelsGained ?? 1) > 1 && pendingLevelUp.previousLevel != null && (
          <div className="tabular relative mt-1 text-xs font-semibold text-muted">
            Nível {pendingLevelUp.previousLevel} → Nível {pendingLevelUp.newLevel} (+{pendingLevelUp.levelsGained} níveis)
          </div>
        )}

        {pendingLevelUp.vipUpgraded && (
          <div className="relative mt-3 rounded-xl border border-reward/40 bg-reward/10 px-3 py-2 text-xs font-semibold text-reward">
            Novo Escalão VIP Desbloqueado: VIP {pendingLevelUp.vipTierName}
          </div>
        )}

        <div className="relative mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-night/85 p-3.5">
            <Coins className="mx-auto h-4 w-4 text-reward" />
            <div className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-muted">
              Moedas
            </div>
            <div className="tabular mt-0.5 text-lg font-bold text-white">
              +{formatWholeCoins(pendingLevelUp.coinsAwarded)}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-night/85 p-3.5">
            <Gem className="mx-auto h-4 w-4 text-coral" />
            <div className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-muted">
              Diamantes
            </div>
            <div className="tabular mt-0.5 text-lg font-bold text-white">
              +{pendingLevelUp.diamondsAwarded}
            </div>
          </div>
        </div>

        {boostersAwarded.length > 0 && (
          <div
            id="level-up-booster-awarded"
            className="relative mt-3 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/12 px-3.5 py-2.5 text-xs font-semibold text-violet-200"
          >
            <Zap className="h-3.5 w-3.5 text-coral" />
            <span>
              Booster Oferecido:{' '}
              {boostersAwarded.map((b) => BOOSTERS[b]?.name ?? b).join(', ')}
            </span>
          </div>
        )}

        {pendingLevelUp.maxBetUnlocked ? (
          <div
            id="level-up-max-bet-unlocked"
            className="relative mt-3 overflow-hidden rounded-xl border border-coral/45 bg-gradient-to-r from-coral/12 via-[#8B5CF6]/12 to-reward/12 px-4 py-3 text-left"
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-coral">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Novo Limite de Aposta Desbloqueado!</span>
            </div>
            <div className="tabular mt-1.5 flex items-center justify-between text-xs">
              <span className="text-muted line-through">
                {formatWholeCoins(pendingLevelUp.previousMaxBet)}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-coral" />
              <span className="text-base font-extrabold text-reward">
                {formatWholeCoins(pendingLevelUp.newMaxBet)}
              </span>
            </div>
          </div>
        ) : (
          <div className="relative mt-3 flex items-center justify-between rounded-xl border border-white/[0.08] bg-night/85 px-4 py-3 text-xs">
            <span className="flex items-center gap-1.5 text-muted">
              <TrendingUp className="h-3.5 w-3.5 text-coral" />
              Limite de Aposta Máxima
            </span>
            <span className="tabular font-bold text-white">
              {formatWholeCoins(pendingLevelUp.newMaxBet)}
            </span>
          </div>
        )}

        <button
          id="level-up-continue-btn"
          type="button"
          onClick={() => {
            audioManager.play('click');
            dismissLevelUp();
          }}
          className="btn-action relative mt-5 w-full rounded-xl py-3 text-sm font-bold"
        >
          Continuar
        </button>
      </div>
    </div>
  );
}
