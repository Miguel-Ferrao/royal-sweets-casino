// node --test src/games/hand-of-anubis/tests/engine.test.mjs
//
// Regras: grelhas, estados, `fill` e `drops` montados à mão (helpers gridFrom, queueFill, drop),
// por isso a calibração dos pesos não parte estes testes. Testes por seed: só determinismo,
// invariantes e teto, nunca valores que dependam dos pesos.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Mesmo arranque Vite SSR da Sweet Bonanza 2500, com root explícito para que os caminhos
// '/src/...' resolvam para a raiz do repositório a partir de qualquer diretório.
const vite = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const {
  MATH_CONFIG,
  applyCascadeStep,
  applyColumnIncrements,
  applyGravity,
  applyUnderworldModifiers,
  boardMultiplier,
  classifyWinTier,
  createJudgmentState,
  effectiveWinCap,
  findClusters,
  initialColumns,
  remainingSessionCap,
  resolveBaseSpin,
  resolveCascades,
  resolveJudgmentRespin,
  resolveJudgmentSession,
  resolveJudgmentSpin,
  resolveRound,
  resolveUnderworldSession,
  resolveUnderworldSpin,
  roundCap,
  roundCoins,
} = await vite.ssrLoadModule('/src/games/hand-of-anubis/engine/spinResolver.ts');
const { GRID_COLS, GRID_ROWS } = await vite.ssrLoadModule('/src/games/hand-of-anubis/config/mathConfig.ts');
const { HIGH_SYMBOLS, LOW_SYMBOLS, PAYING_SYMBOLS, PAYTABLE, clusterPay } =
  await vite.ssrLoadModule('/src/games/hand-of-anubis/config/symbols.ts');

const SEEDS = 100;
const BET = 2;
const CAP = MATH_CONFIG.maxReelMultiplier; // 9.999
const ROUND_CAP_BET = roundCap(BET); // 20.000
const RESERVED_KEYS = [
  'newExpandingWilds',
  'next',
  'rawGrid',
  'bombs',
  'finalSpots',
  'maxWildMultiplierInSpin',
  'goldenFeature',
  'hadLightningStrike',
  'scatterSummary',
  'scatterResult',
];
const PAYING = new Set(PAYING_SYMBOLS);
const WILDS = new Set(['red_orb', 'blue_orb']);
const UNDERWORLD_SPECIALS = new Set(['green_orb', 'anubis_mult', 'epic_anubis_mult']);
const BASE_ALLOWED = new Set([...PAYING_SYMBOLS, 'red_orb', 'blue_orb', 'scatter']);
const UNDERWORLD_ALLOWED = new Set([...PAYING_SYMBOLS, 'green_orb', 'anubis_mult', 'epic_anubis_mult']);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TOKENS = {
  T: 'ten',
  J: 'jack',
  Q: 'queen',
  K: 'king',
  A: 'ace',
  S: 'scarab',
  E: 'eye_of_ra',
  N: 'ankh',
  C: 'cobra',
  P: 'pharaoh',
  R: 'red_orb',
  B: 'blue_orb',
  X: 'scatter',
  G: 'green_orb',
  M: 'anubis_mult',
  H: 'epic_anubis_mult',
};
// '.' = filler (col + 2 × row) mod 5: vizinhos ortogonais nunca são iguais, por isso os fillers
// não formam Clusters entre si. Os testes não usam Q, K, A, S, E explicitamente.
const FILLERS = ['queen', 'king', 'ace', 'scarab', 'eye_of_ra'];

/** 'T' → { symbol: 'ten' }; 'R3' → red_orb 3×; 'M3' → anubis_mult ×3 (valor obrigatório). */
function parseToken(token) {
  const match = /^([A-Z])(\d+(?:\.\d+)?)?$/.exec(token);
  if (match === null || !(match[1] in TOKENS)) throw new Error(`token desconhecido: ${token}`);
  const symbol = TOKENS[match[1]];
  const n = match[2] === undefined ? undefined : Number(match[2]);
  const cell = { symbol };
  if (WILDS.has(symbol)) cell.orbMultiplier = n ?? 1;
  else if (symbol === 'anubis_mult' || symbol === 'epic_anubis_mult') {
    if (n === undefined) throw new Error(`anubis_mult precisa de valor: ${token}`);
    cell.modifierValue = n;
  } else if (n !== undefined) throw new Error(`valor inesperado em ${token}`);
  return cell;
}

/** 6 linhas (row 0 no topo) de 5 tokens → cells[col][row], uid = col × 6 + row + 1. */
function gridFrom(rows) {
  assert.equal(rows.length, GRID_ROWS);
  const parsed = rows.map((r) => r.trim().split(/\s+/));
  for (const r of parsed) assert.equal(r.length, GRID_COLS);
  const grid = [];
  let uid = 1;
  for (let col = 0; col < GRID_COLS; col++) {
    const column = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      const token = parsed[row][col];
      const cell = token === '.' ? { symbol: FILLERS[(col + 2 * row) % 5] } : parseToken(token);
      column.push({ uid: uid++, ...cell });
    }
    grid.push(column);
  }
  return grid;
}

/** Preenchimento com uma sequência fixa; regista os pedidos e lança quando esgota. */
function queueFill(tokens) {
  const queue = tokens.map((t) => {
    const { symbol, modifierValue } = parseToken(t);
    return modifierValue === undefined ? { symbol } : { symbol, modifierValue };
  });
  const requests = [];
  const fill = (request) => {
    requests.push({ ...request });
    if (queue.length === 0) {
      throw new Error(`queueFill esgotado no pedido ${JSON.stringify(request)}`);
    }
    return queue.shift();
  };
  fill.requests = requests;
  fill.remaining = () => queue.length;
  return fill;
}

function drop(kind, value) {
  return value === undefined ? { kind } : { kind, value };
}
const BLANK = drop('blank');
/** 5 drops: `blank` em todas as colunas exceto as indicadas em `byCol`. */
function drops(byCol = {}) {
  return Array.from({ length: GRID_COLS }, (_, col) => byCol[col] ?? BLANK);
}

function stateFrom(grid, extra = {}) {
  return {
    grid,
    nextUid: GRID_COLS * GRID_ROWS + 1,
    columns: initialColumns(),
    activationsUsed: 0,
    appliedSpecialUids: [],
    ...extra,
  };
}

const key = (p) => `${p.col}:${p.row}`;
const keys = (positions) => positions.map(key);
const summarize = (clusters) =>
  clusters.map((c) => ({ symbol: c.symbol, size: c.size, positions: keys(c.positions) }));
const col = (multiplier, active) => ({ multiplier, active });
const uidAt = (c, r) => c * GRID_ROWS + r + 1;

/** Todas as grelhas de uma timeline de spin (inicial, depois de cada passo). */
function gridsOf(spin) {
  return [spin.initialGrid, ...spin.cascades.map((s) => s.gridAfter), spin.finalGrid];
}
function cellsOf(grid) {
  return grid.flat();
}
function countSymbol(grid, symbol) {
  return cellsOf(grid).filter((c) => c.symbol === symbol).length;
}
function persistentCount(blocks) {
  return blocks.flat().filter((b) => b !== null).length;
}
/** Remove os campos afetados pelo teto. */
function withoutPayout(o) {
  const { totalWin: _w, cappedAtMaxWin: _c, winTier: _t, ...rest } = o;
  return rest;
}

/** PRNG com guião para Sessões de Judgment: todos os blocos são `kind`; valores = 1.º item da tabela. */
function scriptedJudgmentRng(label, kind) {
  const fail = (name) => () => {
    throw new Error(`scriptedJudgmentRng: ${name}() inesperado`);
  };
  return {
    getSeed: () => label,
    fork: (salt) => scriptedJudgmentRng(`${label}::${salt}`, kind),
    pickWeighted: (items) => (items.some((it) => it.value === 'blank') ? kind : items[0].value),
    next: fail('next'),
    nextInt: fail('nextInt'),
    nextBool: fail('nextBool'),
    shuffle: fail('shuffle'),
  };
}

// Memos por seed (os resultados não são alterados pelos testes).
const memo = new Map();
function cached(k, fn) {
  if (!memo.has(k)) memo.set(k, fn());
  return memo.get(k);
}
const BASE_MODES = [null, 'underworld', 'judgment'];
const baseSpin = (i, forceBonus = null) =>
  cached(`base:${i}:${forceBonus}`, () =>
    resolveBaseSpin({ baseBet: BET, seed: `hoa-base-${i}`, ...(forceBonus ? { forceBonus } : {}) }),
  );
/** Colunas variadas (algumas ativas, valores 0..11) para Free Spins avulsos. */
const columnsFor = (i) =>
  Array.from({ length: GRID_COLS }, (_, c) => col((i * 7 + c * 3) % 12, ((i >> c) & 1) === 1));
const uwSpin = (i) =>
  cached(`uw:${i}`, () => resolveUnderworldSpin({ baseBet: BET, seed: `hoa-uw-${i}`, columns: columnsFor(i) }));
const uwSession = (i) => cached(`uws:${i}`, () => resolveUnderworldSession({ baseBet: BET, seed: `hoa-uws-${i}` }));
const jdSession = (i) => cached(`jds:${i}`, () => resolveJudgmentSession({ baseBet: BET, seed: `hoa-jds-${i}` }));

// ---------------------------------------------------------------------------
// Clusters
// ---------------------------------------------------------------------------

test('Clusters: L ortogonal de 5 paga; diagonal e grupo de 4 não', () => {
  const l = findClusters(
    gridFrom([
      '. . . . .',
      '. . . . .',
      '. . . . .',
      'T . . . .',
      'T . . . .',
      'T T T . .',
    ]),
  );
  assert.deepStrictEqual(summarize(l), [
    { symbol: 'ten', size: 5, positions: ['0:3', '0:4', '0:5', '1:5', '2:5'] },
  ]);

  const diagonal = gridFrom([
    '. . . . .',
    'T . . . .',
    '. T . . .',
    '. . T . .',
    '. . . T .',
    '. . . . T',
  ]);
  assert.deepStrictEqual(findClusters(diagonal), []);

  const four = gridFrom([
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T .',
  ]);
  assert.deepStrictEqual(findClusters(four), []);
});

test('Clusters: Wild a completar, a ligar grupos, só-Wilds, especiais e Scatters não ligam', () => {
  const completed = findClusters(
    gridFrom([
      '. . . . .',
      '. . . . .',
      '. . . . .',
      '. . . . .',
      '. . . . .',
      'T T R T T',
    ]),
  );
  assert.equal(completed.length, 1);
  assert.equal(completed[0].size, 5);
  assert.deepStrictEqual(keys(completed[0].wildPositions), ['2:5']);
  assert.equal(completed[0].symbolPositions.length, 4);

  // Dois grupos de 3 `ten` ligados por um Wild formam um único Cluster de 7.
  const joined = findClusters(
    gridFrom([
      '. . . . .',
      '. . . . .',
      '. . . . .',
      '. . . . .',
      'T . . . T',
      'T T R T T',
    ]),
  );
  assert.deepStrictEqual(summarize(joined), [
    { symbol: 'ten', size: 7, positions: ['0:4', '0:5', '1:5', '2:5', '3:5', '4:4', '4:5'] },
  ]);

  // 6 orbs ligadas sem pagantes vizinhos (Scatters à direita) não pagam.
  const onlyWilds = gridFrom([
    'R X . . .',
    'B X . . .',
    'R X . . .',
    'B X . . .',
    'R X . . .',
    'B X . . .',
  ]);
  assert.deepStrictEqual(findClusters(onlyWilds), []);

  // Scatter, Green Orb e Anubis não são Wilds: separam dois grupos de 3.
  for (const sep of ['X', 'G', 'M3']) {
    const grid = gridFrom([
      '. . . . .',
      '. . . . .',
      '. . . . .',
      '. . . . .',
      'T . . . T',
      `T T ${sep} T T`,
    ]);
    assert.deepStrictEqual(findClusters(grid), [], `separador ${sep}`);
  }
});

test('Clusters: Wild partilhado entra nos dois Clusters e cada um paga; 11+ usa a última coluna', () => {
  const grid = gridFrom([
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T . J J',
    'T T B J J',
  ]);
  assert.deepStrictEqual(summarize(findClusters(grid)), [
    { symbol: 'ten', size: 5, positions: ['0:4', '0:5', '1:4', '1:5', '2:5'] },
    { symbol: 'jack', size: 5, positions: ['2:5', '3:4', '3:5', '4:4', '4:5'] },
  ]);
  const { step } = applyCascadeStep(stateFrom(grid), {
    mode: 'base',
    baseBet: 1,
    fill: queueFill(['P', 'C', 'C', 'P', 'P', 'C', 'C', 'P']),
  });
  assert.deepStrictEqual(
    step.clusters.map((c) => c.win),
    [clusterPay('ten', 5), clusterPay('jack', 5)],
  );
  assert.equal(step.stepWin, roundCoins(clusterPay('ten', 5) + clusterPay('jack', 5)));
  // A blue_orb entra em 2 Clusters: +1 por Cluster → 3×.
  assert.deepStrictEqual(step.orbGrowth, [
    { uid: uidAt(2, 5), symbol: 'blue_orb', col: 2, row: 5, before: 1, after: 3 },
  ]);

  const big = applyCascadeStep(
    stateFrom(
      gridFrom([
        '. . . . .',
        '. . . . .',
        '. . . . .',
        'T T . . .',
        'T T T T T',
        'T T T T T',
      ]),
    ),
    { mode: 'base', baseBet: 1, fill: queueFill(Array(12).fill('P')) },
  ).step;
  assert.equal(big.clusters.length, 1);
  assert.equal(big.clusters[0].size, 12);
  assert.equal(big.clusters[0].tablePay, PAYTABLE.ten[6]);
});

