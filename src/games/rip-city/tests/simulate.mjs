// Node 24. Each sample includes the entry spin and all resulting free spins.
import { SeededPRNG } from '../../../core/rng/prng.ts';
import { initialState, spin } from '../engine.ts';
import { CAP, COST } from '../math.ts';

const [count = '500000', seed = 'rip-v1', ...modes] = process.argv.slice(2);
const rounds = Number(count);
if (!Number.isSafeInteger(rounds) || rounds < 1) throw Error('Invalid sample size');
for (const mode of modes.length ? modes : Object.keys(COST)) {
  const rng = new SeededPRNG(seed + '-' + mode);
  let sum = 0,
    squares = 0,
    triggers = 0,
    entries = 0,
    spins = 0,
    caps = 0;
  for (let i = 0; i < rounds; i++) {
    let state = spin(rng, mode, initialState(), 1).next;
    entries += state.paid;
    if (state.bonus) triggers++;
    while (state.remaining) state = spin(rng, mode, state, 1).next;
    spins += 1 + state.played;
    if (state.paid === CAP) caps++;
    sum += state.paid;
    squares += state.paid ** 2;
  }
  const mean = sum / rounds;
  const pct = 100 / COST[mode];
  const round = (n) => Number(n.toFixed(4));
  console.log(
    JSON.stringify({
      mode,
      seed,
      rounds,
      spins,
      triggers,
      caps,
      entryMean: round(entries / rounds),
      mean: round(mean),
      rtp: round(mean * pct),
      standardError: round(pct * Math.sqrt((squares / rounds - mean ** 2) / rounds)),
    })
  );
}
