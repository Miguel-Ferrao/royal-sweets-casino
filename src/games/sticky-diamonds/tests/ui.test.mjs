import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { playRound, seeded, SERIES_LENGTH, LINES } from '../engine.ts';
import { schedule } from '../motion.ts';
import { STEPS, startRisk, split, climb } from '../risk.ts';
import { gates, GATE_LABEL, isConfirmKey } from '../bonusFlow.ts';
import { steps, ladderRows, lineMarkers, linePath, pushCard, blurStrip, HISTORY_SIZE } from '../presentation.ts';

// Cabeçalho RIFF/WEBP em Node puro: dimensões e canal alpha de VP8, VP8L e VP8X.
function webp(data) {
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  const chunk = data.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return {
    width: 1 + data.readUIntLE(24, 3), height: 1 + data.readUIntLE(27, 3), alpha: (data[20] & 0x10) !== 0,
  };
  if (chunk === 'VP8L') {
    assert.equal(data[20], 0x2f);
    const bits = data.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff), alpha: ((bits >>> 28) & 1) === 1 };
  }
  assert.equal(chunk, 'VP8 ');
  assert.equal(data.readUIntBE(23, 3), 0x9d012a);
  return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff, alpha: false };
}

// Primeira seed cujo resultado cumpre `want`.
function find(want) {
  for (let s = 1; s < 200000; s++) if (want(playRound(seeded(s)))) return s;
  throw new Error('sem seed');
}
const baseWin = find(r => !r.series.length && r.base.multiplier > 0);
const loss = find(r => r.multiplier === 0);
const bonus = find(r => r.series.length >= 2);

test('sequência de apresentação: base e 11 rodadas por série, com diamantes novos só uma vez', () => {
  const round = playRound(seeded(bonus));
  const list = steps(round);
  assert.equal(list.length, 1 + SERIES_LENGTH * round.series.length);
  assert.equal(list[0].free, false);
  for (const [i, step] of list.slice(1).entries()) {
    assert.equal(step.series, Math.floor(i / SERIES_LENGTH));
    assert.equal(step.index, i % SERIES_LENGTH + 1);
    for (const cell of step.fresh) {
      assert.ok([0, 2, 4].includes(Math.floor(cell / 3)), 'diamantes só nos rolos 1, 3 e 5');
      assert.ok(!step.spin.held.includes(cell));
    }
    if (step.index === 1) assert.deepEqual(step.spin.held, [], 'cada série começa sem diamantes presos');
  }
});

test('cadência clássica: 1,5–1,7 s até ao último rolo, turbo mais rápido e antecipação com 2 Raios', () => {
  for (let s = 1; s < 400; s++) {
    const spin = playRound(seeded(s)).base;
    const plan = schedule(spin, false);
    if (plan.some(p => p.anticipation)) continue;
    const end = plan.at(-1).time;
    assert.ok(end >= 1750 && end <= 1950, 'duração ' + end);
    assert.ok(schedule(spin, true).at(-1).time < 600);
    for (let c = 1; c < 5; c++) assert.ok(plan[c].time > plan[c - 1].time, 'paragem sequencial');
  }
  const spin = { ...playRound(seeded(1)).base, scatters: [1, 4], locked: [], held: [] };
  const plan = schedule(spin, false);
  assert.deepEqual(plan.map(p => p.anticipation), [false, false, true, true, true]);
  assert.ok(plan.at(-1).time - plan[1].time >= 3 * 790, 'abrandamento dramático');
});

