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
import { FIVE_LIONS_SPRITE_URLS } from './assets';
import {
  FIVE_LIONS_MATH_CONFIG,
  FIVE_LIONS_MAX_WIN_CAP_MULT,
} from './config/mathConfig';
import {
  FIVE_LIONS_SYMBOLS,
  FREE_SPIN_OPTIONS,
  PAYTABLE_ORDER,
} from './config/symbols';
import {
  fiveLionsEngine,
  type ResolvedFreeSpinChoice,
} from './engine/FiveLionsEngine';
import {
  resolveFiveLionsSpin,
  type FiveLionsTimeline,
} from './engine/spinResolver';
import { FreeSpinsPicker } from './FreeSpinsPicker';
import { PixiStage } from './renderer/PixiStage';
import { roundCoinAmount } from '../../core/roundCoins.ts';

interface FiveLionsViewProps extends SlotViewProps {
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

interface PickerPendingState {
  scatterCount: number;
  scatterPayout: number;
  resolveChoice: (choice: ResolvedFreeSpinChoice) => void;
}

interface FreeSpinsSummaryState {
  spinsPlayed: number;
  totalWin: number;
  multipliers: readonly [number, number, number];
  resolveWait: () => void;
}

export function FiveLionsView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: FiveLionsViewProps) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const diamonds = useWalletStore((s) => s.diamonds);

  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const bonusVouchers = useProgressionStore((s) => s.bonusVouchers);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const bottomChromeRef = useRef<HTMLDivElement | null>(null);
  const rightDockRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiStage | null>(null);

  const { isMobileLandscape, isCompactFooter } = useViewportMode();

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    audioManager.getSettings()
  );
  const [stageReady, setStageReady] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  const [betIndex, setBetIndex] = useState(3);
  const [anteBet, setAnteBet] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoSpinsLeft, setAutoSpinsLeft] = useState(0);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);
  const [showBuyConfirm, setShowBuyConfirm] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  // Live Megaways telemetry
  const [currentMegaways, setCurrentMegaways] = useState(44_100);
  const [displayWin, setDisplayWin] = useState(0);
  const [anticipationActive, setAnticipationActive] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>(
    'Até 200.704 Megaways • Leão Wild Multiplica até 40×'
  );
  const [lastTimeline, setLastTimeline] = useState<FiveLionsTimeline | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Free Spins state
  const [activeFsChoice, setActiveFsChoice] = useState<ResolvedFreeSpinChoice | null>(
    null
  );
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsTotalSpins, setFreeSpinsTotalSpins] = useState(0);
  const [freeSpinsTotalWin, setFreeSpinsTotalWin] = useState(0);

  // Overlays
  const [pickerState, setPickerState] = useState<PickerPendingState | null>(null);
  const [fsSummary, setFsSummary] = useState<FreeSpinsSummaryState | null>(null);
  const [fsSummaryDisplay, setFsSummaryDisplay] = useState(0);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [celebrationDisplay, setCelebrationDisplay] = useState(0);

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
    idle: !isSpinning && autoSpinsLeft <= 0 && !activeFsChoice,
    stakeMultiplier: anteBet ? FIVE_LIONS_MATH_CONFIG.anteBetMultiplier : 1,
  });
  const betSteps = ladder.steps;
  const maxAllowedBetIndex = ladder.maxIndex;
  const safeBetIndex = Math.min(betIndex, betSteps.length - 1);
  const baseBet = round.fixedBet ?? betSteps[safeBetIndex] ?? 20;
  const effectiveStake = anteBet
    ? Number(ladder.cost(FIVE_LIONS_MATH_CONFIG.anteBetMultiplier))
    : baseBet;
  const buyBonusCost = Number(ladder.cost(FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier));
  const inFreeSpins = Boolean(activeFsChoice);

  useEffect(() => {
    onBusyChange?.(
      isSpinning ||
        inFreeSpins ||
        Boolean(pickerState) ||
        Boolean(celebration) ||
        Boolean(fsSummary)
    );
  }, [isSpinning, inFreeSpins, pickerState, celebration, fsSummary, onBusyChange]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  // Strict single-channel slot BGM lifecycle: enter five-lions on mount, stop & unload on exit
  useEffect(() => {
    audioManager.enterSlotAudio('five-lions');
    return () => {
      audioManager.leaveSlotAudio();
    };
  }, []);

  // Initialize PixiJS v8 Dynamic Megaways Stage
  useEffect(() => {
    mountedRef.current = true;
    const host = canvasHostRef.current;
    if (!host) return;

    const stage = new PixiStage(host);
    stageRef.current = stage;

    const idle = fiveLionsEngine.generateIdleGrid();
    setCurrentMegaways(idle.megaways);

    stage
      .init(idle.grid, idle.reelHeights, idle.megaways)
      .then(() => {
        if (mountedRef.current && stageRef.current === stage) {
          setStageReady(true);
          const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 0;
          if (rightW > 0) {
            stage.setSafeInsets(0, 0, 54, rightW);
          } else {
            const topH = topChromeRef.current?.getBoundingClientRect().height ?? 48;
            const botH = bottomChromeRef.current?.getBoundingClientRect().height ?? 92;
            const leftW = window.innerWidth >= 1280 ? 186 : 0;
            stage.setSafeInsets(topH, botH, leftW, 0);
          }
        }
      })
      .catch((err) => {
        console.error('FiveLions PixiStage init error:', err);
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

  // Sync WebGL safe insets across Desktop, Mobile Portrait & Mobile Landscape
  useEffect(() => {
    const syncInsets = () => {
      if (isMobileLandscape) {
        const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 166;
        stageRef.current?.setSafeInsets(0, 0, 54, rightW);
      } else {
        const topH = topChromeRef.current?.getBoundingClientRect().height ?? 48;
        const botH = bottomChromeRef.current?.getBoundingClientRect().height ?? 92;
        const leftW = window.innerWidth >= 1280 ? 186 : 0;
        stageRef.current?.setSafeInsets(topH, botH, leftW, 0);
      }
    };
    syncInsets();
    window.addEventListener('resize', syncInsets);
    const ro = new ResizeObserver(syncInsets);
    if (topChromeRef.current) ro.observe(topChromeRef.current);
    if (bottomChromeRef.current) ro.observe(bottomChromeRef.current);
    if (rightDockRef.current) ro.observe(rightDockRef.current);
    return () => {
      window.removeEventListener('resize', syncInsets);
      ro.disconnect();
    };
  }, [stageReady, isMobileLandscape, inFreeSpins, anticipationActive]);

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

  const showTempToast = useCallback((msg: string) => {
    setToastError(msg);
    window.setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const showCelebrationOverlay = useCallback(
    (
      tier: Exclude<WinTier, 'none' | 'normal'>,
      targetAmount: number,
      betForMult: number
    ) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        audioManager.play('gong');
        audioManager.playWinFanfare(tier);
        stageRef.current?.startCelebrationShower();
        stageRef.current?.triggerCelebrationShake(
          tier === 'sensational' ? 11 : tier === 'mega' ? 8.5 : 6
        );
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

  const openVolatilityPicker = useCallback(
    (scatterCount: number, scatterPayout: number) => {
      return new Promise<ResolvedFreeSpinChoice>((resolve) => {
        setPickerState({
          scatterCount,
          scatterPayout,
          resolveChoice: (choice) => {
            setPickerState(null);
            resolve(choice);
          },
        });
      });
    },
    []
  );

  const openFreeSpinsSummary = useCallback(
    (
      spinsPlayed: number,
      totalWin: number,
      multipliers: readonly [number, number, number]
    ) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        const isTurbo = turboRef.current;
        let summaryTween: gsap.core.Tween | null = null;
        let finishedCounting = false;
        let closed = false;

        const closeSummary = () => {
          if (closed) return;
          closed = true;
          summaryTween?.kill();
          setFsSummary(null);
          resolve();
        };

        const handleAction = () => {
          if (!finishedCounting) {
            finishedCounting = true;
            summaryTween?.kill();
            setFsSummaryDisplay(totalWin);
            return;
          }
          closeSummary();
        };

        setFsSummaryDisplay(0);
        setFsSummary({
          spinsPlayed,
          totalWin,
          multipliers,
          resolveWait: handleAction,
        });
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
      });
    },
    []
  );

  /**
   * Executes the player-chosen Free Spins session (with epic accelerated Chinese OST & retriggers).
   */
  const runFreeSpinsSession = useCallback(
    async (
      choice: ResolvedFreeSpinChoice,
      sessionBet: number,
      initialScatterWin: number
    ) => {
      let remaining = choice.spins;
      let totalSpinsPlayed = choice.spins;
      let accumulatedWin = initialScatterWin;
      const maxWinCap = sessionBet * FIVE_LIONS_MAX_WIN_CAP_MULT;

      setActiveFsChoice(choice);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalSpins(totalSpinsPlayed);
      setFreeSpinsTotalWin(accumulatedWin);

      audioManager.switchBgmTrack('five-lions-fs');
      stageRef.current?.setFreeSpinMode(true);

      const multLabel = choice.multipliers.map((m) => `${m}×`).join('/');

      ({ remaining, totalSpinsPlayed, accumulatedWin } = round.restore({ remaining, totalSpinsPlayed, accumulatedWin }));
      while (remaining > 0 && round.hasBoard && mountedRef.current && accumulatedWin < maxWinCap) {
        const before = { remaining, totalSpinsPlayed, accumulatedWin };
        remaining -= 1;
        setFreeSpinsLeft(remaining);
        stageRef.current?.setBottomBanner(
          `RODADAS GRÁTIS ${remaining + 1}/${totalSpinsPlayed}  •  WILD ${multLabel}`,
          true
        );
        setStatusBanner(
          `RODADAS GRÁTIS • Wilds Multiplicadores ${multLabel}`
        );

        audioManager.play('spin_start');
        round.emit('SPIN_PLACED', {
          bet: sessionBet,
          gameId: game.id,
          isFreeSpin: true,
          isBonusBuy: false,
        });

        const timeline = round.free(before, () => resolveFiveLionsSpin({
          baseBet: sessionBet,
          mode: 'free_spin',
          freeSpinMultipliers: choice.multipliers,
          remainingWinCap: Math.max(0, maxWinCap - accumulatedWin),
        }));
        setLastTimeline(timeline);

        await stageRef.current?.playTimeline(timeline, turboRef.current, {
          onMegawaysReveal: (ways) => setCurrentMegaways(ways),
          onCascadeWin: (idx, _stepWin, cumWin, wildMult) => {
            round.preview(cumWin);
            stageRef.current?.setMachineWin(cumWin, wildMult, `CASCATA ×${idx + 1}`);
            setStatusBanner(
              wildMult > 1
                ? `LEÃO WILD ${wildMult}× • ${formatCompactCoins(cumWin)}`
                : `CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`
            );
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
          stageRef.current?.setMachineWin(
            timeline.totalWin,
            timeline.maxWildMultiplierInSpin,
            'GANHO BÓNUS'
          );

          round.creditWin({
            amount: timeline.totalWin,
            betAmount: sessionBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.maxWildMultiplierInSpin > 1
                ? `Rodada Grátis (Wild ${timeline.maxWildMultiplierInSpin}×)`
                : 'Prémio Rodada Grátis',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: sessionBet > 0 ? timeline.totalWin / sessionBet : 0,
            bet: sessionBet,
            gameId: game.id,
            mode: 'free_spins',
          });

          if (accumulatedWin >= maxWinCap) {
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, FIVE_LIONS_MAX_WIN_CAP_MULT, accumulatedWin, true);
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
          remaining += choice.spins;
          totalSpinsPlayed += choice.spins;
          setFreeSpinsLeft(remaining);
          setFreeSpinsTotalSpins(totalSpinsPlayed);
          showTempToast(`RETRIGGER YIN-YANG! +${choice.spins} Rodadas Grátis!`);
        }

        if (timeline.maxWinCapped) break;
        await new Promise((r) => window.setTimeout(r, turboRef.current ? 310 : 760));
      }

      if (!mountedRef.current) return;

      if (accumulatedWin > 0) {
        round.emit('BONUS_SESSION_COMPLETED', {
          gameId: game.id,
          bet: sessionBet,
          totalWin: accumulatedWin,
          multiplier: sessionBet > 0 ? accumulatedWin / sessionBet : 0,
          isSuper: false,
        });
      }

      if (accumulatedWin < maxWinCap) {
        audioManager.play('gong');
        if (!round.battleOption) await openFreeSpinsSummary(totalSpinsPlayed, accumulatedWin, choice.multipliers);
      }

      if (mountedRef.current) {
        audioManager.switchBgmTrack('five-lions');
      }
      stageRef.current?.setFreeSpinMode(false);
      stageRef.current?.setMachineWin(accumulatedWin, 0, 'TOTAL BÓNUS');
      setActiveFsChoice(null);
      setFreeSpinsLeft(0);
      setStatusBanner('Até 200.704 Megaways • Leão Wild Multiplica até 40×');
    },
    [
      round,
      animateWinCounter,
      game.id,
      game.title,
      openFreeSpinsSummary,
      showCelebrationOverlay,
      showTempToast,
    ]
  );

  /**
   * Executes a base Megaways spin or 100x Bonus Buy (supports Free Bonus Voucher).
   */
  const executeSpin = useCallback(
    async (buyBonus = false, useVoucher = false) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && (buyBonus || useVoucher)) return;
      if (buyBonus && anteBet) return;

      audioManager.unlockAndStartMusic('five-lions');

      const cost = buyBonus ? buyBonusCost : effectiveStake;
      if (useVoucher && buyBonus) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher();
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: buyBonus ? FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier : anteBet ? FIVE_LIONS_MATH_CONFIG.anteBetMultiplier : 1,
          amount: cost,
          gameId: game.id,
          gameTitle: game.title,
          isBonusBuy: buyBonus,
          label: buyBonus
            ? 'Compra Bónus 5 Lions (100×)'
            : anteBet
              ? 'Aposta (Ante +25%)'
              : 'Aposta Megaways',
        });

        if (!debit.ok) {
          setAutoSpinsLeft(0);
          showTempToast('Saldo insuficiente! Usa o Bónus de Recarga ou a Roda da Fortuna.');
          onOpenRefill();
          return;
        }
      }

      round.emit('SPIN_PLACED', {
        bet: useVoucher ? 0 : cost,
        gameId: game.id,
        isFreeSpin: false,
        isBonusBuy: buyBonus,
      });

      spinningRef.current = true;
      setIsSpinning(true);
      setShowBuyConfirm(false);
      setShowAutoMenu(false);
      setDisplayWin(0);
      stageRef.current.setMachineWin(0);
      setStatusBanner(
        buyBonus
          ? 'A invocar Medalhões Yin-Yang...'
          : 'A rodar 6 rolos Megaways...'
      );

      audioManager.play('spin_start');

      try {
        const timeline = round.base(() => resolveFiveLionsSpin({
          baseBet,
          mode: 'base',
          anteBet: buyBonus ? false : anteBet,
          forceBonusBuyScatters: buyBonus,
        }));
        setLastTimeline(timeline);

        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onMegawaysReveal: (ways) => setCurrentMegaways(ways),
          onCascadeWin: (idx, _stepWin, cumWin, wildMult) => {
            round.preview(cumWin);
            stageRef.current?.setMachineWin(cumWin, wildMult, `CASCATA ×${idx + 1}`);
            setStatusBanner(
              wildMult > 1
                ? `LEÃO WILD ${wildMult}× • ${formatCompactCoins(cumWin)}`
                : `CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`
            );
          },
          onAnticipationChange: (active) => {
            setAnticipationActive(active);
            if (active) {
              setStatusBanner('TAMBORES TAIKO! Mais 1 Yin-Yang para Rodadas Grátis!');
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
          stageRef.current?.setMachineWin(
            timeline.totalWin,
            timeline.maxWildMultiplierInSpin,
            'GANHO'
          );

          round.creditWin({
            amount: timeline.totalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.maxWildMultiplierInSpin > 1
                ? `Prémio Megaways (Wild ${timeline.maxWildMultiplierInSpin}×)`
                : timeline.cascades.length > 1
                  ? `Prémio Megaways (${timeline.cascades.length} Cascatas)`
                  : 'Prémio Megaways',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: baseBet > 0 ? timeline.totalWin / baseBet : 0,
            bet: baseBet,
            gameId: game.id,
          });

          if (timeline.totalWin >= baseBet * FIVE_LIONS_MAX_WIN_CAP_MULT) {
            setAutoSpinsLeft(0);
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, FIVE_LIONS_MAX_WIN_CAP_MULT, timeline.totalWin, false);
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
          setStatusBanner('Até 200.704 Megaways • Leão Wild Multiplica até 40×');
        }

        // Open 7-Option Free Spins Volatility Picker if 3+ Yin-Yang Scatters landed!
        if (timeline.scatterResult.triggeredFreeSpins) {
          stopTurboOnAutoBonus(autoRoundRef.current, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
          setAutoSpinsLeft(0);
          const choice = await round.choice(() => openVolatilityPicker(
            timeline.scatterResult.count,
            timeline.scatterResult.payout
          ));
          if (!mountedRef.current) return;

          round.emit('BONUS_TRIGGERED', {
            gameId: game.id,
            isSuper: choice.optionId === 'fs_6' || choice.optionId === 'fs_mystery',
            awardedSpins: choice.spins,
          });

          await runFreeSpinsSession(choice, baseBet, timeline.scatterResult.payout);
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
      animateWinCounter,
      anteBet,
      baseBet,
      buyBonusCost,
      effectiveStake,
      game.id,
      game.title,
      onOpenRefill,
      openVolatilityPicker,
      runFreeSpinsSession,
      showCelebrationOverlay,
      showTempToast,
      stageReady,
    ]
  );

  useResumeRound(stageReady, round, executeSpin);

  // Autoplay driver
  useEffect(() => {
    if (
      autoSpinsLeft <= 0 ||
      isSpinning ||
      inFreeSpins ||
      pickerState ||
      celebration ||
      fsSummary
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoSpinsLeft((n) => consumeAutoSpin(n));
      executeSpin(false);
    }, turbo ? 260 : 520);
    return () => window.clearTimeout(timer);
  }, [
    autoSpinsLeft,
    isSpinning,
    inFreeSpins,
    pickerState,
    celebration,
    fsSummary,
    executeSpin,
    turbo,
  ]);

  // Space to spin, Esc to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (showInfoModal) setShowInfoModal(false);
        if (showBuyConfirm) setShowBuyConfirm(false);
        if (showMissionsDrawer) setShowMissionsDrawer(false);
        return;
      }
      if (e.code !== 'Space') return;
      if (showInfoModal || showBuyConfirm || pickerState || celebration || fsSummary) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      executeSpin(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    executeSpin,
    showInfoModal,
    showBuyConfirm,
    showMissionsDrawer,
    pickerState,
    celebration,
    fsSummary,
  ]);

  const adjustBet = (delta: number) => {
    if (isSpinning || inFreeSpins) return;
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
      ? 'SUPER WIN!'
      : celebration?.tier === 'mega'
        ? 'MEGA WIN!'
        : 'BIG WIN!';

  const maxBetControl = (
    <MaxBetButton
      compact={isCompactFooter || isMobileLandscape}
      disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins}
      isAtMax={ladder.atMax()}
      onClick={() => {
        audioManager.play('click');
        ladder.selectMax();
      }}
    />
  );

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#040A1E] text-[#F8FAFC] select-none">
      {/* Full-Screen PixiJS v8 Dynamic Megaways WebGL Stage */}
      <div
        ref={canvasHostRef}
        id="five-lions-webgl-stage"
        className="absolute inset-0 z-0 h-full w-full"
      />

      {/* MOBILE LANDSCAPE: Sleek Vertical Left Utility Rail */}
      {isMobileLandscape && (
        <div
          id="fl-landscape-left-rail"
          className="pointer-events-auto absolute top-1/2 left-[max(0.4rem,env(safe-area-inset-left))] z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-2xl border border-[#E5B84B]/28 bg-[#060913]/82 p-1.5 shadow-xl backdrop-blur-md"
        >
          <button
            id="fl-back-lobby-btn"
            type="button"
            disabled={isSpinning || inFreeSpins}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40"
            title="Voltar ao Lobby"
            aria-label="Lobby"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>

          <button
            id="fl-missions-btn"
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
            id="fl-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
            title="Tabela de Pagamentos & 7 Opções"
            aria-label="Info"
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          <button
            id="fl-audio-mute-btn"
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
            id="fl-refill-btn"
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

      {/* Foreground HUD & Interactive Overlays */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col">
        {/* Top Translucent Glass Chrome (Desktop & Mobile Portrait only) */}
        {!isMobileLandscape && (
          <div ref={topChromeRef} className="pointer-events-auto z-30 shrink-0">
            <header className="flex h-12 items-center justify-between gap-1.5 border-b border-[#E5B84B]/18 bg-[#060913]/80 px-2.5 backdrop-blur-md sm:h-13 sm:gap-2 sm:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  id="fl-back-lobby-btn"
                  type="button"
                  disabled={isSpinning || inFreeSpins}
                  onClick={handleExitToLobby}
                  className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold disabled:opacity-40 sm:px-2.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Lobby</span>
                </button>

                <div className="flex min-w-0 items-center gap-1.5">
                  <h1 className="truncate text-xs font-bold tracking-tight text-white sm:text-sm">
                    5 LIONS{' '}
                    <span className="ml-1 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/35">
                      MEGAWAYS
                    </span>
                  </h1>
                </div>
              </div>

              {/* Center Live Status / Free Spins Telemetry (Desktop) */}
              <div className="hidden items-center gap-2 md:flex">
                {activeFsChoice ? (
                  <div className="tabular flex items-center gap-3 rounded-lg border border-[#E5B84B]/45 bg-[#0A1228]/90 px-3.5 py-1 text-xs font-semibold text-white">
                    <span className="text-[#E5B84B]">RODADAS GRÁTIS</span>
                    <span className="font-bold">
                      {freeSpinsLeft}/{freeSpinsTotalSpins}
                    </span>
                    <span className="h-3 w-px bg-white/[0.14]" />
                    <span className="text-[#00E5FF]">
                      Wild {activeFsChoice.multipliers.map((m) => `${m}×`).join('/')}
                    </span>
                    <span className="h-3 w-px bg-white/[0.14]" />
                    <span className="text-[#10B981]">
                      {formatCompactCoins(freeSpinsTotalWin)}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
                      anticipationActive
                        ? 'animate-pulse border-[#E5B84B]/60 bg-[#E5B84B]/15 text-[#FFE484]'
                        : 'border-white/[0.08] bg-[#060913]/55 text-[#CBD5E1]'
                    }`}
                  >
                    {statusBanner}
                  </div>
                )}
              </div>

              {/* Top Right Minimalist Controls */}
              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                {xpBoostRem > 0 && (
                  <span className="tabular hidden items-center gap-1 rounded-md border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-1 text-[10px] font-semibold text-[#00E5FF] lg:inline-flex">
                    <Zap className="h-3 w-3" />
                    2× {formatMiniTimer(xpBoostRem)}
                  </span>
                )}
                {coinBoostRem > 0 && (
                  <span className="tabular hidden items-center gap-1 rounded-md border border-[#10B981]/30 bg-[#10B981]/10 px-2 py-1 text-[10px] font-semibold text-[#10B981] lg:inline-flex">
                    <Coins className="h-3 w-3" />
                    +50% {formatMiniTimer(coinBoostRem)}
                  </span>
                )}

                <div
                  className="tabular hidden h-8 items-center gap-1 rounded-lg border border-[#00E5FF]/20 bg-[#0A1224]/80 px-2.5 text-xs font-semibold text-white sm:flex"
                  title="Diamantes"
                >
                  <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>{diamonds}</span>
                </div>

                <button
                  id="fl-missions-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setShowMissionsDrawer((v) => !v);
                  }}
                  className={`tabular relative flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition sm:px-2.5 ${
                    showMissionsDrawer
                      ? 'border-[#E5B84B]/45 bg-[#161C2C]/90 text-[#E5B84B]'
                      : missionsReadyBadge > 0
                        ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                        : 'btn-ghost-dark'
                  }`}
                >
                  <Target className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-[11px]">{completedMissionsCount}/3</span>
                </button>

                <button
                  id="fl-info-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setShowInfoModal(true);
                  }}
                  className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
                  title="Tabela de Pagamentos & Regras"
                  aria-label="Tabela de Pagamentos"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenHistory();
                  }}
                  className="btn-ghost-dark hidden h-8 w-8 items-center justify-center rounded-lg sm:flex"
                  title="Histórico de Prémios"
                  aria-label="Histórico"
                >
                  <History className="h-3.5 w-3.5" />
                </button>

                <button
                  id="fl-audio-mute-btn"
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
                  id="fl-refill-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenRefill();
                  }}
                  className={`tabular flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition sm:px-2.5 ${
                    refillStatus.canRefill ? 'btn-vip-gold' : 'btn-ghost-dark'
                  }`}
                >
                  {refillStatus.canRefill ? (
                    <>
                      <Gift className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Bónus</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5 text-[#E5B84B]" />
                      <span className="hidden text-[11px] sm:inline">
                        {formatMiniTimer(refillStatus.cooldownRemainingMs)}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {(activeFsChoice || anticipationActive) && (
              <div className="tabular flex items-center justify-center gap-3 border-b border-[#E5B84B]/25 bg-[#060913]/82 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md md:hidden">
                {activeFsChoice ? (
                  <>
                    <span className="text-[#E5B84B]">
                      FS {freeSpinsLeft}/{freeSpinsTotalSpins}
                    </span>
                    <span className="h-3 w-px bg-white/[0.15]" />
                    <span className="text-[#00E5FF]">
                      Wild {activeFsChoice.multipliers.map((m) => `${m}×`).join('/')}
                    </span>
                    <span className="h-3 w-px bg-white/[0.15]" />
                    <span className="text-[#10B981]">
                      {formatCompactCoins(freeSpinsTotalWin)}
                    </span>
                  </>
                ) : (
                  <span className="animate-pulse text-[#FFE484]">{statusBanner}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Middle Overlay Layer over Full-Screen WebGL Stage */}
        <div className="pointer-events-none relative flex min-h-0 flex-1 overflow-hidden">
          {!stageReady && !stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#040A1E]/92 backdrop-blur-sm">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/[0.1] border-t-[#E5B84B]" />
              <p className="mt-3 text-xs font-medium text-[#94A3B8]">
                A carregar 5 Lions Megaways (200.704 Ways WebGL)...
              </p>
            </div>
          )}

          {stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#040A1E]/95 p-6 text-center">
              <p className="text-sm font-semibold text-rose-400">{stageError}</p>
              <button
                type="button"
                onClick={handleExitToLobby}
                className="btn-ghost-dark mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Voltar ao Lobby
              </button>
            </div>
          )}

          {/* Left Desktop Bonus Buy & Ante Bet Controls (xl+, hidden during Free Spins & Mobile Landscape) */}
          {!isMobileLandscape && !inFreeSpins && (
            <aside className="pointer-events-none absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2.5 xl:flex">
              <button
                id="fl-btn-buy-bonus"
                type="button"
                disabled={tournament || isSpinning || anteBet}
                onClick={() => {
                  if (anteBet) return;
                  audioManager.play('click');
                  setShowBuyConfirm(true);
                }}
                title={
                  anteBet
                    ? 'Desativa a Aposta Ante +25% para comprar bónus'
                    : 'Comprar Rodadas Grátis (7 Opções de Volatilidade)'
                }
                className={`pointer-events-auto w-44 rounded-xl border p-3 text-left transition ${
                  anteBet
                    ? 'cursor-not-allowed border-white/[0.06] bg-[#0B1224]/60 opacity-45'
                    : 'border-[#E5B84B]/45 bg-[#0A1328]/92 shadow-lg hover:border-[#FFE484]/80 hover:bg-[#101C3A] disabled:opacity-45'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                  <span>{anteBet ? 'Bloqueado' : 'Comprar Bónus'}</span>
                  {anteBet ? (
                    <Lock className="h-3 w-3 text-[#8B95A5]" />
                  ) : (
                    <span className="tabular font-bold">100×</span>
                  )}
                </div>
                <div className="mt-0.5 text-xs font-bold text-white">
                  7 Opções Free Spins
                </div>
                <div
                  className={`tabular mt-2 rounded-lg px-2.5 py-1.5 text-center text-sm font-bold ${
                    anteBet
                      ? 'bg-[#060913]/60 text-[#8B95A5]'
                      : 'bg-[#E5B84B] text-[#060913]'
                  }`}
                >
                  {formatCompactCoins(buyBonusCost)}
                </div>
              </button>

              <button
                id="fl-btn-ante-bet"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm(false);
                  setAnteBet((v) => !v);
                }}
                className={`pointer-events-auto w-44 rounded-xl border p-3 text-left backdrop-blur-md transition disabled:opacity-45 ${
                  anteBet
                    ? 'border-[#10B981]/65 bg-[#10B981]/15 text-white'
                    : 'border-white/[0.1] bg-[#0A1328]/88 text-white hover:border-[#00E5FF]/35'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  <span>Ante Bet +25%</span>
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      anteBet ? 'bg-[#10B981]' : 'bg-white/25'
                    }`}
                  />
                </div>
                <div className="mt-1 text-xs font-bold text-white">
                  Mais Yin-Yang
                </div>
                <div
                  className={`mt-1.5 text-[10px] font-bold uppercase tracking-wider ${
                    anteBet ? 'text-[#10B981]' : 'text-[#8B95A5]'
                  }`}
                >
                  {anteBet ? 'Ativado' : 'Desativado'}
                </div>
              </button>

              <div className="pointer-events-auto w-44 rounded-xl border border-[#E5B84B]/22 bg-[#060913]/85 p-2.5 backdrop-blur-md">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                  Wild Leão Dourado
                </div>
                <div className="tabular mt-1 text-[10px] leading-relaxed text-[#CBD5E1]">
                  Multiplica combinações vencedoras até{' '}
                  <strong className="text-[#FFE484]">40×</strong> no jogo base e bónus.
                </div>
              </div>
            </aside>
          )}

          {/* Mission Completed Toast */}
          {missionToast && !showMissionsDrawer && (
            <div
              id="fl-mission-complete-toast"
              className="pointer-events-auto absolute right-3 top-3 z-30 flex max-w-[300px] items-center gap-2.5 rounded-xl border border-[#10B981]/35 bg-[#0A1124]/96 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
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
                className="rounded-lg p-0.5 text-[#8B95A5] hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* In-Slot Missions Drawer */}
          {showMissionsDrawer && (
            <div
              id="fl-missions-drawer"
              className="pointer-events-auto glass-panel absolute right-3 top-3 z-30 w-[300px] max-w-[calc(100vw-24px)] rounded-2xl p-3.5"
            >
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Target className="h-4 w-4 text-[#00E5FF]" />
                  <span className="tabular text-xs font-bold uppercase tracking-wider text-white">
                    Missões Diárias ({completedMissionsCount}/3)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMissionsDrawer(false)}
                  className="rounded-lg p-1 text-[#8B95A5] hover:text-white"
                  aria-label="Fechar missões"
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
                          ? 'border-white/[0.06] bg-[#060913]/60 opacity-65'
                          : m.completed
                            ? 'border-[#10B981]/35 bg-[#10B981]/[0.07]'
                            : 'border-white/[0.08] bg-[#060913]/80'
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
                        <div className="neo-xp-track h-1.5 flex-1 overflow-hidden rounded-full">
                          <div
                            className={`h-full rounded-full ${
                              m.completed ? 'bg-[#10B981]' : 'neo-xp-fill'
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
            <div className="pointer-events-auto absolute bottom-12 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-[#E5B84B]/35 bg-[#0A1228]/96 px-4 py-2 text-center text-xs font-semibold text-white shadow-xl">
              {toastError}
            </div>
          )}
        </div>

        {/* Bottom Translucent Glassmorphism Control Dock (Desktop & Mobile Portrait only) */}
        {!isMobileLandscape && (
          <div
            ref={bottomChromeRef}
            className="pointer-events-auto z-30 shrink-0 border-t border-[#E5B84B]/18 bg-gradient-to-t from-[#060913]/95 via-[#091124]/82 to-[#091124]/56 backdrop-blur-md"
          >
            {/* Mobile / Tablet Bonus Buy + Ante Row (< xl, hidden during Free Spins) */}
            {!inFreeSpins && (
              <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] px-2.5 py-1.5 xl:hidden">
                <button
                  id="fl-btn-buy-bonus-mobile"
                  type="button"
                  disabled={tournament || isSpinning || anteBet}
                  onClick={() => {
                    if (anteBet) return;
                    audioManager.play('click');
                    setShowBuyConfirm(true);
                  }}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 transition ${
                    anteBet
                      ? 'cursor-not-allowed border-white/[0.06] bg-[#0B1224]/55 opacity-45'
                      : 'border-[#E5B84B]/45 bg-[#0E1833]/80 hover:border-[#FFE484]/80 disabled:opacity-45'
                  }`}
                >
                  <span className="text-left leading-tight">
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#E5B84B]">
                      {anteBet && <Lock className="h-2.5 w-2.5" />}
                      {anteBet ? 'Bloqueado' : 'Bónus 100×'}
                    </span>
                    <span className="block text-[9px] text-[#94A3B8]">7 Opções FS</span>
                  </span>
                  <span className="tabular text-xs font-bold text-[#FFE484]">
                    {formatCompactCoins(buyBonusCost)}
                  </span>
                </button>

                <button
                  id="fl-btn-ante-bet-mobile"
                  type="button"
                  disabled={tournament || isSpinning}
                  onClick={() => {
                    audioManager.play('click');
                    setShowBuyConfirm(false);
                    setAnteBet((v) => !v);
                  }}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 transition disabled:opacity-45 ${
                    anteBet
                      ? 'border-[#10B981]/65 bg-[#10B981]/15 text-white'
                      : 'border-white/[0.1] bg-[#0E1833]/80 text-white'
                  }`}
                >
                  <span className="text-left leading-tight">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-white">
                      Ante +25%
                    </span>
                    <span className="block text-[9px] text-[#94A3B8]">2× Yin-Yang</span>
                  </span>
                  <span
                    className={`tabular text-xs font-bold ${
                      anteBet ? 'text-[#10B981]' : 'text-[#8B95A5]'
                    }`}
                  >
                    {anteBet ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}

            <footer className="px-2.5 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-2.5">
              {(() => {
                const hudBalCompact = formatHudAmount(tournament ? balance : ladder.balance, { compact: true });
                const hudBalDesktop = formatHudAmount(tournament ? balance : ladder.balance, { compact: false });
                const hudWinCompact = formatHudAmount(displayWin, { compact: true });
                const hudWinDesktop = formatHudAmount(displayWin, { compact: false });
                return isCompactFooter ? (
              /* MOBILE & TABLET PORTRAIT 2-ROW CONSOLE */
              <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B1328]/78 px-2.5 py-1.5">
                  <div className="min-w-0">
                    <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                      Saldo <span className="virtual-tag">FUN</span>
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
                        displayWin > 0 ? 'text-[#FFE484]' : 'text-[#8B95A5]'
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
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex === 0}
                        onClick={() => adjustBet(-1)}
                        className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
                        aria-label="Diminuir aposta"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="tabular min-w-[44px] text-center text-xs font-bold text-white">
                        <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                      </span>
                      <button
                        type="button"
                        disabled={tournament || isSpinning ||
                          inFreeSpins ||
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
                    id="fl-turbo-btn-mobile"
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      setTurbo((t) => !t);
                    }}
                    className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-3 text-xs font-semibold transition ${
                      turbo
                        ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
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
                        className="tabular flex h-10 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-xs font-semibold text-white"
                      >
                        <Square className="h-3 w-3 fill-white" />
                        <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
                      </button>
                    ) : (
                      <button
                        id="fl-auto-btn-mobile"
                        type="button"
                        disabled={inFreeSpins}
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu((s) => !s);
                        }}
                        className="btn-ghost-dark flex h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        <span>Auto</span>
                      </button>
                    )}

                    {showAutoMenu && (
                      <div className="glass-panel absolute bottom-12 left-0 z-40 w-44 rounded-xl p-2">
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
                              className={`tabular rounded-lg bg-white/[0.06] py-1.5 text-xs font-bold text-white transition hover:bg-[#10B981] hover:text-[#04150E] ${isAutoSpinInfinite(count) ? 'col-span-2' : ''}`}
                            >
                              {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    id="fl-spin-btn-mobile"
                    type="button"
                    disabled={!stageReady || isSpinning || inFreeSpins}
                    onClick={() => executeSpin(false)}
                    className="btn-primary-emerald flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RotateCw className={`h-4 w-4 shrink-0 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span className="tabular truncate">
                      {inFreeSpins ? `FS (${freeSpinsLeft})` : 'RODAR'}
                    </span>
                  </button>
                </div>
              </div>
                ) : (
              /* DESKTOP & TABLET LANDSCAPE SINGLE-ROW CONSOLE */
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                      Saldo <span className="virtual-tag">FUN</span>
                    </div>
                    <div
                      id="fl-hud-balance"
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
                        id="fl-bet-minus-btn"
                        type="button"
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex === 0}
                        onClick={() => adjustBet(-1)}
                        className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                        aria-label="Diminuir aposta"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span
                        id="fl-hud-bet"
                        className="tabular min-w-[64px] text-center text-sm font-bold text-white"
                      >
                        <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                      </span>
                      <button
                        id="fl-bet-plus-btn"
                        type="button"
                        disabled={tournament || isSpinning ||
                          inFreeSpins ||
                          safeBetIndex >= maxAllowedBetIndex
                        }
                        onClick={() => adjustBet(1)}
                        className={`flex h-7 w-7 items-center justify-center rounded-md border transition disabled:opacity-35 ${
                          safeBetIndex >= maxAllowedBetIndex &&
                          maxAllowedBetIndex < betSteps.length - 1
                            ? 'border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]'
                            : 'btn-ghost-dark'
                        }`}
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

                <div className="flex min-w-0 flex-col items-center text-center">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                    {inFreeSpins ? 'Prémio da Rodada Grátis' : `Megaways: ${currentMegaways.toLocaleString('pt-PT')}`}
                  </div>
                  <div
                    id="fl-hud-win"
                    className={`tabular max-w-full truncate whitespace-nowrap text-lg font-bold transition md:text-xl ${
                      displayWin > 0 ? 'text-[#FFE484]' : 'text-[#8B95A5]'
                    }`}
                    title={hudWinDesktop.full}
                  >
                    <span className="hud-money">{hudWinDesktop.display}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    id="fl-turbo-btn"
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      setTurbo((t) => !t);
                    }}
                    className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                      turbo
                        ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
                        : 'btn-ghost-dark'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Turbo</span>
                  </button>

                  <div className="relative">
                    {autoSpinsLeft > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          setAutoSpinsLeft(0);
                        }}
                        className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-xs font-semibold text-white"
                      >
                        <Square className="h-3 w-3 fill-white" />
                        <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
                      </button>
                    ) : (
                      <button
                        id="fl-auto-btn"
                        type="button"
                        disabled={inFreeSpins}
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
                      <div className="glass-panel absolute bottom-12 right-0 w-44 rounded-xl p-2">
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
                              className={`tabular rounded-lg bg-white/[0.06] py-1.5 text-xs font-bold text-white transition hover:bg-[#10B981] hover:text-[#04150E] ${isAutoSpinInfinite(count) ? 'col-span-2' : ''}`}
                            >
                              {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    id="fl-spin-btn"
                    type="button"
                    disabled={!stageReady || isSpinning || inFreeSpins}
                    onClick={() => executeSpin(false)}
                    className="btn-primary-emerald flex h-10 items-center gap-2 rounded-lg px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45 md:h-11 md:px-6"
                  >
                    <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span className="tabular">
                      {inFreeSpins ? `FS (${freeSpinsLeft})` : 'RODAR'}
                    </span>
                  </button>
                </div>
              </div>
                );
              })()}
            </footer>
          </div>
        )}
      </div>

      {/* MOBILE LANDSCAPE: Pragmatic Play Style Sleek Translucent Right Control Dock */}
      {isMobileLandscape && (
        <aside
          ref={rightDockRef}
          id="fl-landscape-dock"
          className="pointer-events-auto absolute top-0 right-0 bottom-0 z-30 flex w-[166px] flex-col justify-between border-l border-[#E5B84B]/24 bg-[#060913]/84 py-2 pr-[max(0.5rem,env(safe-area-inset-right))] pl-2.5 shadow-2xl backdrop-blur-md"
        >
          {/* Top Readout: Saldo & Prémio */}
          <div className="space-y-1 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 py-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                Saldo <span className="virtual-tag">FUN</span>
              </span>
              <span
                id="fl-hud-balance-landscape"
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
                  displayWin > 0 ? 'text-[#FFE484]' : 'text-[#8B95A5]'
                }`}
              >
                {formatCompactCoins(displayWin)}
              </span>
            </div>
          </div>

          {/* Bonus Buy 100x + Ante Bet +25% (hidden during Free Spins) */}
          {!inFreeSpins && (
            <div className="space-y-1">
              <button
                id="fl-btn-buy-bonus-landscape"
                type="button"
                disabled={tournament || isSpinning || anteBet}
                onClick={() => {
                  if (anteBet) return;
                  audioManager.play('click');
                  setShowBuyConfirm(true);
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 transition ${
                  anteBet
                    ? 'cursor-not-allowed border-white/[0.06] bg-[#0B1224]/50 opacity-45'
                    : 'border-[#E5B84B]/45 bg-[#0E1833]/85 hover:border-[#FFE484]/85 disabled:opacity-45'
                }`}
              >
                <span className="flex items-center gap-0.5 text-[9px] font-bold uppercase text-[#E5B84B]">
                  {anteBet && <Lock className="h-2.5 w-2.5" />}
                  {anteBet ? 'Bloq.' : 'Bónus 100×'}
                </span>
                <span className="tabular text-[10px] font-bold text-[#FFE484]">
                  {formatCompactCoins(buyBonusCost)}
                </span>
              </button>

              <button
                id="fl-btn-ante-bet-landscape"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm(false);
                  setAnteBet((v) => !v);
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-45 ${
                  anteBet
                    ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                    : 'border-white/[0.08] bg-[#0E1833]/70 text-[#94A3B8]'
                }`}
              >
                <span>ANTE +25% (2×)</span>
                <span>{anteBet ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          )}

          {/* Hero Spin Button */}
          <button
            id="fl-spin-btn-landscape"
            type="button"
            disabled={!stageReady || isSpinning || inFreeSpins}
            onClick={() => executeSpin(false)}
            className="btn-primary-emerald flex h-13 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-extrabold shadow-[0_0_24px_rgba(16,185,129,0.35)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCw className={`h-5 w-5 ${isSpinning ? 'animate-spin' : ''}`} />
            <span className="tabular text-[10px] tracking-wide">
              {inFreeSpins ? `FS (${freeSpinsLeft})` : 'RODAR'}
            </span>
          </button>

          {/* Compact Bet Stepper & Turbo/Auto Row */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-0.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-1 py-0.5">
              <button
                type="button"
                disabled={tournament || isSpinning || inFreeSpins || safeBetIndex === 0}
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
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                </div>
              </div>
              <button
                type="button"
                disabled={tournament || isSpinning ||
                  inFreeSpins ||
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
                id="fl-turbo-btn-landscape"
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
                  id="fl-auto-btn-landscape"
                  type="button"
                  disabled={inFreeSpins}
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

      {/* 7-Option Free Spins Volatility Picker */}
      {pickerState && (
        <FreeSpinsPicker
          scatterCount={pickerState.scatterCount}
          scatterPayout={pickerState.scatterPayout}
          compactLandscape={isMobileLandscape}
          onSelect={(choice) => pickerState.resolveChoice(choice)}
        />
      )}

      {/* Buy Bonus Confirmation Modal */}
      {showBuyConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/82 p-4 backdrop-blur-md"
          onClick={() => setShowBuyConfirm(false)}
        >
          <div
            className="glass-panel relative w-full max-w-md rounded-2xl p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-reward/80 to-transparent" />
            <img
              src={FIVE_LIONS_SPRITE_URLS.scatter}
              alt="Yin-Yang"
              className="mx-auto h-16 w-16"
            />
            <h2 className="mt-3 text-lg font-extrabold text-white">
              Comprar Rodadas Grátis (100×)
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Garante 3 a 6 Medalhões Yin-Yang imediatos e abre o ecrã de escolha com{' '}
              <strong className="text-reward">7 Opções de Volatilidade</strong> (até 25
              Rodadas ou Wilds até 40×).
            </p>
            <div className="tabular mt-4 rounded-xl border border-reward/30 bg-night/85 py-3 text-2xl font-extrabold text-reward">
              <div><BuyMax ladder={ladder} factor={FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier} /></div>
              <span title={formatCoins(ladder.cost(FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier))}>{formatCompactCoins(buyBonusCost)}</span>
            </div>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowBuyConfirm(false)}
                className="btn-ghost-dark flex-1 rounded-xl py-2.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                id="fl-confirm-buy-bonus-btn"
                disabled={!ladder.covers(FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier)}
                type="button"
                onClick={() => executeSpin(true)}
                className="btn-action flex-1 rounded-xl py-2.5 text-xs font-bold"
              >
                Confirmar Compra
              </button>
            </div>
            {bonusVouchers > 0 && (
              <button
                id="fl-use-voucher-btn"
                type="button"
                onClick={() => executeSpin(true, true)}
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

      {/* Free Spins Summary Modal */}
      {fsSummary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/85 p-4 backdrop-blur-md"
          onClick={fsSummary.resolveWait}
        >
          <div
            className="glass-panel relative w-full max-w-md rounded-2xl border-[#E5B84B]/50 p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={FIVE_LIONS_SPRITE_URLS.wild}
              alt="Leão Dourado"
              className="mx-auto h-20 w-20"
            />
            <div className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#E5B84B]">
              Rodadas Grátis Concluídas
            </div>
            <h2 className="mt-1 text-2xl font-black text-white">Prémio Total</h2>
            <div className="tabular mt-3 text-4xl font-black text-[#FFE484] text-stroke-gold">
              {formatCompactCoins(fsSummaryDisplay)}
            </div>
            <p className="tabular mt-2 text-xs text-[#94A3B8]">
              {fsSummary.spinsPlayed} rodadas jogadas • Wilds{' '}
              {fsSummary.multipliers.map((m) => `${m}×`).join(' / ')}
            </p>
            <button
              type="button"
              onClick={fsSummary.resolveWait}
              className="btn-vip-gold mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Continuar</span>
            </button>
          </div>
        </div>
      )}

      {/* Big / Mega / Super Win Celebration Overlay */}
      {celebration && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/70 p-4 backdrop-blur-xs"
          onClick={celebration.resolveWait}
        >
          <div className="glass-panel relative w-full max-w-md rounded-3xl border-[#E5B84B]/60 p-7 text-center shadow-[0_0_70px_rgba(229,184,75,0.35)]">
            <Sparkles className="mx-auto h-8 w-8 text-[#FFE484]" />
            <div className="mt-2 text-3xl font-black tracking-tight text-[#FFE484] text-stroke-gold sm:text-4xl">
              {celebrationTitle}
            </div>
            <div className="tabular mt-3 text-4xl font-black text-white sm:text-5xl">
              {formatCompactCoins(celebrationDisplay)}
            </div>
            <div className="tabular mt-2 inline-block rounded-full border border-[#E5B84B]/40 bg-[#E5B84B]/15 px-3 py-1 text-xs font-bold text-[#FFE484]">
              {celebration.multiplier.toFixed(1)}× Aposta
            </div>
            <p className="mt-4 text-[11px] text-[#94A3B8]">Clica para continuar</p>
          </div>
        </div>
      )}

      {/* Paytable & Rules Info Modal */}
      {showInfoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/82 p-3 backdrop-blur-md sm:p-5"
          onClick={() => setShowInfoModal(false)}
        >
          <div
            className="glass-panel flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[#E5B84B]" />
                <h2 className="text-base font-bold text-white">
                  5 Lions Megaways — Pagamentos & Regras
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="rounded-lg p-1 text-[#8B95A5] hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto p-5 text-xs text-[#CBD5E1]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">Até 200.704 Megaways</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Rolos 1 e 6 têm 2–7 símbolos; rolos 2–5 têm 2–8 símbolos. Ganha em
                    rolos adjacentes da esquerda para a direita com cascatas Tumble.
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">Leão Dourado Wild (até 40×)</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Aparece nos rolos 2, 3, 4 e 5. Qualquer vitória com Wild recebe um
                    multiplicador aleatório de 1× até 40× no jogo base!
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">Yin-Yang Scatter + 7 Opções</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    3=3× · 4=5× · 5=25× · 6=100× aposta + abre a escolha de 7 níveis de
                    volatilidade nas Rodadas Grátis. RTP calibrado: {game.rtp.toFixed(2)}%.
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#E5B84B]">
                  Tabela de Pagamentos (por via vencedora • Aposta <span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span>)
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {PAYTABLE_ORDER.map((id) => {
                    const def = FIVE_LIONS_SYMBOLS[id];
                    return (
                      <div
                        key={id}
                        className="rounded-xl border border-white/[0.08] bg-[#060913]/80 p-2.5 text-center"
                      >
                        <img
                          src={FIVE_LIONS_SPRITE_URLS[id]}
                          alt={def.name}
                          className="mx-auto h-12 w-12 object-contain"
                        />
                        <div className="mt-1 truncate text-[11px] font-bold text-white">
                          {def.shortLabel}
                        </div>
                        <div className="tabular mt-1 space-y-0.5 text-[10px] text-[#94A3B8]">
                          <div>
                            6×:{' '}
                            <strong className="text-[#FFE484]">
                              {formatCompactCoins(def.payouts[6] * baseBet)}
                            </strong>
                          </div>
                          <div>5×: {formatCompactCoins(def.payouts[5] * baseBet)}</div>
                          <div>4×: {formatCompactCoins(def.payouts[4] * baseBet)}</div>
                          <div>3×: {formatCompactCoins(def.payouts[3] * baseBet)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00E5FF]">
                  7 Opções de Rodadas Grátis
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {FREE_SPIN_OPTIONS.map((opt) => (
                    <div
                      key={opt.id}
                      className="rounded-lg border border-white/[0.08] bg-[#060913]/80 p-2 text-center"
                    >
                      <div className="font-bold text-white">{opt.title}</div>
                      <div className="tabular mt-0.5 text-[10px] text-[#FFE484]">
                        {opt.multipliers
                          ? `Wild ${opt.multipliers.map((m) => `${m}×`).join('/')}`
                          : 'Rodadas & Wilds Aleatórios'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {lastTimeline && (
                <div className="tabular rounded-lg border border-white/[0.06] bg-[#060913]/60 px-3 py-2 text-[10px] text-[#8B95A5]">
                  Última rodada: {lastTimeline.megaways.toLocaleString('pt-PT')} Megaways •{' '}
                  {lastTimeline.cascades.length} cascatas • Ganho:{' '}
                  {formatCompactCoins(lastTimeline.totalWin)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
