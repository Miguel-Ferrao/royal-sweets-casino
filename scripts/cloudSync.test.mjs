import { add } from '../src/core/money.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

const token = 'a'.repeat(64);
const user = { id: 8, username: 'Teste', email: 'teste@example.invalid' };
const base = 'royal-sweets-cloud-';
const tick = () => new Promise(resolve => setImmediate(resolve));

function player(level, updated_at = 1, totalSpins = 0) {
  return {
    level, xp: 0, updated_at, coins: 123, diamonds: 3, vip_tier: 'bronze',
    state: { progression: { totalXp: 0 }, wallet: { totalSpins, totalWagered: 2 * totalSpins } },
  };
}

async function setup(t, dirty = false) {
  const vite = await createServer({
    configFile: false, optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const memory = new Map([
    [base + 'token', token],
    [base + 'meta-eur', JSON.stringify({ user, baseUpdatedAt: 1, dirty })],
  ]);
  const timers = new Map();
  let id = 0;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  } });
  globalThis.window = Object.assign(new EventTarget(), {
    localStorage,
    setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id; },
    clearTimeout: key => timers.delete(key),
    setInterval: () => 1,
  });
  const load = path => vite.ssrLoadModule('/src/core/' + path + '.ts');
  const { cloudSync } = await load('api/cloudSyncService');
  const { useProgressionStore: xp } = await load('progression/progressionStore');
  const { useWalletStore: wallet } = await load('wallet/walletStore');
  const { useCloudStore: cloud } = await load('api/cloudStore');
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible',
    documentElement: { setAttribute() {}, style: { setProperty() {} }, dataset: {} } });
  t.after(() => { delete globalThis.document; });
  const server = { data: player(1), posts: [], conflicts: 0, isAdmin: false, adminPosts: [] };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('admin/set-balance.php')) {
      const body = JSON.parse(opts.body);
      server.adminPosts.push(body);
      if (!server.isAdmin) {
        return Response.json({ ok: false, error: 'forbidden', message: 'Acesso reservado a administradores.' }, { status: 403 });
      }
      const nextCoins = body.mode === 'add' ? add(server.data.coins, body.amount) : body.amount;
      server.data.coins = nextCoins;
      server.data.updated_at += 10;
      return Response.json({ ok: true, coins: nextCoins, updated_at: server.data.updated_at });
    }
    if (url.endsWith('save.php')) {
      const body = JSON.parse(opts.body);
      server.posts.push({ body, keepalive: opts.keepalive });
      if (server.conflicts-- > 0) {
        return Response.json({ ok: false, error: 'conflict', player: server.data, history: [] }, { status: 409 });
      }
      return Response.json({ ok: true, updated_at: server.data.updated_at + 1 });
    }
    if (server.gate) await server.gate;
    if (server.offline) throw new Error('offline');
    return Response.json({ ok: true, user: { ...user, isAdmin: server.isAdmin }, isAdmin: server.isAdmin, is_fresh: false, player: server.data, updated_at: server.data.updated_at, history: [] });
  });
  const flush = async (ms = 0) => {
    await tick();
    for (const [key, timer] of [...timers]) {
      if (timer.delay > ms || !timers.delete(key)) continue;
      timer.fn();
      await tick();
    }
  };
  return { cloudSync, xp, wallet, cloud, server, flush, memory, load,
    meta: () => JSON.parse(memory.get(base + 'meta-eur')) };
}

test('XP efetivo, nível administrativo, rodadas e volume, nunca saldo ou diamantes', async t => {
  const { load } = await setup(t);
  const { compareProgress, effectiveTotalXp } = await load('api/cloudConflict');
  const { cumulativeXpForLevel } = await load('progression/vipConfig');
  const a = player(202);
  const b = player(185, 2, 500);
  b.coins = 1e9;
  b.diamonds = 1e5;
  assert.ok(compareProgress(a, b) > 0);
  b.level = 202;
  assert.ok(compareProgress(a, b) < 0);
  a.xp = 10;
  assert.equal(effectiveTotalXp(a), cumulativeXpForLevel(202) + 10);
  assert.ok(compareProgress(a, b) > 0);
  a.xp = 0;
  a.state.progression.totalXp = cumulativeXpForLevel(202) + 1;
  assert.ok(compareProgress(a, b) > 0);
  a.state.progression.totalXp = 0;
  a.state.wallet.totalSpins = 500;
  assert.ok(compareProgress(a, b) < 0);
  a.state.wallet.totalWagered = 1000;
  assert.equal(compareProgress(a, b), 0);
});

