/**
 * 500,000-Spin Monte Carlo RTP & Volatility Auditor for Sugar Rush 1000
 * Simulates Base Game + Sticky Free Spins + Normal Buy (100x) + Super Buy (500x)
 * Usage: npx tsx scripts/simulateSugarRushRtp.ts [spins]
 */
import {
  SUGAR_RUSH_MATH_CONFIG,
  SUGAR_RUSH_MAX_WIN_CAP_MULT,
  spotHitsToMultiplier,
} from '../src/games/sugar-rush-1000/config/mathConfig';
import {
  createEmptySpotsMatrix,
  createSuperBonusSpotsMatrix,
  sugarRushEngine,
  type SugarRushSpinMode,
} from '../src/games/sugar-rush-1000/engine/SugarRushEngine';

const NUM_BASE_SPINS = Number(process.argv[2] ?? 500_000);
const NUM_BUY_SIMS = Math.min(25_000, Math.max(5_000, Math.floor(NUM_BASE_SPINS / 20)));
const BASE_BET = 1;
const MAX_WIN_CAP = BASE_BET * SUGAR_RUSH_MAX_WIN_CAP_MULT;

function runFreeSpins(
  mode: Exclude<SugarRushSpinMode, 'base'>,
  initialSpins: number,
  seedPrefix: string
): { totalWin: number; totalSpins: number; maxSpotMult: number; capped: boolean } {
  let remaining = initialSpins;
  let played = 0;
  let totalWin = 0;
  let spots =
    mode === 'super_free_spin'
      ? createSuperBonusSpotsMatrix()
      : createEmptySpotsMatrix();
  let maxSpotMult = mode === 'super_free_spin' ? 2 : 0;
  let capped = false;

  while (remaining > 0 && played < 120 && totalWin < MAX_WIN_CAP) {
    remaining -= 1;
    played += 1;
    const res = sugarRushEngine.spin({
      baseBet: BASE_BET,
      mode,
      stickySpots: spots,
      remainingWinCap: Math.max(0, MAX_WIN_CAP - totalWin),
      seed: `${seedPrefix}_fs_${played}`,
    });
    spots = res.finalSpots;
    totalWin += res.totalWin;
    if (res.maxWinCapped || totalWin >= MAX_WIN_CAP) {
      totalWin = MAX_WIN_CAP;
      capped = true;
      break;
    }
    if (res.scatterResult.retriggeredFreeSpins) {
      remaining += res.scatterResult.awardedSpins;
    }
  }

  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 7; r++) {
      const m = spotHitsToMultiplier(spots[c][r]);
      if (m > maxSpotMult) maxSpotMult = m;
    }
  }

  return { totalWin, totalSpins: played, maxSpotMult, capped };
}

