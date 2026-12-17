/**
 * Monte Carlo RTP & Volatility Audit for Sweet Bonanza 2500.
 * Runs directly against the real pure TypeScript engine (`SweetBonanzaEngine` + `resolveSpin`).
 *
 * Usage:
 *   npx esbuild scripts/simulateRtp.ts --bundle --platform=node --format=esm --outfile=/tmp/sim-rtp.mjs && node /tmp/sim-rtp.mjs
 */
import { SeededPRNG } from '../src/core/rng/prng';
import { MATH_CONFIG } from '../src/games/sweet-bonanza-2500/config/mathConfig';
import { resolveSpin } from '../src/games/sweet-bonanza-2500/engine/spinResolver';

const TOTAL_SPINS = Number(process.env.SPINS ?? 500_000);
const BASE_BET = 1; // normalized to 1.00 unit bet so all payouts are direct bet multiples

function runFullBonusSession(
  mode: 'free_spin' | 'super_free_spin',
  initialSpins: number,
  seedPrefix: string
): { totalWin: number; spinsPlayed: number; retriggers: number; maxBombSeen: number } {
  let remaining = initialSpins;
  let spinsPlayed = 0;
  let retriggers = 0;
  let totalWin = 0;
  let maxBombSeen = 0;
  const maxWinCap = BASE_BET * MATH_CONFIG.maxWinMultiplier;

  while (remaining > 0) {
    remaining -= 1;
    spinsPlayed += 1;
    const tl = resolveSpin({
      baseBet: BASE_BET,
      mode,
      anteBet: false,
      seed: `${seedPrefix}:fs:${spinsPlayed}`,
    });
    for (const b of tl.bombs) {
      if (b.value > maxBombSeen) maxBombSeen = b.value;
    }
    totalWin += tl.totalWin;
    if (totalWin >= maxWinCap) {
      totalWin = maxWinCap;
      break;
    }
    if (tl.scatterResult.retriggeredFreeSpins) {
      remaining += tl.scatterResult.awardedSpins;
      retriggers += 1;
    }
  }

  return { totalWin, spinsPlayed, retriggers, maxBombSeen };
}

function runBaseSimulation(spins: number, anteBet = false) {
  const startMs = Date.now();
  const masterPrng = new SeededPRNG(anteBet ? 'audit-ante-500k' : 'audit-base-500k');
  const stake = anteBet ? BASE_BET * MATH_CONFIG.anteBetMultiplier : BASE_BET;

  let totalWagered = 0;
  let totalBaseWin = 0;
  let totalBonusWin = 0;
  let hitCount = 0;
  let bonusTriggers = 0;
  let totalBonusSpins = 0;
  let totalRetriggers = 0;
  let maxSingleSpinWin = 0;
  let maxBombObserved = 0;
  let maxWinCapsHit = 0;

  // For standard deviation (volatility)
  let sumX = 0;
  let sumX2 = 0;

  // Win buckets (multiples of base bet)
  let bBig = 0; // 15-40x
  let bMega = 0; // 40-100x
  let bSensational = 0; // 100x+

  for (let i = 0; i < spins; i++) {
    totalWagered += stake;
    const seed = `${anteBet ? 'a' : 'b'}_${i}_${Math.floor(masterPrng.next() * 1e9)}`;
    const tl = resolveSpin({
      baseBet: BASE_BET,
      mode: 'base',
      anteBet,
      seed,
    });

    const baseWin = tl.totalWin;
    let bonusWin = 0;

    if (tl.scatterResult.triggeredFreeSpins) {
      bonusTriggers += 1;
      const bonus = runFullBonusSession(
        'free_spin',
        tl.scatterResult.awardedSpins,
        seed
      );
      bonusWin = bonus.totalWin;
      totalBonusSpins += bonus.spinsPlayed;
      totalRetriggers += bonus.retriggers;
      if (bonus.maxBombSeen > maxBombObserved) maxBombObserved = bonus.maxBombSeen;
    }

    const combinedWin = Math.min(BASE_BET * MATH_CONFIG.maxWinMultiplier, baseWin + bonusWin);
    if (combinedWin >= BASE_BET * MATH_CONFIG.maxWinMultiplier) maxWinCapsHit += 1;

    totalBaseWin += baseWin;
    totalBonusWin += Math.max(0, combinedWin - baseWin);

    if (combinedWin > 0) hitCount += 1;
    if (combinedWin > maxSingleSpinWin) maxSingleSpinWin = combinedWin;

    const normalizedReturn = combinedWin / stake;
    sumX += normalizedReturn;
    sumX2 += normalizedReturn * normalizedReturn;

    if (combinedWin >= 100) bSensational++;
    else if (combinedWin >= 40) bMega++;
    else if (combinedWin >= 15) bBig++;
  }

  const totalWon = totalBaseWin + totalBonusWin;
  const totalRtp = (totalWon / totalWagered) * 100;
  const baseRtp = (totalBaseWin / totalWagered) * 100;
  const bonusRtp = (totalBonusWin / totalWagered) * 100;
  const hitRate = (hitCount / spins) * 100;
  const bonusFreqPct = (bonusTriggers / spins) * 100;
  const bonusEveryN = bonusTriggers > 0 ? spins / bonusTriggers : Infinity;
  const avgBonusWin = bonusTriggers > 0 ? totalBonusWin / bonusTriggers : 0;

  const mean = sumX / spins;
  const variance = Math.max(0, sumX2 / spins - mean * mean);
  const stdDev = Math.sqrt(variance);
  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);

  return {
    spins,
    anteBet,
    elapsedSec,
    totalRtp,
    baseRtp,
    bonusRtp,
    hitRate,
    bonusTriggers,
    bonusFreqPct,
    bonusEveryN,
    avgBonusWin,
    avgBonusSpins: bonusTriggers > 0 ? totalBonusSpins / bonusTriggers : 0,
    totalRetriggers,
    maxSingleSpinWin,
    maxBombObserved,
    maxWinCapsHit,
    stdDev,
    bBig,
    bMega,
    bSensational,
  };
}

