// node --test scripts/wantedDeadOrAWild.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const mod = await vite.ssrLoadModule(
  '/src/games/wanted-dead-or-a-wild/engine/spinResolver.ts',
);
const { SeededPRNG } = await vite.ssrLoadModule('/src/core/rng/prng.ts');

const {
  GRID_COLS,
  GRID_ROWS,
  MATH_CONFIG,
  PAYLINES,
  REGULAR_SYMBOLS,
  VS_MULTIPLIERS,
  WANTED_SYMBOLS,
  determineExpandedVsReels,
  evaluatePaylines,
  evaluateSinglePayline,
  findBonusScatterTrigger,
  resolveBaseSpin,
  resolveDeadMansHandSession,
  resolveDuelAtDawnSession,
  resolveDuelReels,
  resolveRound,
  resolveTrainRobberySession,
  roundCap,
  roundCoins,
} = mod;

/** Builds a 5×5 column-major grid from 5 rows (each row is length 5). */
function gridFromRows(rows) {
  assert.equal(rows.length, GRID_ROWS);
  const grid = Array.from({ length: GRID_COLS }, () => new Array(GRID_ROWS));
  for (let r = 0; r < GRID_ROWS; r++) {
    assert.equal(rows[r].length, GRID_COLS);
    for (let c = 0; c < GRID_COLS; c++) {
      grid[c][r] = rows[r][c];
    }
  }
  return grid;
}

/** Creates a dead 5×5 grid with no winning paylines on any of the 15 lines. */
function makeDeadGrid() {
  // Distinct symbols per column/row so no 3 consecutive columns can ever match on any line.
  return gridFromRows([
    ['10', 'J', 'Q', 'K', 'A'],
    ['J', 'Q', 'K', 'A', '10'],
    ['Q', 'K', 'A', '10', 'J'],
    ['K', 'A', '10', 'J', 'Q'],
    ['A', '10', 'J', 'Q', 'K'],
  ]);
}

test('15 fixed paylines are distinct, valid, vertically symmetric and cover every 5×5 cell equally', () => {
  assert.equal(PAYLINES.length, 15);
  const seen = new Set();
  const cellCoverage = Array.from({ length: GRID_COLS }, () => new Array(GRID_ROWS).fill(0));

  for (const line of PAYLINES) {
    assert.equal(line.length, GRID_COLS);
    const key = line.join(',');
    assert.equal(seen.has(key), false, `Duplicate payline: ${key}`);
    seen.add(key);

    for (let c = 0; c < GRID_COLS; c++) {
      const r = line[c];
      assert.ok(r >= 0 && r < GRID_ROWS);
      cellCoverage[c][r]++;
    }
    // Vertical mirror must also be present in the 15 paylines
    const mirror = line.map((r) => GRID_ROWS - 1 - r).join(',');
    assert.ok(
      PAYLINES.some((other) => other.join(',') === mirror),
      `Payline ${key} is missing vertical mirror ${mirror}`,
    );
  }

  for (let c = 0; c < GRID_COLS; c++) {
    for (let r = 0; r < GRID_ROWS; r++) {
      assert.equal(cellCoverage[c][r], 3, `Cell (${c},${r}) expected coverage 3, got ${cellCoverage[c][r]}`);
    }
  }
});

