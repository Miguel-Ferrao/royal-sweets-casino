import { X } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCompactCoins } from '../../core/formatMoney';
import { MATH_CONFIG } from '../wanted-dead-or-a-wild/config/mathConfig';
import {
  BONUS_TO_SCATTER,
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  VS_MULTIPLIERS,
  WANTED_SYMBOLS,
  type PayingSymbolId,
} from '../wanted-dead-or-a-wild/config/symbols';
import { roundCoins } from '../wanted-dead-or-a-wild/engine/cap';
import { SYMBOL_ART } from './assets';
import { BONUS_MODE_LIST } from './round';

interface RulesModalProps {
  open: boolean;
  bet: number;
  onClose: () => void;
}

const PAYING_ORDER: readonly PayingSymbolId[] = [
  'wild',
  'revolver',
  'whiskey',
  'moneyBag',
  'outlaw',
  'skull',
  'A',
  'K',
  'Q',
  'J',
  '10',
];

export function RulesModal({ open, bet, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="dl-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tabela de Pagamentos e Regras — Dust & Lead"
      onClick={onClose}
    >
      <div className="dl-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-500/20 px-4 py-3 sm:px-5">
          <div>
            <h2 className="dl-title text-base sm:text-lg">Tabela de Pagamentos e Regras</h2>
            <p className="text-[11px] text-[#c7b097]">
              Dust &amp; Lead · Grelha 5×5 · {PAYLINES.length} linhas fixas · Prémio Máximo{' '}
              {MATH_CONFIG.maxWinMultiplier.toLocaleString('pt-PT')}×
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar regras"
            onClick={() => {
              audioManager.play('click');
              onClose();
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-4 text-xs text-[#e5d6c6] sm:p-5">
          {/* Paying Symbols Paytable */}
          <section>
            <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Símbolos e Pagamentos (para aposta de {formatCompactCoins(bet)})
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PAYING_ORDER.map((id) => {
                const def = WANTED_SYMBOLS[id];
                const [p3, p4, p5] = def.payouts ?? [0, 0, 0];
                return (
                  <div
                    key={id}
                    className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/40 p-2"
                  >
                    <img
                      src={SYMBOL_ART[id]}
                      alt={def.name}
                      className="h-11 w-11 shrink-0 rounded-lg border border-amber-500/25 object-cover"
                      draggable={false}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-[#fef0c7]">{def.name}</div>
                      <div className="tabular mt-0.5 space-y-0.5 text-[11px] text-[#cbb6a0]">
                        {p5 > 0 && (
                          <div className="flex justify-between gap-1">
                            <span>5×</span>
                            <span className="font-bold text-amber-200">
                              {formatCompactCoins(roundCoins(bet * p5))} ({p5}×)
                            </span>
                          </div>
                        )}
                        {p4 > 0 && (
                          <div className="flex justify-between gap-1">
                            <span>4×</span>
                            <span>
                              {formatCompactCoins(roundCoins(bet * p4))} ({p4}×)
                            </span>
                          </div>
                        )}
                        {p3 > 0 && (
                          <div className="flex justify-between gap-1">
                            <span>3×</span>
                            <span>
                              {formatCompactCoins(roundCoins(bet * p3))} ({p3}×)
                            </span>
                          </div>
                        )}
                        {id === 'wild' && (
                          <div className="text-[10px] text-amber-400">
                            Substitui todos exceto VS e Scatters
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* DuelReels VS */}
          <section className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-3.5">
            <div className="flex items-start gap-3">
              <img
                src={SYMBOL_ART.vs}
                alt="VS DuelReels"
                className="h-12 w-12 shrink-0 rounded-lg border border-amber-400/50 object-cover"
                draggable={false}
              />
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  DuelReels™ (Símbolo VS)
                </h3>
                <p className="mt-1 leading-relaxed text-[#e5d6c6]">
                  Um símbolo <strong>VS</strong> expande para cobrir toda a coluna (1×5) como{' '}
                  <strong>Wild</strong> apenas se participar em pelo menos uma linha vencedora (ou se
                  aterrarem 5 símbolos VS). Dois pistoleiros — <strong>Bandido</strong> e{' '}
                  <strong>Xerife</strong> — entram em duelo com multiplicadores possíveis de{' '}
                  <strong className="text-amber-200">{VS_MULTIPLIERS.map((m) => `${m}×`).join(', ')}</strong>.
                  O multiplicador vencedor aplica-se à coluna inteira. Quando vários DuelReels
                  participam na mesma linha vencedora, os seus multiplicadores são{' '}
                  <strong>somados</strong>.
                </p>
              </div>
            </div>
          </section>

          {/* 3 Bonus Modes */}
          <section>
            <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Os 3 Modos de Bónus ({MATH_CONFIG.scattersToTriggerBonus}+ Scatters iguais ou Compra de Bónus)
            </h3>
            <div className="space-y-2">
              {BONUS_MODE_LIST.map((mode) => (
                <div
                  key={mode.id}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-black/40 p-3"
                >
                  <img
                    src={SYMBOL_ART[BONUS_TO_SCATTER[mode.id]]}
                    alt={mode.title}
                    className="h-11 w-11 shrink-0 rounded-lg border border-amber-500/35 object-cover"
                    draggable={false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[#fef0c7]">{mode.title}</span>
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-400/35">
                        Compra: {mode.costMultiplier}× · RTP {mode.rtp.toFixed(2)}%
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[#cbb6a0]">{mode.details}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 15 Fixed Paylines Diagram */}
          <section>
            <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              {PAYLINES.length} Linhas de Pagamento Fixas (da esquerda para a direita)
            </h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {PAYLINES.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-white/[0.08] bg-black/45 p-1.5 text-center"
                >
                  <div className="mb-1 text-[9px] font-bold text-[#b89f85]">Linha {idx + 1}</div>
                  <div className="grid grid-cols-5 gap-0.5">
                    {Array.from({ length: GRID_ROWS }, (_, row) =>
                      Array.from({ length: GRID_COLS }, (_, col) => {
                        const on = line[col] === row;
                        return (
                          <span
                            key={`${col}-${row}`}
                            className={`aspect-square rounded-[2px] ${
                              on ? 'bg-amber-400 shadow-[0_0_4px_#f59e0b]' : 'bg-white/10'
                            }`}
                          />
                        );
                      }),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* RTP & Max Win Summary */}
          <section className="rounded-xl border border-white/[0.08] bg-black/45 p-3 text-[11px] leading-relaxed text-[#cbb6a0]">
            <div>
              <strong className="text-[#fef0c7]">RTP Teórico:</strong> Jogo Base{' '}
              <strong>{MATH_CONFIG.targetRtp.base.toFixed(2)}%</strong> · Iron Rail Robbery{' '}
              <strong>{MATH_CONFIG.targetRtp.train.toFixed(2)}%</strong> · High Noon Duel{' '}
              <strong>{MATH_CONFIG.targetRtp.duel.toFixed(2)}%</strong> · Dead Man&apos;s Hand{' '}
              <strong>{MATH_CONFIG.targetRtp.dead.toFixed(2)}%</strong>.
            </div>
            <div className="mt-1">
              <strong className="text-[#fef0c7]">Teto de Prémio Máximo:</strong>{' '}
              <strong>{MATH_CONFIG.maxWinMultiplier.toLocaleString('pt-PT')}×</strong> a aposta base
              ({formatCompactCoins(roundCoins(bet * MATH_CONFIG.maxWinMultiplier))}). Se atingido
              durante um bónus, a sessão termina imediatamente e o prémio máximo é creditado.
            </div>
            <div className="mt-1">
              <strong className="text-[#fef0c7]">Moeda Virtual:</strong> Todos os valores em euros
              virtuais (€) são exclusivamente para entretenimento social (FUN) sem valor monetário
              real.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
