import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const memory = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
} });
window.localStorage = localStorage;
const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
const { pending, resume, place, play, betLimit } = await load('games/ferrao-hilo/round');
const { useWalletStore: wallet, MAX_HISTORY_ITEMS } = await load('core/wallet/walletStore');
const { walletService } = await load('core/wallet/walletService');
const { exitPayload } = await load('core/api/cloudConflict');
const { initProgressionEventBus, useProgressionStore: xp } = await load('core/progression/progressionStore');
initProgressionEventBus();
const state = wallet.getState;
const active = () => pending(state());
const records = () => xp.getState().records.perSlot['ferrao-hilo'];
beforeEach(() => {
  wallet.setState(wallet.getInitialState());
  xp.setState(xp.getInitialState());
});

test('limites pelo saldo e teto técnico, moedas inteiras, saldo e XP', () => {
  // Sem teto por nível: só o saldo e o teto técnico (~9,007B × 10.000× ≈ 90,07T, exato ao cêntimo).
  assert.equal(betLimit(1, 10000), 10000);
  assert.equal(betLimit(200, 1e9), 1_000_000_000);
  assert.equal(betLimit(250, 1e16), 9_007_199_254);
  assert.equal(betLimit(200, 10.9), 10);
  for (const n of [1, 2.5, NaN, 1e15]) assert.equal(place(n, 0), false);
  wallet.setState({ balance: 5 });
  assert.equal(place(6, 0), false);
  assert.equal(state().history.length, 0);
  assert.equal(xp.getState().totalXp, 0);
});

test('retoma o débito e a série sem duplicar saldo, recordes ou XP', async () => {
  assert.ok(place(100, 6));
  assert.equal(place(100, 6), false);
  const debit = active();
  assert.equal(play(debit, 'cashout'), null);
  assert.equal(play(debit, 'up', () => 6).multiplier, 1.82);
  assert.equal(play(debit, 'down', () => 6), null);
  play(active(), 'skip', () => 51);
  const tx = active();
  const earned = xp.getState().totalXp;
  assert.ok(earned > 0);
  assert.equal(state().balance, 9900);
  await wallet.persist.rehydrate();
  assert.deepEqual(resume(active()), resume(tx));
  assert.equal(play(tx, 'cashout'), null);
  // K → K: 1/13, so the resumed round multiplies by 13, not 12.74.
  assert.equal(play(active(), 'up', () => 12).multiplier, 23.66);
  await wallet.persist.rehydrate();
  const current = active();
  assert.equal(resume(current).hits, 2);
  assert.equal(play(current, 'cashout').payout, 2366);
  assert.equal(play(current, 'cashout'), null);
  await wallet.persist.rehydrate();
  assert.equal(active(), undefined);
  assert.equal(state().balance, 12266);
  assert.equal(xp.getState().totalXp, earned);
  assert.equal(records().spins, 1);
  assert.equal(records().biggestWin, 2366);
  assert.equal(records().bestMultiplier, 23.66);
  assert.deepEqual(state().history.map(tx => tx.type), ['win', 'bet']);
});

test('histórico cheio, saída com limite de bytes e limpeza preservam a aposta aberta', () => {
  place(10, 0);
  const tx = active();
  for (let i = 0; i <= MAX_HISTORY_ITEMS; i++) {
    walletService.creditReward({ coins: 1, label: 'r'.repeat(700) });
  }
  assert.equal(active(), tx);
  assert.equal(state().history.length, MAX_HISTORY_ITEMS);
  const payload = exitPayload({ state: { wallet: { history: state().history } }, wins: [] });
  assert.ok(payload.state.wallet.history.length < MAX_HISTORY_ITEMS);
  assert.equal(pending(payload.state.wallet), tx);
  assert.equal(exitPayload({ state: { wallet: { history: [tx] }, big: 'x'.repeat(61000) }, wins: [] }), null);
  state().clearHistory();
  assert.deepEqual(state().history, [tx]);
  const balance = state().balance;
  assert.equal(play(tx, 'up', () => 0).status, 'lost');
  assert.equal(play(tx, 'down', () => 0), null);
  assert.equal(active(), undefined);
  assert.equal(state().balance, balance);
});

test('auto-levantamento liquida exatamente uma vez', () => {
  place(10, 0);
  for (let i = 0; i < 3; i++) play(active(), 'down', () => 0);
  const tx = active();
  assert.equal(play(tx, 'down', () => 0).payout, 100_000);
  assert.equal(play(tx, 'down', () => 0), null);
  assert.equal(state().balance, 109_990);
  assert.equal(state().totalSpins, 1);
  assert.equal(state().totalWon, 100_000);
  assert.equal(records().bestMultiplier, 10_000);
  assert.equal(active(), undefined);
});
