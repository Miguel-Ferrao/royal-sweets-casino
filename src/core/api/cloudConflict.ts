import { compare, larger, stored, type Money } from '../money';
import { cumulativeXpForLevel } from '../progression/vipConfig';
import { trimHistory } from '../wallet/history';
import type { AchievementProgress, PlayerRecordsState } from '../progression/progressionStore';

interface Progress {
  level: number;
  xp: number;
  state: Record<string, unknown>;
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function effectiveTotalXp(snap: Progress) {
  return Math.max(Number(fields(snap.state.progression).totalXp) || 0,
    cumulativeXpForLevel(snap.level) + (Number(snap.xp) || 0));
}

/** Positive means local leads. Neither money nor the revision measures progress. */
export function compareProgress(local: Progress, remote: Progress): number {
  const a = fields(local.state.wallet);
  const b = fields(remote.state.wallet);
  const xpUnits = (snap: Progress) => Math.floor(snap.xp) * 200 +
    Number(fields(snap.state.progression).xpFraction ?? Math.round(snap.xp % 1 * 200));
  return local.level - remote.level || xpUnits(local) - xpUnits(remote) ||
    effectiveTotalXp(local) - effectiveTotalXp(remote) ||
    (Number(a.totalSpins) || 0) - (Number(b.totalSpins) || 0) ||
    compare(stored(a.totalWagered), stored(b.totalWagered));
}

interface Permanent {
  unlockedThemes: string[];
  achievements: Record<string, AchievementProgress>;
  records: PlayerRecordsState;
  biggestWin: Money;
  biggestMultiplier: number;
}

// Match the Hall of Fame's two rankings without double counting a shared win.
function mergeRecords(a: PlayerRecordsState, b: PlayerRecordsState): PlayerRecordsState {
  const unique = new Map(a.topWins.map(w => [w.id, w]));
  for (const w of b.topWins) if (!unique.has(w.id)) unique.set(w.id, w);
  const wins = [...unique.values()];
  const byMult = wins.slice().sort((x, y) => y.multiplier - x.multiplier || y.win - x.win).slice(0, 12);
  const byWin = wins.sort((x, y) => y.win - x.win || y.multiplier - x.multiplier).slice(0, 12);
  const perSlot = { ...a.perSlot };
  for (const [id, stats] of Object.entries(b.perSlot)) {
    const prev = perSlot[id];
    perSlot[id] = {
      bestMultiplier: Math.max(prev?.bestMultiplier || 0, stats.bestMultiplier),
      biggestWin: Math.max(prev?.biggestWin || 0, stats.biggestWin),
      spins: Math.max(prev?.spins || 0, stats.spins),
    };
  }
  return {
    ...a,
    perSlot,
    topWins: [...new Set([...byMult, ...byWin])],
    totalBonusSessions: Math.max(a.totalBonusSessions, b.totalBonusSessions),
    maxSingleBet: Math.max(a.maxSingleBet, b.maxSingleBet),
    maxVaultObserved: Math.max(a.maxVaultObserved, b.maxVaultObserved),
    zeusMaxExpWildMult: Math.max(a.zeusMaxExpWildMult, b.zeusMaxExpWildMult),
    leBanditGoldenActivations: Math.max(a.leBanditGoldenActivations, b.leBanditGoldenActivations),
  };
}

export function mergePermanent(a: Permanent, b: Permanent): Permanent {
  const achievements = { ...a.achievements };
  for (const [id, value] of Object.entries(b.achievements)) {
    if (!value || typeof value !== 'object') continue;
    const prev = achievements[id];
    const stamps = [prev?.unlockedAt, value.unlockedAt].filter((v): v is number => typeof v === 'number');
    achievements[id] = {
      ...prev,
      progress: Math.max(Number(prev?.progress) || 0, Number(value.progress) || 0),
      unlockedAt: stamps.length ? Math.min(...stamps) : null,
      claimed: prev?.claimed === true || value.claimed === true,
    };
  }
  return {
    unlockedThemes: [...new Set([...a.unlockedThemes, ...b.unlockedThemes])],
    achievements,
    records: mergeRecords(a.records, b.records),
    biggestWin: larger(a.biggestWin, b.biggestWin),
    biggestMultiplier: Math.max(a.biggestMultiplier, b.biggestMultiplier),
  };
}

export const KEEPALIVE_MAX_BYTES = 60_000;

// Wallet history is newest first, wins oldest first. Never mutate the persisted snapshot.
export function exitPayload<T extends { state: Record<string, unknown>; wins: unknown[] }>(body: T) {
  const wallet = fields(body.state.wallet);
  let history = Array.isArray(wallet.history) ? wallet.history : [];
  let wins = body.wins;
  let payload = body;
  const encoder = new TextEncoder();
  while (encoder.encode(JSON.stringify(payload)).length > KEEPALIVE_MAX_BYTES) {
    const shorter = trimHistory(history, Math.floor(history.length / 2));
    if (shorter.length < history.length) history = shorter;
    else if (wins.length) wins = wins.slice(Math.ceil(wins.length / 2));
    else return null;
    payload = { ...body, wins, state: { ...body.state, wallet: { ...wallet, history } } };
  }
  return payload;
}
