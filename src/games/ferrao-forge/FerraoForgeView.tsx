import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowLeft,
  Gift,
  History,
  Info,
  Minus,
  Plus,
  Repeat,
  RotateCw,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import {
  AUTO_SPIN_OPTIONS,
  consumeAutoSpin,
  formatAutoSpinBadge,
  isAutoSpinInfinite,
} from '../../core/autoSpin';
import { resolveMaxBetIndex } from '../../core/betUtils';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { formatCoins, formatCompactCoins, formatHudAmount } from '../../core/formatMoney';
import { useViewportMode } from '../../core/hooks/useViewportMode';
import { MaxBetButton } from '../../core/MaxBetButton';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import type { SlotViewProps } from '../../core/types/game';
import { WinCelebrationModal } from '../../core/winCelebration/WinCelebrationModal';
import { useFerraoPrize } from '../../core/winCelebration/useFerraoPrize';
import freeSpins from './assets/banner-freespins.webp';
import big from './assets/win-big.webp';
import mega from './assets/win-mega.webp';
import superWin from './assets/win-super.webp';
import epic from './assets/win-epic.webp';
import { crownArch } from './assets';
import { Board } from './Board';
import { BONUS_BUY_COST_MULT } from './config/mathConfig';
import { resolveRound } from './engine/FerraoForgeEngine';
import { roundSequence, type Frame } from './motion';
import { prepareRound } from './round';
import { Rules } from './Rules';
import './forge.css';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

const emblems = { big, mega, super: superWin, epic, freeSpins };

interface FreeSpinsHud {
  current: number;
  total: number;
  remaining: number;
}

const preview = resolveRound({ baseBet: 2, seed: 'ferrao-forge-preview' }).base;