test('Turbo 202 vs 185: reenvia durante busy com saldo local, recordes e conquistas unidos', async t => {
  const { cloudSync, xp, wallet, server, flush, meta } = await setup(t);
  cloudSync.init();
  await tick();
  cloudSync.setBusy(true);
  xp.setState({ level: 202, xp: 55, achievements: { first: { progress: 10, unlockedAt: 4, claimed: false } } });
  wallet.setState({ balance: 42, vaultBalance: 3, diamonds: 7, totalSpins: 4000, biggestWin: 90 });
  server.data = player(185, 23);
  server.data.state.progression = {
    unlockedThemes: ['obsidian-gold'], bonusVouchers: 500,
    achievements: { first: { progress: 2, unlockedAt: 9, claimed: true } },
    records: { maxSingleBet: 555, perSlot: { demo: { spins: 40 } }, topWins: [{ id: 'win', gameId: 'demo', multiplier: 5, win: 20 }] },
  };
  Object.assign(server.data.state.wallet, { vaultBalance: 100, biggestWin: 2, biggestMultiplier: 21 });
  server.conflicts = 1;
  await cloudSync.syncNow();
  assert.equal(meta().baseUpdatedAt, 23);
  assert.ok(meta().dirty);
  await flush();
  assert.equal(server.posts.length, 2);
  const saved = server.posts[1].body;
  assert.equal(saved.base_updated_at, 23);
  assert.equal(saved.coins, 42);
  assert.equal(saved.diamonds, 7);
  assert.equal(saved.state.wallet.totalSpins, 4000);
  assert.equal(saved.state.wallet.vaultBalance, 3);
  assert.equal(saved.state.wallet.biggestWin, 90);
  assert.equal(saved.state.wallet.biggestMultiplier, 21);
  const p = saved.state.progression;
  assert.ok(p.unlockedThemes.includes('obsidian-gold'));
  assert.equal(p.bonusVouchers, 0);
  assert.equal(p.records.maxSingleBet, 555);
  assert.equal(p.records.perSlot.demo.spins, 40);
  assert.equal(p.records.topWins.length, 1);
  assert.deepEqual(p.achievements.first, { progress: 10, unlockedAt: 4, claimed: true });
  cloudSync.setBusy(false);
  assert.equal(xp.getState().level, 202);
  assert.equal(meta().dirty, false);
});

for (const overtakes of [true, false]) {
  test('409 diferido reavaliado ao parar: ' + (overtakes ? 'ultrapassa' : 'adota com backup'), async t => {
    const { cloudSync, xp, server, flush, memory } = await setup(t);
    cloudSync.init();
    await tick();
    cloudSync.setBusy(true);
    xp.setState({ level: 185 });
    server.data = player(200, 39);
    server.conflicts = 1;
    await cloudSync.syncNow();
    await flush(6000);
    assert.equal(server.posts.length, 1);
    assert.equal(xp.getState().level, 185);
    if (overtakes) xp.setState({ level: 205 });
    cloudSync.setBusy(false);
    await flush();
    if (overtakes) {
      assert.equal(xp.getState().level, 205);
      assert.equal(server.posts.at(-1).body.base_updated_at, 39);
    } else {
      assert.equal(xp.getState().level, 200);
      assert.equal(JSON.parse(memory.get('royal-sweets-local-backup-v1')).snapshot.level, 185);
    }
  });
}

test('dois retries no máximo, com dirty preservado', async t => {
  const { cloudSync, xp, server, flush, meta } = await setup(t);
  cloudSync.init();
  await tick();
  xp.setState({ level: 202 });
  server.conflicts = 200;
  await cloudSync.syncNow();
  for (let i = 0; i < 8; i++) await flush(6000);
  assert.equal(server.posts.length, 3);
  assert.equal(meta().dirty, true);
});

