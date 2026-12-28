import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

// Reuse Vite's TS/asset loader. No external account, DOM or running server required.
const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const load = (path) => vite.ssrLoadModule('/src/' + path + '.ts');
const memory = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: (key) => memory.delete(key),
  },
});
window.localStorage = localStorage;
const { place, play } = await load('games/ferrao-minas/round');
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { initProgressionEventBus, useProgressionStore: xp } = await load('core/progression/progressionStore');
initProgressionEventBus();

beforeEach(() => wallet.setState(wallet.getInitialState()));
const state = wallet.getState;
const safe = r => Array.from({ length: 25 }, (_, i) => i).find(i => !r.mines.includes(i));
test('saldo insuficiente e aposta inválida não produzem eventos', () => {
  wallet.setState({ balance: 4 });
  const before = xp.getState().totalXp;
  for (const bet of [0, 1, 5, 2.1, NaN]) assert.equal(place(bet, 3), false);
  assert.equal(state().balance, 4);
  assert.equal(state().history.length, 0);
  assert.equal(xp.getState().totalXp, before);
});

test('um débito, um crédito e XP sem duplicação mesmo após recuperar a ronda', async () => {
  const before = xp.getState().totalXp;
  assert.ok(place(10, 3));
  assert.equal(place(10, 3), false);
  const r = state().minas;
  const first = play(r, safe(r));
  assert.equal(play(r, r.mines[0]), null);
  assert.equal(state().balance, 9990);
  const saved = JSON.parse(memory.get('royal-sweets-casino-wallet-v2')).state.minas;
  assert.deepEqual(saved, { bet: 10, count: 3, opened: first.opened });
  await wallet.persist.rehydrate();
  const resumed = state().minas;
  assert.deepEqual(resumed.opened, first.opened);
  assert.equal(play(first, 'cashout'), null);
  assert.equal(play(resumed, 'cashout').payout, 11.1);
  const earned = xp.getState().totalXp;
  assert.ok(earned > before);
  assert.equal(play(resumed, 'cashout'), null);
  assert.equal(xp.getState().totalXp, earned);
  assert.equal(state().minas, null);
  assert.equal(state().balance, 10001.1);
  assert.deepEqual(state().history.map(tx => tx.type), ['win', 'bet']);
});

test('derrota e levantamento automático fecham a aposta uma única vez', () => {
  place(2, 24);
  const r = state().minas;
  play(r, r.mines[0]);
  assert.equal(state().balance, 9998);
  assert.equal(state().minas, null);
  place(2, 24);
  const last = state().minas;
  assert.equal(play(last, safe(last)).status, 'cleared');
  assert.equal(play(last, safe(last)), null);
  assert.equal(state().minas, null);
  assert.equal(state().balance, 10045);
});
