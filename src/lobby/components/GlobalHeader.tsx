import { useEffect, useState } from 'react';
import { useCloudStore } from '../../core/api/cloudStore';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import { formatCount } from '../../core/formatMoney';
import { formatIntPt } from '../../core/formatPt';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  getVipTierForXp,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';
import { ACHIEVEMENTS_CATALOG } from '../../core/progression/vipEconomyConfig';
import { formatCoins, formatCompactCoins } from '../../core/types/game';
import {
  BoltBoosterIcon,
  DiamondIcon,
  GiftBonusIcon,
  GoldCoinIcon,
  HistoryClockIcon,
  ProfileIcon,
  SoundOffIcon,
  SoundOnIcon,
  TimerClockIcon,
  TrophyIcon,
  VaultIcon,
} from '../../core/ui/CasinoIcons';
import { NotificationBadge } from '../../core/ui/NotificationBadge';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';
import type { RecordsModalTab } from './RecordsAchievementsModal';
import type { VipShopTab } from './VipShopModal';
import type { VipVaultModalTab } from './VipVaultModal';

interface GlobalHeaderProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onGoHome?: () => void;
  onOpenVip?: () => void;
  onOpenAccount?: () => void;
  onOpenVault?: (tab?: VipVaultModalTab) => void;
  onOpenShop?: (tab?: VipShopTab) => void;
  onOpenRecords?: (tab?: RecordsModalTab) => void;
}

