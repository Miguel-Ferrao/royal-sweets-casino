import { SeededPRNG } from '../src/core/rng/prng.ts';
import { spin, bonus, CAP, COST } from '../src/games/forja-da-aurora/engine.ts';

const [base = 300000, buy = 30000, seed = 'aurora-v1'] = process.argv.slice(2);
for (const [mode, rounds] of [
  ['base', Number(base)],
  ['buy', Number(buy)],
]) {
  if (!rounds) continue;
  const rng = new SeededPRNG(seed + '-' + mode);
  let entry = 0,
    sum = 0,
    squares = 0,
    hits = 0,
    forge = 0,
    triggers = 0,
    peak = 0,
    capped = 0;
  for (let i = 0; i < rounds; i++) {
    const first = spin(rng, mode);
    let value = first.win;
    entry += value;
    if (first.steps.some((s) => s.forged.length)) forge++;
    if (first.award) {
      triggers++;
      for (const { board } of bonus(rng, first.award, value)) value += board.win;
    }
    if (value > CAP * 100) throw Error('Cap exceeded');
    if (value === CAP * 100) capped++;
    if (value) hits++;
    peak = Math.max(peak, value / 100);
    sum += value;
    squares += value ** 2;
  }
  const cost = mode === 'buy' ? COST : 1;
  const sigma = Math.sqrt(squares / rounds - (sum / rounds) ** 2);
  console.log(
    JSON.stringify({
      mode,
      rounds,
      seed,
      rtpPct: sum / rounds / cost,
      error95pp: (1.96 * sigma) / Math.sqrt(rounds) / cost,
      sdInBets: sigma / 100,
      entryPct: entry / rounds / cost,
      hitPct: (hits * 100) / rounds,
      forgePct: (forge * 100) / rounds,
      triggers,
      oneIn: rounds / triggers,
      peak,
      capped,
    })
  );
}
