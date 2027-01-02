import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import { cents, decimal, coins, multiply, maximum, affordable, enginePrize } from '../money.ts';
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
    const bet = decimal(n * 100n);
    assert.equal(cents(bet), n * 100n);
    assert.equal(parseBetInput(text), null);
    assert.doesNotMatch(formatCompactCoins(bet), /Qa|Qi|Sx/);
    wallet.setState({ balance: n + '.01' });
    assert.equal(service.debitBet({ ...meta, amount: 2.01 }).balanceAfter, (n - 2n) + '.00');
    assert.equal(service.creditWin({ ...meta, amount: 2, betAmount: 2.01 }).balanceAfter, n + '.00');
    assert.equal(service.debitBet({ ...meta, amount: bet }).ok, false);
    const win = multiply(bet, 100000);
    const after = decimal(cents(bet) + cents(win));
    assert.equal(service.creditWin({ ...meta, amount: win, betAmount: 10 }).balanceAfter, after);
    await wallet.persist.rehydrate();
    const s = wallet.getState();
    assert.equal(s.history[0].betAmount, 10);
    assert.equal(s.history[2].amount, -2.01);
    assert.equal(s.history[0].amount, win);
    assert.equal(s.totalWagered, 2.01);
    assert.equal(s.totalWon, decimal(n * 10000000n + 200n));
    assert.equal(service.depositToVault(0.01).balanceAfter, decimal(cents(after) - 1n));
    assert.equal(service.withdrawFromVault(0.01).balanceAfter, after);
  });
}

test('o custo integral, incluindo multiplicadores fracionários, respeita saldo e teto', () => {
  const balance = '999999999999999999999999.99';
  for (const factor of [1, 1.25, 2.67, 38.01, 80, 100, 129, 200, 400, 500, 4433]) {
    const top = maximum(balance, factor);
    assert.ok(affordable(balance, top, factor));
    assert.ok(!affordable(balance, coins(cents(top) + 1n), factor));
    const cost = multiply(50000, factor);
    for (const g of CASINO_GAMES.filter(g => g.status === 'playable')) {
      assert.ok(validateBet(50000, { level: 250, balance: cost, stakeMultiplier: factor }).ok);
      assert.ok(!validateBet(50000, { level: 250, balance: coins(cents(cost) - 1n), stakeMultiplier: factor }).ok);
      assert.equal(g.maxBet, 50000);
    }
    const cap = maximum('1e40', factor);
    assert.ok(!affordable('1e40', coins(cents(cap) + 1n), factor));
  }
});

for (const bet of [0.1, 2.01]) test('pagamento em cada modalidade do catálogo com base ' + bet, () => {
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
        const result = draw(bet);
        assert.ok(Number.isFinite(result.total));
        assert.equal(enginePrize(bet, result.total), coins(BigInt(Math.round(result.total * 100))), gameId + '/' + option);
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
  assert.equal(parseBetInput('€1.000.000.000.000.000.000.000.000,01'), raw);
  assert.equal(formatCoins(raw).replace(/[€.]/g, ''), raw.replace('.', ','));
  assert.equal(parseBetInput('1,23qi'), null);
  assert.equal(parseBetInput('1qq'), null);
  assert.equal(service.debitBet({ ...meta, amount: '1000000000000000000000000000000000.01' }).reason, 'INVALID_AMOUNT');
  const snap = totalWagered => ({ level: 4, xp: 0, state: { wallet: { totalWagered } } });
  assert.ok(compareProgress(snap(raw), snap('1e24')) > 0);
});

test('Minas e HiLo preservam a aposta exata depois de recarregar', async () => {
  const bet = 1.02;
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
  assert.equal(wallet.getState().balance, 12.99);
});

test('banca e resgate fixo com VIP e booster, 2 horas, três por dia UTC', async () => {
  assert.equal(wallet.getState().balance,1000);
  const start = Date.UTC(2027,0,1);
  const hour = 3600000;
  const claim = now => service.freeRefill({now,vipMultiplier:25,coinBoosterMultiplier:1.5});
  wallet.setState({ balance:1 });
  assert.equal(service.getRefillStatus(start).isEmergency,false);
  for(const t of [start,start+2*hour,start+4*hour]){
    wallet.setState({balance:.99});
    assert.equal(claim(t).balanceAfter,250.99);
    wallet.setState({balance:0});
    await wallet.persist.rehydrate();
    assert.equal(claim(t+2*hour-1).ok,false);
  }
  assert.equal(claim(start+23*hour).ok,false);
  assert.equal(claim(start+24*hour).balanceAfter,250);
});

test('PHP e interface partilham patamares, VIP e preços de todas as compras do catálogo', async () => {
  const { readFileSync } = await import('node:fs');
  const { BET_TIER_MILESTONES, VIP_TIERS } = await load('core/progression/progressionConfig');
  const php = readFileSync('server/api/_euros.php', 'utf8');
  for (const {minLevel, maxBaseBet, xp} of BET_TIER_MILESTONES) {
    assert.ok(php.includes(`[${minLevel},${maxBaseBet},${xp}]`));
  }
  for (const {approxLevel, rewardMultiplier} of VIP_TIERS) {
    assert.ok(php.includes(`${approxLevel}=>${Math.round(rewardMultiplier*100)}`));
  }
  const prices = new Map(Array.from(php.matchAll(/'([\w-]+)' => (\[\[.*\]\]),/g), m => [m[1],JSON.parse(m[2])]));
  for (const {id} of CASINO_GAMES.filter(g => g.status === 'playable')) {
    assert.ok(prices.get(id)?.[0].includes(100),id);
    for (const {price} of purchases[id] ?? []) {
      assert.ok(prices.get(id)[1].includes(Math.round(price * 100)),id + ' ' + price);
    }
  }
});
