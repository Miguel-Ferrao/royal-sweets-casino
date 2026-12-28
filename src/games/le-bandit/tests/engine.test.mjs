// node --test src/games/le-bandit/tests/engine.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { LeBanditEngine, createEmptyGoldenMatrix } =
  await vite.ssrLoadModule('/src/games/le-bandit/engine/LeBanditEngine.ts');
const modes = ['luck_of_the_bandit', 'all_that_glitters', 'treasure_rainbow'];

function matrix(cells) {
  const gold = createEmptyGoldenMatrix();
  for (const [c, r] of cells) gold[c][r] = true;
  return gold;
}
const coin = (value) => ({ type: 'coin_silver', value });
const pot = { type: 'pot', value: 0 };
const clover = { type: 'clover', value: 3 };

test('two pots activate one at a time with a fresh coin round between Pot 1 and Pot 2', () => {
  const engine = new LeBanditEngine();
  // Cycle 0 (5 open squares): coin(5), clover(3x), pot1@(2,0), pot2@(3,0), coin(10)
  // Cycle 1 (3 open squares): coin(5), coin(5), coin(5) -> Pot 2 collects new coins + Pot 1
  // Cycle 2 (3 open squares): coin(2), coin(2), coin(2) -> no pending pots, ends
  const items = [
    coin(5), clover, pot, pot, coin(10),
    coin(5), coin(5), coin(5),
    coin(2), coin(2), coin(2),
  ];
  engine.rollRevealItem = () => {
    assert(items.length, 'unexpected reveal');
    return items.shift();
  };
  const result = engine.resolveGoldenSquaresFeature(
    matrix([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]), { col: 0, row: 1 }, 1, false, true,
  );
  assert.equal(result.cycles.length, 3);
  const [c0, c1, c2] = result.cycles;
  // Cycle 0: clover multiplies coin(5)->15; ONLY Pot 1 activates (25), Pot 2 stays waiting at 0
  assert.equal(c0.clovers[0].targets[0].after, 15);
  assert.equal(c0.pots.length, 1);
  assert.deepEqual({ col: c0.pots[0].col, row: c0.pots[0].row, totalAfter: c0.pots[0].totalAfter }, { col: 2, row: 0, totalAfter: 25 });
  assert(c0.remainingItems.some(i => i.col === 3 && i.row === 0 && i.type === 'pot' && i.value === 0));
  assert(c0.willRespin);

  // Cycle 1: 3 open squares reopen for fresh coins, then Pot 2 collects 15 + Pot 1 (25) = 40
  assert.equal(c1.reveals.length, 3);
  assert.equal(c1.pots.length, 1);
  assert.deepEqual({ col: c1.pots[0].col, row: c1.pots[0].row, totalAfter: c1.pots[0].totalAfter }, { col: 3, row: 0, totalAfter: 40 });
  assert(c1.pots[0].sources.some(s => s.col === 2 && s.row === 0 && s.type === 'pot' && s.value === 25));
  assert.equal(c1.remainingItems.reduce((sum, item) => sum + item.value, 0), 40);
  assert(c1.willRespin);

  // Cycle 2: 3 open squares reopen for final coins (6), no pots left
  assert.equal(c2.reveals.length, 3);
  assert.equal(c2.pots.length, 0);
  assert(!c2.willRespin);
  assert.equal(result.totalMultiplier, 46);
  assert.equal(items.length, 0);
});

