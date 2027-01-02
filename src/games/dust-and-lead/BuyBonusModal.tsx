import { Coins, Minus, Plus, ShieldAlert, X } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { BetValueInput } from '../../core/BetValueInput';
import { BuyMax } from '../../core/BuyMax';
import { formatCoins, formatCompactCoins } from '../../core/formatMoney';
import { multiply } from '../../core/money';
import type { useBetLadder } from '../../core/useBetLadder';
import { BONUS_TO_SCATTER, type BonusModeId } from '../wanted-dead-or-a-wild/config/symbols';
import { SYMBOL_ART } from './assets';
import { BONUS_MODE_LIST, BONUS_MODES } from './round';

interface BuyBonusModalProps {
  open: boolean;
  selected: BonusModeId;
  onSelect: (mode: BonusModeId) => void;
  betIndex: number;
  setBetIndex: (idx: number) => void;
  ladder: ReturnType<typeof useBetLadder>;
  bet: number;
  onConfirm: (mode: BonusModeId) => void;
  onOpenRefill: () => void;
  onClose: () => void;
}

export function BuyBonusModal({
  open,
  selected,
  onSelect,
  betIndex,
  setBetIndex,
  ladder,
  bet,
  onConfirm,
  onOpenRefill,
  onClose,
}: BuyBonusModalProps) {
  if (!open) return null;

  const activeInfo = BONUS_MODES[selected];
  const factor = activeInfo.costMultiplier;
  const totalCost = multiply(bet, factor);
  const canAfford = ladder.covers(factor);
  const maxStepIdx = ladder.limitIndex(factor);
  const pos = Math.min(betIndex, ladder.steps.length - 1);

  return (
    <div
      className="dl-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Comprar Bónus — Dust & Lead"
      onClick={onClose}
    >
      <div className="dl-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-500/20 px-4 py-3 sm:px-5">
          <div>
            <h2 className="dl-title text-base sm:text-lg">Comprar Bónus</h2>
            <p className="text-[11px] text-[#c7b097]">
              Entrada imediata num dos 3 modos de bónus · XP 0,5× na compra
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar compra de bónus"
            onClick={() => {
              audioManager.play('click');
              onClose();
            }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {BONUS_MODE_LIST.map((mode) => {
              const isSelected = mode.id === selected;
              const modeCost = multiply(bet, mode.costMultiplier);
              const affordableMode = ladder.covers(mode.costMultiplier);
              const scatterImg = SYMBOL_ART[BONUS_TO_SCATTER[mode.id]];
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-buy-mode={mode.id}
                  onClick={() => {
                    audioManager.play('click');
                    onSelect(mode.id);
                  }}
                  className={`group flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-amber-400/90 bg-gradient-to-b from-amber-950/75 to-[#180d09] shadow-[0_0_24px_rgba(217,119,6,0.3)]'
                      : 'border-white/[0.1] bg-black/35 hover:border-amber-500/45 hover:bg-black/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <img
                        src={scatterImg}
                        alt={mode.title}
                        className="h-12 w-12 shrink-0 rounded-lg border border-amber-500/35 object-cover shadow"
                        draggable={false}
                      />
                      <div className="min-w-0">
                        <span className="inline-block rounded bg-red-950/90 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-300 ring-1 ring-amber-500/35">
                          {mode.costMultiplier}× Aposta
                        </span>
                        <h3 className="mt-1 truncate text-sm font-extrabold text-[#fef0c7]">
                          {mode.title}
                        </h3>
                      </div>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[#d7c3ad]">
                      {mode.summary}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-white/[0.08] pt-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#a89079]">
                        Custo
                      </span>
                      <span
                        title={formatCoins(modeCost)}
                        className={`tabular text-sm font-black ${
                          affordableMode ? 'text-[#fde68a]' : 'text-rose-400'
                        }`}
                      >
                        {formatCompactCoins(modeCost)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-[#9b846d]">
                      <span>{mode.badge}</span>
                      <span>RTP {mode.rtp.toFixed(2)}%</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bet Stake Controls inside Buy Modal */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-black/45 px-3.5 py-3">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#b99f84]">
                Aposta Base da Compra
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Diminuir aposta base"
                  disabled={pos <= 0}
                  onClick={() => {
                    audioManager.play('click');
                    setBetIndex(Math.max(0, pos - 1));
                  }}
                  className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <BetValueInput
                  title={formatCoins(ladder.selected)}
                  onCommit={(val) => ladder.applyCustomBet(val, factor)}
                  className="dl-bet-select tabular min-w-[66px] text-center text-sm font-bold text-white"
                >
                  {formatCompactCoins(bet)}
                </BetValueInput>
                <button
                  type="button"
                  aria-label="Aumentar aposta base"
                  disabled={pos >= maxStepIdx}
                  onClick={() => {
                    audioManager.play('click');
                    setBetIndex(Math.min(maxStepIdx, pos + 1));
                  }}
                  className="btn-ghost-dark flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <BuyMax ladder={ladder} factor={factor} />
              <span className="text-[11px] text-[#b99f84]">
                Saldo:{' '}
                <strong className="tabular text-white" title={formatCoins(ladder.balance)}>
                  {formatCompactCoins(ladder.balance)}
                </strong>
              </span>
            </div>
          </div>

          {!canAfford && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              <span className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                Saldo insuficiente para {activeInfo.title} ({formatCompactCoins(totalCost)}).
              </span>
              <button
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  onClose();
                  onOpenRefill();
                }}
                className="shrink-0 rounded-md bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-500/30"
              >
                Recarregar
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-amber-500/20 bg-black/45 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#b99f84]">
              {activeInfo.title} ({factor}×)
            </div>
            <div
              className="tabular truncate text-base font-black text-[#fde68a]"
              title={formatCoins(totalCost)}
            >
              {formatCompactCoins(totalCost)}
            </div>
          </div>
          <button
            type="button"
            data-buy-confirm
            disabled={!canAfford}
            onClick={() => {
              audioManager.play('click');
              onConfirm(selected);
            }}
            className="dl-spin-btn flex h-10 items-center gap-2 rounded-lg px-5 text-sm font-extrabold disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Coins className="h-4 w-4" />
            <span>Comprar Bónus</span>
          </button>
        </div>
      </div>
    </div>
  );
}
