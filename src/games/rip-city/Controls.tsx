import {
  ArrowLeft,
  Gem,
  Gift,
  History,
  Info,
  Repeat,
  RotateCw,
  Square,
  Target,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import {
  AUTO_SPIN_OPTIONS,
  formatAutoSpinBadge,
  isAutoSpinInfinite,
} from '../../core/autoSpin';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { missionReward } from '../../core/progression/vipConfig';
import { formatCoins, formatCompactCoins as compact } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';

export function TopBar({
  disabled,
  tournament,
  ready,
  muted,
  notice,
  anticipating,
  onExit,
  onShop,
  onInfo,
  onHistory,
  onMissions,
}: {
  disabled: boolean;
  tournament: boolean;
  ready: boolean;
  muted: boolean;
  notice: string;
  anticipating: boolean;
  onExit: () => void;
  onShop: () => void;
  onInfo: () => void;
  onHistory: () => void;
  onMissions: () => void;
}) {
  const diamonds = useWalletStore((s) => s.diamonds);
  const missions = useProgressionStore((s) => s.missions);
  const completed = missions.filter((m) => m.completed).length;
  const claimable = missions.some((m) => m.completed && !m.claimed);
  return (
    <>
      <div className="flex items-center gap-2">
        <button
          className="btn-ghost-dark h-8 rounded-lg px-2 text-xs font-semibold sm:px-2.5"
          aria-label="Voltar ao lobby"
          disabled={disabled}
          onClick={onExit}
        >
          <ArrowLeft />
          <span className="hidden sm:inline">Lobby</span>
        </button>
        <h1 className="whitespace-nowrap text-xs font-bold tracking-tight text-white sm:text-sm">
          RIP CITY{' '}
          <span className="rc-badge ml-1 rounded bg-[#E5B84B]/15 px-1.5 py-0.5 text-[10px] text-[#E5B84B] ring-1 ring-[#E5B84B]/35">
            19 LINHAS
          </span>
        </h1>
      </div>
      <div
        className={
          'rc-pill rounded-lg border px-3 py-1 text-xs font-medium ' +
          (anticipating
            ? 'animate-pulse border-[#E5B84B]/60 bg-[#E5B84B]/15 text-[#FFE484]'
            : 'border-white/[0.08] bg-[#060913]/55 text-[#CBD5E1]')
        }
      >
        {notice || (
          <>
            19 Linhas Fixas • Wild Cat <span className="hidden lg:inline">Expande </span>até 200×
            <span className="hidden lg:inline"> • Máx. 12.500×</span>
          </>
        )}
      </div>
      <div className="rc-tools flex items-center gap-1 text-xs font-semibold sm:gap-1.5">
        <div
          className="tabular hidden h-8 items-center gap-1 rounded-lg border border-[#00E5FF]/20 bg-[#0A1224]/80 px-2.5 text-white sm:flex"
          title="Diamantes"
        >
          <Gem className="text-[#00E5FF]" />
          {diamonds}
        </div>
        <button
          aria-label="Missões diárias"
          disabled={disabled}
          onClick={onMissions}
          className={
            'tabular h-8 rounded-lg border px-2 text-[11px] sm:px-2.5 ' +
            (claimable ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]' : 'btn-ghost-dark')
          }
        >
          <Target />
          {completed}/{missions.length}
        </button>
        <button
          aria-label="Regras"
          title="Tabela de pagamentos e regras"
          className="btn-ghost-dark h-8 w-8 rounded-lg"
          onClick={onInfo}
          disabled={disabled}
        >
          <Info />
        </button>
        <button
          aria-label="Histórico"
          className="btn-ghost-dark h-8 w-8 rounded-lg"
          disabled={disabled || tournament}
          onClick={onHistory}
        >
          <History />
        </button>
        <button
          aria-label="Som"
          aria-pressed={!muted}
          className="btn-ghost-dark h-8 w-8 rounded-lg"
          onClick={() => audioManager.toggleMute()}
        >
          {muted ? <VolumeX className="text-muted" /> : <Volume2 className="text-[#10B981]" />}
        </button>
        <button
          className="rc-shop btn-vip-gold h-8 rounded-lg px-2 sm:px-2.5"
          aria-label="Bónus"
          disabled={!ready || disabled || tournament}
          onClick={onShop}
        >
          <Gift />
          <span>Bónus</span>
        </button>
      </div>
    </>
  );
}

export function Missions({ tournament, close }: { tournament: boolean; close: () => void }) {
  const missions = useProgressionStore((s) => s.missions);
  const chest = useProgressionStore((s) => s.dailyChestClaimed);
  const claim = useProgressionStore((s) => s.claimMission);
  const open = useProgressionStore((s) => s.claimDailyChest);
  return (
    <div
      className="glass-panel absolute right-3 top-14 w-[300px] max-w-[calc(100%-24px)] overflow-auto rounded-2xl p-3.5 text-xs"
      style={{ maxHeight: 'calc(100% - 64px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Missões diárias"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between font-bold uppercase tracking-wider">
        <span>
          Missões diárias ({missions.filter((m) => m.completed).length}/{missions.length})
        </span>
        <button aria-label="Fechar missões" onClick={close} className="p-1">
          <X />
        </button>
      </div>
      {missions.map((m) => {
        const reward = missionReward(m, useProgressionStore.getState());
        return (
          <div key={m.uid} className="mt-2 rounded-xl border border-white/10 bg-night/80 p-2.5">
            <div className="flex items-center justify-between gap-2 font-semibold">
              {m.title}
              {m.claimed ? (
                <span className="text-[10px] text-emerald-400">Resgatada</span>
              ) : m.completed ? (
                <button
                  className="btn-primary-emerald rounded-md px-2 py-1 text-[10px]"
                  disabled={tournament}
                  onClick={() => {
                    if (claim(m.uid).ok) audioManager.play('free_spins_trigger');
                  }}
                >
                  Resgatar
                </button>
              ) : (
                <span className="whitespace-nowrap text-[10px] text-[#E5B84B]">
                  +{compact(reward.coins)} / +{reward.diamonds}◆
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="neo-xp-track h-1.5 flex-1 overflow-hidden rounded-full">
                <div
                  className={
                    'h-full rounded-full ' + (m.completed ? 'bg-[#10B981]' : 'neo-xp-fill')
                  }
                  style={{ width: Math.min(100, (m.progress / m.target) * 100) + '%' }}
                />
              </div>
              <span className="tabular text-[10px] text-muted">
                {Math.floor(m.progress)}/{m.target}
              </span>
            </div>
          </div>
        );
      })}
      {!chest && missions.length > 0 && missions.every((m) => m.claimed) && (
        <button
          className="btn-vip-gold mt-2 w-full rounded-xl py-2 font-bold"
          disabled={tournament}
          onClick={() => {
            if (open().ok) audioManager.play('big_win');
          }}
        >
          Abrir Baú Diário
        </button>
      )}
    </div>
  );
}

export function SpinControls({
  ready,
  busy,
  remaining,
  turbo,
  toggleTurbo,
  auto,
  setAuto,
  menu,
  toggleMenu,
  spin,
}: {
  ready: boolean;
  busy: boolean;
  remaining?: number;
  turbo: boolean;
  toggleTurbo: () => void;
  auto: number;
  setAuto: (count: number) => void;
  menu: boolean;
  toggleMenu: () => void;
  spin: () => void;
}) {
  return (
    <div className="rc-actions flex items-center gap-1.5 text-xs font-semibold sm:gap-2">
      <button
        className={
          'rc-turbo h-10 rounded-lg border px-3 ' +
          (turbo ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]' : 'btn-ghost-dark')
        }
        aria-pressed={turbo}
        onClick={toggleTurbo}
      >
        <Zap />
        Turbo
      </button>
      <div className="relative">
        {auto ? (
          <button
            className="rc-stop tabular h-10 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-white"
            aria-label="Parar Auto"
            onClick={() => setAuto(0)}
          >
            <Square className="fill-white" />
            {formatAutoSpinBadge(auto)}
          </button>
        ) : (
          <button
            className="btn-ghost-dark h-10 rounded-lg px-3"
            aria-expanded={menu}
            disabled={busy || !ready}
            onClick={toggleMenu}
          >
            <Repeat />
            Auto
          </button>
        )}
        {menu && (
          <div
            className="glass-panel absolute right-0 bottom-12 z-10 w-44 rounded-xl p-2"
            role="group"
            aria-label="Rodadas automáticas"
          >
            <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-muted">
              Rodadas Automáticas
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {AUTO_SPIN_OPTIONS.map((count) => (
                <button
                  key={String(count)}
                  className={
                    'tabular rounded-lg bg-white/[0.06] py-2 font-bold text-white hover:bg-coral hover:text-night ' +
                    (isAutoSpinInfinite(count) ? 'col-span-2' : '')
                  }
                  onClick={() => setAuto(count)}
                >
                  {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <button
        aria-label="Rodar"
        className="rc-spin btn-primary-emerald h-10 rounded-lg px-5 text-sm font-bold md:h-11 md:px-6"
        disabled={busy || !ready || auto > 0 || menu}
        onClick={spin}
      >
        <RotateCw className={busy ? 'animate-spin' : ''} />
        {remaining != null ? 'FS (' + remaining + ')' : 'RODAR'}
      </button>
    </div>
  );
}

export function CoinAmount({ value }: { value: number }) {
  if (value < 100000) return formatCoins(value);
  return (
    <>
      <span className="md:hidden">{compact(value)}</span>
      <span className="hidden md:inline">{formatCoins(value)}</span>
    </>
  );
}

// Keep the animated value local so counting coins doesn't redraw the reels.
export function WinAmount({ from, to, duration }: { from: number; to: number; duration: number }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (from === to) return;
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const fraction = Math.min(1, Math.max(0, (now - start) / duration));
      setValue(from + (to - from) * (1 - (1 - fraction) ** 3));
      if (fraction < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, duration]);
  return (
    <span
      className={'tabular rc-amount ' + (to > 0 ? 'text-[#FFE484]' : 'text-[#8B95A5]')}
      title={formatCoins(to)}
    >
      <CoinAmount value={value} />
    </span>
  );
}
