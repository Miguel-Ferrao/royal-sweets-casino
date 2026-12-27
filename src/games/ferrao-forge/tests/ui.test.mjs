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
const { art, brandSymbol, forgeWordmark, crownArch } = await load('games/ferrao-forge/assets/index');
const { resolveRound, roundMoney } = await load('games/ferrao-forge/engine/FerraoForgeEngine');
const { frames, roundSequence, fallDistance } = await load('games/ferrao-forge/motion');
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

test('Capa, coroa esculpida, wordmark e arte de todos os símbolos são locais, distintos em .webp e a slot está jogável', () => {
  const game = CASINO_GAMES.find(g => g.id === slot);
  assert.equal(game.status, 'playable');
  const symbolUrls = Object.values(art);
  assert.equal(symbolUrls.length, 9);
  assert.equal(new Set(symbolUrls).size, 9);
  for (const url of [game.thumbnail, brandSymbol, forgeWordmark, crownArch, ...symbolUrls]) {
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
  assert.match(viewSource, /crownArch/);
  assert.match(viewSource, /roundSequence/);
  assert.match(viewSource, /Comprar por \{formatCompactCoins\(price\)\}/);
});

test('A jogada grátis vazia dura 2300 ms em modo normal (calmo) e só o Turbo explícito reduz para 732 ms', () => {
  const quiet = buy.freeSpins.spins.find(s => !s.tumbles.length && !s.scatter.win);
  assert.ok(quiet);
  for (const [turbo, expected] of [[false, 2300], [true, 732]]) {
    const sequence = [...frames(quiet, turbo, 42)];
    assert.deepEqual(sequence.map(f => f.phase), ['drop', 'rest']);
    assert.equal(sequence.reduce((sum, f) => sum + f.duration, 0), expected);
    assert.ok(sequence.every(f => f.turbo === turbo && f.amount === 42));
  }
});

test('A sequência revela os ganhos das linhas com os novos tempos calmos e mantém o total real até ao fecho', () => {
  let amount = 0;
  let cascades = 0;
  const fsSpins = buy.freeSpins.spins;
  const allSpins = [buy.base, ...fsSpins];
  for (let idx = 0; idx < allSpins.length; idx++) {
    const spin = allSpins[idx];
    const isLastFreeSpin = spin.mode === 'free_spins' && idx === allSpins.length - 1;
    const sequence = [...frames(spin, false, amount, { isLastFreeSpin })];
    assert.equal(sequence.shift().amount, amount);
    for (const step of spin.tumbles) {
      amount += step.stepWin;
      const parts = sequence.splice(0, 3);
      assert.deepEqual(parts.map(f => [f.phase, f.duration]), [['win', 800], ['burst', 580], ['fall', 620]]);
      assert.ok(parts.every(f => f.step === step && f.amount === amount));
      cascades++;
    }
    amount = roundMoney(amount + spin.scatter.win);
    if (spin.scatter.win) {
      const expectedScatterHold = spin.mode === 'base' ? 2000 : 1800;
      assert.equal(sequence.shift().duration, expectedScatterHold);
    }
    const lastFrame = sequence.at(-1);
    assert.equal(roundMoney(lastFrame.amount), amount);
    if (isLastFreeSpin) {
      assert.equal(lastFrame.phase, 'rest');
      assert.equal(lastFrame.duration, 1450);
    }
  }
  assert.ok(cascades > 0);
  assert.equal(amount, buy.totalWin);
});

test('Free Spins de 10, 15, 20 e 10+5 (retrigger) executam TODOS os spins até ao último e só emitem summary após a pausa final', () => {
  // Find deterministic rounds for initial 10 (no retrigger), 15, 20, and 10+5=15 (1 retrigger)
  const targets = { exact10: null, exact15: null, exact20: null, retrig10plus5: null };
  for (let i = 0; i < 600; i++) {
    const r = resolveRound({ baseBet: 2, seed: `ff-seq-audit-${i}`, buyBonus: true });
    const fs = r.freeSpins;
    if (!fs || fs.maxWinReached) continue;
    if (!targets.exact10 && fs.initialFreeSpins === 10 && fs.retriggers === 0) targets.exact10 = r;
    if (!targets.exact15 && fs.initialFreeSpins === 15 && fs.retriggers === 0) targets.exact15 = r;
    if (!targets.exact20 && fs.initialFreeSpins === 20 && fs.retriggers === 0) targets.exact20 = r;
    if (!targets.retrig10plus5 && fs.initialFreeSpins === 10 && fs.retriggers === 1) targets.retrig10plus5 = r;
    if (targets.exact10 && targets.exact15 && targets.exact20 && targets.retrig10plus5) break;
  }

  for (const [label, r, expectedSpins] of [
    ['10 FS', targets.exact10, 10],
    ['15 FS', targets.exact15, 15],
    ['20 FS', targets.exact20, 20],
    ['10+5 FS retrigger', targets.retrig10plus5, 15],
  ]) {
    assert.ok(r, `Seed não encontrada para ${label}`);
    const events = [...roundSequence(r, () => false)];

    // Verify summary is strictly the LAST event
    const summaryIdx = events.findIndex(e => e.kind === 'summary');
    assert.equal(summaryIdx, events.length - 1, `${label}: summary deve ser o último evento`);
    assert.equal(events[summaryIdx].spinsPlayed, expectedSpins, `${label}: spinsPlayed`);

    // Verify every single Free Spin 1..expectedSpins drops and completes
    const fsDrops = events.filter(e => e.kind === 'frame' && e.inFreeSpins && e.frame.phase === 'drop');
    assert.equal(fsDrops.length, expectedSpins, `${label}: número de drops de Free Spins`);
    assert.deepEqual(
      fsDrops.map(e => e.fsCurrent),
      Array.from({ length: expectedSpins }, (_, i) => i + 1),
      `${label}: ordem sequencial 1..${expectedSpins}`,
    );

    // Pre-decrement invariant: on the final spin, fsRemaining MUST be 0 (never stuck at 1!)
    const lastSpinDrop = fsDrops.at(-1);
    assert.equal(lastSpinDrop.fsCurrent, expectedSpins);
    assert.equal(lastSpinDrop.fsTotal, expectedSpins);
    assert.equal(lastSpinDrop.fsRemaining, 0, `${label}: último spin tem 0 restantes`);

    // Frame strictly preceding summary MUST be the last Free Spin's closing rest hold (1450 ms)
    const beforeSummary = events[summaryIdx - 1];
    assert.equal(beforeSummary.kind, 'frame');
    assert.equal(beforeSummary.inFreeSpins, true);
    assert.equal(beforeSummary.fsCurrent, expectedSpins);
    assert.equal(beforeSummary.frame.phase, 'rest');
    assert.equal(beforeSummary.frame.duration, 1450, `${label}: pausa final antes do modal`);
  }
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

test('Canyon e Forge usam os quatro patamares próprios sem substituir o prémio pelo banner final', async () => {
  const { ferraoPrize } = await load('core/winCelebration/useFerraoPrize');
  const badges = { big: 'big', mega: 'mega', super: 'super', epic: 'epic', freeSpins: 'banner' };
  const prize = (amount, spins = 0, cap = false) => ferraoPrize(badges, amount, 2, spins, cap);
  assert.equal(prize(19.99), null);
  for (const [min, max, tier, art] of [
    [20, 49.99, 'big', 'big'], [50, 99.99, 'mega', 'mega'],
    [100, 199.99, 'super', 'super'], [200, 9999.99, 'legendary', 'epic'],
  ]) {
    for (const win of [min, max]) {
      const single = prize(win);
      assert.equal(single.tierOverride, tier);
      assert.equal(single.emblemSrc, art);
      assert.equal(single.kind, 'celebration');
      assert.equal(single.bannerSrc, undefined);
      const total = prize(win, 12);
      assert.equal(total.kind, 'bonus_summary');
      assert.equal(total.bannerSrc, 'banner');
      assert.equal(total.emblemSrc, art);
    }
  }
  assert.equal(prize(19.99, 10).emblemSrc, 'banner');
  assert.equal(prize(10000, 10, true).tierOverride, 'max_win');
  assert.equal(prize(10000, 10, true).emblemSrc, 'epic');
});

test('Forge apresenta o total das cascatas e usa apenas o ganho da jogada no bónus', async () => {
  const { ferraoTier } = await load('core/winCelebration/useFerraoPrize');
  const tiers = (seed, buyBonus) => {
    const result = resolveRound({ seed, baseBet: 2, buyBonus });
    return [...roundSequence(result, () => true)]
      .filter(e => e.kind === 'frame' && e.frame.phase === 'rest')
      .map(e => ferraoTier(e.frame.amount - e.spinPreviousWin, 2));
  };
  assert.deepEqual(tiers('vp463', false), ['big']);
  assert.deepEqual(tiers('vp449', true).slice(1, 4), ['mega', 'legendary', 'summary']);
});
