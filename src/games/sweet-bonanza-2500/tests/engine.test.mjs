// node --test src/games/sweet-bonanza-2500/tests/engine.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Same Vite SSR setup as scripts/challenges.test.mjs, with an explicit root so the
// '/src/...' paths resolve to the repository root regardless of the current directory.
const vite = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { resolveSpin, remainingSessionCap } =
  await vite.ssrLoadModule('/src/games/sweet-bonanza-2500/engine/spinResolver.ts');
const { MATH_CONFIG, classifyWinTier } =
  await vite.ssrLoadModule('/src/games/sweet-bonanza-2500/config/mathConfig.ts');

const BET = 20;
const ROUND_CAP = Math.round(BET * MATH_CONFIG.maxWinMultiplier * 100) / 100;
const SEEDS = 50;
const round2 = (n) => Math.round(n * 100) / 100;

// The engine is a singleton with a global uid counter, so equal seeds give different uids.
// Renumber them by order of appearance before comparing timelines.
function normalizeUids(timeline) {
  const ids = new Map();
  const walk = (value) => {
    if (Array.isArray(value)) return value.map(walk);
    if (value === null || typeof value !== 'object') return value;
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === 'uid') {
        if (!ids.has(v)) ids.set(v, ids.size + 1);
        out[key] = ids.get(v);
      } else {
        out[key] = walk(v);
      }
    }
    return out;
  };
  return walk(timeline);
}

// Everything except the payout fields affected by the cap.
function generation(timeline) {
  const { totalWin: _w, cappedAtMaxWin: _c, winTier: _t, ...rest } = normalizeUids(timeline);
  return rest;
}

const MODES = [
  ['base', {}],
  ['base + forceScatters 4', { forceScatters: 4 }],
  ['free_spin', {}],
  ['super_free_spin', {}],
];
const modeOf = (label) => label.split(' ')[0];

function firstFreeSpinWithWin(prefix) {
  for (let i = 0; i < 500; i++) {
    const options = { baseBet: BET, mode: 'free_spin', anteBet: false, seed: `${prefix}${i}` };
    const timeline = resolveSpin(options);
    if (timeline.totalWin > 0) return { options, timeline };
  }
  throw new Error(`no free_spin seed with a positive win for prefix ${prefix}`);
}

// Same algorithm as runFreeSpinsSession in SweetBonanzaView.tsx, without UI or timers.
function simulateSession({ startAcc, spins, seedOf, bet = BET, mode = 'free_spin' }) {
  const maxWinCap = remainingSessionCap(bet, 0);
  let remaining = spins;
  let acc = startAcc;
  let index = 0;
  const rounds = [];
  while (remaining > 0 && acc < maxWinCap) {
    remaining -= 1;
    const seed = seedOf(index++);
    const remainingWinCap = remainingSessionCap(bet, acc);
    const timeline = resolveSpin({ baseBet: bet, mode, anteBet: false, seed, remainingWinCap });
    let reachedMax = false;
    if (timeline.totalWin > 0) {
      acc = round2(acc + timeline.totalWin);
      reachedMax = timeline.cappedAtMaxWin || acc >= maxWinCap;
    }
    rounds.push({ seed, remainingWinCap, totalWin: timeline.totalWin, accAfter: acc, reachedMax });
    if (reachedMax) return { acc, rounds, reachedMax: true, maxWinCap };
    if (timeline.scatterResult.retriggeredFreeSpins) remaining += timeline.scatterResult.awardedSpins;
  }
  return { acc, rounds, reachedMax: false, maxWinCap };
}

const rawWin = (seed, mode = 'free_spin') =>
  resolveSpin({ baseBet: BET, mode, anteBet: false, seed }).totalWin;

test('Property 1: caps above the raw win, above the round cap or NaN keep the timeline identical', () => {
  for (const [label, extra] of MODES) {
    for (let i = 0; i < SEEDS; i++) {
      const options = { baseBet: BET, mode: modeOf(label), anteBet: false, ...extra, seed: `sb-compat-${i}` };
      const plain = resolveSpin(options);
      const expected = normalizeUids(plain);
      for (const remainingWinCap of [plain.totalWin + 1, 10 * ROUND_CAP, Number.NaN]) {
        assert.deepStrictEqual(
          normalizeUids(resolveSpin({ ...options, remainingWinCap })),
          expected,
          `${label} seed ${options.seed} remainingWinCap ${remainingWinCap}`
        );
      }
    }
  }
});