test('bónus manual: entrada, cada rodada, Mystery Retrigger e Recolher esperam pelo jogador', () => {
  assert.deepEqual(gates(playRound(seeded(baseWin))), [], 'sem bónus não há esperas');
  const round = playRound(seeded(bonus));
  const list = gates(round);
  const total = round.series.length * SERIES_LENGTH;
  assert.equal(list[0].kind, 'start');
  assert.equal(list[0].scatterWin, round.base.wins.find(w => w.symbol === 'scatter').multiplier);
  assert.equal(list.at(-1).kind, 'collect');
  assert.equal(list.at(-1).total, round.bonus);
  assert.equal(list.at(-1).spins, total);
  const spins = list.filter(g => g.kind === 'spin');
  assert.equal(spins.length, total, 'uma autorização por rodada grátis');
  assert.deepEqual(spins.map(g => g.current), Array.from({ length: total }, (_, i) => i + 1));
  assert.equal(list.filter(g => g.kind === 'retrigger').length, round.series.length - 1);
  for (const [i, g] of list.entries()) if (g.kind === 'retrigger') {
    assert.equal(list[i - 1].kind, 'spin');
    assert.equal(list[i - 1].index, SERIES_LENGTH, 'o retrigger só surge depois da 11.ª rodada');
    assert.equal(list[i + 1].index, 1);
  }
  assert.deepEqual(GATE_LABEL, { start: 'Iniciar Rodadas Grátis', spin: 'Rodar', retrigger: 'Iniciar Nova Série', collect: 'Recolher' });
  for (const key of ['Space', 'Enter', 'NumpadEnter']) assert.ok(isConfirmKey(key));
  assert.ok(!isConfirmKey('KeyA'));
});

test('indicadores e traçados das 10 linhas fixas', () => {
  for (const side of ['left', 'right']) {
    const markers = lineMarkers(side);
    assert.deepEqual(markers.map(m => m.line).sort((a, b) => a - b), Array.from({ length: 10 }, (_, i) => i + 1));
    for (const m of markers) {
      assert.equal(m.row, LINES[m.line - 1][side === 'left' ? 0 : 4]);
      assert.ok(m.top > m.row / 3 && m.top < (m.row + 1) / 3);
    }
    const gaps = markers.slice(1).map((m, i) => +(m.top - markers[i].top).toFixed(6));
    assert.ok(gaps.every(g => g === gaps[0]), 'espaçamento vertical uniforme');
  }
  assert.equal(linePath(4), '50,50 150,150 250,250 350,150 450,50');
  assert.equal(blurStrip(0, true, 3).length, 8);
  assert.ok(!blurStrip(1, false, 0, 128).includes('wild'), 'o rolo 2 nunca mostra diamantes');
});

test('escada visual escalada pela aposta e histórico das últimas 6 cartas', () => {
  const pot = startRisk(2.5);
  const rows = ladderRows(pot);
  assert.deepEqual(rows.map(r => r.value), [...STEPS].reverse().map(f => 250 * f));
  assert.deepEqual(rows.filter(r => r.state !== 'idle').map(r => [r.index, r.state]), [[2, 'high'], [1, 'current'], [0, 'low']]);
  const half = split(pot);
  assert.equal(ladderRows(half).find(r => r.state === 'current').value, half.stake);
  const up = climb(pot, () => 0);
  assert.equal(ladderRows(up).find(r => r.state === 'current').value, 500);
  let history = [];
  for (let i = 0; i < 9; i++) history = pushCard(history, { colour: 'red', suit: '♥', rank: String(i) });
  assert.equal(history.length, HISTORY_SIZE);
  assert.equal(history[0].rank, '8');
});

// Mesmo carregador TS/assets do Vite que as outras slots. Sem DOM nem servidor.
const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/' + path);
const memory = new Map();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  },
});
window.localStorage = localStorage;
const { useWalletStore: wallet } = await load('core/wallet/walletStore.ts');
const { useProgressionStore: store, initProgressionEventBus } = await load('core/progression/progressionStore.ts');
const { createRound } = await load('core/challenges/useSlotRound.ts');
const { CASINO_GAMES } = await load('core/types/game.ts');
const { prepareRound } = await load('games/sticky-diamonds/round.ts');
const slot = 'sticky-diamonds';
initProgressionEventBus();
const coins = n => Math.round(n * 100) / 100;

