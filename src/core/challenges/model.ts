import type { FiveLionsTimeline } from '../../games/five-lions-megaways/engine/spinResolver';
import type { ResolvedFreeSpinChoice } from '../../games/five-lions-megaways/engine/FiveLionsEngine';
import type { LeBanditSpinResult } from '../../games/le-bandit/engine/LeBanditEngine';
import type { MerlinSpinTimeline } from '../../games/power-of-merlin-megaways/MerlinEngine';
import type { RipSpin } from '../../games/rip-city/engine';
import type { SugarRushTimeline } from '../../games/sugar-rush-1000/engine/spinResolver';
import type { SpinTimeline } from '../../games/sweet-bonanza-2500/engine/spinResolver';
import type { ZvhSpinResult } from '../../games/zeus-vs-hades/engine/ZeusVsHadesEngine';

export type Outcome =
  | SpinTimeline
  | SugarRushTimeline
  | FiveLionsTimeline
  | LeBanditSpinResult
  | ZvhSpinResult
  | MerlinSpinTimeline
  | RipSpin;
export interface Mechanics {
  tumbles?: number;
  bombsWithWin?: number;
  maxCellMult?: number;
  wildMult?: number;
  goldenSquaresTriggered?: number;
  rainbowTriggered?: number;
  expandingWild?: number;
  expandingWildMult?: number;
  lightningBoltTriggered?: number;
  lightningBoltRetrigger?: number;
  gambleWheelWon?: number;
  maxFreeSpinMult?: number;
  maxMegaways?: number;
}

export interface CompleteRound {
  slotId: string;
  bet: number;
  win: number;
  multiplier: number;
  triggeredBonus: boolean;
  isTournament: boolean;
  events: Mechanics;
}

// Maximums are per board. Only separate Golden Square activations accumulate.
export function observe(events: Mechanics, spin: Outcome) {
  if ('cascades' in spin) events.tumbles = Math.max(events.tumbles ?? 0, spin.cascades.length);
  if ('bombs' in spin && spin.totalWin > 0) {
    events.bombsWithWin = Math.max(events.bombsWithWin ?? 0, spin.bombs.length);
  } else if ('finalSpots' in spin) {
    for (const step of spin.cascades)
      for (const spot of step.spotUpgrades) {
        events.maxCellMult = Math.max(events.maxCellMult ?? 0, spot.newMultiplier);
      }
  } else if ('maxWildMultiplierInSpin' in spin) {
    events.wildMult = Math.max(events.wildMult ?? 0, spin.maxWildMultiplierInSpin);
    events.maxMegaways = Math.max(events.maxMegaways ?? 0, spin.megaways);
  } else if ('goldenFeature' in spin && spin.goldenFeature) {
    events.rainbowTriggered = 1;
    events.goldenSquaresTriggered = (events.goldenSquaresTriggered ?? 0) + 1;
  } else if ('newExpandingWilds' in spin) {
    for (const wild of spin.newExpandingWilds) {
      events.expandingWild = 1;
      events.expandingWildMult = Math.max(events.expandingWildMult ?? 0, wild.multiplier);
    }
  } else if ('hadLightningStrike' in spin) {
    if (spin.hadLightningStrike) events.lightningBoltTriggered = 1;
    if (spin.hadCascadeLightningRetrigger) events.lightningBoltRetrigger = 1;
    events.maxMegaways = Math.max(events.maxMegaways ?? 0, spin.megawaysCount);
    if (spin.mode === 'free_spin')
      events.maxFreeSpinMult = Math.max(events.maxFreeSpinMult ?? 0, spin.endingMultiplier);
  }
}

export const slots = [
  'sweet-bonanza-2500',
  'sugar-rush-1000',
  '5-lions-megaways',
  'le-bandit',
  'zeus-vs-hades',
  'power-of-merlin-megaways',
  'rip-city',
];
// Retain the assignments of saved six-slot sessions, history and unfinished hunts.
const legacyCount = 6;
export const formats = {
  sprint: { name: 'Sprint Diário', spins: 25, bet: 1000 },
  high: { name: 'Sessão High Roller', spins: 50, bet: 10000 },
  multi: { name: 'Desafio de Multiplicador', spins: 15, bet: 1000 },
};
export type Mode = keyof typeof formats;
export const modes = Object.keys(formats) as Mode[];
export const dayUTC = (now = Date.now()) => Math.floor(now / 86400000);
export const weekUTC = (day: number) => Math.floor((day + 3) / 7); // Monday
export const featured = (mode: Mode, day: number, count = slots.length) =>
  slots[(mode === 'high' ? weekUTC(day) : day + (mode === 'multi' ? 3 : 0)) % count];

