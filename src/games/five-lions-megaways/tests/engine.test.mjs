import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { FiveLionsEngine } = await vite.ssrLoadModule('/src/games/five-lions-megaways/engine/FiveLionsEngine.ts');
const { FREE_SPIN_OPTIONS } = await vite.ssrLoadModule('/src/games/five-lions-megaways/config/symbols.ts');
const { FS_WILD_WEIGHTS } = await vite.ssrLoadModule('/src/games/five-lions-megaways/config/mathConfig.ts');

test('Mystery selects all six duration and multiplier pairs without hybrid tiers', () => {
  const engine = new FiveLionsEngine('mystery-regression');
  const seen = new Set();
  for (let i = 0; i < 256; i++) {
    const choice = engine.resolveFreeSpinOption('fs_mystery');
    const tier = FREE_SPIN_OPTIONS.find(option => option.spins === choice.spins);
    assert.ok(choice.wasMystery && tier?.multipliers);
    assert.deepEqual(choice.multipliers, tier.multipliers);
    assert.ok(FS_WILD_WEIGHTS[choice.multipliers[0]] > 0);
    seen.add(choice.spins);
  }
  assert.equal(seen.size, 6);
});
