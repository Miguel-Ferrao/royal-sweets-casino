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
  Swords,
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
import { ZVH_SPRITE_URLS } from './assets';
import { ZVH_FREE_SPINS_COUNT, ZVH_MAX_WIN_MULT } from './config/mathConfig';
import {
  GOD_MODE_CONFIG,
  ZVH_PAYTABLE_ORDER,
  ZVH_SYMBOLS,
  type GodMode,
} from './config/symbols';
import {
  zeusVsHadesEngine,
  type StickyExpandingWild,
} from './engine/ZeusVsHadesEngine';
import { PixiStage } from './renderer/PixiStage';
import { roundCoinAmount } from '../../core/roundCoins.ts';

interface ZeusVsHadesViewProps extends SlotViewProps {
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
  mode: GodMode;
  isSuper: boolean;
  spins: number;
  resolveStart: () => void;
}

interface FreeSpinsSummaryState {
  mode: GodMode;
  isSuper: boolean;
  spinsPlayed: number;
  totalWin: number;
  resolveClose: () => void;
}

export function ZeusVsHadesView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: ZeusVsHadesViewProps) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const diamonds = useWalletStore((s) => s.diamonds);

  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const missionToast = useProgressionStore((s) => s.missionToast);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const dismissMissionToast = useProgressionStore((s) => s.dismissMissionToast);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const superVouchers = useProgressionStore(s => s.superVouchers);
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

  const [godMode, setGodMode] = useState<GodMode>(() =>
    round.recovery && 'rawGrid' in round.recovery.base ? round.recovery.base.mode : 'olympus'
  );
  const [betIndex, setBetIndex] = useState(3);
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
    '15 Linhas • Wilds Expansíveis até 100× • Olympus & Hades'
  );
  const [toastError, setToastError] = useState<string | null>(null);

  // Free Spins state
  const [inFreeSpins, setInFreeSpins] = useState(false);
  const [isSuperBonus, setIsSuperBonus] = useState(false);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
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
  const modeRef = useRef<GodMode>(godMode);
  const mountedRef = useRef(true);
  const winCountTweenRef = useRef<gsap.core.Tween | null>(null);

  turboRef.current = turbo;
  modeRef.current = godMode;

  const modeCfg = GOD_MODE_CONFIG[godMode];
  const ladder = useBetLadder(game, { round,
    betIndex,
    setBetIndex,
    idle: !isSpinning && autoSpinsLeft <= 0 && !inFreeSpins,
    stakeMultiplier: 1,
  });
  const betSteps = ladder.steps;
  const maxAllowedBetIndex = ladder.maxIndex;
  const safeBetIndex = Math.min(betIndex, betSteps.length - 1);
  const baseBet = round.fixedBet ?? betSteps[safeBetIndex] ?? 20;
  const fsBuyCost = Number(ladder.cost(modeCfg.freeSpinsBuyMultiplier));
  const superBuyCost = Number(ladder.cost(modeCfg.superFreeSpinsBuyMultiplier));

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

  // Strict single-channel slot BGM lifecycle: enter Olympus on mount, destroy on exit
  useEffect(() => {
    audioManager.enterSlotAudio('zeus-olympus');
    return () => {
      audioManager.leaveSlotAudio();
    };
  }, []);

  // Initialize PixiJS v8 Dual-Mode Stage
  useEffect(() => {
    mountedRef.current = true;
    const host = canvasHostRef.current;
    if (!host) return;

    const stage = new PixiStage(host);
    stageRef.current = stage;

    const idle = zeusVsHadesEngine.generateIdleGrid(modeRef.current);
    stage
      .init(idle, modeRef.current)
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

  const handleSwitchMode = useCallback(
    (nextMode: GodMode) => {
      if (nextMode === godMode || isSpinning || inFreeSpins) return;
      audioManager.play(nextMode === 'olympus' ? 'spot_charge' : 'gong', {
        rate: nextMode === 'olympus' ? 1.15 : 0.9,
        volumeScale: 0.72,
      });
      setGodMode(nextMode);
      stageRef.current?.setMode(nextMode);
      audioManager.switchBgmTrack(nextMode === 'olympus' ? 'zeus-olympus' : 'zeus-hades');
      setStatusBanner(
        nextMode === 'olympus'
          ? 'Modo OLYMPUS • Volatilidade Alta • Free Spins Frequentes'
          : 'Modo HADES • Volatilidade Muito Alta • Enorme Potencial'
      );
    },
    [godMode, isSpinning, inFreeSpins]
  );

  const animateWinCounter = useCallback((target: number) => {
    winCountTweenRef.current?.kill();
    if (target <= 0) {
      setDisplayWin(0);
      return;
    }
    const obj = { val: 0 };
    winCountTweenRef.current = gsap.to(obj, {
      val: target,
      duration: 0.55,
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
        stageRef.current?.triggerShake(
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

  const openBonusIntro = useCallback((mode: GodMode, isSuper: boolean, spins: number) => {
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
      const autoTimer = window.setTimeout(autoFinish, turboRef.current ? 1800 : 4200);
      setBonusIntro({ mode, isSuper, spins, resolveStart: finish });
    });
  }, []);

  const openFreeSpinsSummary = useCallback(
    (mode: GodMode, isSuper: boolean, spinsPlayed: number, totalWin: number) => {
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

        setFsSummary({ mode, isSuper, spinsPlayed, totalWin, resolveClose: close });
      });
    },
    []
  );

  const runFreeSpinsSession = useCallback(
    async (sessionMode: GodMode, sessionBet: number, superMode: boolean) => {
      if (!stageRef.current || !mountedRef.current) return;

      const totalSpins = ZVH_FREE_SPINS_COUNT;
      let remaining = totalSpins;
      let spinsPlayed = 0;
      let accumulatedWin = 0;
      let stickyWilds: Partial<Record<number, StickyExpandingWild>> = {};
      const maxCap = roundCoinAmount(sessionBet * ZVH_MAX_WIN_MULT);

      round.emit('BONUS_TRIGGERED', {
        gameId: game.id,
        isSuper: superMode,
        awardedSpins: totalSpins,
      });

      await new Promise((r) => window.setTimeout(r, turboRef.current ? 150 : 420));
      if (!mountedRef.current || !stageRef.current) return;

      if (!round.battleOption) await openBonusIntro(sessionMode, superMode, totalSpins);
      if (!mountedRef.current || !stageRef.current) return;

      setInFreeSpins(true);
      setIsSuperBonus(superMode);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotalWin(0);
      stageRef.current.setFreeSpinMode(true);
      stageRef.current.clearExpandedBanners();
      audioManager.switchBgmTrack(
        sessionMode === 'olympus' ? 'zeus-olympus-fs' : 'zeus-hades-fs'
      );

      await new Promise((r) => window.setTimeout(r, turboRef.current ? 150 : 380));

      ({ remaining, spinsPlayed, accumulatedWin, stickyWilds } = round.restore({ remaining, spinsPlayed, accumulatedWin, stickyWilds }));
      while (remaining > 0 && round.hasBoard && mountedRef.current && stageRef.current && accumulatedWin < maxCap) {
        const before = { remaining, spinsPlayed, accumulatedWin, stickyWilds };
        remaining -= 1;
        spinsPlayed += 1;
        setFreeSpinsLeft(remaining);

        const modeLabel = sessionMode === 'olympus' ? 'OLYMPUS' : 'HADES';
        setStatusBanner(
          `${superMode ? 'SUPER ' : ''}FREE SPINS ${modeLabel} • Rodada ${spinsPlayed}/${totalSpins}`
        );
        audioManager.play('spin_start', { volumeScale: 0.75 });

        const result = round.free(before, () => zeusVsHadesEngine.spin({
          baseBet: sessionBet,
          mode: sessionMode,
          isFreeSpin: true,
          stickyWilds,
          superSession: superMode,
          forceExpandingWild: superMode && spinsPlayed === 1,
        }));

        await stageRef.current.playSpin(result, turboRef.current, true, {
          onExpandingWildBattle: (col, mult, winner) => {
            const godWinner = winner === 'olympus' ? 'ZEUS' : 'HADES';
            setStatusBanner(
              `BATALHA NO ROLO ${col + 1}! ${godWinner} vence → ${mult}× STICKY WILD!`
            );
            round.emit('FEATURE_MILESTONE', { kind: 'zeus_exp_wild', multiplier: mult });
          },
          onPaylineWin: (win, lineCount) => {
            round.preview(win);
            setStatusBanner(
              `${lineCount} ${lineCount === 1 ? 'Linha' : 'Linhas'} • +${formatCompactCoins(win)}`
            );
            animateWinCounter(accumulatedWin + win);
          },
        });

        if (!mountedRef.current || !stageRef.current) break;

        // Lock all sticky Expanding Wilds for remaining Free Spins!
        stickyWilds = result.activeExpandingWilds;
        stageRef.current.syncStickyWilds(stickyWilds);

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
              label: `${superMode ? 'Super ' : ''}Free Spins ${modeLabel} (#${spinsPlayed})`,
            });
            round.emit('WIN_AWARDED', {
              gameId: game.id,
              bet: sessionBet,
              win: allowedCredit,
              multiplier: sessionBet > 0 ? allowedCredit / sessionBet : 0,
              mode: superMode ? 'super_bonus' : 'free_spins',
            });
            setFreeSpinsTotalWin(accumulatedWin);
            animateWinCounter(accumulatedWin);
          }

          if (accumulatedWin >= maxCap) {
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, ZVH_MAX_WIN_MULT, accumulatedWin, true);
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

        await new Promise((r) => window.setTimeout(r, turboRef.current ? 200 : 540));
      }

      if (mountedRef.current) {
        if (accumulatedWin > 0) {
          round.emit('BONUS_SESSION_COMPLETED', {
            gameId: game.id,
            bet: sessionBet,
            totalWin: accumulatedWin,
            multiplier: sessionBet > 0 ? accumulatedWin / sessionBet : 0,
            isSuper: superMode,
          });
        }
        await new Promise((r) => window.setTimeout(r, turboRef.current ? 220 : 620));
        if (!mountedRef.current) return;
        audioManager.switchBgmTrack(
          sessionMode === 'olympus' ? 'zeus-olympus' : 'zeus-hades'
        );
        stageRef.current?.setFreeSpinMode(false);
        stageRef.current?.clearExpandedBanners();
        setInFreeSpins(false);
        setIsSuperBonus(false);
        setFreeSpinsLeft(0);
        if (accumulatedWin < maxCap) {
          if (!round.battleOption) await openFreeSpinsSummary(sessionMode, superMode, spinsPlayed, accumulatedWin);
        }
        setStatusBanner('15 Linhas • Wilds Expansíveis até 100× • Olympus & Hades');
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
    ]
  );

  const executeBaseSpin = useCallback(
    async (opts?: {
      buyBonus?: 'normal' | 'super';
      costOverride?: number;
      costFactor?: number;
      debitLabel?: string;
      useVoucher?: boolean;
    }) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && opts) return;
      const activeMode = modeRef.current;
      audioManager.unlockAndStartMusic(
        activeMode === 'olympus' ? 'zeus-olympus' : 'zeus-hades'
      );

      const stakeToDebit = opts?.costOverride ?? baseBet;
      const isBuy = Boolean(opts?.buyBonus);

      if (opts?.useVoucher) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher(opts.buyBonus === 'super');
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: opts?.costFactor ?? 1,
          amount: stakeToDebit,
          gameId: game.id,
          gameTitle: game.title,
          isBonusBuy: isBuy,
          label: opts?.debitLabel ?? `Rodada ${activeMode === 'olympus' ? 'Olympus' : 'Hades'}`,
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
          ? 'VOUCHER VIP GRÁTIS • A invocar 3 Templos BONUS...'
          : opts?.buyBonus === 'super'
            ? 'SUPER FREE SPINS • A invocar 3 Templos BONUS...'
            : opts?.buyBonus === 'normal'
              ? 'COMPRA DE BÓNUS • A invocar 3 Templos BONUS...'
              : activeMode === 'olympus'
                ? 'OLYMPUS • A rodar os rolos...'
                : 'HADES • A rodar os rolos...'
      );

      audioManager.play('spin_start');
      round.emit('SPIN_PLACED', {
        gameId: game.id,
        bet: opts?.useVoucher ? 0 : stakeToDebit,
        isFreeSpin: false,
        isBonusBuy: isBuy,
      });

      try {
        const result = round.base(() => zeusVsHadesEngine.spin({
          baseBet,
          mode: activeMode,
          forceScatters: isBuy,
        }));

        await stageRef.current.playSpin(result, turboRef.current, false, {
          onExpandingWildBattle: (col, mult, winner) => {
            const godWinner = winner === 'olympus' ? 'ZEUS' : 'HADES';
            setStatusBanner(
              `BATALHA NO ROLO ${col + 1}! ${godWinner} vence → Multiplicador ${mult}×!`
            );
            round.emit('FEATURE_MILESTONE', { kind: 'zeus_exp_wild', multiplier: mult });
          },
          onPaylineWin: (win, lineCount) => {
            round.preview(win);
            setStatusBanner(
              `${lineCount} ${lineCount === 1 ? 'Linha Vencedora' : 'Linhas Vencedoras'} • ${formatCompactCoins(win)}`
            );
            animateWinCounter(win);
          },
          onAnticipationChange: (act) => {
            setAnticipationActive(act);
            if (act) setStatusBanner('2 TEMPLOS BONUS • A aguardar o Rolo 5!');
          },
        });

        if (!mountedRef.current) return;

        const coinBoost = tournament ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
        const finalWin =
          result.totalWin > 0 ? roundCoinAmount(result.totalWin * coinBoost) : 0;

        if (finalWin > 0) {
          round.creditWin({
            amount: finalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              result.newExpandingWilds.length > 0
                ? 'Wild Expansível Zeus vs Hades'
                : 'Prémio 15 Linhas',
          });
          round.emit('WIN_AWARDED', {
            gameId: game.id,
            bet: baseBet,
            win: finalWin,
            multiplier: baseBet > 0 ? finalWin / baseBet : 0,
          });
          animateWinCounter(finalWin);

          if (finalWin >= baseBet * ZVH_MAX_WIN_MULT) {
            setAutoSpinsLeft(0);
            await winCountTweenRef.current?.then();
            if (!mountedRef.current) return;
            await showMaxWin(game.title, ZVH_MAX_WIN_MULT, finalWin, false);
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

        if (result.triggeredFreeSpins) {
          stopTurboOnAutoBonus(autoRoundRef.current, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
          setAutoSpinsLeft(0);
          await runFreeSpinsSession(activeMode, baseBet, round.battleOption?.endsWith('-super') ?? opts?.buyBonus === 'super');
        } else {
          setStatusBanner(
            finalWin > 0
              ? `Ganho ${formatCompactCoins(finalWin)} (${(finalWin / baseBet).toFixed(1)}×)`
              : '15 Linhas • Wilds Expansíveis até 100× • Olympus & Hades'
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
    const t = window.setTimeout(() => {
      setAutoSpinsLeft((n) => consumeAutoSpin(n));
      void executeBaseSpin();
    }, turbo ? 240 : 620);
    return () => window.clearTimeout(t);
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
    const onKey = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        showBuyModal ||
        showInfoModal ||
        showMissionsDrawer ||
        Boolean(bonusIntro) ||
        Boolean(celebration) ||
        Boolean(fsSummary)
      ) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      if (!isSpinning && !inFreeSpins) {
        void executeBaseSpin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    executeBaseSpin,
    isSpinning,
    inFreeSpins,
    showBuyModal,
    showInfoModal,
    showMissionsDrawer,
    bonusIntro,
    celebration,
    fsSummary,
  ]);

  const handleExitToLobby = () => {
    setAutoSpinsLeft(0);
    audioManager.leaveSlotAudio();
    onExitToLobby();
  };

  const handleBetStep = (delta: number) => {
    if (isSpinning || inFreeSpins) return;
    audioManager.play('click');
    const nextIdx = safeBetIndex + delta;
    if (nextIdx > maxAllowedBetIndex && nextIdx < betSteps.length) {
      showTempToast(`Saldo insuficiente para apostar ${formatCompactCoins(betSteps[Math.min(betSteps.length - 1, safeBetIndex + delta)] ?? 0)}.`);
      return;
    }
    setBetIndex(Math.max(0, Math.min(maxAllowedBetIndex, nextIdx)));
  };

  const handleBuyBonus = (kind: 'normal' | 'super') => {
    const mult =
      kind === 'super'
        ? modeCfg.superFreeSpinsBuyMultiplier
        : modeCfg.freeSpinsBuyMultiplier;
    const cost = kind === 'super' ? superBuyCost : fsBuyCost;
    const label =
      kind === 'super'
        ? `Super Free Spins ${modeCfg.label} (${mult}×)`
        : `Free Spins ${modeCfg.label} (${mult}×)`;
    void executeBaseSpin({ buyBonus: kind, costOverride: cost, costFactor: mult, debitLabel: label });
  };

  const refillStatus = walletService.getRefillStatus(nowTick);
  const completedMissionsCount = missions.filter((m) => m.completed).length;
  const unclaimedMissionsCount = missions.filter((m) => m.completed && !m.claimed).length;
  const allMissionsClaimed = missions.length === 3 && missions.every((m) => m.claimed);
  const missionsReadyBadge =
    unclaimedMissionsCount + (allMissionsClaimed && !dailyChestClaimed ? 1 : 0);

  const xpBoostRem = Math.max(0, (activeBoosters.xp_2x ?? 0) - nowTick);
  const coinBoostRem = Math.max(0, (activeBoosters.coins_50 ?? 0) - nowTick);

  const isOlympus = godMode === 'olympus';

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
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#060913] text-white select-none">
      {/* FULL-SCREEN WEBGL PIXIJS STAGE */}
      <div
        ref={canvasHostRef}
        className="absolute inset-0 z-0 h-full w-full overflow-hidden"
      />

      {/* MOBILE LANDSCAPE FLOATING COMPACT TOP-LEFT PILL */}
      {isMobileLandscape && (
        <div className="pointer-events-auto absolute left-2 top-2 z-30 flex items-center gap-1 rounded-xl border border-white/[0.12] bg-[#0B0E14]/78 px-1.5 py-1 backdrop-blur-md">
          <button
            id="zvh-back-lobby-btn"
            type="button"
            disabled={isSpinning || inFreeSpins}
            onClick={handleExitToLobby}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-40"
            aria-label="Lobby"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-1 text-[10px] font-bold tracking-tight text-white">
            Z<span className="text-[#38BDF8]">v</span>
            <span className="text-[#F97316]">H</span>
          </span>
          <button
            id="zvh-info-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowInfoModal(true);
            }}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg"
            aria-label="Info"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          <button
            id="zvh-audio-mute-btn"
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg"
            aria-label="Som"
          >
            {audioSettings.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#8B95A5]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
            )}
          </button>
        </div>
      )}

      {/* FOREGROUND HUD & INTERACTIVE OVERLAYS */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col">
        {/* TOP VIP SLOT HEADER (Desktop & Mobile Portrait) */}
        {!isMobileLandscape && (
          <div ref={topChromeRef} className="pointer-events-auto z-30 shrink-0">
            <header className="flex h-12 items-center justify-between gap-1.5 border-b border-white/[0.10] bg-[#0B101D]/82 px-2.5 backdrop-blur-md sm:h-13 sm:gap-2 sm:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  id="zvh-back-lobby-btn"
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
                    ZEUS VS HADES{' '}
                    <span className="ml-1 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B] ring-1 ring-[#E5B84B]/30">
                      GODS OF WAR
                    </span>
                  </h1>
                </div>
              </div>

              {/* Center Live Status / Free Spins Pill (Desktop) */}
              <div className="hidden items-center gap-2 md:flex">
                {inFreeSpins ? (
                  <div
                    className={`tabular flex items-center gap-3 rounded-lg border px-3.5 py-1 text-xs font-semibold text-white ${
                      isOlympus
                        ? 'border-sky-400/50 bg-[#0B1B36]/90'
                        : 'border-orange-500/50 bg-[#2A0E0C]/90'
                    }`}
                  >
                    <span className={isOlympus ? 'text-sky-300' : 'text-orange-400'}>
                      {isSuperBonus ? 'SUPER FREE SPINS' : 'FREE SPINS'} • {modeCfg.label}
                    </span>
                    <span className="font-bold">
                      {freeSpinsLeft}/{ZVH_FREE_SPINS_COUNT}
                    </span>
                    <span className="h-3 w-px bg-white/[0.15]" />
                    <span className="text-[#8B95A5]">
                      Ganho:{' '}
                      <strong className="text-[#10B981]">
                        {formatCompactCoins(freeSpinsTotalWin)}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div
                    className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
                      anticipationActive
                        ? isOlympus
                          ? 'animate-pulse border-sky-400/60 bg-sky-500/20 text-sky-200'
                          : 'animate-pulse border-orange-400/60 bg-orange-500/20 text-orange-200'
                        : 'border-white/[0.08] bg-[#0B0E14]/55 text-[#CBD5E1]'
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
                  <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>{diamonds}</span>
                </div>

                <button
                  id="zvh-missions-btn"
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
                  id="zvh-info-btn"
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
                  id="zvh-audio-mute-btn"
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
                  id="zvh-refill-btn"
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

            {/* Mobile Free Spins / Anticipation Strip */}
            {(inFreeSpins || anticipationActive) && (
              <div className="tabular flex items-center justify-center gap-3 border-b border-[#E5B84B]/25 bg-[#0B101D]/85 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md md:hidden">
                {inFreeSpins ? (
                  <>
                    <span className={isOlympus ? 'text-sky-300' : 'text-orange-400'}>
                      {isSuperBonus ? 'SUPER FS' : 'FREE SPINS'} ({modeCfg.label}):{' '}
                      <strong className="text-white">
                        {freeSpinsLeft}/{ZVH_FREE_SPINS_COUNT}
                      </strong>
                    </span>
                    <span className="h-3 w-px bg-white/[0.15]" />
                    <span className="text-[#10B981]">{formatCompactCoins(freeSpinsTotalWin)}</span>
                  </>
                ) : (
                  <span className="animate-pulse text-[#E5B84B]">{statusBanner}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* MIDDLE OVERLAY LAYER */}
        <div className="pointer-events-none relative flex min-h-0 flex-1 overflow-hidden">
          {!stageReady && !stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#060913]/92 backdrop-blur-sm">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/[0.1] border-t-[#38BDF8]" />
              <p className="mt-3 text-xs font-medium text-[#8B95A5]">
                A invocar Zeus vs Hades – Gods of War (WebGL 5×5)...
              </p>
            </div>
          )}

          {stageError && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#060913]/95 p-6 text-center">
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

          {/* LEFT SIDE PANEL (Desktop xl+): OLYMPUS / HADES TOGGLE + BONUS BUY (75x/150x & 300x) + INFO */}
          {!isMobileLandscape && (
            <aside className="pointer-events-none absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2.5 xl:flex">
              {/* OLYMPUS ⇄ HADES LIVE MODE SELECTOR */}
              <div
                className={`pointer-events-auto w-46 rounded-2xl border p-2.5 backdrop-blur-md transition ${
                  isOlympus
                    ? 'border-sky-400/50 bg-[#0B162C]/92 shadow-[0_0_24px_rgba(56,189,248,0.22)]'
                    : 'border-orange-500/50 bg-[#220B0B]/92 shadow-[0_0_24px_rgba(249,115,22,0.25)]'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-300">
                  <span>Modo de Guerra</span>
                  <span className={isOlympus ? 'text-sky-300' : 'text-orange-400'}>
                    {isOlympus ? 'Alta' : 'Muito Alta'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#070B14] p-1 ring-1 ring-white/[0.08]">
                  <button
                    id="zvh-mode-olympus"
                    type="button"
                    disabled={isSpinning || inFreeSpins}
                    onClick={() => handleSwitchMode('olympus')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-extrabold tracking-wide transition disabled:opacity-55 ${
                      isOlympus
                        ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_0_12px_rgba(56,189,248,0.65)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    OLYMPUS
                  </button>
                  <button
                    id="zvh-mode-hades"
                    type="button"
                    disabled={isSpinning || inFreeSpins}
                    onClick={() => handleSwitchMode('hades')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-extrabold tracking-wide transition disabled:opacity-55 ${
                      !isOlympus
                        ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-[0_0_12px_rgba(249,115,22,0.65)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Flame className="h-3 w-3" />
                    HADES
                  </button>
                </div>
              </div>

              {/* BONUS BUY CARDS (hidden during Free Spins; NO Ante Bet per official spec!) */}
              {!inFreeSpins && (
                <>
                  <button
                    id="zvh-btn-buy-fs"
                    type="button"
                    disabled={tournament || isSpinning}
                    onClick={() => {
                      audioManager.play('click');
                      setShowBuyModal(true);
                    }}
                    className="pointer-events-auto w-46 rounded-xl border border-[#E5B84B]/45 bg-[#121827]/94 p-3 text-left shadow-lg backdrop-blur-md transition hover:border-[#E5B84B]/80 hover:bg-[#192238] disabled:opacity-45"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#E5B84B]">
                      <span>Comprar Bónus</span>
                      <span>{modeCfg.freeSpinsBuyMultiplier}×</span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-white">
                      10 Free Spins ({modeCfg.label})
                    </div>
                    <div className="tabular mt-2 rounded-lg bg-[#E5B84B] px-2.5 py-1.5 text-center text-sm font-extrabold text-[#0B0E14]">
                      <span title={formatCoins(ladder.cost(modeCfg.freeSpinsBuyMultiplier))}>{formatCompactCoins(fsBuyCost)}</span>
                    </div>
                  </button>

                  <button
                    id="zvh-btn-buy-super"
                    type="button"
                    disabled={tournament || isSpinning}
                    onClick={() => {
                      audioManager.play('click');
                      setShowBuyModal(true);
                    }}
                    className={`pointer-events-auto w-46 rounded-xl border p-3 text-left shadow-lg backdrop-blur-md transition disabled:opacity-45 ${
                      isOlympus
                        ? 'border-sky-400/45 bg-[#0E1B33]/94 hover:border-sky-300/80'
                        : 'border-orange-500/45 bg-[#241010]/94 hover:border-orange-400/80'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      <span className="flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        Super Bónus
                      </span>
                      <span>300×</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-bold text-white">
                      Wild Garantido na 1.ª FS
                    </div>
                    <div className="tabular mt-2 rounded-lg bg-[#080C15] px-2.5 py-1.5 text-center text-sm font-bold text-amber-300 ring-1 ring-amber-400/30">
                      <span title={formatCoins(ladder.cost(modeCfg.superFreeSpinsBuyMultiplier))}>{formatCompactCoins(superBuyCost)}</span>
                    </div>
                  </button>
                </>
              )}

              {/* EXPANDING WILDS INFO BADGE (matches reference image) */}
              <div className="pointer-events-auto w-46 rounded-xl border border-white/[0.09] bg-[#0D1322]/88 p-2.5 backdrop-blur-md">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  <Swords className="h-3.5 w-3.5 text-[#E5B84B]" />
                  <span>Wilds Expansíveis</span>
                </div>
                <p className="mt-1 text-[10.5px] leading-relaxed text-[#94A3B8]">
                  Multiplicadores de <strong className="text-white">2× a 100×</strong> com Zeus &amp;
                  Hades em confronto! Sticky nas Free Spins.
                </p>
              </div>
            </aside>
          )}

          {/* FLOATING MISSION COMPLETE TOAST */}
          {missionToast && !showMissionsDrawer && (
            <div className="pointer-events-auto absolute right-3 top-3 z-30 flex max-w-[300px] items-center gap-2.5 rounded-xl border border-[#10B981]/35 bg-[#111622]/96 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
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
                className="text-[#8B95A5] hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* MISSIONS DRAWER */}
          {showMissionsDrawer && (
            <div className="pointer-events-auto absolute right-3 top-3 z-30 w-76 rounded-2xl border border-white/[0.10] bg-[#0E1320]/96 p-3.5 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Target className="h-4 w-4 text-[#E5B84B]" />
                  <span>Missões Diárias</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMissionsDrawer(false)}
                  className="text-[#8B95A5] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2.5 space-y-2">
                {missions.map((m) => {
                  const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                  return (
                    <div
                      key={m.uid}
                      className="rounded-xl border border-white/[0.07] bg-[#161C2C]/85 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-white">{m.title}</span>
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
                          <span className="text-[10px] font-semibold text-[#10B981]">Feito</span>
                        ) : (
                          <span className="tabular text-[10px] font-semibold text-[#E5B84B]">
                            +{formatCompactCoins(missionReward(m, useProgressionStore.getState()).coins)}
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

          {/* TOAST ERROR / LEVEL BET CAP NOTICE */}
          {toastError && (
            <div className="absolute bottom-12 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-white/[0.12] bg-[#161C2C]/96 px-4 py-2 text-center text-xs font-semibold text-white shadow-xl">
              {toastError}
            </div>
          )}
        </div>

        {/* BOTTOM VIP GLASSMORPHISM CONTROL DOCK (Desktop & Mobile Portrait) */}
        {!isMobileLandscape && (
          <div
            ref={bottomChromeRef}
            className="pointer-events-auto z-30 shrink-0 border-t border-white/[0.12] bg-gradient-to-t from-[#080B12]/95 via-[#0E1422]/84 to-[#0E1422]/55 backdrop-blur-md"
          >
            {/* Mobile / Tablet Compact Mode Toggle + Bonus Buy Strip (< xl) */}
            {!inFreeSpins && (
              <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] px-2.5 py-1.5 xl:hidden">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#090D16] p-0.5 ring-1 ring-white/[0.08]">
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleSwitchMode('olympus')}
                    className={`rounded-md py-1 text-[10px] font-extrabold transition ${
                      isOlympus
                        ? 'bg-sky-500 text-white shadow-[0_0_8px_rgba(56,189,248,0.6)]'
                        : 'text-slate-400'
                    }`}
                  >
                    OLYMPUS
                  </button>
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleSwitchMode('hades')}
                    className={`rounded-md py-1 text-[10px] font-extrabold transition ${
                      !isOlympus
                        ? 'bg-orange-500 text-white shadow-[0_0_8px_rgba(249,115,22,0.6)]'
                        : 'text-slate-400'
                    }`}
                  >
                    HADES
                  </button>
                </div>

                <button
                  id="zvh-btn-buy-mobile"
                  type="button"
                  disabled={tournament || isSpinning}
                  onClick={() => {
                    audioManager.play('click');
                    setShowBuyModal(true);
                  }}
                  className="flex items-center justify-between rounded-lg border border-[#E5B84B]/45 bg-[#161C2C]/80 px-2.5 py-1 text-left transition disabled:opacity-45"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#E5B84B]">
                    Bónus ({modeCfg.freeSpinsBuyMultiplier}×)
                  </span>
                  <span className="tabular text-xs font-bold text-white">
                    {formatCompactCoins(fsBuyCost)}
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
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.10] bg-[#161C2C]/72 px-2.5 py-1.5">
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
                      Ganho
                    </div>
                    <div
                      className={`tabular truncate whitespace-nowrap text-xs font-bold sm:text-sm ${
                        displayWin > 0 ? 'text-[#10B981]' : 'text-white/75'
                      }`}
                      title={hudWinCompact.full}
                    >
                      <span className="hud-money">{hudWinCompact.display}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                      onClick={() => handleBetStep(-1)}
                      className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <div className="tabular min-w-[54px] text-center text-xs font-bold text-white">
                      <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
                    </div>
                    <button
                      type="button"
                      disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex}
                      onClick={() => handleBetStep(1)}
                      className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                    >
                      {safeBetIndex >= maxAllowedBetIndex &&
                      safeBetIndex < betSteps.length - 1 ? (
                        <Lock className="h-3 w-3 text-[#E5B84B]" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                    </button>
                    {maxBetControl}
                  </div>
                </div>

                <div className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      setTurbo((t) => !t);
                    }}
                    className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold transition ${
                      turbo
                        ? 'border-[#E5B84B]/55 bg-[#E5B84B]/18 text-[#E5B84B]'
                        : 'btn-ghost-dark'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Turbo</span>
                  </button>

                  {autoSpinsLeft > 0 ? (
                    <button
                      type="button"
                      onClick={() => setAutoSpinsLeft(0)}
                      className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl border border-rose-500/45 bg-rose-500/20 px-3 text-xs font-bold text-rose-200"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span className="tabular">{formatAutoSpinBadge(autoSpinsLeft)}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isSpinning || inFreeSpins}
                      onClick={() => setShowAutoMenu((v) => !v)}
                      className="btn-ghost-dark flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>Auto</span>
                    </button>
                  )}

                  {showAutoMenu && (
                    <div className="absolute bottom-12 left-16 z-40 w-44 rounded-xl border border-white/[0.12] bg-[#0F1524]/98 p-2 shadow-2xl backdrop-blur-xl">
                      <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                        Rodadas Automáticas
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AUTO_SPIN_OPTIONS.map((n) => (
                          <button
                            key={String(n)}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              setShowAutoMenu(false);
                              setAutoSpinsLeft(n);
                            }}
                            className={`tabular rounded-lg border border-white/[0.08] bg-[#161C2C] py-1.5 text-xs font-bold text-white hover:border-[#10B981]/50 hover:text-[#10B981] ${isAutoSpinInfinite(n) ? 'col-span-2' : ''}`}
                          >
                            {isAutoSpinInfinite(n) ? '∞ Infinitas' : n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    id="zvh-spin-btn-mobile"
                    type="button"
                    disabled={isSpinning || inFreeSpins || !stageReady}
                    onClick={() => void executeBaseSpin()}
                    className="btn-primary-emerald flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-extrabold tracking-wide disabled:opacity-50"
                  >
                    <RotateCw className={`h-4 w-4 shrink-0 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span className="truncate">{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
                  </button>
                </div>
              </div>
                ) : (
              /* DESKTOP & TABLET LANDSCAPE SINGLE-ROW CONSOLE */
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-5 lg:gap-6">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                      Saldo <span className="virtual-tag">FUN</span>
                    </div>
                    <div
                      className="tabular truncate whitespace-nowrap text-base font-bold text-white"
                      title={hudBalDesktop.full}
                    >
                      <span className="hud-money">{hudBalDesktop.display}</span>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                      Aposta
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                        onClick={() => handleBetStep(-1)}
                        className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-35"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="tabular min-w-[74px] text-center text-sm font-bold text-white">
                        <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
                      </span>
                      <button
                        type="button"
                        disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex
                        }
                        onClick={() => handleBetStep(1)}
                        className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-35"
                      >
                        {safeBetIndex >= maxAllowedBetIndex &&
                        safeBetIndex < betSteps.length - 1 ? (
                          <Lock className="h-3.5 w-3.5 text-[#E5B84B]" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {maxBetControl}
                    </div>
                  </div>
                </div>

                <div className="min-w-0 text-center">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Ganho
                  </div>
                  <div
                    className={`tabular truncate whitespace-nowrap text-lg font-extrabold ${
                      displayWin > 0 ? 'text-[#10B981]' : 'text-white/75'
                    }`}
                    title={hudWinDesktop.full}
                  >
                    <span className="hud-money">{hudWinDesktop.display}</span>
                  </div>
                </div>

                <div className="relative flex shrink-0 items-center gap-2">
                  <button
                    id="zvh-turbo-btn"
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      setTurbo((t) => !t);
                    }}
                    className={`flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition ${
                      turbo
                        ? 'border-[#E5B84B]/55 bg-[#E5B84B]/18 text-[#E5B84B]'
                        : 'btn-ghost-dark'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Turbo</span>
                  </button>

                  {autoSpinsLeft > 0 ? (
                    <button
                      type="button"
                      onClick={() => setAutoSpinsLeft(0)}
                      className="flex h-10 items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/20 px-3.5 text-xs font-bold text-rose-200"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span className="tabular">Parar ({formatAutoSpinBadge(autoSpinsLeft)})</span>
                    </button>
                  ) : (
                    <button
                      id="zvh-auto-btn"
                      type="button"
                      disabled={isSpinning || inFreeSpins}
                      onClick={() => setShowAutoMenu((v) => !v)}
                      className="btn-ghost-dark flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-40"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>Auto</span>
                    </button>
                  )}

                  {showAutoMenu && (
                    <div className="absolute bottom-13 right-28 z-40 w-44 rounded-xl border border-white/[0.12] bg-[#0F1524]/98 p-2 shadow-2xl backdrop-blur-xl">
                      <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                        Rodadas Automáticas
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AUTO_SPIN_OPTIONS.map((n) => (
                          <button
                            key={String(n)}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              setShowAutoMenu(false);
                              setAutoSpinsLeft(n);
                            }}
                            className={`tabular rounded-lg border border-white/[0.08] bg-[#161C2C] py-1.5 text-xs font-bold text-white hover:border-[#10B981]/50 hover:text-[#10B981] ${isAutoSpinInfinite(n) ? 'col-span-2' : ''}`}
                          >
                            {isAutoSpinInfinite(n) ? '∞ Infinitas' : n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    id="zvh-spin-btn"
                    type="button"
                    disabled={isSpinning || inFreeSpins || !stageReady}
                    onClick={() => void executeBaseSpin()}
                    className="btn-primary-emerald flex h-11 min-w-[132px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold tracking-wide disabled:opacity-50"
                  >
                    <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span>{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
                  </button>
                </div>
              </div>
                );
              })()}
            </footer>
          </div>
        )}
      </div>

      {/* MOBILE LANDSCAPE RIGHT-SIDE DOCK */}
      {isMobileLandscape && (
        <aside
          ref={rightDockRef}
          className="pointer-events-auto absolute bottom-0 right-0 top-0 z-30 flex w-[166px] flex-col justify-between border-l border-white/[0.12] bg-[#0B101D]/86 px-2.5 py-2 backdrop-blur-md"
        >
          <div className="space-y-1.5">
            <div className="rounded-lg border border-white/[0.08] bg-[#141B2D]/85 px-2 py-1">
              <div className="flex items-center justify-between text-[9px] text-[#8B95A5]">
                <span>SALDO</span>
                <span className="tabular font-bold text-white">{formatCompactCoins(balance)}</span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[9px] text-[#8B95A5]">
                <span>GANHO</span>
                <span className="tabular font-bold text-[#10B981]">{formatCompactCoins(displayWin)}</span>
              </div>
            </div>

            {!inFreeSpins && (
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#080C15] p-0.5 ring-1 ring-white/[0.08]">
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => handleSwitchMode('olympus')}
                  className={`rounded-md py-1 text-[9px] font-extrabold ${
                    isOlympus ? 'bg-sky-500 text-white' : 'text-slate-400'
                  }`}
                >
                  OLYMPUS
                </button>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => handleSwitchMode('hades')}
                  className={`rounded-md py-1 text-[9px] font-extrabold ${
                    !isOlympus ? 'bg-orange-500 text-white' : 'text-slate-400'
                  }`}
                >
                  HADES
                </button>
              </div>
            )}

            {!inFreeSpins && (
              <button
                type="button"
                disabled={tournament || isSpinning}
                onClick={() => setShowBuyModal(true)}
                className="flex w-full items-center justify-between rounded-lg border border-[#E5B84B]/45 bg-[#161C2C]/85 px-2 py-1 text-[10px] font-bold text-[#E5B84B]"
              >
                <span>Bónus {modeCfg.freeSpinsBuyMultiplier}×</span>
                <span className="tabular text-white">{formatCompactCoins(fsBuyCost)}</span>
              </button>
            )}
          </div>

          <button
            id="zvh-spin-btn-landscape"
            type="button"
            disabled={isSpinning || inFreeSpins || !stageReady}
            onClick={() => void executeBaseSpin()}
            className="btn-primary-emerald flex h-13 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold disabled:opacity-50"
          >
            <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
            <span>{inFreeSpins ? `FS ${freeSpinsLeft}` : 'RODAR'}</span>
          </button>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#141B2D]/85 px-1.5 py-1">
              <button
                type="button"
                disabled={tournament || isSpinning || inFreeSpins || safeBetIndex <= 0}
                onClick={() => handleBetStep(-1)}
                className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="tabular text-[11px] font-bold text-white">
                <BetValueInput className="whitespace-nowrap" disabled={tournament || isSpinning || autoSpinsLeft > 0 || inFreeSpins} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
              </span>
              <button
                type="button"
                disabled={tournament || isSpinning || inFreeSpins || safeBetIndex >= maxAllowedBetIndex}
                onClick={() => handleBetStep(1)}
                className="btn-ghost-dark flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
              {maxBetControl}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setTurbo((t) => !t)}
                className={`rounded-lg border py-1 text-[10px] font-bold ${
                  turbo ? 'border-[#E5B84B]/50 bg-[#E5B84B]/18 text-[#E5B84B]' : 'btn-ghost-dark'
                }`}
              >
                Turbo
              </button>
              <button
                type="button"
                disabled={isSpinning || inFreeSpins}
                onClick={() => setAutoSpinsLeft((n) => (n > 0 ? 0 : 25))}
                className={`rounded-lg border py-1 text-[10px] font-bold ${
                  autoSpinsLeft > 0
                    ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                    : 'btn-ghost-dark'
                }`}
              >
                {autoSpinsLeft > 0 ? `Stop (${formatAutoSpinBadge(autoSpinsLeft)})` : 'Auto'}
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* BONUS BUY MODAL (Exact Official Costs per Active Mode!) */}
      {showBuyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Comprar Bónus • {modeCfg.label}
                </h2>
                <p className="text-xs text-muted">
                  {modeCfg.volatilityLabel} — Aposta base <span className="whitespace-nowrap" title={formatCoins(round.fixedBet ?? ladder.selected)}>{formatCompactCoins(baseBet)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuyModal(false)}
                className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <BuyMax ladder={ladder} factor={modeCfg.freeSpinsBuyMultiplier} />
              <button
                type="button"
                disabled={!ladder.covers(modeCfg.freeSpinsBuyMultiplier)}
                onClick={() => handleBuyBonus('normal')}
                className="flex w-full items-center justify-between rounded-xl border border-reward/45 bg-panel p-4 text-left transition hover:border-reward disabled:opacity-45"
              >
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-reward">
                    Free Spins • {modeCfg.freeSpinsBuyMultiplier}× Aposta
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-white">
                    10 Rodadas Grátis ({modeCfg.label})
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Wilds Expansíveis até 100× ficam fixos (Sticky) até ao fim!
                  </div>
                </div>
                <div className="tabular ml-3 shrink-0 rounded-xl bg-coral px-3.5 py-2 text-sm font-extrabold text-night">
                  <span title={formatCoins(ladder.cost(modeCfg.freeSpinsBuyMultiplier))}>{formatCompactCoins(fsBuyCost)}</span>
                </div>
              </button>

              {bonusVouchers > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void executeBaseSpin({
                      buyBonus: 'normal',
                      useVoucher: true,
                      debitLabel: `Voucher Grátis: Free Spins ${modeCfg.label}`,
                    })
                  }
                  className="btn-action flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-xs font-extrabold uppercase"
                >
                  <span>Usar Voucher (Grátis • 10 Free Spins {modeCfg.label})</span>
                  <span className="tabular rounded-lg bg-night/25 px-2 py-0.5">
                    {bonusVouchers}×
                  </span>
                </button>
              )}

              <BuyMax ladder={ladder} factor={modeCfg.superFreeSpinsBuyMultiplier} />
              <button
                type="button"
                disabled={!ladder.covers(modeCfg.superFreeSpinsBuyMultiplier)}
                onClick={() => handleBuyBonus('super')}
                className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition disabled:opacity-45 ${
                  isOlympus
                    ? 'border-sky-400/55 bg-gradient-to-r from-[#0F2142] to-panel hover:border-sky-300'
                    : 'border-orange-500/55 bg-gradient-to-r from-[#2D1010] to-panel hover:border-orange-400'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Super Free Spins • 300× Aposta</span>
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-white">
                    10 Rodadas + Wild Garantido na 1.ª Rodada
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Garante pelo menos 1 Expanding Wild Sticky (2×–100×) logo na 1.ª rodada!
                  </div>
                </div>
                <div className="tabular ml-3 shrink-0 rounded-xl bg-coral px-3.5 py-2 text-sm font-extrabold text-night">
                  <span title={formatCoins(ladder.cost(modeCfg.superFreeSpinsBuyMultiplier))}>{formatCompactCoins(superBuyCost)}</span>
                </div>
              </button>
              {superVouchers > 0 && (
                <button type="button" className="btn-action w-full rounded-xl p-3 text-xs font-bold"
                  onClick={() => void executeBaseSpin({ buyBonus: 'super', useVoucher: true })}>
                  Usar Voucher Super Bónus · {superVouchers} disponíveis
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FREE SPINS INTRO OVERLAY */}
      {bonusIntro && (
        <div
          onClick={bonusIntro.resolveStart}
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/78 p-4 backdrop-blur-md"
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-6 text-center shadow-2xl ${
              bonusIntro.mode === 'olympus'
                ? 'border-sky-400/60 bg-gradient-to-b from-[#0D2144] to-[#080E1B]'
                : 'border-orange-500/60 bg-gradient-to-b from-[#34100E] to-[#0E090B]'
            }`}
          >
            <div className="text-xs font-extrabold uppercase tracking-widest text-[#E5B84B]">
              {bonusIntro.isSuper ? 'SUPER FREE SPINS ATIVADO' : 'FREE SPINS ATIVADO'}
            </div>
            <h2 className="mt-2 text-3xl font-black tracking-tight text-white">
              {bonusIntro.spins} RODADAS GRÁTIS
            </h2>
            <p className="mt-1 text-sm font-bold text-slate-200">
              Modo {bonusIntro.mode === 'olympus' ? 'OLYMPUS (Zeus)' : 'HADES (Submundo)'}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">
              Todos os <strong className="text-amber-300">Wilds Expansíveis (2×–100×)</strong> ficam{' '}
              <strong className="text-white">STICKY (fixos)</strong> no rolo durante as 10 rodadas!
              {bonusIntro.isSuper && ' Pelo menos 1 Expanding Wild garantido já na 1.ª rodada!'}
            </p>
            <button
              type="button"
              onClick={bonusIntro.resolveStart}
              className="btn-primary-emerald mt-5 inline-flex items-center gap-2 rounded-xl px-7 py-2.5 text-sm font-extrabold"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>COMEÇAR</span>
            </button>
          </div>
        </div>
      )}

      {/* FREE SPINS SUMMARY THEMATIC OVERLAY (Adaptive Olympus / Hades) */}
      {fsSummary && (
        <WinCelebrationModal
          gameId="zeus-vs-hades"
          themeVariant={fsSummary.mode}
          kind="bonus_summary"
          amount={fsSummary.totalWin}
          multiplier={baseBet > 0 ? fsSummary.totalWin / baseBet : 0}
          badgeOverride={
            fsSummary.isSuper
              ? `SUPER FREE SPINS • ${fsSummary.mode === 'olympus' ? 'OLYMPUS' : 'HADES'}`
              : `FREE SPINS • ${fsSummary.mode === 'olympus' ? 'OLYMPUS' : 'HADES'}`
          }
          titleOverride="GANHO TOTAL DO BÓNUS"
          metaLine={`${fsSummary.spinsPlayed} Rodadas Grátis • Modo ${fsSummary.mode === 'olympus' ? 'OLYMPUS' : 'HADES'}`}
          emblemSrc={ZVH_SPRITE_URLS[fsSummary.mode].god}
          emblemAlt={fsSummary.mode === 'olympus' ? 'Zeus' : 'Hades'}
          ctaLabel="Continuar"
          turbo={turbo}
          onClose={fsSummary.resolveClose}
        />
      )}

      {/* BIG / MEGA / SUPER / LEGENDARY WIN THEMATIC OVERLAY (Adaptive Olympus / Hades) */}
      {celebration && (
        <WinCelebrationModal
          gameId="zeus-vs-hades"
          themeVariant={godMode}
          kind="celebration"
          amount={celebration.targetAmount}
          multiplier={celebration.multiplier}
          isMaxWin={celebration.isMaxWin}
          emblemSrc={ZVH_SPRITE_URLS[godMode].god}
          emblemAlt={godMode === 'olympus' ? 'Zeus' : 'Hades'}
          turbo={turbo}
          onClose={celebration.resolveWait}
        />
      )}

      {/* INFO / PAYTABLE MODAL */}
      {showInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-md">
          <div className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0D1322] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Zeus vs Hades – Gods of War ({modeCfg.label})
                </h2>
                <p className="text-xs text-[#8B95A5]">
                  Grelha 5×5 • 15 Linhas Fixas • Ganho Máximo 15.000× • RTP {godMode === 'olympus' ? '96,05%' : '96,07%'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {ZVH_PAYTABLE_ORDER.map((symId) => {
                const meta = ZVH_SYMBOLS[symId];
                return (
                  <div
                    key={symId}
                    className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#141B2D] p-2.5"
                  >
                    <img
                      src={ZVH_SPRITE_URLS[godMode][symId]}
                      alt={isOlympus ? meta.nameOlympus : meta.nameHades}
                      className="h-12 w-12 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1 text-[11px]">
                      <div className="truncate font-bold text-white">
                        {isOlympus ? meta.nameOlympus : meta.nameHades}
                      </div>
                      <div className="tabular mt-0.5 space-y-0.5 text-[#94A3B8]">
                        <div>
                          5×: <strong className="text-[#E5B84B]">{meta.payouts[5]}×</strong>
                        </div>
                        <div>
                          4×: <strong className="text-white">{meta.payouts[4]}×</strong> • 3×:{' '}
                          <strong className="text-white">{meta.payouts[3]}×</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-white/[0.08] bg-[#141B2D]/85 p-3.5 text-xs leading-relaxed text-[#CBD5E1]">
              <p>
                <strong className="text-[#E5B84B]">Wilds Expansíveis (Batalha Zeus vs Hades):</strong>{' '}
                Expandem para cobrir o rolo inteiro (5 linhas) e atribuem um multiplicador de{' '}
                <strong>2×, 3×, 4×, 5×, 6×, 7×, 8×, 9×, 10×, 20×, 25×, 50× ou 100×</strong>. Se
                múltiplos Wilds Expansíveis participarem na mesma linha vencedora, os multiplicadores{' '}
                <strong>somam-se</strong>.
              </p>
              <p>
                <strong className="text-[#38BDF8]">Free Spins (10 Rodadas • Sem Retrigger):</strong>{' '}
                3 Templos BONUS nos rolos 1, 3 e 5 ativam 10 Free Spins. Todos os Wilds Expansíveis
                que aterrarem ficam <strong>STICKY (fixos)</strong> até ao final do bónus.
              </p>
              <p>
                <strong className="text-orange-400">Dois Modos:</strong>{' '}
                <strong>OLYMPUS</strong> (Volatilidade Alta — Free Spins 75× / Super 300×) e{' '}
                <strong>HADES</strong> (Volatilidade Muito Alta — Free Spins 150× / Super 300×).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