test('Exact paytable for all paying symbols (3/4/5), 5× Wild = 20×, and highest-paying combination per line', () => {
  const expected = {
    '10': [0.1, 0.5, 1],
    J: [0.1, 0.5, 1],
    Q: [0.1, 0.5, 1],
    K: [0.1, 0.5, 1],
    A: [0.1, 0.5, 1],
    skull: [0.5, 2.5, 5],
    outlaw: [0.5, 2.5, 5],
    moneyBag: [1, 5, 10],
    whiskey: [1, 5, 10],
    revolver: [2, 10, 20],
  };

  for (const sym of REGULAR_SYMBOLS) {
    for (const count of [3, 4, 5]) {
      const grid = makeDeadGrid();
      // Place on horizontal line 0 (row 0)
      for (let c = 0; c < count; c++) {
        grid[c][0] = sym;
      }
      // Ensure reel `count` does not accidentally match `sym`
      if (count < 5 && grid[count][0] === sym) {
        grid[count][0] = sym === '10' ? 'J' : '10';
      }
      const match = evaluateSinglePayline(grid, 0);
      assert.ok(match, `Expected win for ${count}× ${sym}`);
      assert.equal(match.symbol, sym);
      assert.equal(match.count, count);
      assert.equal(match.payMultiplier, expected[sym][count - 3]);
    }
  }

  // 5× Wild pays 20× and attributes symbol = 'wild'
  {
    const grid = makeDeadGrid();
    for (let c = 0; c < 5; c++) grid[c][0] = 'wild';
    const match = evaluateSinglePayline(grid, 0);
    assert.ok(match);
    assert.equal(match.symbol, 'wild');
    assert.equal(match.count, 5);
    assert.equal(match.payMultiplier, 20);
  }

  // Wild substitutes for regular symbols (e.g. [wild, wild, revolver, wild, 10] -> 4× revolver = 10×)
  {
    const grid = makeDeadGrid();
    grid[0][0] = 'wild';
    grid[1][0] = 'wild';
    grid[2][0] = 'revolver';
    grid[3][0] = 'wild';
    grid[4][0] = '10';
    const match = evaluateSinglePayline(grid, 0);
    assert.ok(match);
    assert.equal(match.symbol, 'revolver');
    assert.equal(match.count, 4);
    assert.equal(match.payMultiplier, 10);
  }

  // Wild NEVER substitutes for bonus scatters or unexpanded VS
  {
    const grid = makeDeadGrid();
    grid[0][0] = 'wild';
    grid[1][0] = 'wild';
    grid[2][0] = 'bonusTrain';
    grid[3][0] = 'revolver';
    grid[4][0] = 'revolver';
    assert.equal(evaluateSinglePayline(grid, 0), null);

    grid[2][0] = 'vs';
    assert.equal(evaluateSinglePayline(grid, 0), null);
  }

  // Full screen of wilds pays all 15 lines × 20× = 300×
  {
    const fullWild = Array.from({ length: GRID_COLS }, () =>
      Array.from({ length: GRID_ROWS }, () => 'wild'),
    );
    const { lineWins, rawTotalWin } = evaluatePaylines(fullWild, 2);
    assert.equal(lineWins.length, 15);
    assert.equal(rawTotalWin, 600);
  }
});