// ---------------------------------------------------------------------------
// Gravidade e cascatas (jogo base)
// ---------------------------------------------------------------------------

test('Gravidade: sobreviventes caem mantendo a ordem, spawns de baixo para cima', () => {
  const grid = gridFrom([
    'T . . . .',
    'J . . . .',
    'P . . . .',
    'C . . . .',
    'N . . . .',
    'R . . . .',
  ]);
  const removed = new Set(['0:2', '0:4']);
  const fill = queueFill(['P', 'C']);
  const g = applyGravity(grid, removed, fill, 31, 'base');
  assert.deepStrictEqual(
    g.grid[0].map((c) => [c.uid, c.symbol]),
    [
      [32, 'cobra'],
      [31, 'pharaoh'],
      [1, 'ten'],
      [2, 'jack'],
      [4, 'cobra'],
      [6, 'red_orb'],
    ],
  );
  assert.deepStrictEqual(g.falls, [
    { uid: 1, col: 0, fromRow: 0, toRow: 2, symbol: 'ten' },
    { uid: 2, col: 0, fromRow: 1, toRow: 3, symbol: 'jack' },
    { uid: 4, col: 0, fromRow: 3, toRow: 4, symbol: 'cobra' },
  ]);
  assert.deepStrictEqual(g.spawns, [
    { uid: 31, col: 0, toRow: 1, spawnRow: -1, symbol: 'pharaoh' },
    { uid: 32, col: 0, toRow: 0, spawnRow: -2, symbol: 'cobra' },
  ]);
  assert.equal(g.nextUid, 33);
  // A grelha original não é alterada.
  assert.equal(grid[0][2].symbol, 'pharaoh');
});

test('Cascatas: 2 passos, orbs e Scatters ficam e caem, red_orb cresce +tamanho', () => {
  const grid = gridFrom([
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'J J X J J',
    'T T R T T',
  ]);
  const fill = queueFill(['P', 'C', 'P', 'C', 'C', 'P', 'C', 'P']);
  const res = resolveCascades(stateFrom(grid), { mode: 'base', baseBet: 1, fill });
  assert.equal(res.cascades.length, 2);
  assert.equal(fill.remaining(), 0);
  const [s1, s2] = res.cascades;

  assert.deepStrictEqual(summarize(s1.clusters), [
    { symbol: 'ten', size: 5, positions: ['0:5', '1:5', '2:5', '3:5', '4:5'] },
  ]);
  assert.equal(s1.clusters[0].win, clusterPay('ten', 5)); // red_orb a 1×
  assert.deepStrictEqual(s1.orbGrowth, [{ uid: 18, symbol: 'red_orb', col: 2, row: 5, before: 1, after: 6 }]);
  assert.deepStrictEqual(
    s1.removed.map((r) => [r.uid, r.symbol]),
    [
      [6, 'ten'],
      [12, 'ten'],
      [24, 'ten'],
      [30, 'ten'],
    ],
  );
  assert.equal(s1.falls.length, 20); // 4 colunas × 5 Células, 1 linha cada
  assert.ok(s1.falls.every((f) => f.toRow === f.fromRow + 1 && f.col !== 2));
  assert.deepStrictEqual(
    s1.spawns.map((s) => [s.uid, s.col, s.toRow, s.spawnRow]),
    [
      [31, 0, 0, -1],
      [32, 1, 0, -1],
      [33, 3, 0, -1],
      [34, 4, 0, -1],
    ],
  );

  // 2.º passo: os `jack` caíram para a linha 5 e ligam-se à red_orb (já a 6×).
  assert.deepStrictEqual(s1.gridAfter, s2.gridBefore);
  assert.deepStrictEqual(summarize(s2.clusters), [
    { symbol: 'jack', size: 5, positions: ['0:5', '1:5', '2:5', '3:5', '4:5'] },
  ]);
  assert.equal(s2.clusters[0].orbProduct, 6);
  assert.equal(s2.clusters[0].win, roundCoins(clusterPay('jack', 5) * 6));
  assert.deepStrictEqual(s2.orbGrowth, [{ uid: 18, symbol: 'red_orb', col: 2, row: 5, before: 6, after: 11 }]);

  for (const step of res.cascades) {
    assert.ok(step.removed.every((r) => PAYING.has(r.symbol)), 'orbs e Scatters nunca são removidos');
  }
  const final = res.state.grid;
  assert.equal(final[2][5].symbol, 'red_orb');
  assert.equal(final[2][5].orbMultiplier, 11);
  assert.equal(final[2][4].uid, 17);
  assert.equal(final[2][4].symbol, 'scatter');
  assert.deepStrictEqual(findClusters(final), []);
  assert.equal(res.rawWin, roundCoins(clusterPay('ten', 5) + roundCoins(clusterPay('jack', 5) * 6)));
  // Fill: com a red_orb na Grelha, todos os pedidos têm redOrbOnGrid.
  assert.ok(fill.requests.every((r) => r.redOrbOnGrid === true && r.blueOrbOnGrid === false));
  assert.ok(fill.requests.every((r) => r.mode === 'base'));
});

// ---------------------------------------------------------------------------
// Soul Orbs
// ---------------------------------------------------------------------------

test('Soul Orbs: red +1 por Célula, blue +1 por Cluster, produto no mesmo Cluster, clamp 9.999', () => {
  const redGrid = (red) =>
    gridFrom([
      '. . . . .',
      '. . . . .',
      '. . . . .',
      '. . . . .',
      `T ${red} . . .`,
      'T T T T T',
    ]);
  const red = applyCascadeStep(stateFrom(redGrid('R')), {
    mode: 'base',
    baseBet: 1,
    fill: queueFill(Array(6).fill('P')),
  }).step;
  assert.equal(red.clusters[0].size, 7);
  assert.equal(red.clusters[0].win, clusterPay('ten', 7)); // paga a 1×
  assert.deepStrictEqual(red.orbGrowth.map((g) => [g.before, g.after]), [[1, 8]]);

  const clamped = applyCascadeStep(stateFrom(redGrid('R9995')), {
    mode: 'base',
    baseBet: 1,
    fill: queueFill(Array(6).fill('P')),
  }).step;
  assert.equal(clamped.clusters[0].orbProduct, 9995);
  assert.deepStrictEqual(clamped.orbGrowth.map((g) => [g.before, g.after]), [[9995, CAP]]);

  const both = applyCascadeStep(
    stateFrom(
      gridFrom([
        '. . . . .',
        '. . . . .',
        '. . . . .',
        '. . . . .',
        'T . . . .',
        'T R3 B2 T T',
      ]),
    ),
    { mode: 'base', baseBet: 1, fill: queueFill(Array(4).fill('P')) },
  ).step;
  assert.equal(both.clusters.length, 1);
  const [cluster] = both.clusters;
  assert.equal(cluster.size, 6);
  assert.equal(cluster.orbProduct, 6);
  assert.deepStrictEqual(
    cluster.orbs.map((o) => [o.symbol, o.multiplier]),
    [
      ['red_orb', 3],
      ['blue_orb', 2],
    ],
  );
  assert.equal(cluster.win, roundCoins(clusterPay('ten', 6) * 6));
  assert.deepStrictEqual(
    both.orbGrowth.map((g) => [g.symbol, g.before, g.after]),
    [
      ['red_orb', 3, 9],
      ['blue_orb', 2, 3],
    ],
  );
});

test('Soul Orbs: máximo 1 red_orb e 1 blue_orb no base (pedidos ao fill montado à mão)', () => {
  const grid = gridFrom([
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. R . . .',
  ]);
  // A blue_orb sai no 1.º spawn; os pedidos seguintes já a indicam na Grelha.
  const fill = queueFill(['B', 'P', 'C']);
  const g = applyGravity(grid, new Set(['0:0', '0:1', '0:2']), fill, 31, 'base');
  assert.deepStrictEqual(
    fill.requests.map((r) => [r.toRow, r.redOrbOnGrid, r.blueOrbOnGrid]),
    [
      [2, true, false],
      [1, true, true],
      [0, true, true],
    ],
  );
  assert.equal(countSymbol(g.grid, 'blue_orb'), 1);
  assert.equal(g.grid[0][2].orbMultiplier, 1);

  // Removendo a única red_orb, o pedido seguinte volta a permiti-la.
  const fill2 = queueFill(['P']);
  applyGravity(grid, new Set(['1:5']), fill2, 31, 'base');
  assert.equal(fill2.requests[0].redOrbOnGrid, false);
});

// ---------------------------------------------------------------------------
// Underworld
// ---------------------------------------------------------------------------

test('Underworld: incremento por coluna (ativa ou inativa) com clamp', () => {
  const columns = [col(0, false), col(2, true), col(9998, false), col(0, false), col(0, false)];
  const r = applyColumnIncrements(columns, [
    { col: 0, row: 5 },
    { col: 0, row: 4 },
    { col: 1, row: 2 },
    { col: 2, row: 1 },
    { col: 2, row: 0 },
    { col: 2, row: 3 },
  ]);
  assert.deepStrictEqual(r.columns, [col(2, false), col(3, true), col(CAP, false), col(0, false), col(0, false)]);
  assert.deepStrictEqual(r.increments, [
    { col: 0, amount: 2, before: 0, after: 2 },
    { col: 1, amount: 1, before: 2, after: 3 },
    { col: 2, amount: 3, before: 9998, after: CAP },
  ]);
  assert.deepStrictEqual(columns[0], col(0, false), 'não muta o argumento');
});

test('Underworld: anubis_mult multiplica (coluna a 0 fica 0), Green Orb +3 e ordem col/row', () => {
  const columns = [col(4, true), col(0, false), col(5000, true), col(1, true), col(0, false)];
  const specials = [
    { uid: 9, col: 3, row: 2, symbol: 'green_orb' }, // coluna já ativa: nada
    { uid: 8, col: 2, row: 1, symbol: 'anubis_mult', modifierValue: 3 }, // clamp
    { uid: 7, col: 1, row: 4, symbol: 'anubis_mult', modifierValue: 3 }, // 0 × 3 = 0
    { uid: 6, col: 1, row: 0, symbol: 'green_orb' }, // ativa a coluna 1
    { uid: 5, col: 0, row: 3, symbol: 'anubis_mult', modifierValue: 3 }, // 4 × 3 = 12
  ];
  const r = applyUnderworldModifiers(columns, specials, 3);
  assert.deepStrictEqual(
    r.applications.map((a) => a.uid),
    [5, 6, 7, 8, 9],
  );
  assert.deepStrictEqual(r.columns, [col(12, true), col(0, true), col(CAP, true), col(1, true), col(0, false)]);
  assert.equal(r.activationsUsed, 4);
  assert.equal(r.freeSpinsAwarded, MATH_CONFIG.greenOrbFreeSpins);
  assert.deepStrictEqual(
    r.applications.map((a) => [a.activated, a.freeSpinsAwarded]),
    [
      [false, 0],
      [true, 3],
      [false, 0],
      [false, 0],
      [false, 0],
    ],
  );
  assert.deepStrictEqual(r.applications[1].columnBefore, col(0, false));
  assert.deepStrictEqual(r.applications[1].columnAfter, col(0, true));
});

test('Underworld: Green Orb com máximo de 5 ativações (colunas e contador)', () => {
  const greens = [
    { uid: 1, col: 0, row: 3, symbol: 'green_orb' },
    { uid: 2, col: 1, row: 3, symbol: 'green_orb' },
    { uid: 3, col: 2, row: 3, symbol: 'green_orb' },
    { uid: 4, col: 2, row: 0, symbol: 'green_orb' },
    { uid: 5, col: 3, row: 3, symbol: 'green_orb' },
    { uid: 6, col: 4, row: 3, symbol: 'green_orb' },
  ];
  const r = applyUnderworldModifiers(initialColumns(), greens, 0);
  assert.equal(r.activationsUsed, 5);
  assert.equal(r.freeSpinsAwarded, 15);
  assert.ok(r.columns.every((c) => c.active));
  // Na coluna 2, a Green Orb da linha 0 ativa e a da linha 3 já não faz nada.
  assert.deepStrictEqual(
    r.applications.map((a) => [a.uid, a.activated]),
    [
      [1, true],
      [2, true],
      [4, true],
      [3, false],
      [5, true],
      [6, true],
    ],
  );

  // Com 4 ativações já usadas, só mais 1 coluna ativa, mesmo com colunas inativas.
  const limited = applyUnderworldModifiers(initialColumns(), greens.slice(0, 2), 4);
  assert.equal(limited.activationsUsed, 5);
  assert.equal(limited.freeSpinsAwarded, 3);
  assert.deepStrictEqual(
    limited.columns.map((c) => c.active),
    [true, false, false, false, false],
  );
});

