import { formatCount } from '../../core/formatMoney';
import {
  Clock,
  Cloud,
  CloudOff,
  Coins,
  Gem,
  Gift,
  History,
  Trophy,
  UserRound,
  Vault,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCloudStore } from '../../core/api/cloudStore';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  getVipTierForXp,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';
import { ACHIEVEMENTS_CATALOG } from '../../core/progression/vipEconomyConfig';
import { formatCoins, formatCompactCoins } from '../../core/types/game';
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
  const xpText = <span className="tabular whitespace-nowrap text-[10px] text-muted" title={`${xp} / ${xpNeeded} XP`}>
    {formatCount(xp)} / {formatCount(xpNeeded)} XP
  </span>;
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

  return (
    <header className="relative z-40 border-b border-coral/15 bg-night/82 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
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
            className="group flex shrink-0 items-center gap-1.5 sm:gap-2.5 text-left transition hover:opacity-95"
          >
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="Ferrão Play" className="w-8 shrink-0 sm:w-10" />
            <div className="block" aria-hidden="true">
              <div className="text-xs font-extrabold leading-none sm:text-base tracking-tight">
                FERRÃO <span className="text-coral">PLAY</span>
              </div>
              <div className="mt-1 text-[7px] font-semibold tracking-[0.08em] sm:text-[8px] sm:tracking-[0.15em] text-muted">
                BY FERRÃO SOLUÇÕES
              </div>
            </div>
          </button>

          {/* Desktop Level + VIP + Energetic Glowing XP Bar */}
          <button
            id="header-vip-progress-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="hidden items-center gap-2.5 rounded-xl border border-coral/18 bg-night/75 px-3 py-1.5 text-left backdrop-blur-md transition hover:border-coral/42 hover:bg-edge/85 lg:flex"
            title="Abrir Perfil & VIP"
          >
            <div className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-reward/40 bg-reward/12 text-xs font-extrabold text-reward shadow-[0_0_12px_rgba(58,12,163,0.22)]">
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
                  className="tabular inline-flex items-center gap-1 rounded-lg border border-coral/35 bg-coral/10 px-2 py-1 text-[11px] font-semibold text-coral shadow-[0_0_12px_rgba(58,12,163,0.12)] transition hover:bg-coral/18"
                  title="Booster XP ativo — clicar para gerir na Loja VIP"
                >
                  <Zap className="h-3 w-3" />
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
                  className="tabular inline-flex items-center gap-1 rounded-lg border border-reward/38 bg-reward/12 px-2 py-1 text-[11px] font-semibold text-reward transition hover:bg-reward/20"
                  title="Turbo Rakeback +2% ativo — clicar para gerir na Loja VIP"
                >
                  <Zap className="h-3 w-3 text-reward" />
                  +2% RB {formatShortTimer(rbBoostRem)}
                </button>
              )}
              {coinBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-1 rounded-lg border border-reward/35 bg-reward/10 px-2 py-1 text-[11px] font-semibold text-reward">
                  <Coins className="h-3 w-3" />
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Dual-Currency Wallet + Records + History + Audio */}
        <div className="contents items-center sm:flex sm:gap-1 md:gap-2">
          {/* Wallet */}
          <div className="col-span-3 flex min-w-0 max-w-full items-center justify-self-end gap-1 rounded-xl border border-reward/22 bg-night/90 py-0.5 pl-2 pr-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] md:gap-2 sm:py-1 md:pl-3 sm:pr-1">
            <Coins className="h-3.5 w-3.5 shrink-0 text-reward" />
            <div className="min-w-0 pr-0.5">
              <span className="virtual-tag block">VIRTUAL</span>
              <div
                id="header-balance-value"
                className="tabular truncate whitespace-nowrap text-xs font-bold leading-none text-reward sm:text-sm"
                title={formatCoins(balance)}
              >
                <span className="sm:hidden">
                  {formatCompactCoins(balance)}
                </span>
                <span className="hidden sm:inline">{formatCompactCoins(balance)}</span>
              </div>
            </div>
            <button
              id="header-refill-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenRefill();
              }}
              className={`tabular flex h-7 items-center gap-1 rounded-lg px-1.5 text-[10px] font-bold transition sm:px-2 sm:text-[11px] ${
                refillStatus.canRefill
                  ? 'btn-action'
                  : 'border border-white/[0.08] bg-white/[0.04] text-muted hover:border-coral/30 hover:text-white'
              }`}
              title={
                refillStatus.canRefill
                  ? 'Bónus de Recarga Grátis Disponível'
                  : `Próxima recarga em ${formatShortTimer(refillStatus.cooldownRemainingMs)}`
              }
            >
              {refillStatus.canRefill ? (
                <>
                  <Gift className="h-3 w-3" />
                  <span className="hidden md:inline">
                    {refillStatus.isEmergency ? 'Resgate' : 'Grátis'}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 text-reward" />
                  <span className="hidden text-[10px] min-[375px]:inline">
                    {formatShortTimer(refillStatus.cooldownRemainingMs)}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Compact VIP Vault & Rakeback Chip */}
          {onOpenVault && (
            <button
              id="header-vault-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenVault(Number(rakebackBalance) >= 0.01 && vaultBalance === 0 ? 'rakeback' : 'vault');
              }}
              className="relative flex h-8 w-8 items-center justify-center gap-1.5 rounded-xl border border-reward/26 bg-night/88 text-xs font-bold text-reward shadow-[inset_0_1px_0_rgba(242,166,84,0.08)] transition hover:border-reward/55 hover:bg-edge sm:h-9 sm:w-auto sm:px-2.5"
              title={`Cofre VIP: ${formatCoins(vaultBalance)} • Rakeback: ${formatCoins(rakebackBalance)}`}
              aria-label="Abrir Cofre VIP e Rakeback"
            >
              <Vault className="h-3.5 w-3.5 shrink-0 text-reward" />
              <span className="tabular hidden md:inline">
                {Number(vaultBalance) > 0 ? formatCompactCoins(vaultBalance) : 'Cofre'}
              </span>
              {Number(rakebackBalance) >= 0.01 && (
                <span
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-night bg-reward shadow-[0_0_8px_rgba(242,166,84,0.85)]"
                  title={`Rakeback disponível: ${formatCoins(rakebackBalance)}`}
                />
              )}
            </button>
          )}

          {/* VIP Diamond Shop */}
          <button
            id="header-diamonds-pill"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenShop?.('boosters');
            }}
            className="flex h-8 items-center gap-1 rounded-xl border border-coral/30 bg-night/88 px-2 shadow-[inset_0_1px_0_rgba(58,12,163,0.12)] transition hover:border-coral/60 hover:bg-edge hover:shadow-[0_0_16px_rgba(58,12,163,0.2)] sm:h-9 sm:gap-1.5 sm:px-2.5"
            title="Abrir Loja VIP de Diamantes"
            aria-label="Abrir Loja VIP de Diamantes"
          >
            <Gem className="h-3.5 w-3.5 shrink-0 text-coral" />
            <span
              id="header-diamonds-value"
              className="tabular text-xs font-bold text-white sm:text-sm"
            >
              {diamonds}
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
              className="btn-ghost-dark relative flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
              title="Hall of Fame & Conquistas"
              aria-label="Hall of Fame e Conquistas"
            >
              <Trophy
                className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${
                  claimableAchievements > 0 ? 'text-reward' : 'text-[#CBD5E1]'
                }`}
              />
              {claimableAchievements > 0 && (
                <span
                  id="header-achievements-badge"
                  className="tabular absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-night bg-reward px-1 text-[9px] font-extrabold text-night shadow-[0_0_8px_rgba(242,166,84,0.75)]"
                >
                  {claimableAchievements}
                </span>
              )}
            </button>
          )}

          {/* Account / Cloud Sync */}
          <button
            id="header-account-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenAccount?.();
            }}
            className="btn-ghost-dark relative flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
            title={cloudUser ? `Conta: ${cloudUser.username}` : 'Entrar / Criar conta'}
            aria-label={cloudUser ? 'Abrir conta' : 'Entrar ou criar conta'}
          >
            <UserRound
              className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${cloudUser ? 'text-reward' : 'text-muted'}`}
            />
            {cloudUser && (
              <span
                className={`absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-night ${
                  cloudStatus === 'offline' ? 'bg-reward' : 'bg-reward'
                }`}
              >
                {cloudStatus === 'offline' ? (
                  <CloudOff className="h-2 w-2 text-night" />
                ) : (
                  <Cloud className="h-2 w-2 text-night" />
                )}
              </span>
            )}
          </button>

          {/* History (Desktop/Tablet sm+; on < sm available in mobile sub-strip) */}
          <button
            id="header-history-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="btn-ghost-dark hidden h-9 w-9 items-center justify-center rounded-lg sm:flex"
            title="Histórico de Prémios"
            aria-label="Histórico de Prémios"
          >
            <History className="h-4 w-4" />
          </button>

          {/* Audio Controls Dropdown */}
          <div className="relative">
            <button
              id="header-audio-btn"
              type="button"
              onClick={() => setShowAudioMenu((prev) => !prev)}
              className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9"
              title="Controlos de Áudio"
              aria-label="Controlos de Áudio"
            >
              {audioSettings.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-muted sm:h-4 sm:w-4" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-reward sm:h-4 sm:w-4" />
              )}
            </button>

            {showAudioMenu && (
              <div className="glass-panel absolute right-0 mt-2 w-64 rounded-xl p-4">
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

      {/* Compact Mobile VIP + Energetic XP + Active Booster + History Sub-Strip (< lg) */}
      <div className="border-t border-coral/12 bg-night/92 px-3 py-1.5 lg:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="flex min-w-0 flex-wrap flex-1 items-center gap-2 text-left"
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
                  <Zap className="h-2.5 w-2.5" />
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
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:text-white sm:hidden"
            title="Histórico de Prémios"
          >
            <History className="h-3 w-3" />
            <span>Histórico</span>
          </button>
        </div>
      </div>
    </header>
  );
}
