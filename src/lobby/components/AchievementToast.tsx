import { Gem, Trophy, X } from 'lucide-react';
import { useEffect } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';

interface AchievementToastProps {
  onOpenAchievements: () => void;
}

export function AchievementToast({ onOpenAchievements }: AchievementToastProps) {
  const toast = useProgressionStore((s) => s.achievementToast);
  const dismiss = useProgressionStore((s) => s.dismissAchievementToast);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => dismiss(), 5500);
    return () => window.clearTimeout(id);
  }, [toast, dismiss]);

  if (!toast) return null;

  return (
    <div
      id="achievement-unlock-toast"
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed right-3 top-16 z-50 w-[min(92vw,340px)] animate-fade-in sm:right-5 sm:top-20"
    >
      <div className="glass-panel relative overflow-hidden rounded-2xl border border-reward/50 p-3.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-reward to-transparent" />
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-reward/45 bg-reward/16 text-reward">
            <Trophy className="h-4 w-4" />
          </div>

          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              dismiss();
              onOpenAchievements();
            }}
            className="min-w-0 flex-1 text-left"
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-reward">
              Conquista Desbloqueada
            </div>
            <div className="mt-0.5 truncate text-xs font-extrabold text-white sm:text-sm">
              {toast.title}
            </div>
            <div className="mt-1 inline-flex items-center gap-1 rounded-md border border-coral/35 bg-coral/12 px-2 py-0.5 text-[11px] font-bold text-coral">
              <Gem className="h-3 w-3 text-coral" />
              <span>+{toast.rewardDiamonds} Diamantes por resgatar</span>
            </div>
          </button>

          <button
            type="button"
            onClick={dismiss}
            className="rounded-lg p-1 text-muted transition hover:bg-white/[0.08] hover:text-white"
            aria-label="Fechar notificação"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
