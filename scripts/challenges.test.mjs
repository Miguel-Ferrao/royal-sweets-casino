// node --test scripts/challenges.test.mjs
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

// Reuse Vite's TS/asset loader. No external account, DOM or running server required.
const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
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
const model = await load('core/challenges/model');
const actions = await load('core/challenges/actions');
const { createRound } = await load('core/challenges/useSlotRound');
const { useProgressionStore: store, initProgressionEventBus } = await load(
  'core/progression/progressionStore'
);
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { resolveSpin } = await load('games/sweet-bonanza-2500/engine/spinResolver');
const { leBanditEngine } = await load('games/le-bandit/engine/LeBanditEngine');
const { resolveMerlinSpin } = await load('games/power-of-merlin-megaways/MerlinEngine');
const { SeededPRNG } = await load('core/rng/prng');
const { casinoEvents } = await load('core/progression/casinoEvents');
const vip = await load('core/progression/progressionConfig');
const { getTodayKey, grantXp } = await load('core/progression/progressionStore');
const { GLOBAL_BET_STEPS, formatCompactCoins } = await load('core/types/game');

const today = model.dayUTC();
const monday = today - ((today + 3) % 7);
initProgressionEventBus();
beforeEach(() => {
  store.setState(store.getInitialState());
  wallet.setState({ ...wallet.getInitialState(), vaultBalance: 900, rakebackBalance: 8 });
});

test('UTC boundaries, all six games and all 18 rules rotate in both pools', () => {
  assert.equal(model.weekUTC(monday), model.weekUTC(monday + 6));
  assert.notEqual(model.weekUTC(monday), model.weekUTC(monday - 1));
  for (const weekly of [false, true]) {
    const seen = new Set();
    for (let day = 0; day < 18; ++day) {
      const set = model.generate(day, weekly);
      assert.equal(new Set(set.items.map((h) => h.slotId)).size, 3);
      for (const h of set.items) seen.add(h.slotId + h.metric);
    }
    assert.equal(seen.size, 18);
  }
  const hunts = model.currentHunts(undefined, monday);
  for (const pool of Object.values(hunts)) pool.items[0].progress = 1;
  const tomorrow = model.currentHunts(hunts, monday + 1);
  assert.equal(tomorrow.daily.items[0].progress, 0);
  assert.equal(tomorrow.weekly.items[0].progress, 1);
  assert.equal(model.currentHunts(hunts, monday + 7).weekly.items[0].progress, 0);
});

test('legacy state and malformed optional fields default safely', () => {
  const legacy = { level: 12, bonusVouchers: 3, tournamentHistory: [null], tournamentState: {} };
  localStorage.setItem(
    'royal-sweets-progression-v1',
    JSON.stringify({ version: 3, state: legacy })
  );
  store.persist.rehydrate();
  const s = store.getState();
  assert.equal(s.level, 12);
  assert.equal(s.bonusVouchers, 3);
  assert.equal(s.tournamentState.tournamentSession, null);
  assert.deepEqual(s.tournamentHistory, []);
  assert.equal(s.mechanicHunts.daily.items.length, 3);
});

test('one debit for an interrupted bonus, no tournament side effects, single claim', (t) => {
  const date = today - (today % 6);
  t.mock.timers.enable({ apis: ['Date'], now: date * 86400000 });
  const session = actions.start('sprint');
  const { id, slotId } = session;
  const prior = wallet.getState();
  let round = createRound(slotId, id);
  assert.equal(round.debitBet({ amount: 20 }).ok, false);
  assert.equal(round.debitBet({ amount: 1000, isBonusBuy: true }).ok, false);
  assert.equal(round.debitBet({ amount: 1000 }).ok, true);
  round.emit('SPIN_PLACED', { gameId: slotId, bet: 1000 });
  const base = round.base(() =>
    resolveSpin({ mode: 'base', baseBet: 1000, forceScatters: 4, seed: 'base' })
  );
  assert.ok(base.scatterResult.triggeredFreeSpins);
  round.creditWin({ amount: base.totalWin });

  let expected = base.totalWin;
  for (let i = 0; i < base.scatterResult.awardedSpins; i++) {
    const outcome = round.free({ i }, () =>
      resolveSpin({ mode: 'free_spin', baseBet: 1000, seed: 'fs' + i })
    );

    if (i === 3) {
      store.persist.rehydrate();
      round = createRound(slotId, id);
      assert.equal(JSON.stringify(round.base(() => assert.fail('redraw'))), JSON.stringify(base));
      round.creditWin({ amount: base.totalWin });
      assert.equal(round.restore({ i: 0 }).i, 3);
      assert.equal(
        JSON.stringify(round.free({ i }, () => assert.fail('redraw'))),
        JSON.stringify(outcome)
      );
    }
    round.creditWin({ amount: outcome.totalWin });
    expected += outcome.totalWin;
  }
  round.finish(1000);
  const saved = store.getState().tournamentState.tournamentSession;
  assert.equal(saved.bank, 24000 + expected);
  assert.equal(saved.remaining, 24);
  assert.equal(saved.best, expected / 1000);
  assert.equal(store.getState().totalXp, 0);
  for (let i = 0; i < 24; i++) {
    const res = round.base(() => resolveSpin({ baseBet: 1000, mode: 'base', seed: i }));
    round.creditWin({ amount: res.totalWin });
    round.finish(1000);
  }
  assert.equal(store.getState().tournamentState.tournamentSession, null);
  assert.equal(wallet.getState(), prior);
  assert.equal(actions.start('sprint'), undefined);
  actions.claimEntry(id);
  const claimed = wallet.getState();
  assert.ok(claimed.balance > prior.balance);
  actions.claimEntry(id);
  assert.equal(wallet.getState(), claimed);
});

