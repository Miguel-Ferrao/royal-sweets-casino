import { Lock, Minus, Plus, X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react';
import { CoinAmount, Missions, SpinControls, TopBar, WinAmount } from './Controls';
import { pace, reelStops } from './motion';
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
  const [auto, setAuto] = useState(0);
  const [autoMenu, setAutoMenu] = useState(false);
  const [timing, setTiming] = useState(() => pace(false));
  const [stops, setStops] = useState<ReturnType<typeof reelStops>>([]);
  const [stopped, setStopped] = useState(0);
  const turboRef = useRef(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'shop' | 'info' | 'summary' | 'bet' | 'missions' | null>(null);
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

  const locked = busy || auto > 0 || !!round.recovery;
  const anticipating = phase === 'rolling' && stops[stopped - 1]?.scatters >= 2;
  const free = busy && summary?.bonus && (summary.played > 0 || intro);
  const startWin = phase === 'won' && result ? won - result.totalWin : won;

  useEffect(() => onBusyChange?.(locked || modal === 'summary'), [locked, modal, onBusyChange]);
  useEffect(() => {
    if (!modal && !autoMenu) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModal(null);
        setAutoMenu(false);
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [modal, autoMenu]);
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
    const timer = window.setInterval(
      () => setLine((i) => (i + 1) % result.lines.length),
      timing.win
    );
    return () => window.clearInterval(timer);
  }, [result, phase, timing]);

  async function play(mode: Mode = feature, voucher = false) {
    if (lock.current || !ready || (round.recovery && mode !== 'base')) return;
    lock.current = true;
    try {
      if (!placeBet(round, mode, bet, voucher)) {
        setModal(null);
        setAuto(0);
        setMessage(voucher ? 'Voucher indisponível' : 'Saldo insuficiente');
        if (!voucher && !tournament) onOpenRefill();
        return;
      }
      setBusy(true);
      setAutoMenu(false);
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
        // Freeze the speed for this board so toggling Turbo never cuts off a reveal.
        const speed = pace(turboRef.current);
        const schedule = reelStops(board.grid, speed);
        setTiming(speed);
        setStops(schedule);
        setStopped(0);
        const status = prior?.bonus
          ? names[prior.bonus] + ' · ' + prior.remaining + ' FS'
          : names[mode];
        setMessage(status);
        setLine(0);
        setResult(board);
        setPhase('rolling');
        audioManager.play('spin_start');
        const start = performance.now();
        for (const [reel, stop] of schedule.entries()) {
          await wait(Math.max(0, start + stop.at - performance.now()));
          if (!mounted.current) return;
          setStopped(reel + 1);
          if (stop.scatter) {
            audioManager.play('scatter_land');
            if (stop.scatters === 2 && reel < 4) audioManager.play('anticipation');
          } else audioManager.playDrop(reel);
        }
        setPhase('landed');
        setActive(next.active);
        if (next.bonus) setAuto(0);
        if (cats.length) {
          await wait(speed.impact);
          if (!mounted.current) return;
          setPhase('expand');
          audioManager.play('spot_mark');
          await wait(speed.grow);
          if (!mounted.current) return;
          if (cats.some((c) => c.multiplier > 1)) {
            audioManager.play('spot_charge');
            await wait(speed.reveal);
          }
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
          await wait(speed.win);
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
          await wait(speed.bonus);
          setIntro(false);
        } else if (next.remaining) await wait(speed.nextFree);
        if (!mounted.current) return;
      }
      if (tournament) round.finish(bet);
      if (auto) setAuto((n) => Math.max(0, n - 1));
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
  // Only one pending start. Cancelling Auto leaves the already paid spin to finish.
  const runAuto = useEffectEvent(() => {
    if (!auto || busy || modal || !ready || round.recovery || document.hidden) return;
    void play();
  });
  useEffect(() => {
    if (!auto) return;
    const stopWhenHidden = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    const timer =
      !busy && !modal && ready ? window.setTimeout(runAuto, pace(turbo).nextAuto) : undefined;
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', stopWhenHidden);
    };
  }, [auto, busy, modal, ready, turbo]);

  const adjust = (delta: number) => {
    setIndex(Math.min(steps.length - 1, Math.max(0, current + delta)));
    setMessage('');
  };

  const featured = feature !== 'base';
  const buttons = (
    <div className="rc-bet">
      <button
        className="btn-ghost-dark"
        aria-label="Diminuir aposta"
        disabled={locked || tournament || current === 0}
        onClick={() => adjust(-1)}
      >
        <Minus />
      </button>
      <button
        className="rc-value tabular"
        aria-label="Selecionar aposta"
        title={formatCoins(modal === 'shop' ? bet : stake)}
        disabled={locked || tournament}
        onClick={() => setModal('bet')}
      >
        {compact(modal === 'shop' ? bet : stake)}
      </button>
      <button
        className="btn-ghost-dark"
        aria-label="Aumentar aposta"
        disabled={locked || tournament || current === steps.length - 1}
        onClick={() => adjust(1)}
      >
        {tier && current === steps.length - 1 ? <Lock className="text-[#E5B84B]" /> : <Plus />}
      </button>
    </div>
  );
  const amount = busy ? shownBalance : balance;
  const status = anticipating
    ? stops[stopped - 1].scatters + ' FS • A aguardar'
    : message ||
      (hit
        ? 'Linha ' +
          (hit.line + 1) +
          ' · ' +
          hit.count +
          ' iguais' +
          (hit.multiplier > 1 ? ' · ' + hit.multiplier + '×' : '')
        : '19 linhas fixas');
  return (
    <div
      className="rc bg-night text-white"
      style={
        {
          '--cycle': timing.cycle + 'ms',
          '--landing': timing.landing + 'ms',
          '--grow': timing.grow + 'ms',
        } as CSSProperties
      }
    >
      {autoMenu && <div className="absolute inset-0 z-10" onClick={() => setAutoMenu(false)} />}
      <header
        inert={!!modal}
        className="flex items-center justify-between gap-1.5 border-b border-[#E5B84B]/18 bg-night px-2.5 backdrop-blur-md sm:gap-2 sm:px-5"
      >
        <TopBar
          disabled={locked}
          tournament={tournament}
          ready={ready}
          muted={muted}
          anticipating={anticipating}
          notice={anticipating ? status : free ? message : ''}
          onExit={onExitToLobby}
          onShop={() => setModal('shop')}
          onInfo={() => setModal('info')}
          onHistory={onOpenHistory}
          onMissions={() => setModal('missions')}
        />
      </header>
      <main>
        <img
          className="rc-alley absolute inset-0 h-full w-full object-cover object-center"
          alt=""
          src={path + 'bg.jpeg'}
        />
        <img className="rc-panorama" alt="" src={path + 'bg.jpeg'} />
        <Board
          result={result}
          phase={phase}
          active={active}
          line={line}
          stops={stops}
          stopped={stopped}
        />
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
      <footer inert={!!modal} className="vip-hud-bar relative z-20">
        {featured && (
          <button
            className="rc-feature btn-ghost-dark"
            disabled={locked}
            onClick={() => {
              setFeature('base');
              setMessage('');
            }}
          >
            {names[feature]} · {compact(stake)} por rodada <X /> Desativar
          </button>
        )}
        <div className="rc-console mx-auto max-w-6xl">
          <div className="rc-readouts">
            <div className="rc-balance">
              <small>Saldo</small>
              <button
                className="tabular font-bold"
                title={formatCoins(amount)}
                disabled={locked || tournament}
                onClick={onOpenRefill}
              >
                <CoinAmount value={amount} />
              </button>
            </div>
            <div className="rc-stake">
              <small>Aposta{featured ? ' (' + COST[feature] + '×)' : ''}</small>
              {buttons}
            </div>
            <div className="rc-win">
              <small role="status" className={anticipating ? 'text-anticipation' : ''}>
                {status}
              </small>
              <div className="flex flex-wrap items-baseline justify-center gap-x-1.5">
                <small>Ganho</small>
                <WinAmount
                  key={startWin + '-' + won}
                  from={startWin}
                  to={won}
                  duration={timing.count}
                />
              </div>
            </div>
          </div>
          <SpinControls
            ready={ready && !round.recovery}
            busy={busy}
            remaining={free ? summary?.remaining : undefined}
            turbo={turbo}
            toggleTurbo={() => {
              turboRef.current = !turboRef.current;
              setTurbo(turboRef.current);
              audioManager.play('click');
            }}
            auto={auto}
            setAuto={(n) => {
              setAutoMenu(false);
              setAuto(n);
            }}
            menu={autoMenu}
            toggleMenu={() => setAutoMenu(!autoMenu)}
            spin={() => void play()}
          />
        </div>
      </footer>
      {modal === 'missions' && (
        <div className="rc-overlay" onClick={() => setModal(null)}>
          <Missions tournament={tournament} close={() => setModal(null)} />
        </div>
      )}
      {modal && modal !== 'missions' && (
        <div className="rc-overlay" onClick={() => setModal(null)}>
          <section
            className="glass-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rc-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="rc-close btn-ghost-dark"
              aria-label="Fechar"
              onClick={() => setModal(null)}
            >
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
                <div className="mb-2 flex items-center justify-center gap-3 text-xs font-semibold">
                  Aposta base {buttons}
                </div>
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
                  className="rc-confirm btn-primary-emerald"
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
                  <button
                    className="rc-voucher btn-vip-gold"
                    onClick={() => void play(selection, true)}
                  >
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
                <button className="rc-confirm btn-primary-emerald" onClick={() => setModal(null)}>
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