test('Underworld: especiais → pagamento com a soma só dos ativos → incremento, no mesmo passo', () => {
  const grid = gridFrom([
    'M3 G . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T T',
  ]);
  const columns = [col(2, true), col(4, false), col(9, false), col(0, false), col(0, false)];
  const fill = queueFill(['P', 'C', 'C', 'P', 'N', 'P', 'N']);
  const r = applyCascadeStep(stateFrom(grid, { columns }), { mode: 'underworld', baseBet: 1, fill });
  const uw = r.step.underworld;
  assert.deepStrictEqual(
    uw.specialsApplied.map((a) => [a.symbol, a.columnBefore, a.columnAfter]),
    // Passo com clusters: só a Green Orb se aplica já; o Anubis espera pelo incremento.
    [['green_orb', col(4, false), col(4, true)]],
  );
  // Fator = 2 + 4 (a coluna 2 a 9× está inativa e não conta).
  assert.equal(uw.columnFactor, 6);
  assert.deepStrictEqual(uw.columnsBeforePay, [col(2, true), col(4, true), col(9, false), col(0, false), col(0, false)]);
  assert.equal(r.step.clusters[0].columnFactor, 6);
  assert.equal(r.step.clusters[0].orbProduct, 1);
  assert.deepStrictEqual(r.step.clusters[0].orbs, []);
  assert.equal(r.step.clusters[0].win, roundCoins(clusterPay('ten', 5) * 6));
  assert.deepStrictEqual(r.step.orbGrowth, []);
  assert.deepStrictEqual(uw.columnsAfter, [col(3, true), col(5, true), col(10, false), col(1, false), col(1, false)]);
  assert.equal(r.freeSpinsAwarded, 3);
  assert.equal(r.state.activationsUsed, 1);
  // Ordem fiel: o Anubis (uid 1) fica na Grelha por aplicar e só multiplica a coluna depois
  // do +1× deste passo (3× × 3 = 9×, nunca 3× sobre o valor antigo).
  const anubisRow = r.state.grid[0].findIndex((c) => c.uid === 1);
  assert.equal(r.state.grid[0][anubisRow]?.symbol, 'anubis_mult');
  assert.ok(!r.state.appliedSpecialUids.includes(1));
  const later = applyUnderworldModifiers(
    r.state.columns,
    [{ uid: 1, col: 0, row: anubisRow, symbol: 'anubis_mult', modifierValue: 3 }],
    r.state.activationsUsed,
  );
  assert.deepStrictEqual(later.applications[0].columnBefore, col(3, true));
  assert.deepStrictEqual(later.applications[0].columnAfter, col(9, true));
  // Os especiais já aplicados saem com a remoção do passo.
  assert.deepStrictEqual(
    r.step.removed.map((x) => [x.uid, x.symbol]),
    [
      [6, 'ten'],
      [7, 'green_orb'],
      [12, 'ten'],
      [18, 'ten'],
      [24, 'ten'],
      [30, 'ten'],
    ],
  );
  assert.deepStrictEqual(r.state.appliedSpecialUids, []);
  assert.ok(fill.requests.every((q) => q.mode === 'underworld'));

  // Sem colunas ativas (ou soma 0) o fator é 1.
  for (const cols of [initialColumns(), [col(0, true), col(0, true), col(7, false), col(0, false), col(0, false)]]) {
    const plain = applyCascadeStep(
      stateFrom(
        gridFrom(['. . . . .', '. . . . .', '. . . . .', '. . . . .', '. . . . .', 'T T T T T']),
        { columns: cols },
      ),
      { mode: 'underworld', baseBet: 1, fill: queueFill(Array(5).fill('P')) },
    );
    assert.equal(plain.step.underworld.columnFactor, 1);
    assert.equal(plain.step.clusters[0].win, clusterPay('ten', 5));
  }
});

test('Underworld: trailingSpecials aplica a Green Orb que cai na última cascata', () => {
  const grid = gridFrom(['. . . . .', '. . . . .', '. . . . .', '. . . . .', '. . . . .', 'T T T T T']);
  const fill = queueFill(['G', 'P', 'C', 'P', 'C']);
  const res = resolveCascades(stateFrom(grid), { mode: 'underworld', baseBet: 1, fill });
  assert.equal(res.cascades.length, 1);
  assert.equal(res.cascades[0].underworld.columnFactor, 1);
  assert.deepStrictEqual(res.cascades[0].underworld.columnsAfter, Array(5).fill(col(1, false)));
  assert.equal(res.trailingSpecials.length, 1);
  const [t] = res.trailingSpecials;
  assert.deepStrictEqual([t.uid, t.symbol, t.col, t.row, t.activated, t.freeSpinsAwarded], [31, 'green_orb', 0, 0, true, 3]);
  assert.deepStrictEqual(t.columnBefore, col(1, false));
  assert.deepStrictEqual(t.columnAfter, col(1, true));
  assert.equal(res.freeSpinsAwarded, 3);
  assert.equal(res.state.activationsUsed, 1);
  assert.deepStrictEqual(res.state.appliedSpecialUids, [31]);
  assert.equal(res.state.grid[0][0].symbol, 'green_orb', 'fica na Grelha sem novo efeito');
});

test('Underworld: applyCascadeStep lança RangeError com Soul Orbs ou Scatters na Grelha', () => {
  for (const bad of ['R', 'B', 'X']) {
    const grid = gridFrom(['. . . . .', '. . . . .', `. . ${bad} . .`, '. . . . .', '. . . . .', 'T T T T T']);
    assert.throws(
      () => applyCascadeStep(stateFrom(grid), { mode: 'underworld', baseBet: 1, fill: queueFill(Array(5).fill('P')) }),
      RangeError,
      bad,
    );
  }
});

test('Underworld: green_orb nunca cai em colunas já ativas (grelha inicial e spawns de cascata)', () => {
  // 1) Grelha inicial + cascatas com colunas parcialmente ativas (0, 2, 4 ativas; 1, 3 inativas)
  const partialCols = [col(3, true), col(0, false), col(7, true), col(2, false), col(10, true)];
  let inactiveGreens = 0;
  for (let i = 0; i < 400; i++) {
    const spin = resolveUnderworldSpin({
      baseBet: 1,
      seed: `hoa-uw-partial-${i}`,
      columns: partialCols,
    });
    for (let c = 0; c < GRID_COLS; c++) {
      if (partialCols[c].active) {
        for (let r = 0; r < GRID_ROWS; r++) {
          assert.notEqual(
            spin.initialGrid[c][r].symbol,
            'green_orb',
            `seed ${i} col ${c} row ${r}: green_orb inicial em coluna ativa`,
          );
        }
      } else {
        for (let r = 0; r < GRID_ROWS; r++) {
          if (spin.initialGrid[c][r].symbol === 'green_orb') inactiveGreens += 1;
        }
      }
    }
    for (const step of spin.cascades) {
      const activeAtSpawn = step.underworld.columnsBeforePay;
      for (const sp of step.spawns) {
        if (activeAtSpawn[sp.col].active) {
          assert.notEqual(
            sp.symbol,
            'green_orb',
            `seed ${i} cascade ${step.cascadeIndex} col ${sp.col}: green_orb spawn em coluna ativa`,
          );
        }
      }
    }
  }
  assert.ok(inactiveGreens > 0, 'colunas inativas continuam a poder receber green_orb');

  // 2) Todas as 5 colunas ativas: zero green_orb na grelha inicial e em todos os spawns de cascata
  const allActive = Array.from({ length: GRID_COLS }, (_, c) => col(c + 1, true));
  let totalCascadeSpawns = 0;
  for (let i = 0; i < 400; i++) {
    const spin = resolveUnderworldSpin({
      baseBet: 1,
      seed: `hoa-uw-all-active-${i}`,
      columns: allActive,
      activationsUsed: 5,
    });
    for (const g of gridsOf(spin)) {
      assert.equal(countSymbol(g, 'green_orb'), 0, `seed ${i}: green_orb com todas as 5 colunas ativas`);
    }
    for (const step of spin.cascades) {
      totalCascadeSpawns += step.spawns.length;
      for (const sp of step.spawns) {
        assert.notEqual(sp.symbol, 'green_orb', `seed ${i}: spawn green_orb com todas as 5 colunas ativas`);
      }
    }
  }
  assert.ok(totalCascadeSpawns > 0, 'os 400 spins exercitaram spawns de cascata');

  // 3) Coluna ativada durante o próprio passo de cascata recebe columnActive: true no pedido ao fill
  const grid = gridFrom([
    'G . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T T',
  ]);
  const cols = [col(2, false), col(5, true), col(0, false), col(0, false), col(0, false)];
  const fill = queueFill(['P', 'P', 'C', 'N', 'P', 'C']);
  applyCascadeStep(stateFrom(grid, { columns: cols }), { mode: 'underworld', baseBet: 1, fill });
  for (const req of fill.requests) {
    assert.equal(
      req.columnActive,
      req.col === 0 || req.col === 1,
      `col ${req.col} esperava columnActive=${req.col === 0 || req.col === 1}`,
    );
  }
});

test('Underworld: anubis_mult em coluna inativa multiplica valor mas nunca ativa nem conta nos ganhos até cair green_orb', () => {
  // 1) Multiplicador numa coluna inativa (4× -> 12×) e numa coluna inativa a 0× (0× -> 0×):
  //    mantém active === false, não soma +3 FS e não multiplica o cluster vencedor.
  const gridWithMult = gridFrom([
    '. M3 M5 . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T T',
  ]);
  const colsBefore = [col(0, false), col(4, false), col(0, false), col(0, false), col(0, false)];
  const fill1 = queueFill(['P', 'C', 'N', 'P', 'C', 'N', 'P']);
  const step1 = applyCascadeStep(stateFrom(gridWithMult, { columns: colsBefore }), {
    mode: 'underworld',
    baseBet: 1,
    fill: fill1,
  });

  const uw1 = step1.step.underworld;
  assert.equal(step1.freeSpinsAwarded, 0);
  assert.equal(step1.state.activationsUsed, 0);
  // Passo com cluster: os Anubis ficam pendentes até depois do incremento deste passo.
  assert.deepStrictEqual(uw1.specialsApplied, []);
  // Nenhuma coluna está ativa, logo columnFactor = 1 e o cluster paga apenas tablePay.
  assert.equal(uw1.columnFactor, 1);
  assert.equal(step1.step.clusters[0].columnFactor, 1);
  assert.equal(step1.step.clusters[0].win, clusterPay('ten', 5));
  assert.deepStrictEqual(uw1.columnsBeforePay, colsBefore);
  // Após o incremento (+1× por símbolo removido), a coluna 1 passa a 5× mas continua inativa.
  assert.deepStrictEqual(uw1.columnsAfter, [
    col(1, false),
    col(5, false),
    col(1, false),
    col(1, false),
    col(1, false),
  ]);
  assert.ok(step1.state.columns.every((c) => !c.active));
  // Como a coluna 1 continua inativa, o pedido ao fill mantém columnActive: false (pode receber green_orb).
  assert.ok(fill1.requests.every((req) => req.columnActive === false));

  // Na avaliação seguinte os Anubis multiplicam as colunas já incrementadas (5× -> 15×, 1× -> 5×),
  // sem ativar colunas nem atribuir FS.
  const pendingMults = [];
  step1.state.grid.forEach((column, c) =>
    column.forEach((cell, row) => {
      if (cell.symbol === 'anubis_mult') {
        pendingMults.push({ uid: cell.uid, col: c, row, symbol: cell.symbol, modifierValue: cell.modifierValue });
      }
    }),
  );
  const mults = applyUnderworldModifiers(step1.state.columns, pendingMults, 0);
  assert.deepStrictEqual(
    mults.applications.map((a) => [a.col, a.symbol, a.columnBefore, a.columnAfter, a.activated, a.freeSpinsAwarded]),
    [
      [1, 'anubis_mult', col(5, false), col(15, false), false, 0],
      [2, 'anubis_mult', col(1, false), col(5, false), false, 0],
    ],
  );
  assert.equal(mults.freeSpinsAwarded, 0);

  // 2) Só quando cai uma green_orb na coluna 1 é que esta ativa (+3 FS) e os 15× passam a multiplicar os ganhos.
  const gridWithGreen = gridFrom([
    '. G . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T T',
  ]);
  const fill2 = queueFill(['P', 'C', 'N', 'P', 'C', 'N']);
  const step2 = applyCascadeStep(
    stateFrom(gridWithGreen, { columns: mults.columns, activationsUsed: 0 }),
    { mode: 'underworld', baseBet: 1, fill: fill2 },
  );
  const uw2 = step2.step.underworld;
  assert.equal(step2.freeSpinsAwarded, MATH_CONFIG.greenOrbFreeSpins);
  assert.equal(step2.state.activationsUsed, 1);
  assert.deepStrictEqual(uw2.columnsBeforePay[1], col(15, true));
  assert.equal(uw2.columnFactor, 15);
  assert.equal(step2.step.clusters[0].win, roundCoins(clusterPay('ten', 5) * 15));
  // 3) Invariante em 200 sessões completas: anubis_mult nunca ativa uma coluna inativa nem atribui FS.
  let seenMultOnInactive = 0;
  for (let i = 0; i < 200; i++) {
    const sess = resolveUnderworldSession({ baseBet: 1, seed: `hoa-uw-mult-inactive-${i}` });
    for (const spin of sess.spins) {
      const allApps = [
        ...spin.cascades.flatMap((c) => c.underworld?.specialsApplied ?? []),
        ...spin.trailingSpecials,
      ];
      for (const app of allApps) {
        if (app.symbol !== 'green_orb') {
          if (!app.columnBefore.active) seenMultOnInactive += 1;
          assert.equal(
            app.columnAfter.active,
            app.columnBefore.active,
            `seed ${i} spin ${spin.spinIndex} col ${app.col}: anubis_mult alterou estado active`,
          );
          assert.equal(app.activated, false);
          assert.equal(app.freeSpinsAwarded, 0);
        }
      }
    }
  }
  assert.ok(seenMultOnInactive > 0, 'as 200 sessões exercitaram anubis_mult em colunas inativas');
});

