import { BASE, FREE, SYMBOLS, type SymbolId } from './strips.ts'

export const LINES = [
  [1,1,1,1,1], [0,0,0,0,0], [2,2,2,2,2], [0,1,2,1,0], [2,1,0,1,2],
  [0,0,1,2,2], [2,2,1,0,0], [1,0,0,0,1], [1,2,2,2,1], [1,0,1,2,1],
] as const
export const PAY = {
  seven: [5, 20, 200], bell: [2.5, 10, 50], watermelon: [1.5, 5, 25], grapes: [1.5, 5, 25],
  plum: [0.5, 2, 10], orange: [0.5, 2, 10], lemon: [0.5, 2, 10], cherries: [0.5, 2, 10],
  scatter: [2, 10, 100],
} as const
export const SERIES_LENGTH = 11
export const MAX_SERIES = 20
export const MYSTERY_PERCENT = 12
export type Draw = (size: number) => number

// A rejeição só elimina o resto da divisão de 2^32. Nunca se repete uma paragem.
export function uniform(word: () => number): Draw {
  return size => {
    if (!Number.isSafeInteger(size) || size < 1 || size > 2 ** 32) throw new RangeError('Intervalo inválido')
    const limit = 2 ** 32 - (2 ** 32 % size)
    let n = word()
    while (n >= limit) n = word()
    return n % size
  }
}

const buffer = new Uint32Array(1)
export const random = uniform(() => crypto.getRandomValues(buffer)[0])

export function seeded(seed: number): Draw {
  return uniform(() => {
    seed = (seed + 0x6d2b79f5) >>> 0
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return (x ^ (x >>> 14)) >>> 0
  })
}

export type Win = {
  line: number | null
  symbol: keyof typeof PAY
  cells: number[]
  multiplier: number
}
export type Spin = {
  grid: SymbolId[]
  stops: number[]
  held: number[]
  locked: number[]
  wins: Win[]
  scatters: number[]
  multiplier: number
}
export type Round = ReturnType<typeof playRound>

const decode = (tape: string) => Array.from(tape, c => SYMBOLS[c as keyof typeof SYMBOLS])
const baseReels = BASE.map(decode)
const freeReels = FREE.map(decode)

// Grelha por colunas: 3 × rolo + fila. O segundo rolo não tem diamantes,
// pelo que determina o único símbolo pagável de cada linha.
export function evaluate(grid: readonly SymbolId[]) {
  const wins: Win[] = []
  const scatters: number[] = []
  let multiplier = 0
  for (let i = 0; i < grid.length; i++) if (grid[i] === 'scatter') scatters.push(i)
  for (let i = 0; i < LINES.length; i++) {
    const rows = LINES[i]
    const symbol = grid[3 + rows[1]]
    if (symbol === 'wild' || symbol === 'scatter') continue
    let count = 0
    for (; count < 5; count++) {
      const tile = grid[3 * count + rows[count]]
      if (tile !== symbol && tile !== 'wild') break
    }
    if (count < 3) continue
    const pay = PAY[symbol][count - 3]
    wins.push({ line: i + 1, symbol, cells: rows.slice(0, count).map((r, c) => 3 * c + r), multiplier: pay })
    multiplier += pay
  }
  if (scatters.length >= 3) {
    const pay = PAY.scatter[scatters.length - 3]
    wins.push({ line: null, symbol: 'scatter', cells: scatters, multiplier: pay })
    multiplier += pay
  }
  return { wins, scatters, multiplier }
}

export function spin(draw: Draw, free = false, held: number[] = []): Spin {
  const reels = free ? freeReels : baseReels
  const stops: number[] = []
  const grid: SymbolId[] = []
  const locked: number[] = []
  for (const tape of reels) {
    const stop = draw(tape.length)
    stops.push(stop)
    for (let offset = 0; offset < 3; offset++) {
      const index = grid.length
      const tile = free && held.includes(index) ? 'wild' : tape[(stop + offset) % tape.length]
      grid.push(tile)
      if (free && tile === 'wild') locked.push(index)
    }
  }
  return { grid, stops, held: free ? held : [], locked, ...evaluate(grid) }
}

export function playRound(draw: Draw = random) {
  const base = spin(draw)
  const series: Spin[][] = []
  let bonus = 0
  if (base.scatters.length >= 3) {
    do {
      const spins: Spin[] = []
      let held: number[] = []
      for (let k = 0; k < SERIES_LENGTH; k++) {
        const result = spin(draw, true, held)
        held = result.locked
        bonus += result.multiplier
        spins.push(result)
      }
      series.push(spins)
    } while (series.length < MAX_SERIES && draw(100) < MYSTERY_PERCENT)
  }
  return { base, series, bonus, multiplier: base.multiplier + bonus }
}
