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

const { SugarRushEngine, createSuperBonusSpotsMatrix, freeSpinBudget } = await vite.ssrLoadModule(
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
  const refill = [config.baseRefillClumpChance, config.freeSpinRefillClumpChance, config.superFreeSpinRefillClumpChance];
  assert.ok(refill.every((chance, i) => chance > 0 && chance < 1 && (!i || chance > refill[i - 1])));
  assert.ok(config.superFreeSpinClumpChance > config.freeSpinClumpChance);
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

test('activation and free spins share one 25,000× budget, including fractional prizes', () => {
  const engine = new SugarRushEngine();
  const bet = 20;
  const triggerWin = 25;
  const budget = freeSpinBudget(bet, triggerWin);
  assert.equal(budget, 499975);
  assert.equal(freeSpinBudget(50, 12.5), 1249987.5);
  assert.equal(freeSpinBudget(bet, 500000), 0);
  const prior = budget - 1;
  const result = engine.spin({
    mode: 'super_free_spin', baseBet: bet, seed: 'sticky/2/0',
    stickySpots: createSuperBonusSpotsMatrix(), remainingWinCap: budget - prior,
  });
  assert.equal(result.maxWinCapped, true);
  assert.equal(triggerWin + prior + result.totalWin, bet * 25000);
});

test('Super starts at 2×, persists through multiple retriggers and resumes at the same spin', () => {
  const engine = new SugarRushEngine();
  let stickySpots = createSuperBonusSpotsMatrix();
  assert.ok(stickySpots.flat().every(hits => hits === 2));
  let remaining = 10, retriggers = 0, played = 0, budget = freeSpinBudget(20, 0);
  while (remaining > 0 && budget > 0) {
    const request = { mode: 'super_free_spin', seed: `sticky/96/${played}`, baseBet: 20, stickySpots, remainingWinCap: budget };
    const spin = engine.spin(request);
    if (played === 10 || played === 30) {
      const resumed = engine.spin({ ...JSON.parse(JSON.stringify(request)), freeSpinsPlayed: played });
      assert.deepEqual(resumed.finalGrid, spin.finalGrid);
      assert.deepEqual(resumed.finalSpots, spin.finalSpots);
      assert.equal(resumed.totalWin, spin.totalWin);
    }
    assert.equal(spin.finalSpots.freeSpinsPlayed, ++played);
    for (const col of spin.finalSpots.keys()) {
      assert.ok(spin.finalSpots[col].every((hits, row) => hits >= stickySpots[col][row] && hits <= 11));
    }
    stickySpots = spin.finalSpots;
    budget -= spin.totalWin;
    remaining += spin.scatterResult.awardedSpins - 1;
    if (spin.scatterResult.retriggeredFreeSpins) retriggers++;
  }
  assert.equal(retriggers, 4);
  assert.equal(played, 50);
});

test('refills use settled neighbours on both sides and below, never a removed tile or scatter', () => {
  const engine = new SugarRushEngine();
  const symbols = ['gummy_orange', 'gummy_red', 'star_green', 'heart_orange'];
  const grid = Array.from({ length: 7 }, (_, col) =>
    Array.from({ length: 7 }, (_, row) => symbols[(col + row) % symbols.length]));
  // Remove a vertical group in the centre. The two survivors fall to rows 5 and 6.
  grid[3] = ['jelly_pink', 'gummy_purple', ...Array(5).fill('round_pink')];
  grid[4][1] = 'scatter';
  engine.generateInitialGrid = () => grid;
  const hints = new Set();
  const firstRowHints = new Set();
  for (let i = 0; i < 64; i++) {
    let calls = 0;
    engine.pickRegularSymbol = (_rng, _mode, hint) => {
      if (calls < 5) {
        const allowed = [grid[2][calls], grid[4][calls]];
        if (calls > 0) allowed.push(symbols[(calls - 1) % symbols.length]);
        if (calls === 4) allowed.push('jelly_pink');
        assert.ok(allowed.includes(hint) && hint !== 'scatter');
        hints.add(hint);
        if (calls === 0) firstRowHints.add(hint);
      }
      return symbols[calls++ % symbols.length];
    };
    engine.spin({ mode: 'base', baseBet: 20, seed: 'refill/' + i, forceBonusBuyScatters: true });
  }
  assert.ok(hints.has('jelly_pink'));
  assert.deepEqual(firstRowHints, new Set([grid[2][0], grid[4][0]]));
});
