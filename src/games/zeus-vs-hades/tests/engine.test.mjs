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

test('Zeus vs Hades: multiplicadores médios predominam e os extremos continuam mais frequentes em Hades', () => {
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
    const p2 = s.share((m) => m === 2);
    const high = s.share((m) => m >= 20);
    const expectedHigh = label === 'olympus' ? 0.02 : 0.035;
    assert.ok(p2 >= 0.06 && p2 <= 0.14, `${label}: frequência de 2× fora do perfil`);
    assert.ok(s.share((m) => m >= 4 && m <= 8) >= 0.55, `${label}: 4×–8× demasiado raros`);
    assert.ok(s.share((m) => m >= 3 && m <= 5) >= 0.34, `${label}: 3×–5× demasiado raros`);
    assert.ok(s.share((m) => m >= 6 && m <= 10) >= 0.40, `${label}: 6×–10× demasiado raros`);
    assert.ok(Math.abs(high - expectedHigh) < 0.01, `${label}: frequência de 20×–100× fora do perfil`);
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
    const roll = (profile.fsWildChances[0] + Math.max(profile.fsWildChances[1], profile.superWildChances[0])) / 2;
    const engine = new ZeusVsHadesEngine({ next: () => roll });
    const request = { mode, baseBet: 20, isFreeSpin: true };
    const regular = engine.spin(request);
    assert.equal(regular.newExpandingWilds.length, 1);
    const next = engine.spin({ ...request, stickyWilds: regular.activeExpandingWilds });
    assert.equal(next.newExpandingWilds.length, 0);
    assert.deepEqual(next.activeExpandingWilds, regular.activeExpandingWilds);
    assert.equal(engine.spin({ ...request, superSession: true }).newExpandingWilds.length, 0);
    assert.equal(engine.spin({ ...request, superSession: true, forceExpandingWild: true }).newExpandingWilds.length, 1);

    for (const superSession of [false, true]) {
      const chances = superSession ? profile.superWildChances : profile.fsWildChances;
      assert.ok(profile.fsReelWeights.wild <= (mode === 'olympus' ? 5.5 : 6.5));
      assert.ok(chances[2] >= (superSession ? 0.0045 : 0.0025));
      for (let count = 0; count < chances.length; count++) {
        const threshold = chances[count];
        for (let target = 0; target < 5; target++) {
          const stickyWilds = Object.fromEntries(
            [0, 1, 2, 3, 4].filter((col) => col !== target).slice(0, count)
              .map((col) => [col, { col, multiplier: 5, winner: mode }])
          );
          // Skip the 25 regular cells and reject all eligible reels before the target.
          const targetDraw = 25 + Math.max(0, target - count);
          const at = (value) => {
            let draw = 0;
            const rng = { next: () => draw++ === targetDraw ? value : 0.99 };
            return new ZeusVsHadesEngine(rng).spin({ ...request, stickyWilds, superSession });
          };
          const below = at(threshold - 1e-9);
          assert.equal(below.newExpandingWilds.length, 1);
          assert.equal(below.newExpandingWilds[0].col, target);
          assert.deepEqual(at(threshold).activeExpandingWilds, stickyWilds);
        }
        if (count >= 2) assert.ok(chances[count] > 0 && chances[count] <= chances[count - 1]);
      }
    }
  }
});
