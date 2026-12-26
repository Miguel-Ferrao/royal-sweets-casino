import type {
  BaseSpinTimeline,
  CascadeStep,
  ColumnState,
  Grid,
  JudgmentRespinTimeline,
  SpecialApplication,
  UnderworldSpinTimeline,
} from '../engine/types';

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
    running = Math.round((running + cascade.stepWin) * 100) / 100;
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
  for (const cascade of timeline.cascades) {
    const uw = cascade.underworld;
    if (uw && uw.specialsApplied.length > 0) {
      steps.push({
        kind: 'underworld_specials',
        specials: uw.specialsApplied,
        columnsAfter: uw.columnsBeforePay,
        freeSpinsAwarded: uw.specialsApplied.reduce((s, a) => s + a.freeSpinsAwarded, 0),
      });
    }
    running = Math.round((running + cascade.stepWin) * 100) / 100;
    steps.push({
      kind: 'cascade_win',
      mode: 'underworld',
      step: cascade,
      cumulativeWin: running,
    });
    steps.push({
      kind: 'cascade_gravity',
      mode: 'underworld',
      step: cascade,
    });
  }

  if (timeline.trailingSpecials.length > 0) {
    steps.push({
      kind: 'underworld_specials',
      specials: timeline.trailingSpecials,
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
