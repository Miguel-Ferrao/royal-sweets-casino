import { CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { audioManager } from '../audio/audioManager';
import { refreshHunts } from '../challenges/actions';
import { formatCompactCoins } from '../formatMoney';
import { pluralPt } from '../formatPt';
import { useProgressionStore } from '../progression/progressionStore';
import {
  ChallengesIcon,
  CrownVipIcon,
  DiamondIcon,
  GiftBonusIcon,
  GoldCoinIcon,
  MissionsIcon,
  TrophyIcon,
} from './CasinoIcons';
import {
  pushToast,
  TOAST_EVENT,
  type ToastTone,
  type TransientToastIcon,
  type TransientToastInput,
} from './toastBus';

interface InternalToast {
  key: string;
  domId?: string;
  className?: string;
  tone: ToastTone;
  icon: ReactNode;
  kicker: string;
  title: string;
  detail?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  durationMs?: number;
}

function renderTransientIcon(icon: TransientToastIcon | undefined, tone: ToastTone): ReactNode {
  switch (icon) {
    case 'gift':
      return <GiftBonusIcon size={20} active />;
    case 'mission':
      return <MissionsIcon size={20} active />;
    case 'diamond':
      return <DiamondIcon size={20} active />;
    case 'trophy':
      return <TrophyIcon size={20} active />;
    case 'check':
      return <CheckCircle2 className="h-5 w-5" />;
    case 'coin':
      return <GoldCoinIcon size={20} active />;
    default:
      return tone === 'emerald' ? (
        <GoldCoinIcon size={20} active />
      ) : tone === 'gold' ? (
        <TrophyIcon size={20} active />
      ) : (
        <MissionsIcon size={20} active />
      );
  }
}

const TONE_THEME: Record<
  ToastTone,
  {
    accentBar: string;
    hairline: string;
    iconWrap: string;
    kicker: string;
    cta: string;
    progress: string;
  }
> = {
  gold: {
    accentBar: 'bg-reward',
    hairline: 'via-reward/80',
    iconWrap: 'border-reward/35 bg-reward/14 text-reward shadow-[0_0_16px_rgba(242,166,84,0.18)]',
    kicker: 'text-reward',
    cta: 'btn-vip-gold',
    progress: 'bg-reward/80',
  },
  coral: {
    accentBar: 'bg-coral',
    hairline: 'via-coral/80',
    iconWrap: 'border-coral/35 bg-coral/14 text-coral shadow-[0_0_16px_rgba(255,94,75,0.18)]',
    kicker: 'text-coral',
    cta: 'btn-action',
    progress: 'bg-coral/85',
  },
  emerald: {
    accentBar: 'bg-emerald-400',
    hairline: 'via-emerald-400/80',
    iconWrap:
      'border-emerald-400/35 bg-emerald-400/14 text-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.18)]',
    kicker: 'text-emerald-300',
    cta: 'bg-emerald-400 text-night hover:bg-emerald-300',
    progress: 'bg-emerald-400/80',
  },
};

function ToastCard({ item }: { item: InternalToast }) {
  const theme = TONE_THEME[item.tone];
  const dragStartX = useRef<number | null>(null);
  const [dragX, setDragX] = useState(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartX.current = e.clientX;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null) return;
    const dx = Math.max(0, e.clientX - dragStartX.current);
    setDragX(dx);
  };

  const onPointerEnd = () => {
    if (dragStartX.current === null) return;
    dragStartX.current = null;
    if (dragX > 72) {
      item.onDismiss();
    } else {
      setDragX(0);
    }
  };

  return (
    <div
      id={item.domId}
      role="status"
      aria-live="polite"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={
        dragX > 0
          ? { transform: `translateX(${dragX}px)`, opacity: Math.max(0.25, 1 - dragX / 180) }
          : undefined
      }
      className={`fp-toast pointer-events-auto relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#101833]/94 shadow-[0_18px_46px_rgba(0,0,0,0.62)] backdrop-blur-xl transition-transform duration-150 ${item.className ?? ''}`}
    >
      {/* Top luminous hairline & left semantic accent */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${theme.hairline} to-transparent`}
      />
      <div className={`pointer-events-none absolute inset-y-2.5 left-0 w-[3px] rounded-r-full ${theme.accentBar}`} />

      {/* Discreet corner close button — strictly anchored top-right, out of CTA flow */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          item.onDismiss();
        }}
        aria-label="Fechar notificação"
        className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-lg text-muted/80 transition hover:bg-white/[0.08] hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      {/* Main grid: Icon | Title+Detail | Optional Compact CTA */}
      <div className="flex items-center gap-3 py-3 pl-4 pr-8">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${theme.iconWrap}`}
        >
          {item.icon}
        </div>

        <div className="min-w-0 flex-1">
          <div className={`text-[10px] font-extrabold uppercase tracking-[0.14em] ${theme.kicker}`}>
            {item.kicker}
          </div>
          <div className="mt-0.5 truncate text-[13px] font-bold leading-snug text-white">
            {item.title}
          </div>
          {item.detail && (
            <div className="tabular mt-0.5 truncate text-[11px] font-medium text-[#CBD5E1]">
              {item.detail}
            </div>
          )}
        </div>

        {item.actionLabel && item.onAction && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              item.onAction?.();
            }}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${theme.cta}`}
          >
            {item.actionLabel}
          </button>
        )}
      </div>

      {/* Subtle countdown bar for auto-dismissing notifications */}
      {item.durationMs && item.durationMs > 0 && (
        <div className="pointer-events-none h-[2px] w-full bg-white/[0.06]">
          <div
            className={`fp-toast-progress h-full origin-left ${theme.progress}`}
            style={{ animationDuration: `${item.durationMs}ms` }}
          />
        </div>
      )}
    </div>
  );
}

interface NotificationCenterProps {
  onOpenAchievements: () => void;
  onOpenChallenges?: () => void;
}

/**
 * Centralized floating notification stack (max 2 visible, zero layout shift).
 * Unifies Mission Completed, Achievement Unlocked, Level Up, Hunt Completed, and Claim feedback.
 */
export function NotificationCenter({
  onOpenAchievements,
  onOpenChallenges,
}: NotificationCenterProps) {
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);

  const achievementToast = useProgressionStore((s) => s.achievementToast);
  const dismissAchievementToast = useProgressionStore((s) => s.dismissAchievementToast);

  const levelUp = useProgressionStore((s) => s.pendingLevelUp);
  const dismissLevelUp = useProgressionStore((s) => s.dismissLevelUp);

  const [huntMsg, setHuntMsg] = useState<string | null>(null);
  const [transient, setTransient] = useState<(TransientToastInput & { key: string }) | null>(null);

  // Auto-dismiss achievement toast
  useEffect(() => {
    if (!achievementToast) return;
    const id = window.setTimeout(() => dismissAchievementToast(), 5800);
    return () => window.clearTimeout(id);
  }, [achievementToast, dismissAchievementToast]);

  // Level-up sound + auto-dismiss + Escape key
  useEffect(() => {
    if (!levelUp) return;
    audioManager.play('free_spins_trigger');
    const timer = window.setTimeout(() => {
      if (useProgressionStore.getState().pendingLevelUp === levelUp) dismissLevelUp();
    }, 4500);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissLevelUp();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [levelUp, dismissLevelUp]);

  // Keep daily/weekly hunts fresh & listen for hunt-complete + transient toast events
  useEffect(() => {
    refreshHunts();
    const interval = window.setInterval(refreshHunts, 1000);
    let huntTimer: number | undefined;
    let transientTimer: number | undefined;

    const onHunt = (event: Event) => {
      const msg = (event as CustomEvent<string>).detail;
      setHuntMsg(msg);
      window.clearTimeout(huntTimer);
      huntTimer = window.setTimeout(() => setHuntMsg(null), 4200);
    };

    const onPush = (event: Event) => {
      const payload = (event as CustomEvent<TransientToastInput>).detail;
      const key = payload.id ?? `t_${Date.now()}`;
      setTransient({ ...payload, key });
      window.clearTimeout(transientTimer);
      transientTimer = window.setTimeout(
        () => setTransient((cur) => (cur?.key === key ? null : cur)),
        payload.durationMs ?? 3800
      );
    };

    window.addEventListener('hunt-complete', onHunt);
    window.addEventListener(TOAST_EVENT, onPush);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(huntTimer);
      window.clearTimeout(transientTimer);
      window.removeEventListener('hunt-complete', onHunt);
      window.removeEventListener(TOAST_EVENT, onPush);
    };
  }, []);

  const handleClaimMission = useCallback(() => {
    if (!missionToast) return;
    const res = claimMission(missionToast.uid);
    if (res.ok) {
      audioManager.play('free_spins_trigger');
      pushToast({
        tone: 'emerald',
        kicker: 'Recompensa Resgatada',
        title: missionToast.title,
        detail: `+${formatCompactCoins(res.coins ?? 0)} · +${pluralPt(res.diamonds ?? 0, 'Diamante', 'Diamantes')}`,
        durationMs: 3600,
      });
    }
  }, [missionToast, claimMission]);

  // Build ordered queue (priority: Level Up -> Achievement -> Mission -> Hunt -> Transient), max 2 visible
  const queue: InternalToast[] = [];

  if (levelUp) {
    queue.push({
      key: `lvl_${levelUp.newLevel}_${levelUp.previousLevel ?? 0}`,
      domId: 'level-up-banner',
      tone: 'gold',
      icon: <CrownVipIcon size={20} active />,
      kicker: levelUp.vipUpgraded ? `Subida de Nível · VIP ${levelUp.vipTierName}` : 'Subida de Nível',
      title: `Nível ${levelUp.previousLevel ?? levelUp.newLevel - 1} → ${levelUp.newLevel}`,
      detail: (
        <span>
          +{formatCompactCoins(levelUp.coinsAwarded)} · +{pluralPt(levelUp.diamondsAwarded, 'Diamante', 'Diamantes')}
          {levelUp.maxBetUnlocked ? ` · Máx. ${formatCompactCoins(levelUp.newMaxBet)}` : ''}
        </span>
      ),
      onDismiss: dismissLevelUp,
      durationMs: 4500,
    });
  }

  if (achievementToast) {
    queue.push({
      key: `ach_${achievementToast.id}_${achievementToast.timestamp}`,
      domId: 'achievement-unlock-toast',
      tone: 'gold',
      icon: <TrophyIcon size={20} active />,
      kicker: 'Conquista Desbloqueada',
      title: achievementToast.title,
      detail: (
        <span className="inline-flex items-center gap-1 text-reward">
          <DiamondIcon size={12} active className="text-coral" />
          <span>+{pluralPt(achievementToast.rewardDiamonds, 'Diamante', 'Diamantes')} por resgatar</span>
        </span>
      ),
      actionLabel: 'Ver',
      onAction: () => {
        audioManager.play('click');
        dismissAchievementToast();
        onOpenAchievements();
      },
      onDismiss: dismissAchievementToast,
      durationMs: 5800,
    });
  }

  if (missionToast) {
    queue.push({
      key: `mis_${missionToast.uid}_${missionToast.timestamp}`,
      domId: 'lobby-mission-toast',
      tone: 'coral',
      icon: <MissionsIcon size={20} active />,
      kicker: 'Missão Concluída',
      title: missionToast.title,
      detail: 'Prémio pronto na tua carteira',
      actionLabel: 'Resgatar',
      onAction: handleClaimMission,
      onDismiss: dismissMissionToast,
    });
  }

  if (huntMsg) {
    queue.push({
      key: `hunt_${huntMsg}`,
      className: 'challenge-toast-card',
      tone: 'coral',
      icon: <ChallengesIcon size={20} active />,
      kicker: 'Caçada Concluída',
      title: huntMsg,
      actionLabel: onOpenChallenges ? 'Ver' : undefined,
      onAction: onOpenChallenges
        ? () => {
            audioManager.play('click');
            setHuntMsg(null);
            onOpenChallenges();
          }
        : undefined,
      onDismiss: () => setHuntMsg(null),
      durationMs: 4200,
    });
  }

  if (transient) {
    queue.push({
      key: transient.key,
      tone: transient.tone,
      icon: renderTransientIcon(transient.icon, transient.tone),
      kicker: transient.kicker,
      title: transient.title,
      detail: transient.detail,
      onDismiss: () => setTransient(null),
      durationMs: transient.durationMs ?? 3800,
    });
  }

  const visible = queue.slice(0, 2);
  if (visible.length === 0) return null;

  return (
    <div
      aria-label="Notificações"
      className="pointer-events-none fixed right-3 top-[66px] z-[95] flex w-[min(92vw,380px)] flex-col gap-2.5 sm:right-5 sm:top-[74px]"
    >
      {visible.map((item) => (
        <ToastCard key={item.key} item={item} />
      ))}
    </div>
  );
}