export type Period = 'daily' | 'weekly';
export interface Hunt {
  slotId: string;
  metric: keyof Mechanics | 'multiplier' | 'triggeredBonus';
  label: string;
  target: number;
  progress: number;
  claimed: boolean;
}
export interface HuntSet {
  period: number;
  items: Hunt[];
  claimed: boolean;
}
export type Hunts = Record<Period, HuntSet>;
export const periods: Period[] = ['daily', 'weekly'];
type Rule = [Hunt['metric'], number, string];

export function generate(period: number, weekly: boolean, count = slots.length): HuntSet {
  const cells = weekly ? 32 : 8;
  const golden = weekly ? 3 : 1;
  const bonus: Rule = ['triggeredBonus', 1, 'Ativa as Free Spins'];
  const tumbles: Rule = ['tumbles', 3, 'Faz 3 cascatas seguidas'];
  const win = (x: number): Rule => ['multiplier', x, 'Ganha ' + x + '× numa rodada'];
  const rules: Rule[][] = [
    [tumbles, ['bombsWithWin', 2, 'Ganha com 2 bombas no mesmo ecrã'], win(25)],
    [['maxCellMult', cells, 'Cria uma célula de ' + cells + '×'], tumbles, bonus],
    [['wildMult', 5, 'Ganha com Wild de 5× ou mais'], win(20), bonus],
    [
      ['goldenSquaresTriggered', golden, 'Ativa os Quadrados de Ouro ' + golden + '×'],
      ['rainbowTriggered', 1, 'Ativa o Arco-Íris'],
      win(30),
    ],
    [
      ['expandingWild', 1, 'Apanha um Expanding Wild'],
      ['expandingWildMult', 10, 'Apanha um Expanding Wild de 10×'],
      win(25),
    ],
    [
      weekly
        ? ['lightningBoltRetrigger', 1, 'Volta a disparar o raio numa cascata']
        : ['lightningBoltTriggered', 1, 'Dispara o raio no rolo superior'],
      ['gambleWheelWon', 1, 'Ganha uma volta na Roda de Gamble'],
      ['maxFreeSpinMult', 5, 'Atinge 5× nas Free Spins'],
    ],
    [
      ['expandingWild', 1, 'Expande um Wild Cat'],
      ['expandingWildMult', 2, 'Absorve um WILD com o Wild Cat'],
      bonus,
    ],
  ];
  const items = [0, 1, 2].map((i) => {
    const n = (period + i * 2) % count;
    const [metric, target, label] = rules[n][(Math.floor(period / count) + i) % 3];
    return { slotId: slots[n], metric, target, label, progress: 0, claimed: false };
  });
  return { period, items, claimed: false };
}

export function currentHunts(saved?: Partial<Hunts>, day = dayUTC()): Hunts {
  function restore(key: Period) {
    const previous = saved?.[key];
    const period = key === 'daily' ? day : weekUTC(day);
    let set = generate(period, key === 'weekly');
    if (previous?.period === period && Array.isArray(previous.items)) {
      const legacy = generate(period, key === 'weekly', legacyCount);
      if (
        legacy.items.every(
          (h, i) => h.slotId === previous.items[i]?.slotId && h.metric === previous.items[i]?.metric
        )
      )
        set = legacy;
      for (const item of set.items) {
        const old = previous.items.find(
          (x) => x?.slotId === item.slotId && x.metric === item.metric
        );
        if (old && Number.isFinite(old.progress)) {
          item.progress = Math.max(0, Math.min(item.target, old.progress));
          item.claimed = old.claimed === true && item.progress === item.target;
        }
      }
      set.claimed = previous.claimed === true;
    }
    return set;
  }
  return { daily: restore('daily'), weekly: restore('weekly') };
}

export function advance(hunts: Hunts, round: CompleteRound) {
  const completed: string[] = [];
  for (const key of periods)
    for (const h of hunts[key].items) {
      if (h.slotId !== round.slotId || h.progress >= h.target) continue;
      const value =
        h.metric === 'triggeredBonus'
          ? Number(round.triggeredBonus)
          : h.metric === 'multiplier'
            ? round.multiplier
            : (round.events[h.metric] ?? 0);
      h.progress = Math.min(
        h.target,
        h.metric === 'goldenSquaresTriggered'
          ? h.progress + value
          : Math.max(h.progress, Math.floor(value))
      );
      if (h.progress === h.target) completed.push(h.label);
    }
  return completed;
}

