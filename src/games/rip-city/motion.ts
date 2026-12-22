import { FS } from './math.ts';

// All delays are presentation only. The board has already been resolved.
export function pace(turbo: boolean) {
  const ms = (normal: number) => Math.round(normal * (turbo ? 0.38 : 1));
  return {
    cycle: ms(160),
    landing: ms(340),
    impact: ms(220),
    grow: ms(460),
    reveal: ms(450),
    count: ms(640),
    win: ms(960),
    bonus: ms(2000),
    nextFree: ms(340),
    nextAuto: ms(520),
  };
}

export function reelStops(grid: number[], timing: ReturnType<typeof pace>) {
  let scatters = 0;
  let cycles = 2;
  return [0, 1, 2, 3, 4].map((reel) => {
    // Anticipation starts only once the second FS is visible.
    if (reel > 0) cycles += scatters >= 2 ? 4 : 1;
    const scatter = grid.slice(reel * 5, reel * 5 + 5).includes(FS);
    if (scatter) scatters++;
    return { cycles, at: cycles * timing.cycle + timing.landing, scatter, scatters };
  });
}