test('three pots activate strictly one per round with fresh reveals between each and a trailing clover without double-counting', () => {
  const engine = new LeBanditEngine();
  // Golden squares: (0,0), (1,0), (2,0), (3,0)
  // Cycle 0: pot1, pot2, pot3, coin(10) -> Pot 1 collects 10
  // Cycle 1: coin(5)@(3,0) -> Pot 2 collects Pot 1 (10) + 5 = 15
  // Cycle 2: coin(20)@(3,0) -> Pot 3 collects Pot 2 (15) + 20 = 35
  // Cycle 3: clover(3x)@(3,0) adjacent to Pot 3@(2,0) -> Pot 3 becomes 105
  const items = [pot, pot, pot, coin(10), coin(5), coin(20), clover];
  engine.rollRevealItem = () => {
    assert(items.length, 'unexpected reveal');
    return items.shift();
  };
  const result = engine.resolveGoldenSquaresFeature(
    matrix([[0, 0], [1, 0], [2, 0], [3, 0]]), { col: 0, row: 1 }, 1, false, true,
  );
  assert.equal(result.cycles.length, 4);
  assert.deepEqual(result.cycles.map(c => c.pots.map(p => p.totalAfter)), [[10], [15], [35], []]);
  assert.equal(result.cycles[1].reveals.length, 1);
  assert.equal(result.cycles[2].reveals.length, 1);
  assert.equal(result.cycles[2].pots[0].sources.find(s => s.type === 'pot')?.value, 15);
  assert.equal(result.cycles[3].clovers[0].targets[0].before, 35);
  assert.equal(result.cycles[3].clovers[0].targets[0].after, 105);
  assert.equal(result.totalMultiplier, 105);
  assert.equal(items.length, 0);
});

test('zero RNG cannot select a forbidden coin; base bronze retains fractional coins', () => {
  const engine = new LeBanditEngine(() => 0);
  assert.deepEqual(engine.rollRevealItem(false, false), { type: 'coin_bronze', value: 0.2 });
  assert.deepEqual(engine.rollRevealItem(false, true), { type: 'coin_bronze', value: 1 });
  assert.deepEqual(engine.rollRevealItem(true, true), { type: 'coin_silver', value: 5 });
});

test('only Treasure guarantees every spin; other guarantees depend on session history', () => {
  const engine = new LeBanditEngine(() => 0.8);
  engine.findWinningClusters = () => [];
  for (const bonusMode of modes) {
    const spin = (remaining, rainbowSeen) => engine.spin({
      baseBet: 1, bonusMode, bonusProgress: { remaining, rainbowSeen },
    }).finalGrid.flat().includes('rainbow');
    assert.equal(spin(8, false), bonusMode === 'treasure_rainbow');
    assert.equal(spin(1, true), bonusMode === 'treasure_rainbow');
    assert(spin(1, false));
  }
});

test('retrigger defers the fallback, upgrades retain history and natural repeats remain possible', () => {
  const engine = new LeBanditEngine(() => 0.8);
  engine.findWinningClusters = () => [];
  engine.drawScatterCount = () => 4;
  const result = engine.spin({ baseBet: 1, bonusMode: modes[0], bonusProgress: { remaining: 1, rainbowSeen: false } });
  assert(result.upgradedToGlitters);
  assert.equal(result.retriggerSpins, 4);
  assert(!result.finalGrid.flat().includes('rainbow'));
  for (const bonusMode of modes.slice(0, 2)) {
    const opts = { bonusMode, bonusProgress: { remaining: 1, rainbowSeen: true } };
    assert(!engine.shouldSpawnRainbow(opts, 0));
    assert(new LeBanditEngine(() => 0.1).shouldSpawnRainbow(opts, 0));
    assert.equal(new LeBanditEngine(() => 0.19).shouldSpawnRainbow(opts, 0), bonusMode === modes[0]);
  }
});

test('Rainbow FeatureSpins have integer coins in every reveal cycle', () => {
  const engine = new LeBanditEngine();
  for (let i = 0; i < 500; i++) {
    const result = engine.spin({ baseBet: 1, rainbowFeature: true });
    assert(result.goldenFeature);
    for (const cycle of result.goldenFeature.cycles) {
      for (const item of cycle.reveals.filter(r => r.type.startsWith('coin_'))) {
        assert(Number.isInteger(item.value) && item.value >= 1);
      }
    }
  }
});