export function FerraoForgeView({ game, onExitToLobby, onOpenRefill, onOpenHistory, onBusyChange }: Props) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const { isCompactFooter, isMobileLandscape } = useViewportMode();
  const level = useProgressionStore(s => s.level);
  const steps = game.betSteps.filter(n => n <= maxBetForLevel(level) && n >= game.minBet && n <= game.maxBet);
  const [index, setIndex] = useState(0);
  const pos = Math.min(index, steps.length - 1);
  const bet = round.fixedBet ?? steps[pos];
  const max = resolveMaxBetIndex(steps, steps.length - 1, balance);
  const price = bet * BONUS_BUY_COST_MULT;
  const [frame, setFrame] = useState<Frame>({ spin: preview, duration: 0, turbo: false, phase: 'rest', amount: 0 });
  const [won, setWon] = useState(0);
  const [spinTumbleTotal, setSpinTumbleTotal] = useState(0);
  const [stakeBalance, setStakeBalance] = useState(balance);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(0);
  const [autoMenu, setAutoMenu] = useState(false);
  const [fsHud, setFsHud] = useState<FreeSpinsHud | null>(null);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'rules' | 'buy' | null>(null);
  const { prize, celebrate } = useFerraoPrize(emblems, bet);
  const speed = useRef(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const timer = useRef<number | undefined>(undefined);
  const blocked = busy || !!auto || !!prize || tournament;
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = audioManager.subscribe(s => setMuted(s.muted));
    return () => {
      mounted.current = false;
      unsubscribe();
      window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);

  useEffect(() => {
    if (auto <= 0) return;
    const onVisibility = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [auto]);

  async function play(buy = false) {
    if (lock.current || prize || (tournament && !round.recovery)) return;
    lock.current = true;
    const fromAuto = auto > 0;
    setAutoMenu(false);
    const session = prepareRound(round, bet, buy);
    setModal(null);
    if (!session) {
      lock.current = false;
      setAuto(0);
      if (!tournament) onOpenRefill();
      return;
    }
    const { result, total, paid } = session;
    const bonus = result.freeSpins;
    onBusyChange?.(true);
    setStakeBalance(balance - result.cost);
    setBusy(true);
    setWon(0);
    setSpinTumbleTotal(0);
    if (bonus || result.maxWinReached) setAuto(0);
    else setAuto(n => consumeAutoSpin(n));

    let summaryEvent: { totalWin: number; spinsPlayed: number; maxWinReached: boolean } | null = null;
    let enteredFree = false;
    for (const ev of roundSequence(result, () => speed.current)) {
      if (!mounted.current) return;
      if (ev.kind === 'summary') {
        summaryEvent = ev;
        break;
      }
      const next = ev.frame;
      if (ev.inFreeSpins && !enteredFree) {
        enteredFree = true;
        stopTurboOnAutoBonus(fromAuto, speed.current, () => { speed.current = false; setTurbo(false); });
      }
      const amount = paid(next.amount);
      const currentSpinCumulative = next.phase === 'drop' ? 0 : Math.max(0, next.amount - ev.spinPreviousWin);
      flushSync(() => {
        setFrame(next);
        setWon(amount);
        setSpinTumbleTotal(paid(currentSpinCumulative));
        setFsHud(
          ev.inFreeSpins
            ? { current: ev.fsCurrent, total: ev.fsTotal, remaining: ev.fsRemaining }
            : null,
        );
        round.report(amount);
      });
      switch (next.phase) {
        case 'drop': audioManager.play('spin_start'); break;
        case 'win': audioManager.playCascade(next.step!.tumbleIndex); break;
        case 'burst': audioManager.play('bomb_explode'); break;
        case 'fall': audioManager.playDrop(); break;
        case 'scatter': audioManager.play('free_spins_trigger'); break;
        case 'rest': break;
      }
      if (next.duration) {
        await new Promise<void>(resolve => {
          timer.current = window.setTimeout(resolve, next.duration);
        });
      }
      // A base-only spin is presented once at round close. Inside a bonus,
      // use the settled delta, after every tumble and any scatter award.
      if (bonus && next.phase === 'rest' && !tournament && mounted.current) {
        await celebrate(amount - paid(ev.spinPreviousWin));
      }
    }

    if (!mounted.current) return;
    setWon(total);
    setFsHud(null);
    setBusy(false);
    lock.current = false;
    const playedSpins = summaryEvent?.spinsPlayed ?? bonus?.spinsPlayed ?? 0;
    const capHit = summaryEvent?.maxWinReached ?? result.maxWinReached;
    if (tournament) round.finish(bet);
    else {
      await celebrate(total, playedSpins, capHit);
      if (mounted.current) onBusyChange?.(false);
    }
  }

  useResumeRound(true, round, play);
  const spin = useEffectEvent(() => { void play(); });

  useEffect(() => {
    if (!auto || busy || modal || prize || tournament) return;
    const id = window.setTimeout(spin, turbo ? 220 : 520);
    return () => window.clearTimeout(id);
  }, [auto, busy, modal, prize, tournament, turbo]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && autoMenu) {
        setAutoMenu(false);
        return;
      }
      if (e.code !== 'Space' || e.repeat || e.target instanceof HTMLButtonElement) return;
      if (busy || modal || prize || tournament || auto) return;
      e.preventDefault();
      spin();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, modal, prize, tournament, auto, autoMenu]);

  const displayedBalance = busy && !tournament ? stakeBalance + won : balance;
  const hudBalanceCompact = formatHudAmount(displayedBalance, { compact: true });
  const hudBalanceDesktop = formatHudAmount(displayedBalance, { compact: false });
  const hudWinCompact = formatHudAmount(won, { compact: true });
  const hudWinDesktop = formatHudAmount(won, { compact: false });
  const tumbleHud = formatHudAmount(spinTumbleTotal, { compact: true });
  const showing = frame.phase === 'win' || frame.phase === 'burst';
  const lines = showing ? frame.step?.lineWins.length : 0;
  const tumbleIndex = frame.step ? frame.step.tumbleIndex + 1 : 0;
  const free = fsHud !== null;
  const fsLabelShort = fsHud ? `FS ${fsHud.current}/${fsHud.total}` : '';
  const statusText = lines
    ? `${lines} ${lines === 1 ? 'linha' : 'linhas'} · +${formatCompactCoins(frame.step!.stepWin)}`
    : fsHud
      ? fsHud.remaining === 0
        ? `Jogada ${fsHud.current}/${fsHud.total} · Última jogada`
        : `Jogada ${fsHud.current}/${fsHud.total} · ${fsHud.remaining} restantes`
      : '20 Linhas • Hot Spots até 5.000×';

  const betControls = (compact: boolean) => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Diminuir aposta"
        disabled={blocked || pos === 0}
        onClick={() => { audioManager.play('click'); setIndex(pos - 1); }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${
          compact ? 'h-6 w-6' : 'h-7 w-7'
        }`}
      >
        <Minus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <label className="ff-bet-select relative flex items-center justify-center">
        <span
          className={`tabular whitespace-nowrap text-center font-bold text-white ${
            compact ? 'min-w-[48px] text-xs' : 'min-w-[60px] text-sm'
          }`}
          title={formatCoins(bet)}
        >
          {formatCompactCoins(bet)}
        </span>
        <select
          aria-label="Aposta"
          value={bet}
          disabled={blocked}
          onChange={e => { audioManager.play('click'); setIndex(e.currentTarget.selectedIndex); }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        >
          {steps.map(n => <option value={n} key={n}>{formatCompactCoins(n)}</option>)}
        </select>
      </label>
      <button
        type="button"
        aria-label="Aumentar aposta"
        disabled={blocked || pos === steps.length - 1}
        onClick={() => { audioManager.play('click'); setIndex(pos + 1); }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${
          compact ? 'h-6 w-6' : 'h-7 w-7'
        }`}
      >
        <Plus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <MaxBetButton
        compact={compact}
        disabled={blocked || balance < steps[0]}
        isAtMax={pos === max}
        onClick={() => { audioManager.play('click'); setIndex(max); }}
      />
    </div>
  );

  const autoPopover = (align: 'left' | 'right') => (
    autoMenu ? (
      <div
        className={`glass-panel absolute bottom-12 z-30 w-44 rounded-xl p-2 ${
          align === 'left' ? 'left-0' : 'right-0'
        }`}
        role="group"
        aria-label="Rodadas automáticas"
      >
        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
          Rodadas Automáticas
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          {AUTO_SPIN_OPTIONS.map(count => (
            <button
              key={String(count)}
              type="button"
              onClick={() => {
                audioManager.play('click');
                setAutoMenu(false);
                setAuto(count);
              }}
              className={
                'tabular rounded-lg bg-white/[0.06] py-1.5 text-xs font-bold text-white transition hover:bg-coral hover:text-night ' +
                (isAutoSpinInfinite(count) ? 'col-span-2' : '')
              }
            >
              {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
            </button>
          ))}
        </div>
      </div>
    ) : null
  );

  const toggleTurbo = () => {
    audioManager.play('click');
    const next = !turbo;
    speed.current = next;
    setTurbo(next);
  };

  return (
    <div className={'ff-slot bg-night text-white' + (free ? ' ff-free' : '')}>
      {autoMenu && <div className="fixed inset-0 z-10" onClick={() => setAutoMenu(false)} />}

      {/* Unified Ferrão Play Top Header */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.10] bg-[#111622]/90 px-2.5 backdrop-blur-md sm:h-13 sm:gap-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            aria-label="Voltar ao lobby"
            disabled={busy || !!auto}
            onClick={() => {
              setAuto(0);
              audioManager.play('click');
              onExitToLobby();
            }}
            className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold disabled:opacity-40 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1 className="truncate text-xs font-bold tracking-tight text-white sm:text-sm">
            Ferrão Forge
            <span className="ml-1.5 hidden rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#6EE7B7] ring-1 ring-[#10B981]/30 sm:inline-block">
              20 Linhas
            </span>
          </h1>
        </div>

        <div className="hidden items-center md:flex">
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0E14]/55 px-3 py-1 text-xs font-medium text-[#CBD5E1]">
            {statusText}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            aria-label="Regras"
            title="Tabela de pagamentos e regras"
            disabled={busy || !!auto}
            onClick={() => { audioManager.play('click'); setModal('rules'); }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Histórico"
            title="Histórico de prémios"
            disabled={busy || !!auto || tournament}
            onClick={() => { audioManager.play('click'); onOpenHistory(); }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={muted ? 'Ativar som' : 'Desativar som'}
            title={muted ? 'Ativar Som' : 'Silenciar'}
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-[#8B95A5]" /> : <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />}
          </button>
          <button
            type="button"
            aria-label="Comprar bónus"
            disabled={blocked}
            onClick={() => { audioManager.play('click'); setModal('buy'); }}
            className="btn-vip-gold flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold disabled:opacity-40 sm:px-2.5 sm:text-xs"
          >
            <Gift className="h-3.5 w-3.5" />
            <span className="hidden min-[400px]:inline">Bónus</span>
          </button>
        </div>
      </header>

      {/* Forge Game Stage (Rich Sculpted Forge Frame, 3D Jewels & Living Hot Spots) */}
      <main>
        <div className="ff-bg-layer ff-bg-base" aria-hidden="true" />
        <div className="ff-bg-layer ff-bg-fs" aria-hidden="true" />
        <div className="ff-cabinet">
          <div className="ff-crown" aria-label="Ferrão Forge">
            <img className="ff-crown-img" src={crownArch} alt="Ferrão Forge" draggable={false} />
            <i className="ff-brazier ff-brazier-l" aria-hidden="true" />
            <i className="ff-brazier ff-brazier-r" aria-hidden="true" />
          </div>

          <div className="ff-bezel">
            {/* Sculpted Forged Corner Ornaments & Side Energy Conduits */}
            <i className="ff-corner ff-corner-tl" aria-hidden="true" />
            <i className="ff-corner ff-corner-tr" aria-hidden="true" />
            <i className="ff-corner ff-corner-bl" aria-hidden="true" />
            <i className="ff-corner ff-corner-br" aria-hidden="true" />
            <i className="ff-rail ff-rail-l" aria-hidden="true" />
            <i className="ff-rail ff-rail-r" aria-hidden="true" />

            <Board frame={frame} />

            {frame.phase === 'scatter' && frame.spin.scatter.freeSpinsAwarded > 0 && (
              <div className="ff-banner" role="status">
                <img src={freeSpins} alt="Jogadas grátis" />
                <strong>{free ? '+' : ''}{frame.spin.scatter.freeSpinsAwarded}</strong>
              </div>
            )}
          </div>

          <div className="ff-readout" aria-live="polite">
            <span>{fsHud ? `${fsHud.current}/${fsHud.total} grátis` : '20 linhas'}</span>
            {spinTumbleTotal > 0 ? (
              <b key={`tb-${tumbleIndex}-${spinTumbleTotal}`} className="ff-tumble-pill" title={tumbleHud.full}>
                {tumbleIndex > 0 ? `Tumble ${tumbleIndex} · ` : 'Tumble · '}
                {tumbleHud.display}
              </b>
            ) : (
              <b>
                {fsHud
                  ? fsHud.remaining === 0
                    ? 'Última jogada grátis'
                    : 'Hot Spots acumulados'
                  : 'Ferrão Soluções'}
              </b>
            )}
            <span>{fsHud ? `${fsHud.remaining} rest.` : 'Máx. 5 000×'}</span>
          </div>
        </div>
      </main>

      {/* Unified Ferrão Play Bottom HUD Bar */}
      <footer className="vip-hud-bar relative z-20 shrink-0 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-2.5">
        {isCompactFooter ? (
          <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.10] bg-[#161C2C]/72 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">Saldo</div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={onOpenRefill}
                  title={hudBalanceCompact.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-xs font-extrabold text-white sm:text-sm"
                >
                  <span className="hud-money">{hudBalanceCompact.display}</span>
                </button>
              </div>

              <div className="min-w-0 text-center">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">
                  {free ? 'Ganho Bónus' : 'Ganho'}
                </div>
                <div
                  title={hudWinCompact.full}
                  className={`tabular truncate whitespace-nowrap text-xs font-black sm:text-sm ${
                    won > 0 ? 'text-[#10B981]' : 'text-[#8B95A5]'
                  }`}
                >
                  <span className="hud-money">{hudWinCompact.display}</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#8B95A5]">Aposta</div>
                <div className="mt-0.5">{betControls(true)}</div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={turbo}
                onClick={toggleTurbo}
                className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-3 text-xs font-semibold transition ${
                  turbo
                    ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
                    : 'btn-ghost-dark'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Turbo</span>
              </button>

              <div className="relative shrink-0">
                {auto > 0 ? (
                  <button
                    type="button"
                    aria-label="Parar Auto"
                    onClick={() => { audioManager.play('click'); setAuto(0); }}
                    className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-white" />
                    <span>{formatAutoSpinBadge(auto)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-expanded={autoMenu}
                    disabled={tournament || free || busy}
                    onClick={() => { audioManager.play('click'); setAutoMenu(v => !v); }}
                    className="btn-ghost-dark flex h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    <span>Auto</span>
                  </button>
                )}
                {autoPopover('left')}
              </div>

              <button
                type="button"
                disabled={blocked}
                onClick={() => void play()}
                className="btn-primary-emerald flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCw className={`h-4 w-4 shrink-0 ${busy ? 'animate-spin' : ''}`} />
                <span className="tabular truncate">
                  {free ? fsLabelShort : 'RODAR'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-4">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">Saldo</div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={onOpenRefill}
                  title={hudBalanceDesktop.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-sm font-bold text-white md:text-base"
                >
                  <span className="hud-money">{hudBalanceDesktop.display}</span>
                </button>
              </div>

              <div className="h-7 w-px shrink-0 bg-white/[0.08]" />

              <div className="shrink-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">Aposta</div>
                <div className="mt-0.5">{betControls(isMobileLandscape)}</div>
              </div>
            </div>

            <div className="flex min-w-0 flex-col items-center text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#8B95A5]">
                {free ? 'Prémio Bónus' : 'Último Prémio'}
              </div>
              <div
                title={hudWinDesktop.full}
                className={`tabular max-w-full truncate whitespace-nowrap text-lg font-bold transition md:text-xl ${
                  won > 0 ? 'text-[#10B981]' : 'text-[#8B95A5]'
                }`}
              >
                <span className="hud-money">{hudWinDesktop.display}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-pressed={turbo}
                onClick={toggleTurbo}
                title="Modo Turbo"
                className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                  turbo
                    ? 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]'
                    : 'btn-ghost-dark'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Turbo</span>
              </button>

              <div className="relative">
                {auto > 0 ? (
                  <button
                    type="button"
                    aria-label="Parar Auto"
                    onClick={() => { audioManager.play('click'); setAuto(0); }}
                    className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-white" />
                    <span>{formatAutoSpinBadge(auto)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-expanded={autoMenu}
                    disabled={tournament || free || busy}
                    onClick={() => { audioManager.play('click'); setAutoMenu(v => !v); }}
                    className="btn-ghost-dark flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Auto</span>
                  </button>
                )}
                {autoPopover('right')}
              </div>

              <button
                type="button"
                disabled={blocked}
                onClick={() => void play()}
                className="btn-primary-emerald flex h-10 items-center gap-2 rounded-lg px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45 md:h-11 md:px-6"
              >
                <RotateCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                <span className="tabular">
                  {free ? fsLabelShort : 'RODAR'}
                </span>
              </button>
            </div>
          </div>
        )}
      </footer>

      {/* Unified Dark Casino Dialog (Regras / Comprar Bónus) */}
      {modal && (
        <dialog
          ref={dialog}
          onCancel={() => setModal(null)}
          aria-label={modal === 'rules' ? 'Regras' : 'Comprar bónus'}
          className="ff-dialog glass-panel"
        >
          {modal === 'rules' ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                  Regras & Pagamentos
                </span>
                <button
                  type="button"
                  className="btn-ghost-dark flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  aria-label="Fechar"
                  onClick={() => setModal(null)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <Rules />
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="!my-0">Comprar Bónus</h2>
                <button
                  type="button"
                  className="btn-ghost-dark flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  aria-label="Fechar"
                  onClick={() => setModal(null)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="!my-0 text-sm text-[#CBD5E1]">
                10, 15 ou 20 jogadas grátis com Hot Spots acumulados durante toda a ronda.
              </p>
              <div className="rounded-xl border border-white/[0.08] bg-[#0B132B]/70 px-4 py-3 text-sm">
                <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">Custo Total</div>
                <div className="tabular mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="whitespace-nowrap text-lg font-extrabold text-white" title={formatCoins(price)}>
                    {formatCompactCoins(price)}
                  </span>
                  <span className="whitespace-nowrap text-xs font-medium text-[#94A3B8]" title={`${formatCoins(bet)} × ${BONUS_BUY_COST_MULT}`}>
                    ({formatCompactCoins(bet)} × {BONUS_BUY_COST_MULT})
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={price > balance}
                title={formatCoins(price)}
                onClick={() => void play(true)}
                className="btn-vip-gold flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Gift className="h-4 w-4 shrink-0" />
                <span className="tabular whitespace-nowrap">Comprar por {formatCompactCoins(price)}</span>
              </button>
              {price > balance && (
                <p className="!my-0 text-xs font-medium text-rose-400">
                  Saldo insuficiente. Reduz a aposta ou usa a recarga.
                </p>
              )}
            </div>
          )}
        </dialog>
      )}

      {prize && (
        <WinCelebrationModal
          key={prize.kind}
          gameId={game.id}
          turbo={turbo}
          playSound
          {...prize}
        />
      )}
    </div>
  );
}
