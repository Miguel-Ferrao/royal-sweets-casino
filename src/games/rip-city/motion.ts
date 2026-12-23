import type { RipSpin } from './engine.ts';
import { CAT, FS, LINES } from './math.ts';

export function pace(turbo: boolean) {
  const ms = (normal: number) => normal * (turbo ? 0.35 : 1);
  return {
    cycle: ms(160),
    landing: ms(300),
    first: ms(900),
    interval: ms(380),
    anticipation: ms(850),
    impact: ms(350),
    grow: ms(650),
    reveal: ms(700),
    count: ms(1000),
    win: ms(1400),
    bonus: ms(2600),
    afterLoss: ms(900),
    afterWin: ms(700),
    celebration: ms(2800),
  };
}

export function reelStops(grid: number[], timing: ReturnType<typeof pace>) {
  let scatters = 0;
  let at = timing.first;
  return [0, 1, 2, 3, 4].map((reel) => {
    if (reel > 0) at += timing.interval + (scatters >= 2 ? timing.anticipation : 0);
    const scatter = grid.slice(reel * 5, reel * 5 + 5).includes(FS);
    if (scatter) scatters++;
    // End on a complete strip before landing, even after an anticipation.
    const rolling = at - timing.landing;
    const cycles = Math.round(rolling / timing.cycle);
    return { cycles, cycle: rolling / cycles, at, scatter, scatters };
  });
}

// Head-only wins also stretch visually. Only the resolver awards multipliers.
export function visibleCats(board: RipSpin) {
  const cats = [...board.newExpandingWilds];
  board.grid.forEach((id, index) => {
    const row = index % 5;
    const reel = Math.floor(index / 5);
    if (id !== CAT || row === 4 || cats.some((c) => c.reel === reel)) return;
    if (board.lines.some((hit) => reel < hit.count && LINES[hit.line][reel] === row))
      cats.push({ reel, row, multiplier: 1 });
  });
  return cats.sort((a, b) => a.reel - b.reel);
}

export function winTitle(multiplier: number) {
  return multiplier >= 75
    ? 'EPIC WIN'
    : multiplier >= 35
      ? 'MEGA WIN'
      : multiplier >= 15
        ? 'BIG WIN'
        : '';
}
