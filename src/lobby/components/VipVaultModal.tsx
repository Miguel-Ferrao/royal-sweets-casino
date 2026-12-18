import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Coins,
  Crown,
  Lock,
  Percent,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Vault,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  getNextVipTier,
  getVipTierForXp,
  maxBetForLevel,
  nextBetTierInfo,
} from '../../core/progression/vipConfig';
import { formatCoins, formatWholeCoins } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';

export type VipVaultModalTab = 'vault' | 'rakeback';

interface VipVaultModalProps {
  open: boolean;
  initialTab?: VipVaultModalTab;
  onClose: () => void;
  onOpenVipPage?: () => void;
}

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

export function VipVaultModal({
  open,
  initialTab = 'vault',
  onClose,
  onOpenVipPage,
}: VipVaultModalProps) {
  const balance = useWalletStore((s) => s.balance);
  const vaultBalance = useWalletStore((s) => s.vaultBalance);
  const rakebackBalance = useWalletStore((s) => s.rakebackBalance);
  const totalRakebackClaimed = useWalletStore((s) => s.totalRakebackClaimed);

  const level = useProgressionStore((s) => s.level);
  const totalXp = useProgressionStore((s) => s.totalXp);

  const [tab, setTab] = useState<VipVaultModalTab>(initialTab);
  const [vaultMode, setVaultMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [amountInput, setAmountInput] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFeedback(null);
      setAmountInput('');
    }
  }, [open, initialTab]);

  if (!open) return null;

  const currentVip = getVipTierForXp(totalXp, level);
  const nextVip = getNextVipTier(totalXp, level);
  const currentMaxBet = maxBetForLevel(level);
  const nextBetTier = nextBetTierInfo(level);

  const vipPct = nextVip
    ? Math.min(
        100,
        Math.round(
          ((totalXp - currentVip.minTotalXp) /
            Math.max(1, nextVip.minTotalXp - currentVip.minTotalXp)) *
            100
        )
      )
    : 100;

  const sourceMax = vaultMode === 'deposit' ? balance : vaultBalance;
  const parsedAmount = Number(amountInput.replace(',', '.'));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= sourceMax;

  const handleQuickPct = (pct: number) => {
    audioManager.play('click');
    setFeedback(null);
    if (sourceMax <= 0) {
      setAmountInput('');
      return;
    }
    const raw = pct >= 1 ? sourceMax : Math.floor(sourceMax * pct * 100) / 100;
    setAmountInput(raw > 0 ? String(roundTwo(raw)) : '');
  };

  const handleVaultSubmit = () => {
    setFeedback(null);
    const val = roundTwo(Number(amountInput.replace(',', '.')));
    if (!Number.isFinite(val) || val <= 0) {
      setFeedback({ kind: 'err', text: 'Indica um valor válido superior a 0.' });
      return;
    }

    const res =
      vaultMode === 'deposit'
        ? walletService.depositToVault(val)
        : walletService.withdrawFromVault(val);

    if (!res.ok) {
      setFeedback({
        kind: 'err',
        text:
          vaultMode === 'deposit'
            ? 'Saldo ativo insuficiente para este depósito.'
            : 'Saldo insuficiente no Cofre para este levantamento.',
      });
      return;
    }

    audioManager.play('coin_tick');
    setAmountInput('');
    setFeedback({
      kind: 'ok',
      text:
        vaultMode === 'deposit'
          ? `${formatCoins(val)} protegidas no Cofre VIP.`
          : `${formatCoins(val)} transferidas para o Saldo Ativo.`,
    });
  };

  const handleClaimRakeback = (destination: 'balance' | 'vault') => {
    setFeedback(null);
    const res = walletService.claimRakeback(destination);
    if (!res.ok) {
      setFeedback({
        kind: 'err',
        text: 'Ainda não tens Rakeback acumulado para resgatar.',
      });
      return;
    }
    audioManager.play('free_spins_trigger');
    setFeedback({
      kind: 'ok',
      text:
        destination === 'vault'
          ? `Rakeback de ${formatCoins(res.coinsAwarded ?? 0)} guardado diretamente no Cofre VIP!`
          : `Rakeback de ${formatCoins(res.coinsAwarded ?? 0)} creditado no Saldo Ativo!`,
    });
  };

  return (
    <div
      id="vip-vault-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050C]/82 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E5B84B]/25 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5B84B]/70 to-transparent" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]">
              <Vault className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white sm:text-base">
                Cofre & Economia VIP
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                <span style={{ color: currentVip.accentColor }} className="font-bold">
                  VIP {currentVip.name}
                </span>
                <span>•</span>
                <span className="tabular font-semibold text-[#10B981]">
                  {(currentVip.rakebackRate * 100).toFixed(1)}% Rakeback
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8B95A5] transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Fechar Cofre VIP"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.07] bg-[#060913]/75 p-2.5">
          <button
            id="vip-modal-tab-vault"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setFeedback(null);
              setTab('vault');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'vault'
                ? 'border border-[#E5B84B]/45 bg-[#E5B84B]/14 text-[#E5B84B]'
                : 'border border-transparent text-[#8B95A5] hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Cofre VIP</span>
          </button>

          <button
            id="vip-modal-tab-rakeback"
            type="button"
            onClick={() => {
              audioManager.play('click');
              setFeedback(null);
              setTab('rakeback');
            }}
            className={`relative flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'rakeback'
                ? 'border border-[#10B981]/45 bg-[#10B981]/14 text-[#10B981]'
                : 'border border-transparent text-[#8B95A5] hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <Percent className="h-3.5 w-3.5" />
            <span>Rakeback & VIP</span>
            {rakebackBalance >= 0.01 && (
              <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            )}
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                feedback.kind === 'ok'
                  ? 'border-[#10B981]/40 bg-[#10B981]/12 text-[#6EE7B7]'
                  : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* TAB 1: COFRE VIP */}
          {tab === 'vault' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B1224]/85 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    <Coins className="h-3.5 w-3.5 text-[#E5B84B]" />
                    <span>Saldo Ativo</span>
                  </div>
                  <div
                    id="vault-active-balance"
                    className="tabular mt-1.5 truncate text-base font-extrabold text-white sm:text-lg"
                  >
                    {formatCoins(balance)}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5B84B]/30 bg-gradient-to-br from-[#19150A]/90 to-[#0B1224]/90 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
                    <Lock className="h-3.5 w-3.5" />
                    <span>No Cofre</span>
                  </div>
                  <div
                    id="vault-protected-balance"
                    className="tabular mt-1.5 truncate text-base font-extrabold text-[#E5B84B] sm:text-lg"
                  >
                    {formatCoins(vaultBalance)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-[#00E5FF]/18 bg-[#00E5FF]/[0.05] px-3.5 py-2.5 text-[11px] text-[#CBD5E1]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#00E5FF]" />
                <span>
                  Moedas no Cofre ficam <strong>100% protegidas</strong> — nunca são debitadas em
                  spins, Ante Bets ou Compras de Bónus.
                </span>
              </div>

              {/* Deposit / Withdraw Switch */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-[#060913]/85 p-1">
                <button
                  id="vault-mode-deposit"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setVaultMode('deposit');
                    setAmountInput('');
                    setFeedback(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    vaultMode === 'deposit'
                      ? 'bg-[#E5B84B]/18 text-[#E5B84B] ring-1 ring-[#E5B84B]/40'
                      : 'text-[#8B95A5] hover:text-white'
                  }`}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  <span>Depositar</span>
                </button>
                <button
                  id="vault-mode-withdraw"
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    setVaultMode('withdraw');
                    setAmountInput('');
                    setFeedback(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    vaultMode === 'withdraw'
                      ? 'bg-[#10B981]/18 text-[#10B981] ring-1 ring-[#10B981]/40'
                      : 'text-[#8B95A5] hover:text-white'
                  }`}
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                  <span>Levantar</span>
                </button>
              </div>

              {/* Amount Input + Quick Percentages */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>
                    {vaultMode === 'deposit' ? 'Valor a guardar no Cofre' : 'Valor a levantar para o Saldo'}
                  </span>
                  <span className="tabular">
                    Disponível:{' '}
                    <strong className="text-white">{formatCoins(sourceMax)}</strong>
                  </span>
                </div>

                <div className="relative">
                  <input
                    id="vault-amount-input"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setFeedback(null);
                    }}
                    className="tabular w-full rounded-xl border border-white/[0.12] bg-[#060913]/90 py-3 pl-4 pr-16 text-sm font-bold text-white outline-none transition focus:border-[#E5B84B]/60"
                  />
                  <button
                    type="button"
                    onClick={() => handleQuickPct(1)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-[#E5B84B]/18 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#E5B84B] transition hover:bg-[#E5B84B]/28"
                  >
                    MAX
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: '10%', pct: 0.1 },
                    { label: '25%', pct: 0.25 },
                    { label: '50%', pct: 0.5 },
                    { label: 'MAX', pct: 1 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={sourceMax <= 0}
                      onClick={() => handleQuickPct(q.pct)}
                      className="rounded-lg border border-white/[0.09] bg-white/[0.04] py-1.5 text-xs font-bold text-[#CBD5E1] transition hover:border-[#00E5FF]/40 hover:bg-[#00E5FF]/10 hover:text-white disabled:opacity-40"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                id="vault-submit-btn"
                type="button"
                disabled={!validAmount}
                onClick={handleVaultSubmit}
                className={`w-full rounded-xl py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  vaultMode === 'deposit' ? 'btn-vip-gold' : 'btn-primary-emerald'
                }`}
              >
                {vaultMode === 'deposit' ? 'Guardar no Cofre VIP' : 'Levantar para Saldo Ativo'}
              </button>
            </>
          )}

          {/* TAB 2: RAKEBACK & VIP */}
          {tab === 'rakeback' && (
            <>
              {/* Live Rakeback Accumulator Card */}
              <div className="relative overflow-hidden rounded-2xl border border-[#10B981]/35 bg-gradient-to-br from-[#071D17]/95 via-[#091222]/95 to-[#060913] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Rakeback Disponível</span>
                    </div>
                    <div
                      id="rakeback-balance-value"
                      className="tabular mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                    >
                      {formatCoins(rakebackBalance)}
                    </div>
                    <div className="tabular mt-1 text-[11px] text-[#94A3B8]">
                      Taxa ativa:{' '}
                      <strong className="text-[#10B981]">
                        {(currentVip.rakebackRate * 100).toFixed(1)}%
                      </strong>{' '}
                      em cada aposta válida • Total resgatado:{' '}
                      <strong className="text-white">
                        {formatCoins(totalRakebackClaimed)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    id="rakeback-claim-balance-btn"
                    type="button"
                    disabled={rakebackBalance <= 0}
                    onClick={() => handleClaimRakeback('balance')}
                    className="btn-primary-emerald flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    <span>Resgatar p/ Saldo</span>
                  </button>
                  <button
                    id="rakeback-claim-vault-btn"
                    type="button"
                    disabled={rakebackBalance <= 0}
                    onClick={() => handleClaimRakeback('vault')}
                    className="btn-vip-gold flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Enviar p/ Cofre</span>
                  </button>
                </div>
              </div>

              {/* VIP Tier & Next Stake Unlock Summary */}
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B1224]/85 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-[#060913]">
                      <Crown className="h-5 w-5" style={{ color: currentVip.accentColor }} />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">
                        VIP {currentVip.name}{' '}
                        <span className="tabular ml-1 text-xs font-semibold text-[#00E5FF]">
                          Nv.{level}
                        </span>
                      </div>
                      <div className="tabular text-[11px] text-[#94A3B8]">
                        {currentVip.rewardMultiplier}× Prémios • +{currentVip.levelUpDiamondBonus}◆/Nv.
                      </div>
                    </div>
                  </div>
                  <span className="tabular rounded-lg border border-[#10B981]/35 bg-[#10B981]/12 px-2.5 py-1 text-xs font-extrabold text-[#10B981]">
                    {(currentVip.rakebackRate * 100).toFixed(1)}%
                  </span>
                </div>

                {/* Progress to Next VIP Tier */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#94A3B8]">
                      {nextVip
                        ? `Próximo escalão: VIP ${nextVip.name} (${(nextVip.rakebackRate * 100).toFixed(1)}% RB)`
                        : 'Estatuto Supremo Atingido'}
                    </span>
                    <span className="tabular font-bold text-[#E5B84B]">
                      {nextVip ? `${formatWholeCoins(Math.max(0, nextVip.minTotalXp - totalXp))} XP` : 'SOBERANO ★'}
                    </span>
                  </div>
                  <div className="neo-xp-track h-1.5 overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#00E5FF] via-[#10B981] to-[#E5B84B] transition-all duration-500"
                      style={{ width: `${Math.max(4, vipPct)}%` }}
                    />
                  </div>
                </div>

                {/* Stake Limit & Next Unlock */}
                <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#060913]/80 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-[#94A3B8]">
                    <TrendingUp className="h-4 w-4 text-[#00E5FF]" />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider">Aposta Máx. Atual</div>
                      <div className="tabular font-extrabold text-white">
                        {formatWholeCoins(currentMaxBet)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {nextBetTier ? `Desbloqueia no Nv.${nextBetTier.unlockLevel}` : 'Teto High Roller'}
                    </div>
                    <div className="tabular font-extrabold text-[#E5B84B]">
                      {nextBetTier ? formatWholeCoins(nextBetTier.maxBet) : 'MÁXIMO ★'}
                    </div>
                  </div>
                </div>

                {onOpenVipPage && (
                  <button
                    type="button"
                    onClick={() => {
                      audioManager.play('click');
                      onClose();
                      onOpenVipPage();
                    }}
                    className="btn-ghost-dark w-full rounded-xl py-2 text-xs font-semibold text-[#CBD5E1] hover:text-white"
                  >
                    Ver todos os 9 Escalões VIP & Tabela de Stakes
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
