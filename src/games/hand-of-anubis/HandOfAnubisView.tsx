import { formatMissionProgress } from '../../core/formatMoney';
import { formatCount } from '../../core/formatMoney';
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import {
  ArrowLeft,
  Gem,
  Gift,
  History,
  Info,
  Minus,
  Plus,
  Repeat,
  RotateCw,
  Square,
  Target,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import {
  AUTO_SPIN_OPTIONS,
  consumeAutoSpin,
  formatAutoSpinBadge,
  isAutoSpinInfinite,
} from '../../core/autoSpin';
import { BetValueInput } from '../../core/BetValueInput';
import { useBetLadder } from '../../core/useBetLadder';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { formatHudAmount, formatPopupAmount } from '../../core/formatMoney';
import { showMaxWin } from '../../core/PrizeDialog';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { missionReward } from '../../core/progression/vipConfig';
import {
  formatCoins,
  formatCompactCoins as compact,
  type SlotViewProps,
} from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { JUDGMENT_BLOCK_ART, SYMBOL_ART } from './assets';
import { anubisSfx } from './audio/anubisSfx';
import { MATH_CONFIG } from './config/mathConfig';
import { resolveBaseSpin, type BonusKind } from './engine/spinResolver';
import './hand-of-anubis.css';
import { easeOutCubic, winAlert, type WinSource } from './motion/motion';
import { StepRunner } from './motion/StepRunner';
import {
  buildBaseSpinSteps,
  buildJudgmentRespinSteps,
  buildUnderworldSpinSteps,
} from './motion/timeline';
import { AnubisStage } from './renderer/AnubisStage';
import {
  MODE_COST,
  MODE_NAMES,
  placeBet,
  prepareAndSettleRound,
  type PlayOption,
} from './round';
import { Rules } from './Rules';
import { roundCoinAmount } from '../../core/roundCoins.ts';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

const BUY_DEALS: ReadonlyArray<{
  key: BonusKind;
  icon: string;
  title: string;
  desc: string;
}> = [
  {
    key: 'underworld',
    icon: SYMBOL_ART.green_orb ?? '',
    title: 'Underworld Bonus',
    desc: '10 Free Spins · Colunas multiplicadoras + Green Orbs (+3 FS)',
  },
  {
    key: 'judgment',
    icon: JUDGMENT_BLOCK_ART.crusher ?? '',
    title: 'Judgment Bonus',
    desc: 'Hold & Win · 3 Respins · Skulls, Ice Blocks & Crusher',
  },
];

function CoinText({ value }: { value: number }) {
  const narrow = formatHudAmount(value, { compact: true });
  const wide = formatHudAmount(value, { compact: false });
  return (
    <span className="whitespace-nowrap" title={wide.full}>
      <span className="lg:hidden">{narrow.display}</span>
      <span className="hidden lg:inline">{wide.display}</span>
    </span>
  );
}

export function HandOfAnubisView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: Props) {
  const { round, balance, tournament } = useSlotRound(game.id);
  const vouchers = useProgressionStore((s) => s.bonusVouchers);
  const superVouchers = useProgressionStore((s) => s.superVouchers);
  const missions = useProgressionStore((s) => s.missions);
  const dailyChestClaimed = useProgressionStore((s) => s.dailyChestClaimed);
  const claimMission = useProgressionStore((s) => s.claimMission);
  const claimDailyChest = useProgressionStore((s) => s.claimDailyChest);
  const diamonds = useWalletStore((s) => s.diamonds);

  const [betIndex, setBetIndex] = useState(3);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(0);
  const ladder = useBetLadder(game, { round, betIndex, setBetIndex, idle: !busy && auto <= 0 && !round.recovery });
  const steps = ladder.steps;
  const currentIndex = Math.min(Math.max(0, steps.length - 1), betIndex);
  const bet = round.fixedBet ?? steps[currentIndex] ?? 20;

  const [turbo, setTurbo] = useState(false);
  const [autoMenu, setAutoMenu] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'shop' | 'info' | 'bet' | 'missions' | null>(null);
  const [buySelection, setBuySelection] = useState<BonusKind>('underworld');
  const [stageReady, setStageReady] = useState(false);
  const [stageError, setStageError] = useState(false);

  const [shownBalance, setShownBalance] = useState(balance);
  const [won, setWon] = useState(0);
  const [bonusTotal, setBonusTotal] = useState<number | null>(null);
  const [bonusCounter, setBonusCounter] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('5×6 Cluster Pays • Soul Orbs até 9.999×');
  const [banner, setBanner] = useState<{ kind: BonusKind; subtitle: string; title: string } | null>(
    null,
  );

  const [alert, setAlert] = useState<ReturnType<typeof winAlert>>(null);
  const amountRef = useRef<HTMLSpanElement>(null);
  const exactAmountRef = useRef<HTMLSpanElement>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<AnubisStage | null>(null);
  const runnerRef = useRef<StepRunner>(new StepRunner(false));
  const mountedRef = useRef(true);
  const lockRef = useRef(false);
  const nextAutoDelayRef = useRef(180);

  const locked = busy || auto > 0 || !!round.recovery;
  const completedMissions = missions.filter((m) => m.completed).length;
  const claimableMissions = missions.some((m) => m.completed && !m.claimed);

  useEffect(() => {
    onBusyChange?.(locked);
  }, [locked, onBusyChange]);

  // Sync mute indicator with global audioManager
  useEffect(() => {
    mountedRef.current = true;
    const unsub = audioManager.subscribe((s) => setMuted(s.muted));
    return () => {
      mountedRef.current = false;
      unsub();
    };
  }, []);

  // Mount PixiJS hybrid stage once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const runner = new StepRunner(turbo);
    runnerRef.current = runner;

    const stage = new AnubisStage(host, () => {
      if (lockRef.current && runnerRef.current.requestSkip() === 'spin') {
        stage.snapInFlight();
      }
    });
    stageRef.current = stage;

    const idleSpin = resolveBaseSpin({ baseBet: 20, seed: 'hand-of-anubis-preview-1' });
    let cancelled = false;
    stage
      .init(idleSpin.finalGrid)
      .then(() => {
        if (!cancelled && mountedRef.current) setStageReady(true);
      })
      .catch(() => {
        if (!cancelled && mountedRef.current) setStageError(true);
      });

    return () => {
      cancelled = true;
      runner.dispose();
      stage.destroy();
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close modals on Escape
  useEffect(() => {
    if (!modal && !autoMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal(null);
        setAutoMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, autoMenu]);

  const handleSpaceAction = useEffectEvent(() => {
    if (modal || autoMenu || !stageReady) return;
    if (lockRef.current) {
      if (runnerRef.current.requestSkip() === 'spin') {
        stageRef.current?.snapInFlight();
      }
      return;
    }
    if (auto > 0) {
      setAuto(0);
      return;
    }
    void play('base', false);
  });

  // Immediate Spacebar responsiveness: skip while spinning, start next spin when idle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (!lockRef.current && target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON')) {
        return;
      }
      e.preventDefault();
      handleSpaceAction();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function play(mode: PlayOption = 'base', useVoucher = false) {
    const stage = stageRef.current;
    const runner = runnerRef.current;
    if (!stage || !stage.isReady() || lockRef.current) return;
    if (round.recovery && mode !== 'base') return;

    lockRef.current = true;
    try {
      const recovering = !!round.recovery;
      if (!recovering && !placeBet(round, mode, bet, useVoucher)) {
        setModal(null);
        setAuto(0);
        setStatusMessage(useVoucher ? 'Voucher indisponível' : 'Saldo insuficiente');
        if (!useVoucher && !tournament) onOpenRefill();
        return;
      }

      setBusy(true);
      setModal(null);
      setAutoMenu(false);
      round.report(0);
      setWon(0);
      setBonusTotal(null);
      setBonusCounter(null);
      setStatusMessage(mode === 'base' ? 'A girar…' : `Compra ${MODE_NAMES[mode]}…`);

      const stake = recovering || useVoucher ? 0 : MODE_COST[mode] * bet;
      const afterBet = Math.max(0, balance - stake);
      setShownBalance(afterBet);

      const prepared = prepareAndSettleRound(round, mode, bet);
      const { full, baseWin, bonusWin, totalPaid, coinBoost, maxWinReached } = prepared;

      const announce = async (source: WinSource, amount: number) => {
        const feedback = winAlert(source, amount, full.baseBet, runner.isTurbo());
        if (!feedback || runner.isDisposed()) return;
        setStatusMessage(feedback.title);
        setAlert(feedback);
        switch (feedback.tier) {
          case 'regular': audioManager.play('coin_tick'); break;
          case 'big': audioManager.playWinFanfare('big'); break;
          case 'mega': audioManager.playWinFanfare('mega'); break;
          case 'super': audioManager.playWinFanfare('sensational'); break;
          case 'legendary':
            audioManager.play('sensational_win', { rate: 0.82 });
            anubisSfx.bonusTransition('judgment');
            break;
        }
        const targetDisplay = formatPopupAmount(amount, {
          variant: feedback.tier === 'regular' ? 'regular' : 'hero',
          scaleReferenceValue: amount,
        });
        await runner.present(feedback.duration, elapsed => {
          const current = amount * easeOutCubic(elapsed / feedback.countDuration);
          if (amountRef.current) {
            amountRef.current.textContent = targetDisplay.isCompact
              ? compact(current)
              : formatCoins(current);
          }
          if (exactAmountRef.current && targetDisplay.isCompact) {
            exactAmountRef.current.textContent = formatCoins(current);
          }
        });
        if (mountedRef.current) setAlert(null);
      };

      // --- 1. Base Spin Animation ---
      stage.setTheme('base');
      audioManager.play('spin_start');
      const baseSteps = buildBaseSpinSteps(full.base);

      const baseOk = await runner.run(baseSteps, async (step, ctx) => {
        await stage.playStep(step, ctx.profile, {
          formatAmount: (v) => compact(v * coinBoost),
          onCascadeWin: (_stepWin, cumWin) => {
            const boosted = roundCoinAmount(cumWin * coinBoost);
            round.report(boosted);
            setWon(boosted);
            setShownBalance(afterBet + boosted);
          },
        });
        if (step.kind === 'cascade_win') {
          await ctx.wait(ctx.profile.betweenCascades);
        } else if (step.kind === 'scatter_trigger') {
          await ctx.wait(ctx.profile.scatterTriggerHold);
        }
      });
      if (!baseOk || !mountedRef.current) return;

      round.report(baseWin);
      setWon(baseWin);
      setShownBalance(afterBet + baseWin);
      await announce('base', baseWin);
      if (!mountedRef.current) return;

      // --- 2. Bonus Session (Underworld or Judgment) ---
      if (full.bonus !== null) {
        stopTurboOnAutoBonus(auto > 0, turbo, () => { setTurbo(false); runnerRef.current.setTurbo(false); });
        setAuto(0);
        const bonusKind: BonusKind =
          full.bonus.kind === 'underworld_session' ? 'underworld' : 'judgment';

        audioManager.switchBgmTrack('zeus-hades-fs');
        audioManager.play('free_spins_trigger');
        anubisSfx.bonusTransition(bonusKind);
        runner.beginSpin();
        stage.setTheme(bonusKind, runner.currentProfile().bonusBannerHold);

        setBanner({
          kind: bonusKind,
          subtitle: bonusKind === 'underworld' ? '3 SCATTERS · BÓNUS ATIVADO' : '4+ SCATTERS · BÓNUS ATIVADO',
          title: bonusKind === 'underworld' ? 'UNDERWORLD · 10 FREE SPINS' : 'JUDGMENT · 3 RESPINS',
        });
        await runner.waitOverlay(runner.currentProfile().bonusBannerHold);
        if (!mountedRef.current) return;
        setBanner(null);

        setBonusTotal(0);

        if (full.bonus.kind === 'underworld_session') {
          let runningBonus = 0;
          for (const uwSpin of full.bonus.spins) {
            if (!mountedRef.current || runner.isDisposed()) return;
            let fsLeft = uwSpin.freeSpinsRemainingBefore;
            const showRemaining = () => {
              setBonusCounter(`UW · ${fsLeft} FS`);
              setStatusMessage(`Underworld · FS ${uwSpin.spinIndex + 1} (${fsLeft} restantes)`);
            };
            showRemaining();
            audioManager.play('spin_start');

            const uwSteps = buildUnderworldSpinSteps(uwSpin, runningBonus);
            const ok = await runner.runBonusSpin(uwSteps, async (step, ctx) => {
              await stage.playStep(step, ctx.profile, {
                formatAmount: (v) => compact(v * coinBoost),
                onCascadeWin: (_sw, cum) => {
                  const boosted = roundCoinAmount(cum * coinBoost);
                  setBonusTotal(boosted);
                  round.report(baseWin + boosted);
                  setWon(baseWin + boosted);
                  setShownBalance(afterBet + baseWin + boosted);
                },
                onFreeSpinsAwarded: (added) => {
                  fsLeft += added;
                  showRemaining();
                },
              });
            }, async () => {
              if (!mountedRef.current) return;
              runningBonus = roundCoinAmount((runningBonus + uwSpin.totalWin));
              const boostedRun = roundCoinAmount(runningBonus * coinBoost);
              setBonusTotal(boostedRun);
              round.report(baseWin + boostedRun);
              setWon(baseWin + boostedRun);
              setShownBalance(afterBet + baseWin + boostedRun);
              await announce('underworld', roundCoinAmount(uwSpin.totalWin * coinBoost));
            });
            if (!ok || !mountedRef.current) return;
          }
        } else {
          // Judgment Hold & Win: always enters with [1, 1, 1, 1, 1] tops and 0x board before Respin 1
          stage.enterJudgmentBoard(full.bonus.initialTops, MATH_CONFIG.judgmentRespins);
          let displayedBoardMult = 0;
          for (const respin of full.bonus.respins) {
            if (!mountedRef.current || runner.isDisposed()) return;
            setBonusCounter(`JD · ${respin.respinsBefore}/3`);
            setStatusMessage(
              `Judgment · Respin ${respin.respinIndex + 1} · Tabuleiro ${displayedBoardMult}×`,
            );
            audioManager.play('spin_start');

            const jdSteps = buildJudgmentRespinSteps(respin);
            const ok = await runner.runBonusSpin(jdSteps, async (step, ctx) => {
              await stage.playStep(step, ctx.profile, {
                formatAmount: (v) => compact(v * coinBoost),
                onBoardMultiplier: (mult) => {
                  displayedBoardMult = mult;
                  setStatusMessage(
                    `Judgment · Respin ${respin.respinIndex + 1} · Tabuleiro ${mult}×`,
                  );
                  const currentWin = roundCoinAmount(mult * full.baseBet * coinBoost);
                  setBonusTotal(currentWin);
                  round.report(baseWin + currentWin);
                  setWon(baseWin + currentWin);
                  setShownBalance(afterBet + baseWin + currentWin);
                },
              });
              if (step.kind === 'judgment_settle') {
                setBonusCounter(`JD · ${respin.respinsAfter}/3`);
              }
            });
            if (!ok || !mountedRef.current) return;
          }
        }

        // Restore Base Game BGM & visual theme after bonus summary
        audioManager.switchBgmTrack('zeus-hades');

        const summary = full.bonus.kind === 'underworld_session'
          ? `${full.bonus.freeSpinsPlayed} jogadas grátis · ${full.bonus.columnsActivated}/5 colunas`
          : `${full.bonus.respins.length} respins · Tabuleiro ${full.bonus.boardMultiplier}×`;
        if (bonusWin >= MATH_CONFIG.winTiers.big * full.baseBet) {
          await announce(bonusKind === 'underworld' ? 'underworld_total' : 'judgment_total', bonusWin);
        }
        if (!mountedRef.current) return;
        runner.beginSpin();
        const exitDuration = runner.currentProfile().bonusExitSettle;
        stage.setTheme('base', exitDuration);
        stage.setStaticGrid(full.base.finalGrid, 'base');
        setBonusCounter(null);
        setBanner({
          kind: bonusKind,
          subtitle: `${bonusKind} · ${summary}`,
          title: `Total do bónus · ${formatPopupAmount(bonusWin).primary}`,
        });
        await runner.waitOverlay(exitDuration);
        if (!mountedRef.current) return;
        setBanner(null);
      }

      // --- 3. Celebrations & Final Settlement ---
      round.report(totalPaid);
      setWon(totalPaid);
      setShownBalance(afterBet + totalPaid);

      if (maxWinReached) {
        setAuto(0);
        await showMaxWin(
          game.title,
          MATH_CONFIG.maxWinMultiplier,
          totalPaid,
          full.bonus !== null,
          runner.isTurbo() ? 1000 : 2550,
        );
        if (!tournament) round.finish(full.baseBet);
        setStatusMessage('MAX WIN 10.000× ATINGIDO!');
      } else if (full.bonus === null) {
        const mult = totalPaid / full.baseBet;
        setStatusMessage(
          totalPaid > 0
            ? `Ganho ${compact(totalPaid)} (${formatCount(mult)}×)`
            : '5×6 Cluster Pays • Soul Orbs até 9.999×',
        );
      } else {
        setStatusMessage(`Total da ronda: ${compact(totalPaid)}`);
      }

      if (tournament) {
        round.finish(full.baseBet);
      }

      if (auto > 0) {
        setAuto((n) => consumeAutoSpin(n));
      }

      const prof = runner.currentProfile();
      nextAutoDelayRef.current = totalPaid > 0 ? prof.afterWinPause : prof.afterLossPause;
    } finally {
      lockRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
        setAlert(null);
        setBanner(null);
      }
    }
  }

  useResumeRound(stageReady, round, () => play('base', false));

  const runAutoTick = useEffectEvent(() => {
    if (auto <= 0 || busy || modal || !stageReady || round.recovery || document.hidden) return;
    void play('base', false);
  });

  useEffect(() => {
    if (auto <= 0) return;
    const onVis = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', onVis);
    const timer =
      !busy && !modal && stageReady
        ? window.setTimeout(runAutoTick, nextAutoDelayRef.current)
        : undefined;
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [auto, busy, modal, stageReady]);

  const adjustBet = (delta: number) => {
    setBetIndex(Math.min(Math.max(maxAffordableIndex, delta < 0 ? currentIndex : 0), Math.max(0, currentIndex + delta)));
  };

  const toggleTurbo = () => {
    const next = !turbo;
    setTurbo(next);
    runnerRef.current.setTurbo(next);
    audioManager.play('click');
  };

  const displayBalance = busy && !round.battleOption ? shownBalance : balance;
  const activeInventory = buySelection === 'judgment' ? superVouchers : vouchers;

  const shopFactor = modal === 'shop' ? MODE_COST[buySelection] : 1;
  const maxAffordableIndex = ladder.limitIndex(shopFactor);
  const selectMaxBet = () => {
    if (locked || tournament) return;
    audioManager.play('click');
    ladder.selectMax(shopFactor);
  };

  const betControls = (
    <div className="hoa-bet">
      <button
        type="button"
        className="btn-ghost-dark"
        aria-label="Diminuir aposta"
        disabled={locked || tournament || currentIndex === 0}
        onClick={() => adjustBet(-1)}
      >
        <Minus />
      </button>
      <button
        type="button"
        className="hoa-value tabular"
        aria-label="Selecionar aposta"
        title={formatCoins(round.fixedBet ?? ladder.selected)}
        disabled={locked || tournament}
        onClick={() => setModal('bet')}
      >
        {compact(bet)}
      </button>
      <button
        type="button"
        className="btn-ghost-dark"
        aria-label="Aumentar aposta"
        disabled={locked || tournament || currentIndex >= maxAffordableIndex}
        onClick={() => adjustBet(1)}
      >
        <Plus />
      </button>
      <button
        type="button"
        className="hoa-max-btn"
        data-active={ladder.atMax(shopFactor) ? 'true' : 'false'}
        aria-label="Aposta máxima"
        title="Selecionar a maior aposta coberta pelo saldo"
        disabled={locked || tournament}
        onClick={selectMaxBet}
      >
        MAX
      </button>
    </div>
  );

  return (
    <div className="hoa bg-night text-white">
      {autoMenu && <div className="absolute inset-0 z-10" onClick={() => setAutoMenu(false)} />}

      {/* Top Bar */}
      <header
        inert={!!modal}
        className="flex min-w-0 items-center justify-between gap-1 border-b border-[#E5B84B]/20 bg-night/95 px-2 backdrop-blur-md sm:gap-2 sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            className="btn-ghost-dark h-8 shrink-0 rounded-lg px-2 text-xs font-semibold sm:px-2.5"
            aria-label="Voltar ao lobby"
            disabled={locked}
            onClick={onExitToLobby}
          >
            <ArrowLeft />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1 className="truncate text-[11px] font-bold tracking-tight text-white sm:text-sm">
            HAND OF ANUBIS{' '}
            <span className="ml-1 hidden rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] text-[#6EE7B7] ring-1 ring-[#10B981]/35 sm:inline-block">
              5×6 CLUSTER
            </span>
          </h1>
        </div>

        <div className="hoa-pill rounded-lg border border-white/[0.08] bg-[#060913]/65 px-3 py-1 text-xs font-medium text-[#CBD5E1]">
          {bonusCounter ? `${bonusCounter} • ${statusMessage}` : statusMessage}
        </div>

        <div className="hoa-tools flex shrink-0 items-center gap-1 text-xs font-semibold sm:gap-1.5">
          <div
            className="tabular hidden h-8 items-center gap-1 rounded-lg border border-[#00E5FF]/20 bg-[#0A1224]/80 px-2.5 text-white sm:flex"
            title="Diamantes"
          >
            <Gem className="text-[#00E5FF]" />
            {diamonds}
          </div>
          <button
            type="button"
            aria-label="Missões diárias"
            disabled={locked}
            onClick={() => setModal('missions')}
            className={
              'tabular h-7 rounded-lg border px-1.5 text-[10px] sm:h-8 sm:px-2.5 sm:text-[11px] ' +
              (claimableMissions
                ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                : 'btn-ghost-dark')
            }
          >
            <Target />
            {completedMissions}/{missions.length}
          </button>
          <button
            type="button"
            aria-label="Regras"
            title="Tabela de pagamentos e regras"
            className="btn-ghost-dark h-7 w-7 rounded-lg sm:h-8 sm:w-8"
            disabled={locked}
            onClick={() => setModal('info')}
          >
            <Info />
          </button>
          <button
            type="button"
            aria-label="Histórico"
            className="btn-ghost-dark h-7 w-7 rounded-lg sm:h-8 sm:w-8"
            disabled={locked || tournament}
            onClick={onOpenHistory}
          >
            <History />
          </button>
          <button
            type="button"
            aria-label="Som"
            aria-pressed={!muted}
            className="btn-ghost-dark h-7 w-7 rounded-lg sm:h-8 sm:w-8"
            onClick={() => audioManager.toggleMute()}
          >
            {muted ? <VolumeX className="text-muted" /> : <Volume2 className="text-[#10B981]" />}
          </button>
          <button
            type="button"
            className="btn-vip-gold h-7 rounded-lg px-2 text-[11px] sm:h-8 sm:px-2.5 sm:text-xs"
            aria-label="Compra de Bónus"
            disabled={!stageReady || locked || tournament}
            onClick={() => setModal('shop')}
          >
            <Gift />
            <span className="hidden min-[440px]:inline">Bónus</span>
          </button>
        </div>
      </header>

      {/* PixiJS Hybrid Stage */}
      <main>
        <div ref={hostRef} className="hoa-canvas-host" />
        {!stageReady && (
          <div className="hoa-banner" role="status">
            <small>HAND OF ANUBIS</small>
            <strong>{stageError ? 'Erro ao iniciar WebGL' : 'A despertar o Templo…'}</strong>
          </div>
        )}
        {banner && (
          <div
            className={`hoa-banner ${banner.kind === 'underworld' ? 'is-underworld' : 'is-judgment'}`}
            role="status"
          >
            <small>{banner.subtitle}</small>
            <strong>{banner.title}</strong>
          </div>
        )}
        {alert && (() => {
          const popupFmt = formatPopupAmount(alert.amount, {
            variant: alert.tier === 'regular' ? 'regular' : 'hero',
            scaleReferenceValue: alert.amount,
          });
          return (
            <div className={`hoa-celebration is-${alert.tier}`} role="status" aria-live="polite">
              {alert.tier !== 'regular' && (
                <div className="hoa-rays" aria-hidden="true">
                  {Array.from({ length: 20 }, (_, i) => (
                    <i key={i} style={{ transform: `rotate(${18 * i}deg)`, animationDelay: `-${i * 137}ms` }} />
                  ))}
                </div>
              )}
              <div className="hoa-celebration-panel" title={popupFmt.full}>
                {alert.tier === 'legendary' && <img src={SYMBOL_ART.epic_anubis_mult} alt="" />}
                <small>{alert.label}</small>
                <strong>{alert.title}</strong>
                <span
                  className="hoa-celebration-amount"
                  style={{ fontSize: popupFmt.fontSizeCss }}
                  aria-hidden="true"
                  ref={amountRef}
                >
                  {popupFmt.isCompact ? '0' : '0,00'}
                </span>
                {popupFmt.isCompact && (
                  <span
                    className="hoa-celebration-exact"
                    style={{ fontSize: popupFmt.secondaryFontSizeCss }}
                    aria-hidden="true"
                    ref={exactAmountRef}
                  >
                    0,00
                  </span>
                )}
                <span className="sr-only">{popupFmt.full}</span>
              </div>
            </div>
          );
        })()}
      </main>

      {/* Bottom HUD Bar */}
      <footer inert={!!modal} className="vip-hud-bar relative z-20">
        <div className="hoa-console mx-auto max-w-6xl">
          <div className="hoa-readouts">
            <div className="hoa-balance">
              <small>Saldo <span className="virtual-tag">FUN</span></small>
              <button
                type="button"
                className="tabular font-bold text-white"
                title={formatCoins(busy || tournament ? displayBalance : ladder.balance)}
                disabled={locked || tournament}
                onClick={onOpenRefill}
              >
                <CoinText value={displayBalance} />
              </button>
            </div>
            <div>
              <small>Aposta</small>
              {betControls}
            </div>
            <div className="hoa-win">
              <small role="status">{statusMessage}</small>
              <div className="flex flex-wrap items-baseline justify-center gap-x-1.5">
                <small>{bonusTotal !== null ? 'Total' : 'Ganho'}</small>
                <span
                  className={
                    'tabular hoa-amount ' + (won > 0 ? 'text-[#FFE484]' : 'text-[#8B95A5]')
                  }
                >
                  <CoinText value={won} />
                </span>
              </div>
              {bonusTotal !== null && (
                <div className="hoa-running-total">
                  Bónus · <CoinText value={bonusTotal} />
                </div>
              )}
            </div>
          </div>

          <div className="hoa-actions flex items-center gap-1.5 text-xs font-semibold sm:gap-2">
            <button
              type="button"
              className={
                'h-10 rounded-lg border px-3 ' +
                (turbo
                  ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'btn-ghost-dark')
              }
              aria-pressed={turbo}
              onClick={toggleTurbo}
            >
              <Zap />
              Turbo
            </button>

            <div className="relative">
              {auto > 0 ? (
                <button
                  type="button"
                  className="tabular h-10 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-white"
                  aria-label="Parar Auto"
                  onClick={() => setAuto(0)}
                >
                  <Square className="fill-white" />
                  {formatAutoSpinBadge(auto)}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-ghost-dark h-10 rounded-lg px-3"
                  aria-expanded={autoMenu}
                  disabled={busy || !stageReady}
                  onClick={() => setAutoMenu((v) => !v)}
                >
                  <Repeat />
                  Auto
                </button>
              )}
              {autoMenu && (
                <div
                  className="glass-panel absolute right-0 bottom-12 z-20 w-44 rounded-xl p-2"
                  role="group"
                  aria-label="Rodadas automáticas"
                >
                  <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-muted">
                    Rodadas Automáticas
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {AUTO_SPIN_OPTIONS.map((count) => (
                      <button
                        key={String(count)}
                        type="button"
                        className={
                          'tabular rounded-lg bg-white/[0.06] py-2 font-bold text-white hover:bg-coral hover:text-night ' +
                          (isAutoSpinInfinite(count) ? 'col-span-2' : '')
                        }
                        onClick={() => {
                          setAutoMenu(false);
                          nextAutoDelayRef.current = 0;
                          setAuto(count);
                        }}
                      >
                        {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="Rodar"
              className="hoa-spin btn-primary-emerald h-10 rounded-lg px-5 text-sm font-bold md:h-11 md:px-6"
              disabled={!stageReady || Boolean(bonusCounter) || (!busy && (auto > 0 || autoMenu || !!round.recovery))}
              onClick={() => {
                if (busy) {
                  if (runnerRef.current.requestSkip() === 'spin') {
                    stageRef.current?.snapInFlight();
                  }
                } else {
                  void play('base', false);
                }
              }}
            >
              <RotateCw className={busy ? 'animate-spin' : ''} />
              {bonusCounter ?? (busy ? 'SALTAR' : 'RODAR')}
            </button>
          </div>
        </div>
      </footer>

      {/* Missions Popover */}
      {modal === 'missions' && (
        <div className="hoa-overlay" onClick={() => setModal(null)}>
          <div
            className="glass-panel absolute right-3 top-14 w-[300px] max-w-[calc(100%-24px)] overflow-auto rounded-2xl p-3.5 text-xs"
            style={{ maxHeight: 'calc(100% - 64px)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Missões diárias"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between font-bold uppercase tracking-wider">
              <span>
                Missões diárias ({completedMissions}/{missions.length})
              </span>
              <button type="button" aria-label="Fechar missões" onClick={() => setModal(null)} className="p-1">
                <X />
              </button>
            </div>
            {missions.map((m) => {
              const reward = missionReward(m, useProgressionStore.getState());
              return (
                <div key={m.uid} className="mt-2 rounded-xl border border-white/10 bg-night/80 p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    {m.title}
                    {m.claimed ? (
                      <span className="text-[10px] text-emerald-400">Resgatada</span>
                    ) : m.completed ? (
                      <button
                        type="button"
                        className="btn-primary-emerald rounded-md px-2 py-1 text-[10px]"
                        disabled={tournament}
                        onClick={() => {
                          if (claimMission(m.uid).ok) audioManager.play('free_spins_trigger');
                        }}
                      >
                        Resgatar
                      </button>
                    ) : (
                      <span className="whitespace-nowrap text-[10px] text-[#E5B84B]">
                        +{compact(reward.coins)} / +{reward.diamonds}◆
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="neo-xp-track h-1.5 flex-1 overflow-hidden rounded-full">
                      <div
                        className={'h-full rounded-full ' + (m.completed ? 'bg-[#10B981]' : 'neo-xp-fill')}
                        style={{ width: Math.min(100, (m.progress / m.target) * 100) + '%' }}
                      />
                    </div>
                    <span className="tabular text-[10px] text-muted">
                      {formatMissionProgress(m)}
                    </span>
                  </div>
                </div>
              );
            })}
            {!dailyChestClaimed && missions.length > 0 && missions.every((m) => m.claimed) && (
              <button
                type="button"
                className="btn-vip-gold mt-2 w-full rounded-xl py-2 font-bold"
                disabled={tournament}
                onClick={() => {
                  if (claimDailyChest().ok) audioManager.play('big_win');
                }}
              >
                Abrir Baú Diário
              </button>
            )}
          </div>
        </div>
      )}

      {/* Shop / Bet / Rules Modals */}
      {modal && modal !== 'missions' && (
        <div className="hoa-overlay" onClick={() => setModal(null)}>
          <section
            className="glass-panel hoa-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hoa-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="hoa-close btn-ghost-dark"
              aria-label="Fechar"
              onClick={() => setModal(null)}
            >
              <X />
            </button>
            <h2 id="hoa-modal-title">
              {modal === 'info'
                ? 'Regras & Pagamentos — Hand of Anubis'
                : modal === 'bet'
                  ? 'Selecionar Aposta Base'
                  : 'Compra de Bónus'}
            </h2>

            {modal === 'info' && <Rules />}

            {modal === 'bet' && (
              <>
                <div className="mb-3 mt-6 flex justify-center text-sm">
                  <BetValueInput
                    autoEdit
                    title={formatCoins(round.fixedBet ?? ladder.selected)}
                    className="hoa-value tabular"
                    onCommit={(value) => {
                      const error = ladder.applyCustomBet(value);
                      if (!error) setModal(null);
                      return error;
                    }}
                  >
                    {compact(bet)}
                  </BetValueInput>
                </div>
                <div className="hoa-steps">
                  {steps.slice(0, ladder.maxIndex + 1).map((n, i) => (
                    <button
                      key={ladder.exact[i]}
                      type="button"
                      aria-pressed={bet === n}
                      onClick={() => {
                        setBetIndex(i);
                        setModal(null);
                      }}
                    >
                      {compact(n)}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-center text-xs text-slate-400">
                  Aposta base desde €0,10 · máximo do nível {compact(ladder.cap)}
                </p>
              </>
            )}

            {modal === 'shop' && (
              <div>
                <div className="mb-3 flex items-center justify-center gap-3 text-xs font-semibold">
                  <span>Aposta base</span>
                  {betControls}
                </div>

                {BUY_DEALS.map((deal) => (
                  <button
                    key={deal.key}
                    type="button"
                    className="hoa-deal"
                    aria-pressed={buySelection === deal.key}
                    onClick={() => setBuySelection(deal.key)}
                  >
                    <img alt="" src={deal.icon} />
                    <span>
                      <strong>
                        {deal.title} · {MODE_COST[deal.key]}×
                      </strong>
                      <small>{deal.desc}</small>
                    </span>
                    <b className="tabular">{compact(bet * MODE_COST[deal.key])}</b>
                  </button>
                ))}

                <button
                  type="button"
                  className="btn-primary-emerald mt-2 h-11 w-full rounded-xl text-sm font-bold"
                  disabled={!ladder.covers(MODE_COST[buySelection])}
                  title={formatCoins(ladder.cost(MODE_COST[buySelection]))}
                  onClick={() => void play(buySelection, false)}
                >
                  Comprar {MODE_NAMES[buySelection]} · {compact(bet * MODE_COST[buySelection])}
                </button>

                {activeInventory > 0 && (
                  <button
                    type="button"
                    className="btn-vip-gold mt-2 h-10 w-full rounded-xl text-xs font-bold"
                    onClick={() => void play(buySelection, true)}
                  >
                    Usar Voucher {buySelection === 'judgment' ? 'Super ' : ''}(Grátis) ·{' '}
                    {activeInventory}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
