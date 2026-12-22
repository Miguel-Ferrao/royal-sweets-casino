// node --test src/games/le-bandit/tests/engine.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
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

test('two pots collect after clovers, transfer the whole first pot, then reactivate', () => {
  const engine = new LeBanditEngine();
  const items = [coin(5), clover, pot, pot, coin(10), coin(5), coin(5), coin(5)];
  engine.rollRevealItem = () => {
    assert(items.length, 'unexpected reveal');
    return items.shift();
  };
  const result = engine.resolveGoldenSquaresFeature(
    matrix([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]), { col: 0, row: 1 }, 1, false, true,
  );
  assert.equal(result.cycles.length, 2);
  const [first, second] = result.cycles;
  assert.equal(first.clovers[0].targets[0].after, 15);
  assert.deepEqual(first.pots.map(p => p.totalAfter), [25, 25]);
  assert.deepEqual(first.pots[1].sources, [{ col: 2, row: 0, type: 'pot', value: 25 }]);
  assert.equal(first.remainingItems.reduce((sum, item) => sum + item.value, 0), 25);
  assert(first.willRespin);
  assert.equal(second.reveals.length, 3);
  assert(!second.willRespin);
  assert.equal(result.totalMultiplier, 40);
  assert.equal(items.length, 0);
});

test('three pots and a later clover preserve the cumulative payout without counting it twice', () => {
  const engine = new LeBanditEngine();
  const items = [pot, pot, pot, coin(10), clover];
  engine.rollRevealItem = () => {
    assert(items.length, 'unexpected reveal');
    return items.shift();
  };
  const result = engine.resolveGoldenSquaresFeature(
    matrix([[0, 0], [1, 0], [2, 0], [3, 0]]), { col: 0, row: 1 }, 1, false, true,
  );
  assert.deepEqual(result.cycles[0].pots.map(p => p.totalAfter), [10, 10, 10]);
  assert.equal(result.cycles[0].pots[2].sources[0].value, 10);
  assert.equal(result.cycles[1].clovers[0].targets[0].before, 10);
  assert.equal(result.totalMultiplier, 30);
});

test('zero RNG cannot select a forbidden coin; base bronze distribution stays unchanged', () => {
  const engine = new LeBanditEngine(() => 0);
  assert.deepEqual(engine.rollRevealItem(false, false), { type: 'coin_bronze', value: 0.2 });
  assert.deepEqual(engine.rollRevealItem(false, true), { type: 'coin_bronze', value: 1 });
  assert.deepEqual(engine.rollRevealItem(true, true), { type: 'coin_silver', value: 5 });
});

test('all bonus modes have a rainbow even with no gold or winning clusters', () => {
  const engine = new LeBanditEngine();
  engine.findWinningClusters = () => [];
  for (const bonusMode of modes) {
    const result = engine.spin({ baseBet: 1, bonusMode });
    assert.equal(result.initialGrid.flat().filter(s => s === 'rainbow').length, 1);
    assert.equal(result.finalGrid.flat().filter(s => s === 'rainbow').length, 1);
    assert.equal(result.goldenFeature, null);
  }
});

test('each mode reveals integer coins on persistent gold; Treasure excludes bronze', () => {
  const engine = new LeBanditEngine();
  for (const bonusMode of modes) {
    for (let i = 0; i < 200; i++) {
      const incomingGoldenSquares = Array.from({ length: 6 }, () => Array(5).fill(true));
      const result = engine.spin({ baseBet: 1, bonusMode, incomingGoldenSquares });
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
