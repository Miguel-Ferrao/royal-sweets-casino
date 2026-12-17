import {
  Coins,
  Crown,
  History,
  Plus,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager, type AudioSettings } from '../../core/audio/audioManager';
import { formatCoins } from '../../core/types/game';
import { useWalletStore, xpRequiredForLevel } from '../../core/wallet/walletStore';

interface GlobalHeaderProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onGoHome?: () => void;
}

export function GlobalHeader({
  onOpenRefill,
  onOpenHistory,
  onGoHome,
}: GlobalHeaderProps) {
  const balance = useWalletStore((s) => s.balance);
  const level = useWalletStore((s) => s.level);
  const xp = useWalletStore((s) => s.xp);
  const levelUpNotice = useWalletStore((s) => s.levelUpNotice);
  const dismissLevelUpNotice = useWalletStore((s) => s.dismissLevelUpNotice);

  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    audioManager.getSettings()
  );
  const [showAudioMenu, setShowAudioMenu] = useState(false);

  useEffect(() => audioManager.subscribe(setAudioSettings), []);

  useEffect(() => {
    if (!levelUpNotice) return;
    const t = window.setTimeout(() => dismissLevelUpNotice(), 5500);
    return () => window.clearTimeout(t);
  }, [levelUpNotice, dismissLevelUpNotice]);

  const xpNeeded = xpRequiredForLevel(level);
  const xpPct = Math.min(100, Math.round((xp / xpNeeded) * 100));

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d121a]/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <button
          id="header-brand-btn"
          type="button"
          onClick={() => {
            audioManager.play('click');
            onGoHome?.();
          }}
          className="flex items-center gap-3 text-left transition hover:opacity-90"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-500 to-rose-600 shadow-lg shadow-amber-500/20">
            <Crown className="h-5 w-5 text-slate-950" strokeWidth={2.5} />
          </div>
          <div>
            <div className="font-display text-lg font-bold leading-tight tracking-wide text-amber-50">
              ROYAL SWEETS
            </div>
            <div className="text-[11px] font-medium uppercase tracking-widest text-amber-300/75">
              Casino Social
            </div>
          </div>
        </button>

        {/* XP / VIP Progress (hidden on very small mobile) */}
        <div className="hidden items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2 md:flex">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/15 font-display text-sm font-bold text-amber-300">
            {level}
          </div>
          <div className="w-36">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-200">Nível {level}</span>
              <span className="text-slate-400">
                {xp}/{xpNeeded} XP
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-400 transition-all duration-500"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right Controls: Balance + Refill + History + Audio */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-amber-300/20 bg-[#151e2c] py-1.5 pl-3 pr-1.5 shadow-inner">
            <Coins className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="pr-1">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Saldo
              </div>
              <div
                id="header-balance-value"
                className="font-display text-sm font-bold leading-none text-amber-100 sm:text-base"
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
              className="btn-candy-gold flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-950"
              title="Recarga Gratuita de Moedas"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
              <span className="hidden sm:inline">Recarga</span>
            </button>
          </div>

          <button
            id="header-history-btn"
            type="button"
            onClick={() => {
              audioManager.play('click');
              onOpenHistory();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/10"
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
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/10"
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

      {/* Level-Up Celebration Banner */}
      {levelUpNotice && (
        <div className="border-t border-amber-300/25 bg-gradient-to-r from-amber-500/20 via-rose-500/20 to-amber-500/20 px-4 py-2">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-semibold text-amber-100">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>
                Parabéns! Subiste para o <strong>Nível {levelUpNotice.level}</strong> e
                recebeste <strong>+{formatCoins(levelUpNotice.bonus)}</strong> moedas
                bónus!
              </span>
            </div>
            <button
              type="button"
              onClick={dismissLevelUpNotice}
              className="rounded p-1 text-amber-200 hover:bg-white/10"
              aria-label="Fechar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
