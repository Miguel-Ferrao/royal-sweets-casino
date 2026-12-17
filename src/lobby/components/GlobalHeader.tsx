import {
  Clock,
  Coins,
  Crown,
  Gem,
  Gift,
  History,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import {
  getVipTierForXp,
  xpRequiredForLevel,
} from '../../core/progression/vipConfig';
import { formatCoins } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';

interface GlobalHeaderProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onGoHome?: () => void;
  onOpenVip?: () => void;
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
}: GlobalHeaderProps) {
  const balance = useWalletStore((s) => s.balance);
  const diamonds = useWalletStore((s) => s.diamonds);

  const level = useProgressionStore((s) => s.level);
  const xp = useProgressionStore((s) => s.xp);
  const totalXp = useProgressionStore((s) => s.totalXp);
  const activeBoosters = useProgressionStore((s) => s.activeBoosters);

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

  const vip = getVipTierForXp(totalXp);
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
  const hasAnyBooster = xpBoostRem > 0 || coinBoostRem > 0;

  return (
    <header className="sticky top-0 z-40 border-b border-amber-300/12 bg-[#0a0f18]/92 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
        {/* Left: Brand + VIP/XP Bar */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            id="header-brand-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onGoHome?.();
            }}
            className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-90"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-500 to-rose-600 shadow-lg shadow-amber-500/20 sm:h-10 sm:w-10">
              <Crown className="h-5 w-5 text-slate-950" strokeWidth={2.5} />
            </div>
            <div className="hidden xs:block sm:block">
              <div className="font-display text-sm font-extrabold leading-tight tracking-wide text-amber-50 sm:text-base">
                ROYAL SWEETS
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-300/75">
                Social Casino
              </div>
            </div>
          </button>

          {/* Level + XP + VIP Badge (Desktop md+) */}
          <button
            id="header-vip-progress-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="hidden items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-1.5 text-left transition hover:border-amber-300/35 hover:bg-white/[0.06] lg:flex"
            title="Abrir Perfil & VIP"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300/25 to-amber-500/10 font-display text-sm font-extrabold text-amber-300 ring-1 ring-amber-300/30">
              {level}
            </div>
            <div className="w-36">
              <div className="mb-1 flex items-center justify-between gap-1 text-[10px]">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.2 font-bold uppercase ${vip.badgeBorder} bg-gradient-to-r ${vip.badgeBg} text-amber-100`}
                >
                  VIP {vip.name}
                </span>
                <span className="font-medium text-slate-400">
                  {xp}/{xpNeeded} XP
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-rose-400 transition-all duration-500"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </button>

          {/* Active Boosters Pills (Desktop xl+) */}
          {hasAnyBooster && (
            <div className="hidden items-center gap-1.5 xl:flex">
              {xpBoostRem > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200">
                  <Zap className="h-3 w-3 text-cyan-300" />
                  XP 2× {formatShortTimer(xpBoostRem)}
                </span>
              )}
              {coinBoostRem > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                  <Coins className="h-3 w-3 text-amber-300" />
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Dual-Currency Wallet (Coins + 2h Refill, Diamonds) + History + Audio */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Coins + Timed Refill */}
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-300/25 bg-[#121a28] py-1 pl-2.5 pr-1 shadow-inner sm:gap-2 sm:pl-3">
            <Coins className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="pr-0.5">
              <div className="hidden text-[9px] font-semibold uppercase tracking-wider text-slate-400 sm:block">
                Moedas
              </div>
              <div
                id="header-balance-value"
                className="font-display text-xs font-bold leading-none text-amber-100 sm:text-sm"
              >
                {formatCoins(balance)}
              </div>
            </div>
            <button
              id="header-refill-btn"
              type="button"
              onClick={() => {
                audioManager.play('click');
                onOpenRefill();
              }}
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                refillStatus.canRefill
                  ? 'btn-candy-gold text-slate-950'
                  : 'border border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/12'
              }`}
              title={
                refillStatus.canRefill
                  ? 'Bónus de Recarga Grátis Disponível!'
                  : `Próxima recarga em ${formatShortTimer(refillStatus.cooldownRemainingMs)}`
              }
            >
              {refillStatus.canRefill ? (
                <>
                  <Gift className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {refillStatus.isEmergency ? 'Resgate' : 'Grátis'}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 text-amber-300" />
                  <span className="font-mono text-[10px]">
                    {formatShortTimer(refillStatus.cooldownRemainingMs)}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Diamonds Pill */}
          <div
            id="header-diamonds-pill"
            className="flex items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-cyan-950/35 px-2.5 py-1.5 sm:px-3"
            title="Diamantes — Usa em Boosters, Roda da Fortuna e Missões"
          >
            <Gem className="h-3.5 w-3.5 shrink-0 text-cyan-300 sm:h-4 sm:w-4" />
            <span
              id="header-diamonds-value"
              className="font-display text-xs font-bold text-cyan-100 sm:text-sm"
            >
              {diamonds}
            </span>
          </div>

          {/* History */}
          <button
            id="header-history-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/10"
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
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/10"
              title="Controlos de Áudio"
              aria-label="Controlos de Áudio"
            >
              {audioSettings.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-300" />
              )}
            </button>

            {showAudioMenu && (
              <div className="glass-panel absolute right-0 mt-2 w-64 rounded-2xl p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Áudio (Howler.js)
                  </span>
                  <button
                    type="button"
                    onClick={() => audioManager.toggleMute()}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      audioSettings.muted
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {audioSettings.muted ? 'Sem Som' : 'Ativo'}
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <label className="block">
                    <div className="mb-1 flex justify-between text-slate-300">
                      <span>Volume Geral</span>
                      <span>{Math.round(audioSettings.masterVolume * 100)}%</span>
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
                      className="w-full accent-amber-400"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-slate-300">
                      <span>Música Ambiente</span>
                      <span>{Math.round(audioSettings.musicVolume * 100)}%</span>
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
                      className="w-full accent-amber-400"
                    />
                  </label>

                  <label className="block">
                    <div className="mb-1 flex justify-between text-slate-300">
                      <span>Efeitos (SFX)</span>
                      <span>{Math.round(audioSettings.sfxVolume * 100)}%</span>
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
                      className="w-full accent-amber-400"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile/Tablet VIP + XP + Active Booster Sub-Bar (< xl) */}
      <div className="border-t border-white/6 bg-[#0d1320]/90 px-3 py-1.5 lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenVip?.();
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 font-display text-[11px] font-bold text-amber-300">
              Nv.{level}
            </span>
            <span
              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${vip.badgeBorder} bg-gradient-to-r ${vip.badgeBg} text-amber-100`}
            >
              VIP {vip.name}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </button>

          {hasAnyBooster && (
            <div className="flex shrink-0 items-center gap-1">
              {xpBoostRem > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                  <Zap className="h-2.5 w-2.5" />
                  {formatShortTimer(xpBoostRem)}
                </span>
              )}
              {coinBoostRem > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  +50% {formatShortTimer(coinBoostRem)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