test('jogo base sem Gamble credita de imediato; com Autoplay o Gamble fica desativado', () => {
  store.setState(store.getInitialState(), true);
  wallet.setState({ balance: 1000 });
  const s = prepareRound(createRound(slot), 2, true, seeded(baseWin));
  assert.equal(s.gamble, false);
  assert.ok(s.base > 0);
  assert.equal(wallet.getState().balance, coins(1000 - 2 + s.total));
  s.settle(999999);
  assert.equal(wallet.getState().balance, coins(1000 - 2 + s.total), 'settle não paga duas vezes');
  assert.ok(store.getState().totalXp > 0);

  const lost = prepareRound(createRound(slot), 2, false, seeded(loss));
  assert.equal(lost.gamble, false);
  assert.equal(wallet.getState().balance, coins(1000 - 4 + s.total));
});

test('ganho elegível fica retido até Recolher ou terminar o Gamble, e liquida uma única vez', () => {
  wallet.setState({ balance: 100 });
  const s = prepareRound(createRound(slot), 2, false, seeded(baseWin));
  assert.equal(s.gamble, true);
  assert.equal(wallet.getState().balance, 98, 'o prémio base ainda não foi creditado');
  s.settle(Math.round(s.base * 100) * 2);
  assert.equal(wallet.getState().balance, coins(98 + 2 * s.base));
  s.settle(1);
  assert.equal(wallet.getState().balance, coins(98 + 2 * s.base));
  const lost = prepareRound(createRound(slot), 2, false, seeded(baseWin));
  lost.settle(0);
  assert.equal(wallet.getState().balance, coins(96 + 2 * s.base), 'perder o Gamble não credita nada');
});

test('Rodadas Grátis creditam logo e nunca abrem o Gamble; saldo insuficiente não debita', () => {
  wallet.setState({ balance: 50 });
  const s = prepareRound(createRound(slot), 2, false, seeded(bonus));
  assert.equal(s.gamble, false);
  assert.ok(s.result.series.length >= 2);
  assert.equal(s.total, coins(s.base + s.bonus));
  assert.equal(wallet.getState().balance, coins(48 + s.total));
  wallet.setState({ balance: 1 });
  assert.equal(prepareRound(createRound(slot), 2, false, seeded(bonus)), null);
  assert.equal(wallet.getState().balance, 1);
});

test('catálogo, rota, música, tema de celebração e os 15 WebP locais', async () => {
  const game = CASINO_GAMES.find(g => g.id === slot);
  assert.equal(game.status, 'playable');
  assert.equal(game.title, 'Sticky Diamonds');
  assert.equal(game.volatility, 'medium');
  assert.ok(!game.tags.some(t => /compra/i.test(t)));
  assert.match(readFileSync(new URL('../../../App.tsx', import.meta.url), 'utf8'), /'sticky-diamonds': StickyDiamondsView/);
  const { bgmTrackForGame } = await load('core/audio/slotBgm.ts');
  assert.equal(bgmTrackForGame(slot), 'merlin');
  const { getWinCelebrationTheme } = await load('core/winCelebration/winCelebrationConfig.ts');
  assert.equal(getWinCelebrationTheme(slot).cssClass, 'wcm-theme-sticky');
  const symbols = ['wild', 'scatter', 'seven', 'bell', 'watermelon', 'grapes', 'plum', 'orange', 'lemon', 'cherries'];
  for (const name of ['bg-base', 'bg-freespins', 'lobby-cover', 'logo', 'frame', ...symbols.map(s => 'sym-' + s), 'win-big', 'win-mega', 'win-super', 'win-epic']) {
    const url = new URL('../assets/' + name + '.webp', import.meta.url);
    const data = readFileSync(url);
    const meta = webp(data);
    if (name.startsWith('sym-')) assert.deepEqual([meta.width, meta.height], [416, 416], name);
    if (name === 'lobby-cover') assert.deepEqual([meta.width, meta.height], [960, 600]);
    if (name === 'frame') assert.deepEqual([meta.width, meta.height], [1344, 756]);
    assert.equal(meta.alpha, name === 'logo' || name === 'frame' || name.startsWith('sym-') || name.startsWith('win-'), name + ' transparência');
    assert.ok(data.length < (name.startsWith('win-') ? 260 : 160) * 1024, name + ' leve');
  }
  assert.equal(existsSync(new URL('../../../../public/assets/sticky-diamonds', import.meta.url)), false, 'sem cópias redundantes em public/');
  for (const t of ['big', 'mega', 'super', 'epic']) assert.equal(existsSync(new URL('../assets/win-' + t + '.png', import.meta.url)), false, 'PNG win-' + t + ' removido');
  assert.equal(existsSync(new URL('../assets/frame.png', import.meta.url)), false, 'o PNG original foi substituído');
  const { FRAME } = await load('games/sticky-diamonds/symbols.ts');
  assert.deepEqual([FRAME.left, FRAME.top, FRAME.innerWidth, FRAME.innerHeight].map(n => +n.toFixed(2)), [7.14, 13.1, 85.71, 73.81]);
});

