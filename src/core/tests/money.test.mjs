import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import { MAX_STAKE, cents, decimal, coins, multiply, maximum, affordable, enginePrize } from '../money.ts';
import { formatCompactCoins, formatCoins } from '../formatMoney.ts';
import { parseBetInput, validateBet } from '../betLadder.ts';

const memory = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
} });
window.localStorage = localStorage;
const vite = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { walletService: service } = await load('core/wallet/walletService');
const { createRound } = await load('core/challenges/useSlotRound');
const { CASINO_GAMES } = await load('core/types/game');
const { purchases, runPurchase } = await load('core/battles/engines');
const { compareProgress } = await load('core/api/cloudConflict');
const meta = { gameId: 'test', gameTitle: 'Test' };
beforeEach(() => wallet.setState(wallet.getInitialState()));

for (const [text, n] of [['10Qa', 10n ** 16n], ['500Qa', 5n * 10n ** 17n], ['10Qi', 10n ** 19n],
  ['1Sx', 10n ** 21n], ['1Sp', 10n ** 24n], ['1Oc', 10n ** 27n], ['1No', 10n ** 30n], ['1Dc', 10n ** 33n]]) {
  test(text + ' · exatidão do débito, crédito, histórico e recuperação', async () => {
    const bet = parseBetInput(text);
    assert.equal(cents(bet), n * 100n);
    assert.equal(formatCompactCoins(bet), text);
    wallet.setState({ balance: n + '.01' });
    assert.equal(service.debitBet({ ...meta, amount: 2.01 }).balanceAfter, (n - 2n) + '.00');
    assert.equal(service.creditWin({ ...meta, amount: 2, betAmount: 2.01 }).balanceAfter, n + '.00');
    assert.equal(service.debitBet({ ...meta, amount: bet }).balanceAfter, 0);
    const win = multiply(bet, 100000);
    assert.equal(service.creditWin({ ...meta, amount: win, betAmount: bet }).balanceAfter, n * 100000n + '.00');
    await wallet.persist.rehydrate();
    const s = wallet.getState();
    assert.equal(s.history[0].betAmount, bet);
    assert.equal(s.history[1].amount, '-' + n + '.00');
    assert.equal(s.history[0].amount, s.balance);
    assert.equal(s.totalWagered, decimal(n * 100n + 201n));
    assert.equal(s.totalWon, decimal(n * 10000000n + 200n));
    assert.equal(service.depositToVault(0.01).balanceAfter, decimal(cents(win) - 1n));
    assert.equal(service.withdrawFromVault(0.01).balanceAfter, win);
  });
}

test('o custo integral, incluindo multiplicadores fracionários, respeita saldo e teto', () => {
  const balance = '999999999999999999999999.99';
  for (const factor of [1, 1.25, 2.67, 38.01, 80, 100, 129, 200, 400, 500, 4433]) {
    const top = maximum(balance, factor);
    assert.ok(affordable(balance, top, factor));
    assert.ok(!affordable(balance, coins(cents(top) + 1n), factor));
    const cost = multiply(top, factor);
    for (const g of CASINO_GAMES.filter(g => g.status === 'playable')) {
      assert.ok(validateBet(top, { ...g, balance: cost, stakeMultiplier: factor }).ok);
      assert.ok(!validateBet(top, { ...g, balance: coins(cents(cost) - 1n), stakeMultiplier: factor }).ok);
      assert.equal(g.maxBet, MAX_STAKE);
    }
    const cap = maximum('1e40', factor);
    assert.ok(!affordable('1e40', coins(cents(cap) + 1n), factor));
  }
});

test('pagamento de uma compra em cada modalidade do catálogo, sem perder o cêntimo da aposta', () => {
  const bet = '10000000000000000000000.01';
  for (const [gameId, options] of Object.entries(purchases)) {
    for (const { price, id: option } of options) {
      const amount = multiply(bet, price);
      const route = createRound(gameId);
      route.selectStake(bet);
      const request = { ...meta, gameId, factor: price, amount: Number(bet) * price, isBonusBuy: true };
      wallet.setState({ balance: coins(cents(amount) - 1n) });
      assert.equal(route.debitBet(request).ok, false);
      wallet.setState({ balance: amount });
      assert.equal(route.debitBet(request).ok, true);
      assert.equal(wallet.getState().balance, 0);
      for (let seed = 0; seed < 24; seed++) {
        const draw = size => runPurchase({ slot: gameId, option, bet: size, size: 2 }, 'giant/' + gameId + option + '/' + seed);
        const result = draw(Number(bet));
        const reference = draw(1e8);
        assert.ok(Number.isFinite(result.total));
        assert.equal(enginePrize(bet, result.total), multiply(bet, reference.total / 1e8), gameId + '/' + option);
        if (seed === 0) {
          route.creditWin({ ...meta, gameId, amount: result.total, betAmount: Number(bet) });
          assert.equal(wallet.getState().balance, enginePrize(bet, result.total));
        }
      }
    }
  }
});

test('entrada longa, separador decimal, máximo e conflitos separados por um cêntimo', () => {
  const raw = '1000000000000000000000000.01';
  assert.equal(parseBetInput('1,00000000000000000000000001 Sp'), raw);
  assert.equal(formatCoins(raw).replace(/\s/g, ''), raw.replace('.', ','));
  assert.equal(parseBetInput('1,23qi'), '1230000000000000000.00');
  assert.equal(parseBetInput('1qq'), null);
  assert.equal(service.debitBet({ ...meta, amount: '1000000000000000000000000000000000.01' }).reason, 'INVALID_AMOUNT');
  const snap = totalWagered => ({ level: 4, xp: 0, state: { wallet: { totalWagered } } });
  assert.ok(compareProgress(snap(raw), snap('1e24')) > 0);
});

test('Minas e HiLo preservam a aposta exata depois de recarregar', async () => {
  const bet = '1000000000000000000000001.00';
  const minas = await load('games/ferrao-minas/round');
  const hilo = await load('games/ferrao-hilo/round');
  wallet.setState({ balance: bet });
  assert.ok(minas.place(bet, 24));
  await wallet.persist.rehydrate();
  const r = wallet.getState().minas;
  minas.play(r, Array.from({length:25},(_,i)=>i).find(i=>!r.mines.includes(i)));
  assert.equal(wallet.getState().balance, multiply(bet, 24.5));
  wallet.setState({ balance: bet });
  assert.ok(hilo.place(bet, 0));
  await wallet.persist.rehydrate();
  const pending = () => hilo.pending(wallet.getState());
  hilo.play(pending(), 'down', () => 0);
  hilo.play(pending(), 'cashout');
  assert.equal(wallet.getState().balance, '12740000000000000000000013.00');
});
