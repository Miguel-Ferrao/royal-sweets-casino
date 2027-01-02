import { formatMissionProgress } from '../../core/formatMoney';
import { BuyMax } from '../../core/BuyMax';
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import { showMaxWin } from '../../core/PrizeDialog';
import {
  AUTO_SPIN_OPTIONS,
  consumeAutoSpin,
  formatAutoSpinBadge,
  isAutoSpinInfinite,
} from '../../core/autoSpin';
import { missionReward } from '../../core/progression/vipConfig';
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
import { BetValueInput } from '../../core/BetValueInput';
import { useBetLadder } from '../../core/useBetLadder';
import { formatHudAmount } from '../../core/formatMoney';
import { MaxBetButton } from '../../core/MaxBetButton';
import { useViewportMode } from '../../core/hooks/useViewportMode';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  formatCoins,
  formatCompactCoins,
  type SlotViewProps,
  type WinTier,
} from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';
import { SYMBOL_SPRITE_URLS } from './assets';
import { MATH_CONFIG } from './config/mathConfig';
import { PAYTABLE_ORDER, SYMBOLS } from './config/symbols';
import { sweetBonanzaEngine, type SpinMode } from './engine/SweetBonanzaEngine';
import { remainingSessionCap, resolveSpin, type SpinTimeline } from './engine/spinResolver';
import { PixiStage } from './renderer/PixiStage';
import { roundCoinAmount } from '../../core/roundCoins.ts';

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
  const { round, tournament, balance } = useSlotRound(game.id);
  const diamonds = useWalletStore((s) => s.diamonds);

  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rightDockRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiStage | null>(null);

  const { isMobileLandscape, isCompactFooter } = useViewportMode();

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
  const bonusVouchers = useProgressionStore((s) => showBuyConfirm === 'super' ? s.superVouchers : s.bonusVouchers);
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
  // A jogada guarda se nasceu do Autoplay; o bónus usa-o para a regra do Turbo.
  const autoLiveRef = useRef(0);
  autoLiveRef.current = autoSpinsLeft;
  const autoRoundRef = useRef(false);
  const mountedRef = useRef(true);
  const celebrationTweenRef = useRef<gsap.core.Tween | null>(null);
  const winCountTweenRef = useRef<gsap.core.Tween | null>(null);

  turboRef.current = turbo;

  const ladder = useBetLadder(game, { round,
    betIndex,
    setBetIndex,
    idle: !isSpinning && autoSpinsLeft <= 0 && !freeSpinMode,
    stakeMultiplier: anteBet ? MATH_CONFIG.anteBetMultiplier : 1,
  });
  const betSteps = ladder.steps;
  const maxAllowedBetIndex = ladder.maxIndex;
  const safeBetIndex = Math.min(betIndex, betSteps.length - 1);

  const baseBet = round.fixedBet ?? betSteps[safeBetIndex] ?? 20;
  const effectiveStake = anteBet
    ? Number(ladder.cost(MATH_CONFIG.anteBetMultiplier))
    : baseBet;
  const buyStandardCost = Number(ladder.cost(MATH_CONFIG.buyFreeSpinsCostMultiplier));
  const buySuperCost = Number(ladder.cost(MATH_CONFIG.buySuperFreeSpinsCostMultiplier));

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

  // Strict single-channel slot BGM lifecycle: enter on mount, immediately stop & unload on exit
  useEffect(() => {
    audioManager.enterSlotAudio('sweet-bonanza');
    return () => {
      audioManager.leaveSlotAudio();
    };
  }, []);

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
        if (mountedRef.current && stageRef.current === stage) {
          setStageReady(true);
          const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 0;
          stage.setSafeInsets(0, 0, 0, rightW);
        }
      })
      .catch((err) => {
        console.error('PixiStage init error:', err);
        if (mountedRef.current && stageRef.current === stage) {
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

  // Sync landscape left-rail & right-dock safe insets instantaneously on orientation change
  useEffect(() => {
    const syncInsets = () => {
      if (isMobileLandscape) {
        const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 166;
        stageRef.current?.setSafeInsets(0, 0, 54, rightW);
      } else {
        stageRef.current?.setSafeInsets(0, 0, 0, 0);
      }
    };
    syncInsets();
    const ro = new ResizeObserver(syncInsets);
    if (rightDockRef.current) ro.observe(rightDockRef.current);
    return () => ro.disconnect();
  }, [stageReady, isMobileLandscape]);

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

  // Animated GSAP celebration overlay for Big / Mega / Sensational Wins (2.5s–4.2s Normal, ~55% faster Turbo)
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

        const isTurbo = turboRef.current;
        const openedAt = performance.now();
        let finishedCounting = false;
        let autoCloseTimer: number | null = null;
        let closed = false;

        const closeOverlay = () => {
          if (closed) return;
          closed = true;
          if (autoCloseTimer !== null) {
            window.clearTimeout(autoCloseTimer);
            autoCloseTimer = null;
          }
          celebrationTweenRef.current?.kill();
          stageRef.current?.stopCelebrationShower();
          setCelebration(null);
          resolve();
        };

        const handleOverlayClick = () => {
          // Protect against accidental click right as overlay appears
          if (performance.now() - openedAt < 350) return;
          if (!finishedCounting) {
            finishedCounting = true;
            celebrationTweenRef.current?.kill();
            setCelebrationDisplay(targetAmount);
            if (autoCloseTimer !== null) window.clearTimeout(autoCloseTimer);
            autoCloseTimer = window.setTimeout(() => {
              if (mountedRef.current) closeOverlay();
            }, isTurbo ? 950 : 1800);
            return;
          }
          closeOverlay();
        };

        setCelebration({
          tier,
          targetAmount,
          multiplier: betForMult > 0 ? targetAmount / betForMult : 0,
          resolveWait: handleOverlayClick,
        });

        const counter = { val: 0 };
        let lastTick = 0;
        const baseDuration = tier === 'sensational' ? 4.1 : tier === 'mega' ? 3.2 : 2.5;
        const duration = isTurbo ? baseDuration * 0.45 : baseDuration;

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
            finishedCounting = true;
            setCelebrationDisplay(targetAmount);
            autoCloseTimer = window.setTimeout(() => {
              if (mountedRef.current) closeOverlay();
            }, isTurbo ? 850 : 1650);
          },
        });
      });
    },
    []
  );

  // Show Free Spins Intro or Summary modal (interactive; Summary rolls up smoothly and skips on 1st click)
  const openFreeSpinsModal = useCallback(
    (kind: 'intro' | 'summary', mode: 'free_spin' | 'super_free_spin', spinsCount: number, totalWin: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        const isTurbo = turboRef.current;
        let summaryTween: gsap.core.Tween | null = null;
        let finishedCounting = kind === 'intro';
        let closed = false;

        const closeModal = () => {
          if (closed) return;
          closed = true;
          summaryTween?.kill();
          setFsModal(null);
          resolve();
        };

        const handleAction = () => {
          if (kind === 'summary' && !finishedCounting) {
            finishedCounting = true;
            summaryTween?.kill();
            setFsSummaryDisplay(totalWin);
            return;
          }
          closeModal();
        };

        setFsModal({
          kind,
          mode,
          spinsCount,
          totalWin,
          resolveWait: handleAction,
        });

        if (kind === 'summary') {
          setFsSummaryDisplay(0);
          const obj = { val: 0 };
          let lastTick = 0;
          summaryTween = gsap.to(obj, {
            val: totalWin,
            duration: isTurbo ? 1.0 : 2.3,
            ease: 'power2.out',
            onUpdate: () => {
              setFsSummaryDisplay(obj.val);
              const now = performance.now();
              if (totalWin > 0 && now - lastTick > 100) {
                lastTick = now;
                audioManager.play('coin_tick', { volumeScale: 0.55 });
              }
            },
            onComplete: () => {
              finishedCounting = true;
              setFsSummaryDisplay(totalWin);
            },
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
      let reachedMax = false;
      let accumulatedWin = initialScatterWin;
      const maxWinCap = remainingSessionCap(sessionBet, 0);

      setFreeSpinMode(mode);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalSpins(totalSpinsPlayed);
      setFreeSpinsTotalWin(accumulatedWin);

      if (!round.battleOption) await openFreeSpinsModal('intro', mode, initialSpins, initialScatterWin);
      if (!mountedRef.current) return;

      stageRef.current?.setFreeSpinMode(true);

      ({ remaining, totalSpinsPlayed, accumulatedWin } = round.restore({ remaining, totalSpinsPlayed, accumulatedWin }));
      while (remaining > 0 && round.hasBoard && mountedRef.current && accumulatedWin < maxWinCap) {
        const before = { remaining, totalSpinsPlayed, accumulatedWin };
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
        round.emit('SPIN_PLACED', {
          bet: sessionBet,
          gameId: game.id,
          isFreeSpin: true,
          isBonusBuy: false,
        });

        const timeline = round.free(before, () => resolveSpin({
          baseBet: sessionBet,
          mode,
          anteBet: false,
          remainingWinCap: remainingSessionCap(sessionBet, accumulatedWin),
        }));
        setLastTimeline(timeline);

        await stageRef.current?.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin) => {
            round.preview(cumWin);
            setCascadeCombo(idx + 1);
            setTumbleWin(cumWin);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`);
          },
          onBombApplied: (_val, runningMult) => {
            setActiveMultiplier(runningMult);
            setStatusBanner(`MULTIPLICADOR TOTAL ×${runningMult}!`);
          },
          onAnticipationChange: (active) => setAnticipationActive(active),
        });

        if (!mountedRef.current) return;

        if (timeline.cascades.length >= 3) {
          round.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          accumulatedWin = roundCoinAmount((accumulatedWin + timeline.totalWin));
          setFreeSpinsTotalWin(accumulatedWin);
          animateWinCounter(timeline.totalWin);

          round.creditWin({
            amount: timeline.totalWin,
            betAmount: sessionBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              mode === 'super_free_spin'
                ? 'Prémio Super Rodada Grátis'
                : 'Prémio Rodada Grátis',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: sessionBet > 0 ? timeline.totalWin / sessionBet : 0,
            bet: sessionBet,
            gameId: game.id,
            mode: mode === 'super_free_spin' ? 'super_bonus' : 'free_spins',
          });

          if (timeline.cappedAtMaxWin || accumulatedWin >= maxWinCap) {
            reachedMax = true;
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, MATH_CONFIG.maxWinMultiplier, accumulatedWin, true);
            if (!mountedRef.current) return;
            break;
          } else if (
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

        await new Promise((r) => window.setTimeout(r, turboRef.current ? 320 : 780));
      }

      if (!mountedRef.current) return;

      if (accumulatedWin > 0) {
        round.emit('BONUS_SESSION_COMPLETED', {
          gameId: game.id,
          bet: sessionBet,
          totalWin: accumulatedWin,
          multiplier: sessionBet > 0 ? accumulatedWin / sessionBet : 0,
          isSuper: mode === 'super_free_spin',
        });
      }

      if (!reachedMax) {
        audioManager.play('big_win');
        if (!round.battleOption) await openFreeSpinsModal('summary', mode, totalSpinsPlayed, accumulatedWin);
      }

      stageRef.current?.setFreeSpinMode(false);
      setFreeSpinMode(null);
      setFreeSpinsLeft(0);
      setActiveMultiplier(0);
      setStatusBanner('Ganha com 8+ símbolos iguais em qualquer posição');
    },
    [round, animateWinCounter, game.id, game.title, openFreeSpinsModal, showCelebrationOverlay]
  );

  /**
   * Executes a single base spin or bonus-buy spin.
   */
  const executeSpin = useCallback(
    async (buyMode?: 'standard' | 'super', useVoucher = false) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && (buyMode || useVoucher)) return;
      if (buyMode && anteBet) return;

      audioManager.unlockAndStartMusic('sweet-bonanza');

      const cost =
        buyMode === 'super'
          ? buySuperCost
          : buyMode === 'standard'
            ? buyStandardCost
            : effectiveStake;

      if (useVoucher && buyMode) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher(buyMode === 'super');
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: buyMode === 'super' ? MATH_CONFIG.buySuperFreeSpinsCostMultiplier : buyMode ? MATH_CONFIG.buyFreeSpinsCostMultiplier : anteBet ? MATH_CONFIG.anteBetMultiplier : 1,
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
          setShowBuyConfirm(null);
          const currentBalance = 'balanceAfter' in debit ? debit.balanceAfter : balance;
          if (buyMode && Number(currentBalance) >= effectiveStake) {
            showTempToast('Saldo insuficiente para comprar este bónus.');
          } else {
            showTempToast('Saldo insuficiente! Usa o Bónus de Recarga ou a Roda da Fortuna.');
            onOpenRefill();
          }
          return;
        }
      }

      // Emit standardized SPIN_PLACED event to global progression bus
      round.emit('SPIN_PLACED', {
        bet: useVoucher ? 0 : cost,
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
      try {
        const timeline = round.base(() => resolveSpin({
          baseBet,
          mode: spinMode,
          anteBet: buyMode ? false : anteBet,
          forceScatters: buyMode ? 4 : 0,
        }));
        setLastTimeline(timeline);

        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin) => {
            round.preview(cumWin);
            setCascadeCombo(idx + 1);
            setTumbleWin(cumWin);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`);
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
          round.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          animateWinCounter(timeline.totalWin);
          round.creditWin({
            amount: timeline.totalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.cascades.length > 1
                ? `Prémio (${timeline.cascades.length} Cascatas)`
                : 'Prémio de Rodada',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: baseBet > 0 ? timeline.totalWin / baseBet : 0,
            bet: baseBet,
            gameId: game.id,
          });

          if (timeline.cappedAtMaxWin) {
            setAutoSpinsLeft(0);
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, MATH_CONFIG.maxWinMultiplier, timeline.totalWin, false);
            if (!mountedRef.current) return;
            round.finish(baseBet);
            return;
          } else if (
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
          stopTurboOnAutoBonus(autoRoundRef.current, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
          setAutoSpinsLeft(0);
          const bonusMode: 'free_spin' | 'super_free_spin' =
            (round.battleOption ?? buyMode) === 'super' ? 'super_free_spin' : 'free_spin';
          round.emit('BONUS_TRIGGERED', {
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
        if (mountedRef.current) round.finish(baseBet);
      } finally {
        if (mountedRef.current) {
          spinningRef.current = false;
          setIsSpinning(false);
          setAnticipationActive(false);
        }
      }
    },
    [
      round,
      tournament,
      balance,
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

  useResumeRound(stageReady, round, executeSpin);

  // Autoplay driver
  useEffect(() => {
    if (autoSpinsLeft <= 0 || isSpinning || freeSpinMode || celebration || fsModal) {
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoSpinsLeft((n) => consumeAutoSpin(n));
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
    if (next > maxAllowedBetIndex && maxAllowedBetIndex < betSteps.length - 1) {
      showTempToast(`Saldo insuficiente para apostar ${formatCompactCoins(betSteps[Math.min(betSteps.length - 1, safeBetIndex + delta)] ?? 0)}.`);
      return;
    }
    audioManager.play('click');
    setBetIndex(Math.max(0, Math.min(maxAllowedBetIndex, next)));
  };

  const handleExitToLobby = () => {
    audioManager.play('click');
    audioManager.leaveSlotAudio();
    onExitToLobby();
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

  const celebrationTitle =
    celebration?.tier === 'sensational'
      ? 'SENSATIONAL WIN!'
      : celebration?.tier === 'mega'
        ? 'MEGA WIN!'
        : 'BIG WIN!';

  const maxBetControl = (
    <MaxBetButton
      compact={isCompactFooter || isMobileLandscape}
      disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)}
      isAtMax={ladder.atMax()}
      onClick={() => {
        audioManager.play('click');
        ladder.selectMax();
      }}
    />
  );

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#060913] text-white select-none">
      {/* MOBILE LANDSCAPE: Sleek vertical floating left utility rail (zero overlap with top marquee!) */}
      {isMobileLandscape && (
        <div
          id="sb-landscape-top-pill"
          className="pointer-events-auto absolute top-1/2 left-[max(0.4rem,env(safe-area-inset-left))] z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-2xl border border-[#00E5FF]/20 bg-[#060913]/80 p-1.5 shadow-xl backdrop-blur-md"
        >
          <button
            id="slot-back-lobby-btn"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode)}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-45"
            title="Voltar ao Lobby"
            aria-label="Lobby"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>

          <button
            id="slot-missions-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowMissionsDrawer((v) => !v);
            }}
            className={`tabular relative flex h-8 w-8 flex-col items-center justify-center rounded-lg border text-[8px] font-bold transition ${
              showMissionsDrawer
                ? 'border-[#E5B84B]/50 bg-[#E5B84B]/15 text-[#E5B84B]'
                : missionsReadyBadge > 0
                  ? 'border-[#10B981]/45 bg-[#10B981]/12 text-[#10B981]'
                  : 'btn-ghost-dark'
            }`}
            title="Missões Diárias"
          >
            <Target className="h-3 w-3 shrink-0" />
            <span>{completedMissionsCount}/3</span>
          </button>

          <button
            id="slot-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
            title="Tabela de Pagamentos"
            aria-label="Info"
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          <button
            id="slot-audio-mute-btn"
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
            title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
            aria-label="Som"
          >
            {audioSettings.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#8B95A5]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
            )}
          </button>

          <button
            disabled={tournament}
            id="slot-refill-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenRefill();
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
              refillStatus.canRefill ? 'btn-vip-gold' : 'btn-ghost-dark'
            }`}
            title="Bónus de Recarga"
            aria-label="Recarga"
          >
            {refillStatus.canRefill ? (
              <Gift className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5 text-[#E5B84B]" />
            )}
          </button>
        </div>
      )}

      {/* Compact Top Slot Header (Desktop & Mobile Portrait only) */}
      {!isMobileLandscape && (
      <header className="z-30 flex shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#111622]/96 px-2.5 py-1.5 backdrop-blur-md sm:gap-2 sm:px-5 sm:py-2">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            id="slot-back-lobby-btn"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode)}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium disabled:opacity-45 sm:h-9 sm:px-3"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Lobby</span>
          </button>

          <div className="flex min-w-0 items-center gap-1">
            <h1 className="truncate text-[11px] font-bold tracking-tight text-white sm:text-sm sm:tracking-wide">
              SWEET BONANZA
            </h1>
            <span className="shrink-0 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/30 sm:text-[11px]">
              2500
            </span>
          </div>
        </div>

        {/* Center Free Spins / Live Status Pill (Desktop) */}
        <div className="hidden items-center gap-2 md:flex">
          {freeSpinMode ? (
            <div className="tabular flex items-center gap-3 rounded-lg border border-[#E5B84B]/40 bg-[#161C2C] px-3.5 py-1 text-xs font-semibold text-white">
              <span className="text-[#8B95A5]">
                {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}:{' '}
                <strong className="text-[#E5B84B]">
                  {freeSpinsLeft}/{freeSpinsTotalSpins}
                </strong>
              </span>
              <span className="h-3.5 w-px bg-white/12" />
              <span className="text-[#8B95A5]">
                GANHO:{' '}
                <strong className="text-[#10B981]">
                  {formatCompactCoins(freeSpinsTotalWin)}
                </strong>
              </span>
            </div>
          ) : (
            <div
              className={`rounded-lg border px-3.5 py-1 text-xs font-medium transition ${
                anticipationActive
                  ? 'animate-pulse border-[#E5B84B]/60 bg-[#E5B84B]/12 text-[#E5B84B]'
                  : 'border-white/[0.08] bg-[#161C2C]/80 text-[#8B95A5]'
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
            <span className="tabular hidden items-center gap-1 rounded-lg border border-[#E5B84B]/30 bg-[#E5B84B]/10 px-2 py-1 text-[11px] font-semibold text-[#E5B84B] lg:inline-flex">
              <Zap className="h-3 w-3" />
              2× {formatMiniTimer(xpBoostRem)}
            </span>
          )}
          {coinBoostRem > 0 && (
            <span className="tabular hidden items-center gap-1 rounded-lg border border-[#E5B84B]/30 bg-[#E5B84B]/10 px-2 py-1 text-[11px] font-semibold text-[#E5B84B] lg:inline-flex">
              <Coins className="h-3 w-3" />
              +50% {formatMiniTimer(coinBoostRem)}
            </span>
          )}

          {/* Diamonds Mini Pill (sm+) */}
          <div
            className="tabular hidden h-9 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#161C2C] px-2.5 text-xs font-semibold text-white sm:flex"
            title="Diamantes"
          >
            <Gem className="h-3.5 w-3.5 text-[#E5B84B]" />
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
            className={`relative flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition sm:h-9 sm:px-2.5 ${
              showMissionsDrawer
                ? 'border-[#E5B84B]/50 bg-[#E5B84B]/15 text-[#E5B84B]'
                : missionsReadyBadge > 0
                  ? 'border-[#10B981]/45 bg-[#10B981]/12 text-[#10B981]'
                  : 'btn-ghost-dark'
            }`}
            title="Missões Diárias"
          >
            <Target className="h-3.5 w-3.5 shrink-0" />
            <span className="tabular text-[11px] sm:text-xs">
              {completedMissionsCount}/3
            </span>
            {missionsReadyBadge > 0 && (
              <span className="flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            )}
          </button>

          <button
            id="slot-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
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
            className="btn-ghost-dark hidden h-8 w-8 items-center justify-center rounded-lg sm:flex sm:h-9 sm:w-9"
            title="Histórico de Prémios"
            aria-label="Histórico"
          >
            <History className="h-4 w-4" />
          </button>

          <button
            id="slot-audio-mute-btn"
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
            title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
            aria-label="Som"
          >
            {audioSettings.muted ? (
              <VolumeX className="h-4 w-4 text-[#8B95A5]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#10B981]" />
            )}
          </button>

          <button
            disabled={tournament}
            id="slot-refill-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenRefill();
            }}
            className={`flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition sm:h-9 sm:px-2.5 ${
              refillStatus.canRefill ? 'btn-vip-gold' : 'btn-ghost-dark'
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
                <Clock className="h-3.5 w-3.5 text-[#E5B84B]" />
                <span className="tabular hidden text-[11px] sm:inline">
                  {formatMiniTimer(refillStatus.cooldownRemainingMs)}
                </span>
              </>
            )}
          </button>
        </div>
      </header>
      )}

      {/* Mobile Free Spins / Anticipation Status Strip (< md, portrait only) */}
      {!isMobileLandscape && (freeSpinMode || anticipationActive) && (
        <div className="tabular z-20 flex shrink-0 items-center justify-center gap-3 border-b border-[#E5B84B]/25 bg-[#161C2C] px-3 py-1 text-[11px] font-semibold text-white md:hidden">
          {freeSpinMode ? (
            <>
              <span className="text-[#8B95A5]">
                {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}:{' '}
                <strong className="text-[#E5B84B]">
                  {freeSpinsLeft}/{freeSpinsTotalSpins}
                </strong>
              </span>
              <span className="h-3 w-px bg-white/15" />
              <span className="text-[#8B95A5]">
                GANHO:{' '}
                <strong className="text-[#10B981]">
                  {formatCompactCoins(freeSpinsTotalWin)}
                </strong>
              </span>
            </>
          ) : (
            <span className="animate-pulse text-[#E5B84B]">{statusBanner}</span>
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
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0E14]/92 backdrop-blur-sm">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-[#E5B84B]" />
            <p className="mt-3 text-xs font-medium text-[#8B95A5]">
              A carregar motor WebGL PixiJS...
            </p>
          </div>
        )}

        {stageError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0E14]/95 p-6 text-center">
            <p className="text-sm font-semibold text-white">{stageError}</p>
            <button
              type="button"
              onClick={onExitToLobby}
              className="btn-ghost-dark mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              Voltar ao Lobby
            </button>
          </div>
        )}

        {/* Left Side Bonus Buy & Ante Bet Controls (Desktop xl+) — HIDDEN during Free Spins! */}
        {!freeSpinMode && (
          <aside className="pointer-events-none absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 xl:flex">
            <button
              id="btn-buy-free-spins"
              type="button"
              disabled={tournament || isSpinning || anteBet}
              onClick={() => {
                if (anteBet) return;
                audioManager.play('click');
                setShowBuyConfirm('standard');
              }}
              title={
                anteBet
                  ? 'Desativa a Aposta Ante +25% para comprar bónus'
                  : 'Comprar 10 Rodadas Grátis'
              }
              className={`pointer-events-auto w-40 rounded-xl p-3 text-left transition ${
                anteBet
                  ? 'cursor-not-allowed border border-white/[0.06] bg-[#111622]/75 text-[#8B95A5] opacity-45'
                  : 'btn-vip-surface disabled:opacity-45'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                <span>{anteBet ? 'Bloqueado' : 'Comprar Bónus'}</span>
                {anteBet ? (
                  <Lock className="h-3 w-3 text-[#8B95A5]" />
                ) : (
                  <span className="tabular font-bold text-[#E5B84B]">100×</span>
                )}
              </div>
              <div className="mt-1 text-xs font-bold text-white">Rodadas Grátis</div>
              <div className="tabular mt-2 rounded-lg border border-white/[0.06] bg-[#0B0E14]/80 px-2 py-1 text-center text-xs font-bold text-white">
                <span title={formatCoins(buyStandardCost)}>{formatCompactCoins(buyStandardCost)}</span>
              </div>
            </button>

            <button
              id="btn-buy-super-spins"
              type="button"
              disabled={tournament || isSpinning || anteBet}
              onClick={() => {
                if (anteBet) return;
                audioManager.play('click');
                setShowBuyConfirm('super');
              }}
              title={
                anteBet
                  ? 'Desativa a Aposta Ante +25% para comprar Super Bónus'
                  : 'Comprar 10 Super Rodadas Grátis'
              }
              className={`pointer-events-auto w-40 rounded-xl p-3 text-left transition ${
                anteBet
                  ? 'cursor-not-allowed border border-white/[0.06] bg-[#111622]/75 text-[#8B95A5] opacity-45'
                  : 'border border-[#E5B84B]/35 bg-[#161C2C]/96 shadow-lg hover:border-[#E5B84B]/65 hover:bg-[#1b2236] disabled:opacity-45'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                <span className="flex items-center gap-1">
                  {anteBet ? <Lock className="h-3 w-3 text-[#8B95A5]" /> : <Flame className="h-3 w-3" />}
                  <span className={anteBet ? 'text-[#8B95A5]' : ''}>
                    {anteBet ? 'Bloqueado' : 'Bombas ≥ 20×'}
                  </span>
                </span>
                {!anteBet && <span className="tabular font-bold">500×</span>}
              </div>
              <div className="mt-1 text-xs font-bold text-white">Super Bónus</div>
              <div className="tabular mt-2 rounded-lg border border-[#E5B84B]/25 bg-[#0B0E14]/85 px-2 py-1 text-center text-xs font-bold text-[#E5B84B]">
                <span title={formatCoins(buySuperCost)}>{formatCompactCoins(buySuperCost)}</span>
              </div>
            </button>

            <button
              id="btn-ante-bet"
              type="button"
              disabled={tournament || isSpinning}
              onClick={() => {
                audioManager.play('click');
                setShowBuyConfirm(null);
                setAnteBet((v) => !v);
              }}
              className={`pointer-events-auto w-40 rounded-xl border p-3 text-left backdrop-blur-md transition disabled:opacity-45 ${
                anteBet
                  ? 'border-[#10B981]/60 bg-[#10B981]/15 text-white'
                  : 'border-white/[0.08] bg-[#161C2C]/92 text-white hover:border-white/[0.16]'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                <span>Ante +25%</span>
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    anteBet ? 'bg-[#10B981]' : 'bg-white/25'
                  }`}
                />
              </div>
              <div className="mt-1 text-xs font-bold text-white">Mais Scatters</div>
              <div
                className={`mt-1.5 text-[10px] font-bold uppercase tracking-wider ${
                  anteBet ? 'text-[#10B981]' : 'text-[#8B95A5]'
                }`}
              >
                {anteBet ? 'Ativado' : 'Desativado'}
              </div>
            </button>
          </aside>
        )}

        {/* Floating Live Tumble + Multiplier Ticker (Bottom-center so top SWEET BONANZA 2500 marquee is NEVER overlapped) */}
        {(tumbleWin > 0 || activeMultiplier > 0) && (
          <div
            id="tumble-win-ticker"
            className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2"
          >
            <div className="flex items-center gap-2.5 rounded-xl border border-[#E5B84B]/40 bg-[#111622]/94 px-4 py-1.5 shadow-xl backdrop-blur-md">
              <div className="text-center">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                  {cascadeCombo > 1 ? `Cascata ×${cascadeCombo}` : 'Ganho'}
                </div>
                <div className="tabular text-base font-bold leading-tight text-white sm:text-lg">
                  {formatCompactCoins(tumbleWin)}
                </div>
              </div>
              {activeMultiplier > 0 && (
                <>
                  <span className="text-sm font-bold text-[#8B95A5]">×</span>
                  <div className="tabular rounded-md bg-[#E5B84B]/15 px-2.5 py-0.5 text-sm font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/35">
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
            className="absolute right-3 top-3 z-30 flex max-w-[300px] items-center gap-2.5 rounded-xl border border-[#10B981]/35 bg-[#111622]/96 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
          >
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#10B981]" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
                Missão Concluída
              </div>
              <div className="truncate text-xs font-semibold text-white">
                {missionToast.title}
              </div>
            </div>
            <button
              disabled={tournament}
              type="button"
              onClick={() => {
                const res = claimMission(missionToast.uid);
                if (res.ok) audioManager.play('free_spins_trigger');
              }}
              className="btn-primary-emerald shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold"
            >
              Resgatar
            </button>
            <button
              type="button"
              onClick={dismissMissionToast}
              className="rounded-lg p-0.5 text-[#8B95A5] hover:bg-white/[0.06] hover:text-white"
              aria-label="Fechar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Discrete In-Slot Daily Missions Drawer */}
        {showMissionsDrawer && (
          <div
            id="slot-missions-drawer"
            className="absolute right-3 top-3 z-30 w-[300px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/[0.1] bg-[#161C2C]/98 p-3.5 shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Target className="h-4 w-4 text-[#E5B84B]" />
                <span className="tabular text-xs font-bold uppercase tracking-wider text-white">
                  Missões Diárias ({completedMissionsCount}/3)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionsDrawer(false)}
                className="rounded-lg p-1 text-[#8B95A5] hover:bg-white/[0.06] hover:text-white"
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
                        ? 'border-white/[0.06] bg-[#111622]/70 opacity-65'
                        : m.completed
                          ? 'border-[#10B981]/35 bg-[#10B981]/[0.07]'
                          : 'border-white/[0.07] bg-[#111622]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{m.title}</span>
                      {m.completed && !m.claimed ? (
                        <button
                          disabled={tournament}
                          type="button"
                          onClick={() => {
                            const res = claimMission(m.uid);
                            if (res.ok) audioManager.play('free_spins_trigger');
                          }}
                          className="btn-primary-emerald rounded-md px-2 py-0.5 text-[10px] font-bold"
                        >
                          Resgatar
                        </button>
                      ) : m.claimed ? (
                        <span className="text-[10px] font-semibold text-[#10B981]">
                          ✓ Resgatada
                        </span>
                      ) : (
                        <span className="tabular text-[10px] font-semibold text-[#E5B84B]">
                          +{formatCompactCoins(missionReward(m, useProgressionStore.getState()).coins)} / +{missionReward(m, useProgressionStore.getState()).diamonds}◆
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full rounded-full ${
                            m.completed ? 'bg-[#10B981]' : 'bg-[#E5B84B]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="tabular text-[10px] text-[#8B95A5]">
                        {formatMissionProgress(m)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {allMissionsClaimed && !dailyChestClaimed && (
              <button
                disabled={tournament}
                type="button"
                onClick={() => {
                  const res = claimDailyChest();
                  if (res.ok) audioManager.play('big_win');
                }}
                className="btn-vip-gold mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Abrir Baú Diário</span>
              </button>
            )}

          </div>
        )}

        {/* Toast Notification */}
        {toastError && (
          <div className="absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-white/[0.12] bg-[#161C2C]/96 px-4 py-2 text-center text-xs font-semibold text-white shadow-xl">
            {toastError}
          </div>
        )}
      </div>

      {/* Compact 3-Column Bonus & Ante Row on Tablet / Mobile (< xl, portrait only) — HIDDEN during Free Spins! */}
      {!isMobileLandscape && !freeSpinMode && (
        <div className="z-20 grid shrink-0 grid-cols-3 gap-1.5 border-t border-white/[0.08] bg-[#111622] px-2.5 py-1.5 xl:hidden">
          <button
            id="btn-buy-free-spins-mobile"
            type="button"
            disabled={tournament || isSpinning || anteBet}
            onClick={() => {
              if (anteBet) return;
              audioManager.play('click');
              setShowBuyConfirm('standard');
            }}
            className={`flex flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center leading-tight transition ${
              anteBet
                ? 'cursor-not-allowed border border-white/[0.06] bg-[#161C2C]/60 text-[#8B95A5] opacity-45'
                : 'btn-vip-surface disabled:opacity-45'
            }`}
          >
            <span className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-[#8B95A5]">
              {anteBet && <Lock className="h-2.5 w-2.5 shrink-0" />}
              <span>{anteBet ? 'Bloqueado' : 'Bónus 100×'}</span>
            </span>
            <span className="tabular mt-0.5 text-[11px] font-bold text-white">
              {formatCompactCoins(buyStandardCost)}
            </span>
          </button>

          <button
            id="btn-buy-super-spins-mobile"
            type="button"
            disabled={tournament || isSpinning || anteBet}
            onClick={() => {
              if (anteBet) return;
              audioManager.play('click');
              setShowBuyConfirm('super');
            }}
            className={`flex flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center leading-tight transition ${
              anteBet
                ? 'cursor-not-allowed border border-white/[0.06] bg-[#161C2C]/60 text-[#8B95A5] opacity-45'
                : 'border border-[#E5B84B]/35 bg-[#161C2C] hover:border-[#E5B84B]/60 disabled:opacity-45'
            }`}
          >
            <span
              className={`flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide ${
                anteBet ? 'text-[#8B95A5]' : 'text-[#E5B84B]'
              }`}
            >
              {anteBet ? (
                <Lock className="h-2.5 w-2.5 shrink-0" />
              ) : (
                <Flame className="h-2.5 w-2.5 shrink-0" />
              )}
              <span>{anteBet ? 'Bloqueado' : 'Super 500×'}</span>
            </span>
            <span
              className={`tabular mt-0.5 text-[11px] font-bold ${
                anteBet ? 'text-[#8B95A5]' : 'text-[#E5B84B]'
              }`}
            >
              {formatCompactCoins(buySuperCost)}
            </span>
          </button>

          <button
            id="btn-ante-bet-mobile"
            type="button"
            disabled={tournament || isSpinning}
            onClick={() => {
              audioManager.play('click');
              setShowBuyConfirm(null);
              setAnteBet((v) => !v);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-center leading-tight transition disabled:opacity-45 ${
              anteBet
                ? 'border-[#10B981]/60 bg-[#10B981]/15 text-white'
                : 'border-white/[0.08] bg-[#161C2C] text-white'
            }`}
          >
            <span className="text-[9px] font-semibold uppercase tracking-wide text-[#8B95A5]">
              Ante +25%
            </span>
            <span
              className={`tabular mt-0.5 text-[11px] font-bold ${
                anteBet ? 'text-[#10B981]' : 'text-white'
              }`}
            >
              2× {anteBet ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      )}

      {/* Bottom Casino HUD Bar (Desktop & Mobile/Tablet Portrait) */}
      {!isMobileLandscape && (
      <footer className="vip-hud-bar z-30 shrink-0 px-2.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:px-5 lg:py-2.5">
        {(() => {
          const hudBalCompact = formatHudAmount(tournament ? balance : ladder.balance, { compact: true });
          const hudBalDesktop = formatHudAmount(tournament ? balance : ladder.balance, { compact: false });
          const hudWinCompact = formatHudAmount(displayWin, { compact: true });
          const hudWinDesktop = formatHudAmount(displayWin, { compact: false });
          return isCompactFooter ? (
        /* MOBILE & TABLET PORTRAIT 2-ROW CONSOLE */
        <div className="mx-auto flex max-w-2xl flex-col gap-2">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-white/[0.07] bg-[#161C2C] px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                <Coins className="h-2.5 w-2.5 shrink-0 text-[#E5B84B]" />
                <span>Saldo <span className="virtual-tag">FUN</span></span>
              </div>
              <div
                className="tabular truncate whitespace-nowrap text-xs font-bold text-white sm:text-sm"
                title={hudBalCompact.full}
              >
                <span className="hud-money">{hudBalCompact.display}</span>
              </div>
            </div>

            <div className="min-w-0 text-center">
              <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Prémio
              </div>
              <div
                className={`tabular truncate whitespace-nowrap text-xs font-bold sm:text-sm ${
                  displayWin > 0 ? 'text-[#E5B84B]' : 'text-[#8B95A5]'
                }`}
                title={hudWinCompact.full}
              >
                <span className="hud-money">{hudWinCompact.display}</span>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Aposta {anteBet ? '(Ante)' : ''}
              </div>
              <div className="mt-0.5 flex items-center gap-1">
                <button
                  type="button"
                  disabled={tournament || isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                  onClick={() => adjustBet(-1)}
                  className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
                  aria-label="Diminuir aposta"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="tabular min-w-[44px] text-center text-xs font-bold text-white">
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                </span>
                <button
                  type="button"
                  disabled={tournament || isSpinning ||
                    Boolean(freeSpinMode) ||
                    safeBetIndex >= maxAllowedBetIndex
                  }
                  onClick={() => adjustBet(1)}
                  className={`flex h-6 w-6 items-center justify-center rounded-md border disabled:opacity-35 ${
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < betSteps.length - 1
                      ? 'border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]'
                      : 'btn-ghost-dark'
                  }`}
                  aria-label="Aumentar aposta"
                >
                  {safeBetIndex >= maxAllowedBetIndex &&
                  maxAllowedBetIndex < betSteps.length - 1 ? (
                    <Lock className="h-2.5 w-2.5" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                </button>
                {maxBetControl}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              id="slot-turbo-btn-mobile"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                turbo
                  ? 'border-[#E5B84B]/50 bg-[#E5B84B]/15 text-[#E5B84B]'
                  : 'btn-ghost-dark'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Turbo</span>
            </button>

            <div className="relative shrink-0">
              {autoSpinsLeft > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setAutoSpinsLeft(0);
                  }}
                  className="tabular flex h-10 items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 text-xs font-bold text-rose-300"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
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
                  className="btn-ghost-dark flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-40"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Auto</span>
                </button>
              )}

              {showAutoMenu && (
                <div className="absolute bottom-12 left-0 z-40 w-44 rounded-xl border border-white/[0.1] bg-[#161C2C] p-2 shadow-2xl">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Rodadas Automáticas
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {AUTO_SPIN_OPTIONS.map((count) => (
                      <button
                        key={String(count)}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu(false);
                          setAutoSpinsLeft(count);
                        }}
                        className={`tabular rounded-lg border border-white/[0.06] bg-[#111622] py-1.5 text-xs font-bold text-white transition hover:border-[#10B981]/50 hover:bg-[#10B981]/15 hover:text-[#10B981] ${isAutoSpinInfinite(count) ? 'col-span-2' : ''}`}
                      >
                        {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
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
              className="btn-primary-emerald flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCw className={`h-4 w-4 shrink-0 ${isSpinning ? 'animate-spin' : ''}`} />
              <span className="tabular truncate">
                {freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}
              </span>
            </button>
          </div>
        </div>
          ) : (
        /* DESKTOP & TABLET LANDSCAPE SINGLE-ROW CONSOLE */
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          {/* Left: Balance & Bet Selector */}
          <div className="flex min-w-0 items-center gap-3 md:gap-5">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                <Coins className="h-3 w-3 shrink-0 text-[#E5B84B]" />
                <span>Saldo <span className="virtual-tag">FUN</span></span>
              </div>
              <div
                id="slot-hud-balance"
                className="tabular truncate whitespace-nowrap text-sm font-bold text-white md:text-base"
                title={hudBalDesktop.full}
              >
                <span className="hud-money">{hudBalDesktop.display}</span>
              </div>
            </div>

            <div className="h-7 w-px shrink-0 bg-white/[0.08]" />

            <div className="shrink-0">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Aposta {anteBet ? '(Ante)' : ''}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <button
                  id="slot-bet-minus-btn"
                  type="button"
                  disabled={tournament || isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                  onClick={() => adjustBet(-1)}
                  className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                  aria-label="Diminuir aposta"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span
                  id="slot-hud-bet"
                  className="tabular min-w-[64px] text-center text-sm font-bold text-white"
                >
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                </span>
                <button
                  id="slot-bet-plus-btn"
                  type="button"
                  disabled={tournament || isSpinning ||
                    Boolean(freeSpinMode) ||
                    safeBetIndex >= maxAllowedBetIndex
                  }
                  onClick={() => adjustBet(1)}
                  className={`flex h-7 w-7 items-center justify-center rounded-md border transition disabled:opacity-35 ${
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < betSteps.length - 1
                      ? 'border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]'
                      : 'btn-ghost-dark'
                  }`}
                  title={
                    safeBetIndex >= maxAllowedBetIndex &&
                    maxAllowedBetIndex < betSteps.length - 1
                      ? 'Saldo insuficiente para subir a aposta'
                      : 'Aumentar aposta'
                  }
                  aria-label="Aumentar aposta"
                >
                  {safeBetIndex >= maxAllowedBetIndex &&
                  maxAllowedBetIndex < betSteps.length - 1 ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                </button>
                {maxBetControl}
              </div>
            </div>
          </div>

          {/* Center: Animated Win Display */}
          <div className="flex min-w-0 flex-col items-center text-center">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              {freeSpinMode ? 'Prémio da Rodada Grátis' : 'Último Prémio'}
            </div>
            <div
              id="slot-hud-win"
              className={`tabular max-w-full truncate whitespace-nowrap text-lg font-bold transition md:text-xl ${
                displayWin > 0 ? 'text-[#E5B84B]' : 'text-[#8B95A5]'
              }`}
              title={hudWinDesktop.full}
            >
              <span className="hud-money">{hudWinDesktop.display}</span>
            </div>
          </div>

          {/* Right: Turbo + Autoplay + Main Spin Button */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              id="slot-turbo-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-10 items-center gap-1 rounded-lg border px-3 text-xs font-semibold transition ${
                turbo
                  ? 'border-[#E5B84B]/50 bg-[#E5B84B]/15 text-[#E5B84B]'
                  : 'btn-ghost-dark'
              }`}
              title="Modo Turbo"
            >
              <Zap className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Turbo</span>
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
                  className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 text-xs font-bold text-rose-300"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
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
                  className="btn-ghost-dark flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Auto</span>
                </button>
              )}

              {showAutoMenu && (
                <div className="absolute bottom-12 right-0 z-40 w-44 rounded-xl border border-white/[0.1] bg-[#161C2C] p-2 shadow-2xl">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Rodadas Automáticas
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {AUTO_SPIN_OPTIONS.map((count) => (
                      <button
                        key={String(count)}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu(false);
                          setAutoSpinsLeft(count);
                        }}
                        className={`tabular rounded-lg border border-white/[0.06] bg-[#111622] py-1.5 text-xs font-bold text-white transition hover:border-[#10B981]/50 hover:bg-[#10B981]/15 hover:text-[#10B981] ${isAutoSpinInfinite(count) ? 'col-span-2' : ''}`}
                      >
                        {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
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
              className="btn-primary-emerald flex h-10 items-center gap-2 rounded-lg px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45 md:h-11 md:px-6"
            >
              <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
              <span className="tabular">
                {freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}
              </span>
            </button>
          </div>
        </div>
          );
        })()}
      </footer>
      )}

      {/* MOBILE LANDSCAPE: Pragmatic Play style sleek translucent Right Control Dock */}
      {isMobileLandscape && (
        <aside
          ref={rightDockRef}
          id="sb-landscape-dock"
          className="pointer-events-auto absolute top-0 right-0 bottom-0 z-30 flex w-[166px] flex-col justify-between border-l border-[#00E5FF]/20 bg-[#060913]/82 py-2 pr-[max(0.5rem,env(safe-area-inset-right))] pl-2.5 shadow-2xl backdrop-blur-md"
        >
          {/* Top Readout: Saldo & Prémio */}
          <div className="space-y-1 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 py-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                Saldo <span className="virtual-tag">FUN</span>
              </span>
              <span
                id="sb-hud-balance-landscape"
                className="tabular truncate text-[11px] font-bold text-white"
              >
                {formatCompactCoins(balance)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 border-t border-white/[0.06] pt-1">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                Prémio
              </span>
              <span
                className={`tabular truncate text-[11px] font-bold ${
                  displayWin > 0 ? 'text-[#E5B84B]' : 'text-[#8B95A5]'
                }`}
              >
                {formatCompactCoins(displayWin)}
              </span>
            </div>
          </div>

          {/* Compact Bonus Buy & Ante +25% Row (hidden during Free Spins) */}
          {!freeSpinMode && (
            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  id="btn-buy-free-spins-landscape"
                  type="button"
                  disabled={tournament || isSpinning || anteBet}
                  onClick={() => {
                    if (anteBet) return;
                    audioManager.play('click');
                    setShowBuyConfirm('standard');
                  }}
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition ${
                    anteBet
                      ? 'cursor-not-allowed border-white/[0.06] bg-[#111827]/50 opacity-45'
                      : 'border-white/[0.12] bg-[#111827]/80 hover:border-[#00E5FF]/40 disabled:opacity-45'
                  }`}
                >
                  <span className="flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wide text-[#94A3B8]">
                    {anteBet && <Lock className="h-2 w-2" />}
                    {anteBet ? 'Bloq.' : '100×'}
                  </span>
                  <span className="tabular text-[10px] font-bold text-white">
                    {formatCompactCoins(buyStandardCost)}
                  </span>
                </button>
                <button
                  id="btn-buy-super-spins-landscape"
                  type="button"
                  disabled={tournament || isSpinning || anteBet}
                  onClick={() => {
                    if (anteBet) return;
                    audioManager.play('click');
                    setShowBuyConfirm('super');
                  }}
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition ${
                    anteBet
                      ? 'cursor-not-allowed border-white/[0.06] bg-[#111827]/50 opacity-45'
                      : 'border-[#E5B84B]/45 bg-[#111827]/80 hover:border-[#E5B84B]/80 disabled:opacity-45'
                  }`}
                >
                  <span
                    className={`flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wide ${
                      anteBet ? 'text-[#8B95A5]' : 'text-[#E5B84B]'
                    }`}
                  >
                    {anteBet ? <Lock className="h-2 w-2" /> : <Flame className="h-2.5 w-2.5" />}
                    {anteBet ? 'Bloq.' : '500×'}
                  </span>
                  <span
                    className={`tabular text-[10px] font-bold ${
                      anteBet ? 'text-[#8B95A5]' : 'text-[#E5B84B]'
                    }`}
                  >
                    {formatCompactCoins(buySuperCost)}
                  </span>
                </button>
              </div>
              <button
                id="btn-ante-bet-landscape"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm(null);
                  setAnteBet((v) => !v);
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-45 ${
                  anteBet
                    ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                    : 'border-white/[0.08] bg-[#111827]/70 text-[#94A3B8]'
                }`}
              >
                <span>ANTE +25% (2×)</span>
                <span>{anteBet ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          )}

          {/* Hero Spin Button */}
          <button
            id="slot-spin-btn-landscape"
            type="button"
            disabled={!stageReady || isSpinning || Boolean(freeSpinMode)}
            onClick={() => executeSpin()}
            className="btn-primary-emerald flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-extrabold shadow-[0_0_24px_rgba(16,185,129,0.35)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCw className={`h-4.5 w-4.5 ${isSpinning ? 'animate-spin' : ''}`} />
            <span className="tabular text-[10px] tracking-wide">
              {freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}
            </span>
          </button>

          {/* Compact Bet Stepper & Turbo/Auto Row */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-0.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-1 py-0.5">
              <button
                type="button"
                disabled={tournament || isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                onClick={() => adjustBet(-1)}
                className="btn-ghost-dark flex h-6 w-6 shrink-0 items-center justify-center rounded-md disabled:opacity-35"
                aria-label="Diminuir aposta"
              >
                <Minus className="h-3 w-3" />
              </button>
              <div className="min-w-0 text-center">
                <div className="text-[8px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                  Aposta {anteBet ? 'Ante' : ''}
                </div>
                <div className="tabular truncate text-[11px] font-bold text-white">
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                </div>
              </div>
              <button
                type="button"
                disabled={tournament || isSpinning ||
                  Boolean(freeSpinMode) ||
                  safeBetIndex >= maxAllowedBetIndex
                }
                onClick={() => adjustBet(1)}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border disabled:opacity-35 ${
                  safeBetIndex >= maxAllowedBetIndex &&
                  maxAllowedBetIndex < betSteps.length - 1
                    ? 'border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]'
                    : 'btn-ghost-dark'
                }`}
                aria-label="Aumentar aposta"
              >
                {safeBetIndex >= maxAllowedBetIndex &&
                maxAllowedBetIndex < betSteps.length - 1 ? (
                  <Lock className="h-2.5 w-2.5" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
              </button>
              {maxBetControl}
            </div>

            <div className="relative grid grid-cols-2 gap-1">
              <button
                id="slot-turbo-btn-landscape"
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  setTurbo((t) => !t);
                }}
                className={`flex h-7 items-center justify-center gap-1 rounded-lg border text-[10px] font-semibold transition ${
                  turbo
                    ? 'border-[#00E5FF]/55 bg-[#00E5FF]/15 text-[#00E5FF]'
                    : 'btn-ghost-dark'
                }`}
              >
                <Zap className="h-3 w-3" />
                <span>Turbo</span>
              </button>

              {autoSpinsLeft > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setAutoSpinsLeft(0);
                  }}
                  className="tabular flex h-7 items-center justify-center gap-1 rounded-lg border border-rose-500/45 bg-rose-600/90 text-[10px] font-bold text-white"
                >
                  <Square className="h-2.5 w-2.5 fill-white" />
                  <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
                </button>
              ) : (
                <button
                  id="slot-auto-btn-landscape"
                  type="button"
                  disabled={Boolean(freeSpinMode)}
                  onClick={() => {
                    audioManager.play('click');
                    setShowAutoMenu((s) => !s);
                  }}
                  className="btn-ghost-dark flex h-7 items-center justify-center gap-1 rounded-lg text-[10px] font-semibold disabled:opacity-40"
                >
                  <Repeat className="h-3 w-3" />
                  <span>Auto</span>
                </button>
              )}

              {showAutoMenu && (
                <div className="glass-panel absolute right-[172px] bottom-0 z-40 w-40 rounded-xl p-2">
                  <div className="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Auto Spins
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1">
                    {AUTO_SPIN_OPTIONS.map((count) => (
                      <button
                        key={String(count)}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu(false);
                          setAutoSpinsLeft(count);
                        }}
                        className={`tabular rounded-lg bg-white/[0.06] py-1 text-xs font-bold text-white transition hover:bg-[#10B981] hover:text-[#04150E] ${isAutoSpinInfinite(count) ? 'col-span-2' : ''}`}
                      >
                        {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Buy Bonus Confirmation Modal */}
      {showBuyConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowBuyConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-panel p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-reward/30 bg-reward/10 text-reward">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-white">
              {showBuyConfirm === 'super'
                ? 'Comprar Super Bónus (500×)'
                : 'Comprar Rodadas Grátis (100×)'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {showBuyConfirm === 'super'
                ? 'Garante 4+ Scatters imediatos e 10 Super Rodadas Grátis onde todas as Bombas Multiplicadoras valem entre 20× e 2.500×.'
                : 'Garante 4+ Scatters imediatos e ativa 10 Rodadas Grátis com Bombas Multiplicadoras até 2.500×.'}
            </p>
            {(() => {
              const activeBuyCost = showBuyConfirm === 'super' ? buySuperCost : buyStandardCost;
              const buyFactor = showBuyConfirm === 'super' ? MATH_CONFIG.buySuperFreeSpinsCostMultiplier : MATH_CONFIG.buyFreeSpinsCostMultiplier;
              const canAffordBuy = ladder.covers(buyFactor);
              return (
                <>
                  <div className="mt-5 rounded-xl border border-white/[0.08] bg-night py-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                      Custo Total ({showBuyConfirm === 'super' ? '500×' : '100×'} Aposta)
                    </div>
                    <div className="tabular mt-1 text-2xl font-bold text-reward" title={formatCoins(ladder.cost(buyFactor))}>
                      {formatCompactCoins(activeBuyCost)}
                    </div>
                    <div><BuyMax ladder={ladder} factor={buyFactor} />
                    </div>
                  </div>
                  {!canAffordBuy && (
                    <p role="status" className="mt-2.5 text-xs font-semibold text-rose-400">
                      Saldo insuficiente para esta compra.
                    </p>
                  )}
                  <div className="mt-5 flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowBuyConfirm(null)}
                      className="btn-ghost-dark flex-1 rounded-xl py-2.5 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      id="confirm-buy-bonus-btn"
                      type="button"
                      disabled={isSpinning || Boolean(freeSpinMode) || !canAffordBuy}
                      onClick={() => executeSpin(showBuyConfirm)}
                      className="btn-action flex-1 rounded-xl py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Confirmar Compra
                    </button>
                  </div>
                </>
              );
            })()}
            {bonusVouchers > 0 && (
              <button
                id="sb-use-voucher-btn"
                type="button"
                onClick={() => executeSpin(showBuyConfirm, true)}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-coral/45 bg-coral/12 py-2.5 text-xs font-bold text-coral transition hover:bg-coral/20"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Usar Voucher (Grátis • {bonusVouchers}{' '}
                {bonusVouchers === 1 ? 'disponível' : 'disponíveis'})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Free Spins Intro & Summary Modal */}
      {fsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-[#E5B84B]/35 bg-[#161C2C] p-7 text-center shadow-2xl">
            <img
              src={
                fsModal.kind === 'intro'
                  ? SYMBOL_SPRITE_URLS.scatter
                  : SYMBOL_SPRITE_URLS.multiplier_bomb
              }
              alt="Bónus"
              className="mx-auto h-20 w-20 object-contain drop-shadow-2xl"
            />
            <div className="mt-2.5 text-[11px] font-semibold uppercase tracking-widest text-[#E5B84B]">
              {fsModal.mode === 'super_free_spin'
                ? 'Super Rodadas Grátis'
                : 'Rodadas Grátis'}
            </div>
            <h2 className="tabular mt-1 text-2xl font-bold text-white sm:text-3xl">
              {fsModal.kind === 'intro'
                ? `Conseguiste ${fsModal.spinsCount} Rodadas Grátis!`
                : 'Ganho Total do Bónus'}
            </h2>

            {fsModal.kind === 'intro' ? (
              <p className="mt-2.5 text-xs leading-relaxed text-[#8B95A5]">
                {fsModal.mode === 'super_free_spin'
                  ? 'Todas as Bombas Multiplicadoras começam em 20× e podem atingir 2.500×.'
                  : 'Bombas multiplicadoras de 2× até 2.500× somam-se e multiplicam as tuas cascatas.'}
              </p>
            ) : (
              <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#111622] py-4">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#8B95A5]">
                  Ganho Total em {fsModal.spinsCount} Rodadas
                </div>
                <div className="tabular mt-1 text-3xl font-extrabold text-[#E5B84B] sm:text-4xl">
                  {formatCompactCoins(fsSummaryDisplay)}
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
              className="btn-primary-emerald mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {fsModal.kind === 'intro' ? 'Começar' : 'Recolher Prémio'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Big / Mega / Sensational Win Celebration Overlay */}
      {celebration && (
        <div
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => celebration.resolveWait()}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5B84B]/55 bg-[#111622]/96 px-8 py-7 text-center shadow-[0_24px_80px_rgba(0,0,0,0.8)]">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#E5B84B]">
              {celebrationTitle}
            </div>
            <div className="tabular mt-3 text-4xl font-extrabold text-white sm:text-5xl">
              {formatCompactCoins(celebrationDisplay)}
            </div>
            <div className="tabular mt-3 inline-block rounded-lg border border-[#E5B84B]/35 bg-[#E5B84B]/12 px-3.5 py-1 text-sm font-bold text-[#E5B84B]">
              {celebration.multiplier.toFixed(1)}× Aposta
            </div>
            <div className="mt-5 text-[11px] text-[#8B95A5]">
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
            className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#161C2C] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#111622] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-white sm:text-lg">
                  Sweet Bonanza 2500 — Tabela de Pagamentos
                </h2>
                <p className="tabular text-xs text-[#8B95A5]">
                  Valores exibidos para aposta base atual de{' '}
                  <strong className="text-white"><span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span></strong> • RTP{' '}
                  {MATH_CONFIG.targetRtp}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="rounded-lg p-1.5 text-[#8B95A5] hover:bg-white/[0.06] hover:text-white"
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
                      className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#111622] p-3"
                    >
                      <img
                        src={SYMBOL_SPRITE_URLS[id]}
                        alt={sym.name}
                        className="h-13 w-13 shrink-0 object-contain"
                      />
                      <div className="flex-1 text-xs">
                        <div className="font-semibold text-white">{sym.name}</div>
                        <div className="tabular mt-1 space-y-0.5 text-[#8B95A5]">
                          <div className="flex justify-between">
                            <span>12+</span>
                            <span className="font-bold text-[#E5B84B]">
                              {formatCompactCoins(baseBet * p.tier12Plus)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>10-11</span>
                            <span className="text-white">{formatCompactCoins(baseBet * p.tier10_11)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>8-9</span>
                            <span className="text-white">{formatCompactCoins(baseBet * p.tier8_9)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Special Symbols */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3.5 rounded-xl border border-white/[0.08] bg-[#111622] p-4">
                  <img
                    src={SYMBOL_SPRITE_URLS.scatter}
                    alt="Scatter"
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                  <div className="text-xs leading-relaxed text-[#8B95A5]">
                    <div className="text-sm font-bold text-white">
                      Chupa-Chupa Scatter
                    </div>
                    <p className="mt-1">
                      4, 5 ou 6 Scatters pagam <strong className="text-white">3× / 5× / 100×</strong> e
                      ativam <strong className="text-white">10 Rodadas Grátis</strong>. 3+ Scatters
                      durante o bónus adicionam <strong className="text-white">+5 Rodadas Grátis</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 rounded-xl border border-[#E5B84B]/20 bg-[#111622] p-4">
                  <img
                    src={SYMBOL_SPRITE_URLS.multiplier_bomb}
                    alt="Bomba Multiplicadora"
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                  <div className="text-xs leading-relaxed text-[#8B95A5]">
                    <div className="text-sm font-bold text-[#E5B84B]">
                      Bomba Multiplicadora (2× até 2500×)
                    </div>
                    <p className="mt-1">
                      Aparece nas Rodadas Grátis e permanece até ao fim das cascatas. No
                      final, todas as bombas somam-se e multiplicam o ganho da rodada.
                    </p>
                  </div>
                </div>
              </div>

              {/* Last Spin Deterministic PRNG Audit */}
              {lastTimeline && (
                <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-4 text-xs text-[#8B95A5]">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Auditoria Técnica da Última Rodada (PRNG Seed)
                  </div>
                  <div className="tabular mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <span>Seed:</span>{' '}
                      <code className="text-[#E5B84B]">{lastTimeline.seed}</code>
                    </div>
                    <div>
                      <span>Cascatas:</span>{' '}
                      <strong className="text-white">{lastTimeline.cascades.length}</strong>
                    </div>
                    <div>
                      <span>Multiplicador:</span>{' '}
                      <strong className="text-[#E5B84B]">
                        {lastTimeline.totalMultiplier}×
                      </strong>
                    </div>
                    <div>
                      <span>Prémio Total:</span>{' '}
                      <strong className="text-[#10B981]">
                        {formatCompactCoins(lastTimeline.totalWin)}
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