test('tabuleiro: 15 células, 20 indicadores, diamantes presos visíveis durante o giro e linha traçada', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Board } = await load('games/sticky-diamonds/Board.tsx');
  const spin = playRound(seeded(1)).base;
  const props = {
    grid: spin.grid, stops: spin.stops, reels: ['spin', 'land', 'still', 'spin', 'still'], free: true,
    held: [0, 7], fresh: [7], hits: [], activeLine: 3, winLines: [3], tension: [3], turbo: false,
  };
  const html = renderToStaticMarkup(createElement(Board, props));
  assert.equal((html.match(/data-cell=/g) ?? []).length, 15);
  assert.equal((html.match(/<span [^>]*>\d+<\/span>/g) ?? []).length, 20);
  assert.match(html, /class="sd-cell sd-sticky"[^>]*data-cell="0"[^>]*data-symbol="wild"/);
  assert.match(html, /sd-reel sd-reel-spin sd-tension/);
  assert.match(html, /<polyline points="50,250 /);
  assert.equal((html.match(/class="sd-strip"/g) ?? []).length, 2);
  assert.match(html, /<div class="sd-frame"><div class="sd-window"[\s\S]*<img class="sd-frame-art"/, 'a moldura cobre a janela dos rolos');
  const tops = [...html.matchAll(/style="top:([\d.]+)%"/g)].map(m => +m[1]);
  assert.ok(tops.every(t => t > 13.09 && t < 86.91), 'medalhões alinhados com a abertura');
});