// ---------------------------------------------------------------------------
// Judgment
// ---------------------------------------------------------------------------

test('Judgment: os 4 modificadores, epic em todas as colunas e clamp 9.999', () => {
  const s = createJudgmentState([1, 2, 3, 4, 5]);
  const snapshot = structuredClone(s);

  const a = resolveJudgmentRespin(s, drops({ 0: drop('skull', 5), 2: drop('anubis_skull', 3) }));
  assert.deepStrictEqual(a.step.topsAfter, [6, 2, 9, 4, 5]);
  assert.deepStrictEqual(a.step.topUpdates.map((u) => [u.kind, u.col, u.before, u.after]), [
    ['skull', 0, 1, 6],
    ['anubis_skull', 2, 3, 9],
  ]);
  assert.deepStrictEqual(s, snapshot, 'não muta o estado');

  // epic_skull na coluna 4 soma aos 5 Topos (incluindo os da esquerda).
  const b = resolveJudgmentRespin(s, drops({ 4: drop('epic_skull', 2) }));
  assert.deepStrictEqual(b.step.topsAfter, [3, 4, 5, 6, 7]);
  assert.ok(b.step.topUpdates.every((u) => u.sourceCol === 4 && u.kind === 'epic_skull'));

  const c = resolveJudgmentRespin(createJudgmentState([6000, 1, 2, 3, 4999]), drops({ 1: drop('epic_anubis_skull', 2) }));
  assert.deepStrictEqual(c.step.topsAfter, [CAP, 2, 4, 6, 9998]);

  // Ordem dentro da fase 1: skull da coluna 0 antes do epic da coluna 1.
  const d = resolveJudgmentRespin(s, drops({ 0: drop('skull', 5), 1: drop('epic_anubis_skull', 2) }));
  assert.deepStrictEqual(d.step.topsAfter, [12, 4, 6, 8, 10]);
  assert.deepStrictEqual(
    d.step.topUpdates.map((u) => u.order),
    [0, 1, 2, 3, 4, 5],
  );
});

test('Judgment: fases — epic da coluna 4 antes do ice da coluna 0; ice empilha no fundo sem mudar o Topo', () => {
  const s = createJudgmentState([1, 2, 3, 4, 5]);
  const phased = resolveJudgmentRespin(s, drops({ 0: drop('ice'), 4: drop('epic_skull', 10) }));
  assert.deepStrictEqual(phased.step.ice.map((e) => [e.col, e.value, e.toRow]), [[0, 11, 5]]);
  assert.equal(phased.step.topsAfter[0], 11);

  let state = s;
  const rows = [];
  for (let i = 0; i < 3; i++) {
    const r = resolveJudgmentRespin(state, drops({ 2: drop('ice') }), i);
    rows.push(r.step.ice[0].toRow);
    assert.deepStrictEqual(r.step.topsAfter, [1, 2, 3, 4, 5]);
    state = r.state;
  }
  assert.deepStrictEqual(rows, [5, 4, 3]);
  assert.deepStrictEqual(
    state.blocks[2].map((b) => (b === null ? null : [b.value, b.origin])),
    [null, null, null, [3, 'ice'], [3, 'ice'], [3, 'ice']],
  );
  assert.equal(boardMultiplier(state), 9);

  // Coluna cheia: o bloco é ignorado e não conta como especial.
  const full = createJudgmentState([1, 1, 1, 1, 1]);
  full.blocks[0] = Array.from({ length: 6 }, (_, r) => ({ uid: r + 1, value: 1, origin: 'ice' }));
  full.nextUid = 7;
  full.respinsLeft = 3;
  const f = resolveJudgmentRespin(full, drops({ 0: drop('ice') }));
  assert.equal(f.step.drops[0], null);
  assert.deepStrictEqual(f.step.ice, []);
  assert.equal(f.step.hadSpecial, false);
  assert.equal(f.step.respinsAfter, 2);
  assert.deepStrictEqual(f.state.blocks[0], full.blocks[0]);
});

test('Judgment: crusher soma e liberta a coluna; ignora colunas com menos de dois blocos; clamp', () => {
  const s = createJudgmentState([1, 1, 1, 1, 1]);
  s.blocks[1][5] = { uid: 1, value: 2, origin: 'ice' };
  s.blocks[1][4] = { uid: 2, value: 3, origin: 'ice' };
  s.blocks[1][3] = { uid: 3, value: 5, origin: 'crushed' };
  s.nextUid = 4;
  const r = resolveJudgmentRespin(s, drops({ 1: drop('crusher') }));
  assert.deepStrictEqual(r.state.blocks[1], [null, null, null, null, null, { uid: 5, value: 10, origin: 'crushed' }]);
  assert.equal(r.step.crushers.length, 1);
  assert.equal(r.step.crushers[0].destroyed.length, 3);
  assert.equal(r.step.crushers[0].clamped, false);
  assert.equal(boardMultiplier(r.state), 10);
  // O espaço libertado volta a receber ice na linha 4.
  const next = resolveJudgmentRespin(r.state, drops({ 1: drop('ice') }));
  assert.equal(next.step.ice[0].toRow, 4);

  const empty = createJudgmentState([1, 1, 1, 1, 1]);
  empty.respinsLeft = 1;
  empty.blocks[1][5] = { uid: 1, value: 3, origin: 'ice' };
  empty.nextUid = 2;
  const e = resolveJudgmentRespin(empty, drops({ 0: drop('crusher'), 1: drop('crusher') }));
  assert.deepStrictEqual(e.step.crushers, []);
  assert.deepStrictEqual(e.state.blocks, empty.blocks);
  assert.equal(e.step.hadSpecial, false);
  assert.equal(e.step.respinsAfter, 0);

  const big = createJudgmentState([1, 1, 1, 1, 1]);
  big.blocks[0][5] = { uid: 1, value: MATH_CONFIG.judgmentBlockCap, origin: 'crushed' };
  big.blocks[0][4] = { uid: 2, value: CAP, origin: 'ice' };
  big.nextUid = 3;
  const c = resolveJudgmentRespin(big, drops({ 0: drop('crusher') }));
  assert.equal(c.state.blocks[0][5].value, MATH_CONFIG.judgmentBlockCap);
  assert.equal(c.step.crushers[0].clamped, true);
});

test('Judgment: reposição a 3 e fim após 3 Respins só com blank', () => {
  let state = createJudgmentState([1, 2, 3, 4, 5]);
  state = { ...state, respinsLeft: 1 };
  const reset = resolveJudgmentRespin(state, drops({ 3: drop('skull', 1) }));
  assert.equal(reset.step.respinsAfter, 3);
  let s = reset.state;
  const left = [];
  for (let i = 0; i < 3; i++) {
    const r = resolveJudgmentRespin(s, drops());
    assert.equal(r.step.hadSpecial, false);
    left.push(r.step.respinsAfter);
    s = r.state;
  }
  assert.deepStrictEqual(left, [2, 1, 0]);
});

test("Judgment: Sessão com drops em guião — 'grid_full', 'safety_limit' e 'max_win' imediato", () => {
  const full = resolveJudgmentSession({
    baseBet: 1,
    rng: scriptedJudgmentRng('jd-ice', 'ice'),
    initialTops: [1, 2, 3, 4, 5],
  });
  assert.equal(full.endReason, 'grid_full');
  assert.equal(full.respins.length, 6);
  assert.equal(persistentCount(full.finalState.blocks), 30);
  assert.equal(full.boardMultiplier, 90);
  assert.equal(full.totalWin, 90);
  assert.equal(full.cappedAtMaxWin, false);
  assert.deepStrictEqual(
    full.respins.map((r) => r.seed),
    Array.from({ length: 6 }, (_, i) => `jd-ice::judgment:${i}`),
  );

  const safety = resolveJudgmentSession({
    baseBet: 1,
    rng: scriptedJudgmentRng('jd-skull', 'skull'),
    initialTops: [1, 2, 3, 4, 5],
  });
  assert.equal(safety.endReason, 'safety_limit');
  assert.equal(safety.respins.length, MATH_CONFIG.judgmentMaxRespins);
  assert.equal(safety.totalWin, 0);

  // Topos altos: o 1.º Respin já passa o teto; a Sessão fecha nesse Respin.
  const high = Array(5).fill(CAP);
  const max = resolveJudgmentSession({ baseBet: 1, rng: scriptedJudgmentRng('jd-max', 'ice'), initialTops: high });
  assert.deepStrictEqual([max.endReason, max.respins.length, max.totalWin, max.cappedAtMaxWin], ['max_win', 1, 10_000, true]);
  assert.equal(max.respins[0].rawTotalWin, 5 * CAP);
  const small = resolveJudgmentSession({
    baseBet: 1,
    rng: scriptedJudgmentRng('jd-small', 'ice'),
    initialTops: high,
    remainingWinCap: 7.5,
  });
  assert.deepStrictEqual([small.endReason, small.respins.length, small.totalWin, small.sessionCap], ['max_win', 1, 7.5, 7.5]);
});

test('Judgment: os 5 multiplicadores de topo começam sempre em [1, 1, 1, 1, 1] (sessão, compra e estado inicial)', () => {
  const defaultState = createJudgmentState();
  assert.deepStrictEqual(defaultState.tops, [1, 1, 1, 1, 1]);
  assert.equal(defaultState.respinsLeft, MATH_CONFIG.judgmentRespins);
  assert.equal(boardMultiplier(defaultState), 0);

  // 200 sessões livres de Judgment: sempre [1, 1, 1, 1, 1] no arranque e antes do Respin 1
  for (let i = 0; i < 200; i++) {
    const sess = resolveJudgmentSession({ baseBet: BET, seed: `hoa-jd-init-1x-${i}` });
    assert.deepStrictEqual(sess.initialTops, [1, 1, 1, 1, 1], `seed ${i}: initialTops`);
    assert.deepStrictEqual(sess.respins[0].topsBefore, [1, 1, 1, 1, 1], `seed ${i}: respin 0 topsBefore`);
    if (sess.respins[0].topUpdates.length === 0) {
      assert.deepStrictEqual(
        sess.respins[0].topsAfter,
        [1, 1, 1, 1, 1],
        `seed ${i}: sem modificadores no Respin 1, topos têm de continuar [1, 1, 1, 1, 1]`,
      );
    }
  }

  // Compras Judgment (200×) via resolveRound começam sempre em [1, 1, 1, 1, 1]
  for (let i = 0; i < 50; i++) {
    const r = resolveRound({ baseBet: BET, seed: `hoa-jd-buy-1x-${i}`, buy: 'judgment' });
    assert.equal(r.bonus.kind, 'judgment_session');
    assert.deepStrictEqual(r.bonus.initialTops, [1, 1, 1, 1, 1], `buy ${i}: initialTops`);
    assert.deepStrictEqual(r.bonus.respins[0].topsBefore, [1, 1, 1, 1, 1], `buy ${i}: respin 0 topsBefore`);
  }
});

test('Judgment: quatro Scatters naturais iniciam a 1× e só modificadores alteram os topos', () => {
  const { base, bonus } = resolveRound({ baseBet: BET, seed: 'hoa-calib-1:base:69298' });
  assert.equal(base.forceBonus, null);
  assert.equal(base.scatters.count, 4);
  assert.equal(bonus.kind, 'judgment_session');
  const tops = [1, 1, 1, 1, 1];
  assert.deepEqual(bonus.initialTops, tops);
  for (const respin of bonus.respins) {
    assert.deepEqual(respin.topsBefore, tops);
    for (const change of respin.topUpdates) {
      assert.ok(['skull', 'epic_skull', 'anubis_skull', 'epic_anubis_skull'].includes(change.kind));
      assert.equal(respin.drops[change.sourceCol].kind, change.kind);
      assert.equal(change.before, tops[change.col]);
      tops[change.col] = change.after;
    }
    assert.deepEqual(respin.topsAfter, tops);
  }
});

