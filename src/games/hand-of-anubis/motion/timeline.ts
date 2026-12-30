import type {
  BaseSpinTimeline,
  CascadeStep,
  ColumnState,
  Grid,
  JudgmentRespinTimeline,
  SpecialApplication,
  UnderworldSpinTimeline,
} from '../engine/types';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

/**
 * Declarative visual animation steps compiled from pure engine timelines.
 * Keeps stage presentation completely decoupled from engine resolution and allows
 * overlapping effects (e.g. Soul Orb beams & column ticks inside cascade steps) with
 * zero dead air between gravity falls.
 */
export type VisualStep =
  | {
      kind: 'drop_grid';
      mode: 'base' | 'underworld';
      grid: Grid;
      columns?: readonly ColumnState[];
      scatterCount: number;
    }
  | {
      kind: 'underworld_specials';
      specials: readonly SpecialApplication[];
      columnsBefore: readonly ColumnState[];
      columnsAfter: readonly ColumnState[];
      freeSpinsAwarded: number;
    }
  | {
      kind: 'cascade_win';
      mode: 'base' | 'underworld';
      step: CascadeStep;
      cumulativeWin: number;
    }
  | {
      kind: 'cascade_gravity';
      mode: 'base' | 'underworld';
      step: CascadeStep;
    }
  | {
      kind: 'scatter_trigger';
      bonus: 'underworld' | 'judgment';
      scatterCount: number;
    }
  | {
      kind: 'judgment_drop';
      respin: JudgmentRespinTimeline;
    }
  | {
      kind: 'judgment_modifiers';
      respin: JudgmentRespinTimeline;
    }
  | {
      kind: 'judgment_ice';
      respin: JudgmentRespinTimeline;
    }
  | {
      kind: 'judgment_crushers';
      respin: JudgmentRespinTimeline;
    }
  | {
      kind: 'judgment_settle';
      respin: JudgmentRespinTimeline;
    };

export interface UnderworldPedestalVisualState {
  readonly col: number;
  readonly multiplier: number;
  readonly active: boolean;
  readonly tone: 'active' | 'inactive';
  readonly label: string;
}

export interface UnderworldPedestalBoardVisualState {
  readonly columns: readonly UnderworldPedestalVisualState[];
  readonly activeCount: number;
  readonly activeSum: number;
  readonly effectiveFactor: number;
  readonly headerText: string;
}

export interface UnderworldSpecialVisualEffect {
  readonly uid: number;
  readonly col: number;
  readonly row: number;
  readonly symbol: SpecialApplication['symbol'];
  /**
   * - `green_activate`: Green Orb unlocked a previously inactive column (+3 FS).
   * - `mult_active`: Anubis Multiplier boosted an already-active column with multiplier > 0.
   * - `mult_inactive`: Anubis Multiplier boosted the stored multiplier on an INACTIVE column
   *   (keeps the column visually dormant/inactive, never plays activation VFX or shake).
   * - `mult_epic`: one fan, five numeric updates, no changes to activation flags.
   * - `noop`: Special had no numeric or activation effect (e.g. anubis_mult on a 0x column).
   */
  readonly kind: 'green_activate' | 'mult_active' | 'mult_inactive' | 'mult_epic' | 'noop';
  readonly columnAfter: ColumnState;
  readonly triggersActivationVfx: boolean;
  readonly triggersShake: boolean;
  readonly popupText: string | null;
}

/**
 * Pure visual model for the 5 Underworld column pedestals.
 * Guarantees that inactive columns always map to `tone: 'inactive'` and never contribute
 * to `activeSum` or `effectiveFactor`, regardless of their accumulated multiplier.
 */
export function computeUnderworldPedestalBoardState(
  columns: readonly ColumnState[],
): UnderworldPedestalBoardVisualState {
  const items: UnderworldPedestalVisualState[] = [];
  let activeCount = 0;
  let activeSum = 0;

  for (let col = 0; col < 5; col++) {
    const st = columns[col] ?? { multiplier: 0, active: false };
    const active = st.active === true;
    const multiplier = st.multiplier;
    if (active) {
      activeCount += 1;
      activeSum += multiplier;
    }
    items.push({
      col,
      multiplier,
      active,
      tone: active ? 'active' : 'inactive',
      label: `${multiplier}×`,
    });
  }

  const headerText =
    activeSum > 0
      ? `UNDERWORLD · ATIVO ${activeSum}× (${activeCount}/5)`
      : activeCount > 0
        ? `UNDERWORLD · ${activeCount}/5 ATIVA (0×)`
        : 'UNDERWORLD · ORB VERDE ATIVA COLUNA';

  return {
    columns: items,
    activeCount,
    activeSum,
    effectiveFactor: Math.max(1, activeSum),
    headerText,
  };
}

/**
 * Pure visual classification for a single Underworld special application.
 * Enforces that ONLY `green_orb` (when `activated === true`) triggers column-activation VFX;
 * `anubis_mult` on an inactive column updates the stored value quietly without activating it.
 */