test('arranque offline: zero POST até GET, recupera mesmo sem dirty inicial e com servidor mais recente', async t => {
  const { cloudSync, xp, server, flush } = await setup(t);
  server.offline = true;
  server.data = player(185, 18);
  xp.setState({ level: 202 });
  cloudSync.init();
  await tick();
  xp.setState({ xp: 12 });
  await flush(2000);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(server.posts.length, 0);
  server.offline = false;
  window.dispatchEvent(new Event('online'));
  await flush();
  assert.equal(server.posts[0].body.level, 202);
  assert.equal(server.posts[0].body.base_updated_at, 18);
});

test('poll: protege progresso local mais avançado e aceita promoção administrativa', async t => {
  const { cloudSync, xp, server, flush } = await setup(t);
  xp.setState({ level: 202 });
  server.data = player(202);
  cloudSync.init();
  await flush();
  server.data = player(185, 7);
  window.dispatchEvent(new Event('online'));
  await flush();
  assert.equal(server.posts.at(-1).body.base_updated_at, 7);
  assert.equal(xp.getState().level, 202);
  server.data = player(209, 12);
  window.dispatchEvent(new Event('online'));
  await tick();
  assert.equal(xp.getState().level, 209);
});

test('saída UTF-8: reduz só históricos, preserva a carteira local e volta a enviar o pedido completo', async t => {
  const { cloudSync, wallet, server, meta, memory } = await setup(t);
  cloudSync.init();
  await tick();
  const history = Array.from({ length: 120 }, (_, i) => ({
    type: 'win', timestamp: 200 - i, amount: 10, multiplier: 2, id: 'w' + i, gameId: 'minas', label: 'á💎'.repeat(120),
  }));
  wallet.setState({ history, vaultBalance: 21, totalSpins: 400, balance: 987 });
  window.dispatchEvent(new Event('pagehide'));
  await tick();
  const { body, keepalive } = server.posts[0];
  assert.ok(keepalive && Buffer.byteLength(JSON.stringify(body)) <= 60000);
  assert.equal(body.coins, 987);
  assert.equal(body.state.wallet.vaultBalance, 21);
  assert.equal(body.state.wallet.history[0].id, 'w0');
  assert.ok(body.state.wallet.history.length < 120);
  assert.equal(JSON.parse(memory.get('ferrao-eur-wallet-v1')).state.history.length, 120);
  assert.equal(meta().dirty, true);
  await cloudSync.syncNow();
  assert.equal(server.posts[1].body.state.wallet.history.length, 120);
  assert.equal(meta().dirty, false);
});

test('arranque lento e VIP desatualizado: nenhum envio antes da leitura inicial', async t => {
  const { cloudSync, server, xp, flush } = await setup(t);
  const gate = Promise.withResolvers();
  server.gate = gate.promise;
  cloudSync.init();
  xp.getState().ensureDailyReset();
  xp.getState().evaluateAchievements({ silent: true });
  await cloudSync.syncNow();
  await flush(6000);
  assert.equal(server.posts.length, 0);
  server.data = player(202, 25);
  gate.resolve();
  await flush();
  assert.equal(xp.getState().level, 202);
  assert.ok(server.posts.every(post => post.body.level === 202));
});

test('histórico e prémios enormes: mantém apenas os mais recentes e nunca corta o estado essencial', async t => {
  const { load } = await setup(t);
  const { exitPayload } = await load('api/cloudConflict');
  const body = {
    state: { wallet: { history: ['a'.repeat(65000)], minas: { opened: [2, 4] } } },
    wins: Array.from({ length: 10 }, (_, i) => ({ i, text: 'á'.repeat(8000) })),
  };
  const small = exitPayload(body);
  assert.equal(small.wins.at(-1).i, 9);
  assert.ok(Buffer.byteLength(JSON.stringify(small)) <= 60000);
  assert.deepEqual(small.state.wallet.minas, body.state.wallet.minas);
  assert.equal(body.wins.length, 10);
  assert.equal(body.state.wallet.history.length, 1);
  body.state.progression = { achievements: 'z'.repeat(62000) };
  assert.equal(exitPayload(body), null);
});