// ---------------------------------------------------------------------------
// Teto, validação e Ronda
// ---------------------------------------------------------------------------

test('Teto: remainingSessionCap nas fronteiras e tabela de effectiveWinCap', () => {
  assert.equal(remainingSessionCap(BET, 0), 20_000);
  assert.equal(remainingSessionCap(BET, 19_999.99), 0.01);
  assert.equal(remainingSessionCap(BET, 20_000), 0);
  assert.equal(remainingSessionCap(BET, 25_000), 0);
  assert.equal(remainingSessionCap(0.1, 0), 1000);
  assert.equal(remainingSessionCap(0.1, 999.99), 0.01);

  const table = [
    [undefined, 20_000],
    [Number.NaN, 20_000],
    [Number.POSITIVE_INFINITY, 20_000],
    [50_000, 20_000],
    [123.456, 123.46],
    [0, 0],
    [-1, 0],
    [Number.NEGATIVE_INFINITY, 0],
  ];
  for (const [input, expected] of table) {
    assert.equal(effectiveWinCap(BET, input), expected, String(input));
  }
});

test("Teto: fecho imediato das Sessões em 'max_win' com teto 0", () => {
  const uw = resolveUnderworldSession({ baseBet: BET, seed: 'hoa-close-uw', sessionWinSoFar: ROUND_CAP_BET });
  assert.deepStrictEqual([uw.sessionCap, uw.spins.length, uw.endReason, uw.totalWin, uw.cappedAtMaxWin], [0, 1, 'max_win', 0, true]);
  const free = resolveUnderworldSession({ baseBet: BET, seed: 'hoa-close-uw' });
  assert.deepStrictEqual(withoutPayout(uw.spins[0]), withoutPayout(free.spins[0]));

  const viaCap = resolveUnderworldSession({ baseBet: BET, seed: 'hoa-close-uw', remainingWinCap: -5 });
  assert.deepStrictEqual([viaCap.sessionCap, viaCap.spins.length, viaCap.endReason], [0, 1, 'max_win']);

  const jd = resolveJudgmentSession({ baseBet: BET, seed: 'hoa-close-jd', remainingWinCap: 0 });
  assert.deepStrictEqual([jd.sessionCap, jd.respins.length, jd.endReason, jd.totalWin, jd.cappedAtMaxWin], [0, 1, 'max_win', 0, true]);
  const jd2 = resolveJudgmentSession({ baseBet: BET, seed: 'hoa-close-jd', sessionWinSoFar: ROUND_CAP_BET + 1 });
  assert.deepStrictEqual([jd2.sessionCap, jd2.respins.length, jd2.endReason], [0, 1, 'max_win']);
});

test('resolveRound: base + bónus, sessionWinSoFar, custo da compra e bonusSkippedAtMaxWin', () => {
  const plain = resolveRound({ baseBet: BET, seed: 'hoa-round' });
  assert.deepStrictEqual(plain.base, resolveBaseSpin({ baseBet: BET, seed: 'hoa-round' }));
  assert.equal(plain.buy, null);
  assert.equal(plain.totalStake, BET);

  for (const [buy, kind, cost] of [
    ['underworld', 'underworld_session', MATH_CONFIG.buyUnderworldCostMultiplier],
    ['judgment', 'judgment_session', MATH_CONFIG.buyJudgmentCostMultiplier],
  ]) {
    const r = resolveRound({ baseBet: BET, seed: `hoa-round-${buy}`, buy });
    assert.equal(r.buy, buy);
    assert.equal(r.totalStake, BET * cost);
    assert.equal(r.base.forceBonus, buy);
    assert.equal(r.base.bonusTrigger, buy);
    assert.equal(r.bonus.kind, kind);
    assert.equal(r.bonus.sessionWinSoFar, r.base.totalWin);
    assert.equal(r.bonus.sessionCap, remainingSessionCap(BET, r.base.totalWin));
    assert.equal(r.bonus.seed, `hoa-round-${buy}::bonus`);
    assert.equal(r.totalWin, roundCoins(r.base.totalWin + r.bonus.totalWin));
    assert.equal(r.bonusSkippedAtMaxWin, false);
    assert.equal(r.metrics.kind, buy);

    // Teto da Ronda a 0: o spin base atinge o teto e a Sessão não é jogada.
    const skipped = resolveRound({ baseBet: BET, seed: `hoa-round-${buy}`, buy, remainingWinCap: 0 });
    assert.deepStrictEqual(
      [skipped.bonus, skipped.bonusSkippedAtMaxWin, skipped.totalWin, skipped.cappedAtMaxWin],
      [null, true, 0, true],
    );
  }
});

test('Validação: baseBet inválido e Topos inválidos lançam RangeError', () => {
  for (const baseBet of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => resolveBaseSpin({ baseBet, seed: 'x' }), RangeError);
    assert.throws(() => resolveUnderworldSession({ baseBet, seed: 'x' }), RangeError);
    assert.throws(() => resolveJudgmentSession({ baseBet, seed: 'x' }), RangeError);
  }
  assert.throws(() => createJudgmentState([1, 2, 3]), RangeError);
  assert.throws(() => createJudgmentState([1, 2, 3, 4, Number.NaN]), RangeError);
  assert.throws(() => resolveJudgmentSession({ baseBet: 1, seed: 'x', initialTops: [1, 2, 3, 4, -1] }), RangeError);
});

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

test('Property 1: Tabela de pagamentos bem formada', () => {
  // Feature: hand-of-anubis-engine, Property 1: Tabela de pagamentos bem formada
  const bounds = [
    [LOW_SYMBOLS, 0.1, 15],
    [HIGH_SYMBOLS, 0.3, 60],
  ];
  for (const [symbols, min, max] of bounds) {
    for (const s of symbols) {
      const row = PAYTABLE[s];
      assert.equal(row.length, 7, s);
      for (let i = 0; i < 7; i++) {
        assert.ok(row[i] >= min && row[i] <= max, `${s}[${i}] = ${row[i]}`);
        if (i > 0) assert.ok(row[i] > row[i - 1], `${s} não é estritamente crescente em ${i}`);
      }
      for (let n = 0; n <= 30; n++) {
        assert.equal(clusterPay(s, n), n < 5 ? 0 : row[Math.min(n, 11) - 5], `${s} n=${n}`);
      }
    }
  }
  assert.equal(Object.keys(PAYTABLE).length, 10);
});

/** Verificador independente: componentes ortogonais por símbolo sobre `s` ou Wild, ≥ 5. */
function referenceClusterKeys(grid) {
  const out = [];
  for (const s of PAYING_SYMBOLS) {
    const seen = new Set();
    for (let c = 0; c < GRID_COLS; c++) {
      for (let r = 0; r < GRID_ROWS; r++) {
        if (grid[c][r].symbol !== s || seen.has(`${c}:${r}`)) continue;
        const comp = [];
        const stack = [[c, r]];
        seen.add(`${c}:${r}`);
        while (stack.length > 0) {
          const [cc, rr] = stack.pop();
          comp.push(`${cc}:${rr}`);
          for (const [dc, dr] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nc = cc + dc;
            const nr = rr + dr;
            if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
            const k = `${nc}:${nr}`;
            const sym = grid[nc][nr].symbol;
            if (!seen.has(k) && (sym === s || WILDS.has(sym))) {
              seen.add(k);
              stack.push([nc, nr]);
            }
          }
        }
        if (comp.length >= 5) out.push(`${s}|${comp.sort().join(',')}`);
      }
    }
  }
  return out.sort();
}

/** Grelhas variadas a partir de seeds: base, Underworld e misturas com vários Wilds e especiais. */
function propertyGrid(i) {
  const base = resolveBaseSpin({ baseBet: 1, seed: `hoa-p2-${i}` }).initialGrid;
  const uw = resolveUnderworldSpin({ baseBet: 1, seed: `hoa-p2-${i}` }).initialGrid;
  if (i % 4 === 0) return base;
  if (i % 4 === 1) return uw;
  let uid = 1;
  return base.map((column, c) =>
    column.map((cell, r) => {
      const u = uw[c][r];
      const idx = PAYING_SYMBOLS.indexOf(u.symbol);
      let symbol;
      if (UNDERWORLD_SPECIALS.has(u.symbol)) symbol = u.symbol;
      else if (i % 4 === 2 && idx <= 1) symbol = idx === 0 ? 'red_orb' : 'blue_orb';
      else if (i % 4 === 3 && idx <= 3) symbol = idx % 2 === 0 ? 'blue_orb' : cell.symbol;
      else symbol = idx % 2 === 0 ? cell.symbol : u.symbol;
      return { uid: uid++, symbol };
    }),
  );
}

test('Property 2: Clusters válidos e maximais', () => {
  // Feature: hand-of-anubis-engine, Property 2: Clusters válidos e maximais
  for (let i = 0; i < 200; i++) {
    const grid = propertyGrid(i);
    const clusters = findClusters(grid);
    const label = `grelha ${i}`;
    for (const cl of clusters) {
      const inCluster = new Set(keys(cl.positions));
      assert.equal(cl.size, cl.positions.length, label);
      assert.ok(cl.size >= 5, label);
      assert.ok(cl.symbolPositions.length >= 1, label);
      assert.deepStrictEqual(
        [...keys(cl.symbolPositions), ...keys(cl.wildPositions)].sort(),
        [...inCluster].sort(),
        label,
      );
      for (const p of cl.positions) {
        const sym = grid[p.col][p.row].symbol;
        assert.ok(sym === cl.symbol || WILDS.has(sym), `${label}: ${sym} em Cluster de ${cl.symbol}`);
      }
      // Ligado: BFS dentro das posições do Cluster alcança todas.
      const reached = new Set([key(cl.positions[0])]);
      const queue = [cl.positions[0]];
      while (queue.length > 0) {
        const p = queue.shift();
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const k = `${p.col + dc}:${p.row + dr}`;
          if (inCluster.has(k) && !reached.has(k)) {
            reached.add(k);
            queue.push({ col: p.col + dc, row: p.row + dr });
          }
        }
      }
      assert.equal(reached.size, cl.size, `${label}: Cluster não ligado`);
      // Maximal: nenhum vizinho do símbolo ou Wild fica de fora.
      for (const p of cl.positions) {
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nc = p.col + dc;
          const nr = p.row + dr;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
          const sym = grid[nc][nr].symbol;
          if (sym === cl.symbol || WILDS.has(sym)) {
            assert.ok(inCluster.has(`${nc}:${nr}`), `${label}: Cluster não maximal`);
          }
        }
      }
    }
    const engineKeys = clusters.map((c) => `${c.symbol}|${keys(c.positions).sort().join(',')}`).sort();
    assert.deepStrictEqual(engineKeys, referenceClusterKeys(grid), label);
  }
});

/** Reconstrói gridAfter a partir de gridBefore + orbGrowth + removed + falls + spawns. */
function replayStep(step, label) {
  const before = step.gridBefore;
  const growth = new Map(step.orbGrowth.map((g) => [g.uid, g.after]));
  const removedKeys = new Set(step.removed.map(key));
  for (const r of step.removed) {
    assert.equal(before[r.col][r.row].uid, r.uid, label);
    assert.equal(before[r.col][r.row].symbol, r.symbol, label);
  }
  const falls = new Map(step.falls.map((f) => [f.uid, f]));
  const out = Array.from({ length: GRID_COLS }, () => Array(GRID_ROWS).fill(null));
  let moved = 0;
  for (let c = 0; c < GRID_COLS; c++) {
    for (let r = 0; r < GRID_ROWS; r++) {
      if (removedKeys.has(`${c}:${r}`)) continue;
      const cell = { ...before[c][r] };
      if (growth.has(cell.uid)) cell.orbMultiplier = growth.get(cell.uid);
      const f = falls.get(cell.uid);
      let toRow = r;
      if (f !== undefined) {
        assert.deepStrictEqual([f.col, f.fromRow, f.symbol], [c, r, cell.symbol], label);
        assert.ok(f.toRow > f.fromRow, label);
        toRow = f.toRow;
        moved += 1;
      }
      assert.equal(out[c][toRow], null, label);
      out[c][toRow] = cell;
    }
  }
  assert.equal(moved, step.falls.length, label);
  for (const s of step.spawns) {
    assert.ok(s.spawnRow < 0, label);
    assert.equal(out[s.col][s.toRow], null, label);
    const cell = { uid: s.uid, symbol: s.symbol };
    if (WILDS.has(s.symbol)) cell.orbMultiplier = 1;
    if (s.modifierValue !== undefined) cell.modifierValue = s.modifierValue;
    out[s.col][s.toRow] = cell;
  }
  assert.ok(out.every((column) => column.every((cell) => cell !== null)), label);
  return out;
}

