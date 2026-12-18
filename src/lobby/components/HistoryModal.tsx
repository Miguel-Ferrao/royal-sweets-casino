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
        tx.type === 'diamond_spend' ||
        tx.type === 'vault_deposit' ||
        tx.type === 'vault_withdraw' ||
        tx.type === 'rakeback_claim'
      );
    return true;
  });

  const badgeForType = (type: TransactionType) => {
    switch (type) {
      case 'win':
      case 'rakeback_claim':
        return {
          icon:
            type === 'rakeback_claim' ? (
              <Sparkles className="h-4 w-4 text-[#10B981]" />
            ) : (
              <Trophy className="h-4 w-4 text-[#10B981]" />
            ),
          bg: 'bg-[#10B981]/12',
          amountClass: 'text-[#10B981]',
        };
      case 'free_refill':
      case 'level_up':
      case 'reward':
      case 'vault_withdraw':
        return {
          icon:
            type === 'reward' ? (
              <Sparkles className="h-4 w-4 text-[#E5B84B]" />
            ) : type === 'vault_withdraw' ? (
              <ArrowDownLeft className="h-4 w-4 text-[#E5B84B]" />
            ) : (
              <Gift className="h-4 w-4 text-[#E5B84B]" />
            ),
          bg: 'bg-[#E5B84B]/12',
          amountClass: 'text-[#E5B84B]',
        };
      case 'vault_deposit':
        return {
          icon: <ArrowUpRight className="h-4 w-4 text-[#00E5FF]" />,
          bg: 'bg-[#00E5FF]/12',
          amountClass: 'text-[#00E5FF]',
        };
      case 'diamond_spend':
        return {
          icon: <Gem className="h-4 w-4 text-[#E5B84B]" />,
          bg: 'bg-[#E5B84B]/10',
          amountClass: 'text-[#8B95A5]',
        };
      case 'bonus_buy':
        return {
          icon: <ArrowUpRight className="h-4 w-4 text-[#8B95A5]" />,
          bg: 'bg-white/[0.06]',
          amountClass: 'text-[#CBD5E1]',
        };
      default:
        return {
          icon: <ArrowDownLeft className="h-4 w-4 text-[#8B95A5]" />,
          bg: 'bg-white/[0.05]',
          amountClass: 'text-[#8B95A5]',
        };
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="glass-panel relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00E5FF]/60 to-transparent" />
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#E5B84B]" />
            <h2 className="text-base font-bold text-white">
              Histórico de Prémios & Carteira
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#8B95A5] transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar histórico"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 border-b border-white/[0.08] bg-[#060913]/70 px-5 py-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B1224]/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Rodadas
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">
              {totalSpins}
            </div>
          </div>
          <div className="rounded-xl border border-[#10B981]/20 bg-[#0B1224]/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Maior Prémio
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#10B981]">
              {formatCoins(biggestWin)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5B84B]/22 bg-[#0B1224]/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
              Melhor Mult.
            </div>
            <div className="tabular mt-1 text-lg font-bold text-[#E5B84B]">
              {biggestMultiplier > 0 ? `${biggestMultiplier.toFixed(1)}×` : '—'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-5 pt-4">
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
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === key
                  ? 'border border-[#00E5FF]/45 bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'bg-white/[0.04] text-[#8B95A5] hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] py-12 text-center text-xs text-[#8B95A5]">
              Ainda não existem registos nesta categoria.
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((tx) => {
                const style = badgeForType(tx.type);
                const sign = tx.amount > 0 ? '+' : '';
                const hasCoins = tx.amount !== 0;
                const hasDiamonds = typeof tx.diamonds === 'number' && tx.diamonds !== 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#111622] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.bg}`}
                      >
                        {style.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white sm:text-sm">
                          {tx.label}
                          {tx.multiplier && tx.multiplier >= 1 && (
                            <span className="tabular ml-2 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E5B84B]">
                              {tx.multiplier.toFixed(1)}×
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8B95A5]">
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
                          <span className={`tabular text-xs font-bold sm:text-sm ${style.amountClass}`}>
                            {sign}
                            {formatCoins(tx.amount)}
                          </span>
                        )}
                        {hasDiamonds && (
                          <span className="tabular rounded bg-[#E5B84B]/12 px-1.5 py-0.5 text-[11px] font-bold text-[#E5B84B]">
                            {(tx.diamonds ?? 0) > 0 ? '+' : ''}
                            {tx.diamonds}◆
                          </span>
                        )}
                      </div>
                      <div className="tabular text-[10px] text-[#8B95A5]">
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
