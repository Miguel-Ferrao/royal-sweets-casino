// node --test scripts/battles.test.mjs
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
const { useWalletStore: wallet } = await load('core/wallet/walletStore');
const { useProgressionStore: store, grantXp } = await load('core/progression/progressionStore');
const { games, purchases, runPurchase, coins } = await load('core/battles/engines');
const { startBattle, settleBattle, bets } = await load('core/battles/actions');
const { rank, restoreLedger, emptyLedger } = await load('core/battles/model');
const { createRound } = await load('core/challenges/useSlotRound');
const duel = { slot: 'hand-of-anubis', option: 'underworld', size: 2, bet: 2 };
beforeEach(() => {
  memory.clear();
  wallet.setState(wallet.getInitialState(), true);
  store.setState(store.getInitialState(), true);
});

for (const game of games) {
  test(game.id + ' · compras reais e independentes nos quatro lugares', t => {
    let entropy = 0;
    t.mock.method(crypto, 'getRandomValues', buf => buf.fill(++entropy));
    wallet.setState({ balance: 1000000 });
    for (const p of purchases[game.id]) {
      const config = { ...duel, slot: game.id, size: 4, option: p.id };
      const firstSeed = entropy + 2;
      const { battle, playback } = startBattle(config);
      assert.equal(battle.cost, coins(config.bet * p.price));
      assert.deepEqual(battle.scores.map(s => s.seat).sort(), [0, 1, 2, 3]);
      for (const { seat, total, detail } of battle.scores) {
        const seed = Array(4).fill(firstSeed + seat).join('-') + '/' + seat;
        const expected = runPurchase(config, seed);
        const { base, free } = expected.playback;
        assert.equal(total, expected.total);
        assert.equal(detail, expected.detail);
        assert.ok(detail && total >= 0 && total <= game.maxWinMultiplier * config.bet);
        if (game.id === duel.slot) {
          assert.equal(base.buy, p.id);
          assert.equal(base.anubisSeed, seed);
        } else if (game.id === 'ferrao-forge') {
          assert.equal(base.seed, seed);
          assert.ok(base.buyBonus && base.freeSpins.spinsPlayed >= 10);
        } else assert.ok(free.length > 0);
        assert.equal(total, Math.min(game.maxWinMultiplier * config.bet,
          coins(free.reduce((sum, o) => sum + o.totalWin, base.totalWin))));
        if (seat === 0) assert.deepEqual(playback.free.map(o => o.totalWin), free.map(o => o.totalWin));
      }
      assert.ok(settleBattle(battle.id));
    }
  });
}

test('nenhuma das compras depende de Math.random para resolver os prémios', t => {
  t.mock.method(Math, 'random', () => assert.fail('fonte aleatória fora do PRNG da sessão'));
  for (const game of games) {
    for (const p of purchases[game.id]) {
      const config = { ...duel, slot: game.id, option: p.id };
      assert.ok(runPurchase(config, 'seed-audit').total >= 0);
    }
  }
});

function podium(...totals) {
  const result = rank(totals.map((total, seat) => ({ total, seat, detail: '' })));
  assert.equal(result.standings.reduce((n, s) => n + Math.round(100*s.prize), 0), Math.round(result.pot*100));
  return result.standings.map(s => [s.seat, s.place, s.prize]);
}

test('100%, 75/25, empates nos dois lugares e cêntimos indivisíveis', () => {
  assert.deepEqual(podium(1, 9), [[1,1,10],[0,2,0]]);
  assert.deepEqual(podium(1.21, 1.21), [[0,1,1.21],[1,1,1.21]]);
  assert.deepEqual(podium(10,40,30,20), [[1,1,75],[2,2,25],[3,3,0],[0,4,0]]);
  assert.deepEqual(podium(40,40,20,0), [[0,1,50],[1,1,50],[2,3,0],[3,4,0]]);
  assert.deepEqual(podium(50,20,20,10), [[0,1,75],[1,2,12.5],[2,2,12.5],[3,4,0]]);
  assert.deepEqual(podium(2,2,2,2).map(s => s[2]), [2,2,2,2]);
  assert.deepEqual(podium(0.04,0.01,0.01,0.01).map(s => s[2]), [0.05,0.01,0.01,0]);
  assert.deepEqual(podium(0,0).map(s => s[2]), [0,0]);
});

test('entrada inválida ou sem saldo não movimenta a carteira', () => {
  for (const patch of [{size:3},{bet:0},{bet:bets(duel.slot, 1).at(-1)+1},{slot:'?'},{option:'?'}]) {
    assert.equal(startBattle({ ...duel, ...patch }), null);
  }
  wallet.setState({balance:257.99});
  assert.equal(startBattle(duel),null);
  assert.deepEqual(wallet.getState().history,[]);
  assert.equal(wallet.getState().balance,257.99);
});

