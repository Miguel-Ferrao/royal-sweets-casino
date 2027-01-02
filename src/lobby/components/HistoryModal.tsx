import { formatHudAmount } from '../../core/formatMoney';
import { formatIntPt, formatMultiplierPt } from '../../core/formatPt';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { formatCoins, type TransactionType } from '../../core/types/game';
import { DiamondIcon, GiftBonusIcon, TrophyIcon } from '../../core/ui/CasinoIcons';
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
              <Sparkles className="h-4 w-4 text-reward" />
            ) : (
              <TrophyIcon size={16} active className="text-reward" />
            ),
          bg: 'bg-reward/12',
          amountClass: 'text-reward',
        };
      case 'free_refill':
      case 'level_up':
      case 'reward':
      case 'vault_withdraw':
        return {
          icon:
            type === 'reward' ? (
              <Sparkles className="h-4 w-4 text-reward" />
            ) : type === 'vault_withdraw' ? (
              <ArrowDownLeft className="h-4 w-4 text-reward" />
            ) : (
              <GiftBonusIcon size={16} active className="text-reward" />
            ),
          bg: 'bg-reward/12',
          amountClass: 'text-reward',
        };
      case 'vault_deposit':
        return {
          icon: <ArrowUpRight className="h-4 w-4 text-coral" />,
          bg: 'bg-coral/12',
          amountClass: 'text-coral',
        };
      case 'diamond_spend':
        return {
          icon: <DiamondIcon size={16} active className="text-reward" />,
          bg: 'bg-reward/10',
          amountClass: 'text-muted',
        };
      case 'bonus_buy':
        return {
          icon: <ArrowUpRight className="h-4 w-4 text-muted" />,
          bg: 'bg-white/[0.06]',
          amountClass: 'text-[#CBD5E1]',
        };
      default:
        return {
          icon: <ArrowDownLeft className="h-4 w-4 text-muted" />,
          bg: 'bg-white/[0.05]',
          amountClass: 'text-muted',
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
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/60 to-transparent" />
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <TrophyIcon size={18} active className="text-reward" />
            <h2 className="text-base font-bold text-white">
              Histórico de Prémios & Carteira
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar histórico"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 border-b border-white/[0.08] bg-night/70 px-5 py-4">
          <div className="rounded-xl border border-white/[0.08] bg-night/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
              Rodadas
            </div>
            <div className="tabular mt-1 text-lg font-bold text-white">
              {formatIntPt(totalSpins)}
            </div>
          </div>
          <div className="rounded-xl border border-reward/20 bg-night/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
              Maior Prémio
            </div>
            <div className="tabular mt-1 text-lg font-bold text-reward">
              <span title={formatCoins(biggestWin)}>{formatHudAmount(biggestWin, { threshold: 1e9 }).display}</span>
            </div>
          </div>
          <div className="rounded-xl border border-reward/22 bg-night/80 p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
              Melhor Mult.
            </div>
            <div className="tabular mt-1 text-lg font-bold text-reward">
              {biggestMultiplier > 0 ? formatMultiplierPt(biggestMultiplier, 1) : '—'}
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
                  ? 'border border-coral/45 bg-coral/15 text-coral'
                  : 'bg-white/[0.04] text-muted hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] py-12 text-center text-xs text-muted">
              Ainda não existem registos nesta categoria.
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((tx) => {
                const style = badgeForType(tx.type);
                const sign = Number(tx.amount) > 0 ? '+' : '';
                const hasCoins = tx.amount !== 0;
                const hasDiamonds = typeof tx.diamonds === 'number' && tx.diamonds !== 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-night px-3.5 py-2.5"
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
                            <span className="tabular ml-2 rounded bg-reward/15 px-1.5 py-0.5 text-[10px] font-bold text-reward">
                              {formatMultiplierPt(tx.multiplier, 1)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted">
                          {tx.gameTitle?.replace(/^Royal Sweets(?: Casino)?$/i, 'Ferrão Play')} •{' '}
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
                            <span title={formatCoins(tx.amount)}>{formatHudAmount(tx.amount, { threshold: 1e9 }).display}</span>
                          </span>
                        )}
                        {hasDiamonds && (
                          <span className="tabular rounded bg-reward/12 px-1.5 py-0.5 text-[11px] font-bold text-reward">
                            {(tx.diamonds ?? 0) > 0 ? '+' : ''}
                            {formatIntPt(tx.diamonds ?? 0)}◆
                          </span>
                        )}
                      </div>
                      <div className="tabular text-[10px] text-muted">
                        Saldo: <span title={formatCoins(tx.balanceAfter)}>{formatHudAmount(tx.balanceAfter, { threshold: 1e9 }).display}</span>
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