test('VS DuelReels: does not expand without win, expands with win, sums multiple VS on same line, and 5 VS = full wild grid', () => {
  // 1) VS on reel 2 with NO matching symbols across reels 0 & 1 -> must NOT expand
  {
    const dead = makeDeadGrid();
    dead[2][2] = 'vs';
    // Make sure reels 0 and 1 share zero symbols on any payline
    const noMatch = gridFromRows([
      ['10', 'skull', '10', 'K', 'A'],
      ['J', 'outlaw', 'J', 'A', '10'],
      ['Q', 'moneyBag', 'vs', '10', 'J'],
      ['K', 'whiskey', 'K', 'J', 'Q'],
      ['A', 'revolver', 'A', 'Q', 'K'],
    ]);
    const expanded = determineExpandedVsReels(noMatch, [{ reel: 2, vsRow: 2 }]);
    assert.equal(expanded.size, 0);

    const rng = new SeededPRNG('vs-no-expand');
    const res = resolveDuelReels(noMatch, rng, MATH_CONFIG.baseVsMultiplierWeights);
    assert.equal(res.duelReels.length, 1);
    assert.equal(res.duelReels[0].expanded, false);
    assert.equal(res.duelReels[0].multiplier, 0);
    assert.equal(res.resolvedGrid[2][2], 'vs');
    assert.equal(res.expandedMultipliers.size, 0);
    void dead;
  }

  // 2) Two VS reels (reel 0 and reel 2) that participate in a winning line -> BOTH expand and their multipliers SUM
  {
    const grid = gridFromRows([
      ['vs', 'revolver', 'vs', 'revolver', '10'],
      ['J', 'skull', '10', 'A', 'K'],
      ['Q', 'outlaw', 'J', '10', 'A'],
      ['K', 'moneyBag', 'Q', 'J', '10'],
      ['A', 'whiskey', 'K', 'Q', 'J'],
    ]);
    const rng = new SeededPRNG('vs-two-expand');
    const res = resolveDuelReels(grid, rng, MATH_CONFIG.baseVsMultiplierWeights);
    assert.equal(res.duelReels.length, 2);
    assert.equal(res.duelReels[0].expanded, true);
    assert.equal(res.duelReels[1].expanded, true);

    const m0 = res.duelReels[0].multiplier;
    const m2 = res.duelReels[1].multiplier;
    assert.ok(VS_MULTIPLIERS.includes(m0));
    assert.ok(VS_MULTIPLIERS.includes(m2));
    assert.ok(VS_MULTIPLIERS.includes(res.duelReels[0].outlawMultiplier));
    assert.ok(VS_MULTIPLIERS.includes(res.duelReels[0].sheriffMultiplier));
    assert.ok(res.duelReels[0].winner === 'outlaw' || res.duelReels[0].winner === 'sheriff');

    // Line 0 is [wild(m0), revolver, wild(m2), revolver, 10] -> 4× revolver = 10× × (m0 + m2)
    const { lineWins } = evaluatePaylines(res.resolvedGrid, 1, res.expandedMultipliers);
    const line0 = lineWins.find((w) => w.lineIndex === 0);
    assert.ok(line0);
    assert.equal(line0.symbol, 'revolver');
    assert.equal(line0.count, 4);
    assert.equal(line0.basePayout, 10);
    assert.equal(line0.vsMultiplierSum, m0 + m2);
    assert.equal(line0.totalPayout, roundCoins(10 * (m0 + m2)));
  }

  // 3) Expanded VS on reel 4 does NOT multiply a 3-of-a-kind win on reels 0..2
  {
    const grid = gridFromRows([
      ['revolver', 'revolver', 'revolver', '10', 'wild'],
      ['J', 'Q', 'K', 'A', 'wild'],
      ['Q', 'K', 'A', '10', 'wild'],
      ['K', 'A', '10', 'J', 'wild'],
      ['A', '10', 'J', 'Q', 'wild'],
    ]);
    const mults = new Map([[4, 50]]);
    const { lineWins } = evaluatePaylines(grid, 1, mults);
    const line0 = lineWins.find((w) => w.lineIndex === 0);
    assert.ok(line0);
    assert.equal(line0.count, 3);
    assert.equal(line0.vsMultiplierSum, 0);
    assert.equal(line0.effectiveMultiplier, 1);
    assert.equal(line0.totalPayout, 2);
  }

  // 4) 5 VS reels -> all 5 expand to full wild grid -> 15 × 20× = 300× base × sum of 5 multipliers
  {
    const grid = makeDeadGrid();
    for (let c = 0; c < 5; c++) grid[c][c] = 'vs';
    const rng = new SeededPRNG('vs-five-reels');
    const res = resolveDuelReels(grid, rng, MATH_CONFIG.duelVsMultiplierWeights);
    assert.equal(res.duelReels.length, 5);
    assert.ok(res.duelReels.every((d) => d.expanded));
    const sumMults = res.duelReels.reduce((s, d) => s + d.multiplier, 0);
    const { lineWins, rawTotalWin } = evaluatePaylines(
      res.resolvedGrid,
      1,
      res.expandedMultipliers,
    );
    assert.equal(lineWins.length, 15);
    assert.equal(rawTotalWin, roundCoins(300 * sumMults));
  }
});

test('The Great Train Robbery: 10 spins, sticky wilds persist, zero VS and zero retriggers', () => {
  let sawMultipleSticky = false;
  for (let i = 0; i < 40; i++) {
    const session = resolveTrainRobberySession({ baseBet: 1, seed: `train-test-${i}` });
    assert.equal(session.kind, 'train');
    assert.equal(session.initialSpins, 10);
    assert.ok(session.spins.length <= 10);
    if (!session.cappedAtMaxWin) {
      assert.equal(session.spins.length, 10);
    }

    const expectedSticky = new Set();
    for (const sp of session.spins) {
      // No VS and no bonus scatters anywhere
      for (let c = 0; c < GRID_COLS; c++) {
        for (let r = 0; r < GRID_ROWS; r++) {
          const sym = sp.resolvedGrid[c][r];
          assert.notEqual(sym, 'vs');
          assert.notEqual(sym, 'bonusTrain');
          assert.notEqual(sym, 'bonusDuel');
          assert.notEqual(sym, 'bonusDead');
        }
      }
      // Every previously sticky wild must still be wild in resolvedGrid
      for (const key of expectedSticky) {
        const [c, r] = key.split(',').map(Number);
        assert.equal(sp.resolvedGrid[c][r], 'wild');
      }
      // New sticky wilds must be disjoint from previous sticky wilds
      for (const pos of sp.newStickyWilds) {
        const key = `${pos.col},${pos.row}`;
        assert.equal(expectedSticky.has(key), false);
        expectedSticky.add(key);
        assert.equal(sp.resolvedGrid[pos.col][pos.row], 'wild');
      }
      assert.equal(sp.stickyWilds.length, expectedSticky.size);
    }
    assert.equal(session.finalStickyWilds.length, expectedSticky.size);
    if (expectedSticky.size >= 5) sawMultipleSticky = true;
  }
  assert.ok(sawMultipleSticky, 'Expected sessions with 5+ sticky wilds');
});