function assertGridShape(grid, label) {
  assert.equal(grid.length, GRID_COLS, label);
  for (const column of grid) assert.equal(column.length, GRID_ROWS, label);
  const uids = cellsOf(grid).map((c) => c.uid);
  assert.equal(new Set(uids).size, GRID_COLS * GRID_ROWS, `${label}: uids repetidos`);
}

/** Free Spins e spins base usados nas Properties 3 a 5 e 9. */
function* spinCases() {
  for (let i = 0; i < SEEDS; i++) {
    for (const fb of BASE_MODES) yield { label: `base ${fb ?? 'natural'} seed ${i}`, spin: baseSpin(i, fb), mode: 'base' };
    yield { label: `underworld seed ${i}`, spin: uwSpin(i), mode: 'underworld' };
  }
}

test('Property 3: Timeline reproduzível e grelha estável', () => {
  // Feature: hand-of-anubis-engine, Property 3: Timeline reproduzível e grelha estável
  for (const { label, spin, mode } of spinCases()) {
    const steps = spin.cascades;
    if (steps.length > 0) assert.deepStrictEqual(steps[0].gridBefore, spin.initialGrid, label);
    else assert.deepStrictEqual(spin.finalGrid, spin.initialGrid, label);
    for (let k = 0; k < steps.length; k++) {
      const step = steps[k];
      assert.equal(step.cascadeIndex, k, label);
      assert.deepStrictEqual(replayStep(step, `${label} passo ${k}`), step.gridAfter, `${label} passo ${k}`);
      if (k + 1 < steps.length) assert.deepStrictEqual(steps[k + 1].gridBefore, step.gridAfter, label);
      const payingRemoved = step.removed.filter((r) => PAYING.has(r.symbol));
      const union = new Set(step.clusters.flatMap((c) => keys(c.symbolPositions)));
      assert.deepStrictEqual(keys(payingRemoved).sort(), [...union].sort(), label);
      for (const r of step.removed) {
        assert.ok(!WILDS.has(r.symbol) && r.symbol !== 'scatter', `${label}: ${r.symbol} removido`);
        if (mode === 'base') assert.ok(PAYING.has(r.symbol), label);
        else assert.ok(PAYING.has(r.symbol) || UNDERWORLD_SPECIALS.has(r.symbol), label);
      }
    }
    if (steps.length > 0) assert.deepStrictEqual(steps[steps.length - 1].gridAfter, spin.finalGrid, label);
    for (const g of gridsOf(spin)) assertGridShape(g, label);
    assert.ok(Math.min(...cellsOf(spin.initialGrid).map((c) => c.uid)) === 1, `${label}: uid começa em 1`);
    if (steps.length < MATH_CONFIG.maxCascadesPerSpin) assert.deepStrictEqual(findClusters(spin.finalGrid), [], label);
  }
});

test('Property 4: Pagamentos e crescimento recalculáveis', () => {
  // Feature: hand-of-anubis-engine, Property 4: Pagamentos e crescimento recalculáveis
  for (const { label, spin, mode } of spinCases()) {
    let raw = 0;
    let cols = mode === 'underworld' ? spin.columnsBefore.map((c) => ({ ...c })) : null;
    let activations = mode === 'underworld' ? spin.activationsBefore : 0;
    const checkApplications = (apps) => {
      for (const a of apps) {
        assert.deepStrictEqual(a.columnBefore, cols[a.col], label);
        if (a.symbol === 'epic_anubis_mult') {
          cols = cols.map((c) => col(Math.min(CAP, c.multiplier * a.modifierValue), c.active));
          assert.deepStrictEqual(a.allMultipliersAfter, cols.map((c) => c.multiplier), label);
          assert.deepStrictEqual(a.columnAfter, cols[a.col], label);
          assert.equal(a.freeSpinsAwarded, 0, label);
          assert.equal(a.activated, false, label);
        } else if (a.symbol === 'anubis_mult') {
          assert.deepStrictEqual(a.columnAfter, col(Math.min(CAP, a.columnBefore.multiplier * a.modifierValue), a.columnBefore.active), label);
          assert.equal(a.activated, false, label);
        } else {
          const activates = !a.columnBefore.active && activations < MATH_CONFIG.maxColumnActivations;
          assert.equal(a.activated, activates, label);
          assert.deepStrictEqual(a.columnAfter, col(a.columnBefore.multiplier, a.columnBefore.active || activates), label);
          assert.equal(a.freeSpinsAwarded, activates ? MATH_CONFIG.greenOrbFreeSpins : 0, label);
          if (activates) activations += 1;
        }
        cols[a.col] = { ...a.columnAfter };
      }
    };

    for (const step of spin.cascades) {
      const before = step.gridBefore;
      let factor = 1;
      if (mode === 'underworld') {
        checkApplications(step.underworld.specialsApplied);
        assert.deepStrictEqual(step.underworld.columnsBeforePay, cols, label);
        factor = Math.max(1, cols.filter((c) => c.active).reduce((s, c) => s + c.multiplier, 0));
        assert.equal(step.underworld.columnFactor, factor, label);
      }
      const deltas = new Map();
      for (const w of step.clusters) {
        assert.equal(w.orbs.length, w.wildPositions.length, label);
        for (const o of w.orbs) {
          assert.equal(o.multiplier, before[o.col][o.row].orbMultiplier, label);
          assert.equal(o.uid, before[o.col][o.row].uid, label);
          deltas.set(o.uid, (deltas.get(o.uid) ?? 0) + (o.symbol === 'red_orb' ? w.size : 1));
        }
        const product = w.orbs.reduce((p, o) => p * o.multiplier, 1);
        assert.equal(w.orbProduct, product, label);
        assert.equal(w.columnFactor, factor, label);
        assert.equal(w.tablePay, clusterPay(w.symbol, w.size), label);
        assert.equal(w.win, roundCoins(clusterPay(w.symbol, w.size) * BET * product * factor), label);
      }
      assert.equal(step.stepWin, roundCoins(step.clusters.reduce((s, w) => s + w.win, 0)), label);
      assert.deepStrictEqual(step.orbGrowth.map((g) => g.uid).sort(), [...deltas.keys()].sort(), label);
      for (const g of step.orbGrowth) {
        assert.equal(g.before, before[g.col][g.row].orbMultiplier, label);
        assert.equal(g.after, Math.min(CAP, g.before + deltas.get(g.uid)), label);
        assert.ok(g.after <= CAP, label);
      }
      if (mode === 'underworld') {
        const counts = Array(GRID_COLS).fill(0);
        for (const r of step.removed) if (PAYING.has(r.symbol)) counts[r.col] += 1;
        const expected = [];
        for (let c = 0; c < GRID_COLS; c++) {
          if (counts[c] === 0) continue;
          const b = cols[c].multiplier;
          expected.push({ col: c, amount: counts[c], before: b, after: Math.min(CAP, b + counts[c]) });
          cols[c] = col(Math.min(CAP, b + counts[c]), cols[c].active);
        }
        assert.deepStrictEqual(step.underworld.increments, expected, label);
        assert.deepStrictEqual(step.underworld.columnsAfter, cols, label);
      }
      raw = roundCoins(raw + step.stepWin);
    }
    if (mode === 'underworld') {
      checkApplications(spin.trailingSpecials);
      assert.deepStrictEqual(spin.columnsAfter, cols, label);
      assert.equal(spin.activationsAfter, activations, label);
      assert.ok(spin.columnsAfter.every((c) => c.multiplier >= 0 && c.multiplier <= CAP), label);
    }
    assert.equal(spin.rawTotalWin, raw, label);
  }
});

test('Property 5: Geração por modo e ativação de bónus', () => {
  // Feature: hand-of-anubis-engine, Property 5: Geração por modo e ativação de bónus
  for (const { label, spin, mode } of spinCases()) {
    const grids = gridsOf(spin);
    if (mode === 'base') {
      for (const g of grids) {
        for (const cell of cellsOf(g)) assert.ok(BASE_ALLOWED.has(cell.symbol), `${label}: ${cell.symbol}`);
        assert.ok(countSymbol(g, 'red_orb') <= 1, `${label}: mais de 1 red_orb`);
        assert.ok(countSymbol(g, 'blue_orb') <= 1, `${label}: mais de 1 blue_orb`);
        for (const column of g) assert.ok(column.filter((c) => c.symbol === 'scatter').length <= 1, `${label}: 2 Scatters numa coluna`);
      }
      const count = countSymbol(spin.finalGrid, 'scatter');
      assert.equal(spin.scatters.count, count, label);
      assert.equal(spin.scatters.positions.length, count, label);
      const expected = count >= 4 ? 'judgment' : count === 3 ? 'underworld' : null;
      assert.equal(spin.bonusTrigger, expected, label);
      if (spin.forceBonus !== null) {
        const n = spin.forceBonus === 'underworld' ? 3 : 4;
        const initialCols = spin.initialGrid.map((column) => column.filter((c) => c.symbol === 'scatter').length);
        assert.equal(initialCols.reduce((a, b) => a + b, 0), n, label);
        assert.ok(initialCols.every((k) => k <= 1), label);
        assert.ok(spin.cascades.every((s) => s.spawns.every((x) => x.symbol !== 'scatter')), label);
        assert.equal(spin.bonusTrigger, spin.forceBonus, label);
      }
    } else {
      for (const g of grids) {
        for (const cell of cellsOf(g)) {
          assert.ok(UNDERWORLD_ALLOWED.has(cell.symbol), `${label}: ${cell.symbol} no Underworld`);
          if (cell.symbol === 'anubis_mult' || cell.symbol === 'epic_anubis_mult') assert.ok(Number.isFinite(cell.modifierValue) && cell.modifierValue > 0, label);
        }
      }
      for (const step of spin.cascades) {
        assert.deepStrictEqual(step.orbGrowth, [], label);
        for (const w of step.clusters) {
          assert.deepStrictEqual([w.orbs, w.wildPositions, w.orbProduct], [[], [], 1], label);
        }
      }
    }
  }
});

test('Property 6: Sessão de Underworld coerente', () => {
  // Feature: hand-of-anubis-engine, Property 6: Sessão de Underworld coerente
  for (let i = 0; i < SEEDS; i++) {
    const s = uwSession(i);
    const label = `sessão ${s.seed}`;
    assert.deepStrictEqual(s.spins[0].columnsBefore, initialColumns(), label);
    assert.equal(s.spins[0].activationsBefore, 0, label);
    assert.equal(s.spins[0].freeSpinsRemainingBefore, MATH_CONFIG.underworldInitialFreeSpins - 1, label);
    let acc = 0;
    for (let k = 0; k < s.spins.length; k++) {
      const spin = s.spins[k];
      assert.equal(spin.spinIndex, k, label);
      assert.equal(spin.seed, `${s.seed}::underworld:${k}`, label);
      if (k > 0) {
        const prev = s.spins[k - 1];
        assert.deepStrictEqual(spin.columnsBefore, prev.columnsAfter, label);
        assert.equal(spin.activationsBefore, prev.activationsAfter, label);
        assert.equal(spin.freeSpinsRemainingBefore, prev.freeSpinsRemainingAfter - 1, label);
      }
      assert.ok(spin.activationsAfter >= spin.activationsBefore, label);
      assert.ok(spin.activationsAfter <= MATH_CONFIG.maxColumnActivations, label);
      assert.equal(spin.columnsAfter.filter((c) => c.active).length, spin.activationsAfter, label);
      const awarded = [...spin.cascades.flatMap((x) => x.underworld.specialsApplied), ...spin.trailingSpecials].reduce(
        (n, a) => n + a.freeSpinsAwarded,
        0,
      );
      assert.equal(spin.freeSpinsAwarded, awarded, label);
      assert.equal(spin.freeSpinsAwarded, MATH_CONFIG.greenOrbFreeSpins * (spin.activationsAfter - spin.activationsBefore), label);
      assert.deepStrictEqual(s.columnsBySpin[k], spin.columnsAfter, label);
      acc = roundCoins(acc + spin.totalWin);
    }
    const last = s.spins[s.spins.length - 1];
    assert.deepStrictEqual(s.finalColumns, last.columnsAfter, label);
    assert.equal(s.freeSpinsPlayed, s.spins.length, label);
    assert.equal(s.columnsActivated, last.activationsAfter, label);
    assert.ok(s.spins.length <= 10 + 3 * MATH_CONFIG.maxColumnActivations, label);
    if (!s.cappedAtMaxWin) {
      assert.equal(s.endReason, 'free_spins_exhausted', label);
      assert.equal(last.freeSpinsRemainingAfter, 0, label);
      assert.equal(s.spins.length, MATH_CONFIG.underworldInitialFreeSpins + MATH_CONFIG.greenOrbFreeSpins * s.columnsActivated, label);
    }
    assert.equal(s.totalWin, acc, label);
    assert.ok(s.totalWin <= s.sessionCap, label);
  }
});

