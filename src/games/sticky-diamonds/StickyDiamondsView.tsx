import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowLeft, History, Info, Minus, Plus, Repeat, RotateCw, Square, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { AUTO_SPIN_OPTIONS, consumeAutoSpin, formatAutoSpinBadge, isAutoSpinInfinite } from '../../core/autoSpin';
import { resolveMaxBetIndex } from '../../core/betUtils';
import { useSlotRound } from '../../core/challenges/useSlotRound';
import { formatCoins, formatCompactCoins, formatHudAmount } from '../../core/formatMoney';
import { useViewportMode } from '../../core/hooks/useViewportMode';
import { MaxBetButton } from '../../core/MaxBetButton';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import type { SlotViewProps } from '../../core/types/game';
import { WinCelebrationModal, type WinCelebrationModalProps } from '../../core/winCelebration/WinCelebrationModal';
import { ferraoTier } from '../../core/winCelebration/useFerraoPrize';
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import logo from './assets/logo.webp';
import winBig from './assets/win-big.webp';
import winMega from './assets/win-mega.webp';
import winSuper from './assets/win-super.webp';
import winEpic from './assets/win-epic.webp';
import { Board, Rules, type ReelState } from './Board';
import { spin as previewSpin, seeded, type Spin } from './engine';
import { Gamble } from './Gamble';
import { BonusGate } from './BonusGate';
import { PAUSE, schedule } from './motion';
import { gates, isConfirmKey, type Gate } from './bonusFlow';
import { steps, type Step } from './presentation';
import { prepareRound, type StickySession } from './round';
import { stickySound } from './sound';
import './sticky.css';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}

type Prize = Omit<WinCelebrationModalProps, 'gameId'>;
const preview = previewSpin(seeded(20261229));
const still: ReelState[] = ['still', 'still', 'still', 'still', 'still'];
const WIN_BANNERS: Partial<Record<ReturnType<typeof ferraoTier>, { src: string; alt: string }>> = {
  big: { src: winBig, alt: 'Grande Vitória' },
  mega: { src: winMega, alt: 'Mega Vitória' },
  super: { src: winSuper, alt: 'Super Vitória' },
  legendary: { src: winEpic, alt: 'Vitória Épica' },
};

