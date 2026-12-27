import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, CircleHelp, Coins, History, Minus, Plus, RotateCw, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { resolveMaxBetIndex } from '../../core/betUtils';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { formatCoins, formatHudAmount } from '../../core/formatMoney';
import { MaxBetButton } from '../../core/MaxBetButton';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import type { SlotViewProps } from '../../core/types/game';
import { WinCelebrationModal } from '../../core/winCelebration/WinCelebrationModal';
import { resolveWinCelebrationTier } from '../../core/winCelebration/winCelebrationConfig';
import { brandSymbol } from './assets';
import { Board } from './Board';
import { BONUS_BUY_COST_MULT } from './config/mathConfig';
import { resolveRound } from './engine/FerraoForgeEngine';
import { frames, type Frame } from './motion';
import { prepareRound } from './round';
import { Rules } from './Rules';
import './forge.css';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}
const preview = resolveRound({ baseBet: 2, seed: 'ferrao-forge-preview' }).base;
const money = (n: number) => formatHudAmount(n, { compact: true }).display;

export function FerraoForgeView({ game, onExitToLobby, onOpenRefill, onOpenHistory, onBusyChange }: Props) {
  const { round, tournament, balance } = useSlotRound(game.id);
  const level = useProgressionStore(s => s.level);
  const steps = game.betSteps.filter(n => n <= maxBetForLevel(level) && n >= game.minBet && n <= game.maxBet);
  const [index, setIndex] = useState(0);
  const pos = Math.min(index, steps.length - 1);
  const bet = round.fixedBet ?? steps[pos];
  const max = resolveMaxBetIndex(steps, steps.length - 1, balance);
  const price = bet * BONUS_BUY_COST_MULT;
  const [frame, setFrame] = useState<Frame>({ spin: preview, duration: 0, turbo: false, phase: 'rest', amount: 0 });
  const [won, setWon] = useState(0);
  const [stakeBalance, setStakeBalance] = useState(balance);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'rules' | 'buy' | null>(null);
  const [prize, setPrize] = useState<{ amount: number; spins: number; cap: boolean } | null>(null);
  const speed = useRef(false);
  const lock = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const blocked = busy || !!auto || !!prize || tournament;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const unsubscribe = audioManager.subscribe(s => setMuted(s.muted));
    return () => {
      unsubscribe();
      window.clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);

  async function play(buy = false) {
    if (lock.current || prize || (tournament && !round.recovery)) return;
    lock.current = true;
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
    if (bonus || result.maxWinReached) setAuto(0);
    else setAuto(n => Math.max(0, n - 1));
    let previous = 0;
    let left = 0;
    for (const spin of [result.base, ...(bonus?.spins ?? [])]) {
      if (spin.mode === 'free_spins') setRemaining(left--);
      for (const next of frames(spin, speed.current, previous)) {
        const amount = paid(next.amount);
        flushSync(() => {
          setFrame(next);
          setWon(amount);
          round.report(amount);
        });
        switch (next.phase) {
          case 'drop': audioManager.play('spin_start'); break;
          case 'win': audioManager.playCascade(next.step!.tumbleIndex); break;
          case 'burst': audioManager.play('bomb_explode'); break;
          case 'fall': audioManager.playDrop(); break;
          case 'scatter':
            left += spin.scatter.freeSpinsAwarded;
            audioManager.play('free_spins_trigger');
            break;
          case 'rest': break;
        }
        if (next.duration) await new Promise<void>(resolve => {
          timer.current = window.setTimeout(resolve, next.duration);
        });
      }
      previous += spin.totalWin;
    }
    setWon(total);
    setRemaining(null);
    setBusy(false);
    lock.current = false;
    if (tournament) round.finish(bet);
    else if (bonus || result.maxWinReached || resolveWinCelebrationTier(total / bet) !== 'summary') {
      setPrize({ amount: total, spins: bonus?.spinsPlayed ?? 0, cap: result.maxWinReached });
    } else onBusyChange?.(false);
  }

  useResumeRound(true, round, play);
  const spin = useEffectEvent(() => { void play(); });
  useEffect(() => {
    if (!auto || busy || modal || prize || tournament) return;
    const id = window.setTimeout(spin, turbo ? 220 : 650);
    return () => window.clearTimeout(id);
  }, [auto, busy, modal, prize, tournament, turbo]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.target instanceof HTMLButtonElement) return;
      if (busy || modal || prize || tournament || auto) return;
      e.preventDefault();
      spin();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, modal, prize, tournament, auto]);

  const displayedBalance = busy && !tournament ? stakeBalance + won : balance;
  const showing = frame.phase === 'win' || frame.phase === 'burst';
  const lines = showing ? frame.step?.lineWins.length : 0;
  const free = remaining !== null;
  return <div className={'ff-slot' + (free ? ' ff-free' : '')}>
    <header>
      <button aria-label="Voltar ao lobby" onClick={onExitToLobby}><ArrowLeft /></button>
      <h1>Ferrão <strong>Forge</strong></h1>
      <button aria-label="Regras" disabled={busy || !!auto} onClick={() => setModal('rules')}><CircleHelp /></button>
      <button aria-label="Histórico" disabled={busy || !!auto} onClick={onOpenHistory}><History /></button>
      <button aria-label={muted ? 'Ativar som' : 'Desativar som'} onClick={() => audioManager.toggleMute()}>
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
    </header>
    <main>
      <div className="ff-cabinet">
        <div className="ff-crown"><img src={brandSymbol} alt=""/>Ferrão <strong>Forge</strong></div>
        <div className="ff-bezel">
          <Board frame={frame} />
          {frame.phase === 'scatter' && frame.spin.scatter.freeSpinsAwarded > 0 &&
            <div className="ff-banner">{free ? '+' : ''}{frame.spin.scatter.freeSpinsAwarded} jogadas grátis</div>}
        </div>
        <div className="ff-readout" aria-live="polite">
          <span>{free ? remaining + ' grátis' : '20 linhas'}</span>
          <b>{lines ? lines + (lines === 1 ? ' linha' : ' linhas') + ' · +' + money(frame.step!.stepWin)
            : free ? 'Hot Spots acumulados' : 'Ferrão Soluções'}</b>
          <span>{free ? 'NEXO' : 'Máx. 5 000×'}</span>
        </div>
      </div>
    </main>
    <footer>
      <div className="ff-funds" title={formatCoins(displayedBalance)}><small>Saldo</small>{money(displayedBalance)}</div>
      <div className="ff-bet">
        <button aria-label="Diminuir aposta" disabled={blocked || pos === 0} onClick={() => setIndex(pos-1)}><Minus /></button>
        <label><small>Aposta</small><span>{money(bet)}</span>
          <select aria-label="Aposta" value={bet} disabled={blocked} onChange={e => setIndex(e.currentTarget.selectedIndex)}>
            {steps.map(n => <option value={n} key={n}>{formatCoins(n)}</option>)}
          </select>
        </label>
        <button aria-label="Aumentar aposta" disabled={blocked || pos === steps.length-1} onClick={() => setIndex(pos+1)}><Plus /></button>
        <MaxBetButton compact disabled={blocked || balance < steps[0]} isAtMax={pos === max} onClick={() => setIndex(max)} />
      </div>
      <div className="ff-paid" title={formatCoins(won)}><small>Ganho</small>{money(won)}</div>
      <button className="ff-shop" disabled={blocked} onClick={() => setModal('buy')}><Coins /> Bónus</button>
      <button aria-pressed={turbo} onClick={() => { speed.current = !turbo; setTurbo(!turbo); }}><Zap />Turbo</button>
      <button disabled={tournament || free || (busy && !auto)} onClick={() => setAuto(auto ? 0 : 10)}>
        {auto ? 'Parar ' + auto : 'Auto ×10'}
      </button>
      <button className="ff-go" disabled={blocked} onClick={() => void play()}><RotateCw />{free ? remaining + ' JG' : busy ? 'A jogar' : 'Jogar'}</button>
    </footer>
    {modal && <dialog ref={dialog} onCancel={() => setModal(null)} aria-label={modal === 'rules' ? 'Regras' : 'Comprar bónus'}>
      <button className="ff-close" aria-label="Fechar" onClick={() => setModal(null)}><X /></button>
      {modal === 'rules' ? <Rules /> : <>
        <h2>Comprar bónus</h2>
        <p>10, 15 ou 20 jogadas grátis com Hot Spots acumulados.</p>
        <p>Aposta de {formatCoins(bet)} × {BONUS_BUY_COST_MULT}</p>
        <button className="ff-go" disabled={price > balance} onClick={() => void play(true)}>Comprar por {formatCoins(price)}</button>
        {price > balance && <p>Saldo insuficiente. Reduz a aposta.</p>}
      </>}
    </dialog>}
    {prize && <WinCelebrationModal gameId={game.id} amount={prize.amount} multiplier={prize.amount / bet}
      isMaxWin={prize.cap} turbo={turbo} playSound emblemSrc={brandSymbol}
      kind={prize.spins || prize.cap ? 'bonus_summary' : 'celebration'}
      titleOverride={prize.spins && !prize.cap ? 'Total da ronda' : undefined}
      metaLine={prize.spins ? prize.spins + ' jogadas grátis' : undefined}
      onClose={() => { setPrize(null); onBusyChange?.(false); }} />}
  </div>;
}
