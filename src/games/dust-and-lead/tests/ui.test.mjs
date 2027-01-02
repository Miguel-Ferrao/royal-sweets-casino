// node --test src/games/dust-and-lead/tests/ui.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

// Pure Node RIFF/WEBP header inspector (dimensions for VP8, VP8L, VP8X).
function webpInfo(data) {
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  const chunk = data.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return { width: 1 + data.readUIntLE(24, 3), height: 1 + data.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8L') {
    const bits = data.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
}

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());

const load = (path) => vite.ssrLoadModule('/src/' + path);
const memory = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: (key) => memory.delete(key),
  },
});
window.localStorage = localStorage;

const { useWalletStore: wallet } = await load('core/wallet/walletStore.ts');
const { useProgressionStore: progression, initProgressionEventBus } = await load(
  'core/progression/progressionStore.ts',
);
const { createRound } = await load('core/challenges/useSlotRound.ts');
const { CASINO_GAMES } = await load('core/types/game.ts');
const { bgmTrackForGame } = await load('core/audio/slotBgm.ts');
const { getWinCelebrationTheme } = await load('core/winCelebration/winCelebrationConfig.ts');
const { MATH_CONFIG } = await load('games/wanted-dead-or-a-wild/config/mathConfig.ts');
const { resolveBaseSpin } = await load('games/wanted-dead-or-a-wild/engine/baseGame.ts');
const { BONUS_MODES, GAME_ID, MODE_COST, placeBet, prepareAndSettleRound } = await load(
  'games/dust-and-lead/round.ts',
);
const {
  buildCollectReelSchedule,
  buildReelSchedule,
  CHOREOGRAPHY,
  paylineSvgPoints,
  resolveCelebrationCountMs,
  resolveInlineCountUpMs,
  WIN_COUNT_UP,
} = await load('games/dust-and-lead/motion.ts');
const { dustSound } = await load('games/dust-and-lead/sound.ts');
const { audioManager } = await load('core/audio/audioManager.ts');

initProgressionEventBus();

const round2 = (n) => Math.round(n * 100) / 100;

test('assets WebP completos, dimensões exatas e sem originals/ nem ZIP em public/', () => {
  const expectedAssets = [
    ['cover/cover.webp', 864, 540],
    ['backgrounds/bg-base.webp', 1344, 756],
    ['backgrounds/bg-bonus-iron-rail-robbery.webp', 1344, 756],
    ['backgrounds/bg-bonus-high-noon-duel.webp', 1344, 756],
    ['backgrounds/bg-bonus-dead-mans-hand.webp', 1344, 756],
    ['reels/duel-reel-vs-expanded.webp', 448, 2240],
    ['wins/win-big.webp', 573, 429],
    ['wins/win-mega.webp', 573, 429],
    ['wins/win-epic.webp', 573, 429],
    ['wins/win-max.webp', 573, 429],
    ...[
      'wild', 'vs', 'bonus-train', 'bonus-duel', 'bonus-dead',
      'revolver', 'whiskey', 'money-bag', 'outlaw', 'skull',
      'a', 'k', 'q', 'j', '10',
    ].map((s) => [`symbols/${s}.webp`, 200, 200]),
  ];

  for (const [rel, w, h] of expectedAssets) {
    const data = readFileSync(new URL('../assets/' + rel, import.meta.url));
    const meta = webpInfo(data);
    assert.deepEqual([meta.width, meta.height], [w, h], rel);
  }
  assert.equal(existsSync(new URL('../assets/originals', import.meta.url)), false);
  assert.equal(existsSync(new URL('../../../../public/assets/dust-and-lead/originals', import.meta.url)), false);
  assert.equal(existsSync(new URL('../../../../dust-and-lead-assets.zip', import.meta.url)), false);
});

