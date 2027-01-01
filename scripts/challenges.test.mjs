import { cents } from '../src/core/money.ts';
// node --test scripts/challenges.test.mjs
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
const model = await load('core/challenges/model');
const rip = await load('games/rip-city/round');
const anubis = await load('games/hand-of-anubis/round');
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
const registry = await load('core/challenges/registry');
const { CASINO_GAMES } = await load('core/types/game');
const { SLOT_BGM, bgmTrackForGame } = await load('core/audio/slotBgm');

const today = model.dayUTC();
const monday = today - ((today + 3) % 7);
initProgressionEventBus();
beforeEach(() => {
  store.setState(store.getInitialState());
  wallet.setState({ ...wallet.getInitialState(), vaultBalance: 900, rakebackBalance: 8 });
});

test('UTC boundaries, all eight games and all 24 rules rotate in both pools', () => {
  assert.equal(model.weekUTC(monday), model.weekUTC(monday + 6));
  assert.notEqual(model.weekUTC(monday), model.weekUTC(monday - 1));
  const totalSlots = model.slots.length;
  const totalRules = totalSlots * 3;
  for (const weekly of [false, true]) {
    const seen = new Set();
    for (let day = 0; day < totalRules; ++day) {
      const set = model.generate(day, weekly);
      assert.equal(new Set(set.items.map((h) => h.slotId)).size, 3);
      for (const h of set.items) seen.add(h.slotId + h.metric);
    }
    assert.equal(seen.size, totalRules);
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
  const date = today - (today % model.slots.length);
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
  assert.equal(wallet.getState().balance, '6250000000000.00');
  const premium = s.prepareFortuneWheelSpin('premium');
  assert.equal(premium.slice.amount, normal.slice.amount * 10);
  assert.equal(wallet.getState().balance, '68750000000000.00');
  assert.equal(s.prepareFortuneWheelSpin('premium').ok, false);
  assert.equal(s.freeRemaining(), 3);
});

test('six-slot hunts, live sessions and history retain their original assignment', () => {
  const day = 20000;
  const daily = model.generate(day, false, 6);
  daily.items[0].progress = 1;
  const legacy = {
    day,
    slotId: model.featured('sprint', day, 6),
    mode: 'sprint',
    remaining: 10,
    bank: 20000,
    best: 0,
    id: 'legacy',
  };
  assert.notEqual(legacy.slotId, model.featured('sprint', day));
  assert.deepEqual(model.currentHunts({ daily }, day).daily, daily);
  const restored = model.restoreChallenges({
    tournamentState: { tournamentSession: legacy },
    tournamentHistory: [{ ...legacy, ended: 1, claimed: false }],
  });
  assert.equal(restored.tournamentState.tournamentSession.id, legacy.id);
  assert.equal(restored.tournamentHistory[0].id, legacy.id);
});

test('RIP City debits the advertised stake once, records wins and redeems each voucher once', () => {
  const round = createRound('rip-city');
  const bet = 20;
  const balance = wallet.getState().balance;
  assert.equal(rip.placeBet(round, 'three', bet, false), true);
  assert.equal(wallet.getState().balance, balance - 50 * bet);
  const boards = [...rip.resolveRound(round, 'three', bet, new SeededPRNG(3))];
  round.finish(bet);
  assert.equal(wallet.getState().balance, balance - 50 * bet + boards.at(-1).next.paid);
  assert.ok(store.getState().totalXp > 0);
  assert.equal(store.getState().records.perSlot['rip-city'].spins, 1);
  const wager = wallet.getState().totalWagered;
  store.setState({ bonusVouchers: 1, superVouchers: 1 });
  for (const mode of ['ross', 'maxx']) {
    const before = wallet.getState().totalWon;
    assert.ok(rip.placeBet(round, mode, bet, true));
    const results = [...rip.resolveRound(round, mode, bet, new SeededPRNG(mode))];
    round.finish(bet);
    assert.equal(results[0].next.bonus, mode);
    assert.ok(results.length >= 11);
    assert.equal(wallet.getState().totalWon, before + results.at(-1).next.paid);
    assert.equal(rip.placeBet(round, mode, bet, true), false);
    assert.equal(wallet.getState().totalWagered, wager);
  }
  assert.ok(store.getState().records.topWins.some((entry) => entry.gameId === 'rip-city'));
});

test('RIP City tournament replays the saved bonus board without using the wallet or vouchers', (t) => {
  let day = today;
  while (model.featured('sprint', day) !== 'rip-city') day--;
  t.mock.timers.enable({ apis: ['Date'], now: day * 86400000 });
  const { slotId, id } = actions.start('sprint');
  const before = wallet.getState();
  store.setState({ bonusVouchers: 1 });
  let round = createRound(slotId, id);
  assert.equal(rip.placeBet(round, 'ross', 1000, true), false);
  assert.equal(rip.placeBet(round, 'hunt', 1000, false), false);
  assert.ok(rip.placeBet(round, 'base', 1000, false));
  // Force only the fixture's initial scatter count, then use the real replay path.
  const stream = rip.resolveRound(round, 'ross', 1000, new SeededPRNG('checkpoint'));
  const entry = stream.next().value;
  stream.next();
  const saved = stream.next().value;
  store.persist.rehydrate();
  round = createRound(slotId, id);
  assert.ok(round.recovery);
  const resumed = [...rip.resolveRound(round, 'base', 1000, new SeededPRNG('resume'))];
  assert.deepEqual(resumed[0], entry);
  assert.deepEqual(resumed[1], saved);
  round.finish(1000);
  const session = store.getState().tournamentState.tournamentSession;
  assert.equal(session.remaining, 24);
  assert.equal(session.bank, 24000 + resumed.at(-1).next.paid);
  assert.equal(store.getState().bonusVouchers, 1);
  assert.equal(store.getState().totalXp, 0);
  assert.equal(wallet.getState(), before);
});

// Literal snapshot of the seven-slot catalog in model.ts before CHALLENGE_SLOTS.
// Backward-compatibility reference: never edit these copies to make a test pass.
const OLD_SLOTS = [
  'sweet-bonanza-2500',
  'sugar-rush-1000',
  '5-lions-megaways',
  'le-bandit',
  'zeus-vs-hades',
  'power-of-merlin-megaways',
  'rip-city',
];
const oldFeatured = (ids, mode, day, count) =>
  ids[(mode === 'high' ? model.weekUTC(day) : day + (mode === 'multi' ? 3 : 0)) % count];
function oldRules(weekly) {
  const cells = weekly ? 32 : 8;
  const golden = weekly ? 3 : 1;
  const bonus = ['triggeredBonus', 1, 'Ativa as Free Spins'];
  const tumbles = ['tumbles', 3, 'Faz 3 cascatas seguidas'];
  const win = (x) => ['multiplier', x, 'Ganha ' + x + '× numa rodada'];
  return [
    [tumbles, ['bombsWithWin', 2, 'Ganha com 2 bombas no mesmo ecrã'], win(25)],
    [['maxCellMult', cells, 'Cria uma célula de ' + cells + '×'], tumbles, bonus],
    [['wildMult', 5, 'Ganha com Wild de 5× ou mais'], win(20), bonus],
    [
      ['goldenSquaresTriggered', golden, 'Ativa os Quadrados de Ouro ' + golden + '×'],
      ['rainbowTriggered', 1, 'Ativa o Arco-Íris'],
      win(30),
    ],
    [
      ['expandingWild', 1, 'Apanha um Expanding Wild'],
      ['expandingWildMult', 10, 'Apanha um Expanding Wild de 10×'],
      win(25),
    ],
    [
      weekly
        ? ['lightningBoltRetrigger', 1, 'Volta a disparar o raio numa cascata']
        : ['lightningBoltTriggered', 1, 'Dispara o raio no rolo superior'],
      ['gambleWheelWon', 1, 'Ganha uma volta na Roda de Gamble'],
      ['maxFreeSpinMult', 5, 'Atinge 5× nas Free Spins'],
    ],
    [
      ['expandingWild', 1, 'Expande um Wild Cat'],
      ['expandingWildMult', 2, 'Absorve um WILD com o Wild Cat'],
      bonus,
    ],
  ];
}
function oldGenerate(period, weekly, count, ids = OLD_SLOTS, rules = oldRules(weekly)) {
  const items = [0, 1, 2].map((i) => {
    const n = (period + i * 2) % count;
    const [metric, target, label] = rules[n][(Math.floor(period / count) + i) % 3];
    return { slotId: ids[n], metric, target, label, progress: 0, claimed: false };
  });
  return { period, items, claimed: false };
}
function oldMatches(o, slotId) {
  if (!o || !Number.isFinite(o.totalWin) || o.totalWin < 0) return false;
  if ('newExpandingWilds' in o && 'next' in o) {
    return (
      slotId === 'rip-city' &&
      Array.isArray(o.grid) &&
      o.grid.length === 25 &&
      Array.isArray(o.lines) &&
      Array.isArray(o.newExpandingWilds) &&
      Number.isSafeInteger(o.next?.remaining) &&
      o.next.remaining >= 0 &&
      Number.isFinite(o.next.paid)
    );
  }
  if ('rawGrid' in o) return slotId === 'zeus-vs-hades' && Array.isArray(o.newExpandingWilds);
  if (!Array.isArray(o.cascades)) return false;
  switch (slotId) {
    case 'sweet-bonanza-2500':
      return 'bombs' in o && Array.isArray(o.bombs) && !!o.scatterResult;
    case 'sugar-rush-1000':
      return 'finalSpots' in o && !!o.scatterResult;
    case '5-lions-megaways':
      return 'maxWildMultiplierInSpin' in o && !!o.scatterResult;
    case 'le-bandit':
      return 'goldenFeature' in o;
    case 'power-of-merlin-megaways':
      return 'scatterSummary' in o && !!o.scatterSummary;
    default:
      return false;
  }
}
// Fixed reference day (2026-01-01 UTC), so these tests never depend on the clock.
const refDay = model.dayUTC(Date.UTC(2026, 0, 1));
const around = (center, before, after) =>
  Array.from({ length: before + after + 1 }, (_, i) => center - before + i);
// Current catalog = literal seven-slot snapshot plus anything appended after it.
const currentIds = () => [...OLD_SLOTS, ...model.slots.slice(OLD_SLOTS.length)];
const currentRules = (weekly) => [
  ...oldRules(weekly),
  ...registry.CHALLENGE_SLOTS.slice(OLD_SLOTS.length).map((e) => e.rules(weekly)),
];

test('challenge catalog keeps the seven IDs and the UTC rotation', () => {
  assert.deepEqual(model.slots.slice(0, 7), OLD_SLOTS);
  assert.deepEqual(registry.CHALLENGE_SLOTS.map((e) => e.id), model.slots);
  const ids = currentIds();
  for (const mode of model.modes)
    for (const day of around(refDay, 200, 199)) {
      assert.equal(model.featured(mode, day, 7), oldFeatured(OLD_SLOTS, mode, day, 7));
      assert.equal(model.featured(mode, day, 6), oldFeatured(OLD_SLOTS, mode, day, 6));
      assert.equal(model.featured(mode, day), oldFeatured(ids, mode, day, ids.length));
      assert.equal(model.featured(mode, day), model.featured(mode, day, model.slots.length));
    }
});

test('hunt generation matches the original rules table for 7 and 6 slots', () => {
  const periods = new Set([
    ...around(30, 30, 29),
    ...around(refDay, 30, 30),
    ...around(model.weekUTC(refDay), 30, 30),
  ]);
  assert.ok(periods.size >= 180);
  const ids = currentIds();
  for (const weekly of [false, true]) {
    const rules = currentRules(weekly);
    for (const period of periods) {
      assert.deepEqual(model.generate(period, weekly, 7), oldGenerate(period, weekly, 7));
      assert.deepEqual(model.generate(period, weekly, 6), oldGenerate(period, weekly, 6));
      assert.deepEqual(
        model.generate(period, weekly),
        oldGenerate(period, weekly, ids.length, ids, rules)
      );
    }
  }
});

test('six- and seven-slot sessions, history and hunts restore in every mode', () => {
  for (const mode of model.modes)
    for (const day of around(refDay, 14, 13)) {
      const eras = [7, 6].map((n) => oldFeatured(OLD_SLOTS, mode, day, n));
      for (const [i, slotId] of eras.entries()) {
        const session = {
          id: mode + day + 'era' + i,
          mode,
          day,
          slotId,
          remaining: 1,
          bank: model.formats[mode].bet,
          best: 0,
        };
        const restored = model.restoreChallenges({
          tournamentState: { tournamentSession: session },
          tournamentHistory: [{ ...session, ended: 1, claimed: false }],
        });
        assert.equal(restored.tournamentState.tournamentSession?.id, session.id);
        assert.equal(restored.tournamentState.tournamentSession.slotId, slotId);
        assert.equal(restored.tournamentHistory.length, 1);
        assert.equal(restored.tournamentHistory[0].id, session.id);
      }
      const validForDay = registry.CATALOG_SIZES.map((n) => model.featured(mode, day, n));
      const wrong = OLD_SLOTS.find((id) => !validForDay.includes(id));
      const bank = model.formats[mode].bet;
      const session = { id: 'wrong', mode, day, slotId: wrong, remaining: 1, bank, best: 0 };
      const rejected = model.restoreChallenges({
        tournamentState: { tournamentSession: session },
        tournamentHistory: [{ ...session, ended: 1, claimed: false }],
      });
      assert.equal(rejected.tournamentState.tournamentSession, null);
      assert.deepEqual(rejected.tournamentHistory, []);
    }
  for (const day of around(refDay, 30, 30))
    for (const key of model.periods)
      for (const n of [7, 6]) {
        const weekly = key === 'weekly';
        const saved = oldGenerate(weekly ? model.weekUTC(day) : day, weekly, n);
        saved.items[0].progress = 1;
        assert.deepEqual(model.currentHunts({ [key]: saved }, day)[key], saved);
      }
});

test('pending outcome validation matches the original per-slot checks', () => {
  const own = {
    'sweet-bonanza-2500': { totalWin: 0, cascades: [], bombs: [], scatterResult: {} },
    'sugar-rush-1000': { totalWin: 0, cascades: [], finalSpots: [], scatterResult: {} },
    '5-lions-megaways': {
      totalWin: 0,
      cascades: [],
      maxWildMultiplierInSpin: 1,
      scatterResult: {},
    },
    'le-bandit': { totalWin: 0, cascades: [], goldenFeature: null },
    'zeus-vs-hades': { totalWin: 0, rawGrid: [], newExpandingWilds: [] },
    'power-of-merlin-megaways': { totalWin: 0, cascades: [], scatterSummary: {} },
    'rip-city': {
      totalWin: 0,
      grid: Array(25).fill(0),
      lines: [],
      newExpandingWilds: [],
      next: { remaining: 0, paid: 0 },
    },
  };
  const lines = own['rip-city'];
  const fixtures = [
    ...Object.values(own),
    { totalWin: 0, cascades: [], bombs: [] },
    { totalWin: 0, bombs: [], scatterResult: {} },
    { ...own['sweet-bonanza-2500'], totalWin: -1 },
    { ...own['sweet-bonanza-2500'], totalWin: null },
    { totalWin: 0, rawGrid: [], cascades: [], bombs: [], scatterResult: {} },
    { ...lines, rawGrid: [] },
    { ...lines, grid: Array(24).fill(0) },
    { ...lines, next: { remaining: -1, paid: 0 } },
    { totalWin: 0, rawGrid: [] },
    { totalWin: 0, cascades: [], bombs: [], finalSpots: [], scatterResult: {} },
    { totalWin: 0, cascades: [], newExpandingWilds: [], goldenFeature: null },
  ];
  const accepted = (slotId, pending) => {
    let day = 20000;
    while (oldFeatured(OLD_SLOTS, 'sprint', day, 7) !== slotId) day++;
    const session = { id: 'p-' + slotId, mode: 'sprint', day, slotId, remaining: 1, bank: 1000 };
    const restored = model.restoreChallenges({
      tournamentState: { tournamentSession: { ...session, best: 0, pending } },
    });
    return restored.tournamentState.tournamentSession?.id === session.id;
  };
  for (const slotId of OLD_SLOTS) {
    let hits = 0;
    for (const o of fixtures) {
      const expected = oldMatches(o, slotId);
      hits += Number(expected);
      assert.equal(accepted(slotId, { base: o }), expected, slotId + ' ' + JSON.stringify(o));
      const free = { before: {}, result: o, events: {}, win: 0 };
      assert.equal(accepted(slotId, { base: own[slotId], free }), expected);
    }
    assert.ok(hits > 0, slotId);
    // Each registry entry takes its own minimal fixture and rejects every other slot's one.
    const entry = registry.CHALLENGE_SLOTS.find((e) => e.id === slotId);
    for (const [id, o] of Object.entries(own)) {
      assert.equal(entry.pending(o), id === slotId, slotId + ' pending ' + id);
      assert.equal(registry.outcomeShape(o) === entry.shape && entry.pending(o), id === slotId);
    }
  }
});

test('an eighth registered slot keeps six- and seven-slot data valid', () => {
  assert.deepEqual(registry.catalogSizes(6), [6]);
  assert.deepEqual(registry.catalogSizes(7), [7, 6]);
  assert.deepEqual(registry.catalogSizes(8), [8, 7, 6]);
  assert.deepEqual(registry.CATALOG_SIZES, registry.catalogSizes(model.slots.length));
  assert.ok(registry.CATALOG_SIZES.includes(7) && registry.CATALOG_SIZES.includes(6));
  assert.equal(new Set(model.slots).size, model.slots.length);
  for (const entry of registry.CHALLENGE_SLOTS) {
    const game = CASINO_GAMES.find((g) => g.id === entry.id);
    assert.equal(game?.status, 'playable', entry.id);
    for (const weekly of [false, true])
      assert.equal(new Set(entry.rules(weekly).map(([metric]) => metric)).size, 3, entry.id);
  }
  const seven = model.slots.slice(0, 7);
  for (const weekly of [false, true])
    for (const period of around(refDay, 30, 30))
      for (const h of model.generate(period, weekly, 7).items) assert.ok(seven.includes(h.slotId));
  // Pure model of an eighth appended ID: the registry itself is never mutated.
  const extended = [...OLD_SLOTS, 'eighth-test-slot'];
  for (const mode of model.modes) {
    let changed = 0;
    for (const day of around(refDay, 200, 199)) {
      const index = mode === 'high' ? model.weekUTC(day) : day + (mode === 'multi' ? 3 : 0);
      const at7 = model.featured(mode, day, 7);
      const at6 = model.featured(mode, day, 6);
      assert.ok(seven.includes(at7));
      // valid() accepts a slotId featured for any size in catalogSizes(total).
      for (const saved of [at7, at6]) {
        const sizes = registry.catalogSizes(8);
        assert.ok(sizes.some((n) => oldFeatured(extended, mode, day, n) === saved));
      }
      const at8 = oldFeatured(extended, mode, day, 8);
      assert.equal(at8 !== at7, index % 8 !== index % 7, mode + ' ' + day);
      assert.equal(at8 === 'eighth-test-slot', index % 8 === 7);
      changed += Number(at8 !== at7);
    }
    assert.ok(changed > 0 && changed < 400, mode);
  }
});

test('slot music map keeps the seven tracks, adds hand-of-anubis, and has no fallback track', async () => {
  // Literal copy of the old LobbyView.handleLaunch chain (its 'sweet-bonanza' fallback was
  // only reachable by sweet-bonanza-2500, since non-playable games return earlier).
  const OLD_BGM = {
    'sweet-bonanza-2500': 'sweet-bonanza',
    'sugar-rush-1000': 'sugar-rush',
    '5-lions-megaways': 'five-lions',
    'le-bandit': 'le-bandit',
    'rip-city': 'le-bandit',
    'zeus-vs-hades': 'zeus-olympus',
    'power-of-merlin-megaways': 'merlin',
  };
  assert.deepEqual({ ...SLOT_BGM }, { ...OLD_BGM, 'hand-of-anubis': 'zeus-hades', 'ferrao-canyon': 'le-bandit', 'ferrao-forge': 'merlin', 'sticky-diamonds': 'merlin' });
  assert.ok(Object.isFrozen(SLOT_BGM));
  for (const [id, track] of Object.entries(OLD_BGM)) assert.equal(bgmTrackForGame(id), track, id);
  assert.equal(bgmTrackForGame('hand-of-anubis'), 'zeus-hades');
  for (const id of ['candy-bomb-blitz', 'nova-slot', '', 'constructor', '__proto__', 'toString'])
    assert.equal(bgmTrackForGame(id), null, JSON.stringify(id));
  for (const game of CASINO_GAMES.filter((g) => g.status === 'playable')) {
    if (game.id === 'ferrao-minas' || game.id === 'ferrao-hilo') assert.equal(bgmTrackForGame(game.id), null); // Apenas efeitos Web Audio.
    else assert.notEqual(bgmTrackForGame(game.id), null, game.id);
  }
  for (const id of Object.keys(SLOT_BGM)) assert.ok(CASINO_GAMES.some((g) => g.id === id), id);
  // audioManager.ts creates Howler and imports .wav files on load, so the BgmTrackId union is
  // read from its source text instead of importing it in Node.
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/core/audio/audioManager.ts', import.meta.url), 'utf8');
  const union = source.match(/export type BgmTrackId =([^;]+);/)?.[1] ?? '';
  const tracks = [...union.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(tracks, [
    'sweet-bonanza', 'sugar-rush', 'sugar-rush-fs', 'five-lions', 'five-lions-fs',
    'le-bandit', 'le-bandit-fs', 'zeus-olympus', 'zeus-olympus-fs', 'zeus-hades',
    'zeus-hades-fs', 'merlin', 'merlin-fs',
  ]);
  for (const track of Object.values(SLOT_BGM)) assert.ok(tracks.includes(track), track);
});

test('Hand of Anubis debits stake once, settles wins, and redeems normal/super vouchers once', () => {
  const round = createRound('hand-of-anubis');
  const bet = 20;
  const startBal = wallet.getState().balance;
  assert.equal(anubis.placeBet(round, 'base', bet, false), true);
  assert.equal(wallet.getState().balance, startBal - bet);
  const res = anubis.prepareAndSettleRound(round, 'base', bet, 'hoa-chal-base-1');
  assert.equal(
    wallet.getState().balance,
    Math.round((startBal - bet + res.totalPaid) * 100) / 100,
  );
  assert.ok(store.getState().totalXp > 0);
  assert.equal(store.getState().records.perSlot['hand-of-anubis'].spins, 1);

  // Vouchers: normal -> Underworld (129x), super -> Judgment (200x), zero debit
  const wagerBefore = wallet.getState().totalWagered;
  store.setState({ bonusVouchers: 1, superVouchers: 1 });
  for (const mode of ['underworld', 'judgment']) {
    const wonBefore = wallet.getState().totalWon;
    assert.equal(anubis.placeBet(round, mode, bet, true), true);
    const bought = anubis.prepareAndSettleRound(round, mode, bet, `hoa-voucher-${mode}`);
    assert.equal(bought.full.bonus?.kind, `${mode}_session`);
    assert.equal(
      wallet.getState().totalWon,
      Math.round((wonBefore + bought.totalPaid) * 100) / 100,
    );
    assert.equal(anubis.placeBet(round, mode, bet, true), false, 'voucher só pode ser gasto uma vez');
    assert.equal(wallet.getState().totalWagered, wagerBefore);
  }
});

test('Hand of Anubis tournament persists compact payload and replays via resolveRound without touching wallet', (t) => {
  let day = today;
  while (model.featured('sprint', day) !== 'hand-of-anubis') day--;
  t.mock.timers.enable({ apis: ['Date'], now: day * 86400000 });
  const { slotId, id } = actions.start('sprint');
  assert.equal(slotId, 'hand-of-anubis');

  const priorWallet = wallet.getState();
  store.setState({ bonusVouchers: 1, superVouchers: 1 });
  let round = createRound(slotId, id);
  assert.equal(anubis.placeBet(round, 'underworld', 1000, true), false);
  assert.equal(anubis.placeBet(round, 'judgment', 1000, false), false);
  assert.equal(anubis.placeBet(round, 'base', 1000, false), true);

  const first = anubis.prepareAndSettleRound(round, 'base', 1000, 'hoa-tourney-compact-1');
  const savedPending = store.getState().tournamentState.tournamentSession?.pending?.base;
  assert.ok(savedPending && 'anubisSeed' in savedPending);
  assert.ok(JSON.stringify(savedPending).length < 250, 'payload de torneio compacto');

  // Re-hydrate from localStorage and verify exact reconstruction without redrawing
  store.persist.rehydrate();
  round = createRound(slotId, id);
  assert.ok(round.recovery);
  const replayed = anubis.prepareAndSettleRound(round, 'base', 1000, 'must-not-redraw');
  assert.deepStrictEqual(replayed.full, first.full);
  round.finish(1000);

  const sess = store.getState().tournamentState.tournamentSession;
  assert.equal(sess.remaining, 24);
  assert.equal(sess.bank, Math.round((24000 + first.totalPaid) * 100) / 100);
  assert.equal(store.getState().bonusVouchers, 1);
  assert.equal(store.getState().superVouchers, 1);
  assert.equal(store.getState().totalXp, 0);
  assert.equal(wallet.getState(), priorWallet);
});

test('XP curve does not skip 2 levels on a single 100x bonus buy at Level 1 and grantXp merges consecutive suppressed level-ups', () => {
  // 1) A single max-bet 100x bonus buy at Level 1 (100,000 coins) advances at most 1 level
  store.setState({
    level: 1,
    xp: 0,
    totalXp: 0,
    pendingLevelUp: null,
    activeBoosters: { xp_2x: null, xp_3x: null, xp_5x: null, coins_50: null, rakeback_2pct: null },
  });
  const buyXp = vip.xpFromSpinBet(100_000, { isBonusBuy: true });
  grantXp(buyXp, 100_000);
  assert.equal(store.getState().level, 2, 'Compra 100× em Nível 1 deve subir apenas 1 nível');
  assert.equal(store.getState().totalXp, buyXp, 'XP não pode ser creditado em duplicado');

  // 2) Two consecutive level-ups while LevelUpModal is suppressed merge rewards, previousLevel, and unlocks
  store.setState({
    level: 4,
    xp: 0,
    totalXp: vip.cumulativeXpForLevel(4),
    pendingLevelUp: null,
  });
  const req4 = vip.xpRequiredForLevel(4);
  const req5 = vip.xpRequiredForLevel(5);
  grantXp(req4, 0); // Level 4 -> 5 (unlocks maxBet 1,000 -> 2,500)
  const firstPending = store.getState().pendingLevelUp;
  assert.equal(store.getState().level, 5);
  assert.equal(firstPending?.previousLevel, 4);
  assert.equal(firstPending?.newLevel, 5);
  assert.equal(firstPending?.levelsGained, 1);
  assert.equal(firstPending?.maxBetUnlocked, true);

  // Second level-up before modal is dismissed (Level 5 -> 6) must NOT overwrite Level 5 rewards or maxBet unlock
  grantXp(req5, 0);
  const mergedPending = store.getState().pendingLevelUp;
  assert.equal(store.getState().level, 6);
  assert.equal(mergedPending?.previousLevel, 4);
  assert.equal(mergedPending?.newLevel, 6);
  assert.equal(mergedPending?.levelsGained, 2);
  assert.ok(mergedPending.coinsAwarded > firstPending.coinsAwarded);
  assert.ok(mergedPending.diamondsAwarded > firstPending.diamondsAwarded);
  assert.equal(mergedPending?.previousMaxBet, 1000);
  assert.equal(mergedPending?.newMaxBet, 2500);
  assert.equal(mergedPending?.maxBetUnlocked, true);
  assert.ok((mergedPending?.boostersAwarded?.length ?? 0) >= 2);
});



for (const level of [1,25,50,100,200,250]) {
  test('aviso diário e recarga coincidem com a carteira · nível ' + level, async () => {
    const { DAILY_STREAK_REWARDS } = await load('core/progression/missionsConfig');
    const { walletService } = await load('core/wallet/walletService');
    const totalXp = vip.cumulativeXpForLevel(level);
    const factor = vip.getVipTierForXp(totalXp, level).rewardMultiplier;
    const yesterday = getTodayKey(new Date(Date.now()-86400000));
    let last = 0;
    for (const [i, base] of DAILY_STREAK_REWARDS.entries()) {
      store.setState({ level, totalXp, streakDay: i, lastDailyClaimDate: yesterday });
      const state = store.getState();
      const { coins } = vip.dailyStreakReward(i, state);
      if (level < 50) assert.equal(coins, Math.round(base.coins * factor));
      else assert.ok(coins > last && coins >= vip.maxBetForLevel(level));
      last = coins;
      const before = wallet.getState().balance;
      assert.equal(state.claimDailyStreak().coins, coins);
      assert.equal(cents(wallet.getState().balance), cents(before) + cents(coins));
      assert.equal(store.getState().claimDailyStreak().ok, false);
    }
    const status = walletService.getRefillStatus();
    const expected = vip.refillReward(status, level, factor, 1);
    assert.equal(store.getState().claimTimedRefill().coinsAwarded, expected);
    assert.equal(store.getState().claimTimedRefill().ok, false);
    assert.equal(vip.refillReward({baseAmount:1000,isEmergency:true}, level, factor, 1), 1000*factor);
  });
}

test('subidas seguidas agregam valores e o aviso dispensado não volta', () => {
  grantXp(vip.xpRequiredForLevel(1));
  const first = store.getState().pendingLevelUp;
  grantXp(vip.xpRequiredForLevel(2));
  const merged = store.getState().pendingLevelUp;
  assert.deepEqual([merged.previousLevel, merged.newLevel, merged.levelsGained], [1,3,2]);
  assert.ok(merged.coinsAwarded > first.coinsAwarded);
  store.getState().dismissLevelUp();
  grantXp(1);
  assert.equal(store.getState().pendingLevelUp, null);
});
