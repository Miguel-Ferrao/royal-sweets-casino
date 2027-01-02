import { formatMissionProgress } from '../../core/formatMoney';
import { BuyMax } from '../../core/BuyMax';
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import { showMaxWin } from '../../core/PrizeDialog';
import {
  ArrowLeft,
  Coins,
  Gem,
  History,
  Info,
  Minus,
  Play,
  Plus,
  Repeat,
  RotateCw,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import {
  AUTO_SPIN_OPTIONS,
  consumeAutoSpin,
  formatAutoSpinBadge,
  isAutoSpinInfinite,
} from '../../core/autoSpin';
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
  type SlotGameMeta,
  type WinTier,
} from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { WinCelebrationModal } from '../../core/winCelebration/WinCelebrationModal';
import { MERLIN_SPRITE_URLS } from './assets';
import { GambleWheelModal } from './GambleWheelModal';
import {
  MERLIN_BONUS_BUY_MULT,
  MERLIN_MAX_WIN_MULTIPLIER,
  MERLIN_RETRIGGER_SCATTERS,
  MERLIN_RETRIGGER_SPINS,
  SCATTER_FREE_SPINS_TABLE,
} from './mathConfig';
import { resolveMerlinSpin, type MerlinSpinTimeline } from './MerlinEngine';
import { MerlinStage } from './MerlinStage';
import { MERLIN_SYMBOLS, REGULAR_MERLIN_SYMBOLS } from './symbols';
import { roundCoinAmount } from '../../core/roundCoins.ts';