test('catálogo, rota, BGM, tema de celebração e preços de backend (80×, 200×, 400×)', () => {
  const game = CASINO_GAMES.find((g) => g.id === GAME_ID);
  assert.ok(game, 'dust-and-lead deve estar registada em CASINO_GAMES');
  assert.equal(game.title, 'Dust & Lead');
  assert.equal(game.status, 'playable');
  assert.equal(game.rtp, MATH_CONFIG.targetRtp.base);
  assert.equal(game.maxWinMultiplier, MATH_CONFIG.maxWinMultiplier);
  assert.equal(game.maxBet, 50_000);

  const appSrc = readFileSync(new URL('../../../App.tsx', import.meta.url), 'utf8');
  assert.match(appSrc, /'dust-and-lead': DustAndLeadView/);
  assert.equal(bgmTrackForGame(GAME_ID), 'zeus-hades');
  assert.equal(getWinCelebrationTheme(GAME_ID).cssClass, 'wcm-theme-dust');

  const eurosPhp = readFileSync(new URL('../../../../server/api/_euros.php', import.meta.url), 'utf8');
  assert.match(eurosPhp, /'dust-and-lead'\s*=>\s*\[\[100\],\[8000,20000,40000\]\]/);

  assert.equal(MODE_COST.base, 1);
  assert.equal(MODE_COST.train, 80);
  assert.equal(MODE_COST.duel, 200);
  assert.equal(MODE_COST.dead, 400);
});

test('economia em €: aposta normal (1× XP), compra dos 3 bónus (0,5× XP), saldo insuficiente e teto de nível até €50.000', () => {
  // Base spin at level 1 (€2 bet -> 2 XP)
  progression.setState(progression.getInitialState(), true);
  wallet.setState({ balance: 1000, history: [], totalSpins: 0, totalWagered: 0, totalWon: 0 });
  const round = createRound(GAME_ID);
  assert.equal(placeBet(round, 'base', 2), true);
  const baseSettled = prepareAndSettleRound(round, 'base', 2, 'dust-base-economy-1');
  assert.equal(wallet.getState().balance, round2(1000 - 2 + baseSettled.totalPaid));
  assert.equal(progression.getState().totalXp, 2);
  assert.equal(wallet.getState().history.some((tx) => tx.gameId === GAME_ID && tx.type === 'bet'), true);

  // All 3 Buy Bonus modes: exact euro cost, 0.5× XP, real settlement
  for (const [mode, factor] of [
    ['train', 80],
    ['duel', 200],
    ['dead', 400],
  ]) {
    progression.setState(progression.getInitialState(), true);
    wallet.setState({ balance: 5000, history: [], totalSpins: 0, totalWagered: 0, totalWon: 0 });
    const r = createRound(GAME_ID);
    const bet = 2;
    const cost = bet * factor;
    assert.equal(placeBet(r, mode, bet), true, `buy ${mode}`);
    const settled = prepareAndSettleRound(r, mode, bet, `dust-buy-${mode}-seed`);
    assert.equal(settled.full.bonus?.kind, mode);
    assert.equal(settled.full.cost, cost);
    assert.ok(settled.totalPaid <= bet * MATH_CONFIG.maxWinMultiplier);
    assert.equal(wallet.getState().balance, round2(5000 - cost + settled.totalPaid));
    // Buy Bonus awards 0.5× XP
    assert.equal(progression.getState().totalXp, cost * 0.5, `0.5× XP para ${mode}`);
    const buyTx = wallet.getState().history.find((tx) => tx.type === 'bonus_buy' && tx.gameId === GAME_ID);
    assert.ok(buyTx);
    assert.equal(buyTx.baseBet, bet);
    assert.equal(buyTx.factor, factor);
  }

  // Insufficient balance rejects Buy Bonus with zero side effects
  progression.setState(progression.getInitialState(), true);
  wallet.setState({ balance: 79.99, history: [], totalSpins: 0, totalWagered: 0 });
  assert.equal(placeBet(createRound(GAME_ID), 'train', 1), false);
  assert.equal(wallet.getState().balance, 79.99);
  assert.equal(progression.getState().totalXp, 0);

  // Level 1 maxBaseBet = €10 rejects €20; Level 250 allows €50.000
  progression.setState({ ...progression.getInitialState(), level: 1 }, true);
  wallet.setState({ balance: 1_000_000 });
  assert.equal(placeBet(createRound(GAME_ID), 'base', 20), false);

  progression.setState({ ...progression.getInitialState(), level: 250 }, true);
  wallet.setState({ balance: 25_000_000 });
  assert.equal(placeBet(createRound(GAME_ID), 'base', 50_000), true);
  assert.equal(placeBet(createRound(GAME_ID), 'dead', 50_000), true); // 400× €50k = €20M
});