test('saída durante POST usa o último estado com keepalive mesmo se a ronda avançou', async t => {
  const { cloudSync, server, xp } = await setup(t);
  cloudSync.init();
  await tick();
  xp.setState({ level: 200 });
  const first = cloudSync.syncNow();
  xp.setState({ level: 201 });
  window.dispatchEvent(new Event('pagehide'));
  await first;
  await tick();
  assert.equal(server.posts.at(-1).body.level, 201);
  assert.equal(server.posts.at(-1).keepalive, true);
});

test('resposta tardia de outra sessão não altera a conta atual', async t => {
  const { cloudSync, server, xp, memory } = await setup(t);
  const gate = Promise.withResolvers();
  server.gate = gate.promise;
  server.data = player(185);
  cloudSync.init();
  memory.set(base + 'token', 'b'.repeat(64));
  xp.setState({ level: 55 });
  gate.resolve();
  await tick();
  await cloudSync.syncNow();
  assert.equal(server.posts.length, 0);
  assert.equal(xp.getState().level, 55);
});

test('uma gravação intermédia sem resposta não apaga o prémio final no arranque', async t => {
  const { cloudSync, memory, wallet, server, flush } = await setup(t, true);
  const key = base + 'meta-eur';
  memory.set(key, JSON.stringify({ ...JSON.parse(memory.get(key)), pendingReceipt: 'intermedia' }));
  wallet.setState({ balance: 450, totalSpins: 5, totalWagered: 10 });
  server.data = player(1, 2, 5);
  server.data.state.syncReceipt = 'intermedia';
  cloudSync.init();
  await flush();
  assert.equal(wallet.getState().balance, 450);
  assert.equal(server.posts[0].body.coins, 450);
  assert.equal(server.posts[0].body.base_updated_at, 2);
});

test('à mesma progressão uma gravação de outro dispositivo prevalece com backup', async t => {
  const { cloudSync, memory, wallet, server, flush } = await setup(t, true);
  wallet.setState({ balance: 450, totalSpins: 5, totalWagered: 10 });
  server.data = player(1, 2, 5);
  server.data.state.syncReceipt = 'outro';
  cloudSync.init();
  await flush();
  assert.equal(wallet.getState().balance, 123);
  assert.equal(JSON.parse(memory.get('royal-sweets-local-backup-v1')).snapshot.coins, 450);
});

test('sync de saldos e acumulados gigantes: 100T, 8Qa, 50Qa e 5Qi', async t => {
  const { cloudSync, wallet, server, load } = await setup(t);
  const { describeSyncError, isSyncableCoins } = await load('api/syncErrors');
  const { roundCoinAmount } = await load('roundCoins');
  cloudSync.init();
  await tick();
  for (const value of [100e12, 8e15, 50e15, 5e18]) {
    wallet.setState({ balance: value, totalWagered: value * 2, totalWon: value * 3, biggestWin: value });
    await cloudSync.syncNow();
    const saved = JSON.parse(JSON.stringify(server.posts.at(-1).body));
    assert.equal(saved.coins, String(value) + '.00');
    assert.equal(saved.state.wallet.totalWagered, value * 2);
    assert.equal(saved.state.wallet.totalWon, value * 3);
    assert.equal(saved.state.wallet.biggestWin, value);
    assert.ok(isSyncableCoins(saved.coins));
    assert.equal(roundCoinAmount(value + 0.4), value);
  }
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, '5']) assert.equal(isSyncableCoins(bad), false);
  assert.match(describeSyncError('out_of_range', 'Valor fora dos limites: coins.', 'coins'), /limite de saldo antigo/);
  assert.match(describeSyncError('db_schema_outdated', ''), /ALTER TABLE/);
  assert.match(describeSyncError('server_error', 'Erro'), /Falha na sincronização: Erro/);
});
test('servidor: campos monetários decimais sem redução a float', async () => {
  const { readFileSync } = await import('node:fs');
  const php = readFileSync('server/api/_bootstrap.php', 'utf8');
  const sql = readFileSync('server/schema.sql', 'utf8');
  assert.ok(php.includes("'bet', euro_band((int)$level)"));
  assert.doesNotMatch(php, /\(float\) \$\w+\['(?:coins|bet|win)'\]/);
  assert.equal(sql.match(/DECIMAL\(50,2\)/g).length, 3);
});

