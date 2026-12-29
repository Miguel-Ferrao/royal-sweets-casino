import { SERIES_LENGTH, type Round } from './engine.ts'

/** Cada momento em que o bónus espera pelo jogador. Nada avança sozinho. */
export type Gate =
  | { kind: 'start'; scatterWin: number }
  | { kind: 'spin'; series: number; index: number; current: number; total: number }
  | { kind: 'retrigger'; series: number }
  | { kind: 'collect'; total: number; spins: number }

/** Sequência exata de autorizações manuais de uma ronda com Rodadas Grátis. */
export function gates(round: Round): Gate[] {
  if (!round.series.length) return []
  const total = round.series.length * SERIES_LENGTH
  const scatterWin = round.base.wins.find(w => w.symbol === 'scatter')?.multiplier ?? 0
  const list: Gate[] = [{ kind: 'start', scatterWin }]
  round.series.forEach((spins, series) => {
    if (series > 0) list.push({ kind: 'retrigger', series })
    spins.forEach((_, i) => list.push({ kind: 'spin', series, index: i + 1, current: series * SERIES_LENGTH + i + 1, total }))
  })
  list.push({ kind: 'collect', total: round.bonus, spins: total })
  return list
}

export const GATE_LABEL: Record<Gate['kind'], string> = {
  start: 'Iniciar Rodadas Grátis',
  spin: 'Rodar',
  retrigger: 'Iniciar Nova Série',
  collect: 'Recolher',
}

/** Teclas que confirmam qualquer espera do bónus. */
export const isConfirmKey = (code: string) => code === 'Space' || code === 'Enter' || code === 'NumpadEnter'