import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { useProgressionStore: store, initProgressionEventBus } = await load('core/progression/progressionStore');
const { createRound } = await load('core/challenges/useSlotRound');
const { CASINO_GAMES } = await load('core/types/game');
const { art, brandSymbol, forgeWordmark } = await load('games/ferrao-forge/assets/index');
const { resolveRound, roundMoney } = await load('games/ferrao-forge/engine/FerraoForgeEngine');
const { frames, fallDistance } = await load('games/ferrao-forge/motion');
const { prepareRound } = await load('games/ferrao-forge/round');
const viewSource = readFileSync(new URL('../FerraoForgeView.tsx', import.meta.url), 'utf8');
const slot = 'ferrao-forge';
const seed = 'forge-ui';
const buy = resolveRound({ seed, baseBet: 2, buyBonus: true });
initProgressionEventBus();
beforeEach(() => {
  memory.clear();
  wallet.setState(wallet.getInitialState(), true);
  store.setState(store.getInitialState(), true);
});

test('Capa, wordmark e arte de todos os símbolos são locais, distintos em .webp e a slot está jogável', () => {
  const game = CASINO_GAMES.find(g => g.id === slot);
  assert.equal(game.status, 'playable');
  const symbolUrls = Object.values(art);
  assert.equal(symbolUrls.length, 9);
  assert.equal(new Set(symbolUrls).size, 9);
  for (const url of [game.thumbnail, brandSymbol, forgeWordmark, ...symbolUrls]) {
    assert.match(url, /^\/src\/games\/ferrao-forge\/assets\/[\w-]+\.webp$/);
  }
  assert.notEqual(art.nexo_lite, brandSymbol);
  assert.notEqual(art.wild, art.bonus);
});

test('Auto-Spin usa os patamares globais (10, 25, 50, 100, ∞) e o HUD usa o shell unificado do casino', () => {
  assert.match(viewSource, /AUTO_SPIN_OPTIONS/);
  assert.match(viewSource, /consumeAutoSpin/);
  assert.match(viewSource, /formatAutoSpinBadge/);
  assert.doesNotMatch(viewSource, /Auto ×10/);
  assert.match(viewSource, /vip-hud-bar/);
  assert.match(viewSource, /btn-primary-emerald/);
  assert.match(viewSource, /btn-vip-gold/);
  assert.match(viewSource, /forgeWordmark/);
  assert.match(viewSource, /Comprar por \{formatCompactCoins\(price\)\}/);
});

test('A jogada grátis vazia dura 1900 ms e só o Turbo explícito reduz a duração', () => {
  const quiet = buy.freeSpins.spins.find(s => !s.tumbles.length && !s.scatter.win);
  assert.ok(quiet);
  for (const [turbo, expected] of [[false, 1900], [true, 694]]) {
    const sequence = [...frames(quiet, turbo, 42)];
    assert.deepEqual(sequence.map(f => f.phase), ['drop', 'rest']);
    assert.equal(sequence.reduce((sum, f) => sum + f.duration, 0), expected);
    assert.ok(sequence.every(f => f.turbo === turbo && f.amount === 42));
  }
});

test('A sequência revela os ganhos das linhas só uma vez e mantém o total real até ao fecho', () => {
  let amount = 0;
  let cascades = 0;
  for (const spin of [buy.base, ...buy.freeSpins.spins]) {
    const sequence = [...frames(spin, false, amount)];
    assert.equal(sequence.shift().amount, amount);
    for (const step of spin.tumbles) {
      amount += step.stepWin;
      const parts = sequence.splice(0, 3);
      assert.deepEqual(parts.map(f => [f.phase, f.duration]), [['win', 640], ['burst', 450], ['fall', 520]]);
      assert.ok(parts.every(f => f.step === step && f.amount === amount));
      cascades++;
    }
    amount = roundMoney(amount + spin.scatter.win);
    if (spin.scatter.win) assert.equal(sequence.shift().duration, 1550);
    assert.equal(roundMoney(sequence.at(-1).amount), amount);
  }
  assert.ok(cascades > 0);
  assert.equal(amount, buy.totalWin);
});

test('O deslocamento vertical só afeta os símbolos acima das casas removidas', () => {
  const step = { explodedPositions: [{ col: 0, row: 1 }, { col: 1, row: 0 }, { col: 1, row: 2 }] };
  const drop = c => [0, 1, 2].map(r => fallDistance(step, c, r));
  assert.deepEqual(drop(0), [1, 1, 0]);
  assert.deepEqual(drop(1), [2, 2, 1]);
  assert.deepEqual(drop(2), [0, 0, 0]);
});

test('Compra de 100× liquida uma única aposta e atribui XP antes das animações', () => {
  wallet.setState({ balance: 1000 });
  const session = prepareRound(createRound(slot), 2, true, seed);
  assert.deepEqual(session.result, buy);
  assert.equal(session.total, buy.totalWin);
  assert.equal(wallet.getState().balance, roundMoney(800 + buy.totalWin));
  assert.ok(store.getState().totalXp > 0);
});

test('Saldo insuficiente bloqueia a compra sem movimentos nem XP', () => {
  wallet.setState({ balance: 199.99 });
  assert.equal(prepareRound(createRound(slot), 2, true, seed), null);
  assert.equal(wallet.getState().balance, 199.99);
  assert.equal(store.getState().totalXp, 0);
});
