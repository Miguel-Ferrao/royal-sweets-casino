// node scripts/simulateFerraoForge.mjs [baseSpins=200000] [bonusBuys=30000] [seed=ff-calib-1]
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const baseSpins = Number(process.argv[2] ?? 200000);
const bonusBuys = Number(process.argv[3] ?? 30000);
const seedPrefix = process.argv[4] ?? 'ff-calib-1';

if (!Number.isSafeInteger(baseSpins) || baseSpins <= 0) {
  throw new RangeError(`baseSpins inválido: ${process.argv[2]}`);
}
if (!Number.isSafeInteger(bonusBuys) || bonusBuys <= 0) {
  throw new RangeError(`bonusBuys inválido: ${process.argv[3]}`);
}

const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});

try {
  const { resolveRound, BONUS_BUY_COST_MULT, MAX_WIN_MULTIPLIER } = await vite.ssrLoadModule(
    '/src/games/ferrao-forge/engine/FerraoForgeEngine.ts',
  );

  const t0 = performance.now();

  // --- 1. Base Game Simulation ---
  let baseTotalWin = 0;
  let baseOnlyWin = 0;
  let baseBonusWin = 0;
  let baseSumSq = 0;
  let baseHits = 0;
  let baseTumbles = 0;
  let baseMultiTumbleSpins = 0;
  let baseBonusTriggers = 0;
  let baseMaxWinMult = 0;
  let baseCapHits = 0;
  const triggerCounts = { 3: 0, 4: 0, 5: 0 };

  for (let i = 0; i < baseSpins; i++) {
    const r = resolveRound({ baseBet: 1, seed: `${seedPrefix}:base:${i}`, buyBonus: false });
    const w = r.totalWinMult;
    baseTotalWin += w;
    baseOnlyWin += r.base.totalWinMult;
    baseSumSq += w * w;
    if (w > 0) baseHits++;
    baseTumbles += r.base.tumbles.length;
    if (r.base.tumbles.length >= 2) baseMultiTumbleSpins++;
    if (r.freeSpins) {
      baseBonusTriggers++;
      baseBonusWin += r.freeSpins.totalWinMult;
      const sc = Math.min(5, Math.max(3, r.base.scatter.count));
      triggerCounts[sc]++;
    }
    if (w > baseMaxWinMult) baseMaxWinMult = w;
    if (r.maxWinReached) baseCapHits++;
  }

  const baseMean = baseTotalWin / baseSpins;
  const baseVar = Math.max(0, baseSumSq / baseSpins - baseMean * baseMean);
  const baseSe = Math.sqrt(baseVar / baseSpins);

  // --- 2. Bonus Buy (100x) Simulation ---
  let buyTotalWin = 0;
  let buySumSq = 0;
  let buyMaxWinMult = 0;
  let buyCapHits = 0;
  let buyTotalSpins = 0;
  let buyRetriggers = 0;
  let buyTotalTumbles = 0;
  let buyMaxHotSpot = 0;

  let buyFsOnlyTotal = 0;

  for (let i = 0; i < bonusBuys; i++) {
    const r = resolveRound({ baseBet: 1, seed: `${seedPrefix}:buy:${i}`, buyBonus: true });
    const w = r.totalWinMult;
    const ret = w / BONUS_BUY_COST_MULT;
    buyTotalWin += ret;
    buySumSq += ret * ret;
    if (w > buyMaxWinMult) buyMaxWinMult = w;
    if (r.maxWinReached) buyCapHits++;
    if (r.freeSpins) {
      buyFsOnlyTotal += r.freeSpins.totalWinMult;
      buyTotalSpins += r.freeSpins.spinsPlayed;
      buyRetriggers += r.freeSpins.retriggers;
      for (const sp of r.freeSpins.spins) {
        buyTotalTumbles += sp.tumbles.length;
      }
      for (const col of r.freeSpins.finalHotSpots) {
        for (const v of col) {
          if (v > buyMaxHotSpot) buyMaxHotSpot = v;
        }
      }
    }
  }

  const buyMean = buyTotalWin / bonusBuys;
  const buyVar = Math.max(0, buySumSq / bonusBuys - buyMean * buyMean);
  const buySe = Math.sqrt(buyVar / bonusBuys);

  // Stratified Base RTP estimate combining Base spins + trigger frequency * Bonus Buy FS-only average
  const triggerRate = baseBonusTriggers / baseSpins;
  const avgBuyTotal = buyMean * BONUS_BUY_COST_MULT;
  const avgFsOnly = buyFsOnlyTotal / bonusBuys;
  const stratifiedBaseRtp = baseOnlyWin / baseSpins + triggerRate * avgFsOnly;
  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);

  console.log(`\n=== FERRÃO FORGE RTP SIMULATION (seed="${seedPrefix}", ${elapsedSec}s) ===`);
  console.log(`Base Game (${baseSpins.toLocaleString('en-US')} spins):`);
  console.log(
    `  Total RTP:        ${(baseMean * 100).toFixed(2)}% ± ${(baseSe * 100).toFixed(2)}%` +
    `  (Stratified: ${(stratifiedBaseRtp * 100).toFixed(2)}% | Base spins: ${((baseOnlyWin / baseSpins) * 100).toFixed(2)}% | FS contrib: ${((baseBonusWin / baseSpins) * 100).toFixed(2)}%)`,
  );
  console.log(
    `  Hit Rate:         ${((baseHits / baseSpins) * 100).toFixed(2)}%` +
    ` | Avg tumbles/spin: ${(baseTumbles / baseSpins).toFixed(3)}` +
    ` | 2+ tumbles: ${((baseMultiTumbleSpins / baseSpins) * 100).toFixed(2)}%`,
  );
  console.log(
    `  Bonus Trigger:    ${(triggerRate * 100).toFixed(3)}% (1 in ${(1 / Math.max(1e-9, triggerRate)).toFixed(1)})` +
    ` | 3/4/5 scatters: ${triggerCounts[3]}/${triggerCounts[4]}/${triggerCounts[5]}`,
  );
  console.log(
    `  StdDev (mult):    ${Math.sqrt(baseVar).toFixed(2)}x | Max observed: ${baseMaxWinMult.toFixed(2)}x (cap ${MAX_WIN_MULTIPLIER}x, hits: ${baseCapHits})`,
  );

  console.log(`\nBonus Buy ${BONUS_BUY_COST_MULT}x (${bonusBuys.toLocaleString('en-US')} sessions):`);
  console.log(
    `  Total RTP:        ${(buyMean * 100).toFixed(2)}% ± ${(buySe * 100).toFixed(2)}%` +
    `  (Avg payout: ${avgBuyTotal.toFixed(2)}x | FS only: ${avgFsOnly.toFixed(2)}x)`,
  );
  console.log(
    `  Avg FS played:    ${(buyTotalSpins / bonusBuys).toFixed(2)}` +
    ` | Retriggers/session: ${(buyRetriggers / bonusBuys).toFixed(3)}` +
    ` | Avg tumbles/session: ${(buyTotalTumbles / bonusBuys).toFixed(2)}`,
  );
  console.log(
    `  Max observed:     ${buyMaxWinMult.toFixed(2)}x (cap ${MAX_WIN_MULTIPLIER}x, hits: ${buyCapHits})` +
    ` | Max Hot Spot reached: ${buyMaxHotSpot}x`,
  );
} finally {
  await vite.close();
}
