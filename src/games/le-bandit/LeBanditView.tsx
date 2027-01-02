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
  Minus,
  Play,
  Plus,
  Repeat,
  RotateCw,
  Sparkles,
  Square,
  Target,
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
import { LE_BANDIT_REVEAL_URLS, LE_BANDIT_SPRITE_URLS } from './assets';
import {
  LE_BANDIT_MATH_CONFIG,
  LE_BANDIT_MAX_WIN_MULT,
} from './config/mathConfig';
import {
  LE_BANDIT_BONUS_MODES,
  LE_BANDIT_SYMBOLS,
  PAYTABLE_ORDER,
  type LeBanditBonusMode,
} from './config/symbols';
import {
  createEmptyGoldenMatrix,
  leBanditEngine,
  type LeBanditSpinResult,
} from './engine/LeBanditEngine';
import { PixiStage } from './renderer/PixiStage';
import { roundCoinAmount } from '../../core/roundCoins.ts';

interface LeBanditViewProps extends SlotViewProps {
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
  isMaxWin: boolean;
  resolveWait: () => void;
}

interface BonusIntroState {
  mode: LeBanditBonusMode;
  spins: number;
  resolveStart: () => void;
}

interface FreeSpinsSummaryState {
  mode: LeBanditBonusMode;
  spinsPlayed: number;
  totalWin: number;
  resolveClose: () => void;
}