interface PowerOfMerlinViewProps {
  game: SlotGameMeta;
  onExitToLobby: () => void;
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

interface CelebrationState {
  tier: Exclude<WinTier, 'none' | 'normal'>;
  amount: number;
  multiplier: number;
  resolveWait: () => void;
}

interface FsSummaryState {
  totalSpinsPlayed: number;
  totalWin: number;
  finalMultiplier: number;
  resolveWait: () => void;
}

interface GamblePromptState {
  initialSpins: number;
  scatterCount: number;
  resolveChoice: (finalSpins: number) => void;
}

export function PowerOfMerlinView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: PowerOfMerlinViewProps) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const diamonds = useWalletStore((s) => s.diamonds);

  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const bonusVouchers = useProgressionStore((s) => s.bonusVouchers);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<MerlinStage | null>(null);

  const { isMobileLandscape, isCompactFooter } = useViewportMode();

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    audioManager.getSettings()
  );
  const [stageReady, setStageReady] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  const [betIndex, setBetIndex] = useState(3); // default 20.00
  const [turbo, setTurbo] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoSpinsLeft, setAutoSpinsLeft] = useState(0);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showMissionsDrawer, setShowMissionsDrawer] = useState(false);
  const [showBuyConfirm, setShowBuyConfirm] = useState(false);

  const [currentMegaways, setCurrentMegaways] = useState(10000);
  const [displayWin, setDisplayWin] = useState(0);
  const [statusBanner, setStatusBanner] = useState(
    'Até 117.649 Megaways • Raio no Rolo Superior transforma símbolos em Wild'
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Free Spins live state
  const [inFreeSpins, setInFreeSpins] = useState(false);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsTotal, setFreeSpinsTotal] = useState(0);
  const [fsMultiplier, setFsMultiplier] = useState(1);
  const [fsTotalWin, setFsTotalWin] = useState(0);

  // Modals driven by async spin flow
  const [gamblePrompt, setGamblePrompt] = useState<GamblePromptState | null>(null);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [fsSummary, setFsSummary] = useState<FsSummaryState | null>(null);

  const mountedRef = useRef(true);
  const spinningRef = useRef(false);
  const turboRef = useRef(turbo);
  // A jogada guarda se nasceu do Autoplay; o bónus usa-o para a regra do Turbo.
  const autoLiveRef = useRef(0);
  autoLiveRef.current = autoSpinsLeft;
  const autoRoundRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    turboRef.current = turbo;
  }, [turbo]);

  useEffect(() => {
    onBusyChange?.(isSpinning || inFreeSpins || Boolean(gamblePrompt));
  }, [isSpinning, inFreeSpins, gamblePrompt, onBusyChange]);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  // Dynamic bet ladder: classic steps + 1-2-5 steps up to the balance and the technical cap.
  const ladder = useBetLadder(game, { round,
    betIndex,
    setBetIndex,
    idle: !isSpinning && autoSpinsLeft <= 0 && !inFreeSpins,
  });
  const availableBetSteps = ladder.steps;

  const baseBet = round.fixedBet ?? availableBetSteps[Math.min(betIndex, availableBetSteps.length - 1)] ?? 20;
  const buyBonusCost = Number(ladder.cost(MERLIN_BONUS_BUY_MULT));

  const showTempToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setToastMsg(null);
    }, 3200);
  }, []);

  // Mount PixiJS v8 MerlinStage + centralized audio cleanup
  useEffect(() => {
    mountedRef.current = true;
    audioManager.enterSlotAudio('merlin');

    const host = canvasHostRef.current;
    if (!host) return;

    const stage = new MerlinStage(host);
    stageRef.current = stage;

    stage
      .init()
      .then(() => {
        if (mountedRef.current && stageRef.current === stage) {
          setStageReady(true);
          setStageError(null);
        }
      })
      .catch((err) => {
        console.error('[PowerOfMerlin] PixiStage init failed:', err);
        if (mountedRef.current && stageRef.current === stage) {
          setStageError(
            err instanceof Error ? err.message : 'Erro ao inicializar motor WebGL PixiJS.'
          );
        }
      });

    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      stage.destroy();
      stageRef.current = null;
      audioManager.leaveSlotAudio();
    };
  }, []);

  // Trigger Pixi resize smoothly on orientation change
  useEffect(() => {
    const id = window.setTimeout(() => stageRef.current?.handleResize(), 60);
    return () => window.clearTimeout(id);
  }, [isMobileLandscape]);

  const showCelebrationOverlay = useCallback(
    (tier: Exclude<WinTier, 'none' | 'normal'>, amount: number, bet: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        const sfx =
          tier === 'sensational'
            ? 'sensational_win'
            : tier === 'mega'
              ? 'mega_win'
              : 'big_win';
        audioManager.play(sfx);

        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (mountedRef.current) setCelebration(null);
          resolve();
        };

        setCelebration({
          tier,
          amount,
          multiplier: bet > 0 ? amount / bet : 0,
          resolveWait: finish,
        });
      });
    },
    []
  );

  const openGambleWheel = useCallback((initialSpins: number, scatterCount: number) => {
    return new Promise<number>((resolve) => {
      if (!mountedRef.current) {
        resolve(0);
        return;
      }
      setGamblePrompt({
        initialSpins,
        scatterCount,
        resolveChoice: (finalSpins: number) => {
          if (mountedRef.current) setGamblePrompt(null);
          resolve(finalSpins);
        },
      });
    });
  }, []);

  const openFsSummary = useCallback(
    (totalSpinsPlayed: number, totalWin: number, finalMultiplier: number) => {
      return new Promise<void>((resolve) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (mountedRef.current) setFsSummary(null);
          resolve();
        };
        setFsSummary({
          totalSpinsPlayed,
          totalWin,
          finalMultiplier,
          resolveWait: finish,
        });
      });
    },
    []
  );

  /**
   * Plays an entire Free Spins session with progressive non-resetting multiplier (+1x per winning tumble),
   * active Lightning Bolt on top tracker, and +4 FS retriggers on 3+ Scatters.
   */
  const runFreeSpinsSession = useCallback(
    async (awardedSpins: number, sessionBet: number) => {
      if (!mountedRef.current || !stageRef.current || awardedSpins <= 0) return;

      let remaining = awardedSpins;
      let totalSpinsPlayed = awardedSpins;
      let progressiveMult = 1;
      let accumulatedWin = 0;

      setInFreeSpins(true);
      setFreeSpinsLeft(remaining);
      setFreeSpinsTotal(totalSpinsPlayed);
      setFsMultiplier(1);
      setFsTotalWin(0);
      stageRef.current.setFreeSpinMode(true, 1);
      audioManager.switchBgmTrack('merlin-fs');

      ({ remaining, totalSpinsPlayed, progressiveMult, accumulatedWin } = round.restore({ remaining, totalSpinsPlayed, progressiveMult, accumulatedWin }));
      setFsMultiplier(progressiveMult);
      stageRef.current.setFsMultiplier(progressiveMult);
      await new Promise((resolve) => window.setTimeout(resolve, turboRef.current ? 120 : 560));
      while (remaining > 0 && round.hasBoard && mountedRef.current && stageRef.current) {
        const before = { remaining, totalSpinsPlayed, progressiveMult, accumulatedWin };
        remaining -= 1;
        setFreeSpinsLeft(remaining);
        setStatusBanner(
          `RODADAS GRÁTIS • Multiplicador Global ×${progressiveMult} • Restam ${remaining}`
        );

        audioManager.play('spin_start');
        const timeline: MerlinSpinTimeline = round.free(before, () => resolveMerlinSpin({
          baseBet: sessionBet,
          mode: 'free_spin',
          currentMultiplier: progressiveMult,
          alreadyWonInSession: accumulatedWin,
        }));

        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onMegawaysReveal: (ways) => setCurrentMegaways(ways),
          onLightningStrike: (strike) => {
            const symName = MERLIN_SYMBOLS[strike.targetSymbol]?.name ?? strike.targetSymbol;
            setStatusBanner(
              strike.isCascadeRetrigger
                ? `RE-RAIO EM CASCATA! ${symName} → WILD nos rolos 2–5!`
                : `RAIO DE MERLIN! Todos os ${symName} nos rolos 2–5 → WILD!`
            );
          },
          onMultiplierChange: setFsMultiplier,
          onCascadeWin: (step) => {
            round.preview(step.cumulativeWin);
            setStatusBanner(
              `CASCATA ×${step.stepIndex + 1} (${step.appliedMultiplier}×) → Mult. sobe para ×${step.nextMultiplier}`
            );
          },
          onMaxMegawaysAnticipation: () => setStatusBanner('MAX MEGAWAYS • 117 649'),
          onScatterTease: (count) => setStatusBanner(
            `${count} LIVROS SCATTER! Mais 1 para +${MERLIN_RETRIGGER_SPINS} Rodadas Grátis!`
          ),
        });

        if (!mountedRef.current) return;

        progressiveMult = timeline.endingMultiplier;
        setFsMultiplier(progressiveMult);

        if (timeline.cascades.length >= 3) {
          round.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          accumulatedWin = roundCoinAmount((accumulatedWin + timeline.totalWin));
          setFsTotalWin(accumulatedWin);
          setDisplayWin(accumulatedWin);

          round.creditWin({
            amount: timeline.totalWin,
            betAmount: sessionBet,
            gameId: game.id,
            gameTitle: game.title,
            label: `Rodada Grátis (Mult. ×${timeline.endingMultiplier})`,
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: sessionBet > 0 ? timeline.totalWin / sessionBet : 0,
            bet: sessionBet,
            gameId: game.id,
            mode: 'free_spins',
          });

          if (accumulatedWin >= sessionBet * MERLIN_MAX_WIN_MULTIPLIER) {
            if (!mountedRef.current) return;
            await showMaxWin(game.title, MERLIN_MAX_WIN_MULTIPLIER, accumulatedWin, true);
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

        if (timeline.scatterSummary.retriggeredFreeSpins) {
          remaining += timeline.scatterSummary.retriggerSpins;
          totalSpinsPlayed += timeline.scatterSummary.retriggerSpins;
          setFreeSpinsLeft(remaining);
          setFreeSpinsTotal(totalSpinsPlayed);
          showTempToast(
            `RETRIGGER! ${timeline.scatterSummary.count} Scatters → +${timeline.scatterSummary.retriggerSpins} Rodadas Grátis!`
          );
        }

        if (timeline.maxWinCapped) {
          showTempToast('GANHO MÁXIMO DE 40.000× ALCANÇADO!');
          break;
        }

        await new Promise((r) => window.setTimeout(r, turboRef.current ? 300 : 720));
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

      if (accumulatedWin < sessionBet * MERLIN_MAX_WIN_MULTIPLIER) {
        audioManager.play('big_win');
        if (!round.battleOption) await openFsSummary(totalSpinsPlayed, accumulatedWin, progressiveMult);
      }

      if (mountedRef.current) {
        audioManager.switchBgmTrack('merlin');
      }
      stageRef.current?.setFreeSpinMode(false, 1);
      stageRef.current?.setMachineWin(accumulatedWin, 'TOTAL BÓNUS');
      setInFreeSpins(false);
      setFreeSpinsLeft(0);
      setFreeSpinsTotal(0);
      setFsMultiplier(1);
      setStatusBanner(
        'Até 117.649 Megaways • Raio no Rolo Superior transforma símbolos em Wild'
      );
    },
    [round, game.id, game.title, openFsSummary, showCelebrationOverlay, showTempToast]
  );

  /**
   * Executes a base Megaways spin or 150x Bonus Buy (supports Free Bonus Voucher).
   */
  const executeSpin = useCallback(
    async (buyBonus = false, useVoucher = false) => {
      if (spinningRef.current || !stageReady || !stageRef.current) return;
      autoRoundRef.current = autoLiveRef.current > 0;
      if (tournament && (buyBonus || useVoucher)) return;

      audioManager.unlockAndStartMusic('merlin');

      const cost = buyBonus ? buyBonusCost : baseBet;
      if (useVoucher && buyBonus) {
        const consumed = useProgressionStore.getState().consumeBonusVoucher();
        if (!consumed) {
          showTempToast('Sem Voucher de Bónus Grátis disponível.');
          return;
        }
      } else {
        const debit = round.debitBet({
          factor: buyBonus ? MERLIN_BONUS_BUY_MULT : 1,
          amount: cost,
          gameId: game.id,
          gameTitle: game.title,
          isBonusBuy: buyBonus,
          label: buyBonus
            ? `Compra Bónus Merlin (${MERLIN_BONUS_BUY_MULT}×)`
            : 'Aposta Megaways',
        });

        if (!debit.ok) {
          setAutoSpinsLeft(0);
          setShowBuyConfirm(false);
          const currentBalance = 'balanceAfter' in debit ? debit.balanceAfter : balance;
          if (buyBonus && Number(currentBalance) >= baseBet) {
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
          ? 'A invocar Livros Mágicos em Chamas...'
          : 'A rodar 6 rolos Megaways + Rolo Superior...'
      );

      audioManager.play('spin_start');

      try {
        const timeline = round.base(() => resolveMerlinSpin({
          baseBet,
          mode: 'base',
          forceBonusBuyScatters: buyBonus,
        }));
        await stageRef.current.playTimeline(timeline, turboRef.current, {
          onMegawaysReveal: (ways) => setCurrentMegaways(ways),
          onLightningStrike: (strike) => {
            const symName = MERLIN_SYMBOLS[strike.targetSymbol]?.name ?? strike.targetSymbol;
            setStatusBanner(
              strike.isCascadeRetrigger
                ? `RE-RAIO EM CASCATA! ${symName} → WILD nos rolos 2–5!`
                : `RAIO DE MERLIN! Todos os ${symName} nos rolos 2–5 → WILD!`
            );
          },
          onCascadeWin: (step) => {
            round.preview(step.cumulativeWin);
            setDisplayWin(step.cumulativeWin);
            setStatusBanner(
              `CASCATA ×${step.stepIndex + 1} • ${formatCompactCoins(step.cumulativeWin)}`
            );
          },
          onMaxMegawaysAnticipation: () => setStatusBanner('MAX MEGAWAYS • 117 649'),
          onScatterTease: (count) => setStatusBanner(
            `${count} LIVROS SCATTER! Mais ${4 - count} para ativar Rodadas Grátis!`
          ),
        });

        if (!mountedRef.current) return;

        if (timeline.cascades.length >= 3) {
          round.emit('TUMBLE_COMBO', {
            count: timeline.cascades.length,
            gameId: game.id,
          });
        }

        if (timeline.totalWin > 0) {
          setDisplayWin(timeline.totalWin);
          stageRef.current?.setMachineWin(timeline.totalWin, 'GANHO');

          round.creditWin({
            amount: timeline.totalWin,
            betAmount: baseBet,
            gameId: game.id,
            gameTitle: game.title,
            label:
              timeline.hadLightningStrike
                ? 'Prémio Megaways (Raio Wild)'
                : timeline.cascades.length > 1
                  ? `Prémio Megaways (${timeline.cascades.length} Cascatas)`
                  : 'Prémio Megaways',
          });

          round.emit('WIN_AWARDED', {
            win: timeline.totalWin,
            multiplier: baseBet > 0 ? timeline.totalWin / baseBet : 0,
            bet: baseBet,
            gameId: game.id,
            mode: 'base',
          });

          if (timeline.totalWin >= baseBet * MERLIN_MAX_WIN_MULTIPLIER) {
            setAutoSpinsLeft(0);
            if (!mountedRef.current) return;
            await showMaxWin(game.title, MERLIN_MAX_WIN_MULTIPLIER, timeline.totalWin, false);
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
        } else if (!timeline.scatterSummary.triggeredFreeSpins) {
          setStatusBanner(
            'Até 117.649 Megaways • Raio no Rolo Superior transforma símbolos em Wild'
          );
        }

        // 4+ Scatters -> Mandatory Gamble Wheel when < 30 Free Spins!
        if (timeline.scatterSummary.triggeredFreeSpins) {
          stopTurboOnAutoBonus(autoRoundRef.current, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
          setAutoSpinsLeft(0);
          let finalSpins = timeline.scatterSummary.awardedSpins;

          if (finalSpins < 30) {
            finalSpins = await round.wheel(finalSpins, start =>
              openGambleWheel(start, timeline.scatterSummary.count)
            );
          } else {
            showTempToast('9 SCATTERS! 30 Rodadas Grátis Máximas!');
          }

          if (!mountedRef.current) return;

          if (finalSpins > 0) {
            round.emit('BONUS_TRIGGERED', {
              gameId: game.id,
              isSuper: finalSpins >= 22,
              awardedSpins: finalSpins,
            });
            await runFreeSpinsSession(finalSpins, baseBet);
          } else {
            setStatusBanner('A Roda parou na zona vermelha. Tenta novamente!');
          }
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
      balance,
      baseBet,
      buyBonusCost,
      game.id,
      game.title,
      onOpenRefill,
      openGambleWheel,
      runFreeSpinsSession,
      showCelebrationOverlay,
      showTempToast,
      stageReady,
    ]
  );

  useResumeRound(stageReady, round, executeSpin);

  // Autoplay driver
  useEffect(() => {
    if (autoSpinsLeft <= 0 || isSpinning || inFreeSpins || gamblePrompt || !stageReady) {
      return;
    }
    const id = window.setTimeout(() => {
      if (!mountedRef.current || spinningRef.current) return;
      setAutoSpinsLeft((prev) => consumeAutoSpin(prev));
      executeSpin(false);
    }, turbo ? 280 : 620);
    return () => window.clearTimeout(id);
  }, [autoSpinsLeft, executeSpin, gamblePrompt, inFreeSpins, isSpinning, stageReady, turbo]);

  // Keyboard Space to spin or skip active spin waits (WinCelebrationModal handles Space when open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !e.repeat &&
        !showInfoModal &&
        !showBuyConfirm &&
        !gamblePrompt &&
        !celebration &&
        !fsSummary
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (spinningRef.current || inFreeSpins) {
          e.preventDefault();
          stageRef.current?.requestSkip();
          return;
        }
        if (tag === 'BUTTON') return;
        e.preventDefault();
        if (stageReady) {
          executeSpin(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [celebration, executeSpin, fsSummary, gamblePrompt, inFreeSpins, showBuyConfirm, showInfoModal, stageReady]);

  const unclaimedMissions = missions.filter((m) => m.completed && !m.claimed).length;
  const allMissionsClaimed = missions.length === 3 && missions.every((m) => m.claimed);
  const missionsBadge =
    unclaimedMissions + (allMissionsClaimed && !dailyChestClaimed ? 1 : 0);

  const controlsDisabled = isSpinning || inFreeSpins || !stageReady;
  const hudBalanceCompact = formatHudAmount(tournament ? balance : ladder.balance, { compact: true });
  const hudBalanceDesktop = formatHudAmount(tournament ? balance : ladder.balance, { compact: false });
  const hudWinDesktop = formatHudAmount(displayWin, { compact: false });
  const hudFsWinCompact = formatHudAmount(fsTotalWin, { compact: true });

  const maxBetControl = (
    <MaxBetButton
      compact={isCompactFooter || isMobileLandscape}
      disabled={tournament || controlsDisabled || autoSpinsLeft > 0}
      isAtMax={ladder.atMax()}
      onClick={() => {
        audioManager.play('click');
        ladder.selectMax();
      }}
    />
  );

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#060913] text-[#F8FAFC] select-none">
      {/* Top Bar */}
      <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#38BDF8]/20 bg-[#060913]/90 px-2.5 backdrop-blur-xl sm:h-14 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            id="merlin-back-lobby-btn"
            type="button"
            disabled={inFreeSpins}
            onClick={() => {
              audioManager.play('click');
              onExitToLobby();
            }}
            className="btn-ghost-dark flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-40 sm:h-9"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </button>

          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold tracking-tight text-white sm:text-sm">
              POWER OF <span className="text-[#38BDF8]">MERLIN</span>{' '}
              <span className="hidden text-[#E5B84B] md:inline">MEGAWAYS</span>
            </div>
            <div className="tabular hidden text-[10px] font-semibold text-[#7DD3FC] sm:block">
              {currentMegaways.toLocaleString('pt-PT')} Ways • Max 40.000×
            </div>
          </div>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-[#E5B84B]/28 bg-[#0A1020]/90 px-2.5 py-1">
            <Coins className="h-3.5 w-3.5 shrink-0 text-[#E5B84B]" />
            <span
              id="merlin-balance-value"
              className="tabular truncate whitespace-nowrap text-xs font-bold text-white sm:text-sm"
              title={hudBalanceDesktop.full}
            >
              <small className="virtual-tag">FUN </small><span className="lg:hidden">{hudBalanceCompact.display}</span>
              <span className="hidden lg:inline">{hudBalanceDesktop.display}</span>
            </span>
          </div>

          <div className="hidden items-center gap-1 rounded-xl border border-[#00E5FF]/25 bg-[#0A1224]/90 px-2.5 py-1 sm:flex">
            <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
            <span className="tabular text-xs font-bold text-white">{diamonds}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              setShowMissionsDrawer(true);
            }}
            className="btn-ghost-dark relative flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
            title="Missões Diárias"
          >
            <Target className="h-4 w-4 text-[#00E5FF]" />
            {missionsBadge > 0 && (
              <span className="tabular absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E5B84B] px-1 text-[9px] font-extrabold text-[#060913]">
                {missionsBadge}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="btn-ghost-dark hidden h-9 w-9 items-center justify-center rounded-lg sm:flex"
            title="Histórico"
          >
            <History className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
            title={audioSettings.muted ? 'Ativar Som' : 'Silenciar'}
          >
            {audioSettings.muted ? (
              <VolumeX className="h-4 w-4 text-[#8B95A5]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#10B981]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Stage Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar (Desktop lg+): Bonus Buy 150x OR Live Free Spins HUD */}
        {!isMobileLandscape && (
          <aside className="pointer-events-none absolute bottom-3 left-3 top-3 z-20 hidden w-48 flex-col justify-center gap-3 lg:flex xl:w-52">
            {inFreeSpins ? (
              <div className="pointer-events-auto glass-panel rounded-2xl border border-[#38BDF8]/50 bg-[#0B1028]/90 p-3.5 text-center shadow-[0_12px_36px_rgba(56,189,248,0.2)]">
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#7DD3FC]">
                  Rodadas Grátis
                </div>
                <div className="tabular mt-1 text-3xl font-black text-white">
                  {freeSpinsLeft}
                  <span className="text-sm font-semibold text-[#8B95A5]">
                    /{freeSpinsTotal}
                  </span>
                </div>

                <div className="mt-3 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC]">
                    Multiplicador Global
                  </div>
                  <div
                    id="merlin-fs-mult-value"
                    className="tabular mt-0.5 text-2xl font-black text-[#FFE484]"
                  >
                    ×{fsMultiplier}
                  </div>
                </div>

                <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-[#060913]/75 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Ganho Bónus
                  </div>
                  <div className="tabular mt-0.5 text-sm font-extrabold text-[#10B981]">
                    {formatCompactCoins(fsTotalWin)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="pointer-events-auto space-y-2.5">
                <button
                  id="merlin-buy-bonus-btn"
                  type="button"
                  disabled={tournament || controlsDisabled}
                  onClick={() => {
                    audioManager.play('click');
                    setShowBuyConfirm(true);
                  }}
                  className="group relative w-full overflow-hidden rounded-2xl border border-[#E5B84B]/55 bg-gradient-to-b from-[#1E1440]/95 to-[#0D0A24]/95 p-3.5 text-center shadow-[0_12px_34px_rgba(0,0,0,0.65)] transition hover:border-[#FFE484] hover:brightness-110 disabled:opacity-45"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFE484] to-transparent" />
                  <img
                    src={MERLIN_SPRITE_URLS.scatter}
                    alt="Comprar Bónus"
                    className="mx-auto h-12 w-12 object-contain drop-shadow-lg transition group-hover:scale-105"
                  />
                  <div className="mt-1.5 text-[11px] font-black uppercase tracking-wider text-[#FFE484]">
                    Comprar Bónus
                  </div>
                  <div className="text-[10px] font-semibold text-[#94A3B8]">
                    4–9 Scatters + Roda Gamble
                  </div>
                  <div className="tabular mt-2 rounded-xl border border-[#E5B84B]/35 bg-[#060913]/85 py-1.5 text-sm font-black text-white">
                    <span title={formatCoins(ladder.cost(MERLIN_BONUS_BUY_MULT))}>{formatCompactCoins(buyBonusCost)}</span>
                  </div>
                  {bonusVouchers > 0 && (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#00E5FF]/40 bg-[#00E5FF]/15 px-2 py-0.5 text-[10px] font-bold text-[#7DF9FF]">
                      <Sparkles className="h-2.5 w-2.5" />
                      {bonusVouchers} Voucher Grátis
                    </div>
                  )}
                </button>

                <div className="glass-panel rounded-xl border border-[#38BDF8]/25 bg-[#0A1024]/82 p-3 text-center">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC]">
                    <Zap className="h-3 w-3 text-[#38BDF8]" />
                    <span>Feature Raio</span>
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-[#94A3B8]">
                    Raio no rolo superior transforma 1 símbolo em <strong className="text-white">WILD</strong> nos rolos 2–5 e re-dispara ao deslizar!
                  </p>
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Mobile Free Spins Pill (top-center over stage) */}
        {inFreeSpins && (
          <div className="pointer-events-none absolute left-1/2 top-2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-[#38BDF8]/55 bg-[#0A1028]/92 px-3.5 py-1.5 text-xs font-extrabold shadow-xl backdrop-blur-md lg:hidden">
            <span className="tabular shrink-0 text-white">
              FS: {freeSpinsLeft}/{freeSpinsTotal}
            </span>
            <span className="text-[#38BDF8]">•</span>
            <span className="tabular shrink-0 text-[#FFE484]">×{fsMultiplier}</span>
            <span className="text-[#38BDF8]">•</span>
            <span className="tabular truncate text-[#10B981]" title={hudFsWinCompact.full}>
              <span className="hud-money">{hudFsWinCompact.display}</span>
            </span>
          </div>
        )}

        {/* PixiJS WebGL Canvas Host */}
        <div
          ref={canvasHostRef}
          onClick={() => {
            if (spinningRef.current) {
              stageRef.current?.requestSkip();
            }
          }}
          className="relative h-full min-h-0 flex-1 overflow-hidden"
        />

        {/* Loading / WebGL Error Fallback */}
        {!stageReady && !stageError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#060913]/85 backdrop-blur-sm">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#38BDF8] border-t-transparent" />
            <div className="mt-3 text-xs font-semibold tracking-wider text-[#7DD3FC]">
              A carregar Power of Merlin Megaways...
            </div>
          </div>
        )}

        {stageError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060913]/92 p-4">
            <div className="glass-panel max-w-md rounded-2xl border border-rose-500/40 p-5 text-center">
              <div className="text-sm font-bold text-rose-400">Erro ao iniciar WebGL</div>
              <p className="mt-1.5 text-xs text-[#94A3B8]">{stageError}</p>
              <button
                type="button"
                onClick={onExitToLobby}
                className="btn-ghost-dark mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Voltar ao Lobby
              </button>
            </div>
          </div>
        )}

        {/* Toast Banner */}
        {toastMsg && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-xl border border-[#E5B84B]/50 bg-[#0B1024]/95 px-4 py-2 text-center text-xs font-bold text-[#FFE484] shadow-2xl backdrop-blur-md">
            {toastMsg}
          </div>
        )}

        {/* Mobile Landscape Right Control Dock */}
        {isMobileLandscape && (
          <aside className="z-20 flex w-28 shrink-0 flex-col items-center justify-between border-l border-[#38BDF8]/20 bg-[#060913]/88 px-2 py-2.5 backdrop-blur-xl">
            <div className="flex w-full flex-col gap-1.5">
              {!inFreeSpins && (
                <button
                  type="button"
                  disabled={tournament || controlsDisabled}
                  onClick={() => setShowBuyConfirm(true)}
                  className="w-full rounded-lg border border-[#E5B84B]/55 bg-[#E5B84B]/16 py-1.5 text-[10px] font-extrabold text-[#FFE484] disabled:opacity-40"
                >
                  Bónus 150×
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowInfoModal(true)}
                className="btn-ghost-dark w-full rounded-lg py-1 text-[10px] font-semibold"
              >
                Tabela
              </button>
            </div>

            <button
              id="merlin-spin-btn-landscape"
              type="button"
              disabled={controlsDisabled}
              onClick={() => executeSpin(false)}
              className="btn-primary-emerald flex h-16 w-16 items-center justify-center rounded-full shadow-[0_0_24px_rgba(16,185,129,0.45)] disabled:opacity-50"
              aria-label="Rodar"
            >
              <RotateCw className={`h-7 w-7 ${isSpinning ? 'animate-spin' : ''}`} />
            </button>

            <div className="flex w-full flex-col items-center gap-1.5">
              <div className="flex w-full items-center justify-between rounded-lg border border-white/[0.1] bg-[#0B1224] px-1 py-0.5">
                <button
                  type="button"
                  disabled={tournament || controlsDisabled || betIndex <= 0}
                  onClick={() => setBetIndex((i) => Math.max(0, i - 1))}
                  className="p-1 text-white disabled:opacity-30"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="tabular text-[10px] font-bold text-white">
                  <BetValueInput className="whitespace-nowrap" disabled={tournament || controlsDisabled} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
                </span>
                <button
                  type="button"
                  disabled={tournament || controlsDisabled || betIndex >= ladder.maxIndex}
                  onClick={() =>
                    setBetIndex((i) => Math.min(ladder.maxIndex, i + 1))
                  }
                  className="p-1 text-white disabled:opacity-30"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <div className="flex w-full items-center gap-1">
                {maxBetControl}
                <button
                  type="button"
                  onClick={() => setTurbo((t) => !t)}
                  className={`w-full rounded-lg py-1 text-[10px] font-bold ${
                    turbo
                      ? 'border border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
                      : 'btn-ghost-dark'
                  }`}
                >
                  Turbo
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Compact VIP Betting Bar (Desktop single-row + Mobile/Tablet Portrait 2-row zero-overflow) */}
      {!isMobileLandscape && (
        <footer className="relative z-30 shrink-0 border-t border-[#38BDF8]/18 bg-[#060913]/92 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:px-5 lg:py-2.5">
          {/* Status ticker */}
          {!isCompactFooter && (
            <div className="mx-auto mb-1.5 flex max-w-6xl items-center justify-between gap-3 text-[11px]">
              <span className="min-w-0 truncate font-medium text-[#94A3B8]">{statusBanner}</span>
              <span
                className="tabular shrink-0 font-bold text-[#FFE484]"
                title={displayWin > 0 ? hudWinDesktop.full : undefined}
              >
                {displayWin > 0 ? `Último Prémio: ${hudWinDesktop.display}` : 'RTP 96,08%'}
              </span>
            </div>
          )}

          <div
            className={`mx-auto flex max-w-6xl ${
              isCompactFooter
                ? 'max-w-2xl flex-col gap-2'
                : 'flex-row items-center justify-between gap-3'
            }`}
          >
            {/* Secondary controls row (row 1 on mobile & tablet portrait, left group on desktop/landscape) */}
            <div
              className={`relative flex items-center gap-1.5 ${
                isCompactFooter ? 'justify-between' : 'justify-start'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  id="merlin-info-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setShowInfoModal(true);
                  }}
                  className="btn-ghost-dark flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9"
                  title="Tabela de Pagamentos & Regras"
                >
                  <Info className="h-4 w-4" />
                </button>

                {!inFreeSpins && (
                  <button
                    id="merlin-mobile-buy-btn"
                    type="button"
                    disabled={tournament || controlsDisabled}
                    onClick={() => {
                      audioManager.play('click');
                      setShowBuyConfirm(true);
                    }}
                    className="flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[#E5B84B]/50 bg-[#E5B84B]/15 px-2.5 text-[11px] font-bold text-[#FFE484] disabled:opacity-40 sm:h-9 lg:hidden"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Bónus 150×</span>
                  </button>
                )}

                <button
                  id="merlin-turbo-btn"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setTurbo((prev) => !prev);
                  }}
                  className={`flex h-8 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold transition sm:h-9 sm:text-xs ${
                    turbo
                      ? 'border border-[#00E5FF]/55 bg-[#00E5FF]/15 text-[#7DF9FF]'
                      : 'btn-ghost-dark'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Turbo</span>
                </button>
              </div>

              {/* Compact Autoplay right-aligned on row 1 (mobile & tablet portrait) */}
              {isCompactFooter && (
                <div className="relative shrink-0">
                  {autoSpinsLeft > 0 ? (
                    <button
                      type="button"
                      onClick={() => setAutoSpinsLeft(0)}
                      className="tabular flex h-8 items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-500/20 px-2.5 text-[11px] font-bold text-rose-200 sm:h-9"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Parar ({formatAutoSpinBadge(autoSpinsLeft)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={controlsDisabled}
                      onClick={() => setShowAutoMenu((p) => !p)}
                      className="btn-ghost-dark flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold disabled:opacity-40 sm:h-9"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>Auto</span>
                    </button>
                  )}

                  {showAutoMenu && (
                    <div className="glass-panel absolute bottom-10 right-0 z-40 flex gap-1.5 rounded-xl border border-white/[0.12] p-2 shadow-2xl">
                      {AUTO_SPIN_OPTIONS.map((n) => (
                        <button
                          key={String(n)}
                          type="button"
                          onClick={() => {
                            audioManager.play('click');
                            setShowAutoMenu(false);
                            setAutoSpinsLeft(n);
                          }}
                          className="tabular rounded-lg border border-white/[0.1] bg-[#0B1224] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#00E5FF]/50 hover:text-[#00E5FF]"
                          title={isAutoSpinInfinite(n) ? 'Rodadas infinitas até parar ou sem saldo' : undefined}
                        >
                          {isAutoSpinInfinite(n) ? '∞' : n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Primary row on mobile & tablet portrait: Stake Selector + RODAR; center & right on desktop/landscape */}
            <div className={isCompactFooter ? 'flex items-center justify-between gap-2' : 'contents'}>
              {/* Stake selector */}
              <div
                className={`flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B1224]/95 py-1 ${
                  isCompactFooter ? 'min-w-0 flex-1 gap-0.5 px-1 sm:gap-1.5 sm:px-2.5' : 'flex-none gap-2.5 px-3'
                }`}
              >
                <button
                  id="merlin-bet-minus-btn"
                  type="button"
                  disabled={tournament || controlsDisabled || betIndex <= 0}
                  onClick={() => {
                    audioManager.play('click');
                    setBetIndex((i) => Math.max(0, i - 1));
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white transition hover:bg-white/[0.12] disabled:opacity-30"
                  aria-label="Diminuir Aposta"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <div className="min-w-0 text-center sm:min-w-[68px] lg:min-w-[96px]">
                  <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Aposta
                  </div>
                  <div
                    id="merlin-bet-value"
                    className="tabular text-xs font-extrabold text-white sm:text-sm"
                  >
                    <BetValueInput className="whitespace-nowrap" disabled={tournament || controlsDisabled} title={formatCoins(round.fixedBet ?? ladder.selected)} onCommit={ladder.applyCustomBet}>{formatCompactCoins(baseBet)}</BetValueInput>
                  </div>
                </div>
                <button
                  id="merlin-bet-plus-btn"
                  type="button"
                  disabled={tournament || controlsDisabled || betIndex >= ladder.maxIndex}
                  onClick={() => {
                    audioManager.play('click');
                    setBetIndex((i) => Math.min(ladder.maxIndex, i + 1));
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white transition hover:bg-white/[0.12] disabled:opacity-30"
                  aria-label="Aumentar Aposta"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                {maxBetControl}
              </div>

              {/* Right: Desktop Autoplay + Primary SPIN Button */}
              <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
                {!isCompactFooter && (
                  <div>
                    {autoSpinsLeft > 0 ? (
                      <button
                        type="button"
                        onClick={() => setAutoSpinsLeft(0)}
                        className="tabular flex h-9 items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-500/20 px-3 text-xs font-bold text-rose-200"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Parar ({formatAutoSpinBadge(autoSpinsLeft)})</span>
                      </button>
                    ) : (
                      <button
                        id="merlin-auto-btn"
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => setShowAutoMenu((p) => !p)}
                        className="btn-ghost-dark flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-40"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        <span>Auto</span>
                      </button>
                    )}

                    {showAutoMenu && (
                      <div className="glass-panel absolute bottom-12 right-12 z-40 flex gap-1.5 rounded-xl border border-white/[0.12] p-2 shadow-2xl">
                        {AUTO_SPIN_OPTIONS.map((n) => (
                          <button
                            key={String(n)}
                            type="button"
                            onClick={() => {
                              audioManager.play('click');
                              setShowAutoMenu(false);
                              setAutoSpinsLeft(n);
                            }}
                            className="tabular rounded-lg border border-white/[0.1] bg-[#0B1224] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#00E5FF]/50 hover:text-[#00E5FF]"
                            title={isAutoSpinInfinite(n) ? 'Rodadas infinitas até parar ou sem saldo' : undefined}
                          >
                            {isAutoSpinInfinite(n) ? '∞' : n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <button
                  id="merlin-spin-btn"
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() => executeSpin(false)}
                  className="btn-primary-emerald flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold shadow-[0_0_24px_rgba(16,185,129,0.35)] transition active:scale-95 disabled:opacity-50 lg:h-11 lg:px-7"
                >
                  {isSpinning ? (
                    <RotateCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  <span>RODAR</span>
                </button>
              </div>
            </div>
          </div>
        </footer>
      )}

      {/* Buy Bonus Confirmation Modal (150x + Optional Free Bonus Voucher) */}
      {showBuyConfirm && (
        <div
          id="merlin-buy-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm"
          onClick={() => setShowBuyConfirm(false)}
        >
          <div
            className="glass-panel relative w-full max-w-md rounded-2xl border border-reward/38 bg-panel p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={MERLIN_SPRITE_URLS.scatter}
              alt="Livro Mágico Scatter"
              className="mx-auto h-16 w-16 object-contain"
            />
            <h2 className="mt-3 text-lg font-extrabold text-white">
              Comprar Rodadas Grátis ({MERLIN_BONUS_BUY_MULT}×)
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Garante <strong className="text-reward">4 a 9 Livros Scatter</strong> imediatos
              (10 a 30 Rodadas Grátis) com acesso à{' '}
              <strong className="text-coral">Roda de Gamble</strong> e Multiplicador Global
              progressivo (+1× por cascata) sem reset!
            </p>
            <div className="tabular mt-4 rounded-xl border border-reward/30 bg-night/88 py-3 text-2xl font-extrabold text-reward">
              <div><BuyMax ladder={ladder} factor={MERLIN_BONUS_BUY_MULT} /></div>
              <span title={formatCoins(ladder.cost(MERLIN_BONUS_BUY_MULT))}>{formatCompactCoins(buyBonusCost)}</span>
            </div>
            {!ladder.covers(MERLIN_BONUS_BUY_MULT) && (
              <p role="status" className="mt-2.5 text-xs font-semibold text-rose-400">
                Saldo insuficiente para esta compra.
              </p>
            )}
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowBuyConfirm(false)}
                className="btn-ghost-dark flex-1 rounded-xl py-2.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                id="merlin-confirm-buy-btn"
                type="button"
                disabled={controlsDisabled || !ladder.covers(MERLIN_BONUS_BUY_MULT)}
                onClick={() => executeSpin(true, false)}
                className="btn-action flex-1 rounded-xl py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Confirmar Compra
              </button>
            </div>
            {bonusVouchers > 0 && (
              <button
                id="merlin-use-voucher-btn"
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

      {/* Mandatory Gamble Wheel Modal (< 30 Free Spins) */}
      <GambleWheelModal
        onStep={round.wheelStep}
        open={Boolean(gamblePrompt)}
        initialSpins={gamblePrompt?.initialSpins ?? 10}
        scatterCount={gamblePrompt?.scatterCount ?? 4}
        turbo={turbo}
        onComplete={(finalSpins) => gamblePrompt?.resolveChoice(finalSpins)}
      />

      {/* Free Spins Total Summary Thematic Modal */}
      {fsSummary && (
        <WinCelebrationModal
          gameId="power-of-merlin-megaways"
          kind="bonus_summary"
          amount={fsSummary.totalWin}
          multiplier={baseBet > 0 ? fsSummary.totalWin / baseBet : 0}
          badgeOverride="RODADAS GRÁTIS CONCLUÍDAS"
          titleOverride="PRÉMIO TOTAL DO BÓNUS"
          metaLine={`${fsSummary.totalSpinsPlayed} Rodadas • Mult. Final ×${fsSummary.finalMultiplier}`}
          emblemSrc={MERLIN_SPRITE_URLS.merlin}
          emblemAlt="Merlin"
          ctaLabel="Continuar"
          turbo={turbo}
          onClose={fsSummary.resolveWait}
        />
      )}

      {/* Big / Mega / Super / Legendary Win Thematic Celebration Overlay */}
      {celebration && (
        <WinCelebrationModal
          gameId="power-of-merlin-megaways"
          kind="celebration"
          amount={celebration.amount}
          multiplier={celebration.multiplier}
          emblemSrc={MERLIN_SPRITE_URLS.lightning}
          emblemAlt="Raio de Merlin"
          turbo={turbo}
          onClose={celebration.resolveWait}
        />
      )}

      {/* Info / Paytable Modal */}
      {showInfoModal && (
        <div
          id="merlin-info-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-md"
          onClick={() => setShowInfoModal(false)}
        >
          <div
            className="glass-panel flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#38BDF8]/35 bg-[#0A1024]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Power of Merlin Megaways — Tabela & Regras
                </h2>
                <p className="text-xs text-[#8B95A5]">
                  Até 117.649 Formas • RTP 96,08% • Ganho Máximo {MERLIN_MAX_WIN_MULTIPLIER.toLocaleString('pt-PT')}×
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

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {/* Special Features */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="neo-glass rounded-xl p-3">
                  <img
                    src={MERLIN_SPRITE_URLS.lightning}
                    alt="Raio"
                    className="h-12 w-12 object-contain"
                  />
                  <h3 className="mt-2 font-bold text-[#7DF9FF]">Raio (Lightning Bolt)</h3>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Aparece exclusivamente no rolo horizontal superior. Transforma todas as instâncias de 1 símbolo pagante nos rolos 2, 3, 4 e 5 em Wilds — e re-dispara sempre que deslizar para nova posição numa cascata!
                  </p>
                </div>
                <div className="neo-glass rounded-xl p-3">
                  <img
                    src={MERLIN_SPRITE_URLS.wild}
                    alt="Wild"
                    className="h-12 w-12 object-contain"
                  />
                  <h3 className="mt-2 font-bold text-[#FB7185]">Orbe Flamejante WILD</h3>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Aparece nos rolos 2, 3, 4, 5 e 6 (incluindo o rolo superior) e substitui todos os símbolos pagantes exceto Scatter e Raio.
                  </p>
                </div>
                <div className="neo-glass rounded-xl p-3">
                  <img
                    src={MERLIN_SPRITE_URLS.scatter}
                    alt="Scatter"
                    className="h-12 w-12 object-contain"
                  />
                  <h3 className="mt-2 font-bold text-[#FFE484]">Livro SCATTER & Gamble</h3>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    4–9 Scatters dão 10–30 Rodadas Grátis (4=10, 5=14, 6=18, 7=22, 8=26, 9=30) com Roda de Gamble, multiplicador global progressivo (+1×/cascata sem reset) e retrigger de +{MERLIN_RETRIGGER_SPINS} FS com {MERLIN_RETRIGGER_SCATTERS}+ Scatters.
                  </p>
                </div>
              </div>

              {/* Paytable Grid */}
              <div>
                <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#E5B84B]">
                  Pagamentos por Forma (× Aposta Base)
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {REGULAR_MERLIN_SYMBOLS.map((symId) => {
                    const def = MERLIN_SYMBOLS[symId];
                    const rows = Object.entries(def.payouts).sort(
                      (a, b) => Number(b[0]) - Number(a[0])
                    );
                    return (
                      <div key={symId} className="neo-glass rounded-xl p-2.5 text-center">
                        <img
                          src={MERLIN_SPRITE_URLS[symId]}
                          alt={def.name}
                          className="mx-auto h-12 w-12 object-contain"
                        />
                        <div className="mt-1 text-[11px] font-bold text-white">
                          {def.name}
                        </div>
                        <div className="tabular mt-1 space-y-0.5 text-[10px] text-[#CBD5E1]">
                          {rows.map(([cnt, mult]) => (
                            <div key={cnt} className="flex justify-between px-1">
                              <span className="text-[#8B95A5]">{cnt}×</span>
                              <span className="font-bold text-[#FFE484]">{mult}×</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scatter Table */}
              <div className="neo-glass rounded-xl p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#7DF9FF]">
                  Tabela de Rodadas Grátis (Scatters)
                </div>
                <div className="tabular mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {Object.entries(SCATTER_FREE_SPINS_TABLE).map(([sc, fs]) => (
                    <div
                      key={sc}
                      className="rounded-lg border border-white/[0.08] bg-[#060913]/80 p-2 text-center"
                    >
                      <div className="text-[10px] text-[#8B95A5]">{sc} Scatters</div>
                      <div className="font-extrabold text-[#FFE484]">{fs} FS</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Missions Quick Drawer */}
      {showMissionsDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setShowMissionsDrawer(false)}
        >
          <div
            className="glass-panel flex h-full w-full max-w-sm flex-col border-l border-white/[0.1] bg-[#0A1024] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[#00E5FF]" />
                <h3 className="text-sm font-bold text-white">Missões Diárias</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMissionsDrawer(false)}
                className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto">
              {missions.map((m) => {
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                return (
                  <div key={m.uid} className="neo-glass rounded-xl p-3 text-xs">
                    <div className="font-bold text-white">{m.title}</div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="neo-xp-fill h-full rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="tabular text-[#8B95A5]">
                        {formatMissionProgress(m)}
                      </span>
                      {m.completed && !m.claimed ? (
                        <button
                          disabled={tournament}
                          type="button"
                          onClick={() => {
                            const r = claimMission(m.uid);
                            if (r.ok) audioManager.play('free_spins_trigger');
                          }}
                          className="btn-primary-emerald rounded-lg px-2.5 py-1 text-[10px] font-bold"
                        >
                          Resgatar
                        </button>
                      ) : m.claimed ? (
                        <span className="text-[#10B981]">Concluída</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {allMissionsClaimed && !dailyChestClaimed && (
                <button
                  disabled={tournament}
                  type="button"
                  onClick={() => {
                    const r = claimDailyChest();
                    if (r.ok) audioManager.play('big_win');
                  }}
                  className="btn-vip-gold w-full rounded-xl py-2.5 text-xs font-extrabold"
                >
                  Abrir Baú Diário
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