test('High Roller locks an open session and charges only for a reentry', () => {
  const s = actions.start('high');
  assert.equal(s.bank, 500000);
  assert.equal(actions.start('multi'), undefined);
  const diamonds = wallet.getState().diamonds;
  assert.equal(diamonds, 25);
  store.setState({
    tournamentState: { ...store.getState().tournamentState, tournamentSession: null },
  });
  assert.ok(actions.start('high'));
  assert.equal(wallet.getState().diamonds, diamonds - 20);
});

test('real Golden Square activations accumulate, cascades never sum across boards', () => {
  const e = {};
  for (let i = 0; i < 3; i++)
    model.observe(e, leBanditEngine.spin({ rainbowFeature: true, baseBet: 20 }));
  assert.equal(e.goldenSquaresTriggered, 3);
  assert.equal(e.rainbowTriggered, 1);
  const tally = {};
  const spins = Array.from({ length: 20 }, (_, seed) =>
    resolveSpin({ seed, baseBet: 20, mode: 'free_spin' })
  );
  spins.forEach((s) => model.observe(tally, s));
  assert.equal(tally.tumbles, Math.max(...spins.map((s) => s.cascades.length)));
  assert.equal(
    tally.bombsWithWin,
    Math.max(...spins.map((s) => (s.totalWin ? s.bombs.length : 0)))
  );
});

test('Merlin reports a real shifted lightning bolt and progressive multiplier', () => {
  const prng = new SeededPRNG('merlin-hunts');
  const e = {};
  for (let i = 0; i < 1000 && !e.lightningBoltRetrigger; i++) {
    model.observe(
      e,
      resolveMerlinSpin({
        baseBet: 20,
        mode: 'free_spin',
        currentMultiplier: 5,
        rng: () => prng.next(),
      })
    );
  }
  assert.ok(e.lightningBoltTriggered && e.lightningBoltRetrigger && e.maxFreeSpinMult >= 5);
});

test('weekly bonus and mission claims are independent and idempotent', () => {
  const { weekly } = store.getState().mechanicHunts;
  for (const h of weekly.items)
    actions.completeRound({
      slotId: h.slotId,
      isTournament: false,
      bet: 10,
      win: 300,
      multiplier: 30,
      triggeredBonus: true,
      events: { [h.metric]: h.target },
    });
  actions.claimHunt('weekly', weekly.period);
  actions.claimHunt('weekly', weekly.period);
  assert.equal(store.getState().bonusVouchers, 1);
  const d = wallet.getState().diamonds;
  actions.claimHunt('weekly', weekly.period, 0);
  actions.claimHunt('weekly', weekly.period, 0);
  assert.equal(store.getState().totalXp, 500);
  assert.ok(wallet.getState().diamonds >= d + 10);
});

test('multiplier format counts the single best round and archives personal scores only', () => {
  const s = actions.start('multi');
  const r = createRound(s.slotId, s.id);
  for (let i = 0; i < 15; i++) {
    r.base(() => ({ totalWin: i === 10 ? 30000 : 5000 }));
    r.creditWin({ amount: i === 10 ? 30000 : 5000 });
    r.finish(1000);
  }
  const list = model.top(store.getState().tournamentHistory, 'multi');
  assert.equal(list.length, 1);
  assert.equal(model.score(list[0]), 30);
  assert.equal(model.tier(list[0]), 3);
  actions.claimEntry(s.id);
  assert.equal(store.getState().bonusVouchers, 1);
  assert.equal(actions.start('multi'), undefined);
});

