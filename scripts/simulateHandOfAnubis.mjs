// node scripts/simulateHandOfAnubis.mjs [rondasBase=100000] [sessõesPorCompra=20000] [seed=hoa-calib-1] [modo=all]
//
// Simulador de RTP da Hand of Anubis (design.md, S29 e S30). Todas as Rondas passam por
// `resolveRound` com `baseBet = 1`:
// - Rondas base com seed `${seed}:base:${i}` (incluem os bónus naturais);
// - compras com seed `${seed}:buy-underworld:${i}` e `${seed}:buy-judgment:${i}`.
// O RTP base é reportado diretamente (± erro padrão) e por estimativa estratificada:
// média(base.totalWin) + f_UW × média(Sessão UW comprada) + f_JD × média(Sessão JD comprada).
//
// Modo (4.º argumento ou variável de ambiente HOA_SIM_MODE; o argumento tem precedência),
// para iterar depressa na calibração:
// - all (por omissão): jogo base e as duas compras;
// - base: só o jogo base (sem a estimativa estratificada, que precisa das compras);
// - buys: só as duas compras;
// - underworld / judgment: só essa compra.
// Exemplo (PowerShell): $env:HOA_SIM_MODE='buys'; node scripts/simulateHandOfAnubis.mjs 1 5000
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const USAGE =
  'Uso: node scripts/simulateHandOfAnubis.mjs [rondasBase=100000] [sessõesPorCompra=20000] [seed=hoa-calib-1] [modo=all|base|buys|underworld|judgment]';
const BASE_BET = 1;
const MODES = ['all', 'base', 'buys', 'underworld', 'judgment'];
const BUY_KINDS = ['underworld', 'judgment'];

function parsePositiveInt(raw, fallback, name) {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n <= 0) {
    throw new RangeError(`${name} tem de ser um inteiro positivo (recebido "${raw}")`);
  }
  return n;
}

/** Média, desvio padrão amostral e erro padrão, por soma e soma dos quadrados. */
class Stat {
  n = 0;
  sum = 0;
  sumSq = 0;
  max = 0;
  add(x) {
    this.n += 1;
    this.sum += x;
    this.sumSq += x * x;
    if (x > this.max) this.max = x;
  }
  get mean() {
    return this.n > 0 ? this.sum / this.n : 0;
  }
  get variance() {
    if (this.n < 2) return 0;
    return Math.max(0, (this.sumSq - (this.sum * this.sum) / this.n) / (this.n - 1));
  }
  get se() {
    return this.n > 0 ? Math.sqrt(this.variance / this.n) : 0;
  }
}