// Keep just the initial board and the latest free spin with its pre-spin counters.
// A refresh can replay an interrupted animation without drawing another outcome.
export interface Pending {
  base: Outcome;
  choice?: ResolvedFreeSpinChoice;
  wheel?: number;
  collected?: boolean;
  wheelWon?: boolean;
  free?: { before: object; result: Outcome; events: Mechanics; win: number };
}
export interface Session {
  id: string;
  mode: Mode;
  day: number;
  slotId: string;
  remaining: number;
  bank: number;
  best: number;
  profit: number;
  pending?: Pending;
}
export interface Entry extends Session {
  ended: number;
  claimed: boolean;
}
export interface Challenges {
  tournamentState: { tournamentSession: Session | null; attempts: Partial<Record<Mode, number>> };
  tournamentHistory: Entry[];
  mechanicHunts: Hunts;
}
export const initialBank = (mode: Mode) => formats[mode].bet * formats[mode].spins;
export const score = (s: Session) =>
  s.mode === 'multi' ? s.best : (100 * s.profit) / initialBank(s.mode);
export const top = (history: Entry[], mode: Mode) =>
  history
    .filter((e) => e.mode === mode)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 10);
export const tierNames = ['Bronze', 'Prata', 'Ouro', 'Platina'];
export function tier(s: Session) {
  return (s.mode === 'multi' ? [5, 15, 30] : [-25, 0, 50]).filter((min) => score(s) >= min).length;
}

function validPending(p: Pending, slotId: string) {
  const matches = (o: Outcome) => {
    if (!o || !Number.isFinite(o.totalWin) || o.totalWin < 0) return false;
    if ('newExpandingWilds' in o && 'next' in o) {
      return (
        slotId === 'rip-city' &&
        Array.isArray(o.grid) &&
        o.grid.length === 25 &&
        Array.isArray(o.lines) &&
        Array.isArray(o.newExpandingWilds) &&
        Number.isSafeInteger(o.next?.remaining) &&
        o.next.remaining >= 0 &&
        Number.isFinite(o.next.paid)
      );
    }
    if ('rawGrid' in o) return slotId === 'zeus-vs-hades' && Array.isArray(o.newExpandingWilds);
    if (!Array.isArray(o.cascades)) return false;
    switch (slotId) {
      case 'sweet-bonanza-2500':
        return 'bombs' in o && Array.isArray(o.bombs) && !!o.scatterResult;
      case 'sugar-rush-1000':
        return 'finalSpots' in o && !!o.scatterResult;
      case '5-lions-megaways':
        return 'maxWildMultiplierInSpin' in o && !!o.scatterResult;
      case 'le-bandit':
        return 'goldenFeature' in o;
      case 'power-of-merlin-megaways':
        return 'scatterSummary' in o && !!o.scatterSummary;
      default:
        return false;
    }
  };
  return (
    matches(p.base) &&
    (!p.free || (matches(p.free.result) && Number.isFinite(p.free.win) && !!p.free.before)) &&
    (!p.choice || (Array.isArray(p.choice.multipliers) && Number.isInteger(p.choice.spins)))
  );
}

function valid(s: Session | null | undefined): s is Session {
  return (
    !!s &&
    typeof s.id === 'string' &&
    s.id.length > 0 &&
    modes.includes(s.mode) &&
    Number.isSafeInteger(s.day) &&
    s.day >= 0 &&
    (s.slotId === featured(s.mode, s.day) || s.slotId === featured(s.mode, s.day, legacyCount)) &&
    Number.isInteger(s.remaining) &&
    s.remaining >= 0 &&
    s.remaining <= formats[s.mode].spins &&
    [s.bank, s.best].every((n) => Number.isFinite(n) && n >= 0) &&
    (!s.pending || validPending(s.pending, s.slotId))
  );
}
export function restoreChallenges(saved: Partial<Challenges> = {}): Challenges {
  const state = saved.tournamentState;
  const s = state?.tournamentSession;
  const attempts: Partial<Record<Mode, number>> = {};
  for (const mode of modes) {
    const date = state?.attempts?.[mode];
    if (typeof date === 'number' && Number.isSafeInteger(date)) attempts[mode] = date;
  }
  const session =
    valid(s) && s.remaining > 0 && s.bank >= formats[s.mode].bet
      ? { ...s, profit: s.bank - initialBank(s.mode) }
      : null;
  if (session) attempts[session.mode] = session.day;
  const history = Array.isArray(saved.tournamentHistory) ? saved.tournamentHistory : [];
  return {
    tournamentState: { tournamentSession: session, attempts },
    tournamentHistory: history
      .filter((e) => valid(e) && Number.isFinite(e.ended) && typeof e.claimed === 'boolean')
      .map((e) => ({ ...e, pending: undefined, profit: e.bank - initialBank(e.mode) })),
    mechanicHunts: currentHunts(saved.mechanicHunts),
  };
}
