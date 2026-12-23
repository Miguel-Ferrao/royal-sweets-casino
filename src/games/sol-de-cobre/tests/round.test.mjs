import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());
const data = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  },
});
window.localStorage = localStorage;
const load = (name) => vite.ssrLoadModule('/src/' + name + '.ts');
const { wager } = await load('games/sol-de-cobre/round');
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { useProgressionStore: player } = await load('core/progression/progressionStore');
const { casinoEvents } = await load('core/progression/casinoEvents');

test('single debit and aggregate credit are complete before the first animation', () => {
  wallet.setState({ balance: 5000, history: [] });
  const summaries = [];
  const unsubscribe = casinoEvents.on('BONUS_SESSION_COMPLETED', (e) => summaries.push(e));
  const { boards } = wager('mine', 10, false);
  unsubscribe();
  const win = boards.at(-1).total;
  const { history, balance } = wallet.getState();
  assert.equal(balance, 1000 + win);
  assert.equal(history.filter((t) => t.type === 'bonus_buy').length, 1);
  assert.equal(history.filter((t) => t.type === 'win').length, Number(win > 0));
  assert.deepEqual(
    summaries.map((e) => e.totalWin),
    [win]
  );
});
test('rejects unaffordable buys and spent vouchers without changing balance', () => {
  wallet.setState({ balance: 0, history: [] });
  player.setState({ bonusVouchers: 1, superVouchers: 0 });
  assert.equal(wager('mine', 2, false), undefined);
  assert.equal(wager('mine', 2, true), undefined);
  assert.equal(wallet.getState().history.length, 0);
  const { boards } = wager('moon', 2, true);
  assert.equal(wager('moon', 2, true), undefined);
  assert.equal(player.getState().bonusVouchers, 0);
  assert.equal(wallet.getState().balance, boards.at(-1).total);
});