test('Property 7: Respin de Judgment coerente', () => {
  // Feature: hand-of-anubis-engine, Property 7: Respin de Judgment coerente
  for (let i = 0; i < SEEDS; i++) {
    const s = jdSession(i);
    const label = `sessão ${s.seed}`;
    assert.deepStrictEqual(s.respins[0].topsBefore, s.initialTops, label);
    assert.equal(s.respins[0].respinsBefore, MATH_CONFIG.judgmentRespins, label);
    assert.deepStrictEqual(s.initialTops, [1, 1, 1, 1, 1], label);
    for (let k = 0; k < s.respins.length; k++) {
      const r = s.respins[k];
      if (k > 0) {
        const prev = s.respins[k - 1];
        assert.deepStrictEqual(r.topsBefore, prev.topsAfter, label);
        assert.deepStrictEqual(r.blocksBefore, prev.blocksAfter, label);
        assert.equal(r.respinsBefore, prev.respinsAfter, label);
      }
      for (let c = 0; c < GRID_COLS; c++) {
        const full = r.blocksBefore[c].every((b) => b !== null);
        assert.equal(r.drops[c] === null, full, `${label} respin ${k} coluna ${c}`);
      }
      for (const column of r.blocksAfter) {
        let seenEmpty = false;
        for (let row = GRID_ROWS - 1; row >= 0; row--) {
          const b = column[row];
          if (b === null) {
            seenEmpty = true;
            continue;
          }
          assert.ok(!seenEmpty, `${label}: buraco na coluna`);
          assert.ok(b.origin === 'ice' || b.origin === 'crushed', label);
          assert.ok(b.value >= 0 && b.value <= MATH_CONFIG.judgmentBlockCap, label);
        }
      }
      assert.ok(r.topsAfter.every((t) => t >= 0 && t <= CAP), label);
      const hadSpecial = r.drops.some((d) => d !== null && d.kind !== 'blank');
      assert.equal(r.hadSpecial, hadSpecial, label);
      assert.equal(r.respinsAfter, hadSpecial ? MATH_CONFIG.judgmentRespins : r.respinsBefore - 1, label);
      assert.equal(r.boardMultiplier, r.blocksAfter.flat().reduce((n, b) => n + (b?.value ?? 0), 0), label);
    }
  }
});

test('Property 8: Fim e prémio da Sessão de Judgment', () => {
  // Feature: hand-of-anubis-engine, Property 8: Fim e prémio da Sessão de Judgment
  for (let i = 0; i < SEEDS; i++) {
    const s = jdSession(i);
    const label = `sessão ${s.seed}`;
    const last = s.respins[s.respins.length - 1];
    assert.equal(s.boardMultiplier, last.boardMultiplier, label);
    assert.deepStrictEqual(s.finalState.tops, last.topsAfter, label);
    assert.deepStrictEqual(s.finalState.blocks, last.blocksAfter, label);
    assert.equal(s.finalState.respinsLeft, last.respinsAfter, label);
    assert.equal(s.totalWin, Math.min(roundCoins(s.boardMultiplier * BET), s.sessionCap), label);
    assert.equal(s.cappedAtMaxWin, last.cappedAtMaxWin, label);
    if (last.cappedAtMaxWin) assert.equal(s.endReason, 'max_win', label);
    else if (persistentCount(last.blocksAfter) === 30) assert.equal(s.endReason, 'grid_full', label);
    else if (last.respinsAfter === 0) assert.equal(s.endReason, 'respins_exhausted', label);
    else {
      assert.equal(s.endReason, 'safety_limit', label);
      assert.equal(s.respins.length, MATH_CONFIG.judgmentMaxRespins, label);
    }
    for (let k = 0; k < s.respins.length - 1; k++) {
      const r = s.respins[k];
      assert.equal(r.cappedAtMaxWin, false, label);
      assert.ok(persistentCount(r.blocksAfter) < 30, label);
      assert.ok(r.respinsAfter > 0, label);
    }
    assert.ok(s.respins.length <= MATH_CONFIG.judgmentMaxRespins, label);
  }
});

test('Property 9: O teto não altera a geração', () => {
  // Feature: hand-of-anubis-engine, Property 9: O teto não altera a geração
  // Estado com blocos (tabuleiro ≥ 3) para o Respin avulso ter sempre ganho bruto > 0.
  const jdState = resolveJudgmentRespin(createJudgmentState([1, 2, 3, 4, 5]), drops({ 0: drop('ice'), 1: drop('ice') })).state;
  const resolvers = [
    ...BASE_MODES.map((fb) => [`base ${fb ?? 'natural'}`, (i, cap) => resolveBaseSpin({ baseBet: BET, seed: `hoa-base-${i}`, ...(fb ? { forceBonus: fb } : {}), ...cap })]),
    ['underworld', (i, cap) => resolveUnderworldSpin({ baseBet: BET, seed: `hoa-uw-${i}`, columns: columnsFor(i), ...cap })],
    ['judgment', (i, cap) => resolveJudgmentSpin({ baseBet: BET, seed: `hoa-jd-${i}`, state: jdState, ...cap })],
  ];
  for (const [name, run] of resolvers) {
    for (let i = 0; i < SEEDS; i++) {
      const plain = run(i, {});
      const label = `${name} seed ${i}`;
      const raw = plain.rawTotalWin;
      assert.ok(raw <= ROUND_CAP_BET || plain.cappedAtMaxWin, label);
      for (const remainingWinCap of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 10 * ROUND_CAP_BET, raw + 1]) {
        assert.deepStrictEqual(run(i, { remainingWinCap }), plain, `${label} cap ${remainingWinCap}`);
      }
      const lows = [0, -3, Number.NEGATIVE_INFINITY];
      if (raw > 0) lows.push(roundCoins(raw / 2));
      for (const remainingWinCap of lows) {
        const capped = run(i, { remainingWinCap });
        const eff = effectiveWinCap(BET, remainingWinCap);
        assert.deepStrictEqual(withoutPayout(capped), withoutPayout(plain), `${label} cap ${remainingWinCap}`);
        assert.equal(capped.cappedAtMaxWin, raw >= eff, label);
        assert.equal(capped.totalWin, capped.cappedAtMaxWin ? eff : raw, label);
        assert.equal(capped.winTier, classifyWinTier(capped.totalWin, BET), label);
      }
    }
  }
});

test('Property 10: Sessões e Rondas fecham no teto', () => {
  // Feature: hand-of-anubis-engine, Property 10: Sessões e Rondas fecham no teto
  let uwExercised = 0;
  let jdExercised = 0;
  for (let i = 0; i < SEEDS; i++) {
    // Underworld: teto C = metade do ganho, via sessionWinSoFar (seeds pares) ou remainingWinCap (ímpares).
    const free = uwSession(i);
    if (!free.cappedAtMaxWin && free.totalWin >= 0.02) {
      uwExercised += 1;
      const C = roundCoins(free.totalWin / 2);
      const capOpt = i % 2 === 0 ? { sessionWinSoFar: roundCoins(ROUND_CAP_BET - C) } : { remainingWinCap: C };
      const capped = resolveUnderworldSession({ baseBet: BET, seed: free.seed, ...capOpt });
      let acc = 0;
      let j = 0;
      for (; j < free.spins.length; j++) {
        acc = roundCoins(acc + free.spins[j].totalWin);
        if (acc >= C) break;
      }
      const label = `uw ${free.seed} C=${C}`;
      assert.equal(capped.sessionCap, C, label);
      assert.equal(capped.spins.length, j + 1, label);
      for (let k = 0; k < j; k++) assert.deepStrictEqual(capped.spins[k], free.spins[k], label);
      assert.deepStrictEqual(withoutPayout(capped.spins[j]), withoutPayout(free.spins[j]), label);
      assert.deepStrictEqual([capped.totalWin, capped.cappedAtMaxWin, capped.endReason], [C, true, 'max_win'], label);
    }

    const jfree = jdSession(i);
    if (!jfree.cappedAtMaxWin && jfree.totalWin >= 0.02) {
      jdExercised += 1;
      const C = roundCoins(jfree.totalWin / 2);
      const capOpt = i % 2 === 0 ? { sessionWinSoFar: roundCoins(ROUND_CAP_BET - C) } : { remainingWinCap: C };
      const capped = resolveJudgmentSession({ baseBet: BET, seed: jfree.seed, ...capOpt });
      const j = jfree.respins.findIndex((r) => r.rawTotalWin >= C);
      const label = `jd ${jfree.seed} C=${C}`;
      assert.equal(capped.respins.length, j + 1, label);
      for (let k = 0; k < j; k++) assert.deepStrictEqual(capped.respins[k], jfree.respins[k], label);
      assert.deepStrictEqual(withoutPayout(capped.respins[j]), withoutPayout(jfree.respins[j]), label);
      assert.deepStrictEqual([capped.totalWin, capped.cappedAtMaxWin, capped.endReason], [C, true, 'max_win'], label);
    }

    // Rondas: natural e as duas compras.
    for (const buy of BASE_MODES) {
      const seed = `hoa-round-${i}`;
      const r = resolveRound({ baseBet: BET, seed, ...(buy ? { buy } : {}) });
      const label = `ronda ${seed} ${buy}`;
      const stake = buy === 'underworld' ? 129 : buy === 'judgment' ? 200 : 1;
      assert.equal(r.totalStake, roundCoins(BET * stake), label);
      assert.deepStrictEqual(r.base, resolveBaseSpin({ baseBet: BET, seed, ...(buy ? { forceBonus: buy } : {}) }), label);
      assert.ok(r.totalWin <= ROUND_CAP_BET, label);
      assert.equal(r.totalWin, roundCoins(r.base.totalWin + (r.bonus?.totalWin ?? 0)), label);
      const trigger = r.base.bonusTrigger;
      assert.equal(r.bonusSkippedAtMaxWin, trigger !== null && r.base.cappedAtMaxWin, label);
      if (trigger === null || r.bonusSkippedAtMaxWin) assert.equal(r.bonus, null, label);
      else {
        assert.equal(r.bonus.kind, `${trigger}_session`, label);
        assert.equal(r.bonus.sessionWinSoFar, r.base.totalWin, label);
        const resolveSession = trigger === 'underworld' ? resolveUnderworldSession : resolveJudgmentSession;
        assert.deepStrictEqual(
          r.bonus,
          resolveSession({ baseBet: BET, seed: `${seed}::bonus`, sessionWinSoFar: r.base.totalWin }),
          label,
        );
      }
      assert.equal(r.cappedAtMaxWin, r.base.cappedAtMaxWin || (r.bonus?.cappedAtMaxWin ?? false), label);
    }
  }
  // Sanidade: o ciclo exercitou o teto nas Sessões (não fixa valores dos pesos).
  assert.ok(uwExercised > 0 && jdExercised > 0, `uw ${uwExercised}, jd ${jdExercised}`);
});

test('Property 11: Determinismo por seed', () => {
  // Feature: hand-of-anubis-engine, Property 11: Determinismo por seed
  for (let i = 0; i < SEEDS; i++) {
    const seed = `hoa-det-${i}`;
    const pairs = [
      ['base', () => resolveBaseSpin({ baseBet: BET, seed })],
      ['base forceBonus', () => resolveBaseSpin({ baseBet: BET, seed, forceBonus: i % 2 ? 'underworld' : 'judgment' })],
      ['underworld spin', () => resolveUnderworldSpin({ baseBet: BET, seed, columns: columnsFor(i) })],
      ['judgment spin', () => resolveJudgmentSpin({ baseBet: BET, seed, state: createJudgmentState([1, 2, 3, 4, 5]) })],
      ['round', () => resolveRound({ baseBet: BET, seed, ...(i % 3 === 1 ? { buy: 'underworld' } : i % 3 === 2 ? { buy: 'judgment' } : {}) })],
    ];
    for (const [name, run] of pairs) {
      const a = run();
      assert.deepStrictEqual(run(), a, `${name} ${seed}`);
      assert.equal(a.seed, seed, name);
    }

    // Sessões: iguais entre si e cada spin/Respin reproduzível sozinho com a seed da timeline.
    const uw = resolveUnderworldSession({ baseBet: BET, seed });
    assert.deepStrictEqual(resolveUnderworldSession({ baseBet: BET, seed }), uw, `uw ${seed}`);
    assert.equal(uw.seed, seed);
    let acc = 0;
    for (let k = 0; k < uw.spins.length; k++) {
      const spin = uw.spins[k];
      const replay = resolveUnderworldSpin({
        baseBet: BET,
        seed: spin.seed,
        columns: spin.columnsBefore,
        activationsUsed: spin.activationsBefore,
        spinIndex: k,
        freeSpinsRemaining: spin.freeSpinsRemainingBefore,
        remainingWinCap: roundCoins(uw.sessionCap - acc),
      });
      assert.deepStrictEqual(replay, spin, `uw ${seed} spin ${k}`);
      acc = roundCoins(acc + spin.totalWin);
    }

    const jd = resolveJudgmentSession({ baseBet: BET, seed });
    assert.deepStrictEqual(resolveJudgmentSession({ baseBet: BET, seed }), jd, `jd ${seed}`);
    assert.equal(jd.seed, seed);
    let nextUid = 1;
    for (let k = 0; k < jd.respins.length; k++) {
      const r = jd.respins[k];
      const state = { tops: r.topsBefore, blocks: r.blocksBefore, respinsLeft: r.respinsBefore, nextUid };
      const replay = resolveJudgmentSpin({ baseBet: BET, seed: r.seed, state, remainingWinCap: jd.sessionCap, respinIndex: k });
      assert.deepStrictEqual(replay, r, `jd ${seed} respin ${k}`);
      nextUid += r.drops.filter((d) => d !== null).length;
    }
  }
  // Seed numérica: devolvida como string e igual à seed string equivalente.
  const n = resolveBaseSpin({ baseBet: BET, seed: 12345 });
  assert.equal(n.seed, '12345');
  assert.deepStrictEqual(n, resolveBaseSpin({ baseBet: BET, seed: '12345' }));
});