test('Gamble: escolha inicial com Escada, Cartas e Recolher; sem Compra de Bónus na interface', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Gamble } = await load('games/sticky-diamonds/Gamble.tsx');
  const html = renderToStaticMarkup(createElement(Gamble, { amount: 5, turbo: false, onDone() {} }));
  for (const label of ['Escada de Risco', 'Cartas', 'Recolher']) assert.ok(html.includes('>' + label + '<'), label);
  const view = readFileSync(new URL('../StickyDiamondsView.tsx', import.meta.url), 'utf8');
  const gamble = readFileSync(new URL('../Gamble.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /Comprar|buyBonus|isBonusBuy: true/);
  assert.match(view, /prepareRound\(round, bet, auto > 0\)/);
  for (const kind of ['start', 'retrigger', 'spin']) assert.match(view, new RegExp("g\\.kind === '" + kind + "'[\\s\\S]*?await waitGate\\(g\\)"), kind);
  assert.match(view, /} else \{\s*setWon\(s\.total\);\s*stickySound\.collect\(\);[\s\S]{0,120}await celebrate\(s\.bonus, g\.spins\)/, 'Recolher');
  assert.match(view, /ctaLabel: spins \? 'Recolher'/, 'resumo final com Recolher');
  assert.match(view, /shown = await present\(step, shown, paid\);[\s\S]{0,120}await celebrate\(paid\(step\.spin\.multiplier\)\)/, 'celebração em cada rodada grátis');
  for (const t of ['big', 'mega', 'super', 'epic']) assert.match(view, new RegExp("from './assets/win-" + t + ".webp'"), 'brasão ' + t);
  assert.match(view, /legendary: \{ src: winEpic/);
  assert.match(view, /if \(s\.result\.series\.length\) \{[\s\S]{0,400}stopTurboOnAutoBonus\(auto > 0, speed\.current[\s\S]{0,120}setAuto\(0\)/, 'o bónus para o Autoplay e desliga o Turbo');
  assert.match(view, /gate\?\.kind === 'spin' \? confirmGate\(\) : void play\(\)/, 'o botão Rodar lança cada rodada grátis');
  assert.match(view, /gate && isConfirmKey\(e\.code\)/, 'Espaço e Enter confirmam');
  assert.doesNotMatch(view, /setBanner|announce\(/, 'sem anúncios que fecham sozinhos');
  assert.match(view, /session\.current\?\.settle\(riskValue\.current\)/, 'sair a meio recolhe o prémio');
  assert.equal(view.match(/speed\.current = /g).length, 2, 'só o botão Turbo e a regra de bónus em Autoplay mudam a velocidade');
  assert.match(view, /useState\(false\);\s*const \[muted/, 'Turbo desligado por defeito');
  for (const label of ['Arriscar', 'Dividir ½', 'Vermelho', 'Preto']) assert.ok(gamble.includes('>' + label + '<'), label);
});

test('ecrãs do bónus: botão claro em cada espera, sem fecho automático', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { BonusGate } = await load('games/sticky-diamonds/BonusGate.tsx');
  const render = gate => renderToStaticMarkup(createElement(BonusGate, { gate, amount: '200', onConfirm() {} }));
  const start = render({ kind: 'start', scatterWin: 100 });
  assert.match(start, /data-gate="start"/);
  assert.match(start, />11 Rodadas Grátis</);
  assert.match(start, /class="sd-gate-amount">200</);
  assert.match(start, />Iniciar Rodadas Grátis<\/button>/);
  const mystery = render({ kind: 'retrigger', series: 1 });
  assert.match(mystery, /sd-mystery/);
  assert.match(mystery, />Mystery Retrigger</);
  assert.match(mystery, />\+11 Rodadas Grátis</);
  assert.match(mystery, />Iniciar Nova Série<\/button>/);
  const summary = render({ kind: 'collect', total: 40, spins: 22 });
  assert.match(summary, />Recolher<\/button>/);
  assert.match(summary, /22 rodadas jogadas/);
  const source = readFileSync(new URL('../BonusGate.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setTimeout|setInterval/);
});

test('áudio sintetizado é silencioso e seguro sem Web Audio ou com o som desligado', async () => {
  const { stickySound } = await load('games/sticky-diamonds/sound.ts');
  const { audioManager } = await load('core/audio/audioManager.ts');
  for (const fn of Object.values(stickySound)) assert.doesNotThrow(() => fn(1));
  let created = 0;
  globalThis.AudioContext = class { constructor() { created++; } };
  if (!audioManager.getSettings().muted) audioManager.toggleMute();
  for (const fn of Object.values(stickySound)) fn(true);
  assert.equal(created, 0, 'com o som desligado não se cria contexto');
  delete globalThis.AudioContext;
});

test('regra global: bónus em Autoplay com Turbo desliga o Turbo nas 11 slots', async () => {
  const { stopTurboOnAutoBonus } = await load('core/autoTurbo.ts');
  for (const [a, t, hit] of [[true, true, 1], [true, false, 0], [false, true, 0], [false, false, 0]]) {
    let n = 0; stopTurboOnAutoBonus(a, t, () => n++); assert.equal(n, hit, a + '/' + t);
  }
  const { readdirSync } = await import('node:fs');
  const root = new URL('../../', import.meta.url);
  const views = readdirSync(root, { recursive: true }).filter(f => /View\.tsx$/.test(f) && !/\.test\./.test(f))
    .map(f => readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8')).filter(v => v.includes('stopTurboOnAutoBonus('));
  assert.ok(views.length >= 11, 'slots com a regra: ' + views.length);
});
