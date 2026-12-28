// node --test src/games/zeus-vs-hades/tests/engine.test.mjs

import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const { SeededPRNG } = await vite.ssrLoadModule('/src/core/rng/prng.ts');
const { ZeusVsHadesEngine } = await vite.ssrLoadModule(
  '/src/games/zeus-vs-hades/engine/ZeusVsHadesEngine.ts'
);

test('Zeus vs Hades: distribuição de multiplicadores mantém 2× como mais frequente com médios e altos visíveis', () => {
  const engine = new ZeusVsHadesEngine(new SeededPRNG('zvh-mult-test'));

  const sampleMode = (mode) => {
    const counts = new Map();
    let total = 0;
    for (let i = 0; i < 4000; i++) {
      const res = engine.spin({ baseBet: 1, mode, isFreeSpin: true, forceExpandingWild: true });
      for (const ew of res.newExpandingWilds) {
        counts.set(ew.multiplier, (counts.get(ew.multiplier) ?? 0) + 1);
        total++;
      }
    }
    const share = (fn) => {
      let s = 0;
      for (const [m, c] of counts.entries()) if (fn(m)) s += c;
      return s / total;
    };
    return { counts, total, share };
  };

  const oly = sampleMode('olympus');
  const had = sampleMode('hades');

  for (const [label, s] of [['olympus', oly], ['hades', had]]) {
    const c2 = s.counts.get(2) ?? 0;
    for (const [m, c] of s.counts.entries()) {
      if (m !== 2) {
        assert.ok(c2 > c, `${label}: 2× (${c2}) deve continuar mais frequente que ${m}× (${c})`);
      }
    }
    assert.ok(s.share((m) => m === 2) < 0.27, `${label}: 2× demasiado dominante`);
    assert.ok(s.share((m) => m >= 3 && m <= 5) >= 0.34, `${label}: 3×–5× demasiado raros`);
    assert.ok(s.share((m) => m >= 6 && m <= 10) >= 0.25, `${label}: 6×–10× demasiado raros`);
    assert.ok(s.share((m) => m >= 20) >= 0.04, `${label}: 20×–100× demasiado raros`);
  }

  assert.ok(
    had.share((m) => m >= 20) > oly.share((m) => m >= 20),
    'Hades deve ter mais multiplicadores 20×–100× do que Olympus'
  );
});

test('first Wild, additional sticky reels and Super use independent probabilities', async () => {
  const { ZVH_MATH_PROFILES } = await vite.ssrLoadModule('/src/games/zeus-vs-hades/config/mathConfig.ts');
  for (const mode of ['olympus', 'hades']) {
    const profile = ZVH_MATH_PROFILES[mode];
    const roll = (profile.firstWildChance + Math.max(profile.fsExpWildChancePerReel, profile.superWildChance)) / 2;
    const engine = new ZeusVsHadesEngine({ next: () => roll });
    const request = { mode, baseBet: 20, isFreeSpin: true };
    const regular = engine.spin(request);
    assert.equal(regular.newExpandingWilds.length, 1);
    const next = engine.spin({ ...request, stickyWilds: regular.activeExpandingWilds });
    assert.equal(next.newExpandingWilds.length, 0);
    assert.deepEqual(next.activeExpandingWilds, regular.activeExpandingWilds);
    assert.equal(engine.spin({ ...request, superSession: true }).newExpandingWilds.length, 0);
    assert.equal(engine.spin({ ...request, superSession: true, forceExpandingWild: true }).newExpandingWilds.length, 1);
  }
});