test('teto global de 12.500× respeitado na liquidação em euros', () => {
  progression.setState(progression.getInitialState(), true);
  wallet.setState({ balance: 10000 });
  // Check cap invariant across multiple high-variance Duel & Dead buys
  for (let i = 0; i < 40; i++) {
    const r = createRound(GAME_ID);
    const bet = 1;
    assert.equal(placeBet(r, i % 2 === 0 ? 'duel' : 'dead', bet), true);
    const s = prepareAndSettleRound(r, i % 2 === 0 ? 'duel' : 'dead', bet, `cap-check-${i}`);
    assert.ok(s.totalPaid <= bet * 12_500, `ganho ${s.totalPaid} excedeu teto 12.500×`);
  }
});

test('cadência de rolos, antecipação com 2 scatters e geometria das 15 paylines', () => {
  const base = resolveBaseSpin({ baseBet: 1, seed: 'dust-motion-1' }).initialGrid;
  const normal = buildReelSchedule(base, false);
  const turbo = buildReelSchedule(base, true);
  assert.equal(normal.length, 5);
  assert.ok(turbo[4].stopMs < normal[4].stopMs);
  for (let c = 1; c < 5; c++) assert.ok(normal[c].stopMs > normal[c - 1].stopMs);

  // Force 2 matching scatters on reels 0 and 1 -> reels 2, 3, 4 enter anticipation
  const scatterGrid = base.map((col) => [...col]);
  scatterGrid[0][2] = 'bonusDuel';
  scatterGrid[1][1] = 'bonusDuel';
  const scPlan = buildReelSchedule(scatterGrid, false);
  assert.deepEqual(
    scPlan.map((p) => p.anticipation),
    [false, false, true, true, true],
  );

  // 15 distinct payline SVG paths
  const paths = new Set(Array.from({ length: 15 }, (_, i) => paylineSvgPoints(i, 5)));
  assert.equal(paths.size, 15);
  assert.equal(paylineSvgPoints(0, 5), '50,50 150,50 250,50 350,50 450,50');
});