function assertShape(o, kind, metricsKind, label) {
  assert.equal(o.game, 'hand-of-anubis', label);
  assert.equal(o.kind, kind, label);
  assert.equal(o.metrics.game, 'hand-of-anubis', label);
  assert.equal(o.metrics.kind, metricsKind, label);
  for (const f of ['seed', 'baseBet', 'totalWin', 'cappedAtMaxWin', 'winTier']) assert.ok(f in o, `${label}: falta ${f}`);
  assert.equal(typeof o.seed, 'string', label);
  assert.equal(o.winTier, classifyWinTier(o.totalWin, o.baseBet), label);
  for (const k of RESERVED_KEYS) assert.ok(!(k in o), `${label}: chave reservada ${k}`);
  if ('cascades' in o) assert.ok(Array.isArray(o.cascades), label);
}

test('Property 12: Forma discriminável', () => {
  // Feature: hand-of-anubis-engine, Property 12: Forma discriminável
  for (let i = 0; i < SEEDS; i++) {
    for (const fb of BASE_MODES) assertShape(baseSpin(i, fb), 'base_spin', 'base', `base ${i}`);
    assertShape(uwSpin(i), 'underworld_spin', 'underworld', `uw ${i}`);
    const uw = uwSession(i);
    assertShape(uw, 'underworld_session', 'underworld', `uws ${i}`);
    for (const s of uw.spins) assertShape(s, 'underworld_spin', 'underworld', `uws ${i} spin`);
    const jd = jdSession(i);
    assertShape(jd, 'judgment_session', 'judgment', `jds ${i}`);
    for (const r of jd.respins) assertShape(r, 'judgment_respin', 'judgment', `jds ${i} respin`);
    const buy = BASE_MODES[i % 3];
    const round = resolveRound({ baseBet: BET, seed: `hoa-shape-${i}`, ...(buy ? { buy } : {}) });
    const trigger = round.base.bonusTrigger;
    const playedBonus = round.bonus === null ? null : trigger;
    assertShape(round, 'round', playedBonus ?? 'base', `round ${i}`);
    assertShape(round.base, 'base_spin', 'base', `round ${i} base`);
    if (round.bonus !== null) assertShape(round.bonus, `${trigger}_session`, trigger, `round ${i} bonus`);
    assert.ok(!('cascades' in uw) && !('cascades' in jd) && !('cascades' in round), `${i}: cascades só nos spins`);
  }
});

test('Underworld: um único Anubis Épico multiplica as cinco colunas sem as ativar', () => {
  const before = [col(0, false), col(4, false), col(7, true), col(6000, true), col(9998, false)];
  for (const value of [2, 3, 4, 5, 10]) {
    const result = applyUnderworldModifiers(before, [
      { uid: 1, symbol: 'epic_anubis_mult', col: 0, row: 2, modifierValue: value },
    ], 2);
    assert.equal(result.applications.length, 1);
    assert.deepEqual(result.columns, [
      col(0, false), col(4 * value, false), col(7 * value, true), col(CAP, true), col(CAP, false),
    ]);
    assert.equal(result.activationsUsed, 2);
    assert.equal(result.freeSpinsAwarded, 0);
    assert.equal(result.applications[0].activated, false);
  }
});

test('Judgment: cada modificador repõe 3 respins e respeita os alvos e o teto', () => {
  for (const kind of ['skull', 'epic_skull', 'anubis_skull', 'epic_anubis_skull']) {
    const state = createJudgmentState([4, 2, 9998, 1, 9999]);
    state.respinsLeft = 1;
    const { step } = resolveJudgmentRespin(state, drops({ 2: drop(kind, 5) }));
    const targets = kind.startsWith('epic') ? [0, 1, 2, 3, 4] : [2];
    assert.equal(step.respinsAfter, 3);
    assert.deepEqual(step.topUpdates.map((u) => u.col), targets);
    assert.deepEqual(step.topsAfter, state.tops.map((v, i) =>
      targets.includes(i) ? Math.min(CAP, kind.includes('anubis') ? v * 5 : v + 5) : v));
  }
});

test('Sessões simuladas: os seis modificadores aparecem e cada crusher comprime pelo menos dois blocos', () => {
  const seen = new Set();
  for (let i = 0; i < SEEDS; i++) {
    for (const spin of uwSession(i).spins) {
      for (const s of [...spin.cascades.flatMap((c) => c.underworld.specialsApplied), ...spin.trailingSpecials]) {
        if (s.symbol === 'green_orb') continue;
        assert.ok([2, 3, 4, 5, 10].includes(s.modifierValue));
        seen.add(s.symbol);
      }
    }
    for (const r of jdSession(i).respins) {
      for (const u of r.topUpdates) seen.add(u.kind);
      for (const d of r.drops) {
        if (d?.kind === 'crusher') assert.ok(r.blocksBefore[d.col].filter(Boolean).length >= 2);
      }
    }
  }
  assert.deepEqual(seen, new Set(['anubis_mult', 'epic_anubis_mult', 'skull', 'epic_skull', 'anubis_skull', 'epic_anubis_skull']));
});

test('Underworld: dois épicos na mesma cascata mantêm a ordem e só as colunas ativas pagam', () => {
  const grid = gridFrom([
    'H2 . H3 . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    'T T T T T',
  ]);
  const columns = [col(0, false), col(4, false), col(0, false), col(3, true), col(2, true)];
  const result = applyCascadeStep(stateFrom(grid, { columns, activationsUsed: 2 }),
    { mode: 'underworld', baseBet: 1, fill: queueFill(['P', 'C', 'N', 'P', 'C', 'N', 'P']) });
  const { state } = result;
  const { step, freeSpinsAwarded } = result;
  assert.equal(freeSpinsAwarded, 0);
  // Com clusters no passo os épicos esperam: paga 3 + 2 e soma +1× a cada coluna primeiro.
  assert.deepEqual(step.underworld.specialsApplied, []);
  assert.equal(step.underworld.columnFactor, 5);
  assert.equal(step.clusters[0].win, roundCoins(clusterPay('ten', 5) * 5));
  assert.deepEqual(step.underworld.columnsAfter.map((c) => c.multiplier), [1, 5, 1, 4, 3]);
  assert.equal(step.removed.filter((c) => c.symbol === 'epic_anubis_mult').length, 0);
  // Avaliação seguinte: os dois épicos aplicam-se por ordem (col 0 -> 2) sobre os valores já incrementados.
  const pending = [];
  state.grid.forEach((column, c) => column.forEach((cell, row) => {
    if (cell.symbol === 'epic_anubis_mult') pending.push({ uid: cell.uid, col: c, row, symbol: cell.symbol, modifierValue: cell.modifierValue });
  }));
  const applied = applyUnderworldModifiers(state.columns, pending, 2);
  assert.deepEqual(applied.applications.map((a) => a.allMultipliersAfter), [
    [2, 10, 2, 8, 6], [6, 30, 6, 24, 18],
  ]);
  assert.deepEqual(applied.columns[1], col(30, false));});

test('Distribuição: os cinco premium formam clusters na Base e em jogadas grátis', () => {
  for (const resolve of [resolveBaseSpin, resolveUnderworldSpin]) {
    let total = 0;
    let connected = 0, tumbles = 0, multi = 0, big = 0;
    const premium = new Map(HIGH_SYMBOLS.map(id => [id, 0]));
    const free = resolve === resolveUnderworldSpin;
    // O foco premium é menor no Underworld. A amostra maior mantém a cobertura por símbolo.
    const spins = free ? 15_000 : 5000;
    for (let i = 0; i < spins; i++) {
      const spin = resolve({ baseBet: BET, seed: 'premium-coverage-' + i });
      if (spin.cascades.length) connected++;
      tumbles += spin.cascades.length;
      if (spin.cascades.length >= 2) multi++;
      for (const step of spin.cascades) {
        for (const { symbol, size } of step.clusters) {
          total++;
          if (size >= 7) big++;
          if (premium.has(symbol)) premium.set(symbol, premium.get(symbol) + 1);
        }
      }
    }
    const hits = [...premium.values()].reduce((sum, n) => sum + n, 0);
    if (free) {
      // Agrupamento (fitas virtuais): os premium são 18%–32% dos clusters vencedores.
      assert.ok(hits / total >= 0.18 && hits / total <= 0.32, `${hits}/${total}`);
      assert.ok(connected / spins >= 0.36 && connected / spins <= 0.44, `${connected}/${spins} spins com cluster`);
      assert.ok(multi / spins >= 0.095, `${multi}/${spins} spins com 2+ cascatas`);
      assert.ok(big / total >= 0.15, `${big}/${total} clusters de 7+`);
      assert.ok(tumbles / spins >= 0.45, `${tumbles}/${spins} cascatas por spin`);
    } else {
      assert.ok(hits / total >= 0.2 && hits / total <= 0.35, `${hits}/${total}`);
      assert.ok(hits >= spins / 18);
    }
    for (const [symbol, n] of premium) assert.ok(n > 30, `${symbol}: ${n}`);
  }
});

test('Underworld: 20.000 sessões completas têm no máximo 1 green_orb por coluna em todo o bónus (nunca 2 na mesma rodada/coluna nem red/blue)', () => {
  const sessions = 20_000;
  for (let i = 0; i < sessions; i++) {
    const session = resolveUnderworldSession({ baseBet: BET, seed: `uw-unique-orb-${i}` });
    const greenOrbsByCol = [0, 0, 0, 0, 0];
    for (const spin of session.spins) {
      const seenGreenUidsInSpin = new Set();
      // Initial grid check
      for (let c = 0; c < GRID_COLS; c++) {
        let colInitGreens = 0;
        for (let r = 0; r < GRID_ROWS; r++) {
          const cell = spin.initialGrid[c][r];
          assert.notEqual(cell.symbol, 'red_orb', 'red_orb proibido no Underworld');
          assert.notEqual(cell.symbol, 'blue_orb', 'blue_orb proibido no Underworld');
          if (cell.symbol === 'green_orb') {
            assert.equal(spin.columnsBefore[c].active, false, `green_orb em coluna já ativa ${c}`);
            colInitGreens++;
            greenOrbsByCol[c]++;
            seenGreenUidsInSpin.add(cell.uid);
          }
        }
        assert.ok(colInitGreens <= 1, `Sessão ${i} spin ${spin.spinIndex} col ${c}: ${colInitGreens} green_orbs na grelha inicial`);
      }

      // Cascade refills + applied specials check
      const appliedUids = new Set();
      for (const step of spin.cascades) {
        const stepCols = new Set();
        for (const sp of step.underworld?.specialsApplied ?? []) {
          assert.ok(!appliedUids.has(sp.uid), `Especial duplicado uid ${sp.uid}`);
          appliedUids.add(sp.uid);
          if (sp.symbol === 'green_orb') {
            assert.ok(!stepCols.has(sp.col), `2 green_orbs aplicados na mesma coluna ${sp.col}`);
            stepCols.add(sp.col);
            assert.equal(sp.activated, true, 'Toda green_orb no Underworld deve ativar coluna inativa');
          }
        }
        for (const spawn of step.spawns) {
          assert.notEqual(spawn.symbol, 'red_orb');
          assert.notEqual(spawn.symbol, 'blue_orb');
          if (spawn.symbol === 'green_orb') {
            assert.ok(!seenGreenUidsInSpin.has(spawn.uid));
            seenGreenUidsInSpin.add(spawn.uid);
            greenOrbsByCol[spawn.col]++;
          }
        }
      }
      for (const sp of spin.trailingSpecials) {
        assert.ok(!appliedUids.has(sp.uid), `Trailing especial duplicado uid ${sp.uid}`);
        appliedUids.add(sp.uid);
        if (sp.symbol === 'green_orb') {
          assert.equal(sp.activated, true, 'Trailing green_orb deve ativar coluna inativa');
        }
      }
    }

    for (let c = 0; c < GRID_COLS; c++) {
      assert.ok(
        greenOrbsByCol[c] <= 1,
        `Sessão ${i} coluna ${c} recebeu ${greenOrbsByCol[c]} green_orbs no mesmo bónus`,
      );
    }
  }
});
