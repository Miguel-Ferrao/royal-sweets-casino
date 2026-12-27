import { resolveRound, triggerRate } from '../src/games/ferrao-canyon/engine.ts';

const scale = Number(process.argv[2] ?? 20);
if (!Number.isInteger(scale) || scale < 1) throw Error('Escala inteira mínima de 1');
let bonusMean;
for (const [mode, minimum] of [['buy', 30000], ['base', 1000000], ['ante', 1000000]]) {
  const n = scale * minimum;
  const wins = new Float64Array(n);
  let triggers = 0, cost = 0, total = 0, regular = 0, cap = 0;
  for (let i = 0; i < n; i++) {
    const round = resolveRound({
      baseBet: 1, seed: 'canyon-' + mode + i, ante: mode === 'ante', buyBonus: mode === 'buy',
    });
    if (round.freeSpins) triggers++;
    else regular += round.totalWin;
    if (round.maxWinReached) cap++;
    wins[i] = round.totalWin;
    cost += round.cost;
    total += round.totalWin;
  }
  wins.sort();
  // Purchases and natural triggers share the same conditional distribution.
  // Reuse the larger sample to reduce the variance of rare bonus outcomes.
  if (mode === 'buy') bonusMean = total / n;
  const p = triggerRate * (mode === 'ante' ? 2 : 1);
  const mean = mode === 'buy' ? bonusMean : regular / (n - triggers) * (1-p) + p * bonusMean;
  const pct = predicate => +(100 * wins.filter(predicate).length / n).toFixed(4);
  console.log({
    mode, n, rawRtp: 100 * total / cost, stratifiedRtp: 100 * mean * n / cost,
    triggers, frequency: triggers / n, cap,
    percentiles: [.25,.5,.75,.9].map(q => wins[Math.ceil(n * q) - 1]),
    under25: pct(x => x < 25), from100: pct(x => x >= 100), from500: pct(x => x >= 500),
  });
}