export function describeUnderworldSpecialEffect(
  sp: SpecialApplication,
): UnderworldSpecialVisualEffect {
  if (sp.symbol === 'green_orb' && sp.activated) {
    return {
      uid: sp.uid,
      col: sp.col,
      row: sp.row,
      symbol: sp.symbol,
      kind: 'green_activate',
      columnAfter: { ...sp.columnAfter },
      triggersActivationVfx: true,
      triggersShake: true,
      popupText: `+${sp.freeSpinsAwarded} FS`,
    };
  }

  if (sp.symbol === 'epic_anubis_mult') {
    return {
      uid: sp.uid,
      col: sp.col,
      row: sp.row,
      symbol: sp.symbol,
      kind: 'mult_epic',
      columnAfter: { multiplier: sp.columnAfter.multiplier, active: sp.columnBefore.active },
      triggersActivationVfx: false,
      triggersShake: false,
      popupText: null,
    };
  }

  if (sp.symbol === 'anubis_mult') {
    const safeColumnAfter: ColumnState = {
      multiplier: sp.columnAfter.multiplier,
      active: sp.columnBefore.active,
    };
    const changed = safeColumnAfter.multiplier > sp.columnBefore.multiplier;
    if (!changed) {
      return {
        uid: sp.uid,
        col: sp.col,
        row: sp.row,
        symbol: sp.symbol,
        kind: 'noop',
        columnAfter: safeColumnAfter,
        triggersActivationVfx: false,
        triggersShake: false,
        popupText: null,
      };
    }
    if (safeColumnAfter.active) {
      return {
        uid: sp.uid,
        col: sp.col,
        row: sp.row,
        symbol: sp.symbol,
        kind: 'mult_active',
        columnAfter: safeColumnAfter,
        triggersActivationVfx: false,
        triggersShake: true,
        popupText: `×${sp.modifierValue ?? 2}`,
      };
    }
    return {
      uid: sp.uid,
      col: sp.col,
      row: sp.row,
      symbol: sp.symbol,
      kind: 'mult_inactive',
      columnAfter: safeColumnAfter,
      triggersActivationVfx: false,
      triggersShake: false,
      popupText: null,
    };
  }

  return {
    uid: sp.uid,
    col: sp.col,
    row: sp.row,
    symbol: sp.symbol,
    kind: 'noop',
    columnAfter: { ...sp.columnAfter },
    triggersActivationVfx: false,
    triggersShake: false,
    popupText: null,
  };
}

/** Compiles a base spin timeline into crisp, gap-free visual steps. */
export function buildBaseSpinSteps(timeline: BaseSpinTimeline): VisualStep[] {
  const steps: VisualStep[] = [
    {
      kind: 'drop_grid',
      mode: 'base',
      grid: timeline.initialGrid,
      scatterCount: timeline.scatters.count,
    },
  ];

  let running = 0;
  for (const cascade of timeline.cascades) {
    running = roundCoinAmount((running + cascade.stepWin));
    steps.push({
      kind: 'cascade_win',
      mode: 'base',
      step: cascade,
      cumulativeWin: running,
    });
    steps.push({
      kind: 'cascade_gravity',
      mode: 'base',
      step: cascade,
    });
  }

  if (timeline.bonusTrigger !== null) {
    steps.push({
      kind: 'scatter_trigger',
      bonus: timeline.bonusTrigger,
      scatterCount: timeline.scatters.count,
    });
  }

  return steps;
}

/** Compiles an Underworld free spin timeline into visual steps (specials -> win+increments -> gravity -> trailing specials). */
export function buildUnderworldSpinSteps(
  timeline: UnderworldSpinTimeline,
  runningSessionWin = 0,
): VisualStep[] {
  const steps: VisualStep[] = [
    {
      kind: 'drop_grid',
      mode: 'underworld',
      grid: timeline.initialGrid,
      columns: timeline.columnsBefore,
      scatterCount: 0,
    },
  ];

  let running = runningSessionWin;
  let currentColumns: readonly ColumnState[] = timeline.columnsBefore;
  for (const cascade of timeline.cascades) {
    const uw = cascade.underworld;
    if (uw && uw.specialsApplied.length > 0) {
      steps.push({
        kind: 'underworld_specials',
        specials: uw.specialsApplied,
        columnsBefore: currentColumns,
        columnsAfter: uw.columnsBeforePay,
        freeSpinsAwarded: uw.specialsApplied.reduce((s, a) => s + a.freeSpinsAwarded, 0),
      });
    }
    // Each cluster gets its own highlight and shatter. Apply the shared column
    // increments once, then refill the entire cascade from the engine snapshot.
    for (const [index, cluster] of cascade.clusters.entries()) {
      const ids = new Set(cluster.positions.map(p => cascade.gridBefore[p.col][p.row].uid));
      running = roundCoinAmount((running + cluster.win));
      steps.push({
        kind: 'cascade_win',
        mode: 'underworld',
        step: {
          ...cascade,
          clusters: [cluster],
          stepWin: cluster.win,
          removed: cascade.removed.filter(cell => ids.has(cell.uid)),
          underworld: index === cascade.clusters.length - 1 ? uw : undefined,
        },
        cumulativeWin: running,
      });
    }
    steps.push({
      kind: 'cascade_gravity',
      mode: 'underworld',
      step: cascade,
    });
    if (uw) {
      currentColumns = uw.columnsAfter;
    }
  }

  if (timeline.trailingSpecials.length > 0) {
    steps.push({
      kind: 'underworld_specials',
      specials: timeline.trailingSpecials,
      columnsBefore: currentColumns,
      columnsAfter: timeline.columnsAfter,
      freeSpinsAwarded: timeline.trailingSpecials.reduce((s, a) => s + a.freeSpinsAwarded, 0),
    });
  }

  return steps;
}

/** Compiles a Judgment respin into snappy phased steps (only emitting phases that actually occurred). */
export function buildJudgmentRespinSteps(respin: JudgmentRespinTimeline): VisualStep[] {
  const steps: VisualStep[] = [{ kind: 'judgment_drop', respin }];
  if (respin.topUpdates.length > 0) {
    steps.push({ kind: 'judgment_modifiers', respin });
  }
  if (respin.ice.length > 0) {
    steps.push({ kind: 'judgment_ice', respin });
  }
  if (respin.crushers.length > 0) {
    steps.push({ kind: 'judgment_crushers', respin });
  }
  steps.push({ kind: 'judgment_settle', respin });
  return steps;
}