export function StickyDiamondsView({ game, onExitToLobby, onOpenRefill, onOpenHistory, onBusyChange, overlayOpen }: Props) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const { isCompactFooter, isMobileLandscape } = useViewportMode();
  const level = useProgressionStore(s => s.level);
  const steps_ = game.betSteps.filter(n => n <= maxBetForLevel(level) && n >= game.minBet && n <= game.maxBet);
  const [index, setIndex] = useState(0);
  const pos = Math.min(index, steps_.length - 1);
  const bet = steps_[pos];
  const max = resolveMaxBetIndex(steps_, steps_.length - 1, balance, 1);

  const [grid, setGrid] = useState(preview.grid);
  const [stops, setStops] = useState(preview.stops);
  const [reels, setReels] = useState<ReelState[]>(still);
  const [held, setHeld] = useState<number[]>([]);
  const [fresh, setFresh] = useState<number[]>([]);
  const [hits, setHits] = useState<number[]>([]);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [winLines, setWinLines] = useState<number[]>([]);
  const [tension, setTension] = useState<number[]>([]);
  const [free, setFree] = useState(false);
  const [fs, setFs] = useState<{ current: number; total: number; series: number } | null>(null);
  const [gate, setGate] = useState<Gate | null>(null);
  const [gateAmount, setGateAmount] = useState(0);
  const [lineText, setLineText] = useState('');
  const [won, setWon] = useState(0);
  const [stakeBalance, setStakeBalance] = useState(balance);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(0);
  const [autoMenu, setAutoMenu] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [rules, setRules] = useState(false);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [gamble, setGamble] = useState<{ amount: number; resolve: (cents: number) => void } | null>(null);

  const speed = useRef(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const session = useRef<StickySession | null>(null);
  const riskValue = useRef(0);
  const gateResolve = useRef<(() => void) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const blocked = busy || !!auto || !!prize || tournament;

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = audioManager.subscribe(s => setMuted(s.muted));
    return () => {
      mounted.current = false;
      unsubscribe();
      // Sair a meio do Gamble recolhe o valor atual. Nunca se perde um prémio.
      session.current?.settle(riskValue.current);
    };
  }, []);

  useEffect(() => { if (rules) dialog.current?.showModal(); }, [rules]);

  useEffect(() => {
    if (auto <= 0) return;
    const onVisibility = () => { if (document.hidden) setAuto(0); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [auto]);

  const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

  /**
   * Grandes ganhos com os brasões próprios (10× Grande, 25× Mega, 50× Super, 100× Épica).
   * Com `spins`, é o resumo final das Rodadas Grátis e espera por Recolher.
   */
  const celebrate = (amount: number, spins = 0) => {
    const tier = ferraoTier(amount, bet);
    if (tier === 'summary' && !spins) return;
    const banner = WIN_BANNERS[tier];
    return new Promise<void>(resume => setPrize({
      amount,
      multiplier: amount / bet,
      kind: spins ? 'bonus_summary' : 'celebration',
      tierOverride: tier,
      emblemSrc: banner?.src ?? logo,
      emblemAlt: banner?.alt ?? 'Rodadas Grátis',
      metaLine: spins ? `Total das Rodadas Grátis · ${spins} rodadas` : undefined,
      ctaLabel: spins ? 'Recolher' : 'Continuar',
      onClose: () => { setPrize(null); resume(); },
    }));
  };

  /** Abre uma espera manual do bónus e só continua quando o jogador confirma. */
  function waitGate(next: Gate) {
    return new Promise<void>(resolve => {
      gateResolve.current = () => {
        gateResolve.current = null;
        setGate(null);
        resolve();
      };
      setGate(next);
    });
  }
  const confirmGate = () => {
    if (!gateResolve.current) return;
    audioManager.play('click');
    gateResolve.current();
  };

  /** Apresenta uma jogada com a cadência de `motion.ts` e devolve o ganho visível acumulado. */
  async function present(step: Step, shown: number, paid: (m: number) => number) {
    const { spin } = step;
    const turboNow = speed.current;
    const pause = PAUSE[turboNow ? 'turbo' : 'normal'];
    const plan = schedule(spin, turboNow);
    setHits([]); setActiveLine(null); setWinLines([]); setLineText(''); setFresh([]);
    setHeld(step.free ? spin.held : []);
    setStops(spin.stops);
    setGrid(spin.grid);
    setReels(['spin', 'spin', 'spin', 'spin', 'spin']);
    stickySound.spin();
    let clock = 0;
    let rays = 0;
    for (const [col, p] of plan.entries()) {
      if (p.anticipation) {
        await sleep(p.start - clock); clock = p.start;
        if (!mounted.current) return shown;
        setTension(t => [...t, col]);
        stickySound.anticipation((p.time - p.start) / 1000);
      }
      await sleep(p.time - clock); clock = p.time;
      if (!mounted.current) return shown;
      setReels(r => r.map((s, i) => (i === col ? 'land' : s)));
      setTension(t => t.filter(c => c !== col));
      stickySound.reel(col);
      if (p.hasRay) stickySound.scatter(++rays);
      if (p.locks.length) {
        setFresh(f => [...f, ...p.locks]);
        setHeld(h => [...h, ...p.locks]);
        p.locks.forEach((_, i) => stickySound.sticky(col + i));
      }
    }
    // Os rolos assentam antes de qualquer destaque; um Diamante novo tem o seu momento.
    await sleep(pause.settle);
    if (!mounted.current) return shown;
    setReels(still);
    if (step.fresh.length) await sleep(pause.lock);
    return showWins(spin, shown, paid, turboNow);
  }

  async function showWins(spin: Spin, shown: number, paid: (m: number) => number, turboNow: boolean) {
    if (!spin.wins.length) return shown;
    const pause = PAUSE[turboNow ? 'turbo' : 'normal'];
    const all = [...new Set(spin.wins.flatMap(w => w.cells))];
    setHits(all);
    setWinLines(spin.wins.flatMap(w => (w.line ? [w.line] : [])));
    await sleep(pause.allWins);
    let total = shown;
    for (const [i, w] of spin.wins.entries()) {
      if (!mounted.current) return total;
      const amount = paid(w.multiplier);
      setHits(w.cells);
      setActiveLine(w.line);
      setLineText(w.line ? `Linha ${w.line} · ${formatCompactCoins(amount)}` : `${w.cells.length} Raios · ${formatCompactCoins(amount)}`);
      if (w.line) stickySound.line(i); else stickySound.scatter(w.cells.length);
      const ticks = turboNow ? 3 : 8;
      for (let k = 1; k <= ticks; k++) {
        setWon(Math.round((total + amount * k / ticks) * 100) / 100);
        stickySound.tick();
        await sleep(pause.line / ticks);
      }
      total = Math.round((total + amount) * 100) / 100;
    }
    setHits(all);
    setActiveLine(null);
    setLineText(spin.wins.length > 1 ? `${spin.wins.length} prémios · ${formatCompactCoins(paid(spin.multiplier))}` : '');
    await sleep(pause.afterWins);
    return total;
  }

  async function play() {
    if (lock.current || prize || tournament) return;
    lock.current = true;
    setAutoMenu(false);
    const s = prepareRound(round, bet, auto > 0);
    if (!s) {
      lock.current = false;
      setAuto(0);
      onOpenRefill();
      return;
    }
    session.current = s.gamble ? s : null;
    riskValue.current = Math.round(s.base * 100);
    setAuto(n => consumeAutoSpin(n));
    onBusyChange?.(true);
    setStakeBalance(balance - bet);
    setBusy(true);
    setWon(0);
    const boost = s.result.base.multiplier ? s.base / (s.result.base.multiplier * bet) : 1;
    const paid = (m: number) => Math.round(m * bet * boost * 100) / 100;
    const list = steps(s.result);
    let shown = await present(list[0], 0, paid);
    if (!mounted.current) return;

    if (s.result.series.length) {
      // Os prémios já estão creditados; daqui em diante só a apresentação espera pelo jogador.
      // Regra global: bónus em Autoplay desliga o Turbo (o jogador pode voltar a ligá-lo).
      stopTurboOnAutoBonus(auto > 0, speed.current, () => { speed.current = false; setTurbo(false); });
      setAuto(0);
      setHits(s.result.base.scatters);
      setLineText(`${s.result.base.scatters.length} Raios · ${formatCompactCoins(paid(s.result.base.multiplier))}`);
      await sleep(PAUSE[speed.current ? 'turbo' : 'normal'].scatter);
      let next = 1;
      for (const g of gates(s.result)) {
        if (!mounted.current) return;
        if (g.kind === 'start') {
          setGateAmount(paid(g.scatterWin));
          stickySound.fanfare();
          await waitGate(g);
          setHits([]);
          setFree(true);
          audioManager.switchBgmTrack('merlin-fs');
        } else if (g.kind === 'retrigger') {
          await sleep(900);
          stickySound.fanfare(true);
          await waitGate(g);
          setHeld([]);
          setFresh([]);
          setHits([]);
        } else if (g.kind === 'spin') {
          const step = list[next++];
          setFs({ current: g.current, total: g.total, series: g.series + 1 });
          setHeld(step.spin.held);
          await waitGate(g);
          shown = await present(step, shown, paid);
          // Cada rodada grátis com ganho ≥ 10× celebra com o seu brasão.
          if (mounted.current) await celebrate(paid(step.spin.multiplier));
        } else {
          setWon(s.total);
          stickySound.collect();
          // Resumo final: espera por Recolher (botão, Espaço ou Enter).
          await celebrate(s.bonus, g.spins);
          setFree(false);
          setFs(null);
          setHeld([]);
          setHits([]);
          setLineText('');
          audioManager.switchBgmTrack('merlin');
        }
      }
    } else {
      setWon(s.total);
    }

    if (s.gamble && mounted.current) {
      await celebrate(s.base);
      const cents = await new Promise<number>(resolve => setGamble({ amount: s.base, resolve }));
      s.settle(cents);
      session.current = null;
      setGamble(null);
      setWon(cents / 100);
    } else if (!s.result.series.length && mounted.current) {
      await celebrate(s.total);
    }
    if (!mounted.current) return;
    setBusy(false);
    lock.current = false;
    onBusyChange?.(false);
  }

  const spinNow = useEffectEvent(() => { void play(); });

  useEffect(() => {
    if (!auto || busy || rules || prize || tournament || overlayOpen || document.hidden) return;
    const id = window.setTimeout(spinNow, turbo ? 250 : 600);
    return () => window.clearTimeout(id);
  }, [auto, busy, rules, prize, tournament, turbo, overlayOpen]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && autoMenu) { setAutoMenu(false); return; }
      if (e.defaultPrevented || rules || prize || autoMenu || overlayOpen || gamble) return;
      if (gate && isConfirmKey(e.code)) {
        e.preventDefault();
        if (!e.repeat) confirmGate();
        return;
      }
      if (e.code !== 'Space') return;
      const onSpin = e.target instanceof Element && e.target.matches('[data-sd-spin]');
      if (e.target !== document.body && !onSpin) return;
      e.preventDefault();
      if (e.repeat || busy || tournament || auto) return;
      spinNow();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, rules, prize, tournament, auto, autoMenu, overlayOpen, gamble, gate]);

  const onRisk = useCallback((c: number) => { riskValue.current = c; }, []);
  const toggleTurbo = () => {
    audioManager.play('click');
    speed.current = !turbo;
    setTurbo(!turbo);
  };

  const displayedBalance = busy && !tournament ? stakeBalance + (gamble ? 0 : won) : balance;
  const hudBalance = formatHudAmount(displayedBalance, { compact: isCompactFooter });
  const hudWin = formatHudAmount(won, { compact: isCompactFooter });
  const diamonds = held.length === 1 ? '1 Diamante preso' : `${held.length} Diamantes presos`;
  const fsLabel = fs ? `RG ${fs.current}/${fs.total}` : '';
  const status = fs
    ? `Rodada ${fs.current}/${fs.total}${fs.series > 1 ? ` · Série ${fs.series}` : ''} · ${diamonds}`
    : lineText || '10 linhas fixas · Diamantes nos rolos 1, 3 e 5';

  const betControls = (compact: boolean) => (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Diminuir aposta" disabled={blocked || pos === 0}
        onClick={() => { audioManager.play('click'); setIndex(pos - 1); }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${compact ? 'h-6 w-6' : 'h-7 w-7'}`}>
        <Minus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <label className="sd-bet-select relative flex items-center justify-center">
        <span className={`tabular whitespace-nowrap text-center font-bold text-white ${compact ? 'min-w-[48px] text-xs' : 'min-w-[60px] text-sm'}`} title={formatCoins(bet)}>
          {formatCompactCoins(bet)}
        </span>
        <select aria-label="Aposta" value={bet} disabled={blocked}
          onChange={e => { audioManager.play('click'); setIndex(e.currentTarget.selectedIndex); }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed">
          {steps_.map(n => <option value={n} key={n}>{formatCompactCoins(n)}</option>)}
        </select>
      </label>
      <button type="button" aria-label="Aumentar aposta" disabled={blocked || pos === steps_.length - 1}
        onClick={() => { audioManager.play('click'); setIndex(pos + 1); }}
        className={`btn-ghost-dark flex items-center justify-center rounded-md disabled:opacity-35 ${compact ? 'h-6 w-6' : 'h-7 w-7'}`}>
        <Plus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>
      <MaxBetButton compact={compact} disabled={blocked || balance < steps_[0]} isAtMax={pos === max}
        onClick={() => { audioManager.play('click'); setIndex(max); }} />
    </div>
  );

  const autoButton = (align: 'left' | 'right') => (
    <div className="relative shrink-0">
      {auto > 0 ? (
        <button type="button" aria-label="Parar Auto" onClick={() => { audioManager.play('click'); setAuto(0); }}
          className="tabular flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600/90 px-3 text-xs font-semibold text-white">
          <Square className="h-3 w-3 fill-white" />
          <span>{formatAutoSpinBadge(auto)}</span>
        </button>
      ) : (
        <button type="button" aria-expanded={autoMenu} disabled={tournament || busy}
          onClick={() => { audioManager.play('click'); setAutoMenu(v => !v); }}
          className="btn-ghost-dark flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-40">
          <Repeat className="h-3.5 w-3.5" />
          <span className={align === 'right' ? 'hidden lg:inline' : ''}>Auto</span>
        </button>
      )}
      {autoMenu && (
        <div className={`glass-panel absolute bottom-12 z-30 w-44 rounded-xl p-2 ${align === 'left' ? 'left-0' : 'right-0'}`}
          role="group" aria-label="Rodadas automáticas">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">Jogadas automáticas</div>
          <p className="px-2 pb-1 text-[10px] text-[#94A3B8]">O Gamble fica desativado.</p>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            {AUTO_SPIN_OPTIONS.map(count => (
              <button key={String(count)} type="button"
                onClick={() => { audioManager.play('click'); setAutoMenu(false); setAuto(count); }}
                className={'tabular rounded-lg bg-white/[0.06] py-1.5 text-xs font-bold text-white transition hover:bg-coral hover:text-night ' + (isAutoSpinInfinite(count) ? 'col-span-2' : '')}>
                {isAutoSpinInfinite(count) ? '∞ Infinitas' : count}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const turboButton = (
    <button type="button" aria-pressed={turbo} onClick={toggleTurbo} title="Modo Turbo"
      className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-3 text-xs font-semibold transition ${turbo ? 'border-[#f5c76a]/60 bg-[#f5c76a]/15 text-[#f5c76a]' : 'btn-ghost-dark'}`}>
      <Zap className="h-3.5 w-3.5" />
      <span className={isCompactFooter ? '' : 'hidden lg:inline'}>Turbo</span>
    </button>
  );

  const spinButton = (wide: boolean) => (
    <button type="button" data-sd-spin disabled={blocked && gate?.kind !== 'spin'}
      onClick={() => (gate?.kind === 'spin' ? confirmGate() : void play())}
      className={`sd-spin flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45 ${wide ? 'min-w-0 flex-1' : 'md:h-11 md:px-6'}`}>
      <RotateCw className={`h-4 w-4 shrink-0 ${busy && !gamble && !gate ? 'animate-spin' : ''}`} />
      <span className="tabular truncate">{gate?.kind === 'spin' ? `RODAR · ${fsLabel}` : fs ? fsLabel : 'RODAR'}</span>
    </button>
  );

  return (
    <div className={'sd-slot text-white' + (free ? ' sd-free' : '')}>
      <div className="sd-bg sd-bg-base" aria-hidden />
      <div className="sd-bg sd-bg-free" aria-hidden />
      {autoMenu && <div className="fixed inset-0 z-10" onClick={() => setAutoMenu(false)} />}

      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-1.5 border-b border-[#c9a14a]/25 bg-[#1a0508]/85 px-2.5 backdrop-blur-md sm:gap-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button type="button" aria-label="Voltar ao lobby" disabled={busy || !!auto}
            onClick={() => { setAuto(0); audioManager.play('click'); onExitToLobby(); }}
            className="btn-ghost-dark flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold disabled:opacity-40 sm:px-2.5">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1 className="truncate text-xs font-bold tracking-tight text-white sm:text-sm">
            Sticky Diamonds
            <span className="ml-1.5 hidden rounded bg-[#c9a14a]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#f5d58a] ring-1 ring-[#c9a14a]/35 sm:inline-block">10 Linhas</span>
          </h1>
        </div>
        <div className="hidden items-center md:flex">
          <div className="rounded-lg border border-[#c9a14a]/20 bg-[#0f0306]/60 px-3 py-1 text-xs font-medium text-[#f1dcb0]" aria-live="polite">{status}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button type="button" aria-label="Regras" title="Tabela de pagamentos e regras" disabled={busy || !!auto}
            onClick={() => { audioManager.play('click'); setRules(true); }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40">
            <Info className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label="Histórico" title="Histórico de prémios" disabled={busy || !!auto || tournament}
            onClick={() => { audioManager.play('click'); onOpenHistory(); }}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40">
            <History className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label={muted ? 'Ativar som' : 'Desativar som'} title={muted ? 'Ativar som' : 'Silenciar'}
            onClick={() => audioManager.toggleMute()}
            className="btn-ghost-dark flex h-8 w-8 items-center justify-center rounded-lg">
            {muted ? <VolumeX className="h-3.5 w-3.5 text-[#8B95A5]" /> : <Volume2 className="h-3.5 w-3.5 text-[#f5c76a]" />}
          </button>
        </div>
      </header>

      <main className="sd-main">
        <img className="sd-logo" src={logo} alt="Sticky Diamonds" draggable={false} />
        <div className="sd-stage">
          <Board grid={grid} stops={stops} reels={reels} free={free} held={held} fresh={fresh}
            hits={hits} activeLine={activeLine} winLines={winLines} tension={tension} turbo={turbo} />
          {gate && gate.kind !== 'spin' && (
            <BonusGate gate={gate} amount={formatCompactCoins(gateAmount)} onConfirm={confirmGate} />
          )}
        </div>
        {gamble && (
          <Gamble amount={gamble.amount} turbo={turbo} onChange={onRisk}
            onDone={c => { audioManager.play('click'); gamble.resolve(c); }} />
        )}
        <div className="sd-bar" aria-live="polite">
          <span>{fs ? `Rodadas Grátis ${fs.current}/${fs.total}` : 'Aposta total'}</span>
          <b>{fs ? diamonds : formatCompactCoins(bet)}</b>
        </div>
      </main>

      <footer className="vip-hud-bar relative z-20 shrink-0 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-2.5">
        {isCompactFooter ? (
          <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-white/[0.10] bg-[#1c0a10]/72 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#a8949a]">Saldo</div>
                <button type="button" disabled={blocked} onClick={onOpenRefill} title={hudBalance.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-xs font-extrabold text-white sm:text-sm">
                  <span className="hud-money">{hudBalance.display}</span>
                </button>
              </div>
              <div className="min-w-0 text-center">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#a8949a]">{fs ? 'Ganho bónus' : 'Ganho'}</div>
                <div title={hudWin.full} className={`tabular truncate whitespace-nowrap text-xs font-black sm:text-sm ${won > 0 ? 'text-[#f5c76a]' : 'text-[#a8949a]'}`}>
                  <span className="hud-money">{hudWin.display}</span>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-[#a8949a]">Aposta</div>
                <div className="mt-0.5">{betControls(true)}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {turboButton}
              {autoButton('left')}
              {spinButton(true)}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-4">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#a8949a]">Saldo</div>
                <button type="button" disabled={blocked} onClick={onOpenRefill} title={hudBalance.full}
                  className="tabular block max-w-full truncate whitespace-nowrap text-left text-sm font-bold text-white md:text-base">
                  <span className="hud-money">{hudBalance.display}</span>
                </button>
              </div>
              <div className="h-7 w-px shrink-0 bg-white/[0.08]" />
              <div className="shrink-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#a8949a]">Aposta</div>
                <div className="mt-0.5">{betControls(isMobileLandscape)}</div>
              </div>
            </div>
            <div className="flex min-w-0 flex-col items-center text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#a8949a]">{fs ? 'Prémio bónus' : 'Último prémio'}</div>
              <div title={hudWin.full} className={`tabular max-w-full truncate whitespace-nowrap text-lg font-bold md:text-xl ${won > 0 ? 'text-[#f5c76a]' : 'text-[#a8949a]'}`}>
                <span className="hud-money">{hudWin.display}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {turboButton}
              {autoButton('right')}
              {spinButton(false)}
            </div>
          </div>
        )}
      </footer>

      {rules && (
        <dialog ref={dialog} onCancel={() => setRules(false)} onClose={() => setRules(false)} aria-label="Regras" className="sd-dialog glass-panel">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#d9b97a]">Tabela de pagamentos e regras</span>
            <button type="button" className="btn-ghost-dark flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              aria-label="Fechar" onClick={() => setRules(false)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <Rules bet={bet} />
        </dialog>
      )}

      {prize && <WinCelebrationModal gameId={game.id} turbo={turbo} playSound {...prize} />}
    </div>
  );
}