function main() {
  const t0 = Date.now();
  let totalBaseWin = 0;
  let totalFsWin = 0;
  let hitCount = 0;
  let bonusCount = 0;
  let bigWin15Count = 0;
  let hugeWin100Count = 0;
  let maxWinCapHits = 0;
  let maxSingleRoundMult = 0;
  let maxSpotHitSeen = 0;
  let sumSq = 0;

  for (let i = 0; i < NUM_BASE_SPINS; i++) {
    const res = sugarRushEngine.spin({
      baseBet: BASE_BET,
      mode: 'base',
      seed: `mc_sr_${i}`,
    });

    let roundWin = res.totalWin;
    totalBaseWin += res.totalWin;

    if (res.totalWin > 0) hitCount++;

    if (res.scatterResult.triggeredFreeSpins) {
      bonusCount++;
      const fs = runFreeSpins(
        'free_spin',
        res.scatterResult.awardedSpins,
        `mc_sr_${i}`
      );
      totalFsWin += fs.totalWin;
      roundWin = Math.min(MAX_WIN_CAP, roundWin + fs.totalWin);
      if (fs.maxSpotMult > maxSpotHitSeen) maxSpotHitSeen = fs.maxSpotMult;
      if (fs.capped) maxWinCapHits++;
    }

    if (roundWin >= 15) bigWin15Count++;
    if (roundWin >= 100) hugeWin100Count++;
    if (roundWin > maxSingleRoundMult) maxSingleRoundMult = roundWin;
    sumSq += roundWin * roundWin;
  }

  const totalWagered = NUM_BASE_SPINS * BASE_BET;
  const totalReturn = totalBaseWin + totalFsWin;
  const totalRtp = (totalReturn / totalWagered) * 100;
  const baseRtp = (totalBaseWin / totalWagered) * 100;
  const fsRtp = (totalFsWin / totalWagered) * 100;
  const hitRate = (hitCount / NUM_BASE_SPINS) * 100;
  const bonusFreq = bonusCount > 0 ? NUM_BASE_SPINS / bonusCount : Infinity;
  const mean = totalReturn / NUM_BASE_SPINS;
  const stdDev = Math.sqrt(Math.max(0, sumSq / NUM_BASE_SPINS - mean * mean));

  // Normal Buy (100x) Simulation
  let normalBuyReturn = 0;
  for (let i = 0; i < NUM_BUY_SIMS; i++) {
    const trig = sugarRushEngine.spin({
      baseBet: BASE_BET,
      mode: 'base',
      forceBonusBuyScatters: true,
      seed: `mc_buy100_${i}`,
    });
    const fs = runFreeSpins(
      'free_spin',
      trig.scatterResult.awardedSpins,
      `mc_buy100_${i}`
    );
    normalBuyReturn += Math.min(MAX_WIN_CAP, trig.totalWin + fs.totalWin);
  }
  const normalBuyRtp =
    (normalBuyReturn / (NUM_BUY_SIMS * SUGAR_RUSH_MATH_CONFIG.buyNormalCostMultiplier)) * 100;

  // Super Buy (500x) Simulation (all 49 cells pre-marked at 2x)
  let superBuyReturn = 0;
  let superMaxSpot = 0;
  for (let i = 0; i < NUM_BUY_SIMS; i++) {
    const trig = sugarRushEngine.spin({
      baseBet: BASE_BET,
      mode: 'base',
      forceBonusBuyScatters: 'super',
      seed: `mc_buy500_${i}`,
    });
    const fs = runFreeSpins(
      'super_free_spin',
      trig.scatterResult.awardedSpins,
      `mc_buy500_${i}`
    );
    if (fs.maxSpotMult > superMaxSpot) superMaxSpot = fs.maxSpotMult;
    superBuyReturn += Math.min(MAX_WIN_CAP, trig.totalWin + fs.totalWin);
  }
  const superBuyRtp =
    (superBuyReturn / (NUM_BUY_SIMS * SUGAR_RUSH_MATH_CONFIG.buySuperCostMultiplier)) * 100;

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== SUGAR RUSH 1000 MONTE CARLO (${NUM_BASE_SPINS.toLocaleString()} SPINS, ${elapsed}s) ===`);
  console.log(`Total RTP:         ${totalRtp.toFixed(2)}%`);
  console.log(`  Base Game RTP:   ${baseRtp.toFixed(2)}%`);
  console.log(`  Free Spins RTP:  ${fsRtp.toFixed(2)}%`);
  console.log(`Hit Rate (Base):   ${hitRate.toFixed(2)}%`);
  console.log(`Bonus Frequency:   1 in ${bonusFreq.toFixed(1)} spins (${bonusCount} triggers)`);
  console.log(`Volatility (SD):   ${stdDev.toFixed(2)}×`);
  console.log(`Big Wins (15×+):   1 in ${(NUM_BASE_SPINS / Math.max(1, bigWin15Count)).toFixed(1)} spins`);
  console.log(`Mega Wins (100×+): 1 in ${(NUM_BASE_SPINS / Math.max(1, hugeWin100Count)).toFixed(1)} spins`);
  console.log(`Max Win Seen:      ${maxSingleRoundMult.toFixed(1)}× (25,000× cap hits: ${maxWinCapHits})`);
  console.log(`Max Spot Seen:     ${maxSpotHitSeen}× (FS) | ${superMaxSpot}× (Super FS)`);
  console.log(`Buy 100× RTP:      ${normalBuyRtp.toFixed(2)}% (${NUM_BUY_SIMS.toLocaleString()} buys)`);
  console.log(`Super 500× RTP:    ${superBuyRtp.toFixed(2)}% (${NUM_BUY_SIMS.toLocaleString()} buys)`);
}

main();