test('adminSetBalance: propaga isAdmin, atualiza carteira/revisão sem conflito no autosave e respeita 403', async t => {
  const { cloudSync, wallet, cloud, server, meta, flush } = await setup(t);
  server.isAdmin = true;
  cloudSync.init();
  await tick();
  assert.equal(cloud.getState().isAdmin, true);

  const setRes = await cloudSync.adminSetBalance('set', 1e15);
  assert.equal(setRes.ok, true);
  assert.equal(wallet.getState().balance, '1000000000000000.00');
  assert.equal(meta().baseUpdatedAt, 11);
  assert.equal(meta().dirty, false);

  const addRes = await cloudSync.adminSetBalance('add', 100e12);
  assert.equal(addRes.ok, true);
  assert.equal(wallet.getState().balance, '1100000000000000.00');
  assert.equal(meta().baseUpdatedAt, 21);

  // Próximo autosave usa a nova revisão e não reverte o saldo admin.
  wallet.setState({ balance: 1.09e15, totalSpins: 1 });
  await flush(2000);
  assert.equal(server.posts.at(-1).body.base_updated_at, 21);
  assert.equal(server.posts.at(-1).body.coins, '1090000000000000.00');

  // Se o servidor revogar admin (403), desliga isAdmin no cliente.
  server.isAdmin = false;
  const denied = await cloudSync.adminSetBalance('set', 500);
  assert.equal(denied.ok, false);
  assert.equal(cloud.getState().isAdmin, false);
});
test('saldo, aposta original e prémio atravessam o JSON sem perda de cêntimos', async t => {
  const { cloudSync, wallet, server, load } = await setup(t);
  const { walletService } = await load('wallet/walletService');
  const balance = '1000000000000000000000000.03';
  const amount = '123456789012345678901234.56';
  const betAmount = '99887766554433221100.99';
  server.data = player(2, 2, 1);
  server.data.coins = balance;
  server.data.state.wallet.vaultBalance = amount;
  cloudSync.init();
  await tick();
  assert.equal(wallet.getState().balance, balance);
  assert.equal(wallet.getState().vaultBalance, amount);
  walletService.creditWin({ amount, betAmount, gameId: 'sticky-diamonds', gameTitle: 'Sticky Diamonds' });
  await cloudSync.syncNow();
  const { body } = server.posts.at(-1);
  assert.equal(body.coins, '1123456789012345678901234.59');
  assert.equal(body.wins[0].bet, betAmount);
  assert.equal(body.wins[0].win, amount);
  assert.equal(body.state.wallet.history[0].balanceAfter, body.coins);
});

test('uma compra 500× envia a base, o débito e meio XP por euro na ordem correta', async t => {
  const { cloudSync, wallet, load, server } = await setup(t);
  const { initProgressionEventBus } = await load('progression/progressionStore');
  const { createRound } = await load('challenges/useSlotRound');
  initProgressionEventBus();
  server.data.coins = 1000;
  server.data.state.v = 2;
  cloudSync.init();
  await tick();
  const gameId = 'sugar-rush-1000';
  const route = createRound(gameId);
  route.selectStake(2);
  assert.ok(route.debitBet({gameId,gameTitle:'Test',factor:500,amount:1000,isBonusBuy:true}).ok);
  route.emit('SPIN_PLACED',{gameId,bet:1000,isBonusBuy:true});
  await cloudSync.syncNow();
  const body = server.posts.at(-1).body;
  assert.deepEqual(body.movements.map(m => m.slice(1)), [
    ['bonus_buy', -1000, gameId, 2, 500, 1], ['wager_xp', 100000], ['level_up', 27],
  ]);
  assert.equal(body.level, 2);
  assert.equal(body.xp, 0);
  assert.equal(wallet.getState().outbox.length, 0);
});