test('cloud snapshot round-trips a session without adding tournament wins to the wallet', async (t) => {
  Object.assign(window, { setTimeout, clearTimeout });
  const { cloudSync } = await load('core/api/cloudSyncService');
  let player = {
    coins: 1234,
    diamonds: 50,
    level: 1,
    xp: 0,
    vip_tier: 'bronze',
    updated_at: 1,
    state: { progression: { bonusVouchers: 2 } },
  };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('/state/save.php')) {
      player = { ...JSON.parse(opts.body), updated_at: 2 };
      return Response.json({ ok: true, updated_at: 2 });
    }
    return Response.json({ ok: true, token: 'a'.repeat(64), player, history: [], is_fresh: false });
  });
  const login = async () => assert.ok((await cloudSync.login('test@example.invalid', 'test')).ok);
  await login();
  assert.equal(store.getState().bonusVouchers, 2);
  store.setState({
    level: 107,
    xp: 1310000,
    totalXp: 168462411,
    superVouchers: 3,
    premiumSpins: 2,
    wheelUsed: 1,
    lastFreeWheelDate: getTodayKey(),
    lastWeekly: '2026-12-21',
    tourPoints: 73,
  });
  const s = actions.start('sprint');
  const r = createRound(s.slotId, s.id);
  r.base(() => ({ totalWin: 5000 }));
  r.creditWin({ amount: 5000 });
  r.finish(1000);
  await cloudSync.syncNow();
  assert.deepEqual(player.wins, []);
  assert.equal(player.coins, 1234);
  assert.equal(player.state.progression.tournamentState.tournamentSession.bank, 29000);
  assert.equal(player.state.progression.mechanicHunts.daily.items.length, 3);
  assert.deepEqual(player.state.progression.tournamentHistory, []);
  await cloudSync.logout();
  store.setState({ ...store.getInitialState(), ...model.restoreChallenges() });
  await login();
  const restored = store.getState();
  assert.equal(restored.level, 107);
  assert.equal(restored.xp, 1310000);
  assert.equal(restored.totalXp, 168462411);
  assert.equal(restored.premiumSpins, 2);
  assert.equal(restored.superVouchers, 3);
  assert.equal(restored.tourPoints, 73);
  assert.equal(restored.lastWeekly, '2026-12-21');
  assert.equal(restored.freeRemaining(), 0);
  assert.equal(store.getState().tournamentState.tournamentSession.remaining, 24);
  assert.equal(store.getState().tournamentState.tournamentSession.id, s.id);
  await cloudSync.logout();
});

test('preserve legacy progress, wallet, records and retired tour data through hydration', () => {
  for (const version of [2, 3]) {
    const profile = {
      level: 107,
      xp: 1330000,
      totalXp: 166000000,
      bonusVouchers: 7,
      favoriteGameIds: ['le-bandit'],
      tourPoints: 99,
      lastFreeWheelDate: getTodayKey(),
      inventory: { xp_2x: 6 },
      records: { maxSingleBet: 12345 },
    };
    const funds = {
      balance: 123456789.25,
      diamonds: 21500,
      vaultBalance: 800000,
      rakebackBalance: 112.45,
      history: [{ id: 'existing' }],
    };
    localStorage.setItem(
      'royal-sweets-progression-v1',
      JSON.stringify({ version, state: profile })
    );
    wallet.setState(funds);
    store.persist.rehydrate();
    wallet.persist.rehydrate();
    const s = store.getState();
    for (const field of [
      'level',
      'xp',
      'totalXp',
      'tourPoints',
      'favoriteGameIds',
      'bonusVouchers',
    ])
      assert.deepEqual(s[field], profile[field]);
    for (const key of Object.keys(funds)) assert.deepEqual(wallet.getState()[key], funds[key]);
    assert.equal(s.records.maxSingleBet, 12345);
    assert.equal(s.inventory.xp_2x, 6);
    assert.equal(s.inventory.xp_5x, 0);
    assert.equal(s.freeRemaining(), 0);
    assert.equal(s.superVouchers, 0);
  }
});

