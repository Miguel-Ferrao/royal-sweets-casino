import type { Spin } from './engine.ts'

export function schedule(result: Spin, turbo: boolean) {
  let rays = 0
  let time = turbo ? 150 : 610
  return result.stops.map((_, col) => {
    const anticipation = rays >= 2 && !turbo
    const hasRay = result.scatters.some(i => Math.floor(i / 3) === col)
    const locks = result.locked.filter(i => Math.floor(i / 3) === col && !result.held.includes(i))
    const start = time
    time += anticipation ? 790 : turbo ? 54 : 168
    if (hasRay) rays++
    return { start, time, anticipation, hasRay, locks }
  })
}