export function LeBanditView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: LeBanditViewProps) {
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
  const [bonusHunt, setBonusHunt] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoSpinsLeft, setAutoSpinsLeft] = useState(0);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const [displayWin, setDisplayWin] = useState(0);
  const [anticipationActive, setAnticipationActive] = useState(false);
  const [statusBanner, setStatusBanner] = useState(
    'Cluster Pays • Quadrados de Ouro & Multiplicadores'
  );
  const [toastError, setToastError] = useState<string | null>(null);

  // Free Spins state
  const [activeBonusMode, setActiveBonusMode] = useState<LeBanditBonusMode | null>(null);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsTotalSpins, setFreeSpinsTotalSpins] = useState(0);
  const [freeSpinsTotalWin, setFreeSpinsTotalWin] = useState(0);

  // Overlays
  const [bonusIntro, setBonusIntro] = useState<BonusIntroState | null>(null);
  const [fsSummary, setFsSummary] = useState<FreeSpinsSummaryState | null>(null);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);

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
    idle: !isSpinning && autoSpinsLeft <= 0 && activeBonusMode === null,
    stakeMultiplier: bonusHunt ? LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier : 1,
  });
  const betSteps = ladder.steps;
  const maxAllowedBetIndex = ladder.maxIndex;
  const safeBetIndex = Math.min(betIndex, betSteps.length - 1);
  const baseBet = round.fixedBet ?? betSteps[safeBetIndex] ?? 20;
  const effectiveStake = bonusHunt
    ? Number(ladder.cost(LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier))
    : baseBet;
  const inFreeSpins = activeBonusMode !== null;

  useEffect(() => {
    onBusyChange?.(
      isSpinning ||
        inFreeSpins ||
        Boolean(bonusIntro) ||
        Boolean(celebration) ||
        Boolean(fsSummary)
    );
  }, [isSpinning, inFreeSpins, bonusIntro, celebration, fsSummary, onBusyChange]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  // Strict single-channel slot BGM lifecycle: enter le-bandit on mount, stop & unload on exit
  useEffect(() => {
    audioManager.enterSlotAudio('le-bandit');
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

    const idle = leBanditEngine.generateIdleGrid();
    stage
      .init(idle)
      .then(() => {
        if (mountedRef.current && stageRef.current === stage) setStageReady(true);
      })
      .catch((err) => {
        if (mountedRef.current && stageRef.current === stage) {
          setStageError(err instanceof Error ? err.message : 'Falha WebGL PixiJS');
        }
      });

    return () => {
      mountedRef.current = false;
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
        const botH = bottomChromeRef.current?.getBoundingClientRect().height ?? 86;
        const leftW = window.innerWidth >= 1280 ? 204 : 0;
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
  }, [stageReady, isMobileLandscape, isCompactFooter, inFreeSpins, anticipationActive]);

  const animateWinCounter = useCallback((target: number) => {
    winCountTweenRef.current?.kill();
    if (target <= 0) {
      setDisplayWin(0);
      return;
    }
    const obj = { val: 0 };
    winCountTweenRef.current = gsap.to(obj, {
      val: target,
      duration: 0.48,
      ease: 'power2.out',
      onUpdate: () => setDisplayWin(obj.val),
    });
  }, []);

  const showTempToast = useCallback((msg: string) => {
    setToastError(msg);
    window.setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const showCelebrationOverlay = useCallback(
    (
      tier: Exclude<WinTier, 'none' | 'normal'>,
      targetAmount: number,
      betForMult: number,
      isMaxWin = false
    ) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        audioManager.playWinFanfare(tier);
        stageRef.current?.startCelebrationShower();
        stageRef.current?.triggerCelebrationShake(
          isMaxWin ? 12 : tier === 'sensational' ? 10 : tier === 'mega' ? 8 : 6
        );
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
          isMaxWin,
          resolveWait: closeOverlay,
        });
      });
    },
    []
  );

  const openBonusIntro = useCallback((mode: LeBanditBonusMode, spins: number) => {
    return new Promise<void>((resolve) => {
      if (!mountedRef.current) {
        resolve();
        return;
      }
      const openedAt = performance.now();
      let done = false;
      const finish = () => {
        if (done) return;
        if (performance.now() - openedAt < 420) return;
        done = true;
        window.clearTimeout(autoTimer);
        setBonusIntro(null);
        resolve();
      };
      const autoFinish = () => {
        if (done) return;
        done = true;
        setBonusIntro(null);
        resolve();
      };
      const autoTimer = window.setTimeout(autoFinish, turboRef.current ? 1800 : 4400);
      setBonusIntro({ mode, spins, resolveStart: finish });
    });
  }, []);

  const openFreeSpinsSummary = useCallback(
    (mode: LeBanditBonusMode, spinsPlayed: number, totalWin: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        let closed = false;

        const close = () => {
          if (closed) return;
          closed = true;
          setFsSummary(null);
          resolve();
        };

        setFsSummary({ mode, spinsPlayed, totalWin, resolveClose: close });
      });
    },
    []
  );

  const runFreeSpinsSession = useCallback(
    async (initialMode: LeBanditBonusMode, sessionBet: number) => {
      if (!stageRef.current || !mountedRef.current) return;

      let currentMode: LeBanditBonusMode = initialMode;
      const startSpins = LE_BANDIT_BONUS_MODES[currentMode].spins;
      let remaining = startSpins;
      let totalAllocated = startSpins;
      let spinsPlayed = 0;
      let accumulatedWin = 0;
      let rainbowSeen = false;
      let persistentGolden = createEmptyGoldenMatrix();
      const maxCap = roundCoinAmount(sessionBet * LE_BANDIT_MAX_WIN_MULT);

      round.emit('BONUS_TRIGGERED', {
        gameId: game.id,
        isSuper: currentMode !== 'luck_of_the_bandit',
        awardedSpins: startSpins,
      });

      // Brief theatrical breath before Free Spins Intro banner opens
      await new Promise((r) => window.setTimeout(r, turboRef.current ? 140 : 420));
      if (!mountedRef.current || !stageRef.current) return;

      if (!round.battleOption) await openBonusIntro(currentMode, startSpins);
      if (!mountedRef.current || !stageRef.current) return;

      setActiveBonusMode(currentMode);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalSpins(totalAllocated);
      setFreeSpinsTotalWin(0);
      stageRef.current.setFreeSpinMode(true);
      stageRef.current.setGoldenSquares(persistentGolden);
      audioManager.switchBgmTrack('le-bandit-fs');

      await new Promise((r) => window.setTimeout(r, turboRef.current ? 140 : 380));

      ({ currentMode, remaining, totalAllocated, spinsPlayed, accumulatedWin, persistentGolden, rainbowSeen } = round.restore({ currentMode, remaining, totalAllocated, spinsPlayed, accumulatedWin, persistentGolden, rainbowSeen }));
      while (remaining > 0 && round.hasBoard && mountedRef.current && stageRef.current && accumulatedWin < maxCap) {
        const before = { currentMode, remaining, totalAllocated, spinsPlayed, accumulatedWin, persistentGolden, rainbowSeen };
        remaining -= 1;
        spinsPlayed += 1;
        setFreeSpinsLeft(remaining);

        const modeInfo = LE_BANDIT_BONUS_MODES[currentMode];
        setStatusBanner(`${modeInfo.title} • Rodada ${spinsPlayed}/${totalAllocated}`);
        audioManager.play('spin_start', { volumeScale: 0.72 });

        const result: LeBanditSpinResult = round.free(before, () => leBanditEngine.spin({
          baseBet: sessionBet,
          bonusMode: currentMode,
          incomingGoldenSquares: persistentGolden,
          bonusProgress: { remaining: before.remaining, rainbowSeen },
        }));

        await stageRef.current.playSpin(result, turboRef.current, {
          onCascadeWin: (stepIdx, _stepWin, cumWin) => {
            round.preview(cumWin);
            setStatusBanner(`${modeInfo.title} • Super Cascade ×${stepIdx + 1}`);
            animateWinCounter(accumulatedWin + cumWin);
          },
          onGoldenFeatureWin: (_fWin, totalSpinWin) => {
            round.preview(totalSpinWin);
            setStatusBanner(`${modeInfo.title} • Quadrados de Ouro Ativados!`);
            animateWinCounter(accumulatedWin + totalSpinWin);
            round.emit('FEATURE_MILESTONE', { kind: 'le_bandit_golden' });
          },
          onAnticipationChange: (act) => setAnticipationActive(act),
        });

        if (!mountedRef.current || !stageRef.current) break;

        if (result.cascades.length > 0) {
          round.emit('TUMBLE_COMBO', {
            gameId: game.id,
            count: result.cascades.length,
          });
        }

        const coinBoost = tournament ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
        const boostedSpinWin =
          result.totalWin > 0 ? roundCoinAmount(result.totalWin * coinBoost) : 0;

        if (boostedSpinWin > 0) {
          const allowedCredit = Math.min(boostedSpinWin, Math.max(0, maxCap - accumulatedWin));
          if (allowedCredit > 0) {
            accumulatedWin = roundCoinAmount((accumulatedWin + allowedCredit));
            round.creditWin({
              amount: allowedCredit,
              betAmount: sessionBet,
              gameId: game.id,
              gameTitle: game.title,
              label: `${modeInfo.title} (FS #${spinsPlayed})`,
            });
            round.emit('WIN_AWARDED', {
              gameId: game.id,
              bet: sessionBet,
              win: allowedCredit,
              multiplier: sessionBet > 0 ? allowedCredit / sessionBet : 0,
              mode: currentMode === 'luck_of_the_bandit' ? 'free_spins' : 'super_bonus',
            });
            setFreeSpinsTotalWin(accumulatedWin);
            animateWinCounter(accumulatedWin);
          }

          if (accumulatedWin >= maxCap) {
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, LE_BANDIT_MAX_WIN_MULT, accumulatedWin, true);
            if (!mountedRef.current) return;
            break;
          } else if (result.winTier !== 'none' && result.winTier !== 'normal') {
            await showCelebrationOverlay(
              result.winTier,
              boostedSpinWin,
              sessionBet,
              result.cappedAtMaxWin
            );
          }
        }

        // Update persistent Golden Squares for the next Free Spin!
        // A visible Rainbow counts even when there were no golden squares.
        rainbowSeen ||= result.finalGrid.some(col => col.includes('rainbow'));
        persistentGolden = result.outgoingGoldenSquares;
        stageRef.current.setGoldenSquares(persistentGolden);

        // Retrigger & Luck -> Glitters upgrade with readable pause!
        if (result.retriggerSpins > 0) {
          remaining += result.retriggerSpins;
          totalAllocated += result.retriggerSpins;
          setFreeSpinsLeft(remaining);
          setFreeSpinsTotalSpins(totalAllocated);
          if (result.upgradedToGlitters) {
            currentMode = 'all_that_glitters';
            setActiveBonusMode(currentMode);
            showTempToast('EVOLUÇÃO! All That Glitters Is Gold (+4 Rodadas & Ouro Permanente)!');
          } else {
            showTempToast(`RETRIGGER! +${result.retriggerSpins} Rodadas Grátis!`);
          }
          await new Promise((r) => window.setTimeout(r, turboRef.current ? 320 : 950));
        }

        await new Promise((r) => window.setTimeout(r, turboRef.current ? 200 : 580));
      }

      if (mountedRef.current) {
        if (accumulatedWin > 0) {
          round.emit('BONUS_SESSION_COMPLETED', {
            gameId: game.id,
            bet: sessionBet,
            totalWin: accumulatedWin,
            multiplier: sessionBet > 0 ? accumulatedWin / sessionBet : 0,
            isSuper: currentMode !== 'luck_of_the_bandit',
          });
        }
        // Hold briefly on final Free Spin board before opening the Summary modal
        await new Promise((r) => window.setTimeout(r, turboRef.current ? 220 : 650));
        if (!mountedRef.current) return;
        audioManager.switchBgmTrack('le-bandit');
        stageRef.current?.setFreeSpinMode(false);
        stageRef.current?.setGoldenSquares(createEmptyGoldenMatrix());
        setActiveBonusMode(null);
        setFreeSpinsLeft(0);
        if (accumulatedWin < maxCap) {
          if (!round.battleOption) await openFreeSpinsSummary(currentMode, spinsPlayed, accumulatedWin);
        }
        setStatusBanner('Cluster Pays • Quadrados de Ouro & Multiplicadores');
      }
    },
    [
      round,
      tournament,
      animateWinCounter,
      game.id,
      game.title,
      openBonusIntro,
      openFreeSpinsSummary,
      showCelebrationOverlay,
      showTempToast,
    ]
  );

  const executeBaseSpin = useCallback(
    async (opts?: {
      rainbowFeature?: boolean;
      forcedScatters?: 3 | 4 | 5;
      costOverride?: number;
      costFactor?: number;
      debitLabel?: string;
      useVoucher?: boolean;
    }) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && opts) return;
      audioManager.unlockAndStartMusic('le-bandit');

      const stakeToDebit = opts?.costOverride ?? effectiveStake;
      const isBuy = Boolean(opts?.costOverride || opts?.useVoucher);

      if (opts?.useVoucher) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher();
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: opts?.costFactor ?? (bonusHunt ? LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier : 1),
          amount: stakeToDebit,
          gameId: game.id,
          gameTitle: game.title,
          isBonusBuy: isBuy,
          label: opts?.debitLabel ?? (bonusHunt ? `BonusHunt ${LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×` : 'Rodada'),
        });

        if (!debit.ok) {
          setAutoSpinsLeft(0);
          showTempToast('Saldo insuficiente. Usa a Recarga Grátis ou reduz a aposta!');
          onOpenRefill();
          return;
        }
      }

      spinningRef.current = true;
      setIsSpinning(true);
      setDisplayWin(0);
      setShowAutoMenu(false);
      setShowBuyModal(false);
      setStatusBanner(
        opts?.useVoucher
          ? 'Voucher VIP Grátis • A ativar Luck of the Bandit...'
          : opts?.rainbowFeature
            ? 'Rainbow FeatureSpins • Arco-Íris Garantido!'
            : opts?.forcedScatters
              ? 'Compra de Bónus • A ativar Polaroids FS...'
              : bonusHunt
                ? `BonusHunt ${LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}× Ativo • 5× Chance de Bónus`
                : 'A rodar os rolos...'
      );

      stageRef.current.setGoldenSquares(createEmptyGoldenMatrix());
      audioManager.play('spin_start');

      round.emit('SPIN_PLACED', {
        gameId: game.id,
        bet: opts?.useVoucher ? 0 : stakeToDebit,
        isFreeSpin: false,
        isBonusBuy: isBuy,
      });

      try {
        const result = round.base(() => leBanditEngine.spin({
          baseBet,
          bonusHunt: !opts?.rainbowFeature && !opts?.forcedScatters && bonusHunt,
          rainbowFeature: opts?.rainbowFeature,
          forcedScatters: opts?.forcedScatters,
        }));

        await stageRef.current.playSpin(result, turboRef.current, {
          onCascadeWin: (stepIdx, _stepWin, cumWin) => {
            round.preview(cumWin);
            setStatusBanner(`Super Cascade ×${stepIdx + 1} • Quadrados de Ouro iluminados!`);
            animateWinCounter(cumWin);
          },
          onGoldenFeatureWin: (_fWin, totalSpinWin) => {
            round.preview(totalSpinWin);
            setStatusBanner('Arco-Íris ativou os Quadrados de Ouro!');
            animateWinCounter(totalSpinWin);
            round.emit('FEATURE_MILESTONE', { kind: 'le_bandit_golden' });
          },
          onAnticipationChange: (act) => setAnticipationActive(act),
        });

        if (!mountedRef.current) return;

        if (result.cascades.length > 0) {
          round.emit('TUMBLE_COMBO', {
            gameId: game.id,
            count: result.cascades.length,
          });
        }

        const coinBoost = tournament ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
        const finalWin =
          result.totalWin > 0 ? roundCoinAmount(result.totalWin * coinBoost) : 0;

        if (finalWin > 0) {
          round.creditWin({
            amount: finalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label: result.goldenFeature
              ? 'Quadrados de Ouro + Super Cascade'
              : 'Prémio Super Cascade',
          });
          round.emit('WIN_AWARDED', {
            gameId: game.id,
            bet: baseBet,
            win: finalWin,
            multiplier: baseBet > 0 ? finalWin / baseBet : 0,
          });
          animateWinCounter(finalWin);

          if (finalWin >= baseBet * LE_BANDIT_MAX_WIN_MULT) {
            setAutoSpinsLeft(0);
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, LE_BANDIT_MAX_WIN_MULT, finalWin, false);
            if (!mountedRef.current) return;
            round.finish(baseBet);
            return;
          } else if (result.winTier !== 'none' && result.winTier !== 'normal') {
            await showCelebrationOverlay(
              result.winTier,
              finalWin,
              baseBet,
              result.cappedAtMaxWin
            );
          }
        }

        // Brief readable pause before clearing Base Game Golden Squares after a winning spin
        if (finalWin > 0 && !result.triggeredBonus) {
          await new Promise((r) => window.setTimeout(r, turboRef.current ? 100 : 320));
          if (!mountedRef.current) return;
        }
        stageRef.current?.setGoldenSquares(createEmptyGoldenMatrix());

        if (result.triggeredBonus) {
          stopTurboOnAutoBonus(autoRoundRef.current, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
          setAutoSpinsLeft(0);
          await runFreeSpinsSession(result.triggeredBonus, baseBet);
        } else {
          setStatusBanner(
            finalWin > 0
              ? `Ganho ${formatCompactCoins(finalWin)} (${(finalWin / baseBet).toFixed(1)}×)`
              : 'Cluster Pays • Quadrados de Ouro & Multiplicadores'
          );
        }
        if (mountedRef.current) round.finish(baseBet);
      } finally {
        if (mountedRef.current) {
          spinningRef.current = false;
          setIsSpinning(false);
        }
      }
    },
    [
      round,
      tournament,
      animateWinCounter,
      baseBet,
      bonusHunt,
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

  useResumeRound(stageReady, round, executeBaseSpin);

  // Autoplay loop
  useEffect(() => {
    if (
      autoSpinsLeft <= 0 ||
      isSpinning ||
      inFreeSpins ||
      Boolean(bonusIntro) ||
      Boolean(celebration) ||
      Boolean(fsSummary)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!mountedRef.current || spinningRef.current) return;
      setAutoSpinsLeft((n) => consumeAutoSpin(n));
      void executeBaseSpin();
    }, turbo ? 240 : 480);
    return () => window.clearTimeout(timer);
  }, [
    autoSpinsLeft,
    isSpinning,
    inFreeSpins,
    bonusIntro,
    celebration,
    fsSummary,
    turbo,
    executeBaseSpin,
  ]);

  // Spacebar shortcut to spin
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !showBuyModal && !showInfoModal && !showMissionsDrawer) {
        e.preventDefault();
        if (!spinningRef.current && !inFreeSpins && !bonusIntro && !celebration && !fsSummary) {
          void executeBaseSpin();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    executeBaseSpin,
    inFreeSpins,
    bonusIntro,
    celebration,
    fsSummary,
    showBuyModal,
    showInfoModal,
    showMissionsDrawer,
  ]);

  const handleExitToLobby = () => {
    if (isSpinning || inFreeSpins) return;
    setAutoSpinsLeft(0);
    audioManager.play('click');
    audioManager.leaveSlotAudio();
    onExitToLobby();
  };

  const refillStatus = walletService.getRefillStatus(nowTick);
  const completedMissionsCount = missions.filter((m) => m.progress >= m.target).length;
  const claimableMissionsCount = missions.filter((m) => m.progress >= m.target && !m.claimed).length;
  const xpBoostRem =
    activeBoosters.xp_2x && activeBoosters.xp_2x > nowTick ? activeBoosters.xp_2x - nowTick : 0;
  const coinBoostRem =
    activeBoosters.coins_50 && activeBoosters.coins_50 > nowTick
      ? activeBoosters.coins_50 - nowTick
      : 0;

  const hudBalanceCompact = formatHudAmount(tournament ? balance : ladder.balance, { compact: true });
  const hudBalanceDesktop = formatHudAmount(tournament ? balance : ladder.balance, { compact: false });
  const hudWinCompact = formatHudAmount(displayWin, { compact: true });
  const hudWinDesktop = formatHudAmount(displayWin, { compact: false });

  const costBonusHunt = Number(ladder.cost(LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier));
  const costRainbow = Number(ladder.cost(LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier));
  const costLuck = Number(ladder.cost(LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier));
  const costGlitters = Number(ladder.cost(LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier));
  const costTreasure = Number(ladder.cost(LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier));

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
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#110e0b] text-[#F8FAFC] select-none">
      {/* Full-Screen WebGL PixiJS Stage */}
      <div ref={canvasHostRef} className="absolute inset-0 z-0 h-full w-full" />

      {!stageReady && !stageError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#120e0b]/92 backdrop-blur-sm">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#E5B84B] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-[#E5B84B]">
            A preparar Le Bandit…
          </p>
        </div>
      )}

      {stageError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060913]/95 p-6">
          <div className="glass-panel max-w-md rounded-2xl p-6 text-center">
            <h2 className="text-base font-bold text-white">Erro ao iniciar WebGL</h2>
            <p className="mt-2 text-xs text-[#94A3B8]">{stageError}</p>
            <button
              type="button"
              onClick={handleExitToLobby}
              className="btn-primary-emerald mt-4 rounded-xl px-4 py-2 text-xs font-bold"
            >
              Voltar ao Lobby
            </button>
          </div>
        </div>
      )}

      {/* MOBILE LANDSCAPE: Vertical Left Utility Rail */}
      {isMobileLandscape && (
        <aside className="pointer-events-auto fixed bottom-0 left-0 top-0 z-30 flex w-[50px] flex-col items-center justify-between border-r border-[#E5B84B]/18 bg-[#060913]/82 py-2.5 backdrop-blur-xl">
          <button
            type="button"
            disabled={isSpinning || inFreeSpins}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-9 w-9 items-center justify-center rounded-xl disabled:opacity-40"
            title="Voltar ao Lobby"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                setShowMissionsDrawer(true);
              }}
              className="relative flex h-9 w-9 flex-col items-center justify-center rounded-xl border border-white/[0.1] bg-[#0B1224]/85 text-[#10B981]"
              title="Missões"
            >
              <Target className="h-3.5 w-3.5" />
              <span className="tabular text-[8px] font-bold">
                {completedMissionsCount}/{missions.length}
              </span>
              {claimableMissionsCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#E5B84B]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                audioManager.play('click');
                setShowInfoModal(true);
              }}
              className="btn-ghost-dark flex h-9 w-9 items-center justify-center rounded-xl"
              title="Pagamentos & Regras"
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => audioManager.toggleMute()}
              className="btn-ghost-dark flex h-9 w-9 items-center justify-center rounded-xl"
              title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
            >
              {audioSettings.muted ? (
                <VolumeX className="h-4 w-4 text-[#8B95A5]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#10B981]" />
              )}
            </button>
          </div>

          <button
            disabled={tournament}
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenRefill();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/15 text-[#E5B84B]"
            title="Recarga Grátis"
          >
            <Gift className="h-4 w-4" />
          </button>
        </aside>
      )}

      {/* Foreground HUD & Interactive Overlays */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col">
        {/* Top Translucent Glass Chrome (Desktop & Mobile Portrait) */}
        {!isMobileLandscape && (
          <div ref={topChromeRef} className="pointer-events-auto z-30 shrink-0">
            <header className="flex h-12 items-center justify-between gap-1.5 border-b border-[#E5B84B]/18 bg-[#060913]/82 px-2.5 backdrop-blur-md sm:h-13 sm:gap-2 sm:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  id="lb-back-lobby-btn"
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
                    LE BANDIT{' '}
                    <span className="ml-1 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/35">
                      LE BANDIT
                    </span>
                  </h1>
                </div>
              </div>

              {/* Center Live Status / Free Spins Banner */}
              <div className="hidden items-center gap-2 md:flex">
                {activeBonusMode ? (
                  <div className="tabular flex items-center gap-3 rounded-lg border border-[#E5B84B]/50 bg-[#14110b]/92 px-3.5 py-1 text-xs font-semibold text-white">
                    <span className="text-[#E5B84B]">
                      {LE_BANDIT_BONUS_MODES[activeBonusMode].title.toUpperCase()}
                    </span>
                    <span className="font-bold">
                      {freeSpinsLeft}/{freeSpinsTotalSpins}
                    </span>
                    <span className="h-3 w-px bg-white/[0.14]" />
                    <span className="text-[#10B981]">{formatCompactCoins(freeSpinsTotalWin)}</span>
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

                <div className="tabular hidden items-center gap-1 rounded-lg border border-[#00E5FF]/20 bg-[#0A1224]/75 px-2 py-1 text-xs font-bold text-white sm:flex">
                  <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>{diamonds}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setShowMissionsDrawer(true);
                  }}
                  className="btn-ghost-dark relative flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#10B981]"
                  title="Missões Diárias"
                >
                  <Target className="h-3.5 w-3.5" />
                  <span className="tabular">
                    {completedMissionsCount}/{missions.length}
                  </span>
                  {claimableMissionsCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#E5B84B]" />
                  )}
                </button>

                <button
                  id="lb-info-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setShowInfoModal(true);
                  }}
                  className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
                  title="Pagamentos & Regras"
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
                  title="Histórico"
                >
                  <History className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => audioManager.toggleMute()}
                  className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
                  title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
                >
                  {audioSettings.muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-[#8B95A5]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
                  )}
                </button>

                <button
                  disabled={tournament}
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenRefill();
                  }}
                  className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-bold transition ${
                    refillStatus.canRefill
                      ? 'border-[#E5B84B]/55 bg-[#E5B84B] text-[#0B0E14] hover:brightness-110'
                      : 'border-[#E5B84B]/25 bg-[#0A1224]/80 text-[#E5B84B]'
                  }`}
                >
                  {refillStatus.canRefill ? (
                    <>
                      <Gift className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Bónus</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-3 w-3" />
                      <span className="tabular text-[10px]">
                        {formatMiniTimer(refillStatus.cooldownRemainingMs)}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Mobile Free Spins Sub-Strip */}
            {activeBonusMode && (
              <div className="flex items-center justify-between border-b border-[#E5B84B]/30 bg-[#14110b]/92 px-3 py-1 text-[11px] font-bold md:hidden">
                <span className="truncate text-[#E5B84B]">
                  {LE_BANDIT_BONUS_MODES[activeBonusMode].title} ({freeSpinsLeft}/{freeSpinsTotalSpins})
                </span>
                <span className="tabular text-[#10B981]">{formatCompactCoins(freeSpinsTotalWin)}</span>
              </div>
            )}
          </div>
        )}

        {/* Middle Area + Desktop Left Panel (exact reference composition!) */}
        <div className="relative flex-1">
          {!isMobileLandscape && !inFreeSpins && (
            <div className="pointer-events-auto absolute left-3 top-1/2 hidden w-[188px] -translate-y-1/2 flex-col gap-2.5 xl:flex">
              {/* Bonus Buy 5-Modes Trigger Card */}
              <div className="rounded-xl border border-[#E5B84B]/35 bg-[#0B0E14]/82 p-3 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E5B84B]">
                  Comprar Bónus
                </div>
                <div className="mt-0.5 text-xs font-bold text-white">5 Modos Especiais</div>
                <button
                  id="lb-open-buy-modal-btn"
                  type="button"
                  disabled={tournament || isSpinning}
                  onClick={() => {
                    audioManager.play('click');
                    setShowBuyModal(true);
                  }}
                  className="btn-vip-gold mt-2.5 w-full rounded-lg py-2 text-xs font-extrabold uppercase tracking-wider disabled:opacity-40"
                >
                  Abrir Bónus
                </button>
              </div>

              {/* BonusHunt Per-Spin Toggle Card */}
              <button
                id="lb-bonushunt-toggle"
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => {
                  audioManager.play('click');
                  setBonusHunt((prev) => !prev);
                }}
                className={`rounded-xl border p-3 text-left backdrop-blur-md transition disabled:opacity-40 ${
                  bonusHunt
                    ? 'border-[#E5B84B]/65 bg-[#1B160D]/90 shadow-[0_0_24px_rgba(229,184,75,0.2)]'
                    : 'border-white/[0.1] bg-[#0B0E14]/78 hover:border-[#E5B84B]/35'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  <span>BonusHunt {LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      bonusHunt ? 'bg-[#10B981]' : 'bg-white/20'
                    }`}
                  />
                </div>
                <div className="mt-0.5 text-xs font-bold text-white">5× Chance Bónus</div>
                <div className="mt-1.5 flex items-center justify-between text-[10px]">
                  <span className={bonusHunt ? 'font-bold text-[#10B981]' : 'text-[#8B95A5]'}>
                    {bonusHunt ? 'ATIVO' : 'DESATIVADO'}
                  </span>
                  <span className="tabular font-semibold text-[#E5B84B]">
                    <span title={formatCoins(costBonusHunt)}>{formatCompactCoins(costBonusHunt)}</span>
                  </span>
                </div>
              </button>

              {/* Golden Squares Info Card */}
              <div className="rounded-xl border border-[#E5B84B]/22 bg-[#0B0E14]/75 p-3 backdrop-blur-md">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E5B84B]">
                  Quadrados de Ouro
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[#CBD5E1]">
                  Símbolos vencedores ativam Euros virtuais de Bronze, Prata e Ouro através do Arco-Íris!
                </p>
              </div>
            </div>
          )}

          {/* Toast feedback */}
          {toastError && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-xl border border-[#E5B84B]/45 bg-[#0B0E14]/92 px-4 py-2 text-xs font-semibold text-[#FFE484] shadow-xl backdrop-blur-md">
              {toastError}
            </div>
          )}

          {/* Mission Complete Toast */}
          {missionToast && (
            <div className="pointer-events-auto absolute right-3 top-3 z-40 flex items-center gap-2 rounded-xl border border-[#10B981]/45 bg-[#0B1224]/92 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
              <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
              <span className="font-semibold text-white">{missionToast.title}</span>
              <button
                type="button"
                onClick={dismissMissionToast}
                className="text-[#8B95A5] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom Control Dock (Desktop & Mobile Portrait) */}
        {!isMobileLandscape && (
          <div
            ref={bottomChromeRef}
            className="pointer-events-auto z-30 shrink-0 border-t border-white/[0.08] bg-[#060913]/88 px-3 py-2 backdrop-blur-xl sm:px-6 sm:py-2.5"
          >
            {/* Mobile / Tablet Compact Bonus Buy + BonusHunt Row (< xl, hidden during Free Spins) */}
            {!inFreeSpins && (
              <div className="mx-auto mb-2 grid max-w-5xl grid-cols-2 gap-2 xl:hidden">
                <button
                  type="button"
                  disabled={tournament || isSpinning}
                  onClick={() => {
                    audioManager.play('click');
                    setShowBuyModal(true);
                  }}
                  className="flex items-center justify-between rounded-xl border border-[#E5B84B]/40 bg-[#14110b]/90 px-3 py-1.5 text-left text-xs disabled:opacity-40"
                >
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#E5B84B]">
                      Comprar Bónus
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">5 Modos</div>
                  </div>
                  <span className="tabular font-extrabold text-[#FFE484]" title={formatCoins(ladder.cost(LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier))}>
                    {formatCompactCoins(costLuck)}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={tournament || isSpinning}
                  onClick={() => {
                    audioManager.play('click');
                    setBonusHunt((p) => !p);
                  }}
                  className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-left text-xs disabled:opacity-40 ${
                    bonusHunt
                      ? 'border-[#10B981]/60 bg-[#10B981]/14'
                      : 'border-white/[0.1] bg-[#0B1224]/85'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-bold uppercase text-white">BonusHunt {LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×</div>
                    <div className="text-[10px] text-[#94A3B8]">5× Chance FS</div>
                  </div>
                  <span
                    className={`text-[10px] font-extrabold ${
                      bonusHunt ? 'text-[#10B981]' : 'text-[#8B95A5]'
                    }`}
                  >
                    {bonusHunt ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}

            {isCompactFooter ? (
              <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.10] bg-[#161C2C]/72 px-2.5 py-1.5">
                  <div className="min-w-0">
                    <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                      Saldo <span className="virtual-tag">FUN</span>
                    </div>
                    <div
                      id="lb-balance-value"
                      className="tabular truncate whitespace-nowrap text-xs font-extrabold text-white sm:text-sm"
                      title={hudBalanceCompact.full}
                    >
                      <span className="hud-money">{hudBalanceCompact.display}</span>
                    </div>
                  </div>

                  <div className="min-w-0 text-center">
                    <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                      {inFreeSpins ? 'Ganho Bónus' : 'Ganho'}
                    </div>
                    <div
                      id="lb-win-value"
                      className={`tabular truncate whitespace-nowrap text-xs font-black sm:text-sm ${
                        displayWin > 0 ? 'text-[#E5B84B]' : 'text-white'
                      }`}
                      title={hudWinCompact.full}
                    >
                      <span className="hud-money">{hudWinCompact.display}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end">
                    <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                      <span>Aposta {bonusHunt ? `(${LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×)` : ''}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                        onClick={() => {
                          audioManager.play('click');
                          setBetIndex((i) => Math.max(0, i - 1));
                        }}
                        className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
                        aria-label="Diminuir aposta"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="tabular min-w-[48px] text-center text-xs font-extrabold text-white">
                        <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                      </span>
                      <button
                        type="button"
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex}
                        onClick={() => {
                          audioManager.play('click');
                          setBetIndex((i) => Math.min(maxAllowedBetIndex, i + 1));
                        }}
                        className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
                        aria-label="Aumentar aposta"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      {maxBetControl}
                    </div>
                  </div>
                </div>

                <div className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      setTurbo((t) => !t);
                    }}
                    className={`flex h-10 shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
                      turbo
                        ? 'border-[#00E5FF]/55 bg-[#00E5FF]/15 text-[#00E5FF]'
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
                        className="flex h-10 items-center gap-1.5 rounded-xl border border-[#F43F5E]/55 bg-[#F43F5E]/15 px-3 text-xs font-bold text-[#FDA4AF]"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span className="tabular">{formatAutoSpinBadge(autoSpinsLeft)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={inFreeSpins}
                        onClick={() => {
                          audioManager.play('click');
                          setShowAutoMenu((p) => !p);
                        }}
                        className="btn-ghost-dark flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        <span>Auto</span>
                      </button>
                    )}

                    {showAutoMenu && (
                      <div className="glass-panel absolute bottom-12 left-0 z-40 w-40 rounded-xl p-1.5 shadow-2xl">
                        {AUTO_SPIN_OPTIONS.map((cnt) => (
                          <button
                            key={String(cnt)}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              setShowAutoMenu(false);
                              setAutoSpinsLeft(cnt);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-bold text-white hover:bg-white/[0.08]"
                          >
                            <span>{isAutoSpinInfinite(cnt) ? '∞ Infinitas' : `${cnt} Rodadas`}</span>
                            <Play className="h-3 w-3 text-[#10B981]" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    id="lb-spin-btn"
                    type="button"
                    disabled={!stageReady || isSpinning || inFreeSpins}
                    onClick={() => void executeBaseSpin()}
                    className="btn-primary-emerald flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black uppercase tracking-wider disabled:opacity-45"
                  >
                    <RotateCw className={`h-4 w-4 shrink-0 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span className="truncate">{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
                  </button>
                </div>
              </div>
            ) : (
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
              {/* Balance + Bet */}
              <div className="flex min-w-0 items-center gap-4 lg:gap-5">
                <div className="min-w-0">
                  <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Saldo <span className="virtual-tag">FUN</span>
                  </div>
                  <div
                    id="lb-balance-value"
                    className="tabular truncate whitespace-nowrap text-sm font-extrabold text-white lg:text-base"
                    title={hudBalanceDesktop.full}
                  >
                    <span className="hud-money">{hudBalanceDesktop.display}</span>
                  </div>
                </div>

                <div className="shrink-0">
                  <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    <span>Aposta {bonusHunt ? `(${LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×)` : ''}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                      onClick={() => {
                        audioManager.play('click');
                        setBetIndex((i) => Math.max(0, i - 1));
                      }}
                      className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-35"
                      aria-label="Diminuir aposta"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="tabular min-w-[66px] text-center text-sm font-extrabold text-white">
                      <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                    </span>
                    <button
                      type="button"
                      disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex}
                      onClick={() => {
                        audioManager.play('click');
                        setBetIndex((i) => Math.min(maxAllowedBetIndex, i + 1));
                      }}
                      className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-35"
                      aria-label="Aumentar aposta"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    {maxBetControl}
                  </div>
                </div>
              </div>

              {/* Center Win Display */}
              <div className="min-w-0 text-center">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                  {inFreeSpins ? 'Ganho Bónus' : 'Ganho'}
                </div>
                <div
                  id="lb-win-value"
                  className={`tabular truncate whitespace-nowrap text-base font-black lg:text-lg ${
                    displayWin > 0 ? 'text-[#E5B84B]' : 'text-white'
                  }`}
                  title={hudWinDesktop.full}
                >
                  <span className="hud-money">{hudWinDesktop.display}</span>
                </div>
              </div>

              {/* Right Controls: Turbo, Auto, SPIN */}
              <div className="relative flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setTurbo((t) => !t);
                  }}
                  className={`flex h-10 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
                    turbo
                      ? 'border-[#00E5FF]/55 bg-[#00E5FF]/15 text-[#00E5FF]'
                      : 'btn-ghost-dark'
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
                      className="flex h-10 items-center gap-1.5 rounded-xl border border-[#F43F5E]/55 bg-[#F43F5E]/15 px-3 text-xs font-bold text-[#FDA4AF]"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span className="tabular">{formatAutoSpinBadge(autoSpinsLeft)}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={inFreeSpins}
                      onClick={() => {
                        audioManager.play('click');
                        setShowAutoMenu((p) => !p);
                      }}
                      className="btn-ghost-dark flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>Auto</span>
                    </button>
                  )}

                  {showAutoMenu && (
                    <div className="glass-panel absolute bottom-12 right-0 w-40 rounded-xl p-1.5 shadow-2xl">
                      {AUTO_SPIN_OPTIONS.map((cnt) => (
                        <button
                          key={String(cnt)}
                          type="button"
                          onClick={() => {
                            audioManager.play('click');
                            setShowAutoMenu(false);
                            setAutoSpinsLeft(cnt);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-bold text-white hover:bg-white/[0.08]"
                        >
                          <span>{isAutoSpinInfinite(cnt) ? '∞ Infinitas' : `${cnt} Rodadas`}</span>
                          <Play className="h-3 w-3 text-[#10B981]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  id="lb-spin-btn"
                  type="button"
                  disabled={!stageReady || isSpinning || inFreeSpins}
                  onClick={() => void executeBaseSpin()}
                  className="btn-primary-emerald flex h-11 min-w-[118px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-black uppercase tracking-wider disabled:opacity-45"
                >
                  <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                  <span>{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
                </button>
              </div>
            </div>
            )}
          </div>
        )}
      </div>

      {/* MOBILE LANDSCAPE: Right Translucent Control Dock */}
      {isMobileLandscape && (
        <aside
          ref={rightDockRef}
          className="pointer-events-auto fixed bottom-0 right-0 top-0 z-30 flex w-[166px] flex-col justify-between border-l border-[#E5B84B]/18 bg-[#060913]/86 px-2.5 py-2.5 backdrop-blur-xl"
        >
          <div className="space-y-1 rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-2 text-[10px]">
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">SALDO</span>
              <span className="tabular font-bold text-white">{formatCompactCoins(balance)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">GANHO</span>
              <span className="tabular font-bold text-[#E5B84B]">{formatCompactCoins(displayWin)}</span>
            </div>
          </div>

          {!inFreeSpins ? (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => setShowBuyModal(true)}
                className="flex w-full items-center justify-between rounded-lg border border-[#E5B84B]/45 bg-[#1B160D]/90 px-2.5 py-1.5 text-[10px] font-bold text-[#FFE484] disabled:opacity-40"
              >
                <span>BÓNUS</span>
                <span>5 Modos</span>
              </button>
              <button
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => setBonusHunt((p) => !p)}
                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-40 ${
                  bonusHunt
                    ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                    : 'border-white/[0.1] bg-[#0B1224]/80 text-[#94A3B8]'
                }`}
              >
                <span>HUNT {LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}×</span>
                <span>{bonusHunt ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[#E5B84B]/45 bg-[#1B160D]/90 p-2 text-center text-[10px] font-bold text-[#FFE484]">
              <div>{LE_BANDIT_BONUS_MODES[activeBonusMode].title}</div>
              <div className="tabular mt-0.5 text-white">
                FS {freeSpinsLeft}/{freeSpinsTotalSpins}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!stageReady || isSpinning || inFreeSpins}
            onClick={() => void executeBaseSpin()}
            className="btn-primary-emerald flex h-14 w-full flex-col items-center justify-center rounded-2xl text-xs font-black uppercase tracking-wider disabled:opacity-45"
          >
            <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
            <span className="mt-0.5">{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
          </button>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0B1224]/80 px-1.5 py-1">
              <button
                type="button"
                disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                onClick={() => setBetIndex((i) => Math.max(0, i - 1))}
                className="flex h-6 w-6 items-center justify-center rounded bg-white/[0.06] text-white disabled:opacity-35"
              >
                <Minus className="h-3 w-3" />
              </button>
              <div className="text-center">
                <div className="text-[8px] uppercase text-[#8B95A5]">Aposta</div>
                <div className="tabular text-[11px] font-bold text-white">
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.cost())} onCommit={ladder.applyCustomBet}>{formatCompactCoins(effectiveStake)}</BetValueInput>
                </div>
              </div>
              <button
                type="button"
                disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex}
                onClick={() => setBetIndex((i) => Math.min(maxAllowedBetIndex, i + 1))}
                className="flex h-6 w-6 items-center justify-center rounded bg-white/[0.06] text-white disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
              {maxBetControl}
            </div>

            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setTurbo((t) => !t)}
                className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10px] font-bold ${
                  turbo
                    ? 'border-[#00E5FF]/55 bg-[#00E5FF]/15 text-[#00E5FF]'
                    : 'border-white/[0.1] bg-[#0B1224]/80 text-[#CBD5E1]'
                }`}
              >
                <Zap className="h-3 w-3" />
                Turbo
              </button>
              <button
                type="button"
                disabled={inFreeSpins}
                onClick={() => setAutoSpinsLeft((n) => (n > 0 ? 0 : 25))}
                className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10px] font-bold ${
                  autoSpinsLeft > 0
                    ? 'border-[#F43F5E]/55 bg-[#F43F5E]/15 text-[#FDA4AF]'
                    : 'border-white/[0.1] bg-[#0B1224]/80 text-[#CBD5E1]'
                }`}
              >
                <Repeat className="h-3 w-3" />
                {autoSpinsLeft > 0 ? formatAutoSpinBadge(autoSpinsLeft) : 'Auto'}
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* 5-MODE BONUS BUY MODAL */}
      {showBuyModal && (
        <div
          id="lb-buy-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/82 p-3 backdrop-blur-md sm:p-5"
          onClick={() => setShowBuyModal(false)}
        >
          <div
            className="glass-panel relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-reward/35"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Le Bandit — Comprar Bónus (5 Modos)
                </h2>
                <p className="text-[11px] text-muted">
                  Aposta base: <span className="tabular font-bold text-reward"><span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span></span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuyModal(false)}
                className="rounded-lg p-1 text-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2">
              {/* 1. BonusHunt FeatureSpins */}
              <div className="flex flex-col justify-between rounded-xl border border-white/[0.1] bg-night/85 p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-coral">
                      BonusHunt FeatureSpins
                    </span>
                    <span className="rounded bg-coral/15 px-2 py-0.5 text-[10px] font-bold text-coral">
                      {LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier}× Aposta
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#CBD5E1]">
                    Cada rodada tem <strong className="text-white">5× mais probabilidade</strong> de
                    ativar um jogo de Rodadas Grátis!
                  </p>
                </div>
                <BuyMax ladder={ladder} factor={LE_BANDIT_MATH_CONFIG.bonusHuntCostMultiplier} />
                <button
                  disabled={tournament}
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setBonusHunt((p) => !p);
                    setShowBuyModal(false);
                  }}
                  className="btn-ghost-dark mt-4 w-full rounded-xl py-2.5 text-xs font-bold text-white"
                >
                  {bonusHunt ? 'Desativar BonusHunt' : (<>Ativar Toggle (<span title={formatCoins(costBonusHunt)}>{formatCompactCoins(costBonusHunt)}</span>/spin)</>)}
                </button>
              </div>

              {/* 2. Rainbow FeatureSpins */}
              <div className="flex flex-col justify-between rounded-xl border border-coral/35 bg-night/85 p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-coral">
                      Rainbow FeatureSpins
                    </span>
                    <span className="rounded bg-coral/15 px-2 py-0.5 text-[10px] font-bold text-coral">
                      {LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier}× Aposta
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#CBD5E1]">
                    Garante um <strong className="text-white">Arco-Íris + Quadrados de Ouro</strong>{' '}
                    para revelar euros virtuais de valor inteiro (mínimo 1×), Trevos e Potes de Ouro.
                  </p>
                </div>
                <BuyMax ladder={ladder} factor={LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier} />
                <button
                  type="button"
                  disabled={!ladder.covers(LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier)}
                  onClick={() =>
                    void executeBaseSpin({
                      rainbowFeature: true,
                      costOverride: costRainbow, costFactor: LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier,
                      debitLabel: `Rainbow FeatureSpins (${LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier}×)`,
                    })
                  }
                  className="btn-action mt-4 w-full rounded-xl py-2.5 text-xs font-extrabold uppercase disabled:opacity-40"
                >
                  Jogar por <span title={formatCoins(ladder.cost(LE_BANDIT_MATH_CONFIG.rainbowFeatureCostMultiplier))}>{formatCompactCoins(costRainbow)}</span>
                </button>
              </div>

              {/* 3. Luck of the Bandit */}
              <div className="flex flex-col justify-between rounded-xl border border-reward/45 bg-night/90 p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-reward">
                      Luck of the Bandit
                    </span>
                    <span className="rounded bg-reward/15 px-2 py-0.5 text-[10px] font-bold text-reward">
                      {LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier}× Aposta
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#CBD5E1]">
                    Garante <strong className="text-white">3 Scatters FS (8 Rodadas Grátis)</strong>.
                    Pelo menos um Arco-Íris por bónus. Os Quadrados de Ouro acumulam até à ativação.
                  </p>
                </div>
                <div className="mt-4 space-y-2">
                  <BuyMax ladder={ladder} factor={LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier} />
                  <button
                    type="button"
                    disabled={!ladder.covers(LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier)}
                    onClick={() =>
                      void executeBaseSpin({
                        forcedScatters: 3,
                        costOverride: costLuck, costFactor: LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier,
                        debitLabel: `Compra Bónus: Luck of the Bandit (${LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier}×)`,
                      })
                    }
                    className="btn-action w-full rounded-xl py-2.5 text-xs font-extrabold uppercase disabled:opacity-40"
                  >
                    Comprar por <span title={formatCoins(ladder.cost(LE_BANDIT_MATH_CONFIG.buyLuckCostMultiplier))}>{formatCompactCoins(costLuck)}</span>
                  </button>
                  {bonusVouchers > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void executeBaseSpin({
                          forcedScatters: 3,
                          useVoucher: true,
                          debitLabel: 'Voucher Grátis: Luck of the Bandit',
                        })
                      }
                      className="btn-action w-full rounded-xl py-2 text-xs font-extrabold uppercase"
                    >
                      Usar Voucher (Grátis • {bonusVouchers}×)
                    </button>
                  )}
                </div>
              </div>

              {/* 4. All That Glitters Is Gold */}
              <div className="flex flex-col justify-between rounded-xl border border-reward/65 bg-gradient-to-br from-panel/95 to-night/95 p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-reward">
                      All That Glitters Is Gold
                    </span>
                    <span className="rounded bg-reward/20 px-2 py-0.5 text-[10px] font-bold text-reward">
                      {LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier}× Aposta
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#CBD5E1]">
                    Garante <strong className="text-white">4 Scatters FS (12 Rodadas Grátis)</strong>.
                    Os Quadrados de Ouro ficam <strong className="text-reward">PERMANENTES</strong>{' '}
                    durante todo o bónus, com pelo menos um Arco-Íris por bónus.
                  </p>
                </div>
                <BuyMax ladder={ladder} factor={LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier} />
                <button
                  type="button"
                  disabled={!ladder.covers(LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier)}
                  onClick={() =>
                    void executeBaseSpin({
                      forcedScatters: 4,
                      costOverride: costGlitters, costFactor: LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier,
                      debitLabel: `Compra Bónus: All That Glitters Is Gold (${LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier}×)`,
                    })
                  }
                  className="btn-action mt-4 w-full rounded-xl py-2.5 text-xs font-extrabold uppercase disabled:opacity-40"
                >
                  Comprar por <span title={formatCoins(ladder.cost(LE_BANDIT_MATH_CONFIG.buyGlittersCostMultiplier))}>{formatCompactCoins(costGlitters)}</span>
                </button>
              </div>

              {/* 5. Treasure at the End of the Rainbow */}
              <div className="flex flex-col justify-between rounded-xl border border-reward/45 bg-night/85 p-4 sm:col-span-2">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase text-[#86EFAC]">
                      Treasure at the End of the Rainbow
                    </span>
                    <span className="shrink-0 rounded bg-reward/15 px-2 py-0.5 text-[10px] font-bold text-[#86EFAC]">
                      {LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier}× Aposta
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#CBD5E1]">
                    Garante <strong className="text-white">5 Scatters FS (12 Rodadas Grátis)</strong>.
                    Quadrados de Ouro permanentes, Arco-Íris em todas as rodadas e só euros virtuais de Prata e Ouro.
                  </p>
                </div>
                <BuyMax ladder={ladder} factor={LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier} />
                <button
                  type="button"
                  disabled={tournament || isSpinning || !ladder.covers(LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier)}
                  onClick={() =>
                    void executeBaseSpin({
                      forcedScatters: 5,
                      costOverride: costTreasure, costFactor: LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier,
                      debitLabel: `Compra Bónus: Treasure at the End of the Rainbow (${LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier}×)`,
                    })
                  }
                  className="btn-action mt-4 w-full rounded-xl py-2.5 text-xs font-extrabold uppercase disabled:opacity-40"
                >
                  Comprar por <span title={formatCoins(ladder.cost(LE_BANDIT_MATH_CONFIG.buyTreasureCostMultiplier))}>{formatCompactCoins(costTreasure)}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FREE SPINS INTRO OVERLAY */}
      {bonusIntro && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04060c]/80 p-4 backdrop-blur-md"
          onClick={bonusIntro.resolveStart}
        >
          <div className="glass-panel max-w-md rounded-3xl border-[#E5B84B]/60 p-7 text-center shadow-[0_0_70px_rgba(229,184,75,0.3)]">
            <Sparkles className="mx-auto h-9 w-9 text-[#FFE484]" />
            <div className="mt-2 text-xs font-bold uppercase tracking-widest text-[#E5B84B]">
              {LE_BANDIT_BONUS_MODES[bonusIntro.mode].scatters} Scatters Polaroid FS
            </div>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              {LE_BANDIT_BONUS_MODES[bonusIntro.mode].title}
            </h2>
            <div className="mt-3 inline-block rounded-full border border-[#E5B84B]/50 bg-[#E5B84B]/15 px-4 py-1 text-sm font-black text-[#FFE484]">
              {bonusIntro.spins} RODADAS GRÁTIS
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">
              {LE_BANDIT_BONUS_MODES[bonusIntro.mode].description}
            </p>
            <button
              type="button"
              onClick={bonusIntro.resolveStart}
              className="btn-vip-gold mt-5 inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-black uppercase tracking-wider"
            >
              <Play className="h-4 w-4 fill-current" />
              Começar
            </button>
          </div>
        </div>
      )}

      {/* FREE SPINS SUMMARY THEMATIC OVERLAY */}
      {fsSummary && (
        <WinCelebrationModal
          gameId="le-bandit"
          kind="bonus_summary"
          amount={fsSummary.totalWin}
          multiplier={baseBet > 0 ? fsSummary.totalWin / baseBet : 0}
          badgeOverride={LE_BANDIT_BONUS_MODES[fsSummary.mode].title}
          titleOverride="GANHO TOTAL DO BÓNUS"
          metaLine={`${fsSummary.spinsPlayed} rodadas grátis jogadas`}
          emblemSrc={LE_BANDIT_REVEAL_URLS.pot}
          emblemAlt="Pote de Ouro"
          ctaLabel="Continuar"
          turbo={turbo}
          onClose={fsSummary.resolveClose}
        />
      )}

      {/* BIG / MEGA / SUPER / LEGENDARY WIN THEMATIC OVERLAY */}
      {celebration && (
        <WinCelebrationModal
          gameId="le-bandit"
          kind="celebration"
          amount={celebration.targetAmount}
          multiplier={celebration.multiplier}
          isMaxWin={celebration.isMaxWin}
          emblemSrc={LE_BANDIT_REVEAL_URLS.pot}
          emblemAlt="Le Bandit"
          turbo={turbo}
          onClose={celebration.resolveWait}
        />
      )}

      {/* PAYTABLE & RULES MODAL */}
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
                  Le Bandit — Regras, Quadrados de Ouro & Pagamentos
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="rounded-lg p-1 text-[#8B95A5] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto p-5 text-xs text-[#CBD5E1]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">6×5 Cluster Pays + Super Cascade</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Ganha com 5+ símbolos iguais ligados na horizontal/vertical. Todos os símbolos
                    desse tipo na grelha desaparecem e deixam Quadrados de Ouro atrás do cluster!
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">Arco-Íris, Trevos & Potes de Ouro</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    O Arco-Íris revela Euros virtuais (Bronze 0,2×–4× no jogo base, 1×–4× nas Rodadas Grátis e Rainbow FeatureSpins;
                    Prata 5×–20×, Ouro 25×–500×). Os Trevos multiplicam primeiro; os Potes recolhem
                    sucessivamente e só depois reativam os restantes Quadrados.
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060913]/80 p-3">
                  <div className="font-bold text-[#FFE484]">3 Modos de Free Spins • Max 10.000×</div>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    3 FS = Luck of the Bandit (8 FS) · 4 FS = All That Glitters Is Gold (12 FS,
                    Ouro permanente) · 5 FS = Treasure at the End of the Rainbow (12 FS, Arco-Íris
                    em todas as rodadas, sem Bronze). Com 3 ou 4 Scatters sai pelo menos um Arco-Íris por bónus. RTP-alvo: {LE_BANDIT_MATH_CONFIG.targetRtp.toFixed(2)}%.
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#E5B84B]">
                  Símbolos Especiais & Revelações
                </h3>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {(
                    [
                      ['WANTED WILD', LE_BANDIT_SPRITE_URLS.wild],
                      ['Polaroid FS', LE_BANDIT_SPRITE_URLS.scatter],
                      ['Arco-Íris', LE_BANDIT_SPRITE_URLS.rainbow],
                      ['Bronze 0,2–4× / FS e Rainbow 1–4×', LE_BANDIT_REVEAL_URLS.coin_bronze],
                      ['Prata 5-20×', LE_BANDIT_REVEAL_URLS.coin_silver],
                      ['Ouro 25-500×', LE_BANDIT_REVEAL_URLS.coin_gold],
                      ['Trevo 2-10×', LE_BANDIT_REVEAL_URLS.clover],
                      ['Pote de Ouro', LE_BANDIT_REVEAL_URLS.pot],
                    ] as const
                  ).map(([lbl, src]) => (
                    <div
                      key={lbl}
                      className="rounded-xl border border-white/[0.08] bg-[#060913]/80 p-2 text-center"
                    >
                      <img src={src} alt={lbl} className="mx-auto h-10 w-10 object-contain" />
                      <div className="mt-1 text-[10px] font-bold text-white">{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#E5B84B]">
                  Tabela de Pagamentos Cluster Pays (Aposta <span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span>)
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {PAYTABLE_ORDER.map((id) => {
                    const def = LE_BANDIT_SYMBOLS[id];
                    return (
                      <div
                        key={id}
                        className="rounded-xl border border-white/[0.08] bg-[#060913]/80 p-2.5 text-center"
                      >
                        <img
                          src={LE_BANDIT_SPRITE_URLS[id]}
                          alt={def.name}
                          className="mx-auto h-11 w-11 object-contain"
                        />
                        <div className="mt-1 text-[11px] font-bold text-white">{def.shortLabel}</div>
                        <div className="tabular mt-1 space-y-0.5 text-[10px] text-[#94A3B8]">
                          <div>5+: {formatCompactCoins(def.payouts[5] * baseBet)}</div>
                          <div>9–10: {formatCompactCoins(def.payouts[9] * baseBet)}</div>
                          <div className="font-bold text-[#FFE484]">
                            13+: {formatCompactCoins(def.payouts[13] * baseBet)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MISSIONS SLIDE-OVER DRAWER */}
      {showMissionsDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#03050C]/75 backdrop-blur-sm"
          onClick={() => setShowMissionsDrawer(false)}
        >
          <div
            className="glass-panel flex h-full w-full max-w-sm flex-col overflow-hidden rounded-l-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[#10B981]" />
                <h2 className="text-sm font-bold text-white">Missões</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionsDrawer(false)}
                className="rounded-lg p-1 text-[#8B95A5] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">

              {missions.map((m) => {
                const done = m.progress >= m.target;
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                return (
                  <div
                    key={m.uid}
                    className="rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">{m.title}</div>
                        <div className="mt-0.5 text-[11px] text-[#94A3B8]">{m.description}</div>
                      </div>
                      <span className="tabular shrink-0 text-[11px] font-bold text-[#E5B84B]">
                        {formatMissionProgress(m)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-[#10B981]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {done && !m.claimed && (
                      <button
                        disabled={tournament}
                        type="button"
                        onClick={() => {
                          audioManager.play('click');
                          claimMission(m.uid);
                        }}
                        className="btn-primary-emerald mt-2 w-full rounded-lg py-1.5 text-[11px] font-bold"
                      >
                        Resgatar +{formatCompactCoins(missionReward(m, useProgressionStore.getState()).coins)}
                      </button>
                    )}
                  </div>
                );
              })}

              {completedMissionsCount === missions.length && !dailyChestClaimed && (
                <button
                  disabled={tournament}
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    claimDailyChest();
                  }}
                  className="btn-vip-gold w-full rounded-xl py-2.5 text-xs font-extrabold"
                >
                  Abrir Cofre Diário!
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
