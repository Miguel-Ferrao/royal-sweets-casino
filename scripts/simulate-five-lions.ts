import { FiveLionsEngine } from '../src/games/five-lions-megaways/engine/FiveLionsEngine';
import {
  FIVE_LIONS_MAX_WIN_CAP_MULT,
} from '../src/games/five-lions-megaways/config/mathConfig';
import {
  FREE_SPIN_OPTIONS,
  type FreeSpinVolatilityId,
} from '../src/games/five-lions-megaways/config/symbols';

const TOTAL_SPINS = 500_000;
const BASE_BET = 1.0;

function runSimulation() {
  const engine = new FiveLionsEngine(20260505);
  const startMs = Date.now();

  let totalWagered = 0;
  let baseGameReturn = 0;
  let freeSpinsReturn = 0;
  let hits = 0;
  let bonusTriggers = 0;
  let totalFreeSpinsPlayed = 0;
  let maxSingleSpinMult = 0;
  let maxBonusMult = 0;
  let sumSqReturn = 0;
  let bigWins15x = 0;
  let megaWins35x = 0;
  let sensationalWins75x = 0;
  let maxWaysHits = 0;

  // Rotate evenly across all 7 Free Spins picker options when triggered
  const pickerIds: FreeSpinVolatilityId[] = FREE_SPIN_OPTIONS.map((o) => o.id);
  const optionStats: Record<string, { count: number; totalReturn: number }> = {};
  for (const id of pickerIds) {
    optionStats[id] = { count: 0, totalReturn: 0 };
  }

  for (let i = 0; i < TOTAL_SPINS; i++) {
    totalWagered += BASE_BET;
    const res = engine.spin({
      baseBet: BASE_BET,
      mode: 'base',
      anteBet: false,
    });

    if (res.megaways === 200_704) maxWaysHits += 1;

    let roundWin = res.totalWin;
    baseGameReturn += res.totalWin;
    if (res.totalWin > 0) hits += 1;
    if (res.totalMultiplier > maxSingleSpinMult) {
      maxSingleSpinMult = res.totalMultiplier;
    }

    if (res.scatterResult.triggeredFreeSpins) {
      bonusTriggers += 1;
      const chosenId = pickerIds[bonusTriggers % pickerIds.length];
      const choice = engine.resolveFreeSpinOption(chosenId);

      let remaining = choice.spins;
      let bonusAccum = 0;
      const cap = BASE_BET * FIVE_LIONS_MAX_WIN_CAP_MULT - res.totalWin;

      while (remaining > 0 && bonusAccum < cap) {
        remaining -= 1;
        totalFreeSpinsPlayed += 1;
        const fsRes = engine.spin({
          baseBet: BASE_BET,
          mode: 'free_spin',
          freeSpinMultipliers: choice.multipliers,
          remainingWinCap: Math.max(0, cap - bonusAccum),
        });
        bonusAccum += fsRes.totalWin;
        if (fsRes.scatterResult.retriggeredFreeSpins) {
          remaining += choice.spins;
        }
        if (fsRes.maxWinCapped) break;
      }

      freeSpinsReturn += bonusAccum;
      roundWin += bonusAccum;
      optionStats[chosenId].count += 1;
      optionStats[chosenId].totalReturn += bonusAccum;
      if (bonusAccum / BASE_BET > maxBonusMult) {
        maxBonusMult = bonusAccum / BASE_BET;
      }
    }

    const roundMult = roundWin / BASE_BET;
    sumSqReturn += roundMult * roundMult;
    if (roundMult >= 75) sensationalWins75x += 1;
    else if (roundMult >= 35) megaWins35x += 1;
    else if (roundMult >= 15) bigWins15x += 1;
  }

  const totalReturn = baseGameReturn + freeSpinsReturn;
  const totalRtp = (totalReturn / totalWagered) * 100;
  const baseRtp = (baseGameReturn / totalWagered) * 100;
  const fsRtp = (freeSpinsReturn / totalWagered) * 100;
  const hitRate = (hits / TOTAL_SPINS) * 100;
  const bonusFreq = bonusTriggers > 0 ? TOTAL_SPINS / bonusTriggers : 0;
  const mean = totalReturn / TOTAL_SPINS;
  const variance = sumSqReturn / TOTAL_SPINS - mean * mean;
  const stdDev = Math.sqrt(Math.max(0, variance));
  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);

  console.log('==============================================================');
  console.log(` 5 LIONS MEGAWAYS — MONTE CARLO AUDIT (${TOTAL_SPINS.toLocaleString()} SPINS)`);
  console.log('==============================================================');
  console.log(` Total RTP:             ${totalRtp.toFixed(2)}%`);
  console.log(`   ├─ Base Game RTP:    ${baseRtp.toFixed(2)}%`);
  console.log(`   └─ Free Spins RTP:   ${fsRtp.toFixed(2)}%`);
  console.log(` Base Hit Rate:         ${hitRate.toFixed(2)}%`);
  console.log(` Bonus Frequency:       1 em ${bonusFreq.toFixed(1)} spins (${bonusTriggers} bónus)`);
  console.log(` Avg Bonus Win:         ${(bonusTriggers > 0 ? freeSpinsReturn / bonusTriggers : 0).toFixed(2)}×`);
  console.log(` Volatility (StdDev):   ${stdDev.toFixed(2)} (High Volatility)`);
  console.log(` Max Single Base Spin:  ${maxSingleSpinMult.toFixed(2)}×`);
  console.log(` Max Bonus Round:       ${maxBonusMult.toFixed(2)}×`);
  console.log(` Big(15×+)/Mega(35×+)/Sens(75×+): ${bigWins15x} / ${megaWins35x} / ${sensationalWins75x}`);
  console.log(` 200,704 Max Ways Hits: ${maxWaysHits} | Total FS Played: ${totalFreeSpinsPlayed}`);
  console.log('--------------------------------------------------------------');
  console.log(' Free Spins Picker Option Breakdown (Avg Bonus Payout):');
  for (const id of pickerIds) {
    const s = optionStats[id];
    const avg = s.count > 0 ? s.totalReturn / s.count : 0;
    console.log(`   ${id.padEnd(12)} -> avg ${avg.toFixed(2)}× (${s.count} triggers)`);
  }
  console.log(` Completed in ${elapsedSec}s`);
  console.log('==============================================================');
}

runSimulation();