function formatShortTimer(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h${String(mins).padStart(2, '0')}`;
  return `${mins}:${String(remSec).padStart(2, '0')}`;
}

export function GlobalHeader({
  onOpenRefill,
  onOpenHistory,
  onGoHome,
  onOpenVip,
  onOpenAccount,
  onOpenVault,
  onOpenShop,
  onOpenRecords,
}: GlobalHeaderProps) {
  const cloudUser = useCloudStore((s) => s.user);
  const cloudStatus = useCloudStore((s) => s.status);
  const balance = useWalletStore((s) => s.balance);
  const diamonds = useWalletStore((s) => s.diamonds);
  const vaultBalance = useWalletStore((s) => s.vaultBalance);
  const rakebackBalance = useWalletStore((s) => s.rakebackBalance);

  const level = useProgressionStore((s) => s.level);
  const xp = useProgressionStore((s) => s.xp);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);
  const achievements = useProgressionStore((s) => s.achievements);

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    audioManager.getSettings()
  );
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vip = getVipTierForXp(totalXp, level);
  const xpNeeded = xpRequiredForLevel(level);
  const xpPct = Math.min(100, Math.round((xp / xpNeeded) * 100));

  const refillStatus = walletService.getRefillStatus(now);
  const xpPower = (activeBoosters.xp_5x ?? 0) > now ? 5 : (activeBoosters.xp_3x ?? 0) > now ? 3 : 2;
  const xpBoostRem = (activeBoosters[`xp_${xpPower}x`] ?? 0) - now;
  const xpText = (
    <span
      className="tabular whitespace-nowrap text-[10px] text-muted"
      title={`${formatIntPt(xp)} / ${formatIntPt(xpNeeded)} XP`}
    >
      {formatCount(xp)} / {formatCount(xpNeeded)} XP
    </span>
  );
  const coinBoostRem =
    activeBoosters.coins_50 && activeBoosters.coins_50 > now
      ? activeBoosters.coins_50 - now
      : 0;
  const rbBoostRem =
    activeBoosters.rakeback_2pct && activeBoosters.rakeback_2pct > now
      ? activeBoosters.rakeback_2pct - now
      : 0;
  const hasAnyBooster = xpBoostRem > 0 || coinBoostRem > 0 || rbBoostRem > 0;

  const claimableAchievements = ACHIEVEMENTS_CATALOG.filter((def) => {
    const st = achievements[def.id];
    return Boolean(st && st.unlockedAt && !st.claimed);
  }).length;

  const hasRakebackReady = Number(rakebackBalance) >= 0.01;

  // Clean semantic dot on profile button (zero illegible micro-icon inside circle)
  const accountDot = cloudUser
    ? cloudStatus === 'offline'
      ? { tone: 'danger' as const, label: 'Conta sem ligação' }
      : cloudStatus === 'pending' || cloudStatus === 'awaiting_import'
        ? { tone: 'gold' as const, label: 'Sincronização pendente' }
        : { tone: 'emerald' as const, label: `Conta sincronizada (${cloudUser.username})` }
    : null;

  return (
    <header className="relative z-40 border-b border-white/[0.08] bg-night/88 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="mx-auto grid max-w-7xl grid-cols-5 items-center justify-items-center gap-y-2 px-3 py-2 sm:flex sm:min-h-[62px] sm:flex-wrap sm:justify-between sm:gap-2 sm:px-4 lg:px-6">
        {/* Left: Brand + VIP/XP Progress */}
        <div className="col-span-2 flex min-w-0 items-center justify-self-start gap-2 sm:gap-3">
          <button
            id="header-brand-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onGoHome?.();
            }}
            className="group flex shrink-0 items-center gap-1.5 text-left transition hover:opacity-95 sm:gap-2.5"
          >
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="Ferrão Play" className="w-8 shrink-0 sm:w-10" />
            <div className="block" aria-hidden="true">
              <div className="text-xs font-extrabold leading-none tracking-tight sm:text-base">
                FERRÃO <span className="text-coral">PLAY</span>
              </div>
              <div className="mt-1 text-[7px] font-semibold tracking-[0.08em] text-muted sm:text-[8px] sm:tracking-[0.15em]">
                BY FERRÃO SOLUÇÕES
              </div>
            </div>
          </button>

          {/* Desktop Level + VIP + Glowing XP Bar */}
          <button
            id="header-vip-progress-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="hidden items-center gap-2.5 rounded-xl border border-white/[0.09] bg-panel/75 px-3 py-1.5 text-left backdrop-blur-md transition hover:border-coral/40 hover:bg-edge/85 lg:flex"
            title="Abrir Perfil & VIP"
          >
            <div className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-reward/40 bg-reward/14 text-xs font-extrabold text-reward shadow-[0_0_12px_rgba(242,166,84,0.18)]">
              {level}
            </div>
            <div className="w-48 xl:w-52">
              <div className="mb-1 flex items-center justify-between gap-1 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-reward">
                  {vip.id === 'lenda' ? '✦ Lenda Ferrão' : 'VIP ' + vip.name}
                </span>
                {xpText}
              </div>
              <div className="neo-xp-track h-1.5 overflow-hidden rounded-full">
                <div
                  className="neo-xp-fill h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(4, xpPct)}%` }}
                />
              </div>
            </div>
          </button>

          {/* Active Boosters (Desktop lg+) */}
          {hasAnyBooster && (
            <div
              id="header-active-boosters"
              className="hidden items-center gap-1.5 lg:flex"
            >
              {xpBoostRem > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenShop?.('boosters');
                  }}
                  className="tabular inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-coral/35 bg-coral/12 px-2 py-1 text-[11px] font-semibold text-coral transition hover:bg-coral/20"
                  title="Booster XP ativo — clicar para gerir na Loja VIP"
                >
                  <BoltBoosterIcon size={13} active />
                  XP {xpPower}× {formatShortTimer(xpBoostRem)}
                </button>
              )}
              {rbBoostRem > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenShop?.('boosters');
                  }}
                  className="tabular inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-reward/38 bg-reward/12 px-2 py-1 text-[11px] font-semibold text-reward transition hover:bg-reward/20"
                  title="Turbo Rakeback +2% ativo — clicar para gerir na Loja VIP"
                >
                  <BoltBoosterIcon size={13} active className="text-reward" />
                  +2% RB {formatShortTimer(rbBoostRem)}
                </button>
              )}
              {coinBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-reward/35 bg-reward/10 px-2 py-1 text-[11px] font-semibold text-reward">
                  <GoldCoinIcon size={13} active />
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Dual-Currency Wallet + Vault + Diamonds + Trophy + Profile + History + Audio */}
        <div className="contents items-center sm:flex sm:gap-1.5 md:gap-2">
          {/* Wallet Pill */}
          <div className="col-span-3 flex min-w-0 max-w-full items-center justify-self-end gap-1.5 rounded-xl border border-reward/28 bg-panel/85 py-1 pl-2 pr-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] md:gap-2 md:pl-2.5">
            <GoldCoinIcon size={18} active className="text-reward" />
            <div className="min-w-0 pr-0.5">
              <span className="virtual-tag block">VIRTUAL</span>
              <div
                id="header-balance-value"
                className="tabular truncate whitespace-nowrap text-xs font-extrabold leading-none text-reward sm:text-sm"
                title={formatCoins(balance)}
              >
                {formatCompactCoins(balance)}
              </div>
            </div>
            <button
              id="header-refill-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenRefill();
              }}
              className={`tabular flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[10px] font-bold transition sm:px-2.5 sm:text-[11px] ${
                refillStatus.canRefill
                  ? 'btn-action'
                  : 'border border-white/[0.08] bg-white/[0.04] text-[#CBD5E1] hover:border-coral/35 hover:text-white'
              }`}
              title={
                refillStatus.canRefill
                  ? 'Bónus de Recarga Grátis Disponível'
                  : `Próxima recarga em ${formatShortTimer(refillStatus.cooldownRemainingMs)}`
              }
            >
              {refillStatus.canRefill ? (
                <>
                  <GiftBonusIcon size={14} active />
                  <span className="hidden md:inline">
                    {refillStatus.isEmergency ? 'Resgate' : 'Grátis'}
                  </span>
                </>
              ) : (
                <>
                  <TimerClockIcon size={13} className="text-reward" />
                  <span className="hidden text-[10px] min-[375px]:inline">
                    {formatShortTimer(refillStatus.cooldownRemainingMs)}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* VIP Vault & Rakeback Button */}
          {onOpenVault && (
            <button
              id="header-vault-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenVault(hasRakebackReady && vaultBalance === 0 ? 'rakeback' : 'vault');
              }}
              className="relative flex h-8 w-8 items-center justify-center gap-1.5 rounded-xl border border-reward/28 bg-panel/80 text-xs font-bold text-reward shadow-[inset_0_1px_0_rgba(242,166,84,0.08)] transition hover:border-reward/55 hover:bg-edge sm:h-9 sm:w-auto sm:px-2.5"
              title={`Cofre VIP: ${formatCoins(vaultBalance)} • Rakeback: ${formatCoins(rakebackBalance)}`}
              aria-label="Abrir Cofre VIP e Rakeback"
            >
              <span className="relative inline-flex items-center justify-center">
                <VaultIcon size={17} active={hasRakebackReady} className="text-reward" />
                {hasRakebackReady && (
                  <NotificationBadge
                    dot
                    tone="gold"
                    cutout="night"
                    label={`Rakeback disponível: ${formatCoins(rakebackBalance)}`}
                  />
                )}
              </span>
              <span className="tabular hidden whitespace-nowrap md:inline">
                {Number(vaultBalance) > 0 ? formatCompactCoins(vaultBalance) : 'Cofre'}
              </span>
            </button>
          )}

          {/* VIP Diamond Shop Pill */}
          <button
            id="header-diamonds-pill"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenShop?.('boosters');
            }}
            className="flex h-8 items-center gap-1.5 rounded-xl border border-coral/32 bg-panel/80 px-2.5 shadow-[inset_0_1px_0_rgba(255,94,75,0.1)] transition hover:border-coral/60 hover:bg-edge sm:h-9"
            title="Abrir Loja VIP de Diamantes"
            aria-label="Abrir Loja VIP de Diamantes"
          >
            <DiamondIcon size={15} active className="text-coral" />
            <span
              id="header-diamonds-value"
              className="tabular whitespace-nowrap text-xs font-extrabold text-white sm:text-sm"
            >
              {formatIntPt(diamonds)}
            </span>
          </button>

          {/* Hall of Fame & Achievements Button */}
          {onOpenRecords && (
            <button
              id="header-records-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenRecords(claimableAchievements > 0 ? 'achievements' : 'records');
              }}
              className="btn-ghost-dark relative flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9"
              title="Hall of Fame & Conquistas"
              aria-label="Hall of Fame e Conquistas"
            >
              <span className="relative inline-flex items-center justify-center">
                <TrophyIcon
                  size={17}
                  active={claimableAchievements > 0}
                  className={claimableAchievements > 0 ? 'text-reward' : 'text-[#CBD5E1]'}
                />
                <NotificationBadge
                  id="header-achievements-badge"
                  count={claimableAchievements}
                  tone="gold"
                  cutout="night"
                  label={`${claimableAchievements} conquistas por resgatar`}
                />
              </span>
            </button>
          )}

          {/* Account / Profile Button — Clean semantic status dot, zero illegible icon inside */}
          <button
            id="header-account-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenAccount?.();
            }}
            className="btn-ghost-dark relative flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9"
            title={
              cloudUser
                ? `Conta: ${cloudUser.username} (${cloudStatus === 'offline' ? 'Sem ligação' : 'Sincronizada'})`
                : 'Entrar / Criar conta'
            }
            aria-label={cloudUser ? 'Abrir conta' : 'Entrar ou criar conta'}
          >
            <span className="relative inline-flex items-center justify-center">
              <ProfileIcon
                size={17}
                active={Boolean(cloudUser)}
                className={cloudUser ? 'text-reward' : 'text-[#CBD5E1]'}
              />
              {accountDot && (
                <NotificationBadge
                  dot
                  tone={accountDot.tone}
                  cutout="night"
                  label={accountDot.label}
                />
              )}
            </span>
          </button>

          {/* History (Desktop/Tablet sm+) */}
          <button
            id="header-history-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="btn-ghost-dark hidden h-9 w-9 items-center justify-center rounded-xl sm:flex"
            title="Histórico de Prémios"
            aria-label="Histórico de Prémios"
          >
            <HistoryClockIcon size={17} className="text-[#CBD5E1]" />
          </button>

          {/* Audio Controls Dropdown */}
          <div className="relative">
            <button
              id="header-audio-btn"
              type="button"
              onClick={() => setShowAudioMenu((prev) => !prev)}
              className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9"
              title="Controlos de Áudio"
              aria-label="Controlos de Áudio"
            >
              {audioSettings.muted ? (
                <SoundOffIcon size={17} className="text-muted" />
              ) : (
                <SoundOnIcon size={17} active className="text-reward" />
              )}
            </button>

            {showAudioMenu && (
              <div className="glass-panel absolute right-0 mt-2 w-64 rounded-2xl border-white/[0.1] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Áudio
                  </span>
                  <button
                    type="button"
                    onClick={() => audioManager.toggleMute()}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                      audioSettings.muted
                        ? 'bg-white/[0.06] text-muted'
                        : 'bg-reward/15 text-reward'
                    }`}
                  >
                    {audioSettings.muted ? 'Sem Som' : 'Ativo'}
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <label className="block">
                    <div className="mb-1 flex justify-between text-muted">
                      <span>Volume Geral</span>
                      <span className="tabular text-white">
                        {Math.round(audioSettings.masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioSettings.masterVolume}
                      onChange={(e) =>
                        audioManager.setMasterVolume(Number(e.target.value))
                      }
                      className="w-full accent-reward"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-muted">
                      <span>Música</span>
                      <span className="tabular text-white">
                        {Math.round(audioSettings.musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioSettings.musicVolume}
                      onChange={(e) =>
                        audioManager.setMusicVolume(Number(e.target.value))
                      }
                      className="w-full accent-reward"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-muted">
                      <span>Efeitos (SFX)</span>
                      <span className="tabular text-white">
                        {Math.round(audioSettings.sfxVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioSettings.sfxVolume}
                      onChange={(e) =>
                        audioManager.setSfxVolume(Number(e.target.value))
                      }
                      className="w-full accent-reward"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile VIP + XP + Active Booster + History Sub-Strip (< lg) */}
      <div className="border-t border-white/[0.06] bg-night/94 px-3 py-1.5 lg:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left"
          >
            <span className="tabular rounded-md border border-reward/35 bg-reward/12 px-1.5 py-0.5 text-[10px] font-bold text-reward">
              Nv.{level}
            </span>
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-reward">
              {vip.id === 'lenda' ? '✦ Lenda Ferrão' : 'VIP ' + vip.name}
            </span>
            {xpText}
            <div className="neo-xp-track h-1.5 flex-1 overflow-hidden rounded-full">
              <div
                className="neo-xp-fill h-full rounded-full"
                style={{ width: `${Math.max(4, xpPct)}%` }}
              />
            </div>
          </button>

          {hasAnyBooster && (
            <div className="flex shrink-0 items-center gap-1">
              {xpBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-coral/30 bg-coral/12 px-1.5 py-0.5 text-[10px] font-semibold text-coral">
                  <BoltBoosterIcon size={11} active />
                  {formatShortTimer(xpBoostRem)}
                </span>
              )}
              {rbBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-reward/35 bg-reward/12 px-1.5 py-0.5 text-[10px] font-semibold text-reward">
                  +2% {formatShortTimer(rbBoostRem)}
                </span>
              )}
              {coinBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-reward/30 bg-reward/12 px-1.5 py-0.5 text-[10px] font-semibold text-reward">
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-[#CBD5E1] transition hover:text-white sm:hidden"
            title="Histórico de Prémios"
          >
            <HistoryClockIcon size={12} />
            <span>Histórico</span>
          </button>
        </div>
      </div>
    </header>
  );
}
