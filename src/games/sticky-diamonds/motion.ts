import type { Spin } from './engine.ts'

// Cadência clássica: no modo normal o 5.º rolo para aos 1,85 s. O Turbo só acelera os rolos.
export const TIMING = {
  normal: { first: 700, step: 230, anticipation: 900 },
  turbo: { first: 150, step: 54, anticipation: 54 },
} as const

export function schedule(result: Spin, turbo: boolean) {
  const t = TIMING[turbo ? 'turbo' : 'normal']
  let rays = 0
  let time = t.first
  return result.stops.map((_, col) => {
    const anticipation = rays >= 2 && !turbo
    const hasRay = result.scatters.some(i => Math.floor(i / 3) === col)
    const locks = result.locked.filter(i => Math.floor(i / 3) === col && !result.held.includes(i))
    const start = time
    time += anticipation ? t.anticipation : t.step
    if (hasRay) rays++
    return { start, time, anticipation, hasRay, locks }
  })
}

// Pausas de apresentação (ms). Nunca se trocam ecrãs no mesmo frame em que os rolos param.
export const PAUSE = {
  normal: { settle: 550, lock: 850, allWins: 750, line: 1100, afterWins: 600, scatter: 1700 },
  turbo: { settle: 140, lock: 300, allWins: 220, line: 320, afterWins: 160, scatter: 700 },
} as const