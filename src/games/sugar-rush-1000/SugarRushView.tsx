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
import { WinCelebrationModal } from '../../core/winCelebration/WinCelebrationModal';
import { SUGAR_RUSH_LOGO_URL, SUGAR_RUSH_SPRITE_URLS } from './assets';
import {
  SUGAR_RUSH_MATH_CONFIG,
  SUGAR_RUSH_MAX_WIN_CAP_MULT,
  spotHitsToMultiplier,
} from './config/mathConfig';
import { PAYTABLE_ORDER, SUGAR_RUSH_SYMBOLS } from './config/symbols';
import {
  createEmptySpotsMatrix,
  createSuperBonusSpotsMatrix,
  freeSpinBudget,
  sugarRushEngine,
} from './engine/SugarRushEngine';
import {
  resolveSugarRushSpin,
  type SugarRushTimeline,
} from './engine/spinResolver';
import { PixiStage } from './renderer/PixiStage';
import { normalizeStoredCoins, roundCoinAmount } from '../../core/roundCoins.ts';

interface SugarRushViewProps extends SlotViewProps {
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

export function SugarRushView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: SugarRushViewProps) {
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

  const [betIndex, setBetIndex] = useState(3); // default 20/25
  const [turbo, setTurbo] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoSpinsLeft, setAutoSpinsLeft] = useState(0);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);
  const [showBuyConfirm, setShowBuyConfirm] = useState<'normal' | 'super' | null>(null);
  const bonusVouchers = useProgressionStore((s) => showBuyConfirm === 'super' ? s.superVouchers : s.bonusVouchers);
  const [nowTick, setNowTick] = useState(Date.now());

  // Live spin telemetry
  const [displayWin, setDisplayWin] = useState(0);
  const [peakSpotMult, setPeakSpotMult] = useState(0);
  const [anticipationActive, setAnticipationActive] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>(
    'Ganha com 5+ doces ligados • Células duplicam até 1024×'
  );
  const [lastTimeline, setLastTimeline] = useState<SugarRushTimeline | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Free Spins state
  const [freeSpinMode, setFreeSpinMode] = useState<'free_spin' | 'super_free_spin' | null>(null);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsTotalSpins, setFreeSpinsTotalSpins] = useState(0);
  const [freeSpinsTotalWin, setFreeSpinsTotalWin] = useState(0);

  // Overlays
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [fsModal, setFsModal] = useState<FreeSpinsModalState | null>(null);

  const spinningRef = useRef(false);
  const turboRef = useRef(turbo);
  // A jogada guarda se nasceu do Autoplay; o bónus usa-o para a regra do Turbo.
  const autoLiveRef = useRef(0);
  autoLiveRef.current = autoSpinsLeft;
  const autoRoundRef = useRef(false);
  const mountedRef = useRef(true);
  const winCountTweenRef = useRef<gsap.core.Tween | null>(null);

  turboRef.current = turbo;

  const ladder = useBetLadder(game, { round,
    betIndex,
    setBetIndex,
    idle: !isSpinning && autoSpinsLeft <= 0 && !freeSpinMode,
    stakeMultiplier: 1,
  });
  const betSteps = ladder.steps;
  const maxAllowedBetIndex = ladder.maxIndex;
  const safeBetIndex = Math.min(betIndex, betSteps.length - 1);
  const baseBet = round.fixedBet ?? betSteps[safeBetIndex] ?? 20;
  const buyNormalCost = Number(ladder.cost(SUGAR_RUSH_MATH_CONFIG.buyNormalCostMultiplier));
  const buySuperCost = Number(ladder.cost(SUGAR_RUSH_MATH_CONFIG.buySuperCostMultiplier));

  useEffect(() => {
    onBusyChange?.(
      isSpinning || Boolean(freeSpinMode) || Boolean(celebration) || Boolean(fsModal)
    );
  }, [isSpinning, freeSpinMode, celebration, fsModal, onBusyChange]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  // Strict single-channel slot BGM lifecycle: enter on mount, immediately stop & unload on exit
  useEffect(() => {
    audioManager.enterSlotAudio('sugar-rush');
    return () => {
      audioManager.leaveSlotAudio();
    };
  }, []);

  // Initialize PixiJS v8 7x7 WebGL Stage
  useEffect(() => {
    mountedRef.current = true;
    const host = canvasHostRef.current;
    if (!host) return;

    const stage = new PixiStage(host, game.title);
    stageRef.current = stage;

    const initialGrid = sugarRushEngine.generateIdleGrid();
    stage
      .init(initialGrid)
      .then(() => {
        if (mountedRef.current && stageRef.current === stage) {
          setStageReady(true);
          const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 0;
          if (rightW > 0) {
            stage.setSafeInsets(0, 0, 0, rightW);
          } else {
            const topH = topChromeRef.current?.getBoundingClientRect().height ?? 52;
            const botH = bottomChromeRef.current?.getBoundingClientRect().height ?? 92;
            const leftW = window.innerWidth >= 1280 ? 200 : 0;
            stage.setSafeInsets(topH, botH, leftW, 0);
          }
        }
      })
      .catch((err) => {
        console.error('SugarRush PixiStage init error:', err);
        if (mountedRef.current && stageRef.current === stage) {
          const detail = err instanceof Error ? ` (${err.message})` : '';
          setStageError(`Não foi possível inicializar o motor WebGL PixiJS${detail}.`);
        }
      });

    return () => {
      mountedRef.current = false;
      winCountTweenRef.current?.kill();
      stage.destroy();
      stageRef.current = null;
    };
  }, [game.title]);

  // Keep full-screen WebGL stage centered between translucent glass HUD chrome (Portrait, Desktop & Mobile Landscape)
  useEffect(() => {
    const syncInsets = () => {
      if (isMobileLandscape) {
        const rightW = rightDockRef.current?.getBoundingClientRect().width ?? 164;
        stageRef.current?.setSafeInsets(0, 0, 0, rightW);
      } else {
        const topH = topChromeRef.current?.getBoundingClientRect().height ?? 52;
        const botH = bottomChromeRef.current?.getBoundingClientRect().height ?? 92;
        const leftW = window.innerWidth >= 1280 && !freeSpinMode ? 200 : 0;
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
  }, [stageReady, isMobileLandscape, isCompactFooter, freeSpinMode, anticipationActive]);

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
        audioManager.playWinFanfare(tier);
        stageRef.current?.startCelebrationShower();
        let closed = false;

        const closeOverlay = () => {
          if (closed) return;
          closed = true;
          stageRef.current?.stopCelebrationShower();
          setCelebration(null);
          resolve();
        };

        setCelebration({
          tier,
          targetAmount,
          multiplier: betForMult > 0 ? targetAmount / betForMult : 0,
          resolveWait: closeOverlay,
        });
      });
    },
    []
  );

  const openFreeSpinsModal = useCallback(
    (
      kind: 'intro' | 'summary',
      mode: 'free_spin' | 'super_free_spin',
      spinsCount: number,
      totalWin: number
    ) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        let closed = false;

        const closeModal = () => {
          if (closed) return;
          closed = true;
          setFsModal(null);
          resolve();
        };

        setFsModal({
          kind,
          mode,
          spinsCount,
          totalWin,
          resolveWait: closeModal,
        });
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
   * Executes a full Sticky Multiplier Spots Free Spins session.
   * Normal Bonus starts empty; Super Bonus pre-marks ALL 49 cells at 2x!
   */
  const runFreeSpinsSession = useCallback(
    async (
      mode: 'free_spin' | 'super_free_spin',
      initialSpins: number,
      sessionBet: number,
      triggerWin: number
    ) => {
      let remaining = initialSpins;
      let totalSpinsPlayed = initialSpins;
      let accumulatedWin = 0;
      const maxWinCap = freeSpinBudget(sessionBet, triggerWin);

      let stickySpots =
        mode === 'super_free_spin'
          ? createSuperBonusSpotsMatrix()
          : createEmptySpotsMatrix();

      setFreeSpinMode(mode);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalSpins(totalSpinsPlayed);
      setFreeSpinsTotalWin(0);
      setPeakSpotMult(mode === 'super_free_spin' ? 2 : 0);

      if (!round.battleOption) await openFreeSpinsModal('intro', mode, initialSpins, 0);
      if (!mountedRef.current) return;

      audioManager.switchBgmTrack('sugar-rush-fs');
      stageRef.current?.setFreeSpinMode(true);
      stageRef.current?.setFreeSpinBanner(true, mode, remaining, totalSpinsPlayed);
      stageRef.current?.setMachineWin(0, 0, false);
      stageRef.current?.setSpotsMatrix(stickySpots, mode === 'super_free_spin');
      if (mode === 'super_free_spin') {
        audioManager.playSpotCharge(2);
        await new Promise((r) => window.setTimeout(r, 780));
        if (!mountedRef.current) return;
      }

      ({ remaining, totalSpinsPlayed, accumulatedWin, stickySpots } = round.restore({ remaining, totalSpinsPlayed, accumulatedWin, stickySpots }));
      while (remaining > 0 && round.hasBoard && mountedRef.current && accumulatedWin < maxWinCap) {
        const spinDisplayIndex = remaining;
        stageRef.current?.setFreeSpinBanner(
          true,
          mode,
          spinDisplayIndex,
          totalSpinsPlayed
        );
        const before = { remaining, totalSpinsPlayed, accumulatedWin, stickySpots };
        remaining -= 1;
        setFreeSpinsLeft(remaining);
        if (accumulatedWin > 0) {
          stageRef.current?.setMachineWin(accumulatedWin, 0, false, 'GANHO BÓNUS');
        } else {
          stageRef.current?.setMachineWin(0, 0, false);
        }
        setStatusBanner(
          mode === 'super_free_spin'
            ? 'SUPER BÓNUS • Todas as 49 células ativas & fixas até 1024×!'
            : 'RODADAS GRÁTIS • Multiplicadores permanecem FIXOS até 1024×!'
        );

        audioManager.play('spin_start');
        round.emit('SPIN_PLACED', {
          bet: sessionBet,
          gameId: game.id,
          isFreeSpin: true,
          isBonusBuy: false,
        });

        const timeline = round.free(before, () => resolveSugarRushSpin({
          baseBet: sessionBet,
          mode,
          stickySpots,
          freeSpinsPlayed: totalSpinsPlayed - before.remaining,
          remainingWinCap: normalizeStoredCoins(maxWinCap - accumulatedWin),
        }));
        setLastTimeline(timeline);

        await stageRef.current?.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin, highestMult) => {
            round.preview(cumWin);
            if (highestMult > 0) {
              setPeakSpotMult((prev) => Math.max(prev, highestMult));
            }
            stageRef.current?.setMachineWin(cumWin, highestMult, true);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`);
          },
          onAnticipationChange: (active) => setAnticipationActive(active),
        });

        if (!mountedRef.current) return;

        // Carry sticky spots forward!
        stickySpots = timeline.finalSpots;
        let highestOnBoard = 0;
        for (let c = 0; c < 7; c++) {
          for (let r = 0; r < 7; r++) {
            highestOnBoard = Math.max(highestOnBoard, spotHitsToMultiplier(stickySpots[c][r]));
          }
        }
        setPeakSpotMult(highestOnBoard);

        if (timeline.cascades.length >= 3) {
          round.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          accumulatedWin = normalizeStoredCoins(accumulatedWin + timeline.totalWin);
          setFreeSpinsTotalWin(accumulatedWin);
          animateWinCounter(timeline.totalWin);
          stageRef.current?.setMachineWin(timeline.totalWin, highestOnBoard, false);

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

          if (accumulatedWin >= maxWinCap) {
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, SUGAR_RUSH_MAX_WIN_CAP_MULT, roundCoinAmount(triggerWin + accumulatedWin), true);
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
          stageRef.current?.setFreeSpinBanner(true, mode, remaining, totalSpinsPlayed);
          showTempToast(
            `RETRIGGER! +${timeline.scatterResult.awardedSpins} Rodadas Grátis adicionadas!`
          );
        }

        if (timeline.maxWinCapped) break;
        await new Promise((r) => window.setTimeout(r, turboRef.current ? 372 : 912));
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

      if (accumulatedWin < maxWinCap) {
        audioManager.play('big_win');
        if (!round.battleOption) await openFreeSpinsModal('summary', mode, totalSpinsPlayed, accumulatedWin);
      }

      if (mountedRef.current) {
        audioManager.switchBgmTrack('sugar-rush');
      }
      stageRef.current?.setFreeSpinBanner(false);
      stageRef.current?.setFreeSpinMode(false);
      stageRef.current?.setMachineWin(accumulatedWin, 0, false);
      stageRef.current?.clearSpots(true);
      setFreeSpinMode(null);
      setFreeSpinsLeft(0);
      setPeakSpotMult(0);
      setStatusBanner('Ganha com 5+ doces ligados • Células duplicam até 1024×');
    },
    [
      round,
      animateWinCounter,
      game.id,
      game.title,
      openFreeSpinsModal,
      showCelebrationOverlay,
      showTempToast,
    ]
  );

  /**
   * Executes a base spin or Bonus Buy (100x Normal / 500x Super).
   */
  const executeSpin = useCallback(
    async (buyMode?: 'normal' | 'super', useVoucher = false) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && (buyMode || useVoucher)) return;

      audioManager.unlockAndStartMusic('sugar-rush');

      const cost =
        buyMode === 'super'
          ? buySuperCost
          : buyMode === 'normal'
            ? buyNormalCost
            : baseBet;

      if (useVoucher && buyMode) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher(buyMode === 'super');
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: buyMode === 'super' ? SUGAR_RUSH_MATH_CONFIG.buySuperCostMultiplier : buyMode ? SUGAR_RUSH_MATH_CONFIG.buyNormalCostMultiplier : 1,
          amount: cost,
          gameId: game.id,
          gameTitle: game.title,
          isBonusBuy: Boolean(buyMode),
          label:
            buyMode === 'super'
              ? 'Compra Super Bónus (500× • 49 Células 2×)'
              : buyMode === 'normal'
                ? 'Compra Rodadas Grátis (100×)'
                : 'Aposta',
        });

        if (!debit.ok) {
          setAutoSpinsLeft(0);
          setShowBuyConfirm(null);
          const currentBalance = 'balanceAfter' in debit ? debit.balanceAfter : balance;
          if (buyMode && Number(currentBalance) >= baseBet) {
            showTempToast('Saldo insuficiente para comprar este bónus.');
          } else {
            showTempToast('Saldo insuficiente! Usa o Bónus de Recarga ou a Roda da Fortuna.');
            onOpenRefill();
          }
          return;
        }
      }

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
      setPeakSpotMult(0);
      stageRef.current.setMachineWin(0, 0, false);
      setStatusBanner(
        buyMode
          ? 'A lançar Foguetes Scatter de Bónus...'
          : 'Boa sorte! A procurar clusters 5+...'
      );

      audioManager.play('spin_start');

      try {
        const timeline = round.base(() => resolveSugarRushSpin({
          baseBet,
          mode: 'base',
          forceBonusBuyScatters: buyMode === 'super' ? 'super' : Boolean(buyMode),
        }));
        setLastTimeline(timeline);

        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onCascadeWin: (idx, _stepWin, cumWin, highestMult) => {
            round.preview(cumWin);
            if (highestMult > 0) {
              setPeakSpotMult((prev) => Math.max(prev, highestMult));
            }
            stageRef.current?.setMachineWin(cumWin, highestMult, true);
            setStatusBanner(`CASCATA ×${idx + 1} • ${formatCompactCoins(cumWin)}`);
          },
          onAnticipationChange: (active) => {
            setAnticipationActive(active);
            if (active) {
              setStatusBanner('ANTECIPAÇÃO SCATTER! Mais 1 Foguete para Rodadas Grátis!');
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
          stageRef.current?.setMachineWin(timeline.totalWin, 0, false);
          round.creditWin({
            amount: timeline.totalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.cascades.length > 1
                ? `Prémio Cluster (${timeline.cascades.length} Cascatas)`
                : 'Prémio Cluster',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: baseBet > 0 ? timeline.totalWin / baseBet : 0,
            bet: baseBet,
            gameId: game.id,
          });

          if (timeline.totalWin >= baseBet * SUGAR_RUSH_MAX_WIN_CAP_MULT) {
            setAutoSpinsLeft(0);
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, SUGAR_RUSH_MAX_WIN_CAP_MULT, timeline.totalWin, false);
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
          setStatusBanner('Ganha com 5+ doces ligados • Células duplicam até 1024×');
        }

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
            timeline.totalWin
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
      baseBet,
      buyNormalCost,
      buySuperCost,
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
    }, turbo ? 312 : 624);
    return () => window.clearTimeout(timer);
  }, [autoSpinsLeft, isSpinning, freeSpinMode, celebration, fsModal, executeSpin, turbo]);

  // Keyboard shortcuts (Space to spin, Esc to close modals)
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
      if (spinningRef.current) {
        stageRef.current?.requestSkip();
        return;
      }
      executeSpin();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    executeSpin,
    showInfoModal,
    showBuyConfirm,
    showMissionsDrawer,
    celebration,
    fsModal,
  ]);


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

  const hudBalanceCompact = formatHudAmount(tournament ? balance : ladder.balance, { compact: true });
  const hudBalanceDesktop = formatHudAmount(tournament ? balance : ladder.balance, { compact: false });
  const hudWinCompact = formatHudAmount(displayWin, { compact: true });
  const hudWinDesktop = formatHudAmount(displayWin, { compact: false });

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
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#060913] text-[#F8FAFC] select-none">
      {/* Full-Screen WebGL 7x7 Candyland Stage (extends seamlessly behind translucent glass controls!) */}
      <div
        ref={canvasHostRef}
        id="sugar-rush-webgl-stage"
        onClick={() => {
          if (spinningRef.current) {
            stageRef.current?.requestSkip();
          }
        }}
        className="absolute inset-0 z-0 h-full w-full"
      />

      {/* MOBILE LANDSCAPE: Ultra-compact floating top-left glass pill (respects notch safe-area) */}
      {isMobileLandscape && (
        <div
          id="sr-landscape-top-pill"
          className="pointer-events-auto absolute top-[max(0.4rem,env(safe-area-inset-top))] left-[max(0.5rem,env(safe-area-inset-left))] z-30 flex items-center gap-1 rounded-xl border border-[#00E5FF]/20 bg-[#060913]/78 px-1.5 py-1 shadow-xl backdrop-blur-md"
        >
          <button
            id="sr-back-lobby-btn"
            type="button"
            disabled={isSpinning || Boolean(freeSpinMode)}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-40"
            title="Voltar ao Lobby"
            aria-label="Lobby"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>

          <span className="px-1 text-[10px] font-bold tracking-tight text-white">
            SR <span className="text-[#E5B84B]">1000</span>
          </span>

          <button
            id="sr-missions-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowMissionsDrawer((v) => !v);
            }}
            className={`tabular relative flex h-7 items-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition ${
              showMissionsDrawer
                ? 'border-[#E5B84B]/45 bg-[#161C2C]/90 text-[#E5B84B]'
                : missionsReadyBadge > 0
                  ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                  : 'btn-ghost-dark'
            }`}
            title="Missões Diárias"
          >
            <Target className="h-3 w-3 shrink-0" />
            <span>{completedMissionsCount}/3</span>
          </button>

          <button
            id="sr-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg"
            title="Regras & Pagamentos"
            aria-label="Info"
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          <button
            id="sr-audio-mute-btn"
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg"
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
            id="sr-refill-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenRefill();
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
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

          {freeSpinMode && (
            <div className="tabular ml-1 flex items-center gap-1.5 rounded-lg border border-[#E5B84B]/40 bg-[#E5B84B]/12 px-2 py-0.5 text-[10px] font-bold text-[#E5B84B]">
              <span>
                FS {freeSpinsLeft}/{freeSpinsTotalSpins}
              </span>
              {peakSpotMult >= 2 && <span>• {peakSpotMult}×</span>}
            </div>
          )}
        </div>
      )}

      {/* Foreground HUD & Interactive Overlays */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col">
        {/* Top Translucent Glass Chrome (Desktop & Mobile Portrait only) */}
        {!isMobileLandscape && (
        <div ref={topChromeRef} className="pointer-events-auto z-30 shrink-0">
          {/* Sleek VIP Top Slot Header */}
          <header className="flex h-12 items-center justify-between gap-1.5 border-b border-white/[0.10] bg-[#111622]/74 px-2.5 backdrop-blur-md sm:h-13 sm:gap-2 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <button
                id="sr-back-lobby-btn"
                type="button"
                disabled={isSpinning || Boolean(freeSpinMode)}
                onClick={handleExitToLobby}
                className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold disabled:opacity-40 sm:px-2.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lobby</span>
              </button>

              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-xs font-bold tracking-tight text-white sm:text-sm">
                  {game.title}{' '}
                  <span className="ml-1 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/30">
                    1000
                  </span>
                </h1>
              </div>
            </div>

            {/* Center Free Spins / Live Status Pill (Desktop) */}
            <div className="hidden items-center gap-2 md:flex">
              {freeSpinMode ? (
                <div className="tabular flex items-center gap-3 rounded-lg border border-[#E5B84B]/40 bg-[#161C2C]/85 px-3.5 py-1 text-xs font-semibold text-white">
                  <span className="text-[#E5B84B]">
                    {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}
                  </span>
                  <span className="font-bold">
                    {freeSpinsLeft}/{freeSpinsTotalSpins}
                  </span>
                  <span className="h-3 w-px bg-white/[0.12]" />
                  <span className="text-[#8B95A5]">
                    Ganho:{' '}
                    <strong className="text-[#10B981]">
                      {formatCompactCoins(freeSpinsTotalWin)}
                    </strong>
                  </span>
                  {peakSpotMult >= 2 && (
                    <>
                      <span className="h-3 w-px bg-white/[0.12]" />
                      <span className="font-bold text-[#E5B84B]">Pico {peakSpotMult}×</span>
                    </>
                  )}
                </div>
              ) : (
                <div
                  className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
                    anticipationActive
                      ? 'animate-pulse border-[#E5B84B]/50 bg-[#E5B84B]/15 text-[#E5B84B]'
                      : 'border-white/[0.08] bg-[#0B0E14]/45 text-[#CBD5E1]'
                  }`}
                >
                  {statusBanner}
                </div>
              )}
            </div>

            {/* Top Right Minimalist Ghost Controls */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {xpBoostRem > 0 && (
                <span className="tabular hidden items-center gap-1 rounded-md border border-[#E5B84B]/30 bg-[#E5B84B]/10 px-2 py-1 text-[10px] font-semibold text-[#E5B84B] lg:inline-flex">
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
                className="tabular hidden h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#161C2C]/80 px-2.5 text-xs font-semibold text-white sm:flex"
                title="Diamantes"
              >
                <Gem className="h-3.5 w-3.5 text-[#E5B84B]" />
                <span>{diamonds}</span>
              </div>

              <button
                id="sr-missions-btn"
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
                title="Missões Diárias"
              >
                <Target className="h-3.5 w-3.5 shrink-0" />
                <span className="text-[11px]">{completedMissionsCount}/3</span>
                {missionsReadyBadge > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                )}
              </button>

              <button
                id="sr-info-btn"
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
                id="sr-audio-mute-btn"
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
                id="sr-refill-btn"
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onOpenRefill();
                }}
                className={`tabular flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition sm:px-2.5 ${
                  refillStatus.canRefill
                    ? 'btn-vip-gold'
                    : 'btn-ghost-dark'
                }`}
                title={
                  refillStatus.canRefill
                    ? 'Bónus de Recarga Grátis Disponível'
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
                    <span className="hidden text-[11px] sm:inline">
                      {formatMiniTimer(refillStatus.cooldownRemainingMs)}
                    </span>
                  </>
                )}
              </button>
            </div>
          </header>

          {/* Compact Mobile Free Spins / Anticipation Strip (< md) */}
          {(freeSpinMode || anticipationActive) && (
            <div className="tabular flex items-center justify-center gap-3 border-b border-[#E5B84B]/25 bg-[#111622]/76 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md md:hidden">
              {freeSpinMode ? (
                <>
                  <span className="text-[#E5B84B]">
                    {freeSpinMode === 'super_free_spin' ? 'SUPER BÓNUS' : 'RODADAS GRÁTIS'}:{' '}
                    <strong className="text-white">
                      {freeSpinsLeft}/{freeSpinsTotalSpins}
                    </strong>
                  </span>
                  <span className="h-3 w-px bg-white/[0.15]" />
                  <span className="text-[#8B95A5]">
                    Ganho:{' '}
                    <strong className="text-[#10B981]">
                      {formatCompactCoins(freeSpinsTotalWin)}
                    </strong>
                  </span>
                  {peakSpotMult >= 2 && (
                    <>
                      <span className="h-3 w-px bg-white/[0.15]" />
                      <span className="text-[#E5B84B]">{peakSpotMult}×</span>
                    </>
                  )}
                </>
              ) : (
                <span className="animate-pulse text-[#E5B84B]">{statusBanner}</span>
              )}
            </div>
          )}
        </div>
        )}

        {/* Transparent Middle Overlay Layer over Full-Screen WebGL Stage */}
        <div className="pointer-events-none relative flex min-h-0 flex-1 overflow-hidden">
          {/* Loading Overlay */}
          {!stageReady && !stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0E14]/90 backdrop-blur-sm">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/[0.1] border-t-[#E5B84B]" />
              <p className="mt-3 text-xs font-medium text-[#8B95A5]">
                A carregar {game.title} (WebGL 7×7)...
              </p>
            </div>
          )}

          {stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0E14]/95 p-6 text-center">
              <p className="text-sm font-semibold text-rose-400">{stageError}</p>
              <button
                type="button"
                onClick={onExitToLobby}
                className="btn-ghost-dark mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Voltar ao Lobby
              </button>
            </div>
          )}

        {/* Left Side Bonus Buy Controls (Desktop xl+) — HIDDEN during Free Spins for maximum clean focus! */}
        {!freeSpinMode && (
          <aside className="pointer-events-none absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 xl:flex">
            <button
              id="sr-btn-buy-normal"
              type="button"
              disabled={tournament || isSpinning}
              onClick={() => {
                audioManager.play('click');
                setShowBuyConfirm('normal');
              }}
              className="btn-vip-surface pointer-events-auto w-44 rounded-xl p-3 text-left transition disabled:opacity-45"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                Comprar Bónus • 100×
              </div>
              <div className="mt-0.5 text-xs font-bold text-white">Rodadas Grátis</div>
              <div className="tabular mt-2 rounded-lg bg-[#0B0E14] px-2.5 py-1.5 text-center text-sm font-bold text-white ring-1 ring-white/[0.07]">
                <span title={formatCoins(buyNormalCost)}>{formatCompactCoins(buyNormalCost)}</span>
              </div>
            </button>

            <button
              id="sr-btn-buy-super"
              type="button"
              disabled={tournament || isSpinning}
              onClick={() => {
                audioManager.play('click');
                setShowBuyConfirm('super');
              }}
              className="pointer-events-auto w-44 rounded-xl border border-[#E5B84B]/40 bg-[#161C2C]/96 p-3 text-left shadow-lg transition hover:border-[#E5B84B]/70 hover:bg-[#1B2235] disabled:opacity-45"
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                <Flame className="h-3 w-3" />
                <span>Super Bónus • 500×</span>
              </div>
              <div className="mt-0.5 text-xs font-bold text-white">49 Células a 2×</div>
              <div className="tabular mt-2 rounded-lg bg-[#E5B84B] px-2.5 py-1.5 text-center text-sm font-bold text-[#0B0E14]">
                <span title={formatCoins(buySuperCost)}>{formatCompactCoins(buySuperCost)}</span>
              </div>
            </button>

            {/* Minimalist Multiplier Tier Legend */}
            <div className="pointer-events-auto w-44 rounded-xl border border-white/[0.08] bg-[#111622]/90 p-2.5 backdrop-blur-md">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Escala de Células
              </div>
              <div className="tabular mt-1.5 grid grid-cols-2 gap-1 text-[10px] font-semibold">
                <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-center text-[#CBD5E1]">
                  2×–4×
                </span>
                <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-center text-purple-200">
                  8×–16×
                </span>
                <span className="rounded bg-[#E5B84B]/20 px-1.5 py-0.5 text-center text-[#E5B84B]">
                  32×–64×
                </span>
                <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-center text-rose-200">
                  128×–1024×
                </span>
              </div>
            </div>
          </aside>
        )}

        {/* Floating Non-Intrusive Mission Completed Toast */}
        {missionToast && !showMissionsDrawer && (
          <div
            id="sr-mission-complete-toast"
            className="pointer-events-auto absolute right-3 top-3 z-30 flex max-w-[300px] items-center gap-2.5 rounded-xl border border-[#10B981]/35 bg-[#111622]/96 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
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
            id="sr-missions-drawer"
            className="pointer-events-auto absolute right-3 top-3 z-30 w-[300px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/[0.1] bg-[#161C2C]/98 p-3.5 shadow-2xl backdrop-blur-xl"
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

        {/* Bottom Translucent Glassmorphism Control Dock (Desktop & Mobile Portrait only) */}
        {!isMobileLandscape && (
        <div
          ref={bottomChromeRef}
          className="pointer-events-auto z-30 shrink-0 border-t border-white/[0.12] bg-gradient-to-t from-[#0B0E14]/92 via-[#111622]/74 to-[#111622]/42 backdrop-blur-md"
        >
          {/* Compact 2-Column Bonus Buy Bar on Tablet / Mobile (< xl) — HIDDEN during Free Spins! */}
          {!freeSpinMode && (
            <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] px-2.5 py-1.5 xl:hidden">
              <button
                id="sr-btn-buy-normal-mobile"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm('normal');
                }}
                className="flex items-center justify-between rounded-lg border border-white/[0.10] bg-[#161C2C]/72 px-2.5 py-1.5 backdrop-blur-sm transition hover:bg-[#1d2438]/85 disabled:opacity-45"
              >
                <span className="text-left leading-tight">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-white">
                    Bónus 100×
                  </span>
                  <span className="block text-[9px] text-[#94A3B8]">Spots Fixos</span>
                </span>
                <span className="tabular text-xs font-bold text-white">
                  {formatCompactCoins(buyNormalCost)}
                </span>
              </button>

              <button
                id="sr-btn-buy-super-mobile"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm('super');
                }}
                className="flex items-center justify-between rounded-lg border border-[#E5B84B]/45 bg-[#161C2C]/72 px-2.5 py-1.5 backdrop-blur-sm transition hover:border-[#E5B84B]/75 disabled:opacity-45"
              >
                <span className="text-left leading-tight">
                  <span className="flex items-center gap-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#E5B84B]">
                    <Flame className="h-2.5 w-2.5" />
                    Super 500×
                  </span>
                  <span className="block text-[9px] text-[#94A3B8]">49 Células 2×</span>
                </span>
                <span className="tabular text-xs font-bold text-[#E5B84B]">
                  {formatCompactCoins(buySuperCost)}
                </span>
              </button>
            </div>
          )}

          {/* Sleek Compact VIP Bottom HUD Console */}
          <footer className="px-2.5 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-2.5">
            {isCompactFooter ? (
            /* MOBILE & TABLET PORTRAIT 2-ROW COMPACT CONSOLE */
            <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.10] bg-[#161C2C]/68 px-2.5 py-1.5 backdrop-blur-sm">
            <div className="min-w-0">
              <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Saldo <span className="virtual-tag">FUN</span>
              </div>
              <div
                className="tabular truncate whitespace-nowrap text-xs font-bold text-white sm:text-sm"
                title={hudBalanceCompact.full}
              >
                <span className="hud-money">{hudBalanceCompact.display}</span>
              </div>
            </div>

            <div className="min-w-0 text-center">
              <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Prémio
              </div>
              <div
                className={`tabular truncate whitespace-nowrap text-xs font-bold sm:text-sm ${
                  displayWin > 0 ? 'text-[#10B981]' : 'text-[#8B95A5]'
                }`}
                title={hudWinCompact.full}
              >
                <span className="hud-money">{hudWinCompact.display}</span>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <div className="text-[9px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Aposta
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
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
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
              id="sr-turbo-btn-mobile"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-3 text-xs font-semibold transition ${
                turbo
                  ? 'border-[#E5B84B]/45 bg-[#E5B84B]/12 text-[#E5B84B]'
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
                  id="sr-auto-btn-mobile"
                  type="button"
                  disabled={Boolean(freeSpinMode)}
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
              id="sr-spin-btn-mobile"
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
          <div className="flex min-w-0 items-center gap-4">
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Saldo <span className="virtual-tag">FUN</span>
              </div>
              <div
                id="sr-hud-balance"
                className="tabular truncate whitespace-nowrap text-sm font-bold text-white md:text-base"
                title={hudBalanceDesktop.full}
              >
                <span className="hud-money">{hudBalanceDesktop.display}</span>
              </div>
            </div>

            <div className="h-7 w-px shrink-0 bg-white/[0.08]" />

            <div className="shrink-0">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                Aposta
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <button
                  id="sr-bet-minus-btn"
                  type="button"
                  disabled={tournament || isSpinning || Boolean(freeSpinMode) || safeBetIndex === 0}
                  onClick={() => adjustBet(-1)}
                  className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                  aria-label="Diminuir aposta"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span
                  id="sr-hud-bet"
                  className="tabular min-w-[60px] text-center text-sm font-bold text-white"
                >
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
                </span>
                <button
                  id="sr-bet-plus-btn"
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

          <div className="flex min-w-0 flex-col items-center text-center">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              {freeSpinMode ? 'Prémio da Rodada Grátis' : 'Último Prémio'}
            </div>
            <div
              id="sr-hud-win"
              className={`tabular max-w-full truncate whitespace-nowrap text-lg font-bold transition md:text-xl ${
                displayWin > 0 ? 'text-[#10B981]' : 'text-[#8B95A5]'
              }`}
              title={hudWinDesktop.full}
            >
              <span className="hud-money">{hudWinDesktop.display}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              id="sr-turbo-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                setTurbo((t) => !t);
              }}
              className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                turbo
                  ? 'border-[#E5B84B]/45 bg-[#E5B84B]/12 text-[#E5B84B]'
                  : 'btn-ghost-dark'
              }`}
              title="Modo Turbo"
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
                  id="sr-auto-btn"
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
              id="sr-spin-btn"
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
            )}
      </footer>
        </div>
        )}
      </div>

      {/* MOBILE LANDSCAPE: Pragmatic Play style sleek translucent Right Control Dock */}
      {isMobileLandscape && (
        <aside
          ref={rightDockRef}
          id="sr-landscape-dock"
          className="pointer-events-auto absolute top-0 right-0 bottom-0 z-30 flex w-[166px] flex-col justify-between border-l border-[#00E5FF]/20 bg-[#060913]/82 py-2 pr-[max(0.5rem,env(safe-area-inset-right))] pl-2.5 shadow-2xl backdrop-blur-md"
        >
          {/* Top Readout: Saldo & Prémio */}
          <div className="space-y-1 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 py-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                Saldo <span className="virtual-tag">FUN</span>
              </span>
              <span
                id="sr-hud-balance-landscape"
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
                  displayWin > 0 ? 'text-[#10B981]' : 'text-[#8B95A5]'
                }`}
              >
                {formatCompactCoins(displayWin)}
              </span>
            </div>
          </div>

          {/* Compact Bonus Buy Pair (hidden during Free Spins) */}
          {!freeSpinMode && (
            <div className="grid grid-cols-2 gap-1">
              <button
                id="sr-btn-buy-normal-landscape"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm('normal');
                }}
                className="flex flex-col items-center justify-center rounded-lg border border-white/[0.12] bg-[#111827]/80 px-1 py-1 text-center transition hover:border-[#00E5FF]/40 disabled:opacity-45"
              >
                <span className="text-[8px] font-bold uppercase tracking-wide text-[#94A3B8]">
                  Bónus 100×
                </span>
                <span className="tabular text-[10px] font-bold text-white">
                  {formatCompactCoins(buyNormalCost)}
                </span>
              </button>
              <button
                id="sr-btn-buy-super-landscape"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setShowBuyConfirm('super');
                }}
                className="flex flex-col items-center justify-center rounded-lg border border-[#E5B84B]/45 bg-[#111827]/80 px-1 py-1 text-center transition hover:border-[#E5B84B]/80 disabled:opacity-45"
              >
                <span className="flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wide text-[#E5B84B]">
                  <Flame className="h-2.5 w-2.5" />
                  500×
                </span>
                <span className="tabular text-[10px] font-bold text-[#E5B84B]">
                  {formatCompactCoins(buySuperCost)}
                </span>
              </button>
            </div>
          )}

          {/* Hero Spin Button */}
          <button
            id="sr-spin-btn-landscape"
            type="button"
            disabled={!stageReady || isSpinning || Boolean(freeSpinMode)}
            onClick={() => executeSpin()}
            className="btn-primary-emerald flex h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-extrabold shadow-[0_0_24px_rgba(16,185,129,0.35)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCw className={`h-5 w-5 ${isSpinning ? 'animate-spin' : ''}`} />
            <span className="tabular text-[11px] tracking-wide">
              {freeSpinMode ? `FS (${freeSpinsLeft})` : 'RODAR'}
            </span>
          </button>

          {/* Compact Bet Stepper & Turbo/Auto Row */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-0.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-1.5 py-1">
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
                  Aposta
                </div>
                <div className="tabular truncate text-[11px] font-bold text-white">
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || Boolean(freeSpinMode)} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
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
                id="sr-turbo-btn-landscape"
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  setTurbo((t) => !t);
                }}
                className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10px] font-semibold transition ${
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
                  className="tabular flex h-8 items-center justify-center gap-1 rounded-lg border border-rose-500/45 bg-rose-600/90 text-[10px] font-bold text-white"
                >
                  <Square className="h-2.5 w-2.5 fill-white" />
                  <span>{formatAutoSpinBadge(autoSpinsLeft)}</span>
                </button>
              ) : (
                <button
                  id="sr-auto-btn-landscape"
                  type="button"
                  disabled={Boolean(freeSpinMode)}
                  onClick={() => {
                    audioManager.play('click');
                    setShowAutoMenu((s) => !s);
                  }}
                  className="btn-ghost-dark flex h-8 items-center justify-center gap-1 rounded-lg text-[10px] font-semibold disabled:opacity-40"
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
                ? 'Garante 3 a 7 Foguetes Scatter imediatos e inicia as Rodadas Grátis com todas as 49 células pré-marcadas a 2× (fixas e a duplicar até 1024×).'
                : 'Garante 3 a 7 Foguetes Scatter imediatos (10 a 30 Rodadas Grátis) com todas as células multiplicadoras fixas até 1024×.'}
            </p>
            {(() => {
              const activeBuyCost = showBuyConfirm === 'super' ? buySuperCost : buyNormalCost;
              const buyFactor = showBuyConfirm === 'super' ? SUGAR_RUSH_MATH_CONFIG.buySuperCostMultiplier : SUGAR_RUSH_MATH_CONFIG.buyNormalCostMultiplier;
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
                      id="sr-confirm-buy-btn"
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
                id="sr-use-voucher-btn"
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

      {/* Free Spins Intro Modal */}
      {fsModal && fsModal.kind === 'intro' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-pink-300/35 bg-gradient-to-b from-[#250f36]/95 to-[#140a24]/95 p-7 text-center shadow-[0_0_50px_rgba(236,72,153,0.28)]">
            <h2 className="mb-3 text-3xl font-black tracking-tight text-pink-100 drop-shadow-[0_3px_0_#be185d]">
              {game.title}
            </h2>
            <img
              src={SUGAR_RUSH_SPRITE_URLS.scatter}
              alt="Bónus"
              className="mx-auto h-20 w-20 object-contain drop-shadow-2xl"
            />
            <div className="mt-2.5 text-[11px] font-semibold uppercase tracking-widest text-[#E5B84B]">
              {fsModal.mode === 'super_free_spin'
                ? 'Super Rodadas Grátis'
                : 'Rodadas Grátis'}
            </div>
            <h2 className="tabular mt-1 text-2xl font-bold text-white sm:text-3xl">
              Conseguiste {fsModal.spinsCount} Rodadas Grátis!
            </h2>
            <p className="mt-2.5 text-xs leading-relaxed text-[#8B95A5]">
              {fsModal.mode === 'super_free_spin'
                ? 'Todas as 49 células começam pré-marcadas a 2× e duplicam até 1024× em cada explosão.'
                : 'Todas as células multiplicadoras permanecem fixas durante o bónus e duplicam até 1024×.'}
            </p>
            <button
              id="sr-fs-modal-continue-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                fsModal.resolveWait();
              }}
              className="btn-primary-emerald mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Começar</span>
            </button>
          </div>
        </div>
      )}

      {/* Free Spins Summary Thematic Modal */}
      {fsModal && fsModal.kind === 'summary' && (
        <WinCelebrationModal
          gameId="sugar-rush-1000"
          kind="bonus_summary"
          amount={fsModal.totalWin}
          multiplier={baseBet > 0 ? fsModal.totalWin / baseBet : 0}
          badgeOverride={
            fsModal.mode === 'super_free_spin'
              ? 'SUPER RODADAS GRÁTIS'
              : 'RODADAS GRÁTIS CONCLUÍDAS'
          }
          titleOverride="GANHO TOTAL DO BÓNUS"
          metaLine={`${fsModal.spinsCount} Rodadas Grátis`}
          emblemSrc={SUGAR_RUSH_SPRITE_URLS.round_pink}
          emblemAlt="Sugar Rush 1000"
          ctaLabel="Recolher Prémio"
          turbo={turbo}
          onClose={fsModal.resolveWait}
        />
      )}

      {/* Big / Mega / Super / Legendary Win Thematic Celebration Overlay */}
      {celebration && (
        <WinCelebrationModal
          gameId="sugar-rush-1000"
          kind="celebration"
          amount={celebration.targetAmount}
          multiplier={celebration.multiplier}
          emblemSrc={SUGAR_RUSH_LOGO_URL}
          emblemAlt="Sugar Rush 1000"
          turbo={turbo}
          onClose={celebration.resolveWait}
        />
      )}

      {/* Paytable, Cluster Rules & PRNG Audit Modal */}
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
                  {game.title} — Tabela de Pagamentos (7×7 Cluster)
                </h2>
                <p className="tabular text-xs text-[#8B95A5]">
                  Valores para aposta atual de{' '}
                  <strong className="text-white"><span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span></strong> • RTP{' '}
                  {game.rtp.toFixed(2)}% • Máx. 25.000×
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {PAYTABLE_ORDER.map((id) => {
                  const sym = SUGAR_RUSH_SYMBOLS[id];
                  const p = sym.clusterPayouts!;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#111622] p-3"
                    >
                      <img
                        src={SUGAR_RUSH_SPRITE_URLS[id]}
                        alt={sym.name}
                        className="h-13 w-13 shrink-0 object-contain"
                      />
                      <div className="flex-1 text-xs">
                        <div className="font-semibold text-white">{sym.name}</div>
                        <div className="tabular mt-1 space-y-0.5 text-[#8B95A5]">
                          <div className="flex justify-between">
                            <span>15+</span>
                            <span className="font-bold text-[#E5B84B]">
                              {formatCompactCoins(baseBet * p[10])}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>10</span>
                            <span className="text-white">{formatCompactCoins(baseBet * p[5])}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>5</span>
                            <span className="text-white">{formatCompactCoins(baseBet * p[0])}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3.5 rounded-xl border border-white/[0.08] bg-[#111622] p-4">
                  <img
                    src={SUGAR_RUSH_SPRITE_URLS.scatter}
                    alt="Scatter Foguete"
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                  <div className="text-xs leading-relaxed text-[#8B95A5]">
                    <div className="text-sm font-bold text-white">
                      Foguete Scatter (3 a 7 = 10 a 30 FS)
                    </div>
                    <p className="tabular mt-1">
                      <strong className="text-white">3</strong>=10 FS •{' '}
                      <strong className="text-white">4</strong>=12 FS •{' '}
                      <strong className="text-white">5</strong>=15 FS •{' '}
                      <strong className="text-white">6</strong>=20 FS •{' '}
                      <strong className="text-white">7</strong>=30 FS. Retrigger nas Rodadas
                      Grátis usa a mesma tabela.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5B84B]/20 bg-[#111622] p-4 text-xs leading-relaxed text-[#8B95A5]">
                  <div className="text-sm font-bold text-[#E5B84B]">
                    Células Multiplicadoras (2× até 1024×)
                  </div>
                  <p className="tabular mt-1">
                    1ª explosão marca a célula; 2ª ativa <strong className="text-white">2×</strong>;
                    cada nova explosão duplica:{' '}
                    <strong className="text-white">
                      2× → 4× → 8× → 16× → 32× → 64× → 128× → 256× → 512× → 1024×
                    </strong>
                    . Clusters somam todos os multiplicadores que cobrem. Fixos nas Rodadas Grátis.
                  </p>
                </div>
              </div>

              {lastTimeline && (
                <div className="rounded-xl border border-white/[0.08] bg-[#111622] p-4 text-xs text-[#8B95A5]">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Auditoria da Última Rodada (PRNG Seed)
                  </div>
                  <div className="tabular mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div>
                      <span>Seed:</span>{' '}
                      <code className="text-[#E5B84B]">{lastTimeline.seed}</code>
                    </div>
                    <div>
                      <span>Cascatas:</span>{' '}
                      <strong className="text-white">{lastTimeline.cascades.length}</strong>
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
