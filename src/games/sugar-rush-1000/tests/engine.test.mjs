// node --test src/games/sugar-rush-1000/tests/engine.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const { SugarRushEngine } = await vite.ssrLoadModule(
  '/src/games/sugar-rush-1000/engine/SugarRushEngine.ts'
);

function countScatters(grid) {
  let n = 0;
  for (let c = 0; c < grid.length; c++) {
    for (let r = 0; r < grid[c].length; r++) {
      if (grid[c][r] === 'scatter') n++;
    }
  }
  return n;
}

test('Super Rush: Scatters podem cair durante tumbles (Base e Free Spins) e permanecem fixos até ao fim', () => {
  const engine = new SugarRushEngine();
  let baseTumbleSpawns = 0;
  let baseTumbleTriggers = 0;
  let fsTumbleSpawns = 0;

  for (let i = 0; i < 2500; i++) {
    const res = engine.spin({ baseBet: 1, mode: 'base', seed: `sr-tumble-base-${i}` });
    const initCount = countScatters(res.initialGrid);
    const finalCount = countScatters(res.finalGrid);
    assert.equal(res.scatterResult.count, finalCount);
    assert.ok(finalCount >= initCount, 'Scatters nunca podem desaparecer durante tumbles');

    // Nunca mais de 1 scatter por coluna em qualquer passo
    for (const grid of [res.initialGrid, ...res.cascades.map((s) => s.gridAfter)]) {
      for (let c = 0; c < grid.length; c++) {
        const colScatters = grid[c].filter((s) => s === 'scatter').length;
        assert.ok(colScatters <= 1, `Coluna ${c} tem ${colScatters} scatters`);
      }
    }

    if (finalCount > initCount) {
      assert.ok(res.cascades.length > 0, 'Novo scatter só pode surgir se houver cascata');
      baseTumbleSpawns++;
      if (initCount < 3 && finalCount >= 3) {
        assert.equal(res.scatterResult.triggeredFreeSpins, true);
        baseTumbleTriggers++;
      }
    }
  }

  for (let i = 0; i < 1500; i++) {
    const res = engine.spin({ baseBet: 1, mode: 'free_spin', seed: `sr-tumble-fs-${i}` });
    const initCount = countScatters(res.initialGrid);
    const finalCount = countScatters(res.finalGrid);
    assert.ok(finalCount >= initCount);
    if (finalCount > initCount) fsTumbleSpawns++;
  }

  assert.ok(baseTumbleSpawns > 20, `Esperava Scatters em tumbles no jogo base, obtido ${baseTumbleSpawns}`);
  assert.ok(baseTumbleTriggers >= 1, `Esperava pelo menos 1 bónus disparado por Scatter em tumble`);
  assert.ok(fsTumbleSpawns > 10, `Esperava Scatters em tumbles nas Free Spins, obtido ${fsTumbleSpawns}`);
});

test('Normal and Super buys use separate scatter weights for the same draw', () => {
  const engine = new SugarRushEngine();
  const entry = { mode: 'base', baseBet: 20, seed: 'sugar/tiers/209' };
  assert.equal(engine.spin({ ...entry, forceBonusBuyScatters: true }).scatterResult.count, 6);
  assert.equal(engine.spin({ ...entry, forceBonusBuyScatters: 'super' }).scatterResult.count, 7);
});

test("Free spins preserve symbol rarity, positive refill clumping and natural entry tiers", async () => {
  const { SUGAR_RUSH_MATH_CONFIG: config } = await import('../config/mathConfig.ts');
  const weights = Object.keys(config.baseSymbolWeights).map((id) => config.freeSpinSymbolWeights[id]);
  assert.ok(weights.every((w, i) => w > 0 && (!i || w < weights[i - 1])));
  assert.ok(config.refillClumpChance >= 0.04 && config.refillClumpChance < 1);
  const limits = [[.72, .80], [.16, .22], [.03, .05], [.007, .012], [.0025, .004]];
  for (const tiers of [config.bonusBuyScatterWeights, config.superBuyScatterWeights]) {
    const total = tiers.reduce((sum, tier) => sum + tier.weight, 0);
    assert.deepEqual(tiers.map((tier) => tier.count), [3, 4, 5, 6, 7]);
    for (const [i, { weight }] of tiers.entries()) {
      const [min, max] = limits[i];
      assert.ok(weight / total >= min && weight / total <= max);
    }
  }
});
