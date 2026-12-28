import { Crown, X } from 'lucide-react';
import { useEffect } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCompactCoins } from '../../core/formatMoney';
import { useProgressionStore } from '../../core/progression/progressionStore';

export function LevelUpModal() {
  const notice = useProgressionStore(s => s.pendingLevelUp);
  const dismiss = useProgressionStore(s => s.dismissLevelUp);
  useEffect(() => {
    if (!notice) return;
    audioManager.play('free_spins_trigger');
    const timer = window.setTimeout(() => {
      if (useProgressionStore.getState().pendingLevelUp === notice) dismiss();
    }, 3500);
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', close);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', close);
    };
  }, [notice, dismiss]);

  if (!notice) return null;
  return (
    <aside role="status" id="level-up-banner"
      className="pointer-events-none fixed inset-x-2 top-[max(8px,env(safe-area-inset-top))] z-[100] mx-auto flex max-w-sm items-center gap-2 rounded-xl border border-reward/50 bg-night/95 py-2 pl-3 pr-1 text-xs text-white shadow-xl">
      <Crown className="shrink-0 text-reward" size={20} />
      <div className="tabular min-w-0 flex-1">
        <strong className="text-sm text-reward">Nv. {notice.previousLevel} → {notice.newLevel}</strong>
        {notice.vipUpgraded && <span> · VIP {notice.vipTierName}</span>}
        <div>+{formatCompactCoins(notice.coinsAwarded)} moedas · +{notice.diamondsAwarded} diamantes
          {notice.boostersAwarded && <> · {notice.boostersAwarded.length} bónus</>}
          {notice.maxBetUnlocked && <> · Aposta máx. {formatCompactCoins(notice.newMaxBet)}</>}
        </div>
      </div>
      <button type="button" aria-label="Fechar aviso de nível" onClick={dismiss}
        className="pointer-events-auto p-2.5"><X size={18} /></button>
    </aside>
  );
}
