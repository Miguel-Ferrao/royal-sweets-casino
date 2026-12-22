import {
  ArrowLeft,
  Coins,
  Gift,
  History,
  Info,
  Minus,
  Plus,
  RotateCw,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel, nextBetTierInfo } from '../../core/progression/vipConfig';
import {
  formatCoins,
  formatCompactCoins as compact,
  type SlotViewProps,
} from '../../core/types/game';
import { Board, type Phase } from './Board';
import { images, path, stretched } from './assets';
import { Rules } from './Rules';
import type { RipSpin } from './engine';
import { CAP, CAT, COST, FS, type Mode } from './math';
import { names, placeBet, resolveRound } from './round';
import './rip-city.css';

interface Props extends SlotViewProps {
  onOpenRefill: () => void;
  onOpenHistory: () => void;
  onBusyChange?: (busy: boolean) => void;
}
const deals = [
  ['hunt', FS, '5× mais hipóteses de bónus'],
  ['two', CAT, 'Pelo menos 2 Wild Cats'],
  ['three', CAT, 'Pelo menos 3 Wild Cats'],
  ['ross', FS, '10 Free Spins com mais Wilds'],
  ['maxx', CAT, '10 Free Spins com rolos ativados'],
] as const;
const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

export function RipCityView({
  game,
  onExitToLobby,
  onOpenHistory,
  onOpenRefill,
  onBusyChange,
}: Props) {
  const { round, balance, tournament } = useSlotRound(game.id);
  const level = useProgressionStore((s) => s.level);
  const vouchers = useProgressionStore((s) => s.bonusVouchers);
  const supers = useProgressionStore((s) => s.superVouchers);
  const [index, setIndex] = useState(3);
  const steps = game.betSteps.filter((n) => n <= maxBetForLevel(level));
  const current = Math.min(steps.length - 1, index);
  const bet = round.fixedBet ?? steps[current];
  const tier = nextBetTierInfo(level);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'shop' | 'info' | 'summary' | 'bet' | null>(null);
  const [selection, setSelection] = useState<Mode>('hunt');
  const [feature, setFeature] = useState<Mode>('base');
  const [busy, setBusy] = useState(false);
  const [intro, setIntro] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<RipSpin>();
  const [phase, setPhase] = useState<Phase>('won');
  const [line, setLine] = useState(0);
  const [active, setActive] = useState(0);
  const [shownBalance, setShownBalance] = useState(balance);
  const [won, setWon] = useState(0);
  const [loaded, setLoaded] = useState<'loading' | 'ready' | 'failed'>('loading');
  const mounted = useRef(false);
  const lock = useRef(false);
  const ready = loaded === 'ready';
  const buy = selection === 'ross' || selection === 'maxx';
  const inventory = selection === 'maxx' ? supers : vouchers;
  const stake = COST[feature] * bet;
  const summary = result?.next;
  const hit = phase === 'won' && result?.lines[line];

  useEffect(() => onBusyChange?.(busy || modal === 'summary'), [busy, modal, onBusyChange]);
  useEffect(() => {
    if (!modal) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModal(null);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [modal]);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = audioManager.subscribe((settings) => setMuted(settings.muted));
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (loaded !== 'loading') return;
    let disposed = false;
    const assets = [...images, stretched, path + 'bg.jpeg'].map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode();
    });
    Promise.all(assets)
      .then(() => {
        if (!disposed) setLoaded('ready');
      })
      .catch(() => {
        if (!disposed) setLoaded('failed');
      });
    return () => {
      disposed = true;
    };
  }, [loaded]);

  useEffect(() => {
    if (phase !== 'won' || !result || result.lines.length < 2) return;
    const timer = window.setInterval(() => setLine((i) => (i + 1) % result.lines.length), 850);
    return () => window.clearInterval(timer);
  }, [result, phase]);

  async function play(mode: Mode = feature, voucher = false) {
    if (lock.current || !ready || (round.recovery && mode !== 'base')) return;
    lock.current = true;
    try {
      if (!placeBet(round, mode, bet, voucher)) {
        setModal(null);
        setMessage(voucher ? 'Voucher indisponível' : 'Saldo insuficiente');
        if (!voucher && !tournament) onOpenRefill();
        return;
      }
      setBusy(true);
      setModal(null);
      setActive(0);
      setWon(0);
      const afterBet = balance - (voucher ? 0 : COST[mode] * bet);
      setShownBalance(afterBet);
      const stream = resolveRound(round, mode, bet);
      const boards = tournament ? stream : Array.from(stream);
      if (!tournament) round.finish(bet);
      let final: RipSpin | undefined;
      for (const board of boards) {
        const prior = final?.next;
        final = board;
        const { next, newExpandingWilds: cats, totalWin } = board;
        const status = prior?.bonus
          ? names[prior.bonus] + ' · ' + prior.remaining + ' FS'
          : names[mode];
        setMessage(status);
        setLine(0);
        setResult(board);
        setPhase('rolling');
        audioManager.play('spin_start');
        await wait(turbo ? 205 : 770);
        if (!mounted.current) return;
        setPhase('landed');
        setActive(next.active);
        audioManager.play(board.scatters >= 3 ? 'scatter_land' : 'drop');
        if (cats.length) {
          await wait(turbo ? 55 : 250);
          setPhase('expand');
          audioManager.play(cats.some((c) => c.multiplier > 1) ? 'spot_charge' : 'spot_mark');
          await wait(turbo ? 150 : 430);
        }
        if (!mounted.current) return;
        setPhase('won');
        setWon(next.paid);
        setShownBalance(afterBet + next.paid);
        setMessage(prior?.bonus ? names[prior.bonus] + ' · ' + next.remaining + ' FS' : '');
        if (totalWin > 0) {
          if (totalWin >= bet * 20)
            audioManager.playWinFanfare(totalWin >= bet * 100 ? 'mega' : 'big');
          else audioManager.play('coin_tick');
          await wait(turbo ? 170 : 920);
        }
        if (!mounted.current) return;
        if (next.remaining && board.scatters >= 3 && next.bonus) {
          const upgrade = prior?.bonus && prior.bonus !== next.bonus;
          if (!prior?.bonus) audioManager.switchBgmTrack('le-bandit-fs');
          audioManager.play('free_spins_trigger');
          setIntro(true);
          setMessage(
            (upgrade ? 'Upgrade · ' : '') +
              names[next.bonus] +
              (prior?.bonus === next.bonus ? ' · +4 FS' : ' · ' + next.remaining + ' Free Spins')
          );
          await wait(turbo ? 760 : 2000);
          setIntro(false);
        } else if (next.remaining) await wait(turbo ? 55 : 340);
        if (!mounted.current) return;
      }
      if (tournament) round.finish(bet);
      if (final?.next.bonus) {
        audioManager.switchBgmTrack('le-bandit');
        setModal('summary');
        setActive(0);
        setMessage('');
      } else if (final?.next.paid === CAP * bet) setMessage('Prémio máximo!');
    } finally {
      lock.current = false;
      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  useResumeRound(ready, round, () => play('base'));
  const adjust = (delta: number) => {
    setIndex(Math.min(steps.length - 1, Math.max(0, current + delta)));
    setMessage('');
  };

  const buttons = (
    <>
      <button
        aria-label="Diminuir aposta"
        disabled={busy || tournament || current === 0}
        onClick={() => adjust(-1)}
      >
        <Minus />
      </button>
      <button className="rc-value" disabled={busy || tournament} onClick={() => setModal('bet')}>
        <small>Aposta</small>
        {compact(bet)}
      </button>
      <button
        aria-label="Aumentar aposta"
        disabled={busy || tournament || current === steps.length - 1}
        onClick={() => adjust(1)}
      >
        <Plus />
      </button>
    </>
  );
  return (
    <div className={'rc' + (turbo ? ' rc-fast' : '')}>
      <header inert={!!modal}>
        <div>
          <button aria-label="Voltar ao lobby" disabled={busy} onClick={onExitToLobby}>
            <ArrowLeft />
          </button>
          <button aria-label="Regras" onClick={() => setModal('info')} disabled={busy}>
            <Info />
          </button>
          <button aria-label="Som" aria-pressed={!muted} onClick={() => audioManager.toggleMute()}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
        </div>
        <div className="rc-account">
          <Coins />
          <span title={formatCoins(busy ? shownBalance : balance)}>
            {compact(busy ? shownBalance : balance)}
          </span>
          {!tournament && (
            <>
              <button aria-label="Recarga" disabled={busy} onClick={onOpenRefill}>
                <Plus />
              </button>
              <button aria-label="Histórico" disabled={busy} onClick={onOpenHistory}>
                <History />
              </button>
            </>
          )}
        </div>
      </header>
      <main>
        <img className="rc-alley" alt="" src={path + 'bg.jpeg'} />
        <h1>
          RIP <em>CITY</em>
        </h1>
        <Board result={result} phase={phase} active={active} line={line} />
        {loaded !== 'ready' && (
          <div className="rc-notice">
            {loaded === 'failed' ? (
              <button onClick={() => setLoaded('loading')}>Tentar carregar de novo</button>
            ) : (
              'A preparar RIP City…'
            )}
          </div>
        )}
        {!!intro && <div className="rc-notice">{message}</div>}
      </main>
      <div className="rc-message" role="status">
        {intro
          ? 'FS · ' + result?.scatters
          : message ||
            (feature !== 'base'
              ? names[feature] + ' · ' + compact(stake) + ' por rodada'
              : hit
                ? 'Linha ' +
                  (hit.line + 1) +
                  ' · ' +
                  hit.count +
                  ' iguais' +
                  (hit.multiplier > 1 ? ' · ' + hit.multiplier + '×' : '')
                : '19 linhas • Prémio máximo 12 500×')}
        {busy && phase === 'won' && !!result?.totalWin && !intro && (
          <b> +{compact(result.totalWin)}</b>
        )}
      </div>
      <footer inert={!!modal}>
        <button
          className="rc-shop"
          disabled={!ready || busy || tournament}
          onClick={() => {
            if (feature !== 'base') {
              setFeature('base');
              setMessage('');
            } else setModal('shop');
          }}
        >
          {feature === 'base' ? <Gift /> : <X />}
          {feature === 'base' ? 'Bónus' : 'Parar'}
        </button>
        <div className="rc-bet">{buttons}</div>
        <button
          aria-label="Rodar"
          className="rc-spin"
          disabled={busy || !ready || !!round.recovery}
          onClick={() => void play()}
        >
          <RotateCw />
        </button>
        <div className="rc-win" title={formatCoins(won)}>
          <small>Ganho</small>
          {compact(won)}
        </div>
        <button
          className="rc-turbo"
          aria-pressed={turbo}
          disabled={busy}
          onClick={() => setTurbo(!turbo)}
        >
          <Zap />
          Turbo
        </button>
      </footer>
      {modal && (
        <div className="rc-overlay" onClick={() => setModal(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="rc-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button className="rc-close" aria-label="Fechar" onClick={() => setModal(null)}>
              <X />
            </button>
            <h2 id="rc-title">
              {modal === 'info'
                ? 'Como jogar'
                : modal === 'bet'
                  ? 'Aposta base'
                  : modal === 'summary' && summary?.bonus
                    ? names[summary.bonus]
                    : 'FeatureSpins™ & Bónus'}
            </h2>
            {modal === 'info' && <Rules />}
            {modal === 'bet' && (
              <>
                <div className="rc-steps">
                  {steps.map((n, i) => (
                    <button
                      key={n}
                      aria-pressed={bet === n}
                      onClick={() => {
                        setIndex(i);
                        setModal(null);
                      }}
                    >
                      {compact(n)}
                    </button>
                  ))}
                </div>
                {tier && (
                  <p>
                    Nível {tier.unlockLevel} · Apostas até {compact(tier.maxBet)}
                  </p>
                )}
              </>
            )}
            {modal === 'shop' && (
              <>
                <div className="rc-bet">{buttons}</div>
                {deals.map(([key, icon, description]) => (
                  <button
                    key={key}
                    className="rc-deal"
                    aria-pressed={selection === key}
                    onClick={() => setSelection(key)}
                  >
                    <img alt="" src={images[icon]} />
                    <span>
                      {names[key]} · {COST[key]}×<small>{description}</small>
                    </span>
                    <b>{compact(bet * COST[key])}</b>
                  </button>
                ))}
                <button
                  className="rc-confirm"
                  onClick={() => {
                    if (buy) void play(selection);
                    else {
                      setFeature(selection);
                      setModal(null);
                      setMessage('');
                    }
                  }}
                >
                  {buy
                    ? 'Comprar · ' + formatCoins(bet * COST[selection])
                    : 'Ativar · ' + compact(bet * COST[selection]) + ' por rodada'}
                </button>
                {buy && inventory > 0 && (
                  <button className="rc-voucher" onClick={() => void play(selection, true)}>
                    Usar Voucher {selection === 'maxx' ? 'Super ' : ''}(Grátis) · {inventory}
                  </button>
                )}
              </>
            )}
            {modal === 'summary' && summary && (
              <>
                <p>
                  {summary.played} Free Spins ·{' '}
                  {summary.paid === CAP * bet ? 'Prémio máximo' : 'Total da ronda'}
                </p>
                <strong className="rc-total">{formatCoins(summary.paid)}</strong>
                <button className="rc-confirm" onClick={() => setModal(null)}>
                  Continuar
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
