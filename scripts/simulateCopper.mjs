// node scripts/simulateCopper.mjs [base spins] [sessions per bonus] [seed]
// Validation run: node scripts/simulateCopper.mjs 60000000 600000 sol-valida
import {
  CAP,
  COST,
  bonuses,
  resolve,
  SCATTER,
  settle,
  lines,
  evaluate,
  WILD,
} from '../src/games/sol-de-cobre/engine.ts';
import { SeededPRNG } from '../src/core/rng/prng.ts';
import assert from 'node:assert/strict';

const full = evaluate(Array(25).fill(WILD), [], 50);
assert.equal(full.length, lines.length);
const test = { hits: full };
settle(test, 49, 2, 1);
assert.equal(test.total, CAP * 2);
assert.equal(test.win, CAP * 2 - 49);
assert.equal(evaluate(Array(25).fill(SCATTER), []).length, 0);
const crossing = evaluate(Array(25).fill(1), [
  { cells: [0, 5], factor: 3 },
  { cells: [5], factor: 5 },
]);
assert.equal(crossing[0].factor, 8);

for (const mode of ['base', ...bonuses]) {
  const rng = new SeededPRNG((process.argv[4] ?? 'cobre') + '-' + mode);
  const n =
    mode === 'base' ? Number(process.argv[2] ?? 5000000) : Number(process.argv[3] ?? 250000);
  if (!n) continue;
  let sum = 0,
    sq = 0,
    hits = 0,
    bonus = 0,
    suns = 0,
    boards = 0,
    caps = 0,
    max = 0,
    entry = 0;
  for (let i = 0; i < n; i++) {
    const spins = resolve(rng, mode);
    const win = spins.at(-1).total;
    if (!(win >= 0 && win <= CAP)) throw Error('cap');
    if (win === CAP) caps++;
    if (mode === 'base' && spins.length > 1) bonus++;
    for (const b of spins)
      if (b.mode === mode) {
        boards++;
        if (b.flares.length) suns++;
      }
    max = Math.max(win, max);
    if (win > 0) hits++;
    entry += spins[0].win;
    sum += win;
    sq += win * win;
  }
  const avg = sum / n,
    scale = 100 / COST[mode],
    f = (x) => +x.toFixed(4);
  console.log(mode, {
    n,
    rtp: f(scale * avg),
    ci95pp: f(scale * 1.96 * Math.sqrt((sq / n - avg * avg) / n)),
    hit: f((100 * hits) / n),
    sunPct: f((100 * suns) / boards),
    bonusPct: f((100 * bonus) / n),
    entry: f(entry / n),
    max,
    caps,
  });
}
