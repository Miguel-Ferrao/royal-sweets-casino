import { resolveMerlinSpin } from '../src/games/power-of-merlin-megaways/MerlinEngine';
import { SCATTER_FREE_SPINS_TABLE } from '../src/games/power-of-merlin-megaways/mathConfig';
const BUYS = Number(process.argv[2] ?? 5000);
let won = 0; const dist: Record<number, number> = {};
for (let i = 0; i < BUYS; i++) {
  const t = resolveMerlinSpin({ baseBet: 1, mode: 'base', forceBonusBuyScatters: true });
  const c = t.scatterSummary.count; dist[c] = (dist[c] ?? 0) + 1;
  let total = t.totalWin; let spins = t.scatterSummary.awardedSpins || (SCATTER_FREE_SPINS_TABLE as any)[c] || 10;
  let mult = 1;
  while (spins > 0 && total < 40000) {
    spins--;
    const s = resolveMerlinSpin({ baseBet: 1, mode: 'free_spin', currentMultiplier: mult, alreadyWonInSession: total });
    total += s.totalWin; mult = s.endingMultiplier;
    if (s.scatterSummary.retriggeredFreeSpins) spins += s.scatterSummary.retriggerSpins;
  }
  won += Math.min(total, 40000);
}
console.log('dist', dist, 'RTP', (won / (BUYS * 150) * 100).toFixed(2) + '%');