test('the fallback works without gold or winning clusters', () => {
  const engine = new LeBanditEngine(() => 0.8);
  engine.findWinningClusters = () => [];
  for (const bonusMode of modes) {
    const result = engine.spin({ baseBet: 1, bonusMode, bonusProgress: { remaining: 1, rainbowSeen: false } });
    assert.equal(result.initialGrid.flat().filter(s => s === 'rainbow').length, 1);
    assert.equal(result.finalGrid.flat().filter(s => s === 'rainbow').length, 1);
    assert.equal(result.goldenFeature, null);
  }
});

test('each mode reveals integer coins on persistent gold; Treasure excludes bronze', () => {
  const engine = new LeBanditEngine();
  engine.drawScatterCount = () => 0;
  for (const bonusMode of modes) {
    for (let i = 0; i < 200; i++) {
      const incomingGoldenSquares = Array.from({ length: 6 }, () => Array(5).fill(true));
      const result = engine.spin({ baseBet: 1, bonusMode, incomingGoldenSquares, bonusProgress: { remaining: 1, rainbowSeen: false } });
      assert(result.finalGrid.flat().includes('rainbow'));
      assert(result.goldenFeature);
      for (const cycle of result.goldenFeature.cycles) {
        for (const item of cycle.reveals.filter(r => r.type.startsWith('coin_'))) {
          assert(Number.isInteger(item.value) && item.value >= 1);
          if (bonusMode === 'treasure_rainbow') assert.notEqual(item.type, 'coin_bronze');
        }
      }
      assert(result.outgoingGoldenSquares.flat().every(v => v === (bonusMode !== 'luck_of_the_bandit')));
    }
  }
});

test('five forced scatters award the existing Treasure mode', () => {
  const engine = new LeBanditEngine();
  const result = engine.spin({ baseBet: 1, forcedScatters: 5 });
  assert.equal(result.triggeredBonus, 'treasure_rainbow');
  assert.equal(result.scatterCount, 5);
});

test('configured buy prices and natural bonus odds match the calibration report', async () => {
  const { readFile } = await import('node:fs/promises');
  const report = JSON.parse(await readFile(new URL('./calibration-results.json', import.meta.url), 'utf8'));
  const { LE_BANDIT_MATH_CONFIG: config } = await vite.ssrLoadModule('/src/games/le-bandit/config/mathConfig.ts');
  const tolerance = 0.2; // percentage points on the calibration sample
  const closeToTarget = rtp => assert(Math.abs(rtp - config.targetRtp) <= tolerance, `RTP estimate: ${rtp}%`);
  const prices = [config.buyLuckCostMultiplier, config.buyGlittersCostMultiplier, config.buyTreasureCostMultiplier];
  for (let i = 0; i < prices.length; i++) {
    assert.equal(prices[i], report.bonusPurchases[i].suggestedPrice);
    closeToTarget(report.bonusPurchases[i].meanPayout / prices[i] * 100);
  }
  const total = report.baseBatches.reduce((sum, batch) => sum + batch.countPerStratum, 0);
  const mean = report.baseBatches[0].means.map((_, i) =>
    report.baseBatches.reduce((sum, batch) => sum + batch.means[i] * batch.countPerStratum, 0) / total);
  const p = config.baseScatterProbs;
  const ordinary = mean[0] + p.s1 * (mean[1] - mean[0]) + p.s2 * (mean[2] - mean[0]);
  const bonuses = [p.s3, p.s4, p.s5].reduce((sum, prob, i) =>
    sum + prob * (mean[i + 3] + report.bonusPurchases[i].meanBonus - mean[0]), 0);
  closeToTarget((ordinary + bonuses) * 100);
  closeToTarget((ordinary + config.bonusHuntScatterMultiplier * bonuses) / config.bonusHuntCostMultiplier * 100);
  const rainbowCount = report.rainbowBatches.reduce((sum, batch) => sum + batch.count, 0);
  const rainbowMean = report.rainbowBatches.reduce((sum, batch) => sum + batch.rainbowMean * batch.count, 0) / rainbowCount;
  closeToTarget(rainbowMean / config.rainbowFeatureCostMultiplier * 100);
});
