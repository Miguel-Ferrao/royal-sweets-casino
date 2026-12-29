import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { resolveRound } from '../engine.ts';
import { displacement, dropPlan, holdFrame, roundSequence } from '../motion.ts';

for (const [seed,expected] of [[2,12],[3,17],[131,22],[4,17],[115866,2]]) {
  test('anima até à última jogada · ui'+seed, () => {
    const result = resolveRound({seed:'ui'+seed,baseBet:2,buyBonus:true});
    const frames = [...roundSequence(result,()=>false)];
    const free = frames.filter(e=>e.inFreeSpins);
    assert.equal(free.filter(e=>e.frame.phase==='drop').length,expected);
    assert.equal(free.at(-1).fsCurrent,expected);
    assert.equal(free.at(-1).frame.amount,result.totalWin);
    assert.equal(free.at(-1).frame.phase,'rest');
    assert.ok(free.at(-1).frame.duration>=900);
    if (seed===4) {
      assert.equal(result.base.awarded,12);
      assert.ok(free.some(e=>e.frame.award===5));
    }
    if (seed===115866) {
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
  assert.match(board, /phase === 'drop' && <button[^>]+onClick=\{stop\}/);
  assert.doesNotMatch(board, /setTurbo|onTouch|onPointer/);
  assert.match(source, /e.target !== document.body && !onSpin/);
  assert.match(source, /modal \|\| prize \|\| autoMenu \|\| overlayOpen/);
  assert.equal(source.match(/speed\.current = /g).length,2); // botão Turbo + regra de bónus em Autoplay
  assert.match(source,/stopTurboOnAutoBonus\(fromAuto, speed\.current/);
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
  const seed = 'ui41058';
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

test('quedas escalonadas e antecipação só depois de parar o rolo com a moeda necessária', () => {
  const grid = coins => ({
    reels: Array.from({ length: 6 }, (_, i) => [{ id: i, symbol: coins.includes(i) ? 'bonus' : 'a' }]),
    ridge: [],
  });
  for (const [turbo, drop, stagger, tease, gap] of [[false,740,90,980,180],[true,260,30,370,70]]) {
    const simple = dropPlan(grid([0, 2]), false, turbo);
    assert.equal(simple.duration, drop + stagger * 5);
    assert.equal(simple.start, undefined);
    assert.ok(simple.ridge * 3 + simple.ridgeDuration <= simple.duration);
    assert.equal(dropPlan(grid([0, 1, 5]), false, turbo).start, undefined);
    for (const [free, coins] of [[false, [0, 2, 3, 5]], [true, [0, 3]]]) {
      const plan = dropPlan(grid(coins), free, turbo);
      assert.equal(plan.trigger, 3);
      assert.equal(plan.start, drop + 3 * stagger);
      assert.deepEqual(plan.reels[4], { delay: plan.start, duration: tease });
      assert.equal(plan.duration, plan.start + gap + tease);
      assert.equal(dropPlan(grid(coins), free, turbo, true).start, undefined);
    }
  }
});

test('a paragem cancela só a queda atual, incluindo a tensão sonora pendente', async () => {
  const round = resolveRound({seed:'c0',baseBet:2});
  const events = [...roundSequence(round, () => false)];
  const drop = events[0].frame;
  assert.ok(drop.plan.start > 0);
  let calls = 0;
  const first = holdFrame({ ...drop, plan: { ...drop.plan, start: 0 } }, () => calls++);
  first.stop();
  first.stop();
  await first.done;
  const rest = holdFrame({ ...events.at(-1).frame, duration: 2 }, () => calls++);
  assert.equal(rest.stop, undefined);
  await rest.done;
  assert.equal(calls, 0);
  const next = holdFrame({ ...drop, duration: 5, plan: { ...drop.plan, start: 0 } }, () => calls++);
  await next.done;
  assert.equal(calls, 1);
});

test('reposição segue identidades repetidas, para baixo ou para a esquerda na faixa', () => {
  const tiles = (...ids) => ids.map(id => ({ id, symbol: 'wolf' }));
  const origin = tiles(1,2,3,4);
  const moves = (ids, upper) => displacement(tiles(...ids), origin, upper).map(m => m.offset);
  assert.deepEqual(moves([5,6,1,3], false), [-2,-2,-2,-1]);
  assert.deepEqual(moves([1,4,5,6], true), [0,2,2,2]);
  assert.deepEqual(moves([1,2,3,4], false), [0,0,0,0]);
});

test('cadência de cada cascata, impacto do Wild e ganhos visíveis conciliam com o motor', () => {
  for (const [turbo, timings] of [[false,[800,580,720]], [true,[285,200,265]]]) {
    for (const seed of ['c15','ui0','ui69','c75']) {
      const result = resolveRound({seed,baseBet:2,buyBonus:seed!=='c75'});
      const events = [...roundSequence(result, () => turbo)];
      const frames = events.map(e => e.frame);
      let previous = 0;
      for (const [i, f] of frames.entries()) {
        assert.ok(f.amount >= previous && f.amount <= result.totalWin);
        if (f.phase === 'win') {
          const burst = frames[i+1];
          const fall = frames[i+2];
          assert.equal(burst.phase, 'burst');
          assert.equal(fall.phase, 'fall');
          assert.deepEqual([f.duration, burst.duration, fall.duration], timings);
          assert.equal(burst.multiplier, f.step.multiplier);
          assert.equal(burst.impact, burst.multiplier > f.multiplier);
          assert.equal(fall.multiplier, burst.multiplier);
          assert.equal(f.gain, f.amount - previous);
          assert.equal(fall.from, f.board);
        }
        previous = f.amount;
      }
      if (seed==='c15') assert.ok(frames.some(f => f.impact && f.multiplier === 6));
      assert.equal(previous, result.totalWin);
    }
  }
});

test('só os animais dos rolos verticais têm um fundo decorativo e um retrato acessível na mesma célula', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Board } = await vite.ssrLoadModule('/src/games/ferrao-canyon/Board.tsx');
  const animals = new Set(['buffalo', 'moose', 'cougar', 'wolf', 'eagle']);
  const seen = new Set();
  for (const seed of ['fit53', 'fit92', 'fit46']) {
    const round = resolveRound({ baseBet: 2, seed });
    const { frame } = roundSequence(round, () => false).next().value;
    const html = renderToStaticMarkup(createElement(Board, { frame, free: false, gain: '', stop() {} }));
    const cells = [...html.matchAll(/<div [^>]*data-symbol="(\w+)"[^>]*>(.*?)<\/div>/g)];
    assert.equal(cells.length, frame.board.reels.flat().length + frame.board.ridge.length);
    for (const [index, [, symbol, contents]] of cells.entries()) {
      const portrait = index >= frame.board.ridge.length && animals.has(symbol);
      seen.add(symbol);
      const images = contents.match(/<img [^>]*>/g);
      assert.equal(images.length, portrait ? 2 : 1);
      if (portrait) {
        assert.match(images[0], /aria-hidden="true"/);
        assert.match(images[1], /class="fc-portrait"/);
        assert.match(images[1], /alt="[^"]+"/);
      }
    }
  }
  assert.equal(seen.size, 12);
});

test('Canyon soma as cinco cascatas e separa o prémio de cada jogada grátis', async () => {
  const { ferraoTier } = await load('core/winCelebration/useFerraoPrize');
  const base = resolveRound({ seed: 'vp237', baseBet: 2 });
  assert.equal(base.base.tumbles.length, 5);
  const settled = [...roundSequence(base, () => false)].filter(e => e.frame.phase === 'rest');
  assert.deepEqual(settled.map(e => ferraoTier(e.frame.amount, 2)), ['big']);
  const bonus = resolveRound({ seed: 'ui135', baseBet: 2, buyBonus: true });
  const spins = [...roundSequence(bonus, () => true)].filter(e => e.inFreeSpins && e.frame.phase === 'rest');
  assert.deepEqual(spins.slice(0, 2).map(e => ferraoTier(e.frame.amount - e.spinPreviousWin, 2)),
    ['legendary', 'summary']);
});

test('recolhe antes de aplicar e apresenta o número de moedas', () => {
  const round = resolveRound({ seed: 'ui0', baseBet: 2, buyBonus: true });
  const frames = [...roundSequence(round, () => false)].map(e => e.frame);
  assert.equal(frames.find(f => f.phase === 'scatter').scatterCount, round.base.scatter);
  const i = frames.findIndex(f => f.phase === 'collect');
  assert.ok(i > 0);
  assert.equal(frames[i+1].phase, 'apply');
  assert.ok(frames[i+1].multiplier > frames[i].multiplier);
});
