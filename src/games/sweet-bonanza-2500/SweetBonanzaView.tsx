import gsap from 'gsap';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Gem,
  Gift,
  History,
  Info,
  Lock,
  Minus,
  Play,
  Plus,
  Repeat,
  RotateCw,
  Sparkles,
  Square,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import { casinoEvents } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SLOT_TOUR_STAGES } from '../../core/progression/slotTourConfig';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import {
  formatCoins,
  formatWholeCoins,
  type SlotViewProps,
  type WinTier,
} from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';
import { SYMBOL_SPRITE_URLS } from './assets';
import { MATH_CONFIG } from './config/mathConfig';
import { PAYTABLE_ORDER, SYMBOLS } from './config/symbols';
import { sweetBonanzaEngine, type SpinMode } from './engine/SweetBonanzaEngine';
import { resolveSpin, type SpinTimeline } from './engine/spinResolver';
import { PixiStage } from './renderer/PixiStage';

interface SweetBonanzaViewProps extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

function formatMiniTimer(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h${String(mins).padStart(2, '0')}`;
  return `${mins}:${String(remSec).padStart(2, '0')}`;
}

interface CelebrationState {
  tier: Exclude<WinTier, 'none' | 'normal'>;
  targetAmount: number;
  multiplier: number;
  resolveWait: () => void;
}

interface FreeSpinsModalState {
  kind: 'intro' | 'summary';
  mode: 'free_spin' | 'super_free_spin';
  spinsCount: number;
  totalWin: number;
  resolveWait: () => void;
}

export function SweetBonanzaView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: SweetBonanzaViewProps) {
  const balance = useWalletStore((s) => s.balance);
  const diamonds = useWalletStore((s) => s.diamonds);

  const playerLevel = useProgressionStore((s) => s.level);
  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const tourPoints = useProgressionStore((s) => s.tourPoints);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiStage | null>(null);

  // Audio state
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    audioManager.getSettings()
  );

  // Stage readiness
  const [stageReady, setStageReady] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  // Bet & gameplay controls
  const [betIndex, setBetIndex] = useState(3); // default 20.00
  const [anteBet, setAnteBet] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoSpinsLeft, setAutoSpinsLeft] = useState(0);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);
  const [showBuyConfirm, setShowBuyConfirm] = useState<'standard' | 'super' | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Live spin telemetry
  const [displayWin, setDisplayWin] = useState(0);
  const [tumbleWin, setTumbleWin] = useState(0);
  const [cascadeCombo, setCascadeCombo] = useState(0);
  const [activeMultiplier, setActiveMultiplier] = useState(0);
  const [anticipationActive, setAnticipationActive] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>('Ganha com 8+ símbolos iguais em qualquer posição');
  const [lastTimeline, setLastTimeline] = useState<SpinTimeline | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Free Spins state
  const [freeSpinMode, setFreeSpinMode] = useState<'free_spin' | 'super_free_spin' | null>(null);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsTotalSpins, setFreeSpinsTotalSpins] = useState(0);
  const [freeSpinsTotalWin, setFreeSpinsTotalWin] = useState(0);

  // Overlays
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [celebrationDisplay, setCelebrationDisplay] = useState(0);
  const [fsModal, setFsModal] = useState<FreeSpinsModalState | null>(null);
  const [fsSummaryDisplay, setFsSummaryDisplay] = useState(0);

  // Refs for stable async loops
  const spinningRef = useRef(false);
  const turboRef = useRef(turbo);
  const mountedRef = useRef(true);
  const celebrationTweenRef = useRef<gsap.core.Tween | null>(null);
  const winCountTweenRef = useRef<gsap.core.Tween | null>(null);

  turboRef.current = turbo;

  const unlockedMaxBet = maxBetForLevel(playerLevel);
  let maxAllowedBetIndex = 0;
  for (let i = 0; i < game.betSteps.length; i++) {
    if (game.betSteps[i] <= unlockedMaxBet) maxAllowedBetIndex = i;
  }
  const safeBetIndex = Math.min(betIndex, maxAllowedBetIndex);

  const baseBet = game.betSteps[safeBetIndex] ?? 20;
  const effectiveStake = anteBet
    ? Math.round(baseBet * MATH_CONFIG.anteBetMultiplier * 100) / 100
    : baseBet;
  const buyStandardCost = baseBet * MATH_CONFIG.buyFreeSpinsCostMultiplier;
  const buySuperCost = baseBet * MATH_CONFIG.buySuperFreeSpinsCostMultiplier;

  // Report busy state so LevelUpModal waits until spin/celebration finishes
  useEffect(() => {
    onBusyChange?.(
      isSpinning || Boolean(freeSpinMode) || Boolean(celebration) || Boolean(fsModal)
    );
  }, [isSpinning, freeSpinMode, celebration, fsModal, onBusyChange]);

  // 1-second timer for active booster countdowns & 2h refill badge
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Subscribe to audio manager
  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  // Initialize PixiJS v8 WebGL Stage
  useEffect(() => {
    mountedRef.current = true;
    const host = canvasHostRef.current;
    if (!host) return;

    const stage = new PixiStage(host);
    stageRef.current = stage;

    const initialGrid = sweetBonanzaEngine.generateIdleGrid();
    stage
      .init(initialGrid)
      .then(() => {
        if (mountedRef.current) {
          setStageReady(true);
        }
      })
      .catch((err) => {
        console.error('PixiStage init error:', err);
        if (mountedRef.current) {
          const detail = err instanceof Error ? ` (${err.message})` : '';
          setStageError(`Não foi possível inicializar o motor WebGL PixiJS${detail}.`);
        }
      });

    return () => {
      mountedRef.current = false;
      celebrationTweenRef.current?.kill();
      winCountTweenRef.current?.kill();
      stage.destroy();
      stageRef.current = null;
    };
  }, []);

  // Animated GSAP roll-up for bottom win box
  const animateWinCounter = useCallback((target: number) => {
    winCountTweenRef.current?.kill();
    if (target <= 0) {
      setDisplayWin(0);
      return;
    }
    const obj = { val: 0 };
    winCountTweenRef.current = gsap.to(obj, {
      val: target,
      duration: Math.min(1.1, Math.max(0.35, target / 180)),
      ease: 'power2.out',
      onUpdate: () => setDisplayWin(obj.val),
    });
  }, []);

  // Animated GSAP celebration overlay for Big / Mega / Sensational Wins
  const showCelebrationOverlay = useCallback(
    (tier: Exclude<WinTier, 'none' | 'normal'>, targetAmount: number, betForMult: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        audioManager.playWinFanfare(tier);
        stageRef.current?.startCelebrationShower();
        setCelebrationDisplay(0);

        const done = () => {
          celebrationTweenRef.current?.kill();
          stageRef.current?.stopCelebrationShower();
          setCelebration(null);
          resolve();
        };

        setCelebration({
          tier,
          targetAmount,
          multiplier: betForMult > 0 ? targetAmount / betForMult : 0,
          resolveWait: done,
        });

        const counter = { val: 0 };
        let lastTick = 0;
        const duration = tier === 'sensational' ? 3.2 : tier === 'mega' ? 2.5 : 1.9;

        celebrationTweenRef.current = gsap.to(counter, {
          val: targetAmount,
          duration,
          ease: 'power2.out',
          onUpdate: () => {
            setCelebrationDisplay(counter.val);
            const now = performance.now();
            if (now - lastTick > 95) {
              lastTick = now;
              audioManager.play('coin_tick', { volumeScale: 0.65 });
            }
          },
          onComplete: () => {
            setCelebrationDisplay(targetAmount);
            window.setTimeout(() => {
              if (mountedRef.current) done();
            }, 1300);
          },
        });
      });
    },
    []
  );

  // Show Free Spins Intro or Summary modal
  const openFreeSpinsModal = useCallback(
    (kind: 'intro' | 'summary', mode: 'free_spin' | 'super_free_spin', spinsCount: number, totalWin: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        setFsModal({
          kind,
          mode,
          spinsCount,
          totalWin,
          resolveWait: () => {
            setFsModal(null);
            resolve();
          },
        });

        if (kind === 'summary') {
          setFsSummaryDisplay(0);
          const obj = { val: 0 };
          gsap.to(obj, {
            val: totalWin,
            duration: 1.5,
            ease: 'power2.out',
            onUpdate: () => setFsSummaryDisplay(obj.val),
          });
        }
      });
    },
    []
  );

  const showTempToast = useCallback((msg: string) => {
    setToastError(msg);
    window.setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  /**
   * Executes a full Free Spins bonus session (standard or super 20x+ bombs).
   */
  const runFreeSpinsSession = useCallback(
    async (
      mode: 'free_spin' | 'super_free_spin',
      initialSpins: number,
      sessionBet: number,
      initialScatterWin: number
    ) => {
      let remaining = initialSpins;
      let totalSpinsPlayed = initialSpins;
      let accumulatedWin = initialScatterWin;

      setFreeSpinMode(mode);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalSpins(totalSpinsPlayed);
      setFreeSpinsTotalWin(accumulatedWin);

      await openFreeSpinsModal('intro', mode, initialSpins, initialScatterWin);
      if (!mountedRef.current) return;

      stageRef.current?.setFreeSpinMode(true);

      while (remaining > 0 && mountedRef.current) {
        remaining -= 1;
        setFreeSpinsLeft(remaining);
        setTumbleWin(0);
        setCascadeCombo(0);
        setActiveMultiplier(0);
        setStatusBanner(
          mode === 'super_free_spin'
            ? `SUPER RODADAS GRÁTIS • Bombas mín. 20× até 2500×!`
            : `RODADAS GRÁTIS • Bombas multiplicadoras ativas!`
        );

        audioManager.play('spin_start');
        casinoEvents.emit('SPIN_PLACED', {
          bet: sessionBet,
          gameId: game.id,
          isFreeSpin: true,
          isBonusBuy: false,
        });

        const timeline = resolveSpin({
          baseBet: sessionBet,
          mode,
          anteBet: false,
        });
        setLastTimeline(timeline);

        await stageRef.current?.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin) => {
            setCascadeCombo(idx + 1);
            setTumbleWin(cumWin);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCoins(cumWin)}`);
          },
          onBombApplied: (_val, runningMult) => {
            setActiveMultiplier(runningMult);
            setStatusBanner(`MULTIPLICADOR TOTAL ×${runningMult}!`);
          },
          onAnticipationChange: (active) => setAnticipationActive(active),
        });

        if (!mountedRef.current) return;

        if (timeline.cascades.length >= 3) {
          casinoEvents.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          accumulatedWin = Math.round((accumulatedWin + timeline.totalWin) * 100) / 100;
          setFreeSpinsTotalWin(accumulatedWin);
          animateWinCounter(timeline.totalWin);

          walletService.creditWin({
            amount: timeline.totalWin,
            betAmount: sessionBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              mode === 'super_free_spin'
                ? 'Prémio Super Rodada Grátis'
                : 'Prémio Rodada Grátis',
          });

          casinoEvents.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: sessionBet > 0 ? timeline.totalWin / sessionBet : 0,
            bet: sessionBet,
            gameId: game.id,
          });

          if (
            timeline.winTier === 'big' ||
            timeline.winTier === 'mega' ||
            timeline.winTier === 'sensational'
          ) {
            await showCelebrationOverlay(timeline.winTier, timeline.totalWin, sessionBet);
          }
        }

        if (timeline.scatterResult.retriggeredFreeSpins) {
          remaining += timeline.scatterResult.awardedSpins;
          totalSpinsPlayed += timeline.scatterResult.awardedSpins;
          setFreeSpinsLeft(remaining);
          setFreeSpinsTotalSpins(totalSpinsPlayed);
        }

        await new Promise((r) => window.setTimeout(r, turboRef.current ? 320 : 620));
      }

      if (!mountedRef.current) return;

      audioManager.play('big_win');
      await openFreeSpinsModal('summary', mode, totalSpinsPlayed, accumulatedWin);

      stageRef.current?.setFreeSpinMode(false);
      setFreeSpinMode(null);
      setFreeSpinsLeft(0);
      setActiveMultiplier(0);
      setStatusBanner('Ganha com 8+ símbolos iguais em qualquer posição');
    },
    [animateWinCounter, game.id, game.title, openFreeSpinsModal, showCelebrationOverlay]
  );

  /**
   * Executes a single base spin or bonus-buy spin.
   */
  const executeSpin = useCallback(
    async (buyMode?: 'standard' | 'super') => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      if (buyMode && anteBet) return;

      audioManager.unlockAndStartMusic();

      const cost =
        buyMode === 'super'
          ? buySuperCost
          : buyMode === 'standard'
            ? buyStandardCost
            : effectiveStake;

      const debit = walletService.debitBet({
        amount: cost,
        gameId: game.id,
        gameTitle: game.title,
        isBonusBuy: Boolean(buyMode),
        label:
          buyMode === 'super'
            ? 'Compra Super Rodadas Grátis (500×)'
            : buyMode === 'standard'
              ? 'Compra Rodadas Grátis (100×)'
              : anteBet
                ? 'Aposta (Ante +25%)'
                : 'Aposta',
      });

      if (!debit.ok) {
        setAutoSpinsLeft(0);
        showTempToast('Saldo insuficiente! Usa o Bónus de Recarga ou a Roda da Fortuna.');
        onOpenRefill();
        return;
      }

      // Emit standardized SPIN_PLACED event to global progression bus
      casinoEvents.emit('SPIN_PLACED', {
        bet: cost,
        gameId: game.id,
        isFreeSpin: false,
        isBonusBuy: Boolean(buyMode),
      });

      spinningRef.current = true;
      setIsSpinning(true);
      setShowBuyConfirm(null);
      setShowAutoMenu(false);
      setDisplayWin(0);
      setTumbleWin(0);
      setCascadeCombo(0);
      setActiveMultiplier(0);
      setStatusBanner(
        buyMode
          ? 'A invocar Scatters de Bónus...'
          : 'Boa sorte! A girar os rolos...'
      );

      audioManager.play('spin_start');

      const spinMode: SpinMode = 'base';
      const timeline = resolveSpin({
        baseBet,
        mode: spinMode,
        anteBet: buyMode ? false : anteBet,
        forceScatters: buyMode ? 4 : 0,
      });
      setLastTimeline(timeline);

      try {
        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin) => {
            setCascadeCombo(idx + 1);
            setTumbleWin(cumWin);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCoins(cumWin)}`);
          },
          onAnticipationChange: (active) => {
            setAnticipationActive(active);
            if (active) {
              setStatusBanner('ANTECIPAÇÃO SCATTER! Mais 1 Chupa-Chupa para Bónus!');
            }
          },
        });

        if (!mountedRef.current) return;

        if (timeline.cascades.length >= 3) {
          casinoEvents.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          animateWinCounter(timeline.totalWin);
          walletService.creditWin({
            amount: timeline.totalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.cascades.length > 1
                ? `Prémio (${timeline.cascades.length} Cascatas)`
                : 'Prémio de Rodada',
          });

          casinoEvents.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: baseBet > 0 ? timeline.totalWin / baseBet : 0,
            bet: baseBet,
            gameId: game.id,
          });

          if (
            timeline.winTier === 'big' ||
            timeline.winTier === 'mega' ||
            timeline.winTier === 'sensational'
          ) {
            await showCelebrationOverlay(timeline.winTier, timeline.totalWin, baseBet);
          }
        } else if (!timeline.scatterResult.triggeredFreeSpins) {
          setStatusBanner('Ganha com 8+ símbolos iguais em qualquer posição');
        }

        // Launch Free Spins if 4+ Scatters landed
        if (timeline.scatterResult.triggeredFreeSpins) {
          setAutoSpinsLeft(0);
          const bonusMode: 'free_spin' | 'super_free_spin' =
            buyMode === 'super' ? 'super_free_spin' : 'free_spin';
          casinoEvents.emit('BONUS_TRIGGERED', {
            gameId: game.id,
            isSuper: bonusMode === 'super_free_spin',
            awardedSpins: timeline.scatterResult.awardedSpins,
          });
          await runFreeSpinsSession(
            bonusMode,
            timeline.scatterResult.awardedSpins,
            baseBet,
            timeline.scatterResult.payout
          );
        }
      } finally {
        if (mountedRef.current) {
          spinningRef.current = false;
          setIsSpinning(false);
          setAnticipationActive(false);
        }
      }
    },
    [
      animateWinCounter,
      anteBet,
      baseBet,
      buyStandardCost,
      buySuperCost,
      effectiveStake,
      game.id,
      game.title,
      onOpenRefill,
      runFreeSpinsSession,
      showCelebrationOverlay,
      showTempToast,
      stageReady,
    ]
  );

  // Autoplay driver
  useEffect(() => {
    if (autoSpinsLeft <= 0 || isSpinning || freeSpinMode || celebration || fsModal) {
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoSpinsLeft((n) => Math.max(0, n - 1));
      executeSpin();
    }, turbo ? 260 : 520);
    return () => window.clearTimeout(timer);
  }, [autoSpinsLeft, isSpinning, freeSpinMode, celebration, fsModal, executeSpin, turbo]);

  // Spacebar shortcut to spin & Escape to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (showInfoModal) setShowInfoModal(false);
        if (showBuyConfirm) setShowBuyConfirm(null);
        if (showMissionsDrawer) setShowMissionsDrawer(false);
        return;
      }
      if (e.code !== 'Space') return;
      if (showInfoModal || showBuyConfirm || celebration || fsModal) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      executeSpin();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [executeSpin, showInfoModal, showBuyConfirm, showMissionsDrawer, celebration, fsModal]);

  const adjustBet = (delta: number) => {
    if (isSpinning || freeSpinMode) return;
    const next = safeBetIndex + delta;
    if (next > maxAllowedBetIndex && maxAllowedBetIndex < game.betSteps.length - 1) {
      showTempToast(
        `Limite atual: ${formatCoins(unlockedMaxBet)}. Sobe de nível para desbloquear apostas maiores!`
      );
      return;
    }
    audioManager.play('click');
    setBetIndex(Math.max(0, Math.min(maxAllowedBetIndex, next)));
  };

  const refillStatus = walletService.getRefillStatus(nowTick);
  const xpBoostRem =
    activeBoosters.xp_2x && activeBoosters.xp_2x > nowTick
      ? activeBoosters.xp_2x - nowTick
      : 0;
  const coinBoostRem =
    activeBoosters.coins_50 && activeBoosters.coins_50 > nowTick
      ? activeBoosters.coins_50 - nowTick
      : 0;
  const completedMissionsCount = missions.filter((m) => m.completed).length;
  const unclaimedMissionsCount = missions.filter((m) => m.completed && !m.claimed).length;
  const allMissionsClaimed =
    missions.length === 3 && missions.every((m) => m.claimed);
  const missionsReadyBadge =
    unclaimedMissionsCount + (allMissionsClaimed && !dailyChestClaimed ? 1 : 0);
  const maxTourPts =
    SLOT_TOUR_STAGES[SLOT_TOUR_STAGES.length - 1].pointsRequired;
  const tourPct = Math.min(100, Math.round((tourPoints / maxTourPts) * 100));

  const celebrationTitle =
    celebration?.tier === 'sensational'
      ? 'SENSATIONAL WIN!'
      : celebration?.tier === 'mega'
        ? 'MEGA WIN!'
        : 'BIG WIN!';

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#120d1c] text-white select-none">
      {/* Compact Top Slot Header */}
      <header className="z-30 flex shrink-0 items-center justify-between gap-1.5 border-b border-white/10 bg-[#140e20]/95 px-2.5 py-1.5 backdrop-blur-md sm:gap-2 sm:px-5 sm:py-2">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            id="slot-back-lobby-btn"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode)}
            onClick={() => {
              audioManager.play('click');
              onExitToLobby();
            }}
            className="flex h-8 shrink-0 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-2 text-xs font-semibold text-slate-100 transition hover:bg-white/12 disabled:opacity-45 sm:h-9 sm:px-3"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Lobby</span>
          </button>

          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="truncate font-display text-sm font-bold tracking-wide text-amber-200 sm:text-lg">
              SWEET BONANZA{' '}
              <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] text-white sm:text-xs">
                2500
              </span>
            </h1>
          </div>
        </div>

        {/* Center Free Spins / Live Status Pill (Desktop) */}
        <div className="hidden items-center gap-2 md:flex">
          {freeSpinMode ? (
            <div className="flex items-center gap-3 rounded-full border border-amber-300/45 bg-gradient-to-r from-rose-600/80 via-amber-500/75 to-rose-600/80 px-4 py-1 text-xs font-bold text-white shadow-lg">
              <span>
                {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}:{' '}
                <strong className="text-amber-100">
                  {freeSpinsLeft}/{freeSpinsTotalSpins}
                </strong>
              </span>
              <span className="h-3.5 w-px bg-white/35" />
              <span>
                GANHO BÓNUS:{' '}
                <strong className="text-amber-100">
                  {formatCoins(freeSpinsTotalWin)}
                </strong>
              </span>
            </div>
          ) : (
            <div
              className={`rounded-full border px-4 py-1 text-xs font-semibold transition ${
                anticipationActive
                  ? 'animate-pulse border-amber-300 bg-amber-500/25 text-amber-100'
                  : 'border-white/10 bg-white/[0.05] text-amber-100/90'
              }`}
            >
              {statusBanner}
            </div>
          )}
        </div>

        {/* Top Right Controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Active Booster Mini Pill */}
          {xpBoostRem > 0 && (
            <span className="hidden items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-2 py-1 text-[11px] font-bold text-cyan-200 lg:inline-flex">
              <Zap className="h-3 w-3 text-cyan-300" />
              2× {formatMiniTimer(xpBoostRem)}
            </span>
          )}
          {coinBoostRem > 0 && (
            <span className="hidden items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-200 lg:inline-flex">
              <Coins className="h-3 w-3 text-amber-300" />
              +50% {formatMiniTimer(coinBoostRem)}
            </span>
          )}

          {/* Diamonds Mini Pill (sm+) */}
          <div
            className="hidden h-9 items-center gap-1 rounded-xl border border-cyan-400/25 bg-cyan-950/40 px-2.5 text-xs font-bold text-cyan-100 sm:flex"
            title="Diamantes"
          >
            <Gem className="h-3.5 w-3.5 text-cyan-300" />
            <span>{diamonds}</span>
          </div>

          {/* Discrete In-Slot Daily Missions Badge & Drawer Trigger */}
          <button
            id="slot-missions-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowMissionsDrawer((v) => !v);
            }}
            className={`relative flex h-8 items-center gap-1 rounded-xl border px-2 text-xs font-bold transition sm:h-9 sm:px-2.5 ${
              showMissionsDrawer
                ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                : missionsReadyBadge > 0
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-white/10 bg-white/[0.06] text-slate-200 hover:bg-white/12'
            }`}
            title="Missões Diárias & Slot Tour"
          >
            <Target className="h-3.5 w-3.5 shrink-0" />
            <span className="font-display text-[11px] sm:text-xs">
              {completedMissionsCount}/3
            </span>
            {missionsReadyBadge > 0 && (
              <span className="flex h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/40" />
            )}
          </button>

          <button
            id="slot-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-slate-200 transition hover:bg-white/12 sm:h-9 sm:w-9"
            title="Tabela de Pagamentos & Regras"
            aria-label="Tabela de Pagamentos"
          >
            <Info className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="hidden h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-slate-200 transition hover:bg-white/12 sm:flex sm:h-9 sm:w-9"
            title="Histórico de Prémios"
            aria-label="Histórico"
          >
            <History className="h-4 w-4" />
          </button>

          <button
            id="slot-audio-mute-btn"
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-slate-200 transition hover:bg-white/12 sm:h-9 sm:w-9"
            title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
            aria-label="Som"
          >
            {audioSettings.muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-300" />
            )}
          </button>

          <button
            id="slot-refill-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenRefill();
            }}
            className={`flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-bold transition sm:h-9 sm:px-2.5 ${
              refillStatus.canRefill
                ? 'btn-candy-gold text-slate-950'
                : 'border border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/12'
            }`}
            title={
              refillStatus.canRefill
                ? 'Bónus de Recarga Grátis Disponível!'
                : `Recarga disponível em ${formatMiniTimer(refillStatus.cooldownRemainingMs)}`
            }
          >
            {refillStatus.canRefill ? (
              <>
                <Gift className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Bónus</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden font-mono text-[11px] sm:inline">
                  {formatMiniTimer(refillStatus.cooldownRemainingMs)}
                </span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Free Spins / Anticipation Status Strip (< md) */}
      {(freeSpinMode || anticipationActive) && (
        <div className="z-20 flex shrink-0 items-center justify-center gap-3 border-b border-amber-300/30 bg-gradient-to-r from-rose-700/90 via-amber-600/85 to-rose-700/90 px-3 py-1 text-[11px] font-bold text-white md:hidden">
          {freeSpinMode ? (
            <>
              <span>
                {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}:{' '}
                <strong className="text-amber-100">
                  {freeSpinsLeft}/{freeSpinsTotalSpins}
                </strong>
              </span>
              <span className="h-3 w-px bg-white/35" />
              <span>
                GANHO:{' '}
                <strong className="text-amber-100">
                  {formatCoins(freeSpinsTotalWin)}
                </strong>
              </span>
            </>
          ) : (
            <span className="animate-pulse text-amber-100">{statusBanner}</span>
          )}
        </div>
      )}

      {/* Main WebGL Play Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* PixiJS v8 WebGL Canvas Container */}
        <div
          ref={canvasHostRef}
          id="sweet-bonanza-webgl-stage"
          className="h-full w-full"
        />

        {/* Loading Overlay while WebGL Spritesheet Decodes */}
        {!stageReady && !stageError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#140e20]/90 backdrop-blur-sm">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-amber-400/25 border-t-amber-400" />
            <p className="font-display mt-4 text-base font-semibold text-amber-100">
              A carregar motor WebGL PixiJS & Spritesheets...
            </p>
          </div>
        )}

        {stageError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#140e20]/95 p-6 text-center">
            <p className="font-display text-lg font-bold text-rose-300">{stageError}</p>
            <button
              type="button"
              onClick={onExitToLobby}
              className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold"
            >
              Voltar ao Lobby
            </button>
          </div>
        )}

        {/* Left Side Bonus Buy & Ante Bet Controls (Desktop) */}
        <aside className="pointer-events-none absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2.5 xl:flex">
          <button
            id="btn-buy-free-spins"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode) || anteBet}
            onClick={() => {
              if (anteBet) return;
              audioManager.play('click');
              setShowBuyConfirm('standard');
            }}
            title={anteBet ? 'Desativa a Aposta Ante +25% para comprar bónus' : 'Comprar 10 Rodadas Grátis'}
            className={`pointer-events-auto w-40 rounded-2xl p-3 text-center text-white transition ${
              anteBet
                ? 'cursor-not-allowed border border-white/15 bg-slate-900/75 opacity-45 grayscale'
                : 'btn-candy-rose disabled:opacity-45'
            }`}
          >
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-100">
              {anteBet && <Lock className="h-3 w-3" />}
              <span>{anteBet ? 'Bloqueado (Ante)' : 'Comprar Bónus'}</span>
            </div>
            <div className="font-display text-sm font-bold leading-tight">
              RODADAS GRÁTIS
            </div>
            <div className="mt-1.5 rounded-lg bg-black/30 py-1 font-display text-sm font-bold text-amber-200">
              {formatCoins(buyStandardCost)}
            </div>
          </button>

          <button
            id="btn-buy-super-spins"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode) || anteBet}
            onClick={() => {
              if (anteBet) return;
              audioManager.play('click');
              setShowBuyConfirm('super');
            }}
            title={anteBet ? 'Desativa a Aposta Ante +25% para comprar Super Bónus' : 'Comprar 10 Super Rodadas Grátis'}
            className={`pointer-events-auto w-40 rounded-2xl p-3 text-center transition ${
              anteBet
                ? 'cursor-not-allowed border border-white/15 bg-slate-900/75 text-slate-300 opacity-45 grayscale'
                : 'btn-candy-gold text-slate-950 disabled:opacity-45'
            }`}
          >
            <div className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase tracking-wider">
              {anteBet ? <Lock className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
              <span>{anteBet ? 'Bloqueado (Ante)' : 'Bombas ≥ 20×'}</span>
            </div>
            <div className="font-display text-sm font-bold leading-tight">
              SUPER BÓNUS
            </div>
            <div className="mt-1.5 rounded-lg bg-black/15 py-1 font-display text-sm font-bold">
              {formatCoins(buySuperCost)}
            </div>
          </button>

          <button
            id="btn-ante-bet"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode)}
            onClick={() => {
              audioManager.play('click');
              setShowBuyConfirm(null);
              setAnteBet((v) => !v);
            }}
            className={`pointer-events-auto w-40 rounded-2xl border p-3 text-center backdrop-blur-md transition disabled:opacity-45 ${
              anteBet
                ? 'border-emerald-300 bg-emerald-600/85 text-white shadow-lg shadow-emerald-500/25'
                : 'border-white/15 bg-[#1a1329]/85 text-slate-100 hover:bg-[#231936]'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
              Aposta Ante +25%
            </div>
            <div className="font-display mt-0.5 text-sm font-bold">
              2× CHANCE SCATTER
            </div>
            <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs font-bold">
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  anteBet ? 'bg-emerald-200' : 'bg-slate-500'
                }`}
              />
              <span>{anteBet ? 'ATIVADO' : 'DESATIVADO'}</span>
            </div>
          </button>
        </aside>

        {/* Floating Live Tumble + Multiplier Ticker (Bottom-center so top SWEET BONANZA 2500 marquee is NEVER overlapped) */}
        {(tumbleWin > 0 || activeMultiplier > 0) && (
          <div
            id="tumble-win-ticker"
            className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2"
          >
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-300/75 bg-[#200b2a]/92 px-5 py-1.5 shadow-[0_6px_28px_rgba(0,0,0,0.65)] backdrop-blur-md">
              <div className="text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/85">
                  {cascadeCombo > 1 ? `Cascata ×${cascadeCombo}` : 'Ganho da Rodada'}
                </div>
                <div className="font-display text-lg font-bold leading-tight text-amber-100 sm:text-xl">
                  {formatCoins(tumbleWin)}
                </div>
              </div>
              {activeMultiplier > 0 && (
                <>
                  <span className="font-display text-xl font-bold text-rose-400">×</span>
                  <div className="rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-3 py-0.5 font-display text-xl font-bold text-slate-950 shadow">
                    {activeMultiplier}×
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Floating Non-Intrusive Mission Completed Toast */}
        {missionToast && !showMissionsDrawer && (
          <div
            id="slot-mission-complete-toast"
            className="absolute right-3 top-3 z-30 flex max-w-[300px] items-center gap-2.5 rounded-2xl border border-emerald-400/55 bg-[#0e1f1c]/95 px-3.5 py-2.5 shadow-[0_10px_35px_rgba(0,0,0,0.65)] backdrop-blur-md"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                Missão Concluída!
              </div>
              <div className="truncate text-xs font-semibold text-white">
                {missionToast.title}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const res = claimMission(missionToast.uid);
                if (res.ok) audioManager.play('free_spins_trigger');
              }}
              className="btn-candy-spin shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold text-slate-950"
            >
              Resgatar
            </button>
            <button
              type="button"
              onClick={dismissMissionToast}
              className="rounded-lg p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Fechar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Discrete In-Slot Daily Missions & Tour Drawer */}
        {showMissionsDrawer && (
          <div
            id="slot-missions-drawer"
            className="absolute right-3 top-3 z-30 w-[300px] max-w-[calc(100vw-24px)] rounded-2xl border border-amber-300/30 bg-[#101624]/96 p-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-xl"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Target className="h-4 w-4 text-amber-300" />
                <span className="font-display text-sm font-bold text-amber-100">
                  Missões Diárias ({completedMissionsCount}/3)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionsDrawer(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Fechar painel de missões"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              {missions.map((m) => {
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                return (
                  <div
                    key={m.uid}
                    className={`rounded-xl border p-2.5 ${
                      m.claimed
                        ? 'border-emerald-500/20 bg-emerald-950/20 opacity-70'
                        : m.completed
                          ? 'border-emerald-400/50 bg-emerald-950/35'
                          : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{m.title}</span>
                      {m.completed && !m.claimed ? (
                        <button
                          type="button"
                          onClick={() => {
                            const res = claimMission(m.uid);
                            if (res.ok) audioManager.play('free_spins_trigger');
                          }}
                          className="btn-candy-spin rounded-lg px-2 py-0.5 text-[10px] font-bold text-slate-950"
                        >
                          Resgatar
                        </button>
                      ) : m.claimed ? (
                        <span className="text-[10px] font-bold text-emerald-300">
                          ✓ Resgatada
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-amber-300">
                          +{formatWholeCoins(m.rewardCoins)} / +{m.rewardDiamonds}◆
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${
                            m.completed
                              ? 'bg-emerald-400'
                              : 'bg-gradient-to-r from-amber-400 to-rose-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {Math.floor(m.progress)}/{m.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {allMissionsClaimed && !dailyChestClaimed && (
              <button
                type="button"
                onClick={() => {
                  const res = claimDailyChest();
                  if (res.ok) audioManager.play('big_win');
                }}
                className="btn-candy-gold mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 font-display text-xs font-bold text-slate-950"
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Abrir Baú Diário!</span>
              </button>
            )}

            {/* Mini Slot Tour bar */}
            <div className="mt-2.5 rounded-xl border border-white/8 bg-black/25 px-2.5 py-2">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-300">
                <span>Slot Tour</span>
                <span className="text-cyan-300">{tourPct}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-cyan-400"
                  style={{ width: `${tourPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toastError && (
          <div className="absolute bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-rose-400/40 bg-rose-950/95 px-4 py-2.5 text-center text-xs font-semibold text-rose-100 shadow-xl">
            {toastError}
          </div>
        )}
      </div>

      {/* Compact 3-Column Bonus & Ante Row on Tablet / Mobile (< xl) */}
      <div className="z-20 grid shrink-0 grid-cols-3 gap-1.5 border-t border-white/10 bg-[#150f22]/95 px-2.5 py-1.5 xl:hidden">
        <button
          id="btn-buy-free-spins-mobile"
          type="button"
          disabled={isSpinning || Boolean(freeSpinMode) || anteBet}
          onClick={() => {
            if (anteBet) return;
            audioManager.play('click');
            setShowBuyConfirm('standard');
          }}
          className={`flex flex-col items-center justify-center rounded-xl px-1.5 py-1.5 text-center leading-tight transition ${
            anteBet
              ? 'cursor-not-allowed border border-white/15 bg-slate-800/70 text-slate-400 opacity-45 grayscale'
              : 'btn-candy-rose text-white disabled:opacity-45'
          }`}
        >
          <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-tight">
            {anteBet && <Lock className="h-2.5 w-2.5 shrink-0" />}
            <span>{anteBet ? 'Bloqueado' : 'Bónus 100×'}</span>
          </span>
          <span className="mt-0.5 font-display text-[11px] font-bold text-amber-100">
            {formatCoins(buyStandardCost)}
          </span>
        </button>

        <button
          id="btn-buy-super-spins-mobile"
          type="button"
          disabled={isSpinning || Boolean(freeSpinMode) || anteBet}
          onClick={() => {
            if (anteBet) return;
            audioManager.play('click');
            setShowBuyConfirm('super');
          }}
          className={`flex flex-col items-center justify-center rounded-xl px-1.5 py-1.5 text-center leading-tight transition ${
            anteBet
              ? 'cursor-not-allowed border border-white/15 bg-slate-800/70 text-slate-400 opacity-45 grayscale'
              : 'btn-candy-gold text-slate-950 disabled:opacity-45'
          }`}
        >
          <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-tight">
            {anteBet ? <Lock className="h-2.5 w-2.5 shrink-0" /> : <Flame className="h-2.5 w-2.5 shrink-0" />}
            <span>{anteBet ? 'Bloqueado' : 'Super 500×'}</span>
          </span>
          <span className="mt-0.5 font-display text-[11px] font-bold">
            {formatCoins(buySuperCost)}
          </span>
        </button>

        <button
          id="btn-ante-bet-mobile"
          type="button"
          disabled={isSpinning || Boolean(freeSpinMode)}
          onClick={() => {
            audioManager.play('click');
            setShowBuyConfirm(null);
            setAnteBet((v) => !v);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 text-center leading-tight transition disabled:opacity-45 ${
            anteBet
              ? 'border-emerald-300 bg-emerald-600 text-white shadow-md shadow-emerald-500/25'
              : 'border-white/15 bg-white/[0.06] text-slate-200'
          }`}
        >
          <span className="text-[10px] font-extrabold uppercase tracking-tight text-amber-200">
            Ante +25%
          </span>
          <span className="mt-0.5 text-[11px] font-bold">
            2× {anteBet ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* Bottom Casino HUD Bar */}
      <footer className="candy-hud-bar z-30 shrink-0 px-2.5 pt-2 pb-[calc(0.55rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
        {/* MOBILE 2-ROW CONSOLE (< sm): All telemetry + controls visible with zero horizontal clipping */}
        <div className="flex flex-col gap-2 sm:hidden">
          {/* Row 1: Balance | Last Win | Bet Selector */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                <Coins className="h-2.5 w-2.5 text-amber-400" />
                <span>Saldo</span>
              </div>
              <div className="truncate font-display text-xs font-bold text-amber-100">
                {formatCoins(balance)}
              </div>
            </div>

            <div className="text-center">
              <div className="text-[9px] font-bold uppercase tracking-wider text-amber-300/80">
                Prémio
              </div>
              <div
                className={`font-display text-xs font-bold ${
                  displayWin > 0 ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {formatCoins(displayWin)}
              </div>
            </div>

            <div className="flex flex-col items-end">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Aposta {anteBet ? '(Ante)' : ''}
              </div>
              <div className="mt-0.5 flex items-center gap-1">
                <button
                  type="button"
                  disabled={isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                  onClick={() => adjustBet(-1)}
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white disabled:opacity-35"
                  aria-label="Diminuir aposta"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="min-w-[46px] text-center font-display text-xs font-bold text-white">
                  {formatCoins(effectiveStake)}
                </span>
                <button
                  type="button"
                  disabled={
                    isSpinning ||
                    Boolean(freeSpinMode) ||
                    safeBetIndex >= game.betSteps.length - 1
                  }
                  onClick={() => adjustBet(1)}
                  className={`flex h-6 w-6 items-center justify-center rounded-md border text-white disabled:opacity-35 ${
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < game.betSteps.length - 1
                      ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                      : 'border-white/15 bg-white/10'
                  }`}
                  aria-label="Aumentar aposta"
                >
                  {safeBetIndex >= maxAllowedBetIndex &&
                  maxAllowedBetIndex < game.betSteps.length - 1 ? (
                    <Lock className="h-2.5 w-2.5" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Turbo | Auto | Big Glowing RODAR */}
          <div className="flex items-center gap-2">
            <button
              id="slot-turbo-btn-mobile"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-11 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
                turbo
                  ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                  : 'border-white/12 bg-white/[0.06] text-slate-200'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Turbo</span>
            </button>

            <div className="relative">
              {autoSpinsLeft > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setAutoSpinsLeft(0);
                  }}
                  className="flex h-11 items-center gap-1 rounded-xl border border-rose-400/50 bg-rose-600/90 px-3 text-xs font-bold text-white"
                >
                  <Square className="h-3 w-3 fill-white" />
                  <span>{autoSpinsLeft}</span>
                </button>
              ) : (
                <button
                  id="slot-auto-btn-mobile"
                  type="button"
                  disabled={Boolean(freeSpinMode)}
                  onClick={() => {
                    audioManager.play('click');
                    setShowAutoMenu((s) => !s);
                  }}
                  className="flex h-11 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 text-xs font-bold text-slate-200 disabled:opacity-40"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Auto</span>
                </button>
              )}

              {showAutoMenu && (
                <div className="glass-panel absolute bottom-13 left-0 z-40 w-44 rounded-2xl p-2 shadow-2xl">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Rodadas Automáticas
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {[10, 25, 50, 100].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu(false);
                          setAutoSpinsLeft(count);
                        }}
                        className="rounded-xl bg-white/8 py-2 font-display text-sm font-bold text-white transition hover:bg-amber-400 hover:text-slate-950"
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              id="slot-spin-btn-mobile"
              type="button"
              disabled={!stageReady || isSpinning || Boolean(freeSpinMode)}
              onClick={() => executeSpin()}
              className="btn-candy-spin flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl px-4 font-display text-base font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
              <span>{freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}</span>
            </button>
          </div>
        </div>

        {/* TABLET & DESKTOP SINGLE-ROW CONSOLE (sm+) */}
        <div className="mx-auto hidden max-w-6xl items-center justify-between gap-3 sm:flex">
          {/* Left: Balance & Bet Selector */}
          <div className="flex items-center gap-3 md:gap-5">
            <div>
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <Coins className="h-3 w-3 text-amber-400" />
                <span>Saldo</span>
              </div>
              <div
                id="slot-hud-balance"
                className="font-display text-base font-bold text-amber-100 md:text-lg"
              >
                {formatCoins(balance)}
              </div>
            </div>

            <div className="h-8 w-px bg-white/10" />

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Aposta {anteBet ? '(Ante)' : ''}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <button
                  id="slot-bet-minus-btn"
                  type="button"
                  disabled={isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                  onClick={() => adjustBet(-1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white transition hover:bg-white/15 disabled:opacity-35"
                  aria-label="Diminuir aposta"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span
                  id="slot-hud-bet"
                  className="min-w-[66px] text-center font-display text-sm font-bold text-white md:text-base"
                >
                  {formatCoins(effectiveStake)}
                </span>
                <button
                  id="slot-bet-plus-btn"
                  type="button"
                  disabled={
                    isSpinning ||
                    Boolean(freeSpinMode) ||
                    safeBetIndex >= game.betSteps.length - 1
                  }
                  onClick={() => adjustBet(1)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition disabled:opacity-35 ${
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < game.betSteps.length - 1
                      ? 'border-amber-400/35 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      : 'border-white/15 bg-white/8 text-white hover:bg-white/15'
                  }`}
                  title={
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < game.betSteps.length - 1
                      ? `Limite atual: ${formatCoins(unlockedMaxBet)} — Sobe de nível para desbloquear`
                      : 'Aumentar aposta'
                  }
                  aria-label="Aumentar aposta"
                >
                  {safeBetIndex >= maxAllowedBetIndex &&
                  maxAllowedBetIndex < game.betSteps.length - 1 ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Center: Animated Win Display */}
          <div className="flex flex-col items-center text-center">
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300/80">
              {freeSpinMode ? 'Prémio da Rodada Grátis' : 'Último Prémio'}
            </div>
            <div
              id="slot-hud-win"
              className={`font-display text-2xl font-bold transition ${
                displayWin > 0 ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {formatCoins(displayWin)}
            </div>
          </div>

          {/* Right: Turbo + Autoplay + Main Spin Button */}
          <div className="flex items-center gap-2 md:gap-3">
            <button
              id="slot-turbo-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-11 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
                turbo
                  ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                  : 'border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/10'
              }`}
              title="Modo Turbo"
            >
              <Zap className="h-4 w-4" />
              <span className="hidden md:inline">Turbo</span>
            </button>

            {/* Autoplay Control */}
            <div className="relative">
              {autoSpinsLeft > 0 ? (
                <button
                  id="slot-stop-auto-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setAutoSpinsLeft(0);
                  }}
                  className="flex h-11 items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-600/90 px-3 text-xs font-bold text-white"
                >
                  <Square className="h-3.5 w-3.5 fill-white" />
                  <span>{autoSpinsLeft}</span>
                </button>
              ) : (
                <button
                  id="slot-auto-btn"
                  type="button"
                  disabled={Boolean(freeSpinMode)}
                  onClick={() => {
                    audioManager.play('click');
                    setShowAutoMenu((s) => !s);
                  }}
                  className="flex h-11 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs font-bold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  <Repeat className="h-4 w-4" />
                  <span className="hidden md:inline">Auto</span>
                </button>
              )}

              {showAutoMenu && (
                <div className="glass-panel absolute bottom-14 right-0 w-44 rounded-2xl p-2 shadow-2xl">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Rodadas Automáticas
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {[10, 25, 50, 100].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu(false);
                          setAutoSpinsLeft(count);
                        }}
                        className="rounded-xl bg-white/8 py-2 font-display text-sm font-bold text-white transition hover:bg-amber-400 hover:text-slate-950"
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Primary Spin Button */}
            <button
              id="slot-spin-btn"
              type="button"
              disabled={!stageReady || isSpinning || Boolean(freeSpinMode)}
              onClick={() => executeSpin()}
              className="btn-candy-spin flex h-13 items-center gap-2 rounded-2xl px-5 font-display text-base font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 md:h-14 md:px-7 md:text-lg"
            >
              <RotateCw className={`h-5 w-5 ${isSpinning ? 'animate-spin' : ''}`} />
              <span>{freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Buy Bonus Confirmation Modal */}
      {showBuyConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowBuyConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-amber-300/30 bg-[#1a1228] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Sparkles className="h-7 w-7" />
            </div>
            <h2 className="font-display text-2xl font-bold text-amber-100">
              {showBuyConfirm === 'super'
                ? 'Comprar Super Rodadas Grátis'
                : 'Comprar Rodadas Grátis'}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {showBuyConfirm === 'super'
                ? 'Garante 4+ Scatters imediatos e 10 Super Rodadas Grátis onde TODAS as Bombas Multiplicadoras valem entre 20× e 2500×!'
                : 'Garante 4+ Scatters imediatos e ativa 10 Rodadas Grátis com Bombas Multiplicadoras até 2500×!'}
            </p>
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/30 py-3">
              <div className="text-xs uppercase tracking-wider text-slate-400">
                Custo Total ({showBuyConfirm === 'super' ? '500×' : '100×'} Aposta)
              </div>
              <div className="font-display mt-1 text-3xl font-bold text-amber-300">
                {formatCoins(
                  showBuyConfirm === 'super' ? buySuperCost : buyStandardCost
                )}
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowBuyConfirm(null)}
                className="flex-1 rounded-2xl border border-white/15 bg-white/5 py-3 text-sm font-bold text-slate-200 transition hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                id="confirm-buy-bonus-btn"
                type="button"
                onClick={() => executeSpin(showBuyConfirm)}
                className="btn-candy-spin flex-1 rounded-2xl py-3 font-display text-base font-bold text-slate-950"
              >
                Confirmar Compra
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Free Spins Intro & Summary Modal */}
      {fsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border-2 border-amber-300/60 bg-gradient-to-b from-[#33103b] via-[#210d2b] to-[#14091d] p-7 text-center shadow-2xl">
            <img
              src={
                fsModal.kind === 'intro'
                  ? SYMBOL_SPRITE_URLS.scatter
                  : SYMBOL_SPRITE_URLS.multiplier_bomb
              }
              alt="Bónus"
              className="mx-auto h-24 w-24 object-contain drop-shadow-2xl"
            />
            <div className="mt-2 text-xs font-bold uppercase tracking-widest text-amber-300">
              {fsModal.mode === 'super_free_spin'
                ? 'SUPER RODADAS GRÁTIS'
                : 'RODADAS GRÁTIS'}
            </div>
            <h2 className="font-display mt-1 text-3xl font-bold text-white text-stroke-dark">
              {fsModal.kind === 'intro'
                ? `${fsModal.spinsCount} RODADAS GRÁTIS!`
                : 'PARABÉNS!'}
            </h2>

            {fsModal.kind === 'intro' ? (
              <p className="mt-3 text-sm text-rose-100/90">
                {fsModal.mode === 'super_free_spin'
                  ? 'Todas as Bombas Multiplicadoras começam em 20× e podem atingir 2.500×!'
                  : 'Bombas Arco-Íris de 2× até 2.500× multiplicam todas as tuas cascatas!'}
              </p>
            ) : (
              <div className="mt-4 rounded-2xl border border-amber-300/35 bg-black/35 py-4">
                <div className="text-xs uppercase tracking-wider text-amber-200/80">
                  Prémio Total em {fsModal.spinsCount} Rodadas
                </div>
                <div className="font-display mt-1 text-4xl font-bold text-amber-300 text-stroke-gold">
                  {formatCoins(fsSummaryDisplay)}
                </div>
              </div>
            )}

            <button
              id="fs-modal-continue-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                fsModal.resolveWait();
              }}
              className="btn-candy-spin mt-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-display text-lg font-bold text-slate-950"
            >
              <Play className="h-5 w-5 fill-slate-950" />
              <span>
                {fsModal.kind === 'intro' ? 'Iniciar Bónus' : 'Recolher Prémio'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Big / Mega / Sensational Win Celebration Overlay (transparent backdrop so WebGL 3D spinning gold coins shine through) */}
      {celebration && (
        <div
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/30 p-4"
          onClick={() => celebration.resolveWait()}
        >
          <div className="max-w-lg rounded-3xl border-2 border-amber-300/90 bg-gradient-to-b from-rose-900/92 via-amber-900/88 to-[#1b0c24]/95 px-10 py-8 text-center shadow-[0_0_80px_rgba(251,191,36,0.55)]">
            <div className="font-display text-4xl font-extrabold tracking-wide text-amber-200 text-stroke-gold sm:text-5xl">
              {celebrationTitle}
            </div>
            <div className="font-display mt-4 text-5xl font-extrabold text-white text-stroke-dark sm:text-6xl">
              {formatCoins(celebrationDisplay)}
            </div>
            <div className="mt-3 inline-block rounded-full border border-amber-300/40 bg-amber-400/25 px-4 py-1 font-display text-base font-bold text-amber-100">
              {celebration.multiplier.toFixed(1)}× APOSTA
            </div>
            <div className="mt-5 text-xs text-amber-100/80">
              Clica em qualquer lugar para continuar
            </div>
          </div>
        </div>
      )}

      {/* Paytable, Rules & RNG Seed Inspector Modal */}
      {showInfoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowInfoModal(false)}
        >
          <div
            className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#151c29] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="font-display text-xl font-bold text-amber-100">
                  Sweet Bonanza 2500 — Tabela de Pagamentos
                </h2>
                <p className="text-xs text-slate-400">
                  Valores exibidos para aposta base atual de{' '}
                  <strong className="text-white">{formatCoins(baseBet)}</strong> • RTP{' '}
                  {MATH_CONFIG.targetRtp}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {/* Regular Symbols Paytable Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {PAYTABLE_ORDER.map((id) => {
                  const sym = SYMBOLS[id];
                  const p = sym.payouts!;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#0e1520] p-3"
                    >
                      <img
                        src={SYMBOL_SPRITE_URLS[id]}
                        alt={sym.name}
                        className="h-14 w-14 shrink-0 object-contain"
                      />
                      <div className="flex-1 text-xs">
                        <div className="font-semibold text-white">{sym.name}</div>
                        <div className="mt-1 space-y-0.5 text-slate-300">
                          <div className="flex justify-between">
                            <span className="text-slate-400">12+</span>
                            <span className="font-bold text-amber-300">
                              {formatCoins(baseBet * p.tier12Plus)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">10-11</span>
                            <span>{formatCoins(baseBet * p.tier10_11)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">8-9</span>
                            <span>{formatCoins(baseBet * p.tier8_9)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Special Symbols */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3.5 rounded-2xl border border-pink-400/25 bg-pink-500/10 p-4">
                  <img
                    src={SYMBOL_SPRITE_URLS.scatter}
                    alt="Scatter"
                    className="h-16 w-16 shrink-0 object-contain"
                  />
                  <div className="text-xs leading-relaxed text-slate-200">
                    <div className="font-display text-sm font-bold text-pink-200">
                      Chupa-Chupa Scatter
                    </div>
                    <p className="mt-1">
                      4, 5 ou 6 Scatters pagam <strong>3× / 5× / 100×</strong> e ativam{' '}
                      <strong>10 Rodadas Grátis</strong>. 3+ Scatters durante o bónus
                      adicionam <strong>+5 Rodadas Grátis</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4">
                  <img
                    src={SYMBOL_SPRITE_URLS.multiplier_bomb}
                    alt="Bomba Multiplicadora"
                    className="h-16 w-16 shrink-0 object-contain"
                  />
                  <div className="text-xs leading-relaxed text-slate-200">
                    <div className="font-display text-sm font-bold text-amber-200">
                      Bomba Multiplicadora (2× até 2500×)
                    </div>
                    <p className="mt-1">
                      Aparece nas Rodadas Grátis e permanece até ao fim das cascatas. No
                      final, todas as bombas somam-se e multiplicam o ganho da rodada!
                    </p>
                  </div>
                </div>
              </div>

              {/* Last Spin Deterministic PRNG Audit */}
              {lastTimeline && (
                <div className="rounded-2xl border border-white/10 bg-[#0d131d] p-4 text-xs text-slate-300">
                  <div className="font-bold uppercase tracking-wider text-slate-400">
                    Auditoria Técnica da Última Rodada (PRNG Seed)
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <span className="text-slate-500">Seed:</span>{' '}
                      <code className="text-amber-300">{lastTimeline.seed}</code>
                    </div>
                    <div>
                      <span className="text-slate-500">Cascatas:</span>{' '}
                      <strong className="text-white">{lastTimeline.cascades.length}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Multiplicador:</span>{' '}
                      <strong className="text-amber-300">
                        {lastTimeline.totalMultiplier}×
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Prémio Total:</span>{' '}
                      <strong className="text-emerald-300">
                        {formatCoins(lastTimeline.totalWin)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
