import {
  Check,
  Clock,
  Coins,
  Gem,
  Palette,
  Sparkles,
  Ticket,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { getVipTierForXp, maxBetForLevel } from '../../core/progression/vipConfig';
import {
  BONUS_VOUCHER_DIAMOND_COST,
  CASINO_THEMES,
  HIGH_ROLLER_REFILL_DIAMOND_COST,
  HIGH_ROLLER_REFILL_STAKE_MULT,
  VIP_SHOP_BOOSTERS,
  type CasinoThemeId,
  type VipShopBoosterId,
} from '../../core/progression/vipEconomyConfig';
import { formatWholeCoins } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';

export type VipShopTab = 'boosters' | 'vouchers' | 'themes';

interface VipShopModalProps {
  open: boolean;
  initialTab?: VipShopTab;
  onClose: () => void;
}

function formatTimer(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}:${String(remSec).padStart(2, '0')}`;
}

export function VipShopModal({
  open,
  initialTab = 'boosters',
  onClose,
}: VipShopModalProps) {
  const diamonds = useWalletStore((s) => s.diamonds);
  const level = useProgressionStore((s) => s.level);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const bonusVouchers = useProgressionStore((s) => s.bonusVouchers);
  const unlockedThemes = useProgressionStore((s) => s.unlockedThemes);
  const activeTheme = useProgressionStore((s) => s.activeTheme);
  const buyShopBooster = useProgressionStore((s) => s.buyShopBooster);
  const buyBonusVoucher = useProgressionStore((s) => s.buyBonusVoucher);
  const buyHighRollerRefill = useProgressionStore((s) => s.buyHighRollerRefill);
  const buyOrEquipTheme = useProgressionStore((s) => s.buyOrEquipTheme);

  const [tab, setTab] = useState<VipShopTab>(initialTab);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFeedback(null);
      setNow(Date.now());
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const vip = getVipTierForXp(totalXp, level);
  const maxStake = maxBetForLevel(level);
  const refillAmount = maxStake * HIGH_ROLLER_REFILL_STAKE_MULT;

  const xpRem =
    activeBoosters.xp_2x && activeBoosters.xp_2x > now
      ? activeBoosters.xp_2x - now
      : 0;
  const rbRem =
    activeBoosters.rakeback_2pct && activeBoosters.rakeback_2pct > now
      ? activeBoosters.rakeback_2pct - now
      : 0;

  const showFeedback = (kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
  };

  const handleBuyBooster = (shopId: VipShopBoosterId, name: string) => {
    const res = buyShopBooster(shopId);
    if (!res.ok) {
      audioManager.play('click');
      showFeedback('err', res.reason ?? 'Diamantes insuficientes.');
      return;
    }
    audioManager.play('free_spins_trigger');
    setNow(Date.now());
    showFeedback('ok', `${name} ativado com sucesso!`);
  };

  const handleBuyVoucher = () => {
    const res = buyBonusVoucher();
    if (!res.ok) {
      audioManager.play('click');
      showFeedback('err', res.reason ?? 'Diamantes insuficientes.');
      return;
    }
    audioManager.play('free_spins_trigger');
    showFeedback(
      'ok',
      `Voucher de Bónus Grátis adicionado! Total disponível: ${res.vouchersAfter ?? bonusVouchers + 1}.`
    );
  };

  const handleBuyRefill = () => {
    const res = buyHighRollerRefill();
    if (!res.ok) {
      audioManager.play('click');
      showFeedback('err', res.reason ?? 'Diamantes insuficientes.');
      return;
    }
    audioManager.play('big_win');
    showFeedback(
      'ok',
      `Recarga High Roller creditada: +${formatWholeCoins(res.coinsAwarded ?? refillAmount)} moedas!`
    );
  };

  const handleThemeAction = (themeId: CasinoThemeId, themeName: string) => {
    const res = buyOrEquipTheme(themeId);
    if (!res.ok) {
      audioManager.play('click');
      showFeedback('err', res.reason ?? 'Diamantes insuficientes.');
      return;
    }
    audioManager.play(res.unlocked ? 'free_spins_trigger' : 'click');
    showFeedback(
      'ok',
      res.unlocked
        ? `Tema "${themeName}" desbloqueado e equipado!`
        : `Tema "${themeName}" equipado.`
    );
  };

  const tabs: {
    id: VipShopTab;
    label: string;
    shortLabel: string;
    icon: typeof Zap;
  }[] = [
    { id: 'boosters', label: 'Boosters Ativos', shortLabel: 'Boosters', icon: Zap },
    { id: 'vouchers', label: 'Vouchers & Recargas', shortLabel: 'Vouchers', icon: Ticket },
    { id: 'themes', label: 'Temas VIP', shortLabel: 'Temas', icon: Palette },
  ];

  return (
    <div
      id="vip-shop-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-md sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#00E5FF]/24 shadow-[0_24px_70px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00E5FF]/65 to-transparent" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00E5FF]/35 bg-[#00E5FF]/12 text-[#00E5FF]">
              <Gem className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                Loja VIP de Diamantes
              </h2>
              <p className="text-xs text-[#8B95A5]">
                Boosters temporários, Vouchers de Bónus Grátis e Temas exclusivos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-[#00E5FF]/30 bg-[#0A1224]/90 px-3 py-1.5">
              <Gem className="h-3.5 w-3.5 text-[#00E5FF]" />
              <span
                id="vip-shop-diamonds-balance"
                className="tabular text-sm font-extrabold text-white"
              >
                {diamonds}
              </span>
            </div>
            <button
              id="vip-shop-close-btn"
              type="button"
              onClick={onClose}
              className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
              aria-label="Fechar Loja VIP"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-white/[0.08] bg-[#070B17]/80 p-2 sm:px-5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                id={`vip-shop-tab-${t.id}`}
                type="button"
                onClick={() => {
                  audioManager.play('click');
                  setTab(t.id);
                  setFeedback(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-semibold transition sm:text-xs ${
                  active
                    ? 'border border-[#00E5FF]/40 bg-[#0D1832] text-white shadow-[0_0_16px_rgba(0,229,255,0.14)]'
                    : 'border border-transparent text-[#8B95A5] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-[#00E5FF]' : 'text-[#8B95A5]'
                  }`}
                />
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {feedback && (
            <div
              id="vip-shop-feedback"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                feedback.kind === 'ok'
                  ? 'border-[#10B981]/40 bg-[#10B981]/12 text-[#A7F3D0]'
                  : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: BOOSTERS ATIVOS */}
          {tab === 'boosters' && (
            <div className="space-y-3">
              {/* Live active status bar */}
              {(xpRem > 0 || rbRem > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0B1224]/80 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-[#8B95A5]">Ativos agora:</span>
                  {xpRem > 0 && (
                    <span className="tabular inline-flex items-center gap-1 rounded-lg border border-[#00E5FF]/35 bg-[#00E5FF]/12 px-2.5 py-0.5 font-bold text-[#00E5FF]">
                      <Clock className="h-3 w-3" />
                      XP 2× ({formatTimer(xpRem)})
                    </span>
                  )}
                  {rbRem > 0 && (
                    <span className="tabular inline-flex items-center gap-1 rounded-lg border border-[#10B981]/35 bg-[#10B981]/12 px-2.5 py-0.5 font-bold text-[#10B981]">
                      <Clock className="h-3 w-3" />
                      Turbo Rakeback +2% ({formatTimer(rbRem)})
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3">
                {VIP_SHOP_BOOSTERS.map((item) => {
                  const canAfford = diamonds >= item.diamondCost;
                  const activeRem =
                    item.boosterType === 'xp_2x'
                      ? xpRem
                      : item.boosterType === 'rakeback_2pct'
                        ? rbRem
                        : 0;
                  return (
                    <div
                      key={item.id}
                      className="neo-glass flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                            style={{
                              backgroundColor: `${item.accentHex}1F`,
                              color: item.accentHex,
                              border: `1px solid ${item.accentHex}55`,
                            }}
                          >
                            {item.badgeText}
                          </span>
                          <h3 className="text-sm font-bold text-white">{item.name}</h3>
                          {activeRem > 0 && (
                            <span className="tabular text-[11px] font-semibold text-[#10B981]">
                              • Em curso ({formatTimer(activeRem)})
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-[#8B95A5]">
                          {item.subtitle}
                        </p>
                        {item.boosterType === 'rakeback_2pct' && (
                          <div className="tabular text-[11px] text-[#CBD5E1]">
                            Taxa VIP {vip.name}:{' '}
                            <span className="text-[#8B95A5]">
                              {(vip.rakebackRate * 100).toFixed(1)}%
                            </span>{' '}
                            →{' '}
                            <span className="font-bold text-[#10B981]">
                              {((vip.rakebackRate + 0.02) * 100).toFixed(1)}%
                            </span>
                          </div>
                        )}
                      </div>

                      <button
                        id={`vip-shop-buy-${item.id}`}
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleBuyBooster(item.id, item.name)}
                        className={`tabular flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                          canAfford
                            ? 'btn-primary-emerald'
                            : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                        }`}
                      >
                        <Gem className="h-3.5 w-3.5" />
                        <span>
                          {activeRem > 0 ? `+${item.durationMinutes}m` : 'Ativar'} •{' '}
                          {item.diamondCost}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: VOUCHERS & RECARGAS */}
          {tab === 'vouchers' && (
            <div className="space-y-3">
              {/* Free Bonus Voucher */}
              <div className="neo-glass relative overflow-hidden rounded-xl border-[#00E5FF]/28 p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#00E5FF]/40 bg-[#00E5FF]/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#00E5FF]">
                        <Ticket className="h-3 w-3" />
                        Voucher Bónus
                      </span>
                      <span className="tabular rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold text-white">
                        Na conta: {bonusVouchers}×
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      Voucher de Bónus Grátis (1×)
                    </h3>
                    <p className="text-xs leading-relaxed text-[#8B95A5]">
                      Desbloqueia o botão{' '}
                      <strong className="text-white">“Usar Voucher (Grátis)”</strong> nos
                      modais de Compra de Bónus base (75× / 100× / 150×) em qualquer slot na
                      tua stake atual, sem debitar moedas.
                    </p>
                  </div>

                  <button
                    id="vip-shop-buy-voucher"
                    type="button"
                    disabled={diamonds < BONUS_VOUCHER_DIAMOND_COST}
                    onClick={handleBuyVoucher}
                    className={`tabular flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      diamonds >= BONUS_VOUCHER_DIAMOND_COST
                        ? 'btn-primary-emerald'
                        : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                    }`}
                  >
                    <Gem className="h-3.5 w-3.5" />
                    <span>Comprar • {BONUS_VOUCHER_DIAMOND_COST}</span>
                  </button>
                </div>
              </div>

              {/* High Roller Refill */}
              <div className="neo-glass relative overflow-hidden rounded-xl border-[#E5B84B]/28 p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#E5B84B]/40 bg-[#E5B84B]/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#E5B84B]">
                        <Coins className="h-3 w-3" />
                        Recarga Imediata
                      </span>
                      <span className="tabular text-[11px] font-semibold text-[#8B95A5]">
                        10× Stake Máxima (Nv.{level})
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">Recarga High Roller</h3>
                    <p className="text-xs leading-relaxed text-[#8B95A5]">
                      Credita imediatamente{' '}
                      <strong className="tabular text-[#E5B84B]">
                        +{formatWholeCoins(refillAmount)} moedas
                      </strong>{' '}
                      no teu saldo ativo (10× a tua stake máxima desbloqueada de{' '}
                      <span className="tabular">{formatWholeCoins(maxStake)}</span>).
                    </p>
                  </div>

                  <button
                    id="vip-shop-buy-refill"
                    type="button"
                    disabled={diamonds < HIGH_ROLLER_REFILL_DIAMOND_COST}
                    onClick={handleBuyRefill}
                    className={`tabular flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      diamonds >= HIGH_ROLLER_REFILL_DIAMOND_COST
                        ? 'btn-vip-gold'
                        : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                    }`}
                  >
                    <Gem className="h-3.5 w-3.5" />
                    <span>Recarregar • {HIGH_ROLLER_REFILL_DIAMOND_COST}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: TEMAS & PERSONALIZAÇÃO */}
          {tab === 'themes' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CASINO_THEMES.map((theme) => {
                const unlocked = unlockedThemes.includes(theme.id);
                const equipped = activeTheme === theme.id;
                const canAfford = diamonds >= theme.diamondCost;

                return (
                  <div
                    key={theme.id}
                    className={`neo-glass flex flex-col justify-between gap-3 rounded-xl p-4 transition ${
                      equipped
                        ? 'border-[#E5B84B]/55 shadow-[0_0_24px_rgba(229,184,75,0.14)]'
                        : ''
                    }`}
                  >
                    <div className="space-y-2">
                      {/* Swatch preview bar */}
                      <div
                        className="flex h-10 w-full items-center justify-between rounded-lg border border-white/[0.1] px-3"
                        style={{
                          background: `linear-gradient(110deg, ${theme.swatches[0]} 0%, ${theme.swatches[1]}30 62%, ${theme.swatches[2]}38 100%)`,
                        }}
                      >
                        <div className="flex items-center gap-1.5">
                          {theme.swatches.map((hex, idx) => (
                            <span
                              key={idx}
                              className="h-3.5 w-3.5 rounded-full border border-white/30 shadow-sm"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        {equipped && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E5B84B]/20 px-2 py-0.5 text-[10px] font-bold text-[#E5B84B]">
                            <Check className="h-3 w-3" />
                            Ativo
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-white">{theme.name}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#8B95A5]">
                          {theme.subtitle}
                        </p>
                      </div>
                    </div>

                    <button
                      id={`vip-shop-theme-${theme.id}`}
                      type="button"
                      disabled={equipped || (!unlocked && !canAfford)}
                      onClick={() => handleThemeAction(theme.id, theme.name)}
                      className={`tabular flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                        equipped
                          ? 'cursor-default border border-[#E5B84B]/35 bg-[#E5B84B]/12 text-[#E5B84B]'
                          : unlocked
                            ? 'btn-ghost-dark border-[#00E5FF]/35 text-white hover:border-[#00E5FF]/60'
                            : canAfford
                              ? 'btn-primary-emerald'
                              : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Equipado</span>
                        </>
                      ) : unlocked ? (
                        <span>Equipar Tema</span>
                      ) : (
                        <>
                          <Gem className="h-3.5 w-3.5" />
                          <span>Desbloquear • {theme.diamondCost}</span>
                        </>
                      )}
                    </button>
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
