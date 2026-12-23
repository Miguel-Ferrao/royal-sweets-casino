import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { SeededPRNG } from '../src/core/rng/prng.ts';
import {
  CAP,
  RUNE,
  WILD,
  FORGE,
  bonus,
  cascade,
  evaluate,
  pay,
  spin,
  strike,
  ways,
} from '../src/games/forja-da-aurora/engine.ts';

test('Variable reels include one upper cell on the four inner columns only', () => {
  assert.equal(ways([2, 2, 2, 2, 2, 2, 4].map((n) => Array(n))), 324);
  assert.equal(ways([7, 6, 6, 6, 6, 7, 4].map((n) => Array(n))), 117649);
  const grid = [
    [0, 0],
    [0, 1],
    [0, 0],
    [2, 3],
    [4, 4],
    [5, 5],
    [WILD, 0, 6, 7],
  ];
  const result = evaluate(grid, []);
  assert.equal(result.value, pay[0][0] * 2 * 2 * 3);
  assert.deepEqual(result.removed, [0, 1, 10, 60, 20, 21, 61]);
});

test('Forge mirrors, protects runes, slides left and fires once per position', () => {
  const grid = [
    [0, 0],
    [0, 1],
    [0, RUNE, 1],
    [3, 4],
    [0, 1],
    [1, 1],
    [0, 0, FORGE, 1],
  ];
  assert.deepEqual(strike(grid, -1), [31, 30, 22, 20]);
  assert.deepEqual(strike(grid, 2), []);
  const next = cascade(
    { grid, forged: strike(grid, -1), removed: [60, 61, 30, 20] },
    new SeededPRNG('forge'),
    false
  );
  assert.deepEqual(next[6].slice(0, 2), [FORGE, 1]);
  assert.deepEqual(next[2].slice(1), [RUNE, WILD]);
  assert.deepEqual(strike(next, 2), [11, 10, 41, 40]);
});

test('Every purchase lands real runes, progressive wins and retriggers reconcile with counters', () => {
  const rng = new SeededPRNG('awards');
  const seen = new Set();
  let extra = 0;
  for (let i = 0; i < 2000; i++) {
    const entry = spin(rng, 'buy');
    const runes = entry.steps[0].grid.flat().filter((s) => s >= RUNE);
    assert.deepEqual(runes, [12, 13, 14, 15, 16, 16, 16].slice(0, entry.scatters));
    assert.equal(entry.award, 10 + (runes.length - 4) * 4);
    seen.add(entry.award);
    let count = 0,
      factor = 1,
      awarded = entry.award,
      paid = entry.win;
    for (const item of bonus(rng, awarded, entry.win)) {
      const { board } = item;
      assert.equal(item.index, ++count);
      assert.equal(item.awarded, awarded);
      for (const step of board.steps) {
        assert.equal(step.factor, factor);
        if (step.win) factor++;
        paid += step.win;
      }
      assert.equal(board.nextFactor, factor);
      if (board.award) {
        assert.equal(board.award, 4);
        extra++;
      }
      awarded += board.award;
      assert.ok(paid <= CAP * 100);
    }
    if (paid < CAP * 100) assert.equal(count, awarded);
  }
  assert.deepEqual(
    [...seen].sort((a, b) => a - b),
    [10, 14, 18, 22]
  );
  assert.ok(extra > 0);
});

test('The last cent of combined capacity halts cascades and free spins, including boosts', () => {
  const rng = new SeededPRNG('cap');
  const boards = [...bonus(rng, 30, CAP * 100 - 1, 1.5)];
  assert.equal(boards.at(-1).board.capped, true);
  assert.equal(
    boards.reduce((sum, item) => sum + item.board.win, 0),
    1
  );
  assert.equal(boards.at(-1).board.steps.at(-1).win, 1);
});

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());
globalThis.window = new EventTarget();
const memory = new Map();
globalThis.localStorage = window.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, v) => memory.set(key, v),
  removeItem: (key) => memory.delete(key),
};
const load = (path) => vite.ssrLoadModule('/src/' + path + '.ts');
const { begin } = await load('games/forja-da-aurora/round');
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { useProgressionStore: store, initProgressionEventBus } = await load(
  'core/progression/progressionStore'
);
initProgressionEventBus();
beforeEach(() => {
  wallet.setState({ ...wallet.getInitialState(), vaultBalance: 777 });
  store.setState(store.getInitialState());
});

test('One purchase debit, automatic collection on pagehide, no second settlement', () => {
  const round = begin(20, 'buy', new SeededPRNG('collect'));
  assert.equal(round.afterBet, 8000);
  window.dispatchEvent(new Event('pagehide'));
  const balance = wallet.getState().balance;
  assert.equal(round.gamble(), undefined);
  const prize = round.settle().reduce((n, item) => n + item.board.win, round.entry.win);
  assert.equal(balance, 8000 + prize / 5);
  assert.equal(wallet.getState().balance, balance);
  assert.equal(wallet.getState().totalSpins, 1);
  assert.equal(wallet.getState().vaultBalance, 777);
});

test('No funds and no voucher reject. A voucher cannot be used twice.', () => {
  wallet.setState({ balance: 0 });
  assert.equal(begin(2, 'normal'), undefined);
  assert.equal(begin(2, 'buy'), undefined);
  assert.equal(begin(2, 'voucher'), undefined);
  store.setState({ bonusVouchers: 1 });
  begin(2, 'voucher').finish();
  assert.equal(begin(2, 'voucher'), undefined);
  assert.equal(wallet.getState().totalWagered, 0);
});

test('Wheel loss preserves the landing win. Success reaches 22 and locks.', () => {
  for (const roll of [0.999, 0]) {
    const rng = new SeededPRNG('wheel');
    const round = begin(2, 'buy', rng);
    const initial = round.spins;
    assert.ok(initial < 22);
    const original = rng.next.bind(rng);
    do {
      rng.next = () => {
        rng.next = original;
        return roll;
      };
      const result = round.gamble();
      assert.equal(result.won, roll === 0);
    } while (round.spins && round.spins < 22);
    assert.equal(round.spins, roll ? 0 : 22);
    assert.equal(round.gamble(), undefined);
    if (roll) {
      assert.equal(round.settle().length, 0);
      assert.equal(wallet.getState().balance, 9800 + round.entry.win / 50);
    } else assert.ok(round.settle().length >= 22);
    round.finish();
  }
});
