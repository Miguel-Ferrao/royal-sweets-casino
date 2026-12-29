import { random, type Draw, type Round } from './engine.ts'

// Todos os saldos internos são cêntimos inteiros. Sem arredondar prémios de risco.
export const STEPS = [0, 1, 2, 3, 5, 8, 12, 18, 25, 35, 50] as const
export const MAX_TRIES = 10
export const MAX_PRIZE = 1_000_000
export const MAX_BET = 10_000
export const MAX_CENTS = 50 * MAX_PRIZE * 100
export type Colour = 'red' | 'black'
export type Card = { colour: Colour; suit: string; rank: string }
export type Pot = {
  bank: number
  stake: number
  step: number
  tries: number
}

export function eligible(round: Round, bet: number, auto: boolean) {
  return !auto && !round.series.length && bet > 0 && bet <= MAX_BET &&
    round.base.multiplier > 0 && round.base.multiplier * bet <= MAX_PRIZE
}

export function startRisk(coins: number): Pot {
  if (!(coins > 0 && coins <= MAX_PRIZE && Number.isSafeInteger(coins * 100))) throw new RangeError('Prémio inválido')
  return { bank: 0, stake: coins * 100, step: 1, tries: 0 }
}
export function payout(p: Pot) { return p.bank + p.stake }

export function split(p: Pot): Pot {
  if (p.stake < 2) throw new RangeError('Prémio indivisível')
  const keep = Math.floor(p.stake / 2)
  return { ...p, bank: p.bank + keep, stake: p.stake - keep, step: 1 }
}

export function odds(step: number) {
  if (!Number.isInteger(step) || step < 1 || step >= STEPS.length - 1) throw new RangeError('Degrau terminal')
  const low = STEPS[step - 1], current = STEPS[step], high = STEPS[step + 1]
  return { low, current, high, numerator: current - low, denominator: high - low }
}
export function canPlay(p: Pot, mode: 'cards' | 'ladder') {
  if (!p.stake || p.tries >= MAX_TRIES || p.step === STEPS.length - 1) return false
  const upper = mode === 'cards' ? p.stake * 2 : p.stake / STEPS[p.step] * STEPS[p.step + 1]
  return p.bank + upper <= MAX_CENTS
}
export function climb(p: Pot, draw: Draw = random): Pot {
  if (!canPlay(p, 'ladder')) throw new RangeError('Fim da escada')
  const { numerator, denominator, current } = odds(p.step)
  const step = p.step + (draw(denominator) < numerator ? 1 : -1)
  return { ...p, step, stake: p.stake / current * STEPS[step], tries: p.tries + 1 }
}
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R']
const suits = ['♥', '♦', '♣', '♠']
export function turnCard(p: Pot, choice: Colour, draw: Draw = random) {
  if (!canPlay(p, 'cards')) throw new RangeError('Fim das cartas')
  const n = draw(52)
  const colour: Colour = n < 26 ? 'red' : 'black'
  const card: Card = { colour, suit: suits[Math.floor(n / 13)], rank: ranks[n % 13] }
  const pot = { ...p, tries: p.tries + 1, stake: choice === colour ? 2 * p.stake : 0 }
  return { pot, card }
}
