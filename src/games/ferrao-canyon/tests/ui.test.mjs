import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { resolveRound } from '../engine.ts';
import { roundSequence } from '../motion.ts';

for (const [seed,expected] of [[2,12],[1,17],[661,22],[0,17],[69,2]]) {
  test('anima até à última jogada · ui'+seed, () => {
    const result = resolveRound({seed:'ui'+seed,baseBet:2,buyBonus:true});
    const frames = [...roundSequence(result,()=>false)];
    const free = frames.filter(e=>e.inFreeSpins);
    assert.equal(free.filter(e=>e.frame.phase==='drop').length,expected);
    assert.equal(free.at(-1).fsCurrent,expected);
    assert.equal(free.at(-1).frame.amount,result.totalWin);
    assert.equal(free.at(-1).frame.phase,'rest');
    assert.ok(free.at(-1).frame.duration>=900);
    if (seed===0) {
      assert.equal(result.base.awarded,12);
      assert.ok(free.some(e=>e.frame.award===5));
    }
    if (seed===69) {
      assert.equal(result.totalWin,10000);
      assert.ok(result.maxWinReached);
    } else assert.equal(free.at(-1).fsRemaining,0);
    for(let i=1;i<=expected;i++) {
      const spin = free.filter(e=>e.fsCurrent===i);
      assert.equal(spin[0].frame.multiplier,1);
      assert.ok(spin.reduce((ms,e)=>ms+e.frame.duration,0)>=1800);
    }
  });
}

test('apenas o botão Turbo controla a velocidade e a compra respeita a Aposta Extra', () => {
  const source = readFileSync(new URL('../FerraoCanyonView.tsx',import.meta.url),'utf8');
  const board = readFileSync(new URL('../Board.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(board,/on(?:Click|Touch|Pointer)/);
  assert.equal(source.match(/speed\.current = /g).length,1);
  assert.equal(source.match(/onClick=\{toggleTurbo\}/g).length,2);
  assert.match(source,/disabled=\{blocked \|\| ante\}/);
  assert.match(source,/WinCelebrationModal/);
  assert.match(source,/MaxBetButton/);
  const round = resolveRound({seed:'ui2',baseBet:2,buyBonus:true});
  const duration = turbo => [...roundSequence(round,()=>turbo)].reduce((ms,e)=>ms+e.frame.duration,0);
  assert.ok(duration(true)<duration(false));
});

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
const { prepareRound } = await load('games/ferrao-canyon/round');
const slot = 'ferrao-canyon';
initProgressionEventBus();

test('o reforço de 50% termina a ronda na primeira jogada que atinge o teto', t => {
  const seed = 'boost1222';
  const normal = resolveRound({ seed, baseBet: 2, buyBonus: true });
  assert.equal(normal.freeSpins.spinsPlayed, 12);
  assert.equal(normal.maxWinReached, false);
  t.mock.method(store.getState(), 'getActiveCoinMultiplier', () => 1.5);
  wallet.setState({ balance: 1000 });
  const session = prepareRound(createRound(slot), 2, true, false, seed);
  assert.equal(session.result.freeSpins.spinsPlayed, 1);
  assert.equal(session.result.maxWinReached, true);
  assert.equal(session.total, 10000);
  assert.equal(wallet.getState().balance, 10800);
  const frames = [...roundSequence(session.result, () => false)];
  assert.equal(frames.at(-1).fsCurrent, 1);
  assert.equal(session.paid(frames.at(-1).frame.amount), 10000);
});

test('carteira e XP liquidam cada ronda uma vez e bloqueiam compras inválidas', () => {
  store.setState(store.getInitialState(), true);
  wallet.setState({ balance: 199.99 });
  assert.equal(prepareRound(createRound(slot), 2, true, false, 'ui2'), null);
  assert.equal(wallet.getState().balance, 199.99);
  wallet.setState({ balance: 1000 });
  assert.equal(prepareRound(createRound(slot), 2, true, true, 'ui2'), null);
  assert.equal(wallet.getState().balance, 1000);
  assert.equal(store.getState().totalXp, 0);
  for (const [buy, ante, cost] of [[true, false, 200], [false, true, 2.5], [false, false, 2]]) {
    const before = wallet.getState().balance;
    const session = prepareRound(createRound(slot), 2, buy, ante, 'ui2');
    assert.equal(session.result.cost, cost);
    assert.equal(wallet.getState().balance, Math.round((before - cost + session.total) * 100) / 100);
  }
  assert.ok(store.getState().totalXp > 0);
});

test('catálogo, rota e os 20 WebP locais de Ferrão Canyon', () => {
  const game = CASINO_GAMES.find(g => g.id === slot);
  assert.equal(game.status, 'playable');
  assert.equal(game.title, 'Ferrão Canyon');
  assert.match(readFileSync(new URL('../../../App.tsx', import.meta.url),'utf8'), /'ferrao-canyon': FerraoCanyonView/);
  const symbols = ['buffalo','eagle','cougar','wolf','moose','a','k','q','j','10','wild','bonus'];
  const banners = ['win-big', 'win-mega', 'win-super', 'win-epic', 'banner-freespins'];
  for (const name of ['bg-base','bg-freespins','lobby-cover',...banners,...symbols.map(s => 'sym-' + s)]) {
    const data = readFileSync(new URL('../assets/' + name + '.webp',import.meta.url));
    assert.equal(data.toString('ascii',8,12),'WEBP');
  }
});
