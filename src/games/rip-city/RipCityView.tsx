import { formatCount } from '../../core/formatMoney';
import { stopTurboOnAutoBonus } from '../../core/autoTurbo';
import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react';
import { CoinAmount, Missions, SpinControls, TopBar, WinAmount } from './Controls';
import { flushSync } from 'react-dom';
import { showMaxWin, showPrize } from '../../core/PrizeDialog';
import { pace, reelStops, visibleCats, winTitle } from './motion';
import { audioManager } from '../../core/audio/audioManager';
import { consumeAutoSpin } from '../../core/autoSpin';
import { BetValueInput } from '../../core/BetValueInput';
import { useBetLadder } from '../../core/useBetLadder';
import { useResumeRound, useSlotRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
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
import { roundCoinAmount } from '../../core/roundCoins.ts';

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
  const vouchers = useProgressionStore((s) => s.bonusVouchers);
  const supers = useProgressionStore((s) => s.superVouchers);
  const [index, setIndex] = useState(3);
  const [auto, setAuto] = useState(0);
  const [busy, setBusy] = useState(false);
  const ladder = useBetLadder(game, { round, betIndex: index, setBetIndex: setIndex, idle: !busy && auto <= 0 && !round.recovery });
  const steps = ladder.steps;
  const current = Math.min(steps.length - 1, index);
  const bet = round.fixedBet ?? steps[current];
  const [turbo, setTurbo] = useState(false);
  const [autoMenu, setAutoMenu] = useState(false);
  const [timing, setTiming] = useState(() => pace(false));
  const [stops, setStops] = useState<ReturnType<typeof reelStops>>([]);
  const [stopped, setStopped] = useState(0);
  const turboRef = useRef(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [modal, setModal] = useState<'shop' | 'info' | 'bet' | 'missions' | null>(null);
  const [selection, setSelection] = useState<Mode>('hunt');
  const [feature, setFeature] = useState<Mode>('base');
  const [cats, setCats] = useState<RipSpin['newExpandingWilds']>([]);
  const [entryWin, setEntryWin] = useState<number>();
  const nextAuto = useRef(0);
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
  const free = busy && entryWin !== undefined;
  const startWin = phase === 'won' && result ? won - result.totalWin : won;

  useEffect(() => onBusyChange?.(locked), [locked, modal, onBusyChange]);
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
      // Preserve immediate settlement for ordinary paid spins. Hold the last
      // generator step (completion event) for a capped bonus until confirmation.
      const prepared: RipSpin[] = [];
      if (!tournament) {
        for (let step = stream.next(); !step.done; step = stream.next()) {
          prepared.push(step.value);
          if (step.value.next.paid >= CAP * bet) break;
        }
        if (prepared.at(-1)?.next.paid !== CAP * bet) round.finish(bet);
      }
      const boards = tournament ? stream : prepared;
      let entry = 0;
      setEntryWin(undefined);
      let final: RipSpin | undefined;
      for (const board of boards) {
        const prior = final?.next;
        final = board;
        const { next, totalWin } = board;
        if (!prior) entry = totalWin;
        const capped = next.paid >= CAP * bet;
        const expansions = visibleCats(board);
        // Freeze the speed for this board so toggling Turbo never cuts off a reveal.
        const speed = pace(turboRef.current);
        const schedule = reelStops(board.grid, speed);
        flushSync(() => {
          setCats([]);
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
        });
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
        if (next.bonus) stopTurboOnAutoBonus(auto > 0, turboRef.current, () => { turboRef.current = false; setTurbo(false); });
        if (next.bonus || capped) setAuto(0);
        await wait(speed.impact);
        if (!mounted.current) return;
        for (const cat of expansions) {
          flushSync(() => {
            setPhase('expand');
            setCats((shown) => [...shown, cat]);
          });
          audioManager.play('spot_mark');
          await wait(speed.grow);
          if (!mounted.current) return;
          if (cat.multiplier > 1) {
            audioManager.play('spot_charge');
            await wait(speed.reveal);
            if (!mounted.current) return;
          }
        }
        flushSync(() => {
          setPhase('won');
          round.report(next.paid);
          setWon(next.paid);
          setShownBalance(afterBet + next.paid);
          setMessage(
            prior?.bonus ? names[next.bonus ?? prior.bonus] + ' · ' + next.remaining + ' FS' : ''
          );
        });
        const title = winTitle(totalWin / bet);
        if (title && !capped) audioManager.playWinFanfare(totalWin >= 35 * bet ? 'mega' : 'big');
        else if (totalWin > 0) audioManager.play('coin_tick');
        if (capped) {
          await wait(speed.count);
          if (!mounted.current) return;
          await showMaxWin(game.title, CAP, next.paid, !!prior?.bonus, speed.celebration);
        } else if (title) {
          await showPrize({
            title,
            label: game.title + ' · ' + formatCount(totalWin / bet) + '×',
            amount: totalWin,
            message: prior?.bonus
              ? 'Total do bónus · ' + compact(next.paid - entry)
              : undefined,
            duration: speed.celebration,
            hold: speed.win,
          });
        } else if (totalWin > 0) await wait(speed.win);
        if (!mounted.current) return;
        if (next.remaining && board.scatters >= 3 && next.bonus) {
          const upgrade = prior?.bonus && prior.bonus !== next.bonus;
          if (!prior?.bonus) audioManager.switchBgmTrack('le-bandit-fs');
          audioManager.play('free_spins_trigger');
          setEntryWin(entry);
          setIntro(true);
          setMessage(
            (upgrade ? 'Upgrade · Ro$$ Bonus → ' : '') +
              names[next.bonus] +
              (prior?.bonus === next.bonus ? ' · +4 FS' : ' · ' + next.remaining + ' Free Spins')
          );
          await wait(speed.bonus);
          setIntro(false);
          setMessage(names[next.bonus] + ' · ' + next.remaining + ' FS');
        }
        const pause = totalWin > 0 ? speed.afterWin : speed.afterLoss;
        if (next.remaining) await wait(pause);
        else nextAuto.current = pause;
        if (!mounted.current) return;
      }
      const maxWin = final?.next.paid === CAP * bet;
      if (!tournament && maxWin) stream.next();
      if (tournament || maxWin) round.finish(bet);
      if (auto) setAuto((n) => consumeAutoSpin(n));
      if (final?.next.bonus) {
        audioManager.switchBgmTrack('le-bandit');
        if (!maxWin && !round.battleOption) {
          const amount = roundCoinAmount((final.next.paid - entry));
          await showPrize({
            title: 'GANHO TOTAL',
            label: names[final.next.bonus] + ' · ' + final.next.played + ' Free Spins',
            amount,
            message: formatCount(amount / bet) + '× a aposta',
            duration: pace(turboRef.current).celebration,
          });
        }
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
      !busy && !modal && ready ? window.setTimeout(runAuto, nextAuto.current) : undefined;
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', stopWhenHidden);
    };
  }, [auto, busy, modal, ready]);

  const adjust = (delta: number) => {
    setIndex(Math.min(Math.max(ladder.limitIndex(stakeMult), delta < 0 ? current : 0), Math.max(0, current + delta)));
    setMessage('');
  };

  const featured = feature !== 'base';
  const stakeMult = modal === 'shop' ? COST[selection] : COST[feature];
  const maxAffordableIndex = ladder.limitIndex(stakeMult);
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
        title={formatCoins(round.fixedBet ?? ladder.cost(modal === 'shop' ? 1 : COST[feature]))}
        disabled={locked || tournament}
        onClick={() => setModal('bet')}
      >
        {compact(modal === 'shop' ? bet : stake)}
      </button>
      <button
        className="btn-ghost-dark"
        aria-label="Aumentar aposta"
        disabled={locked || tournament || current >= maxAffordableIndex}
        onClick={() => adjust(1)}
      >
        <Plus />
      </button>
      <button
        type="button"
        className="rc-max-btn"
        data-active={ladder.atMax(stakeMult) ? 'true' : 'false'}
        aria-label="Aposta máxima"
        title="Selecionar a maior aposta coberta pelo saldo"
        disabled={locked || tournament}
        onClick={() => {
          audioManager.play('click');
          ladder.selectMax(stakeMult);
          setMessage('');
        }}
      >
        MAX
      </button>
    </div>
  );
  const amount = busy && !round.battleOption ? shownBalance : balance;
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
          '--reveal': timing.reveal + 'ms',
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
          cats={cats}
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
        {!!intro && (
          <div className="rc-notice rc-intro" role="status">
            <small>RODADAS GRÁTIS</small>
            {message}
          </div>
        )}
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
              <small>Saldo <span className="virtual-tag">FUN</span></small>
              <button
                className="tabular font-bold"
                title={formatCoins(busy || tournament ? amount : ladder.balance)}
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
                {free ? message : status}
              </small>
              <div className="flex flex-wrap items-baseline justify-center gap-x-1.5">
                <small>{free ? 'Rodada' : 'Ganho'}</small>
                <WinAmount
                  key={phase + '-' + startWin + '-' + won + '-' + !!free}
                  from={free ? 0 : startWin}
                  to={free ? (phase === 'won' ? (result?.totalWin ?? 0) : 0) : won}
                  duration={timing.count}
                />
              </div>
              {free && (
                <div className="rc-running-total">
                  Total · <CoinAmount value={Math.max(0, won - entryWin)} />
                </div>
              )}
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
              nextAuto.current = 0;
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
                  : 'FeatureSpins™ & Bónus'}
            </h2>
            {modal === 'info' && <Rules />}
            {modal === 'bet' && (
              <>
                <div className="mb-3 mt-6 flex justify-center text-sm">
                  <BetValueInput
                    autoEdit
                    title={formatCoins(round.fixedBet ?? ladder.selected)}
                    className="rc-value tabular"
                    onCommit={(value) => {
                      const error = ladder.applyCustomBet(value, COST[feature]);
                      if (!error) setModal(null);
                      return error;
                    }}
                  >
                    {compact(bet)}
                  </BetValueInput>
                </div>
                <div className="rc-steps">
                  {steps.slice(0, ladder.limitIndex(COST[feature]) + 1).map((n, i) => (
                    <button
                      key={ladder.exact[i]}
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
                <p>Aposta base desde €0,10 · máximo do nível {compact(ladder.cap)}</p>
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
                  className="rc-confirm btn-primary-emerald" disabled={!ladder.covers(COST[selection])}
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
                    ? 'Comprar · ' + compact(bet * COST[selection])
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
          </section>
        </div>
      )}
    </div>
  );
}
