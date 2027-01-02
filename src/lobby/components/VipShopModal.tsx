import { BOOSTERS } from '../../core/progression/missionsConfig';
import {
  Check,
  Clock,
  Coins,
  Palette,
  Sparkles,
  Ticket,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { formatIntPt, formatPercentPt } from '../../core/formatPt';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { shopPrice, benefits, getVipTierForXp, maxBetForLevel } from '../../core/progression/vipConfig';
import {
  SUPER_COST, PREMIUM_COST, BONUS_VOUCHER_DIAMOND_COST,
  CASINO_THEMES,
  HIGH_ROLLER_REFILL_DIAMOND_COST,
  HIGH_ROLLER_REFILL_STAKE_MULT,
  VIP_SHOP_BOOSTERS,
  type CasinoThemeId,
  type VipShopBoosterId,
} from '../../core/progression/vipEconomyConfig';
import { formatWholeCoins } from '../../core/types/game';
import { DiamondIcon } from '../../core/ui/CasinoIcons';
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

export function VipShopModal(props: VipShopModalProps) {
  return props.open ? <VipShopModalBody key={props.initialTab} {...props} /> : null;
}

function VipShopModalBody({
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
  const [now, setNow] = useState(Date.now);


  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);



  const buySpecial = useProgressionStore(s => s.buySpecial);
  const superCount = useProgressionStore(s => s.superVouchers);
  const premiumCount = useProgressionStore(s => s.premiumSpins);
  if (!open) return null;
  const price = (cost: number) => shopPrice(cost, level);
  const vip = getVipTierForXp(totalXp, level);
  const maxStake = maxBetForLevel(level);
  const refillAmount = maxStake * HIGH_ROLLER_REFILL_STAKE_MULT;

  const xpType = (activeBoosters.xp_5x ?? 0) > now ? 'xp_5x' : (activeBoosters.xp_3x ?? 0) > now ? 'xp_3x' : 'xp_2x';
  const xpRem = (activeBoosters[xpType] ?? 0) - now;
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
      `Recarga High Roller creditada: +${formatWholeCoins(res.coinsAwarded ?? refillAmount)}!`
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
        className="glass-panel relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-coral/24 shadow-[0_24px_70px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-coral/65 to-transparent" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-coral/35 bg-coral/12 text-coral">
              <DiamondIcon size={20} active />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                Loja VIP de Diamantes
              </h2>
              <p className="text-xs text-muted">
                {benefits(level).discount ? `−${benefits(level).discount}% VIP já aplicado` : 'Boosters, vouchers e temas'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-coral/30 bg-night/90 px-3 py-1.5">
              <DiamondIcon size={15} active className="text-coral" />
              <span
                id="vip-shop-diamonds-balance"
                className="tabular text-sm font-extrabold text-white"
              >
                {formatIntPt(diamonds)}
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
        <div className="grid grid-cols-3 gap-1.5 border-b border-white/[0.08] bg-night/80 p-2 sm:px-5">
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
                    ? 'border border-coral/40 bg-panel text-white shadow-[0_0_16px_rgba(58,12,163,0.14)]'
                    : 'border border-transparent text-muted hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-coral' : 'text-muted'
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
                  ? 'border-reward/40 bg-reward/12 text-reward'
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
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-night/80 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-muted">Ativos agora:</span>
                  {xpRem > 0 && (
                    <span className="tabular inline-flex items-center gap-1 rounded-lg border border-coral/35 bg-coral/12 px-2.5 py-0.5 font-bold text-coral">
                      <Clock className="h-3 w-3" />
                      {BOOSTERS[xpType].shortLabel} ({formatTimer(xpRem)})
                    </span>
                  )}
                  {rbRem > 0 && (
                    <span className="tabular inline-flex items-center gap-1 rounded-lg border border-reward/35 bg-reward/12 px-2.5 py-0.5 font-bold text-reward">
                      <Clock className="h-3 w-3" />
                      Turbo Rakeback +2% ({formatTimer(rbRem)})
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3">
                {VIP_SHOP_BOOSTERS.map((item) => {
                  const canAfford = diamonds >= price(item.diamondCost);
                  const activeRem = Math.max(0, (activeBoosters[item.boosterType] ?? 0) - now);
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
                            <span className="tabular text-[11px] font-semibold text-reward">
                              • Em curso ({formatTimer(activeRem)})
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-muted">
                          {item.subtitle}
                        </p>
                        {item.boosterType === 'rakeback_2pct' && (
                          <div className="tabular text-[11px] text-[#CBD5E1]">
                            Taxa VIP {vip.name}:{' '}
                            <span className="text-muted">
                              {formatPercentPt(vip.rakebackRate, 1)}
                            </span>{' '}
                            →{' '}
                            <span className="font-bold text-reward">
                              {formatPercentPt(vip.rakebackRate + 0.02, 1)}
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
                            ? 'btn-action'
                            : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                        }`}
                      >
                        <DiamondIcon size={14} active />
                        <span>
                          {activeRem > 0 ? `+${item.durationMinutes}m` : 'Ativar'} •{' '}
                          {price(item.diamondCost)}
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
              {[
                { title: 'Voucher Super Bónus', info: 'Sweet Bonanza, Sugar Rush 1000, Zeus vs Hades ou RIP City', count: superCount, cost: SUPER_COST, premium: false },
                { title: '5 giros VIP', info: 'Prémios 10× na Roda da Fortuna', count: premiumCount, cost: PREMIUM_COST, premium: true },
              ].map(item => (
                <div key={item.title} className="neo-glass flex flex-wrap items-center justify-between gap-3 rounded-xl border-coral/30 p-4">
                  <div><strong className="text-sm text-white">{item.title}</strong>
                    <p className="text-xs text-muted">{item.info}</p>
                    <p className="mt-1 text-xs text-reward">Em carteira · {item.count}</p></div>
                  <button className="btn-action rounded-xl px-4 py-3 text-xs disabled:opacity-40"
                    disabled={diamonds < price(item.cost)}
                    onClick={() => { if (buySpecial(item.premium)) showFeedback('ok', item.title + ' · Compra concluída'); }}>
                    Comprar · {price(item.cost)} ◆
                  </button>
                </div>
              ))}
              {/* Free Bonus Voucher */}
              <div className="neo-glass relative overflow-hidden rounded-xl border-coral/28 p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-coral/40 bg-coral/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-coral">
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
                    <p className="text-xs leading-relaxed text-muted">
                      Desbloqueia o botão{' '}
                      <strong className="text-white">“Usar Voucher (Grátis)”</strong> nos
                      modais de Compra de Bónus base (75× / 100× / 110× / 150×) em qualquer slot na
                      tua stake atual, sem debitar euros virtuais.
                    </p>
                  </div>

                  <button
                    id="vip-shop-buy-voucher"
                    type="button"
                    disabled={diamonds < price(BONUS_VOUCHER_DIAMOND_COST)}
                    onClick={handleBuyVoucher}
                    className={`tabular flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      diamonds >= price(BONUS_VOUCHER_DIAMOND_COST)
                        ? 'btn-action'
                        : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                    }`}
                  >
                    <DiamondIcon size={14} active />
                    <span>Comprar • {price(BONUS_VOUCHER_DIAMOND_COST)}</span>
                  </button>
                </div>
              </div>

              {/* High Roller Refill */}
              <div className="neo-glass relative overflow-hidden rounded-xl border-reward/28 p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-reward/40 bg-reward/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-reward">
                        <Coins className="h-3 w-3" />
                        Recarga Imediata
                      </span>
                      <span className="tabular text-[11px] font-semibold text-muted">
                        10× Base VIP (Nv.{level})
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">Recarga High Roller</h3>
                    <p className="text-xs leading-relaxed text-muted">
                      Credita imediatamente{' '}
                      <strong className="tabular text-reward">
                        +{formatWholeCoins(refillAmount)}
                      </strong>{' '}
                      no teu saldo ativo (10× a tua base VIP de{' '}
                      <span className="tabular">{formatWholeCoins(maxStake)}</span>).
                    </p>
                  </div>

                  <button
                    id="vip-shop-buy-refill"
                    type="button"
                    disabled={diamonds < price(HIGH_ROLLER_REFILL_DIAMOND_COST)}
                    onClick={handleBuyRefill}
                    className={`tabular flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      diamonds >= price(HIGH_ROLLER_REFILL_DIAMOND_COST)
                        ? 'btn-action'
                        : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.04] text-[#64748B]'
                    }`}
                  >
                    <DiamondIcon size={14} active />
                    <span>Recarregar • {price(HIGH_ROLLER_REFILL_DIAMOND_COST)}</span>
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
                const canAfford = diamonds >= price(theme.diamondCost);

                return (
                  <div
                    key={theme.id}
                    className={`neo-glass flex flex-col justify-between gap-3 rounded-xl p-4 transition ${
                      equipped
                        ? 'border-reward/55 shadow-[0_0_24px_rgba(242,166,84,0.14)]'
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
                          <span className="inline-flex items-center gap-1 rounded-full bg-reward/20 px-2 py-0.5 text-[10px] font-bold text-reward">
                            <Check className="h-3 w-3" />
                            Ativo
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-white">{theme.name}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">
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
                          ? 'cursor-default border border-reward/35 bg-reward/12 text-reward'
                          : unlocked
                            ? 'btn-ghost-dark border-coral/35 text-white hover:border-coral/60'
                            : canAfford
                              ? 'btn-action'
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
                          <DiamondIcon size={14} active />
                          <span>Desbloquear • {price(theme.diamondCost)}</span>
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
