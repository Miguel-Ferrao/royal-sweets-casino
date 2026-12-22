// Run from the repository root:
// node src/games/le-bandit/tests/simulate-bonus.mjs [sessions] [seed] [scatters]
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const count = Number(process.argv[2] ?? 100_000);
const seed = Number(process.argv[3] ?? 20261222);
const scatters = Number(process.argv[4] ?? 5);
assert(Number.isSafeInteger(count) && count > 0);
assert([3, 4, 5].includes(scatters));
let state = seed >>> 0;
function rng() {
  state = (state + 0x6D2B79F5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { LeBanditEngine, createEmptyGoldenMatrix } =
    await vite.ssrLoadModule('/src/games/le-bandit/engine/LeBanditEngine.ts');
  const { LE_BANDIT_MATH_CONFIG, LE_BANDIT_MAX_WIN_MULT } =
    await vite.ssrLoadModule('/src/games/le-bandit/config/mathConfig.ts');
  const { LE_BANDIT_BONUS_MODES } =
    await vite.ssrLoadModule('/src/games/le-bandit/config/symbols.ts');
  const engine = new LeBanditEngine(rng);
  let sum = 0, sumSq = 0, max = 0, maxBonus = 0, totalSpins = 0, triggerSum = 0;
  const baseBet = 1;
  const cap = baseBet * LE_BANDIT_MAX_WIN_MULT;
  // Mirror LeBanditView: paid forced-scatter spin, separate Free Spins session
  // with its own 10,000x cap, persistent gold, upgrades and all retriggers.
  // No account-specific loyalty boost (coinBoost = 1).
  for (let i = 0; i < count; i++) {
    const trigger = engine.spin({ baseBet, forcedScatters: scatters });
    assert.equal(trigger.scatterCount, scatters);
    let mode = trigger.triggeredBonus;
    assert(mode);
    let remaining = LE_BANDIT_BONUS_MODES[mode].spins;
    let golden = createEmptyGoldenMatrix();
    let bonusWin = 0;
    let rainbowSeen = false;
    while (remaining > 0 && bonusWin < cap) {
      remaining--;
      totalSpins++;
      const result = engine.spin({ baseBet, bonusMode: mode, incomingGoldenSquares: golden,
        bonusProgress: { remaining: remaining + 1, rainbowSeen } });
      rainbowSeen ||= result.finalGrid.some(col => col.includes('rainbow'));
      bonusWin = Math.round(Math.min(cap, bonusWin + result.totalWin) * 100) / 100;
      golden = result.outgoingGoldenSquares;
      remaining += result.retriggerSpins;
      if (result.upgradedToGlitters) mode = 'all_that_glitters';
    }
    assert(rainbowSeen);
    const payout = trigger.totalWin + bonusWin;
    sum += payout;
    sumSq += payout * payout;
    triggerSum += trigger.totalWin;
    max = Math.max(max, payout);
    maxBonus = Math.max(maxBonus, bonusWin);
    if ((i + 1) % 10_000 === 0) console.error(`${i + 1}/${count}`);
  }
  const mean = sum / count;
  const target = LE_BANDIT_MATH_CONFIG.targetRtp / 100;
  // Prefer whole prices if the sample is within 0.2 percentage points of the target.
  const whole = Math.round(mean / target);
  const price = Math.abs(mean / whole - target) <= 0.002
    ? whole : Math.round(mean / target * 100) / 100;
  console.log(JSON.stringify({
    count, seed, scatters, totalSpins, meanPayout: mean, meanTrigger: triggerSum / count,
    meanBonus: (sum - triggerSum) / count, maxPayout: max, maxBonus,
    standardError: Math.sqrt(Math.max(0, sumSq / count - mean * mean) / count),
    targetRtp: target * 100, suggestedPrice: price, resultingRtp: mean / price * 100,
  }, null, 2));
} finally {
  await vite.close();
}
