import {
  Clock,
  Cloud,
  CloudOff,
  Coins,
  Crown,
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
  const [now, setNow] = useState(Date.now());

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vip = getVipTierForXp(totalXp, level);
  const xpNeeded = xpRequiredForLevel(level);
  const xpPct = Math.min(100, Math.round((xp / xpNeeded) * 100));

  const refillStatus = walletService.getRefillStatus(now);
  const xpBoostRem =
    activeBoosters.xp_2x && activeBoosters.xp_2x > now
      ? activeBoosters.xp_2x - now
      : 0;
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
    <header className="sticky top-0 z-40 border-b border-[#00E5FF]/15 bg-[#060913]/82 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1.5 px-2.5 sm:h-[62px] sm:gap-3 sm:px-6">
        {/* Left: Brand + VIP/XP Progress */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            id="header-brand-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onGoHome?.();
            }}
            className="group flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-95"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#00E5FF]/35 bg-gradient-to-br from-[#0D1730] to-[#060913] text-[#E5B84B] shadow-[0_0_16px_rgba(0,229,255,0.16)] transition group-hover:border-[#00E5FF]/60 sm:h-9 sm:w-9">
              <Crown className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={2.2} />
            </div>
            <div className="hidden sm:block">
              <div className="text-sm font-extrabold leading-none tracking-tight text-white">
                ROYAL <span className="text-[#E5B84B]">SWEETS</span>
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#00E5FF]/80">
                Neo-Tech VIP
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
            className="hidden items-center gap-2.5 rounded-xl border border-[#00E5FF]/18 bg-[#0B1224]/75 px-3 py-1.5 text-left backdrop-blur-md transition hover:border-[#00E5FF]/42 hover:bg-[#0F1A33]/85 lg:flex"
            title="Abrir Perfil & VIP"
          >
            <div className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#00E5FF]/40 bg-[#00E5FF]/12 text-xs font-extrabold text-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.22)]">
              {level}
            </div>
            <div className="w-36 xl:w-40">
              <div className="mb-1 flex items-center justify-between gap-1 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-[#E5B84B]">
                  VIP {vip.name}
                </span>
                <span className="tabular font-medium text-[#94A3B8]">
                  {xp}/{xpNeeded} XP
                </span>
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
                  className="tabular inline-flex items-center gap-1 rounded-lg border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2 py-1 text-[11px] font-semibold text-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.12)] transition hover:bg-[#00E5FF]/18"
                  title="Booster XP 2× ativo — clicar para gerir na Loja VIP"
                >
                  <Zap className="h-3 w-3" />
                  XP 2× {formatShortTimer(xpBoostRem)}
                </button>
              )}
              {rbBoostRem > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.play('click');
                    onOpenShop?.('boosters');
                  }}
                  className="tabular inline-flex items-center gap-1 rounded-lg border border-[#10B981]/38 bg-[#10B981]/12 px-2 py-1 text-[11px] font-semibold text-[#6EE7B7] transition hover:bg-[#10B981]/20"
                  title="Turbo Rakeback +2% ativo — clicar para gerir na Loja VIP"
                >
                  <Zap className="h-3 w-3 text-[#10B981]" />
                  +2% RB {formatShortTimer(rbBoostRem)}
                </button>
              )}
              {coinBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-1 rounded-lg border border-[#E5B84B]/35 bg-[#E5B84B]/10 px-2 py-1 text-[11px] font-semibold text-[#FFE484]">
                  <Coins className="h-3 w-3" />
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Dual-Currency Wallet + Records + History + Audio */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Unified Obsidian Glass Wallet Pill */}
          <div className="flex items-center gap-1 rounded-xl border border-[#E5B84B]/22 bg-[#0A1020]/90 py-0.5 pl-2 pr-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:gap-2 sm:py-1 sm:pl-3 sm:pr-1">
            <Coins className="h-3.5 w-3.5 shrink-0 text-[#E5B84B]" />
            <div className="pr-0.5">
              <div
                id="header-balance-value"
                className="tabular text-xs font-bold leading-none text-white sm:text-sm"
                title={formatCoins(balance)}
              >
                <span className="sm:hidden">
                  {balance >= 10_000 ? formatCompactCoins(balance) : formatCoins(balance)}
                </span>
                <span className="hidden sm:inline">{formatCoins(balance)}</span>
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
                  ? 'btn-vip-gold'
                  : 'border border-white/[0.08] bg-white/[0.04] text-[#94A3B8] hover:border-[#00E5FF]/30 hover:text-white'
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
                  <span className="hidden sm:inline">
                    {refillStatus.isEmergency ? 'Resgate' : 'Grátis'}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 text-[#E5B84B]" />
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
                onOpenVault(rakebackBalance >= 0.01 && vaultBalance === 0 ? 'rakeback' : 'vault');
              }}
              className="relative flex h-8 w-8 items-center justify-center gap-1.5 rounded-xl border border-[#E5B84B]/26 bg-[#0B1224]/88 text-xs font-bold text-[#E5B84B] shadow-[inset_0_1px_0_rgba(229,184,75,0.08)] transition hover:border-[#E5B84B]/55 hover:bg-[#131C33] sm:h-9 sm:w-auto sm:px-2.5"
              title={`Cofre VIP: ${formatCoins(vaultBalance)} • Rakeback: ${formatCoins(rakebackBalance)}`}
              aria-label="Abrir Cofre VIP e Rakeback"
            >
              <Vault className="h-3.5 w-3.5 shrink-0 text-[#E5B84B]" />
              <span className="tabular hidden md:inline">
                {vaultBalance > 0 ? formatCompactCoins(vaultBalance) : 'Cofre'}
              </span>
              {rakebackBalance >= 0.01 && (
                <span
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[#060913] bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.85)]"
                  title={`Rakeback disponível: ${formatCoins(rakebackBalance)}`}
                />
              )}
            </button>
          )}

          {/* Electric Cyan Diamonds Pill -> Opens VIP Diamond Shop */}
          <button
            id="header-diamonds-pill"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenShop?.('boosters');
            }}
            className="flex h-8 items-center gap-1 rounded-xl border border-[#00E5FF]/30 bg-[#0A1224]/88 px-2 shadow-[inset_0_1px_0_rgba(0,229,255,0.12)] transition hover:border-[#00E5FF]/60 hover:bg-[#0F1B36] hover:shadow-[0_0_16px_rgba(0,229,255,0.2)] sm:h-9 sm:gap-1.5 sm:px-2.5"
            title="Abrir Loja VIP de Diamantes"
            aria-label="Abrir Loja VIP de Diamantes"
          >
            <Gem className="h-3.5 w-3.5 shrink-0 text-[#00E5FF]" />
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
                  claimableAchievements > 0 ? 'text-[#E5B84B]' : 'text-[#CBD5E1]'
                }`}
              />
              {claimableAchievements > 0 && (
                <span
                  id="header-achievements-badge"
                  className="tabular absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#060913] bg-[#10B981] px-1 text-[9px] font-extrabold text-[#060913] shadow-[0_0_8px_rgba(16,185,129,0.75)]"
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
              className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${cloudUser ? 'text-[#E5B84B]' : 'text-[#8B95A5]'}`}
            />
            {cloudUser && (
              <span
                className={`absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#060913] ${
                  cloudStatus === 'offline' ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                }`}
              >
                {cloudStatus === 'offline' ? (
                  <CloudOff className="h-2 w-2 text-[#060913]" />
                ) : (
                  <Cloud className="h-2 w-2 text-[#060913]" />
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
                <VolumeX className="h-3.5 w-3.5 text-[#8B95A5] sm:h-4 sm:w-4" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#10B981] sm:h-4 sm:w-4" />
              )}
            </button>

            {showAudioMenu && (
              <div className="glass-panel absolute right-0 mt-2 w-64 rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                    Áudio
                  </span>
                  <button
                    type="button"
                    onClick={() => audioManager.toggleMute()}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                      audioSettings.muted
                        ? 'bg-white/[0.06] text-[#8B95A5]'
                        : 'bg-[#10B981]/15 text-[#10B981]'
                    }`}
                  >
                    {audioSettings.muted ? 'Sem Som' : 'Ativo'}
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <label className="block">
                    <div className="mb-1 flex justify-between text-[#8B95A5]">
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
                      className="w-full accent-[#10B981]"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-[#8B95A5]">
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
                      className="w-full accent-[#10B981]"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-[#8B95A5]">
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
                      className="w-full accent-[#10B981]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile VIP + Energetic XP + Active Booster + History Sub-Strip (< lg) */}
      <div className="border-t border-[#00E5FF]/12 bg-[#060913]/92 px-3 py-1.5 lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="tabular rounded-md border border-[#00E5FF]/35 bg-[#00E5FF]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#00E5FF]">
              Nv.{level}
            </span>
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#E5B84B]">
              VIP {vip.name}
            </span>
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
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-[#00E5FF]/30 bg-[#00E5FF]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#00E5FF]">
                  <Zap className="h-2.5 w-2.5" />
                  {formatShortTimer(xpBoostRem)}
                </span>
              )}
              {rbBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-[#10B981]/35 bg-[#10B981]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#6EE7B7]">
                  +2% {formatShortTimer(rbBoostRem)}
                </span>
              )}
              {coinBoostRem > 0 && (
                <span className="tabular inline-flex items-center gap-0.5 rounded-md border border-[#E5B84B]/30 bg-[#E5B84B]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#FFE484]">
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
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-[#94A3B8] hover:text-white sm:hidden"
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