test('reprodução na slot não compra, não credita e não sorteia de novo', async () => {
  const settings = {...duel,slot:'5-lions-megaways',option:purchases['5-lions-megaways'][0].id};
  const match = startBattle(settings);
  const initial = wallet.getState();
  let finishes = 0;
  const amounts = [];
  const round = createRound(settings.slot, undefined, {...match, progress:n=>amounts.push(n),finish:()=>finishes++});
  assert.ok(round.debitBet({ amount:2 }).ok);
  assert.ok(!round.debitBet({amount:2,isBonusBuy:true}).ok);
  assert.equal(round.base(assert.fail),match.playback.base);
  assert.equal(await round.choice(assert.fail),match.playback.choice);
  assert.equal(await round.wheel(12,assert.fail),12);
  for (const board of match.playback.free) {
    assert.equal(round.free({},assert.fail),board);
    round.creditWin({amount:board.totalWin});
  }
  assert.equal(round.hasBoard,false);
  assert.equal(amounts.length,match.playback.free.length);
  round.finish(2);
  round.finish(2);
  assert.equal(finishes,1);
  assert.equal(wallet.getState(),initial);
  assert.equal(store.getState().totalXp,0);
});

test('duplo clique, reload antes e após o prémio, XP e histórico únicos', async t => {
  let nonce=0;
  t.mock.method(crypto,'getRandomValues',buf=>buf.fill(++nonce));
  const classic = store.getState().tournamentHistory;
  wallet.setState({balance:258});
  const { battle } = startBattle(duel);
  assert.equal(wallet.getState().balance,0);
  assert.equal(startBattle(duel),null);
  assert.equal(settleBattle('outra'),null);
  await wallet.persist.rehydrate();
  const {player,pot} = rank(battle.scores);
  assert.ok(player.prize > 0);
  assert.deepEqual(settleBattle(battle.id),battle);
  await wallet.persist.rehydrate();
  await store.persist.rehydrate();
  assert.equal(settleBattle(battle.id),null);
  const {balance,battles,history} = wallet.getState();
  assert.equal(balance,player.prize);
  assert.equal(battles.played,1);
  assert.equal(battles.bestPot,player.place===1 ? pot : 0);
  assert.deepEqual(battles.recent,[battle]);
  assert.equal(history.length, player.prize ? 2 : 1);
  assert.equal(store.getState().totalXp,battle.xp);
  assert.deepEqual(store.getState().tournamentHistory,classic);
  assert.equal(restoreLedger({...battles,active:battle}).active,null);
  assert.deepEqual(restoreLedger(undefined),emptyLedger());
});

test('interrupção entre a subida de nível e a liquidação não duplica XP nem recompensa', async () => {
  store.setState({xp:599,totalXp:599});
  const {battle} = startBattle(duel);
  const {player} = rank(battle.scores);
  grantXp(battle.xp,0,battle.time,battle.id);
  assert.equal(store.getState().level,2);
  assert.equal(wallet.getState().battles.levelRewardId,battle.id);
  const before = wallet.getState().balance;
  await wallet.persist.rehydrate();
  await store.persist.rehydrate();
  settleBattle(battle.id);
  assert.equal(store.getState().totalXp,599+battle.xp);
  assert.equal(wallet.getState().balance,coins(before + player.prize));
  assert.equal(wallet.getState().history.filter(t=>t.type==='level_up').length,1);
});
test('cloud mantém a batalha ativa, o recibo de XP e o histórico sem enviar o pote ao ranking da slot', async (t) => {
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
  const { battle } = startBattle(duel);
  await cloudSync.syncNow();
  assert.deepEqual(player.state.wallet.battles.active,battle);
  assert.equal(player.coins,1234-battle.cost);
  await cloudSync.logout();
  wallet.setState(wallet.getInitialState(),true);
  await login();
  assert.deepEqual(wallet.getState().battles.active,battle);
  settleBattle(battle.id);
  await cloudSync.syncNow();
  assert.equal(player.state.progression.battleXpId,battle.id);
  assert.equal(player.state.wallet.battles.active,null);
  assert.deepEqual(player.state.wallet.battles.recent,[battle]);
  assert.equal(player.coins,coins(1234-battle.cost+rank(battle.scores).player.prize));
  assert.deepEqual(player.wins,[]);
  await cloudSync.logout();
});
