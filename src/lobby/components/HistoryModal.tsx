import {
  ArrowDownLeft,
  ArrowUpRight,
  Gem,
  Gift,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { formatCoins, type TransactionType } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';

interface HistoryModalProps {
  open: boolean;
  onClose: () => void;
}

type FilterTab = 'all' | 'wins' | 'rewards';

export function HistoryModal({ open, onClose }: HistoryModalProps) {
  const history = useWalletStore((s) => s.history);
  const totalSpins = useWalletStore((s) => s.totalSpins);
  const biggestWin = useWalletStore((s) => s.biggestWin);
  const biggestMultiplier = useWalletStore((s) => s.biggestMultiplier);

  const [tab, setTab] = useState<FilterTab>('all');

  if (!open) return null;

  const filtered = history.filter((tx) => {
    if (tab === 'wins') return tx.type === 'win';
    if (tab === 'rewards')
      return (
        tx.type === 'bonus_buy' ||
        tx.type === 'free_refill' ||
        tx.type === 'level_up' ||
        tx.type === 'reward' ||
        tx.type === 'diamond_spend'
      );
    return true;
  });

  const badgeForType = (type: TransactionType) => {
    switch (type) {
      case 'win':
        return {
          icon: <Trophy className="h-4 w-4 text-emerald-300" />,
          bg: 'bg-emerald-500/15',
          amountClass: 'text-emerald-300',
        };
      case 'free_refill':
      case 'level_up':
        return {
          icon: <Gift className="h-4 w-4 text-amber-300" />,
          bg: 'bg-amber-500/15',
          amountClass: 'text-amber-300',
        };
      case 'reward':
        return {
          icon: <Sparkles className="h-4 w-4 text-amber-300" />,
          bg: 'bg-amber-400/15',
          amountClass: 'text-amber-300',
        };
      case 'diamond_spend':
        return {
          icon: <Gem className="h-4 w-4 text-cyan-300" />,
          bg: 'bg-cyan-500/15',
          amountClass: 'text-cyan-300',
        };
      case 'bonus_buy':
        return {
          icon: <ArrowUpRight className="h-4 w-4 text-rose-300" />,
          bg: 'bg-rose-500/15',
          amountClass: 'text-rose-300',
        };
      default:
        return {
          icon: <ArrowDownLeft className="h-4 w-4 text-slate-300" />,
          bg: 'bg-white/8',
          amountClass: 'text-slate-300',
        };
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#111723] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-amber-50">
              Histórico de Prémios & Carteira
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Fechar histórico"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-3 border-b border-white/10 bg-white/[0.02] px-6 py-4">
          <div className="rounded-2xl border border-white/8 bg-[#0b1019] p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Rodadas
            </div>
            <div className="font-display mt-1 text-xl font-bold text-white">
              {totalSpins}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-[#0b1019] p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Maior Prémio
            </div>
            <div className="font-display mt-1 text-xl font-bold text-emerald-300">
              {formatCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-[#0b1019] p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Melhor Mult.
            </div>
            <div className="font-display mt-1 text-xl font-bold text-amber-300">
              {biggestMultiplier > 0 ? `${biggestMultiplier.toFixed(1)}×` : '—'}
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 px-6 pt-4">
          {(
            [
              ['all', 'Todos'],
              ['wins', 'Prémios'],
              ['rewards', 'Bónus & Diamantes'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === key
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/[0.05] text-slate-300 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Transactions List */}
        <div className="flex-1 overflow-y-auto p-6">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-sm text-slate-400">
              Ainda não há registos nesta categoria. Faz a tua primeira rodada ou gira a
              Roda da Fortuna!
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((tx) => {
                const style = badgeForType(tx.type);
                const sign = tx.amount > 0 ? '+' : '';
                const hasCoins = tx.amount !== 0;
                const hasDiamonds = typeof tx.diamonds === 'number' && tx.diamonds !== 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/6 bg-white/[0.025] px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.bg}`}
                      >
                        {style.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-100">
                          {tx.label}
                          {tx.multiplier && tx.multiplier >= 1 && (
                            <span className="ml-2 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                              {tx.multiplier.toFixed(1)}×
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400">
                          {tx.gameTitle} •{' '}
                          {new Date(tx.timestamp).toLocaleTimeString('pt-PT', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {hasCoins && (
                          <span className={`font-display text-sm font-bold ${style.amountClass}`}>
                            {sign}
                            {formatCoins(tx.amount)}
                          </span>
                        )}
                        {hasDiamonds && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-display text-xs font-bold ${
                              (tx.diamonds ?? 0) > 0
                                ? 'bg-cyan-400/15 text-cyan-200'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {(tx.diamonds ?? 0) > 0 ? '+' : ''}
                            {tx.diamonds}◆
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Saldo: {formatCoins(tx.balanceAfter)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
