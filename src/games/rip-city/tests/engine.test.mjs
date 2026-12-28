import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SeededPRNG } from '../../../core/rng/prng.ts';
import { advance, drawGrid, initialState, resolveGrid, spin } from '../engine.ts';
import { CAP, CAT, COST, FS, LINES, WILD, PAY } from '../math.ts';

const blank = () => Array.from({ length: 25 }, (_, i) => Math.floor(i / 5));
const resolve = (grid) => resolveGrid(grid, new SeededPRNG('test'), initialState(), 1);

test('19 distinct fixed paths, left-to-right only, one best payout per line', () => {
  assert.equal(new Set(LINES.map((path) => path.join(''))).size, 19);
  for (const [id, pays] of PAY.entries()) {
    const board = resolve(Array(25).fill(id));
    assert.equal(board.totalWin, 19 * pays[2]);
    assert.equal(board.lines.length, 19);
  }
  const grid = blank();
  grid.fill(7, 10);
  assert.equal(resolve(grid).totalWin, 0);
  grid.fill(WILD, 0, 15);
  grid.fill(8, 20);
  assert.equal(resolve(grid).totalWin, 19 * PAY[WILD][0]);
});

test('a cat stays small with no win or a win on the head alone', () => {
  const grid = blank();
  grid[0] = CAT;
  assert.deepEqual(resolve(grid).newExpandingWilds, []);
  grid[5] = grid[10] = 6;
  grid[6] = 4;
  grid[11] = 3;
  assert.equal(resolve(grid).lines.length, 1);
  assert.deepEqual(resolve(grid).newExpandingWilds, []);
});

test('joint expansion, one roll per absorption, additive multipliers only on covered cells', () => {
  const grid = blank();
  grid[1] = grid[6] = CAT;
  grid[2] = grid[7] = grid[8] = WILD;
  grid[0] = grid[5] = grid[10] = 7;
  const weights = [10, 50];
  const result = resolveGrid(grid, { pickWeighted: () => weights.shift() }, initialState(), 1);
  assert.equal(result.newExpandingWilds.length, 2);
  assert.equal(result.lines.find((l) => l.line === 3).multiplier, 1);
  const middle = result.lines.find((l) => l.line === 0);
  assert.equal(middle.multiplier, 60);
  assert.equal(middle.amount, 60 * PAY[2][0]);
});

test('FS trigger, upgrade floor, retained spins, retriggers and immediate combined cap', () => {
  const ross = advance(initialState(), 3, 0, 1, 2);
  assert.equal(ross.bonus, 'ross');
  assert.equal(ross.remaining, 10);
  assert.equal(advance(ross, 3, 0, 0, 2).remaining, 13);
  assert.equal(advance(ross, 4, 1, 0, 2).remaining, 10);
  const maxx = advance({ ...ross, remaining: 14 }, 4, 2, 0, 2);
  assert.equal(maxx.remaining, 13);
  assert.equal(maxx.bonus, 'maxx');
  const more = advance(maxx, 3, 4, 0, 2);
  assert.equal(more.remaining, 16);
  assert.equal(more.active, 6);
  const capped = resolveGrid(
    Array(25).fill(WILD),
    new SeededPRNG(1),
    { ...more, paid: CAP * 2 - 0.5 },
    2,
    1.5
  );
  assert.equal(capped.totalWin, 0.5);
  assert.equal(capped.next.paid, CAP * 2);
  assert.equal(capped.next.remaining, 0);
  assert.equal(advance(initialState(), 3, 0, CAP, 1).remaining, 0);
});

test('guaranteed cats, forced scatters and active Maxx reels never overwrite each other', () => {
  const rng = new SeededPRNG(1);
  for (const mode of Object.keys(COST)) {
    for (let i = 0; i < 2000; i++) {
      const board = spin(rng, mode, initialState(), 1);
      const cats = board.grid.filter((id) => id === CAT).length;
      assert.ok(cats >= (mode === 'two' ? 2 : mode === 'three' ? 3 : 0));
      if (mode === 'ross') assert.equal(board.scatters, 3);
      if (mode === 'maxx') assert.equal(board.scatters, 4);
      const active = i % 32;
      const free = drawGrid(rng, mode, { ...initialState(), bonus: 'maxx', remaining: 2, active });
      for (let r = 0; r < 5; r++) {
        for (const grid of [free, board.grid]) {
          const reel = grid.slice(5 * r, 5 * r + 5);
          assert.ok(reel.filter((id) => id === CAT).length <= 1);
          assert.ok(reel.filter((id) => id === FS).length <= 1);
          if (grid === free && active & (1 << r)) assert.ok(reel.includes(CAT));
        }
      }
    }
  }
});

test('an FS under a Wild Cat blocks the line but still counts for the bonus', () => {
  const grid = [8,2,7,4,2, 8,7,3,9,2, 8,9,CAT,FS,7, 2,4,0,1,2, FS,6,4,5,2];
  const result = resolve(grid);
  assert.equal(result.scatters, 2);
  assert.equal(result.lines.some(hit => hit.line === 14), false);
  assert.equal(result.lines.find(hit => hit.line === 4)?.amount, PAY[2][2]);
  grid[1] = FS;
  assert.equal(resolve(grid).next.bonus, 'ross');
  grid[13] = 2;
  assert.equal(resolve(grid).lines.find(hit => hit.line === 14)?.amount, PAY[2][0]);
});