const nf = (digits) => new Intl.NumberFormat('pt-PT', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const NUM0 = nf(0);
const NUM2 = nf(2);
const NUM3 = nf(3);
const pct = (x, digits = 2) => `${nf(digits).format(x * 100)}%`;
const pp = (x) => `${NUM2.format(x * 100)} pp`;
const oneIn = (count, total) => (count > 0 ? `1 em ${NUM0.format(total / count)} (${NUM0.format(count)} em ${NUM0.format(total)})` : `0 em ${NUM0.format(total)}`);
const secs = (ms) => `${NUM2.format(ms / 1000)} s`;

function bonusAccumulator() {
  return {
    session: new Stat(), // Sessão (sem o spin base), em × aposta
    freeSpins: new Stat(),
    activations: new Stat(),
    respins: new Stat(),
    spinCascades: new Stat(),
    modifiers: new Map(),
    blockHits: new Stat(),
    respinHits: new Stat(),
    endReasons: new Map(),
    capped: 0,
  };
}

function countModifier(acc, kind, value) {
  if (value == null) return;
  if (!acc.modifiers.has(kind)) acc.modifiers.set(kind, new Map());
  const counts = acc.modifiers.get(kind);
  counts.set(value, (counts.get(value) ?? 0) + 1);
}

function modifierReport(acc) {
  return [...acc.modifiers].sort(([a], [b]) => a.localeCompare(b)).map(([kind, counts]) => {
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const values = [...counts].sort(([a], [b]) => a - b)
      .map(([value, n]) => `${value}: ${pct(n / total)}`).join(', ');
    return `  ${kind} (${total}, ${NUM3.format(total / acc.session.n)}/sessão): ${values}`;
  }).join('\n');
}

function addSession(acc, bonus) {
  acc.session.add(bonus.totalWin / BASE_BET);
  if (bonus.cappedAtMaxWin) acc.capped += 1;
  acc.endReasons.set(bonus.endReason, (acc.endReasons.get(bonus.endReason) ?? 0) + 1);
  if (bonus.kind === 'underworld_session') {
    acc.freeSpins.add(bonus.freeSpinsPlayed);
    acc.activations.add(bonus.columnsActivated);
    for (const spin of bonus.spins) {
      acc.spinCascades.add(spin.cascades.length);
      // Inclui os especiais aplicados na avaliação final sem cluster.
      for (const step of spin.cascades) {
        for (const s of step.underworld.specialsApplied) countModifier(acc, s.symbol, s.modifierValue);
      }
      for (const s of spin.trailingSpecials) countModifier(acc, s.symbol, s.modifierValue);
    }
  } else {
    acc.respins.add(bonus.respins.length);
    for (const step of bonus.respins) {
      acc.respinHits.add(Number(step.hadSpecial));
      for (const drop of step.drops) {
        if (!drop) continue; // Coluna cheia: não houve sorteio.
        acc.blockHits.add(Number(drop.kind !== 'blank'));
        countModifier(acc, drop.kind, drop.value);
      }
    }
  }
}

function formatEndReasons(map, total) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${reason} ${NUM0.format(count)} (${pct(count / total, 1)})`)
    .join(', ');
}

/** Distância à faixa [lo, hi] em erros padrão (0 dentro da faixa). */
function sigmaFromBand(value, se, lo, hi) {
  if (value >= lo && value <= hi) return 0;
  const gap = value < lo ? lo - value : value - hi;
  return se > 0 ? gap / se : Infinity;
}

function verdict(value, se, lo, hi) {
  const d = sigmaFromBand(value, se, lo, hi);
  if (d === 0) return 'dentro da faixa';
  if (se <= 0) return 'FORA da faixa';
  return d < 2 ? `fora da faixa, a ${NUM2.format(d)} EP (< 2 EP)` : `FORA da faixa, a ${NUM2.format(d)} EP`;
}

async function main() {
  const args = process.argv.slice(2);
  const baseRounds = parsePositiveInt(args[0], 100_000, 'rondasBase');
  const buySessions = parsePositiveInt(args[1], 20_000, 'sessõesPorCompra');
  const seed = args[2] ?? 'hoa-calib-1';
  if (seed.length === 0) throw new RangeError('seed não pode ser vazia');
  const mode = args[3] ?? process.env.HOA_SIM_MODE ?? 'all';
  if (!MODES.includes(mode)) throw new RangeError(`modo tem de ser um de ${MODES.join(', ')} (recebido "${mode}")`);
  const runBase = mode === 'all' || mode === 'base';
  const buyKinds = { all: BUY_KINDS, base: [], buys: BUY_KINDS, underworld: ['underworld'], judgment: ['judgment'] }[mode];

  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try {
    const { resolveRound, MATH_CONFIG } = await vite.ssrLoadModule('/src/games/hand-of-anubis/engine/spinResolver.ts');
    const { HIGH_SYMBOLS } = await vite.ssrLoadModule('/src/games/hand-of-anubis/config/symbols.ts');
    function clusterMetrics() {
      let spins = 0, clusters = 0, premium = 0, hits = 0, connected = 0, chains = 0;
      const counts = new Map(HIGH_SYMBOLS.map(id => [id, 0]));
      return {
        add(spin) {
          spins++;
          if (spin.cascades.length) connected++;
          if (spin.cascades.length >= 2) chains++;
          const before = premium;
          for (const step of spin.cascades) {
            for (const { symbol } of step.clusters) {
              clusters++;
              if (!counts.has(symbol)) continue;
              premium++;
              counts.set(symbol, counts.get(symbol) + 1);
            }
          }
          if (premium > before) hits++;
        },
        report() {
          return [
            `  Spins com cluster:       ${connected}/${spins} (${pct(connected / (spins || 1))}); 2+ cascatas: ${pct(chains / (spins || 1))}`,
            `  Clusters premium:        ${premium}/${clusters} (${pct(premium / (clusters || 1), 3)})`,
            `  Premium por 100 spins:   ${NUM3.format(100 * premium / (spins || 1))} (${hits} spins com premium em ${spins})`,
            '  Por símbolo:             ' + [...counts].map(([id, n]) => `${id}=${n}`).join(', '),
          ].join('\n');
        },
      };
    }
    const baseClusters = clusterMetrics();
    const uwClusters = clusterMetrics();
    const t0 = performance.now();
    const safetyErrors = [];

    const play = (roundSeed, buy) => {
      try {
        return resolveRound({ baseBet: BASE_BET, seed: roundSeed, ...(buy ? { buy } : {}) });
      } catch (error) {
        // Limite de cascatas (maxCascadesPerSpin) atingido: o Motor lança; conta-se e segue.
        safetyErrors.push(`${roundSeed}: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    };

    // --- Jogo base natural -------------------------------------------------------------
    const round = new Stat(); // Ronda completa (spin base + bónus natural), × aposta
    const baseSpin = new Stat(); // só o spin base
    const naturalBonus = new Stat(); // só a Sessão natural (0 sem bónus)
    const baseCascades = new Stat();
    const natural = { underworld: bonusAccumulator(), judgment: bonusAccumulator() };
    let hits = 0;
    let uwTriggers = 0;
    let jdTriggers = 0;
    let baseCapped = 0;
    let skippedAtMaxWin = 0;
    const baseRoundsToPlay = runBase ? baseRounds : 0;
    for (let i = 0; i < baseRoundsToPlay; i++) {
      const r = play(`${seed}:base:${i}`, null);
      if (r === null) continue;
      const win = r.totalWin / BASE_BET;
      round.add(win);
      baseClusters.add(r.base);
      baseSpin.add(r.base.totalWin / BASE_BET);
      naturalBonus.add((r.bonus?.totalWin ?? 0) / BASE_BET);
      baseCascades.add(r.base.cascades.length);
      if (win > 0) hits += 1;
      if (r.cappedAtMaxWin) baseCapped += 1;
      if (r.bonusSkippedAtMaxWin) skippedAtMaxWin += 1;
      if (r.base.bonusTrigger === 'underworld') uwTriggers += 1;
      if (r.base.bonusTrigger === 'judgment') jdTriggers += 1;
      if (r.bonus) addSession(natural[r.bonus.kind === 'underworld_session' ? 'underworld' : 'judgment'], r.bonus);
    }
    const tBase = performance.now();

    // --- Compras -----------------------------------------------------------------------
    const buys = {};
    for (const buy of buyKinds) {
      const cost = buy === 'underworld' ? MATH_CONFIG.buyUnderworldCostMultiplier : MATH_CONFIG.buyJudgmentCostMultiplier;
      const rtp = new Stat(); // totalWin / custo
      const win = new Stat(); // totalWin em × aposta (spin base forçado + Sessão)
      const acc = bonusAccumulator();
      let capped = 0;
      const start = performance.now();
      for (let i = 0; i < buySessions; i++) {
        const r = play(`${seed}:buy-${buy}:${i}`, buy);
        if (r === null) continue;
        rtp.add(r.totalWin / r.totalStake);
        win.add(r.totalWin / BASE_BET);
        if (r.cappedAtMaxWin) capped += 1;
        if (r.bonus) addSession(acc, r.bonus);
        if (r.bonus?.kind === 'underworld_session') {
          for (const spin of r.bonus.spins) uwClusters.add(spin);
        }
      }
      buys[buy] = { cost, rtp, win, acc, capped, ms: performance.now() - start };
    }
    const tEnd = performance.now();

    const LO = 0.958;
    const HI = 0.965;
    const lines = [];
    const out = (s = '') => lines.push(s);
    out('Hand of Anubis: simulação de RTP');
    out(`Seed: ${seed}; modo: ${mode}`);
    out(
      `Amostras: ${NUM0.format(baseRoundsToPlay)} Rondas base, ${NUM0.format(buyKinds.length > 0 ? buySessions : 0)} Sessões por compra (aposta base ${BASE_BET})`,
    );
    out(`Faixa alvo: ${pct(LO, 1)} a ${pct(HI, 1)}`);

    if (runBase) {
      const n = round.n;
      const fUW = n > 0 ? uwTriggers / n : 0;
      const fJD = n > 0 ? jdTriggers / n : 0;
      out();
      out('Jogo base (Rondas naturais, com os bónus naturais)');
      out(`  RTP direto:              ${pct(round.mean)} ± ${pp(round.se)} (EP)  [${verdict(round.mean, round.se, LO, HI)}]`);
      if (buys.underworld && buys.judgment) {
        // Estimativa estratificada (S30), com as Sessões compradas como estimativa da Sessão natural.
        const sUW = buys.underworld.acc.session;
        const sJD = buys.judgment.acc.session;
        const stratified = baseSpin.mean + fUW * sUW.mean + fJD * sJD.mean;
        // EP aproximado: spin base, médias das Sessões e frequências tratados como independentes.
        const stratifiedSe = Math.sqrt(
          baseSpin.variance / n +
            fUW * fUW * sUW.se * sUW.se +
            fJD * fJD * sJD.se * sJD.se +
            (sUW.mean * sUW.mean * fUW * (1 - fUW)) / n +
            (sJD.mean * sJD.mean * fJD * (1 - fJD)) / n,
        );
        out(`  RTP estratificado:       ${pct(stratified)} ± ${pp(stratifiedSe)} (EP aprox.)  [${verdict(stratified, stratifiedSe, LO, HI)}]`);
        out(`    spin base:             ${pct(baseSpin.mean)} ± ${pp(baseSpin.se)}`);
        out(`    Underworld natural:    ${pct(fUW * sUW.mean)} (f × média da Sessão comprada ${NUM2.format(sUW.mean)}×)`);
        out(`    Judgment natural:      ${pct(fJD * sJD.mean)} (f × média da Sessão comprada ${NUM2.format(sJD.mean)}×)`);
      } else {
        out('  RTP estratificado:       (precisa das duas compras: modo all)');
        out(`    spin base:             ${pct(baseSpin.mean)} ± ${pp(baseSpin.se)}`);
      }
      out(`    bónus naturais diretos: ${pct(naturalBonus.mean)} ± ${pp(naturalBonus.se)}`);
      out(`  Hit frequency:           ${pct(n > 0 ? hits / n : 0)}`);
      out(`  Underworld natural:      ${oneIn(uwTriggers, n)}`);
      out(`  Judgment natural:        ${oneIn(jdTriggers, n)}`);
      out(`  Cascatas por spin base:  ${NUM3.format(baseCascades.mean)} (máx. ${NUM0.format(baseCascades.max)})`);
      out(`  Max Win (10.000×):       Rondas ${oneIn(baseCapped, n)}; Sessões saltadas no teto: ${NUM0.format(skippedAtMaxWin)}`);
      out(`  Ganho máximo:            ${NUM2.format(round.max)}× (spin base máx. ${NUM2.format(baseSpin.max)}×)`);
      const uw = natural.underworld;
      const jd = natural.judgment;
      out(
        `  Sessões naturais UW:     ${NUM0.format(uw.session.n)}, média ${NUM2.format(uw.session.mean)}×, FS ${NUM2.format(uw.freeSpins.mean)}, ativações ${NUM3.format(uw.activations.mean)}, no teto ${NUM0.format(uw.capped)}`,
      );
      out(
        `  Sessões naturais JD:     ${NUM0.format(jd.session.n)}, média ${NUM2.format(jd.session.mean)}×, no teto ${NUM0.format(jd.capped)}${jd.session.n > 0 ? `, fim: ${formatEndReasons(jd.endReasons, jd.session.n)}` : ''}`,
      );
      out(baseClusters.report());
      out(`  Tempo:                   ${secs(tBase - t0)}`);
    }

    for (const buy of buyKinds) {
      const b = buys[buy];
      const name = buy === 'underworld' ? 'Underworld' : 'Judgment';
      out();
      out(`Compra ${name} (${b.cost}×)`);
      out(`  RTP:                     ${pct(b.rtp.mean)} ± ${pp(b.rtp.se)} (EP)  [${verdict(b.rtp.mean, b.rtp.se, LO, HI)}]`);
      out(
        `  Média da Ronda:          ${NUM2.format(b.win.mean)}× aposta (Sessão ${NUM2.format(b.acc.session.mean)}×, DP ${NUM2.format(Math.sqrt(b.acc.session.variance))}×)`,
      );
      if (buy === 'underworld') {
        out(uwClusters.report());
        out(`  Free Spins por Sessão:   ${NUM3.format(b.acc.freeSpins.mean)} (máx. ${NUM0.format(b.acc.freeSpins.max)})`);
        out(`  Ativações por Sessão:    ${NUM3.format(b.acc.activations.mean)}`);
        out(`  Cascatas por Free Spin:  ${NUM3.format(b.acc.spinCascades.mean)} (máx. ${NUM0.format(b.acc.spinCascades.max)})`);
      } else {
        out(`  Blocos não vazios:       ${pct(b.acc.blockHits.mean)} dos sorteios; ${pct(b.acc.respinHits.mean)} dos respins com acerto`);
        out(`  Respins por Sessão:      ${NUM3.format(b.acc.respins.mean)} (máx. ${NUM0.format(b.acc.respins.max)})`);
      }
      out(modifierReport(b.acc));
      out(`  endReason:               ${formatEndReasons(b.acc.endReasons, b.acc.session.n)}`);
      out(`  Max Win (10.000×):       Rondas ${oneIn(b.capped, b.rtp.n)}; Sessões ${oneIn(b.acc.capped, b.acc.session.n)}`);
      out(`  Ganho máximo:            ${NUM2.format(b.win.max)}× aposta (${NUM2.format(b.win.max / b.cost)}× o custo)`);
      out(`  Tempo:                   ${secs(b.ms)}`);
    }

    const jdSafety =
      (natural.judgment.endReasons.get('safety_limit') ?? 0) + (buys.judgment?.acc.endReasons.get('safety_limit') ?? 0);
    out();
    out('Limites de segurança');
    out(`  maxCascadesPerSpin (${MATH_CONFIG.maxCascadesPerSpin}): ${NUM0.format(safetyErrors.length)} Rondas`);
    for (const e of safetyErrors.slice(0, 5)) out(`    ${e}`);
    out(`  judgmentMaxRespins (${MATH_CONFIG.judgmentMaxRespins}): ${NUM0.format(jdSafety)} Sessões`);
    out();
    out(`Tempo total: ${secs(tEnd - t0)}`);
    console.log(lines.join('\n'));
    if (safetyErrors.length || jdSafety) process.exitCode = 1;
  } finally {
    await vite.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(USAGE);
  process.exitCode = 1;
}
