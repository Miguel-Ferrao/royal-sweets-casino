import {
  ArrowLeft,
  Coins,
  Flame,
  History,
  Info,
  Minus,
  Plus,
  Repeat,
  RotateCw,
  Square,
  Volume2,
  VolumeX,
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
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import { BetValueInput } from '../../core/BetValueInput';
import { useSlotRound } from '../../core/challenges/useSlotRound';
import { formatCoins, formatCompactCoins, formatHudAmount } from '../../core/formatMoney';
import { useViewportMode } from '../../core/hooks/useViewportMode';
import { MaxBetButton } from '../../core/MaxBetButton';
import { multiply } from '../../core/money';
import { roundCoinAmount } from '../../core/roundCoins.ts';
import type { SlotViewProps } from '../../core/types/game';
import { useBetLadder } from '../../core/useBetLadder';
import {
  WinCelebrationModal,
  type WinCelebrationModalProps,
} from '../../core/winCelebration/WinCelebrationModal';
import { resolveWinCelebrationTier } from '../../core/winCelebration/winCelebrationConfig';
import { MATH_CONFIG } from '../wanted-dead-or-a-wild/config/mathConfig';
import {
  BONUS_TO_SCATTER,
  type BonusModeId,
} from '../wanted-dead-or-a-wild/config/symbols';
import { resolveBaseSpin } from '../wanted-dead-or-a-wild/engine/baseGame';
import type {
  CollectCell,
  DeadMansHandSession,
  DuelAtDawnSession,
  DuelReelResult,
  Grid,
  GridPosition,
  LineWin,
  TrainRobberySession,
} from '../wanted-dead-or-a-wild/engine/types';
import { BG_ART, DUEL_REEL_ART, SYMBOL_ART, WIN_BANNER_ART } from './assets';
import { Board, type ActiveDuelDisplay, type ReelMotion } from './Board';
import { BuyBonusModal } from './BuyBonusModal';
import './dust-and-lead.css';
import { buildReelSchedule, TIMING } from './motion';
import {
  BONUS_MODES,
  MODE_COST,
  placeBet,
  prepareAndSettleRound,
  type PlayOption,
} from './round';
import { RulesModal } from './RulesModal';
import { dustSound } from './sound';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

type PrizeState = Omit<WinCelebrationModalProps, 'gameId'>;

type GateState =
  | { kind: 'bonus_intro'; mode: BonusModeId }
  | {
      kind: 'showdown_intro';
      collectedWilds: number;
      effectiveMultiplier: number;
      showdownSpins: number;
    };

interface BonusHudState {
  readonly mode: BonusModeId;
  readonly phase: 'train' | 'duel' | 'collect' | 'showdown';
  readonly spinCurrent: number;
  readonly spinTotal: number;
  readonly stickyCount?: number;
  readonly respinsLeft?: number;
  readonly livesResetFlash?: boolean;
  readonly collectedWilds?: number;
  readonly collectedMult?: number;
  readonly totalWon: number;
}

const STILL_REELS: ReelMotion[] = ['still', 'still', 'still', 'still', 'still'];
const SPIN_REELS: ReelMotion[] = ['spin', 'spin', 'spin', 'spin', 'spin'];
const PREVIEW_GRID: Grid = resolveBaseSpin({
  baseBet: 1,
  seed: 'dust-and-lead-preview-grid',
}).initialGrid;

const EMBERS = [
  { left: '8%', dur: '9s', delay: '-2s' },
  { left: '21%', dur: '11s', delay: '-6s' },
  { left: '36%', dur: '8.5s', delay: '-1s' },
  { left: '54%', dur: '10.5s', delay: '-4s' },
  { left: '72%', dur: '9.5s', delay: '-7s' },
  { left: '88%', dur: '12s', delay: '-3s' },
] as const;

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function pickBannerForWin(multiplier: number, isMaxWin: boolean) {
  if (isMaxWin) {
    return { src: WIN_BANNER_ART.max, alt: 'Ganho Máximo 12.500×', tier: 'max_win' as const };
  }
  const tier = resolveWinCelebrationTier(multiplier, false);
  if (tier === 'legendary' || tier === 'super') {
    return { src: WIN_BANNER_ART.epic, alt: 'Vitória Épica', tier };
  }
  if (tier === 'mega') {
    return { src: WIN_BANNER_ART.mega, alt: 'Mega Vitória', tier };
  }
  if (tier === 'big') {
    return { src: WIN_BANNER_ART.big, alt: 'Grande Vitória', tier };
  }
  return { src: undefined, alt: '', tier };
}

export function DustAndLeadView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
  overlayOpen,
}: Props) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const viewport = useViewportMode();
  const isMobileLandscape = viewport.width > viewport.height && viewport.height <= 540;
  const isCompactFooter = viewport.isCompactFooter && !isMobileLandscape;

  const [betIndex, setBetIndex] = useState(5); // €1,00 default when affordable
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(0);
  const ladder = useBetLadder(game, {
    round,
    betIndex,
    setBetIndex,
    idle: !busy && auto <= 0,
  });
  const steps = ladder.steps;
  const pos = Math.min(betIndex, Math.max(0, steps.length - 1));
  const bet = round.fixedBet ?? steps[pos] ?? game.minBet;
  const maxIdx = ladder.maxIndex;

  // Visual stage state
  const [activeBg, setActiveBg] = useState<'base' | BonusModeId>('base');
  const [grid, setGrid] = useState<Grid>(PREVIEW_GRID);
  const [collectGrid, setCollectGrid] = useState<CollectCell[][] | null>(null);
  const [reelStates, setReelStates] = useState<ReelMotion[]>(STILL_REELS);
  const [tensionReels, setTensionReels] = useState<number[]>([]);
  const [activeDuels, setActiveDuels] = useState<ActiveDuelDisplay[]>([]);
  const [stickyWilds, setStickyWilds] = useState<GridPosition[]>([]);
  const [freshStickyWilds, setFreshStickyWilds] = useState<GridPosition[]>([]);
  const [stickyBadge, setStickyBadge] = useState('FIXO');
  const [hitCells, setHitCells] = useState<GridPosition[]>([]);
  const [scatterCells, setScatterCells] = useState<GridPosition[]>([]);
  const [activeLineWin, setActiveLineWin] = useState<LineWin | null>(null);
  const [vsSumBadges, setVsSumBadges] = useState<number[]>([]);
  const [calloutText, setCalloutText] = useState('');
  const [shake, setShake] = useState(false);

  // Bonus & modal UI state
  const [bonusHud, setBonusHud] = useState<BonusHudState | null>(null);
  const [gate, setGate] = useState<GateState | null>(null);
  const [prize, setPrize] = useState<PrizeState | null>(null);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyMode, setBuyMode] = useState<BonusModeId>('train');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [autoMenu, setAutoMenu] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);

  // HUD readouts synced with reveal progress
  const [won, setWon] = useState(0);
  const [stakeBalance, setStakeBalance] = useState(balance);

  const turboRef = useRef(false);
  const lockRef = useRef(false);
  const mountedRef = useRef(true);
  const gateResolveRef = useRef<(() => void) | null>(null);

  const blocked = busy || auto > 0 || !!prize || !!gate || tournament;

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = audioManager.subscribe((s) => setMuted(s.muted));
    // Warm image cache in background for instant bonus bg & VS expansion transitions
    const preload = [
      ...Object.values(BG_ART),
      DUEL_REEL_ART,
      ...Object.values(WIN_BANNER_ART),
    ];
    for (const src of preload) {
      const img = new Image();
      img.src = src;
    }
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (auto <= 0) return;
    const onVisibility = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [auto]);

  const waitGate = (next: GateState) =>
    new Promise<void>((resolve) => {
      gateResolveRef.current = () => {
        gateResolveRef.current = null;
        setGate(null);
        resolve();
      };
      setGate(next);
    });

  const confirmGate = () => {
    if (!gateResolveRef.current) return;
    audioManager.play('click');
    gateResolveRef.current();
  };

  const celebrate = (
    amount: number,
    opts?: {
      isMaxWin?: boolean;
      bonusSummary?: { title: string; metaLine: string };
    },
  ) => {
    const mult = bet > 0 ? amount / bet : 0;
    const isMax = Boolean(opts?.isMaxWin);
    const picked = pickBannerForWin(mult, isMax);
    if (!opts?.bonusSummary && !isMax && picked.tier === 'summary') return Promise.resolve();

    return new Promise<void>((resume) => {
      setPrize({
        amount,
        multiplier: mult,
        isMaxWin: isMax,
        tierOverride: picked.tier,
        emblemSrc: picked.src,
        emblemAlt: picked.alt,
        kind: opts?.bonusSummary ? 'bonus_summary' : 'celebration',
        titleOverride: opts?.bonusSummary && !picked.src ? opts.bonusSummary.title : undefined,
        metaLine: opts?.bonusSummary?.metaLine,
        ctaLabel: opts?.bonusSummary ? 'Recolher' : 'Continuar',
        onClose: () => {
          setPrize(null);
          resume();
        },
      });
    });
  };

  async function spinReelsTo(targetGrid: Grid, allowVsStrip: boolean) {
    const isTurbo = turboRef.current;
    const t = isTurbo ? TIMING.turbo : TIMING.normal;
    const plan = buildReelSchedule(targetGrid, isTurbo);

    setHitCells([]);
    setScatterCells([]);
    setActiveLineWin(null);
    setVsSumBadges([]);
    setCalloutText('');
    setActiveDuels([]);
    setGrid(targetGrid);
    setReelStates(SPIN_REELS);
    dustSound.spin();

    let elapsed = 0;
    let scattersSeen = 0;

    for (const step of plan) {
      if (step.anticipation) {
        const waitToStart = Math.max(0, step.startMs - elapsed);
        if (waitToStart > 0) await sleep(waitToStart);
        elapsed = step.startMs;
        if (!mountedRef.current) return;
        setTensionReels((prev) => [...prev, step.col]);
        dustSound.anticipation((step.stopMs - step.startMs) / 1000);
      }

      const waitToStop = Math.max(0, step.stopMs - elapsed);
      if (waitToStop > 0) await sleep(waitToStop);
      elapsed = step.stopMs;
      if (!mountedRef.current) return;

      setTensionReels((prev) => prev.filter((c) => c !== step.col));
      setReelStates((prev) => prev.map((s, idx) => (idx === step.col ? 'land' : s)));
      dustSound.reel(step.col);

      if (step.scatter) {
        scattersSeen++;
        dustSound.scatter(scattersSeen);
      } else if (step.hasVs && allowVsStrip) {
        dustSound.vsCock();
      }
    }

    await sleep(t.settle);
    if (!mountedRef.current) return;
    setReelStates(STILL_REELS);
  }

  async function animateDuelReels(duels: readonly DuelReelResult[]) {
    const expanded = duels.filter((d) => d.expanded);
    if (expanded.length === 0) return;

    const isTurbo = turboRef.current;
    const t = isTurbo ? TIMING.turbo : TIMING.normal;
    const current: ActiveDuelDisplay[] = [];

    for (const duel of expanded) {
      if (!mountedRef.current) return;
      current.push({ result: duel, phase: 'expanding' });
      setActiveDuels([...current]);
      dustSound.vsExpand();
      await sleep(t.vsExpand);
      if (!mountedRef.current) return;

      current[current.length - 1] = { result: duel, phase: 'aim' };
      setActiveDuels([...current]);
      await sleep(t.duelAim);
      if (!mountedRef.current) return;

      current[current.length - 1] = { result: duel, phase: 'shot' };
      setActiveDuels([...current]);
      setShake(true);
      dustSound.duelShot();
      await sleep(t.duelShot);
      if (!mountedRef.current) return;
      setShake(false);

      current[current.length - 1] = { result: duel, phase: 'locked' };
      setActiveDuels([...current]);
      dustSound.duelLock();
      await sleep(t.duelLock);
    }
  }

  async function animateLineWins(
    lineWins: readonly LineWin[],
    spinWinDisplay: number,
    shownBefore: number,
    duels: readonly DuelReelResult[],
    coinBoost: number,
    extraMultiplier = 1,
  ): Promise<number> {
    if (lineWins.length === 0 || spinWinDisplay <= 0) return shownBefore;
    const isTurbo = turboRef.current;
    const t = isTurbo ? TIMING.turbo : TIMING.normal;
    const expandedByReel = new Map(
      duels.filter((d) => d.expanded).map((d) => [d.reel, d.multiplier]),
    );

    const allCells = lineWins.flatMap((lw) => lw.positions);
    setHitCells(allCells);
    await sleep(t.allWins);
    if (!mountedRef.current) return shownBefore;

    let running = shownBefore;
    const maxTarget = roundCoinAmount(shownBefore + spinWinDisplay);

    for (const [idx, lw] of lineWins.entries()) {
      if (!mountedRef.current) return running;
      const linePayout = roundCoinAmount(lw.totalPayout * extraMultiplier * coinBoost);
      const contributingVs: number[] = [];
      for (let c = 0; c < lw.count; c++) {
        const m = expandedByReel.get(c);
        if (m) contributingVs.push(m);
      }

      setHitCells([...lw.positions]);
      setActiveLineWin({ ...lw, totalPayout: linePayout });
      setVsSumBadges(contributingVs);
      dustSound.lineWin(idx);

      const ticks = isTurbo ? 2 : 6;
      const targetAfterLine = Math.min(maxTarget, roundCoinAmount(running + linePayout));
      const delta = targetAfterLine - running;
      for (let k = 1; k <= ticks; k++) {
        setWon(roundCoinAmount(running + (delta * k) / ticks));
        dustSound.tick();
        await sleep(t.perLine / ticks);
        if (!mountedRef.current) return targetAfterLine;
      }
      running = targetAfterLine;
    }

    setWon(maxTarget);
    setHitCells(allCells);
    setActiveLineWin(null);
    setVsSumBadges([]);
    if (lineWins.length > 1) {
      setCalloutText(
        `${lineWins.length} linhas vencedoras · ${formatCompactCoins(spinWinDisplay)}`,
      );
    }
    await sleep(t.afterWins);
    return maxTarget;
  }

  async function runTrainRobbery(session: TrainRobberySession, startShown: number, coinBoost: number) {
    let shown = startShown;
    let lockedSoFar: GridPosition[] = [];
    setStickyBadge('FIXO');

    for (const spin of session.spins) {
      if (!mountedRef.current) return shown;
      setBonusHud({
        mode: 'train',
        phase: 'train',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: session.initialSpins,
        stickyCount: lockedSoFar.length,
        totalWon: roundCoinAmount(shown - startShown),
      });
      setFreshStickyWilds([]);
      setStickyWilds(lockedSoFar);

      await spinReelsTo(spin.rawGrid, false);
      if (!mountedRef.current) return shown;

      if (spin.newStickyWilds.length > 0) {
        lockedSoFar = [...spin.stickyWilds];
        setStickyWilds(lockedSoFar);
        setFreshStickyWilds([...spin.newStickyWilds]);
        setGrid(spin.resolvedGrid);
        spin.newStickyWilds.forEach((_, i) => dustSound.stickyWild(i));
        setBonusHud({
          mode: 'train',
          phase: 'train',
          spinCurrent: spin.spinIndex + 1,
          spinTotal: session.initialSpins,
          stickyCount: lockedSoFar.length,
          totalWon: roundCoinAmount(shown - startShown),
        });
        await sleep((turboRef.current ? TIMING.turbo : TIMING.normal).stickyLock);
        if (!mountedRef.current) return shown;
      } else {
        setGrid(spin.resolvedGrid);
      }

      const spinPaid = roundCoinAmount(spin.spinWin * coinBoost);
      shown = await animateLineWins(spin.lineWins, spinPaid, shown, [], coinBoost);
      setBonusHud({
        mode: 'train',
        phase: 'train',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: session.initialSpins,
        stickyCount: lockedSoFar.length,
        totalWon: roundCoinAmount(shown - startShown),
      });
      if (!mountedRef.current) return shown;
      await celebrate(spinPaid, { isMaxWin: spin.cappedAtMaxWin });
      await sleep((turboRef.current ? TIMING.turbo : TIMING.normal).betweenSpins);
    }
    return shown;
  }

  async function runDuelAtDawn(session: DuelAtDawnSession, startShown: number, coinBoost: number) {
    let shown = startShown;
    for (const spin of session.spins) {
      if (!mountedRef.current) return shown;
      setBonusHud({
        mode: 'duel',
        phase: 'duel',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: session.initialSpins,
        totalWon: roundCoinAmount(shown - startShown),
      });

      await spinReelsTo(spin.initialGrid, true);
      if (!mountedRef.current) return shown;

      await animateDuelReels(spin.duelReels);
      if (!mountedRef.current) return shown;
      setGrid(spin.resolvedGrid);

      const spinPaid = roundCoinAmount(spin.spinWin * coinBoost);
      shown = await animateLineWins(spin.lineWins, spinPaid, shown, spin.duelReels, coinBoost);
      setBonusHud({
        mode: 'duel',
        phase: 'duel',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: session.initialSpins,
        totalWon: roundCoinAmount(shown - startShown),
      });
      if (!mountedRef.current) return shown;
      await celebrate(spinPaid, { isMaxWin: spin.cappedAtMaxWin });
      await sleep((turboRef.current ? TIMING.turbo : TIMING.normal).betweenSpins);
    }
    return shown;
  }

  async function runDeadMansHand(session: DeadMansHandSession, startShown: number, coinBoost: number) {
    let shown = startShown;

    // Phase 1: Collect (3 renewable respins)
    setBonusHud({
      mode: 'dead',
      phase: 'collect',
      spinCurrent: 0,
      spinTotal: session.collectSteps.length,
      respinsLeft: MATH_CONFIG.deadCollectInitialRespins,
      collectedWilds: 0,
      collectedMult: 0,
      totalWon: 0,
    });

    for (const step of session.collectSteps) {
      if (!mountedRef.current) return shown;
      const t = turboRef.current ? TIMING.turbo : TIMING.normal;
      setCollectGrid(step.grid);
      setHitCells([]);
      setActiveLineWin(null);
      setVsSumBadges([]);

      if (step.multiplierAdded > 0) {
        dustSound.collectHit('multiplier');
        setCalloutText(
          `+${step.multiplierAdded}× Multiplicador${step.wildsLanded > 0 ? ` · +${step.wildsLanded} Wild` : ''} · Vidas repostas!`,
        );
      } else if (step.wildsLanded > 0) {
        dustSound.collectHit('wild');
        setCalloutText(`+${step.wildsLanded} Wild recolhido · Vidas repostas!`);
      } else {
        dustSound.collectDead();
        setCalloutText(
          step.respinsRemainingAfter > 0
            ? `Sem captura · ${step.respinsRemainingAfter} ${step.respinsRemainingAfter === 1 ? 'vida restante' : 'vidas restantes'}`
            : 'Fase de recolha concluída',
        );
      }

      setBonusHud({
        mode: 'dead',
        phase: 'collect',
        spinCurrent: step.respinIndex + 1,
        spinTotal: session.collectSteps.length,
        respinsLeft: step.respinsRemainingAfter,
        livesResetFlash: step.resetTriggered,
        collectedWilds: step.collectedWildsAfter,
        collectedMult: step.collectedMultiplierAfter,
        totalWon: 0,
      });

      await sleep(step.resetTriggered ? t.collectStep + t.collectResetPause : t.collectStep);
      if (!mountedRef.current) return shown;
    }

    // Dramatic Transition Overlay: Phase 1 -> Phase 2 Showdown
    setCalloutText('');
    dustSound.bonusIntro('dead');
    await waitGate({
      kind: 'showdown_intro',
      collectedWilds: session.collectedWilds,
      effectiveMultiplier: session.effectiveMultiplier,
      showdownSpins: session.showdownSpins.length,
    });
    if (!mountedRef.current) return shown;

    setCollectGrid(null);
    setStickyBadge('SHOWDOWN');

    // Phase 2: 3 Showdown Spins
    for (const spin of session.showdownSpins) {
      if (!mountedRef.current) return shown;
      setStickyWilds([]);
      setFreshStickyWilds([]);
      setBonusHud({
        mode: 'dead',
        phase: 'showdown',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: MATH_CONFIG.deadShowdownSpins,
        collectedWilds: session.collectedWilds,
        collectedMult: spin.showdownMultiplier,
        totalWon: roundCoinAmount(shown - startShown),
      });

      await spinReelsTo(spin.baseGrid, false);
      if (!mountedRef.current) return shown;

      if (spin.placedWilds.length > 0) {
        setGrid(spin.resolvedGrid);
        setStickyWilds([...spin.placedWilds]);
        setFreshStickyWilds([...spin.placedWilds]);
        dustSound.stickyWild(spin.spinIndex);
        await sleep((turboRef.current ? TIMING.turbo : TIMING.normal).showdownWildDrop);
        if (!mountedRef.current) return shown;
      }

      const spinPaid = roundCoinAmount(spin.spinWin * coinBoost);
      shown = await animateLineWins(
        spin.lineWins,
        spinPaid,
        shown,
        [],
        coinBoost,
        spin.showdownMultiplier,
      );
      setBonusHud({
        mode: 'dead',
        phase: 'showdown',
        spinCurrent: spin.spinIndex + 1,
        spinTotal: MATH_CONFIG.deadShowdownSpins,
        collectedWilds: session.collectedWilds,
        collectedMult: spin.showdownMultiplier,
        totalWon: roundCoinAmount(shown - startShown),
      });
      if (!mountedRef.current) return shown;
      await celebrate(spinPaid, { isMaxWin: spin.cappedAtMaxWin });
      await sleep((turboRef.current ? TIMING.turbo : TIMING.normal).betweenSpins);
    }

    return shown;
  }

  async function play(mode: PlayOption = 'base') {
    if (lockRef.current || prize || gate || tournament) return;
    lockRef.current = true;
    setAutoMenu(false);
    setBuyOpen(false);

    const exactCost = Number(multiply(bet, MODE_COST[mode]));
    if (!placeBet(round, mode, bet)) {
      lockRef.current = false;
      setAuto(0);
      onOpenRefill();
      return;
    }

    const prepared = prepareAndSettleRound(round, mode, bet);
    if (mode === 'base') {
      setAuto((n) => consumeAutoSpin(n));
    } else {
      setAuto(0);
    }

    onBusyChange?.(true);
    setStakeBalance(roundCoinAmount(balance - exactCost));
    setBusy(true);
    setWon(0);
    setCollectGrid(null);
    setStickyWilds([]);
    setFreshStickyWilds([]);
    setBonusHud(null);
    setActiveBg('base');

    const { full, baseWin, bonusWin, totalPaid, coinBoost, maxWinReached } = prepared;

    // 1) Base spin / Buy Bonus trigger spin
    await spinReelsTo(full.baseSpin.initialGrid, mode === 'base');
    if (!mountedRef.current) return;

    let shown = 0;
    if (full.baseSpin.duelReels.some((d) => d.expanded)) {
      await animateDuelReels(full.baseSpin.duelReels);
      if (!mountedRef.current) return;
      setGrid(full.baseSpin.resolvedGrid);
    }

    if (baseWin > 0) {
      shown = await animateLineWins(
        full.baseSpin.lineWins,
        baseWin,
        0,
        full.baseSpin.duelReels,
        coinBoost,
      );
      if (!mountedRef.current) return;
      await celebrate(baseWin, { isMaxWin: full.baseSpin.cappedAtMaxWin });
      if (!mountedRef.current) return;
    }

    // 2) Triggered Bonus Session (natural or bought)
    if (full.bonus) {
      stopTurboOnAutoBonus(auto > 0, turboRef.current, () => {
        turboRef.current = false;
        setTurbo(false);
      });
      setAuto(0);

      if (full.baseSpin.scatterTrigger) {
        setScatterCells([...full.baseSpin.scatterTrigger.positions]);
        setCalloutText(
          `${full.baseSpin.scatterTrigger.count}× ${BONUS_MODES[full.bonus.kind].title}!`,
        );
        await sleep(turboRef.current ? 320 : 650);
        if (!mountedRef.current) return;
      }

      const modeInfo = BONUS_MODES[full.bonus.kind];
      dustSound.bonusIntro(full.bonus.kind);
      await waitGate({ kind: 'bonus_intro', mode: full.bonus.kind });
      if (!mountedRef.current) return;

      setScatterCells([]);
      setHitCells([]);
      setActiveDuels([]);
      setCalloutText('');
      setActiveBg(full.bonus.kind);
      audioManager.switchBgmTrack('zeus-hades-fs');

      if (full.bonus.kind === 'train') {
        shown = await runTrainRobbery(full.bonus, shown, coinBoost);
      } else if (full.bonus.kind === 'duel') {
        shown = await runDuelAtDawn(full.bonus, shown, coinBoost);
      } else {
        shown = await runDeadMansHand(full.bonus, shown, coinBoost);
      }

      if (!mountedRef.current) return;

      setWon(totalPaid);
      dustSound.collect();
      const summaryMeta =
        full.bonus.kind === 'dead'
          ? `${modeInfo.title} · ${full.bonus.collectedWilds} Wilds · ${full.bonus.effectiveMultiplier}× Showdown`
          : `${modeInfo.title} · ${full.bonus.spins.length} rodadas jogadas`;

      await celebrate(bonusWin, {
        isMaxWin: maxWinReached,
        bonusSummary: {
          title: `TOTAL · ${modeInfo.title.toUpperCase()}`,
          metaLine: summaryMeta,
        },
      });
      if (!mountedRef.current) return;

      // Return cleanly to base canyon
      setActiveBg('base');
      setCollectGrid(null);
      setStickyWilds([]);
      setFreshStickyWilds([]);
      setActiveDuels([]);
      setHitCells([]);
      setActiveLineWin(null);
      setVsSumBadges([]);
      setCalloutText('');
      setBonusHud(null);
      audioManager.switchBgmTrack('zeus-hades');
    } else {
      setWon(totalPaid);
    }

    if (!mountedRef.current) return;
    setBusy(false);
    lockRef.current = false;
    onBusyChange?.(false);
  }

  const spinNow = useEffectEvent(() => {
    void play('base');
  });

  useEffect(() => {
    if (!auto || busy || rulesOpen || buyOpen || prize || gate || tournament || overlayOpen || document.hidden) {
      return;
    }
    const id = window.setTimeout(spinNow, turbo ? 240 : 560);
    return () => window.clearTimeout(id);
  }, [auto, busy, rulesOpen, buyOpen, prize, gate, tournament, turbo, overlayOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (buyOpen) {
          setBuyOpen(false);
          return;
        }
        if (rulesOpen) {
          setRulesOpen(false);
          return;
        }
        if (autoMenu) {
          setAutoMenu(false);
          return;
        }
      }
      if (e.defaultPrevented || rulesOpen || buyOpen || prize || autoMenu || overlayOpen) return;
      if (gate && (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')) {
        e.preventDefault();
        if (!e.repeat) confirmGate();
        return;
      }
      if (e.code !== 'Space') return;
      const onSpinBtn = e.target instanceof Element && e.target.matches('[data-dl-spin]');
      if (e.target !== document.body && !onSpinBtn) return;
      e.preventDefault();
      if (e.repeat || busy || tournament || auto > 0) return;
      spinNow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, rulesOpen, buyOpen, prize, autoMenu, overlayOpen, gate, tournament, auto]);

  const toggleTurbo = () => {
    audioManager.play('click');
    turboRef.current = !turbo;
    setTurbo(!turbo);
  };

  // Display progressive balance during round reveal; revert to live wallet balance when idle
  const displayedBalance = busy && !tournament ? roundCoinAmount(stakeBalance + won) : balance;
  const hudBalance = formatHudAmount(busy || tournament ? displayedBalance : ladder.balance, {
    compact: isCompactFooter,
  });
  const hudWin = formatHudAmount(won, { compact: isCompactFooter });

  const betControls = (compact: boolean) => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Diminuir aposta"
        disabled={blocked || pos <= 0}
        onClick={() => {
          audioManager.play('click');
          setBetIndex(Math.max(0, pos - 1));
        }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${
          compact ? 'h-6 w-6' : 'h-7 w-7'
        }`}
      >
        <Minus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <BetValueInput
        disabled={blocked}
        title={formatCoins(round.fixedBet ?? ladder.selected)}
        onCommit={ladder.applyCustomBet}
        className={`dl-bet-select tabular flex items-center justify-center whitespace-nowrap text-center font-bold text-white ${
          compact ? 'min-w-[50px] text-xs' : 'min-w-[64px] text-sm'
        }`}
      >
        {formatCompactCoins(bet)}
      </BetValueInput>
      <button
        type="button"
        aria-label="Aumentar aposta"
        disabled={blocked || pos >= maxIdx}
        onClick={() => {
          audioManager.play('click');
          setBetIndex(Math.min(maxIdx, pos + 1));
        }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${
          compact ? 'h-6 w-6' : 'h-7 w-7'
        }`}
      >
        <Plus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <MaxBetButton
        compact={compact}
        disabled={blocked || !ladder.canMax()}
        isAtMax={ladder.atMax()}
        onClick={() => {
          audioManager.play('click');
          ladder.selectMax();
        }}
      />
    </div>
  );

  const buyBonusButton = (compactLabel = false) => (
    <button
      type="button"
      data-dl-buy-open
      disabled={blocked}
      onClick={() => {
        audioManager.play('click');
        setAutoMenu(false);
        setBuyOpen(true);
      }}
      className="dl-buy-btn flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Coins className="h-3.5 w-3.5 text-amber-300" />
      <span>{compactLabel ? 'Bónus' : 'Comprar Bónus'}</span>
    </button>
  );

  const turboButton = (
    <button
      type="button"
      aria-pressed={turbo}
      onClick={toggleTurbo}
      title="Modo Turbo"
      className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition sm:px-3 ${
        turbo
          ? 'border-amber-400/75 bg-amber-500/20 text-amber-200'
          : 'btn-ghost-dark'
      }`}
    >
      <Zap className="h-3.5 w-3.5" />
      <span className={isCompactFooter ? 'hidden xs:inline' : 'hidden lg:inline'}>Turbo</span>
    </button>
  );

  const autoButton = (align: 'left' | 'right') => (
    <div className="relative shrink-0">
      {auto > 0 ? (
        <button
          type="button"
          aria-label="Parar Auto"
          onClick={() => {
            audioManager.play('click');
            setAuto(0);
          }}
          className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-700/90 px-3 text-xs font-bold text-white"
        >
          <Square className="h-3 w-3 fill-white" />
          <span>{formatAutoSpinBadge(auto)}</span>
        </button>
      ) : (
        <button
          type="button"
          aria-expanded={autoMenu}
          disabled={blocked}
          onClick={() => {
            audioManager.play('click');
            setAutoMenu((v) => !v);
          }}
          className="btn-ghost-dark flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-40 sm:px-3"
        >
          <Repeat className="h-3.5 w-3.5" />
          <span className={align === 'right' ? 'hidden lg:inline' : 'hidden sm:inline'}>Auto</span>
        </button>
      )}
      {autoMenu && (
        <div
          className={`glass-panel absolute bottom-12 z-30 w-44 rounded-xl p-2 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
          role="group"
          aria-label="Rodadas automáticas"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Jogadas automáticas
          </div>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            {AUTO_SPIN_OPTIONS.map((count) => (
              <button
                key={String(count)}
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  setAutoMenu(false);
                  setAuto(count);
                }}
                className={
                  'tabular rounded-lg bg-white/[0.06] py-1.5 text-xs font-bold text-white transition hover:bg-amber-500 hover:text-black ' +
                  (isAutoSpinInfinite(count) ? 'col-span-2' : '')
                }
              >
                {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const spinButton = (wide: boolean) => (
    <button
      type="button"
      data-dl-spin
      disabled={blocked}
      onClick={() => void play('base')}
      className={`dl-spin-btn flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-black tracking-wide disabled:cursor-not-allowed disabled:opacity-45 ${
        wide ? 'min-w-0 flex-1' : 'md:h-11 md:px-6'
      }`}
    >
      <RotateCw className={`h-4 w-4 shrink-0 ${busy ? 'animate-spin' : ''}`} />
      <span className="truncate">{busy ? 'A RODAR' : 'RODAR'}</span>
    </button>
  );

  const activeModeLabel =
    activeBg === 'base' ? '5×5 · 15 Linhas' : BONUS_MODES[activeBg].title;

  return (
    <div
      className={
        `dl-slot dl-mode-${activeBg}` + (bonusHud ? ' dl-has-hud' : '')
      }
    >
      {/* Crossfading 4 Western Backgrounds */}
      {(['base', 'train', 'duel', 'dead'] as const).map((key) => (
        <div
          key={key}
          aria-hidden="true"
          className={`dl-bg-layer${activeBg === key ? ' dl-bg-active' : ''}`}
          style={{ backgroundImage: `url("${BG_ART[key]}")` }}
        />
      ))}
      <div className="dl-vignette" aria-hidden="true" />
      <div className="dl-embers" aria-hidden="true">
        {EMBERS.map((e, i) => (
          <span
            key={i}
            style={{ left: e.left, animationDuration: e.dur, animationDelay: e.delay }}
          />
        ))}
      </div>

      {autoMenu && <div className="fixed inset-0 z-10" onClick={() => setAutoMenu(false)} />}

      {/* Header */}
      <header className="dl-header">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            aria-label="Voltar ao lobby"
            disabled={busy || auto > 0}
            onClick={() => {
              setAuto(0);
              audioManager.play('click');
              onExitToLobby();
            }}
            className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold disabled:opacity-40 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1 className="dl-title shrink-0 text-sm sm:text-base">Dust &amp; Lead</h1>
          <span
            className={`dl-mode-chip hidden whitespace-nowrap sm:inline-flex ${
              activeBg !== 'base' ? 'dl-mode-chip-bonus' : ''
            }`}
          >
            {activeBg !== 'base' && <Flame className="h-3 w-3 text-amber-300" />}
            {activeModeLabel}
          </span>
        </div>

        <div className="hidden items-center gap-2 text-[11px] font-semibold text-[#d9c4ad] md:flex">
          <span className="rounded-md border border-amber-500/20 bg-black/45 px-2.5 py-1">
            DuelReels™ até <strong className="text-amber-300">100×</strong> · Máx.{' '}
            <strong className="text-amber-300">12.500×</strong>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            aria-label="Tabela de pagamentos e regras"
            title="Tabela de pagamentos e regras"
            disabled={busy || auto > 0}
            onClick={() => {
              audioManager.play('click');
              setRulesOpen(true);
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Histórico"
            title="Histórico de jogadas"
            disabled={busy || auto > 0 || tournament}
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={muted ? 'Ativar som' : 'Silenciar'}
            title={muted ? 'Ativar som' : 'Silenciar'}
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#9a8775]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>
        </div>
      </header>

      {/* Main Play Stage */}
      <main className="dl-main">
        {/* Live Bonus HUD Strip */}
        {bonusHud && (
          <div className="dl-bonus-hud" aria-live="polite">
            <span className="dl-hud-pill">
              <strong>{BONUS_MODES[bonusHud.mode].title}</strong>
            </span>
            <span className="dl-hud-divider" />

            {bonusHud.phase === 'collect' ? (
              <>
                <span className="dl-hud-pill">
                  <span>Fase 1 · Vidas</span>
                  <span
                    className={`dl-lives${bonusHud.livesResetFlash ? ' dl-lives-reset' : ''}`}
                    aria-label={`${bonusHud.respinsLeft ?? 0} de ${MATH_CONFIG.deadCollectInitialRespins} vidas`}
                  >
                    {Array.from({ length: MATH_CONFIG.deadCollectInitialRespins }, (_, i) => (
                      <i
                        key={i}
                        className={`dl-life-chamber${
                          i < (bonusHud.respinsLeft ?? 0) ? ' dl-life-on' : ''
                        }`}
                      />
                    ))}
                  </span>
                </span>
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Wilds <strong>{bonusHud.collectedWilds ?? 0}/{MATH_CONFIG.deadCollectMaxWilds}</strong>
                </span>
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Mult. <strong>{Math.max(1, bonusHud.collectedMult ?? 0)}×</strong>
                </span>
              </>
            ) : bonusHud.phase === 'showdown' ? (
              <>
                <span className="dl-hud-pill">
                  Showdown <strong>{bonusHud.spinCurrent}/{bonusHud.spinTotal}</strong>
                </span>
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Wilds <strong>{bonusHud.collectedWilds ?? 0}</strong>
                </span>
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Mult. Global <strong>{bonusHud.collectedMult ?? 1}×</strong>
                </span>
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Total <strong>{formatCompactCoins(bonusHud.totalWon)}</strong>
                </span>
              </>
            ) : (
              <>
                <span className="dl-hud-pill">
                  Rodada <strong>{bonusHud.spinCurrent}/{bonusHud.spinTotal}</strong>
                </span>
                {bonusHud.phase === 'train' && (
                  <>
                    <span className="dl-hud-divider" />
                    <span className="dl-hud-pill">
                      Wilds Fixos <strong>{bonusHud.stickyCount ?? 0}</strong>
                    </span>
                  </>
                )}
                <span className="dl-hud-divider" />
                <span className="dl-hud-pill">
                  Acumulado <strong>{formatCompactCoins(bonusHud.totalWon)}</strong>
                </span>
              </>
            )}
          </div>
        )}

        <div className="dl-stage-wrap">
          <div className="relative flex items-center justify-center">
            <Board
              grid={grid}
              collectGrid={collectGrid}
              reelStates={reelStates}
              tensionReels={tensionReels}
              turbo={turbo}
              allowVsInStrip={activeBg !== 'train'}
              activeDuels={activeDuels}
              stickyWilds={stickyWilds}
              freshStickyWilds={freshStickyWilds}
              stickyBadgeText={stickyBadge}
              hitCells={hitCells}
              scatterCells={scatterCells}
              activeLineWin={activeLineWin}
              calloutText={calloutText}
              vsSumBadges={vsSumBadges}
              shake={shake}
            />

            {/* Bonus Intro / Dead Man's Hand Showdown Transition Overlay */}
            {gate && (
              <div className="dl-gate-overlay" role="dialog" aria-modal="true">
                <div className="dl-gate-card">
                  {gate.kind === 'bonus_intro' ? (
                    <>
                      <img
                        src={SYMBOL_ART[BONUS_TO_SCATTER[gate.mode]]}
                        alt={BONUS_MODES[gate.mode].title}
                        className="mx-auto mb-2.5 h-16 w-16 rounded-xl border-2 border-amber-400/75 object-cover shadow-lg"
                        draggable={false}
                      />
                      <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                        Bónus Ativado
                      </div>
                      <h2 className="dl-gate-title mt-1">{BONUS_MODES[gate.mode].title}</h2>
                      <div className="mt-1 text-xs font-bold text-amber-200">
                        {BONUS_MODES[gate.mode].initialSpinsLabel}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#d7c3ad]">
                        {BONUS_MODES[gate.mode].details}
                      </p>
                      <button
                        type="button"
                        onClick={confirmGate}
                        className="dl-spin-btn mt-4 inline-flex h-10 items-center justify-center rounded-lg px-6 text-sm font-black"
                      >
                        Iniciar Bónus
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-red-400">
                        Dead Man&apos;s Hand · Fase 2
                      </div>
                      <h2 className="dl-gate-title mt-1">SHOWDOWN</h2>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-amber-500/35 bg-black/50 p-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[#b89f85]">
                            Wilds Recolhidos
                          </div>
                          <div className="tabular mt-0.5 text-xl font-black text-amber-200">
                            {gate.collectedWilds}
                          </div>
                        </div>
                        <div className="rounded-lg border border-red-500/45 bg-black/50 p-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-[#b89f85]">
                            Multiplicador Global
                          </div>
                          <div className="tabular mt-0.5 text-xl font-black text-red-300">
                            {gate.effectiveMultiplier}×
                          </div>
                        </div>
                      </div>
                      <p className="mt-2.5 text-xs text-[#d7c3ad]">
                        {gate.showdownSpins} rodadas de Showdown com todos os Wilds posicionados na
                        grelha e prémio multiplicado por <strong>{gate.effectiveMultiplier}×</strong>!
                      </p>
                      <button
                        type="button"
                        onClick={confirmGate}
                        className="dl-spin-btn mt-4 inline-flex h-10 items-center justify-center rounded-lg px-6 text-sm font-black"
                      >
                        Iniciar Showdown
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Responsive Footer HUD */}
      <footer className="dl-footer px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-2.5">
        {isCompactFooter ? (
          <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-amber-500/20 bg-black/55 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#b39c86]">
                  Saldo <span className="virtual-tag">FUN</span>
                </div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={onOpenRefill}
                  title={hudBalance.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-xs font-extrabold text-white sm:text-sm"
                >
                  <span className="hud-money">{hudBalance.display}</span>
                </button>
              </div>
              <div className="min-w-0 text-center">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#b39c86]">
                  {bonusHud ? 'Ganho bónus' : 'Ganho'}
                </div>
                <div
                  title={hudWin.full}
                  className={`tabular truncate whitespace-nowrap text-xs font-black sm:text-sm ${
                    won > 0 ? 'text-amber-300' : 'text-[#b39c86]'
                  }`}
                >
                  <span className="hud-money">{hudWin.display}</span>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#b39c86]">
                  Aposta
                </div>
                <div className="mt-0.5">{betControls(true)}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {buyBonusButton(true)}
              {turboButton}
              {autoButton('left')}
              {spinButton(true)}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-4">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#b39c86]">
                  Saldo <span className="virtual-tag">FUN</span>
                </div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={onOpenRefill}
                  title={hudBalance.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-sm font-bold text-white md:text-base"
                >
                  <span className="hud-money">{hudBalance.display}</span>
                </button>
              </div>
              <div className="h-7 w-px shrink-0 bg-amber-500/20" />
              <div className="shrink-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#b39c86]">
                  Aposta
                </div>
                <div className="mt-0.5">{betControls(isMobileLandscape)}</div>
              </div>
            </div>

            <div className="flex min-w-0 flex-col items-center text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#b39c86]">
                {bonusHud ? 'Prémio bónus' : 'Último prémio'}
              </div>
              <div
                title={hudWin.full}
                className={`tabular max-w-full truncate whitespace-nowrap text-lg font-black md:text-xl ${
                  won > 0 ? 'text-amber-300' : 'text-[#b39c86]'
                }`}
              >
                <span className="hud-money">{hudWin.display}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {buyBonusButton(false)}
              {turboButton}
              {autoButton('right')}
              {spinButton(false)}
            </div>
          </div>
        )}
      </footer>

      {/* Modals */}
      <BuyBonusModal
        open={buyOpen}
        selected={buyMode}
        onSelect={setBuyMode}
        betIndex={betIndex}
        setBetIndex={setBetIndex}
        ladder={ladder}
        bet={bet}
        onConfirm={(mode) => void play(mode)}
        onOpenRefill={onOpenRefill}
        onClose={() => setBuyOpen(false)}
      />

      <RulesModal open={rulesOpen} bet={bet} onClose={() => setRulesOpen(false)} />

      {prize && <WinCelebrationModal gameId={game.id} turbo={turbo} playSound {...prize} />}
    </div>
  );
}
