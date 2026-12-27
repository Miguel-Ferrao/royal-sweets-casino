// node --test src/games/ferrao-forge/tests/engine.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const vite = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const symbols = await vite.ssrLoadModule('/src/games/ferrao-forge/config/symbols.ts');
const math = await vite.ssrLoadModule('/src/games/ferrao-forge/config/mathConfig.ts');
const engine = await vite.ssrLoadModule('/src/games/ferrao-forge/engine/FerraoForgeEngine.ts');

/** Helper: build column-major 5x3 grid from 3 visual rows (row 0 = top, row 2 = bottom). */
function gridFromRows(rows) {
  assert.equal(rows.length, 3);
  const grid = Array.from({ length: 5 }, () => Array(3));
  for (let r = 0; r < 3; r++) {
    assert.equal(rows[r].length, 5);
    for (let c = 0; c < 5; c++) {
      grid[c][r] = rows[r][c];
    }
  }
  return grid;
}

/** Helper: build column-major 5x3 HotSpot grid from 3 visual rows. */
function hotSpotsFromRows(rows) {
  assert.equal(rows.length, 3);
  const hs = Array.from({ length: 5 }, () => Array(3));
  for (let r = 0; r < 3; r++) {
    assert.equal(rows[r].length, 5);
    for (let c = 0; c < 5; c++) {
      hs[c][r] = rows[r][c];
    }
  }
  return hs;
}

test('determinismo: mesma seed produz rondas Base e Bonus Buy exatamente idênticas', () => {
  for (const buyBonus of [false, true]) {
    const a = engine.resolveRound({ baseBet: 2, seed: `ff-det-${buyBonus}`, buyBonus });
    const b = engine.resolveRound({ baseBet: 2, seed: `ff-det-${buyBonus}`, buyBonus });
    assert.deepStrictEqual(a, b);
    assert.equal(a.cost, buyBonus ? 200 : 2);
  }
});