test('VIP thresholds, free spins, discounted prices, rakeback and bet selectors', () => {
  for (const [level, cap, multiplier, rate, free, cost] of [
    [107, 2.5e6, 3.5, 0.045, 1, 150],
    [125, 25e6, 5, 0.055, 2, 135],
    [150, 100e6, 8, 0.065, 2, 135],
    [200, 500e6, 15, 0.08, 3, 120],
    [250, 2.5e9, 25, 0.095, 3, 120],
  ]) {
    const totalXp = vip.cumulativeXpForLevel(level);
    store.setState({ level, totalXp, xp: 0, lastFreeWheelDate: null });
    const s = store.getState();
    assert.equal(vip.getVipTierForXp(totalXp, level).rewardMultiplier, multiplier);
    assert.equal(vip.maxBetForLevel(level), cap);
    assert.ok(GLOBAL_BET_STEPS.includes(cap));
    for (let i = 0; i < free; i++) assert.ok(s.prepareFortuneWheelSpin(false).ok);
    store.persist.rehydrate();
    assert.equal(store.getState().prepareFortuneWheelSpin(false).ok, false);
    wallet.setState({ diamonds: 500, rakebackBalance: 0 });
    s.buyBonusVoucher();
    assert.equal(wallet.getState().diamonds, 500 - cost);
    grantXp(1, 10000);
    assert.equal(wallet.getState().rakebackBalance, rate * 10000);
    assert.equal(actions.huntPrize('weekly', false).diamonds, Math.round(10 * multiplier));
  }
  assert.equal(formatCompactCoins(1330000), '1,33M');
  assert.equal(formatCompactCoins(2.5e9), '2,5B');
  assert.equal(formatCompactCoins(1e12), '1T');
});

test('weekly and daily claims are idempotent, premium inventory survives reload', () => {
  wallet.setState({ diamonds: 10000 });
  store.setState({ level: 250 });
  const s = store.getState();
  for (let i = 0; i < 2; i++) {
    s.claimVip(true);
    s.claimVip(false);
    store.persist.rehydrate();
  }
  assert.equal(store.getState().bonusVouchers, 1);
  assert.equal(wallet.getState().diamonds, 10250);
  assert.ok(s.buySpecial(true));
  assert.ok(s.buySpecial(false));
  assert.ok(s.buyShopBooster('xp_5x').ok);
  assert.equal(wallet.getState().diamonds, 4250);
  store.persist.rehydrate();
  assert.ok(s.isBoosterActive('xp_5x'));
  assert.ok(s.consumeBonusVoucher(true));
  assert.equal(s.consumeBonusVoucher(true), false);
  assert.equal(store.getState().bonusVouchers, 1);
  assert.ok(s.prepareFortuneWheelSpin('premium').ok);
  assert.equal(store.getState().premiumSpins, 4);
  assert.equal(s.freeRemaining(), 3);
});

test('XP and mission awards use the current level and strongest active booster', () => {
  const mission = { ...store.getState().missions[0], completed: true, claimed: false };
  store.setState({
    level: 150,
    totalXp: vip.cumulativeXpForLevel(150),
    missions: [mission],
    activeBoosters: { xp_3x: Date.now() + 60000, xp_5x: Date.now() + 60000 },
  });
  const state = store.getState();
  const preview = vip.missionReward(mission, state);
  assert.equal(preview.coins, 800000000);
  assert.equal(preview.diamonds, mission.rewardDiamonds * 8);
  assert.deepEqual(state.claimMission(mission.uid), { ok: true, ...preview });
  assert.equal(state.claimMission(mission.uid).ok, false);
  casinoEvents.emit('SPIN_PLACED', { bet: 10000, gameId: 'le-bandit' });
  assert.equal(store.getState().xp, Math.round(vip.xpFromSpinBet(10000) * 5 * 1.5));
});

test('wheel draws settle the advertised amount once and charge only the selected currency', (t) => {
  store.setState({ level: 250, premiumSpins: 1 });
  wallet.setState({ balance: 0, diamonds: 1000 });
  const s = store.getState();
  t.mock.method(Math, 'random', () => 0.99999);
  const normal = s.prepareFortuneWheelSpin(true);
  assert.equal(normal.sliceIndex, 8);
  assert.equal(normal.slice.amount, 6250000000000);
  assert.equal(wallet.getState().diamonds, 625);
  assert.equal(wallet.getState().balance, normal.slice.amount);
  const premium = s.prepareFortuneWheelSpin('premium');
  assert.equal(premium.slice.amount, normal.slice.amount * 10);
  assert.equal(wallet.getState().balance, normal.slice.amount * 11);
  assert.equal(s.prepareFortuneWheelSpin('premium').ok, false);
  assert.equal(s.freeRemaining(), 3);
});
