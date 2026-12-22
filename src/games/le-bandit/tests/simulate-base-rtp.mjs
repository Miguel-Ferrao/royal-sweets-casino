// node src/games/le-bandit/tests/simulate-base-rtp.mjs [spins per stratum] [seed] [bonus mean 3] [bonus mean 4] [bonus mean 5]
// Stratified sampling avoids estimating the rarest bonuses from only a few natural hits.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const count = Number(process.argv[2] ?? 100_000);
let state = Number(process.argv[3] ?? 20261225) >>> 0;
const seed = state;
const bonusMeans = process.argv.slice(4).map(Number);
assert(count > 0 && Number.isSafeInteger(count));
assert(bonusMeans.length === 0 || (bonusMeans.length === 3 && bonusMeans.every(n => n > 0)));
function rng() {
  state = (state + 0x6D2B79F5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const { LeBanditEngine } = await vite.ssrLoadModule('/src/games/le-bandit/engine/LeBanditEngine.ts');
  const { LE_BANDIT_MATH_CONFIG: config } = await vite.ssrLoadModule('/src/games/le-bandit/config/mathConfig.ts');
  const engine = new LeBanditEngine(rng);
  const means = [];
  for (let scatters = 0; scatters <= 5; scatters++) {
    // Override only scatter count, not the forced-buy path: natural Rainbows remain possible.
    engine.drawScatterCount = () => scatters;
    let sum = 0;
    for (let i = 0; i < count; i++) sum += engine.spin({ baseBet: 1 }).totalWin;
    means.push(sum / count);
    console.error(`Stratum ${scatters}: ${means.at(-1)}`);
  }
  let sum = 0;
  engine.drawScatterCount = () => 0;
  for (let i = 0; i < count; i++) sum += engine.spin({ baseBet: 1, rainbowFeature: true }).totalWin;
  const rainbowMean = sum / count;
  const result = { countPerStratum: count, seed, means, rainbowMean };
  if (bonusMeans.length) {
    const p = config.baseScatterProbs;
    const ordinary = means[0] + p.s1 * (means[1] - means[0]) + p.s2 * (means[2] - means[0]);
    const bonusContribution = [p.s3, p.s4, p.s5].reduce((sum, prob, i) =>
      sum + prob * (means[i + 3] + bonusMeans[i] - means[0]), 0);
    const target = config.targetRtp / 100;
    const scale = (target - ordinary) / bonusContribution;
    Object.assign(result, { ordinary, bonusContribution, currentBaseRtp: (ordinary + bonusContribution) * 100,
      currentHuntRtp: (ordinary + bonusContribution * config.bonusHuntScatterMultiplier) / config.bonusHuntCostMultiplier * 100,
      currentRainbowRtp: rainbowMean / config.rainbowFeatureCostMultiplier * 100,
      suggestedScatterScale: scale, suggestedHuntCost: (ordinary + (target - ordinary) * config.bonusHuntScatterMultiplier) / target,
      suggestedRainbowCost: rainbowMean / target });
  }
  console.log(JSON.stringify(result, null, 2));
} finally { await vite.close(); }