test('20 linhas fixas exatas e paytable oficial dos 7 símbolos Nexo', () => {
  assert.equal(math.PAYLINES.length, 20);
  const expectedLines = [
    [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
    [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 2, 1, 0, 1],
    [1, 0, 1, 2, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
    [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 2, 2, 0],
  ];
  assert.deepStrictEqual(math.PAYLINES, expectedLines);

  const expectedPay = {
    nexo_crm: { 3: 1.25, 4: 5, 5: 25 },
    nexo_proposta: { 3: 1, 4: 4, 5: 20 },
    nexo_hub: { 3: 0.75, 4: 2.5, 5: 12.5 },
    nexo_wallet: { 3: 0.4, 4: 1.25, 5: 5 },
    nexo_connect: { 3: 0.4, 4: 1.25, 5: 5 },
    nexo_growth: { 3: 0.15, 4: 0.5, 5: 3.75 },
    nexo_lite: { 3: 0.15, 4: 0.5, 5: 3.75 },
  };
  for (const [id, pay] of Object.entries(expectedPay)) {
    assert.deepStrictEqual(symbols.REGULAR_SYMBOL_META[id].pay, pay);
  }
});

test('WILD substitui todos os regulares (nunca BONUS) e nunca cai nos rolos 1 e 5 (índices 0 e 4)', () => {
  // Substituição em linha com WILD nos rolos 2, 3 e 4 (índices 1, 2, 3)
  const grid = gridFromRows([
    ['nexo_lite', 'nexo_growth', 'nexo_wallet', 'nexo_connect', 'nexo_hub'],
    ['nexo_crm', 'wild', 'wild', 'wild', 'nexo_crm'],
    ['nexo_hub', 'nexo_connect', 'nexo_wallet', 'nexo_growth', 'nexo_lite'],
  ]);
  const wins = engine.evaluatePaylines(grid, engine.createEmptyHotSpots(), 10);
  const line1 = wins.find((w) => w.lineNumber === 1);
  assert.ok(line1);
  assert.equal(line1.symbol, 'nexo_crm');
  assert.equal(line1.count, 5);
  assert.equal(line1.winMultiplier, 25);
  assert.equal(line1.win, 250);

  // WILD nunca substitui BONUS
  const bonusWildGrid = gridFromRows([
    ['bonus', 'wild', 'wild', 'nexo_crm', 'nexo_hub'],
    ['nexo_lite', 'nexo_growth', 'nexo_wallet', 'nexo_connect', 'nexo_proposta'],
    ['nexo_proposta', 'nexo_connect', 'nexo_wallet', 'nexo_growth', 'nexo_lite'],
  ]);
  const bwWins = engine.evaluatePaylines(bonusWildGrid, engine.createEmptyHotSpots(), 1);
  assert.ok(bwWins.every((w) => w.symbol !== 'bonus'));

  // Invariante em 1.500 rondas Base + 250 Bonus Buy (grelhas iniciais e todos os tumbles/refills)
  let sawWildOnMidReels = false;
  const checkGrid = (g, ctx) => {
    for (let row = 0; row < 3; row++) {
      assert.notEqual(g[0][row], 'wild', `WILD proibido no rolo 1 (${ctx})`);
      assert.notEqual(g[4][row], 'wild', `WILD proibido no rolo 5 (${ctx})`);
    }
    for (let col = 1; col <= 3; col++) {
      for (let row = 0; row < 3; row++) {
        if (g[col][row] === 'wild') sawWildOnMidReels = true;
      }
    }
  };

  for (let i = 0; i < 1500; i++) {
    const r = engine.resolveRound({ baseBet: 1, seed: `ff-wild-base-${i}` });
    checkGrid(r.base.initialGrid, `base-${i}-init`);
    for (const tb of r.base.tumbles) checkGrid(tb.gridAfter, `base-${i}-tb-${tb.tumbleIndex}`);
    if (r.freeSpins) {
      for (const sp of r.freeSpins.spins) {
        checkGrid(sp.initialGrid, `base-${i}-fs-${sp.spinIndex}-init`);
        for (const tb of sp.tumbles) checkGrid(tb.gridAfter, `base-${i}-fs-${sp.spinIndex}-tb-${tb.tumbleIndex}`);
      }
    }
  }
  for (let i = 0; i < 250; i++) {
    const r = engine.resolveRound({ baseBet: 1, seed: `ff-wild-buy-${i}`, buyBonus: true });
    for (const sp of r.freeSpins.spins) {
      checkGrid(sp.initialGrid, `buy-${i}-fs-${sp.spinIndex}-init`);
      for (const tb of sp.tumbles) checkGrid(tb.gridAfter, `buy-${i}-fs-${sp.spinIndex}-tb-${tb.tumbleIndex}`);
    }
  }
  assert.ok(sawWildOnMidReels, 'WILD deve surgir nos rolos 2, 3 e 4');
});

test('Hot Spot Multiplier: soma nas células vencedoras (0 -> 1x) e incremento único +1x mesmo com várias linhas sobrepostas', () => {
  // Grelha onde as linhas 1 ([1,1,1,1,1]), 16 ([1,1,0,1,1]) e 17 ([1,1,2,1,1]) cruzam (0,1) e (1,1)!
  const grid = gridFromRows([
    ['nexo_lite', 'nexo_growth', 'nexo_crm', 'nexo_wallet', 'nexo_connect'],
    ['nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_hub', 'nexo_proposta'],
    ['nexo_hub', 'nexo_proposta', 'nexo_crm', 'nexo_lite', 'nexo_growth'],
  ]);
  const hotSpots = hotSpotsFromRows([
    [5, 0, 2, 9, 9],
    [2, 3, 0, 7, 8], // Note cols 3 and 4 have 7 and 8 but are NOT part of 3-of-a-kind!
    [0, 0, 4, 9, 9],
  ]);

  const wins = engine.evaluatePaylines(grid, hotSpots, 2);
  // Line 1: (0,1)=2 + (1,1)=3 + (2,1)=0 => sum = 5 -> 1.25 * 5 = 6.25x
  const l1 = wins.find((w) => w.lineNumber === 1);
  assert.ok(l1);
  assert.equal(l1.count, 3);
  assert.equal(l1.hotSpotSum, 5);
  assert.equal(l1.effectiveMultiplier, 5);
  assert.equal(l1.winMultiplier, 6.25);
  assert.equal(l1.win, 12.5);

  // Line 16 ([1,1,0,1,1]): (0,1)=2 + (1,1)=3 + (2,0)=2 => sum = 7 -> 1.25 * 7 = 8.75x
  const l16 = wins.find((w) => w.lineNumber === 16);
  assert.ok(l16);
  assert.equal(l16.hotSpotSum, 7);
  assert.equal(l16.effectiveMultiplier, 7);
  assert.equal(l16.winMultiplier, 8.75);

  // Line 17 ([1,1,2,1,1]): (0,1)=2 + (1,1)=3 + (2,2)=4 => sum = 9 -> 1.25 * 9 = 11.25x
  const l17 = wins.find((w) => w.lineNumber === 17);
  assert.ok(l17);
  assert.equal(l17.hotSpotSum, 9);
  assert.equal(l17.effectiveMultiplier, 9);
  assert.equal(l17.winMultiplier, 11.25);

  // Resolve spin with dead refills: cells (0,1) and (1,1) were crossed by 3+ lines,
  // yet MUST increment by ONLY +1x (2 -> 3 and 3 -> 4), NEVER +3x!
  const spin = engine.resolveSpin({
    baseBet: 2,
    rng: engine.createSeededRng('ff-hs-overlap'),
    mode: 'base',
    forcedGrid: grid,
    initialHotSpots: hotSpots,
    refillQueue: [
      ['nexo_wallet'],
      ['nexo_connect'],
      ['nexo_lite', 'nexo_growth', 'nexo_hub'],
      [],
      [],
    ],
  });

  assert.equal(spin.tumbles.length, 1);
  const hsAfter = spin.tumbles[0].hotSpotsAfter;
  assert.equal(hsAfter[0][1], 3, '(0,1) incrementou exatamente +1x (2 -> 3)');
  assert.equal(hsAfter[1][1], 4, '(1,1) incrementou exatamente +1x (3 -> 4)');
  assert.equal(hsAfter[2][0], 3, '(2,0) incrementou +1x (2 -> 3)');
  assert.equal(hsAfter[2][1], 1, '(2,1) passou de 0 -> 1x');
  assert.equal(hsAfter[2][2], 5, '(2,2) incrementou +1x (4 -> 5)');
  // Non-exploding cells remain untouched
  assert.equal(hsAfter[3][1], 7);
  assert.equal(hsAfter[4][1], 8);
});

test('BONUS Scatter não rebenta durante tumbles, paga 2x/5x/20x + 10/15/20 FS na Base e +5 FS em retrigger', () => {
  // 3 BONUS at top row (cols 0, 2, 4) + winning line on middle row (nexo_crm x3 on cols 0,1,2)
  const grid = gridFromRows([
    ['bonus', 'nexo_growth', 'bonus', 'nexo_connect', 'bonus'],
    ['nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_wallet', 'nexo_lite'],
    ['nexo_hub', 'nexo_proposta', 'nexo_lite', 'nexo_growth', 'nexo_hub'],
  ]);

  const baseSpin = engine.resolveSpin({
    baseBet: 10,
    rng: engine.createSeededRng('ff-bonus-keep'),
    mode: 'base',
    forcedGrid: grid,
    refillQueue: [
      ['nexo_connect'],
      ['nexo_wallet'],
      ['nexo_proposta'],
      [],
      [],
    ],
  });

  assert.equal(baseSpin.tumbles.length, 1);
  // BONUS symbols on (0,0) and (2,0) dropped down to row 1 after middle row exploded, while (4,0) stayed at (4,0)
  assert.equal(baseSpin.finalGrid[0][1], 'bonus');
  assert.equal(baseSpin.finalGrid[2][1], 'bonus');
  assert.equal(baseSpin.finalGrid[4][0], 'bonus');
  assert.equal(baseSpin.scatter.count, 3);
  assert.equal(baseSpin.scatter.winMult, 2);
  assert.equal(baseSpin.scatter.win, 20);
  assert.equal(baseSpin.scatter.freeSpinsAwarded, 10);

  // 4 BONUS -> 5x + 15 FS (Base) vs +5 FS (Free Spins retrigger)
  const fourBonusGrid = gridFromRows([
    ['bonus', 'bonus', 'bonus', 'bonus', 'nexo_lite'],
    ['nexo_crm', 'nexo_proposta', 'nexo_hub', 'nexo_wallet', 'nexo_connect'],
    ['nexo_growth', 'nexo_lite', 'nexo_crm', 'nexo_proposta', 'nexo_hub'],
  ]);
  const base4 = engine.resolveSpin({
    baseBet: 1,
    rng: engine.createSeededRng('ff-b4'),
    mode: 'base',
    forcedGrid: fourBonusGrid,
  });
  assert.equal(base4.scatter.winMult, 5);
  assert.equal(base4.scatter.freeSpinsAwarded, 15);

  const fs4 = engine.resolveSpin({
    baseBet: 1,
    rng: engine.createSeededRng('ff-b4-fs'),
    mode: 'free_spins',
    forcedGrid: fourBonusGrid,
  });
  assert.equal(fs4.scatter.winMult, 5);
  assert.equal(fs4.scatter.freeSpinsAwarded, 5);

  // 5 BONUS -> 20x + 20 FS (Base) vs +5 FS (Free Spins retrigger)
  const fiveBonusGrid = gridFromRows([
    ['bonus', 'bonus', 'bonus', 'bonus', 'bonus'],
    ['nexo_crm', 'nexo_proposta', 'nexo_hub', 'nexo_wallet', 'nexo_connect'],
    ['nexo_growth', 'nexo_lite', 'nexo_crm', 'nexo_proposta', 'nexo_hub'],
  ]);
  const base5 = engine.resolveSpin({
    baseBet: 1,
    rng: engine.createSeededRng('ff-b5'),
    mode: 'base',
    forcedGrid: fiveBonusGrid,
  });
  assert.equal(base5.scatter.winMult, 20);
  assert.equal(base5.scatter.freeSpinsAwarded, 20);

  const fs5 = engine.resolveSpin({
    baseBet: 1,
    rng: engine.createSeededRng('ff-b5-fs'),
    mode: 'free_spins',
    forcedGrid: fiveBonusGrid,
  });
  assert.equal(fs5.scatter.winMult, 20);
  assert.equal(fs5.scatter.freeSpinsAwarded, 5);
});

test('Free Spins mantêm e acumulam Hot Spots entre todos os spins da sessão; Base começa sempre a zero', () => {
  const r = engine.resolveRound({ baseBet: 1, seed: 'ff-fs-persist-check', buyBonus: true });
  assert.ok(r.freeSpins && r.freeSpins.spins.length >= 10);

  // Base always starts with all 0 Hot Spots
  assert.ok(r.base.hotSpotsBefore.flat().every((v) => v === 0));

  // Every Free Spin starts with the exact Hot Spot grid left by the previous Free Spin, monotonically non-decreasing
  let prev = engine.createEmptyHotSpots();
  let sawGrowth = false;
  for (const sp of r.freeSpins.spins) {
    assert.deepStrictEqual(sp.hotSpotsBefore, prev);
    for (let c = 0; c < 5; c++) {
      for (let row = 0; row < 3; row++) {
        assert.ok(sp.hotSpotsAfter[c][row] >= sp.hotSpotsBefore[c][row]);
        if (sp.hotSpotsAfter[c][row] > sp.hotSpotsBefore[c][row]) sawGrowth = true;
      }
    }
    prev = sp.hotSpotsAfter;
  }
  assert.deepStrictEqual(r.freeSpins.finalHotSpots, prev);
  assert.ok(sawGrowth, 'Free Spins devem acumular multiplicadores Hot Spot');
});

test('Max Win 5.000x limita ganho e termina Free Spins imediatamente descartando spins restantes', () => {
  // Single massive spin hitting >= 5000x on hot spots
  const monsterGrid = gridFromRows([
    ['nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm'],
    ['nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm'],
    ['nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm', 'nexo_crm'],
  ]);
  const hotSpots = hotSpotsFromRows([
    [5, 5, 5, 5, 5],
    [5, 5, 5, 5, 5],
    [5, 5, 5, 5, 5],
  ]);

  const cappedSpin = engine.resolveSpin({
    baseBet: 2,
    rng: engine.createSeededRng('ff-cap-spin'),
    mode: 'free_spins',
    forcedGrid: monsterGrid,
    initialHotSpots: hotSpots,
    maxRemainingMult: 5000,
  });
  assert.equal(cappedSpin.maxWinReached, true);
  assert.equal(cappedSpin.totalWinMult, 5000);
  assert.equal(cappedSpin.totalWin, 10000);
  assert.equal(cappedSpin.tumbles.length, 1);
  assert.equal(cappedSpin.tumbles[0].capped, true);

  // Free Spins session immediately stops once remainingCapMult hits 0 and discards remaining spins
  const cappedSession = engine.resolveFreeSpinsSession({
    baseBet: 2,
    rng: engine.createSeededRng('ff-cap-session'),
    initialFreeSpins: 10,
    remainingCapMult: 0.05, // tiny remaining cap guarantees hit on first winning spin
  });
  assert.equal(cappedSession.maxWinReached, true);
  assert.ok(cappedSession.totalWinMult <= 0.05 + 1e-9);
  assert.ok(cappedSession.spinsPlayed < 10);
  assert.equal(
    cappedSession.spinsPlayed + cappedSession.spinsDiscardedByCap,
    10 + cappedSession.retriggers * 5,
  );
  assert.ok(cappedSession.spinsDiscardedByCap > 0);
});

test('Free Spins executam integralmente 10, 15 e 20 spins e +5 por cada retrigger (nunca comem o último spin)', () => {
  // Exact 10, 15, and 20 Free Spins sessions without cap
  for (const initial of [10, 15, 20]) {
    const sess = engine.resolveFreeSpinsSession({
      baseBet: 2,
      rng: engine.createSeededRng(`ff-exact-${initial}`),
      initialFreeSpins: initial,
      remainingCapMult: 5000,
    });
    assert.equal(sess.maxWinReached, false);
    const expected = initial + sess.retriggers * 5;
    assert.equal(sess.spinsPlayed, expected, `initial=${initial} retriggers=${sess.retriggers}`);
    assert.equal(sess.spins.length, expected);
    assert.deepEqual(
      sess.spins.map((s) => s.spinIndex),
      Array.from({ length: expected }, (_, i) => i),
    );
  }

  // Find a deterministic 10-spin Bonus Buy session with exactly 1 retrigger (10 + 5 = 15 spins)
  let retriggerRound = null;
  for (let i = 0; i < 400; i++) {
    const r = engine.resolveRound({ baseBet: 2, seed: `ff-retrig-search-${i}`, buyBonus: true });
    if (
      r.freeSpins &&
      !r.freeSpins.maxWinReached &&
      r.freeSpins.initialFreeSpins === 10 &&
      r.freeSpins.retriggers === 1
    ) {
      retriggerRound = r;
      break;
    }
  }
  assert.ok(retriggerRound, 'Deve existir sessão determinística 10 + 5 = 15 com 1 retrigger');
  assert.equal(retriggerRound.freeSpins.spinsPlayed, 15);
  assert.equal(retriggerRound.freeSpins.spins.length, 15);
  assert.equal(retriggerRound.freeSpins.spins[14].spinIndex, 14);
});

test('timings documentados cumprem mínimos de modo normal mais calmo e Turbo mais rápido', () => {
  const { normal, turbo } = math.FERRAO_FORGE_MOTION_TIMINGS;
  const normalBlankFsMs = normal.dropDuration + 4 * normal.colStagger + normal.fsBetweenSpins;
  assert.ok(normalBlankFsMs >= 1900 && normalBlankFsMs <= 2400, `blank FS duration=${normalBlankFsMs}ms`);
  assert.ok(normal.dropDuration >= 680 && normal.dropDuration <= 780);
  assert.ok(normal.colStagger >= 85 && normal.colStagger <= 100);
  assert.ok(normal.winHighlight >= 720 && normal.winHighlight <= 880);
  assert.ok(normal.explodeAndHotspot >= 520 && normal.explodeAndHotspot <= 650);
  assert.ok(normal.tumbleFall >= 560 && normal.tumbleFall <= 680);
  assert.ok(normal.fsBetweenSpins >= 1100 && normal.fsBetweenSpins <= 1300);
  assert.ok(normal.fsTransitionHold >= 1800 && normal.fsTransitionHold <= 2200);
  assert.ok(normal.fsRetriggerHold >= 1600 && normal.fsRetriggerHold <= 2000);
  assert.ok(normal.fsSummaryHold >= 1300 && normal.fsSummaryHold <= 1600);

  for (const key of Object.keys(normal)) {
    assert.ok(normal[key] > turbo[key], `${key}: normal (${normal[key]}) > turbo (${turbo[key]})`);
  }
});
