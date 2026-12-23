import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SeededPRNG } from '../../../core/rng/prng.ts';
import { WILD, CAP, SCATTER, lines, evaluate, resolve, bonuses, ORE } from '../engine.ts';

test('15 unique lines, left edge only and one payment per line', () => {
  assert.equal(new Set(lines.map((x) => x.join())).size, 15);
  const grid = Array(25).fill(SCATTER);
  grid[5] = grid[10] = grid[15] = grid[20] = 9;
  assert.deepEqual(evaluate(grid, []), []);
  grid[0] = WILD;
  assert.deepEqual(evaluate(grid, []), [{ line: 0, count: 5, symbol: 9, amount: 24, factor: 1 }]);
  grid[15] = SCATTER;
  assert.equal(evaluate(grid, [])[0].amount, 2);
});
test('a flare applies once per path and only inside its winning prefix', () => {
  const grid = Array(25).fill(0);
  grid[15] = 1;
  const hits = evaluate(grid, [
    { origin: 0, cells: [0, 5], factor: 2 },
    { origin: 5, cells: [5], factor: 5 },
    { origin: 20, cells: [20], factor: 10 },
  ]);
  assert.equal(hits[0].factor, 7);
  assert.equal(hits[0].amount, 1.4);
  assert.equal(hits[1].factor, 1);
});
test('moon locks every wild and mine transfers every collected piece twice', () => {
  const rng = new SeededPRNG('test');
  for (let j = 0; j < 100; j++) {
    const moon = resolve(rng, 'moon');
    assert.equal(moon.length, 8);
    for (const [k, b] of moon.entries()) {
      if (!k) continue;
      moon[k - 1].grid.forEach((v, i) => {
        if (v === WILD) {
          assert.ok(b.kept.includes(i));
          assert.equal(b.grid[i], v);
        }
      });
    }
    const mine = resolve(rng, 'mine');
    assert.equal(mine.length, 6);
    const dug = mine.slice(0, 4).flatMap((b) => b.grid);
    for (const b of mine.slice(4)) {
      assert.equal(
        b.grid.filter((x) => x === WILD).length,
        5 + dug.filter((x) => x === WILD).length
      );
      assert.equal(b.power, 1 + 2 * dug.filter((x) => x === ORE).length);
      assert.ok(b.hits.every((h) => h.factor === b.power));
    }
  }
});
test('each natural bonus is reachable, and only after three matching seals', () => {
  const rng = new SeededPRNG('seals'),
    seen = new Set();
  for (let i = 0; i < 30000; i++) {
    const [first, next] = resolve(rng, 'base');
    const seals = first.grid.filter((x) => x >= SCATTER);
    if (seals.length < 3) assert.ok(!next);
    else {
      assert.equal(new Set(seals).size, 1);
      assert.equal(next.mode, bonuses[seals[0] - SCATTER]);
      seen.add(next.mode);
    }
  }
  assert.equal(seen.size, 3);
});
test('hard cap ends playback even on the first board', () => {
  const rng = new SeededPRNG('forced');
  rng.next = () => 0;
  const boards = resolve(rng, 'sun', 20, 100);
  assert.equal(boards.length, 1);
  assert.equal(boards[0].total, CAP * 20);
});