function runBuyBonusSimulation(mode: 'free_spin' | 'super_free_spin', trials: number) {
  const cost =
    mode === 'super_free_spin'
      ? BASE_BET * MATH_CONFIG.buySuperFreeSpinsCostMultiplier
      : BASE_BET * MATH_CONFIG.buyFreeSpinsCostMultiplier;
  let totalReturn = 0;
  let maxWin = 0;

  for (let i = 0; i < trials; i++) {
    const seed = `buy_${mode}_${i}`;
    const triggerTl = resolveSpin({
      baseBet: BASE_BET,
      mode: 'base',
      anteBet: false,
      forceScatters: 4,
      seed,
    });
    const bonus = runFullBonusSession(mode, triggerTl.scatterResult.awardedSpins, seed);
    const total = Math.min(
      BASE_BET * MATH_CONFIG.maxWinMultiplier,
      triggerTl.totalWin + bonus.totalWin
    );
    totalReturn += total;
    if (total > maxWin) maxWin = total;
  }

  return {
    mode,
    trials,
    cost,
    rtp: (totalReturn / (trials * cost)) * 100,
    avgWin: totalReturn / trials,
    maxWin,
  };
}

console.log(`=== Sweet Bonanza 2500 Monte Carlo Audit (${TOTAL_SPINS.toLocaleString()} spins) ===`);
const base = runBaseSimulation(TOTAL_SPINS, false);
console.log(
  JSON.stringify(
    {
      spins: base.spins,
      elapsedSec: `${base.elapsedSec}s`,
      totalRtp: `${base.totalRtp.toFixed(2)}%`,
      baseGameRtp: `${base.baseRtp.toFixed(2)}%`,
      freeSpinsRtp: `${base.bonusRtp.toFixed(2)}%`,
      hitRate: `${base.hitRate.toFixed(2)}%`,
      bonusFrequency: `1 em ${base.bonusEveryN.toFixed(1)} spins (${base.bonusFreqPct.toFixed(3)}%)`,
      bonusTriggers: base.bonusTriggers,
      avgBonusWin: `${base.avgBonusWin.toFixed(2)}x`,
      avgFreeSpinsPerBonus: base.avgBonusSpins.toFixed(2),
      volatilityStdDev: base.stdDev.toFixed(2),
      maxWinObserved: `${base.maxSingleSpinWin.toFixed(2)}x`,
      maxBombObserved: `${base.maxBombObserved}x`,
      maxWinCapsHit: base.maxWinCapsHit,
      bigWins15to40x: base.bBig,
      megaWins40to100x: base.bMega,
      sensationalWins100xPlus: base.bSensational,
    },
    null,
    2
  )
);

const buyStd = runBuyBonusSimulation('free_spin', 10_000);
const buySup = runBuyBonusSimulation('super_free_spin', 10_000);
console.log('\n=== Bonus Buy Audits (10,000 buys each) ===');
console.log('Buy Standard (100x):', {
  rtp: `${buyStd.rtp.toFixed(2)}%`,
  avgWin: `${buyStd.avgWin.toFixed(2)}x`,
  maxWin: `${buyStd.maxWin.toFixed(2)}x`,
});
console.log('Buy Super (500x):', {
  rtp: `${buySup.rtp.toFixed(2)}%`,
  avgWin: `${buySup.avgWin.toFixed(2)}x`,
  maxWin: `${buySup.maxWin.toFixed(2)}x`,
});