test('Duel at Dawn: 10 spins without retriggers and active VS DuelReels', () => {
  let totalVsSpins = 0;
  let totalExpanded = 0;
  let sawMultiVs = false;

  for (let i = 0; i < 80; i++) {
    const session = resolveDuelAtDawnSession({ baseBet: 1, seed: `duel-test-${i}` });
    assert.equal(session.kind, 'duel');
    assert.equal(session.initialSpins, 10);
    if (!session.cappedAtMaxWin) {
      assert.equal(session.spins.length, 10);
    }
    for (const sp of session.spins) {
      assert.equal(findBonusScatterTrigger(sp.initialGrid), null);
      if (sp.duelReels.length > 0) totalVsSpins++;
      if (sp.duelReels.length >= 2) sawMultiVs = true;
      for (const d of sp.duelReels) {
        if (d.expanded) {
          totalExpanded++;
          assert.ok(VS_MULTIPLIERS.includes(d.multiplier));
        }
      }
    }
  }

  assert.ok(totalVsSpins > 50, `Expected frequent VS spins in Duel at Dawn, got ${totalVsSpins}`);
  assert.ok(totalExpanded > 20, `Expected expanded DuelReels, got ${totalExpanded}`);
  assert.ok(sawMultiVs, 'Expected multi-VS spins in Duel at Dawn');
});

test("Dead Man's Hand: Collect respins reset to 3, wild/mult caps (20 / 31×), and 3 Showdown spins with exact wild placement", () => {
  let sawReset = false;
  let sawWildsAndMult = false;
  let sawZeroMultFloorToOne = false;

  for (let i = 0; i < 200; i++) {
    const session = resolveDeadMansHandSession({ baseBet: 1, seed: `dead-test-${i}` });
    assert.equal(session.kind, 'dead');
    assert.ok(session.collectedWilds >= 0 && session.collectedWilds <= 20);
    assert.ok(session.collectedMultiplier >= 0 && session.collectedMultiplier <= 31);
    assert.equal(session.effectiveMultiplier, Math.max(1, session.collectedMultiplier));

    if (session.collectedMultiplier === 0) sawZeroMultFloorToOne = true;
    if (session.collectedWilds > 0 && session.collectedMultiplier > 0) sawWildsAndMult = true;

    // Verify Collect phase respin counter rules
    let expectedRespins = 3;
    let prevW = 0;
    let prevM = 0;
    for (const step of session.collectSteps) {
      assert.ok(step.collectedWildsAfter >= prevW && step.collectedWildsAfter <= 20);
      assert.ok(step.collectedMultiplierAfter >= prevM && step.collectedMultiplierAfter <= 31);
      const gotSomething = step.wildsLanded > 0 || step.multiplierAdded > 0;
      assert.equal(step.resetTriggered, gotSomething);

      if (step.collectedWildsAfter >= 20 && step.collectedMultiplierAfter >= 31) {
        expectedRespins = 0;
      } else if (gotSomething) {
        expectedRespins = 3;
        sawReset = true;
      } else {
        expectedRespins -= 1;
      }
      assert.equal(step.respinsRemainingAfter, expectedRespins);
      prevW = step.collectedWildsAfter;
      prevM = step.collectedMultiplierAfter;
    }
    const lastStep = session.collectSteps[session.collectSteps.length - 1];
    assert.equal(lastStep.respinsRemainingAfter, 0);
    assert.equal(prevW, session.collectedWilds);
    assert.equal(prevM, session.collectedMultiplier);

    // Verify Showdown phase (up to 3 spins, exact N distinct wilds placed, exact multiplication)
    if (!session.cappedAtMaxWin) {
      assert.equal(session.showdownSpins.length, 3);
    } else {
      assert.ok(session.showdownSpins.length >= 1 && session.showdownSpins.length <= 3);
    }

    for (const sp of session.showdownSpins) {
      assert.equal(sp.placedWilds.length, session.collectedWilds);
      const unique = new Set(sp.placedWilds.map((p) => `${p.col},${p.row}`));
      assert.equal(unique.size, session.collectedWilds);

      // Count actual wilds on resolvedGrid (deadShowdownSymbolWeights has 0 wild weight)
      let gridWilds = 0;
      for (let c = 0; c < GRID_COLS; c++) {
        for (let r = 0; r < GRID_ROWS; r++) {
          if (sp.resolvedGrid[c][r] === 'wild') {
            gridWilds++;
            assert.ok(unique.has(`${c},${r}`));
          }
        }
      }
      assert.equal(gridWilds, session.collectedWilds);
      assert.equal(sp.showdownMultiplier, session.effectiveMultiplier);
      assert.equal(sp.rawSpinWin, roundCoins(sp.baseLinesWin * session.effectiveMultiplier));
    }
  }

  assert.ok(sawReset, 'Expected Collect respin resets to 3');
  assert.ok(sawWildsAndMult, 'Expected sessions collecting both wilds and multipliers');
  assert.ok(sawZeroMultFloorToOne, 'Expected at least one session testing effectiveMultiplier = 1 floor');
});