test('Property 2: a small cap limits only the payout', () => {
  const { options, timeline: plain } = firstFreeSpinWithWin('sb-cap-');
  assert.equal(plain.cappedAtMaxWin, false);
  const remainingWinCap = Math.max(0.01, round2(plain.totalWin / 2));
  assert.ok(remainingWinCap > 0 && remainingWinCap < plain.totalWin, `${options.seed} raw ${plain.totalWin}`);

  const capped = resolveSpin({ ...options, remainingWinCap });
  assert.equal(capped.totalWin, remainingWinCap);
  assert.equal(capped.cappedAtMaxWin, true);
  assert.equal(capped.winTier, classifyWinTier(capped.totalWin, BET));
  assert.deepStrictEqual(generation(capped), generation(plain));
});

test('remainingWinCap 0 pays nothing and reports the cap as reached', () => {
  const { options, timeline: plain } = firstFreeSpinWithWin('sb-cap-');
  const zeroWin = Array.from({ length: SEEDS }, (_, i) =>
    resolveSpin({ baseBet: BET, mode: 'free_spin', anteBet: false, seed: `sb-zero-${i}` })
  ).find((t) => t.totalWin === 0);
  assert.ok(zeroWin, 'expected a zero-win free_spin seed');

  for (const [seed, before] of [[options.seed, plain], [zeroWin.seed, zeroWin]]) {
    const capped = resolveSpin({ baseBet: BET, mode: 'free_spin', anteBet: false, seed, remainingWinCap: 0 });
    assert.equal(capped.totalWin, 0, seed);
    assert.equal(capped.cappedAtMaxWin, true, seed);
    assert.equal(capped.winTier, 'none', seed);
    assert.deepStrictEqual(generation(capped), generation(before), seed);
  }
});

test('remainingWinCap above the round cap never raises it', () => {
  for (const [label, extra] of MODES) {
    for (let i = 0; i < SEEDS; i++) {
      const options = { baseBet: BET, mode: modeOf(label), anteBet: false, ...extra, seed: `sb-above-${i}` };
      for (const remainingWinCap of [undefined, 10 * ROUND_CAP, Number.POSITIVE_INFINITY]) {
        const t = resolveSpin({ ...options, remainingWinCap });
        assert.ok(t.totalWin <= ROUND_CAP, `${label} ${options.seed} ${remainingWinCap}: ${t.totalWin}`);
        if (t.cappedAtMaxWin) assert.equal(t.totalWin, ROUND_CAP);
      }
    }
  }
});

test('remainingSessionCap boundaries', () => {
  assert.equal(remainingSessionCap(20, 0), 500000);
  assert.equal(remainingSessionCap(20, 1234.56), 498765.44);
  assert.equal(remainingSessionCap(20, 500000), 0);
  assert.equal(remainingSessionCap(20, 600000), 0);
});

test('Property 3: a session near the cap ends exactly at the cap on the round that reaches it', () => {
  const seedOf = (i) => `sb-session-${i}`;
  for (const delta of [0.01, BET, 5 * BET]) {
    const startAcc = round2(ROUND_CAP - delta);

    // Expected stop round, computed independently from the uncapped raw wins.
    let expectedStop = -1;
    for (let i = 0, a = startAcc; i < 500; i++) {
      a = round2(a + rawWin(seedOf(i)));
      if (a >= ROUND_CAP) {
        expectedStop = i;
        break;
      }
    }
    assert.ok(expectedStop >= 0, `no seed reaches the cap for delta ${delta}`);

    const session = simulateSession({ startAcc, spins: 500, seedOf });
    assert.equal(session.maxWinCap, ROUND_CAP);
    assert.equal(session.reachedMax, true, `delta ${delta}`);
    assert.equal(session.acc, ROUND_CAP, `delta ${delta}`);
    assert.equal(session.rounds.length, expectedStop + 1, `delta ${delta}`);
    session.rounds.forEach((r, i) => {
      assert.ok(r.accAfter <= ROUND_CAP, `delta ${delta} round ${i}: ${r.accAfter}`);
      assert.equal(r.reachedMax, i === expectedStop, `delta ${delta} round ${i}`);
      assert.equal(r.remainingWinCap, remainingSessionCap(BET, i === 0 ? startAcc : session.rounds[i - 1].accAfter));
    });
  }
});

test('Property 3: a session below the cap pays the plain sum of uncapped wins', () => {
  const session = simulateSession({ startAcc: 0, spins: 10, seedOf: (i) => `sb-session-${i}` });
  assert.equal(session.reachedMax, false);
  assert.ok(session.rounds.length >= 10);
  let sum = 0;
  for (const r of session.rounds) {
    const raw = rawWin(r.seed);
    assert.equal(r.totalWin, raw, r.seed);
    sum = round2(sum + raw);
  }
  assert.equal(session.acc, sum);
  assert.ok(session.acc < session.maxWinCap);
});