test('UI Board: grelha 5×5, expansão 1×5 DuelReels™, soma de múltiplos VS e células Dead Man\'s Hand', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Board } = await load('games/dust-and-lead/Board.tsx');

  const grid = resolveBaseSpin({ baseBet: 1, seed: 'ssr-board-1' }).initialGrid;
  const html = renderToStaticMarkup(
    createElement(Board, {
      grid,
      reelStates: ['still', 'still', 'still', 'still', 'still'],
      tensionReels: [],
      turbo: false,
      activeDuels: [
        {
          phase: 'locked',
          result: {
            reel: 0,
            vsRow: 2,
            expanded: true,
            outlawMultiplier: 10,
            sheriffMultiplier: 3,
            winner: 'outlaw',
            multiplier: 10,
          },
        },
        {
          phase: 'shot',
          result: {
            reel: 2,
            vsRow: 1,
            expanded: true,
            outlawMultiplier: 2,
            sheriffMultiplier: 5,
            winner: 'sheriff',
            multiplier: 5,
          },
        },
      ],
      hitCells: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 2, row: 0 },
      ],
      activeLineWin: {
        lineIndex: 0,
        symbol: 'revolver',
        count: 3,
        positions: [
          { col: 0, row: 0 },
          { col: 1, row: 0 },
          { col: 2, row: 0 },
        ],
        basePayout: 2,
        vsMultiplierSum: 15,
        effectiveMultiplier: 15,
        totalPayout: 30,
      },
      vsSumBadges: [10, 5],
    }),
  );

  assert.equal((html.match(/data-cell="/g) ?? []).length, 25);
  assert.match(html, /data-duel-reel="0"[^>]*data-duel-phase="locked"[^>]*data-duel-winner="outlaw"[^>]*data-duel-multiplier="10"/);
  assert.match(html, /data-duel-reel="2"[^>]*data-duel-phase="shot"/);
  assert.match(html, /dl-duel-flash/);
  assert.match(html, /VS 10× \+ 5× = 15×/);
  assert.match(html, /€30,00/);

  // Dead Man's Hand Phase 1 collect grid
  const collectGrid = Array.from({ length: 5 }, (_, c) =>
    Array.from({ length: 5 }, (_, r) =>
      c === 0 && r === 0
        ? { kind: 'wild' }
        : c === 2 && r === 2
          ? { kind: 'multiplier', value: 10 }
          : { kind: 'dead' },
    ),
  );
  const deadHtml = renderToStaticMarkup(
    createElement(Board, {
      grid,
      collectGrid,
      reelStates: ['still', 'still', 'still', 'still', 'still'],
      tensionReels: [],
      turbo: false,
      activeDuels: [],
      hitCells: [],
    }),
  );
  assert.equal((deadHtml.match(/data-collect="dead"/g) ?? []).length, 23);
  assert.match(deadHtml, /\+1 WILD/);
  assert.match(deadHtml, /\+10×/);
});

test('UI Modals: Compra dos 3 bónus em € e Tabela de Pagamentos em PT-PT', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { RulesModal } = await load('games/dust-and-lead/RulesModal.tsx');
  const { BuyBonusModal } = await load('games/dust-and-lead/BuyBonusModal.tsx');

  const rulesHtml = renderToStaticMarkup(
    createElement(RulesModal, { open: true, bet: 2, onClose() {} }),
  );
  assert.match(rulesHtml, /Tabela de Pagamentos e Regras/);
  assert.match(rulesHtml, /12[.\s\u00a0]500×/);
  assert.match(rulesHtml, /Iron Rail Robbery/);
  assert.match(rulesHtml, /High Noon Duel/);
  assert.match(rulesHtml, /Dead Man&#x27;s Hand/);
  assert.match(rulesHtml, /Tambor de Revólver/);
  assert.match(rulesHtml, /€40,00/); // 5× revolver (20×) at €2 bet

  const fakeLadder = {
    steps: [0.1, 0.2, 0.4, 0.5, 0.8, 1, 2],
    exact: [0.1, 0.2, 0.4, 0.5, 0.8, 1, 2],
    selected: 1,
    maxIndex: 6,
    limitIndex: () => 6,
    cap: 10,
    balance: 1000,
    applyCustomBet: () => null,
    cost: (f = 1) => f,
    covers: (f = 1) => f <= 1000,
    canMax: () => true,
    atMax: () => false,
    selectMax: () => null,
  };
  const buyHtml = renderToStaticMarkup(
    createElement(BuyBonusModal, {
      open: true,
      selected: 'duel',
      onSelect() {},
      betIndex: 5,
      setBetIndex() {},
      ladder: fakeLadder,
      bet: 1,
      onConfirm() {},
      onOpenRefill() {},
      onClose() {},
    }),
  );
  assert.match(buyHtml, /80× Aposta/);
  assert.match(buyHtml, /200× Aposta/);
  assert.match(buyHtml, /400× Aposta/);
  assert.match(buyHtml, /€80,00/);
  assert.match(buyHtml, /€200,00/);
  assert.match(buyHtml, /€400,00/);
  assert.equal(BONUS_MODES.train.costMultiplier, 80);
});

test('áudio sintetizado Western seguro sem Web Audio e silencioso quando mute está ativo', () => {
  for (const fn of Object.values(dustSound)) {
    assert.doesNotThrow(() => fn(1));
  }
  let created = 0;
  globalThis.AudioContext = class {
    constructor() {
      created++;
    }
  };
  if (!audioManager.getSettings().muted) audioManager.toggleMute();
  for (const fn of Object.values(dustSound)) fn(1);
  assert.equal(created, 0, 'com som silenciado não pode instanciar AudioContext');
  delete globalThis.AudioContext;
});

test('separação entre coreografia pausada e contagem rápida de prémios em € (Normal e Turbo)', () => {
  const n = CHOREOGRAPHY.normal;
  const tb = CHOREOGRAPHY.turbo;

  // DuelReels™ choreography: ~400ms expand, 550-700ms aim, ~300ms shot, ~450ms lock, 350-450ms between duels
  assert.ok(n.vsExpand >= 380 && n.vsExpand <= 450);
  assert.ok(n.duelAim >= 550 && n.duelAim <= 700);
  assert.ok(n.duelShot >= 280 && n.duelShot <= 340);
  assert.ok(n.duelLock >= 420 && n.duelLock <= 500);
  assert.ok(n.betweenDuels >= 350 && n.betweenDuels <= 450);

  // Iron Rail Robbery & High Noon Duel breathing pauses & sticky lock
  assert.ok(n.stickyLock >= 500 && n.stickyLock <= 700);
  assert.ok(n.betweenSpins >= 800 && n.betweenSpins <= 1100);

  // Dead Man's Hand Phase 1 (Collect) real 5-reel drop (~800-1000ms) + reset/dead pauses + 2.2s Showdown transition
  const dummyCollect = Array.from({ length: 5 }, (_, c) =>
    Array.from({ length: 5 }, (_, r) =>
      c === 2 && r === 2 ? { kind: 'multiplier', value: 5 } : { kind: 'dead' },
    ),
  );
  const collectPlan = buildCollectReelSchedule(dummyCollect, false);
  const turboCollectPlan = buildCollectReelSchedule(dummyCollect, true);
  assert.equal(collectPlan.length, 5);
  assert.ok(collectPlan[4].stopMs >= 800 && collectPlan[4].stopMs <= 1000);
  assert.equal(collectPlan[2].hasMultiplier, true);
  assert.ok(turboCollectPlan[4].stopMs < collectPlan[4].stopMs * 0.6);
  assert.ok(n.collectResetPause >= 700 && n.collectResetPause <= 900);
  assert.ok(n.collectDeadPause >= 650 && n.collectDeadPause <= 800);
  assert.ok(n.showdownTransitionAutoMs >= 2000 && n.showdownTransitionAutoMs <= 2500);
  assert.ok(n.showdownBetweenSpins >= 1000 && n.showdownBetweenSpins <= 1200);

  // Turbo scales proportionally (~45-55% of Normal) while keeping legibility
  assert.ok(tb.duelAim >= 260 && tb.duelAim <= n.duelAim * 0.56);
  assert.ok(tb.betweenSpins >= 400 && tb.betweenSpins <= n.betweenSpins * 0.56);

  // Win Count-Up: small 0.35-0.70s, medium 0.80-1.10s, celebrations 1.30-2.20s max
  assert.ok(resolveInlineCountUpMs(1.0, false) >= 350 && resolveInlineCountUpMs(1.0, false) <= 700);
  assert.ok(resolveInlineCountUpMs(3.5, false) >= 350 && resolveInlineCountUpMs(3.5, false) <= 700);
  assert.ok(resolveInlineCountUpMs(8.0, false) >= 800 && resolveInlineCountUpMs(8.0, false) <= 1100);
  for (const tier of ['big', 'mega', 'super', 'legendary', 'max_win']) {
    const ms = resolveCelebrationCountMs(tier, false);
    assert.ok(ms >= 1300 && ms <= 2200, `${tier} count-up ${ms}ms fora de 1300..2200ms`);
  }
  assert.ok(WIN_COUNT_UP.turbo.mediumMs < WIN_COUNT_UP.normal.mediumMs);

  // Explicit entry ("Começar") and exit ("Continuar", autoCloseMs: 0) gates in DustAndLeadView
  const viewSrc = readFileSync(new URL('../DustAndLeadView.tsx', import.meta.url), 'utf8');
  assert.match(viewSrc, /Começar/);
  assert.match(viewSrc, /FASE 2 — SHOWDOWN/);
  assert.match(viewSrc, /ctaLabel:\s*'Continuar'/);
  assert.match(viewSrc, /autoCloseMs:\s*opts\?\.bonusSummary\s*\?\s*0/);
  assert.match(viewSrc, /spinCollectReelsTo/);
  assert.match(viewSrc, /skipActiveCountUp/);
});