test('Global 12,500× Max Win cap cuts off immediately and discards remaining bonus spins', () => {
  // Using remainingWinCap = 50 on a Duel at Dawn session forces immediate early cutoff once cumulativeWin >= 50
  let sawEarlyCutoff = false;
  for (let i = 0; i < 60; i++) {
    const s = resolveDuelAtDawnSession({
      baseBet: 1,
      seed: `cap-duel-${i}`,
      remainingWinCap: 50,
    });
    assert.ok(s.totalWin <= 50);
    if (s.cappedAtMaxWin && s.spins.length < 10) {
      assert.equal(s.totalWin, 50);
      sawEarlyCutoff = true;
      break;
    }
  }
  assert.ok(sawEarlyCutoff, 'Expected early termination discarding remaining Duel at Dawn spins on cap');

  // Verify real 12,500× cap across high-multiplier Duel at Dawn rounds
  let hitRealCap = false;
  for (let i = 0; i < 5000; i++) {
    const r = resolveRound({ baseBet: 1, buy: 'duel', seed: `wanted-cap-real-${i}` });
    assert.ok(r.totalWin <= 12_500, `Round exceeded 12,500× cap: ${r.totalWin}`);
    if (r.cappedAtMaxWin) {
      assert.equal(r.totalWin, 12_500);
      hitRealCap = true;
      break;
    }
  }
  assert.ok(hitRealCap, 'Expected to reach real 12,500× Max Win in Duel at Dawn within 5,000 buys');
});

test('Large bets (100T and 9Qa) preserve exact whole-coin precision via roundCoins and 12,500× cap', () => {
  for (const bet of [100e12, 9e15]) {
    const cap = roundCap(bet);
    assert.ok(Number.isFinite(cap));
    assert.equal(cap, roundCoins(bet * 12_500));

    // Base spin
    const base = resolveBaseSpin({ baseBet: bet, seed: `huge-bet-base-${bet}` });
    assert.ok(Number.isFinite(base.totalWin) && base.totalWin >= 0 && base.totalWin <= cap);

    // Bonus buy (Train Robbery)
    const round = resolveRound({ baseBet: bet, buy: 'train', seed: `huge-bet-train-${bet}` });
    assert.equal(round.cost, roundCoins(bet * 80));
    assert.ok(Number.isFinite(round.totalWin) && round.totalWin >= 0 && round.totalWin <= cap);
    assert.equal(round.totalWin, Math.round(round.totalWin));

    // Deterministic reproducibility check
    const replay = resolveRound({ baseBet: bet, buy: 'train', seed: `huge-bet-train-${bet}` });
    assert.deepEqual(replay, round);
  }
});

test('Paytable constants match Wanted Dead or a Wild official specification', () => {
  assert.equal(MATH_CONFIG.maxWinMultiplier, 12_500);
  assert.deepEqual(MATH_CONFIG.buyCostMultiplier, { train: 80, duel: 200, dead: 400 });
  assert.deepEqual([...VS_MULTIPLIERS], [2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 25, 50, 100]);
  assert.deepEqual(WANTED_SYMBOLS.revolver.payouts, [2, 10, 20]);
  assert.deepEqual(WANTED_SYMBOLS.wild.payouts, [0, 0, 20]);
});
