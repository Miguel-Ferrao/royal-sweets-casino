import {
  ArrowLeft,
  Gem,
  Gift,
  History,
  Info,
  Minus,
  Plus,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { PrizeCard, type Prize } from '../../core/PrizeCard';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import { formatCoins, formatCompactCoins, type SlotViewProps } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { CoinAmount, Missions, SpinControls } from '../rip-city/Controls';
import { CAP, COST, names, odds, pay, type Board } from './engine';
import { begin, type Purchase } from './round';
import { Stage } from './stage';
import './aurora.css';

interface Props extends SlotViewProps {
  onBusyChange?: (busy: boolean) => void;
  onOpenHistory: () => void;
  onOpenRefill: () => void;
}
type Panel = 'info' | 'shop' | 'bet' | 'missions';
type Wheel = { spins: number; angle: number; message?: string };
type Prompt = { wheel?: Wheel; prize?: Prize; choose?: (risk: boolean) => void };

function Rules() {
  return (
    <div className="rc-rules">
      <p>
        Conta todas as vias de 3 a 6 rolos seguidos a partir da esquerda. A faixa superior participa
        nos quatro rolos centrais. Os ganhos abaixo são múltiplos da aposta por via.
      </p>
      <table>
        <thead>
          <tr>
            <th>Símbolo</th>
            {[3, 4, 5, 6].map((i) => (
              <th key={i}>{i}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pay.map((row, i) => (
            <tr key={i}>
              <td>{names[i]}</td>
              {row.map((n, j) => (
                <td key={j}>{(n / 100).toLocaleString('pt-PT')}×</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Os símbolos vencedores saem. A faixa desliza para a esquerda, os restantes caem. WILD
        substitui qualquer símbolo pagante.
      </p>
      <p>
        A bigorna na faixa superior transforma em WILD os dois símbolos pagantes mais baixos do rolo
        abaixo e do seu par espelhado (2 e 5 ou 3 e 4). Volta a disparar se mudar de posição.
      </p>
      <p>
        Junta R, U, N e A para 10 rodadas grátis. Cada runa extra dá mais 4, até 30 na entrada. A
        compra por 100× garante 4 a 7 runas.
      </p>
      <p>
        Recolhe ou arrisca todas as rodadas por mais 4. Probabilidade de sucesso com 10, 14 e 18
        rodadas, respetivamente, de 56%, 65% e 70%. Perder mantém só o ganho da rodada inicial.
      </p>
      <p>
        No bónus, o multiplicador começa em 1× e sobe 1× após cada cascata vencedora. Três runas dão
        mais 4 rodadas. Os ganhos da ronda inteira, incluindo reforços, param em 5.000×.
      </p>
    </div>
  );
}

export function AuroraView({
  game,
  onExitToLobby,
  onBusyChange,
  onOpenHistory,
  onOpenRefill,
}: Props) {
  const balance = useWalletStore((s) => s.balance);
  const diamonds = useWalletStore((s) => s.diamonds);
  const vouchers = useProgressionStore((s) => s.bonusVouchers);
  const level = useProgressionStore((s) => s.level);
  const missions = useProgressionStore((s) => s.missions);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [index, setIndex] = useState(3);
  const bets = game.betSteps.filter((b) => b <= maxBetForLevel(level));
  const current = Math.min(index, bets.length - 1);
  const bet = bets[current];
  const [panel, setPanel] = useState<Panel>();
  const [menu, setMenu] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const speed = useRef(false);
  const [auto, setAuto] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [prompt, setPrompt] = useState<Prompt>();
  const [status, setStatus] = useState('Até 117.649 vias');
  const [won, setWon] = useState(0);
  const [shown, setShown] = useState(0);
  const [remaining, setRemaining] = useState<number>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const locked = busy || auto > 0;
  const overlay = !!panel || !!prompt;

  useEffect(() => {
    const view = new Stage();
    stage.current = view;
    const unsubscribe = audioManager.subscribe((s) => setMuted(s.muted));
    view
      .init(host.current!)
      .then(() => {
        if (!view.signal.aborted) setReady(true);
      })
      .catch((error) => {
        if (!view.signal.aborted) {
          console.error(error);
          setFailed(true);
        }
      });
    return () => {
      unsubscribe();
      view.dispose();
    };
  }, [retry]);
  useEffect(() => onBusyChange?.(locked), [locked, onBusyChange]);
  useEffect(() => {
    const stop = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', stop);
    return () => document.removeEventListener('visibilitychange', stop);
  }, []);

  function ask(view: Stage, content: Prompt) {
    view.signal.throwIfAborted();
    return new Promise<boolean>((resolve, reject) => {
      const cancel = () => reject(view.signal.reason);
      view.signal.addEventListener('abort', cancel, { once: true });
      setPrompt({
        ...content,
        choose: (risk) => {
          view.signal.removeEventListener('abort', cancel);
          setPrompt(undefined);
          resolve(risk);
        },
      });
    });
  }

  async function play(purchase: Purchase = 'normal') {
    const view = stage.current;
    if (!view || !ready || lock.current) return;
    lock.current = true;
    let round: ReturnType<typeof begin>;
    try {
      setPanel(undefined);
      setMenu(false);
      view.sound.start();
      round = begin(bet, purchase);
      if (!round) {
        setAuto(0);
        if (purchase === 'voucher') setStatus('Voucher indisponível');
        else onOpenRefill();
        return;
      }
      const { afterBet, entry } = round;
      setBusy(true);
      setShown(afterBet);
      setWon(0);
      let total = 0;
      const show = async (board: Board, i = 0, count = 0) => {
        const fast = speed.current;
        const progress = i ? 'Rodada ' + i + ' / ' + count : '';
        setStatus(progress || 'A rodar…');
        if (i) setRemaining(count - i + 1);
        await view.play(board, fast, i, count, (step) => {
          total += step.win;
          setShown(afterBet + (total * bet) / 100);
          setWon((total * bet) / 100);
          setStatus((progress || 'Cascata') + ' · ' + step.factor + '×');
        });
        if (i) setRemaining(count - i + board.award);
        if (board.capped) {
          setAuto(0);
          view.sound.play('bonus');
          await ask(view, {
            prize: {
              title: 'MAX WIN',
              label: 'Forja da Aurora · 5.000×',
              amount: bet * CAP,
              message: 'Prémio máximo da ronda. A ronda terminou.',
            },
          });
        } else if (board.win >= 1500) {
          view.sound.play('bonus');
          await ask(view, {
            prize: {
              title: board.win >= 10000 ? 'EPIC WIN' : board.win >= 4000 ? 'MEGA WIN' : 'BIG WIN',
              amount: (board.win * bet) / 100,
              label: formatCoins(board.win / 100) + '×',
              duration: fast ? 650 : 1900,
              hold: fast ? 650 : 1500,
            },
          });
        }
        if (i && board.award) {
          setStatus('+4 rodadas · ' + (count + 4) + ' no total');
          await view.animate(fast ? 600 : 1200);
        }
      };
      await show(entry);
      if (entry.award) {
        setStatus(entry.scatters + ' runas');
        setAuto(0);
        await view.transition(speed.current);
        let angle = 0;
        while (odds[round.spins]) {
          const spins = round.spins;
          if (!(await ask(view, { wheel: { spins, angle } }))) break;
          const result = round.gamble();
          if (!result) break;
          const stop = (Math.ceil(angle / 360) + 5 - result.roll) * 360;
          let tick = 0;
          await view.animate(2450, (t) => {
            const position = angle + (stop - angle) * (1 - (1 - t) ** 3);
            if (Math.floor(position / 30) > tick) {
              tick = Math.floor(position / 30);
              view.sound.play('tick');
            }
            setPrompt({ wheel: { spins, angle: position, message: 'A rodar…' } });
          });
          angle = stop;
          setPrompt({
            wheel: { spins, angle, message: result.won ? '+4 rodadas grátis' : 'Bónus perdido' },
          });
          view.sound.play(result.won ? 'bonus' : 'stop');
          await view.animate(1200);
          setPrompt(undefined);
        }
        const free = round.settle();
        if (free.length) {
          const spins = round.spins;
          setPrompt({ wheel: { spins, angle, message: 'A Forja despertou' } });
          view.sound.play('bonus');
          await view.animate(speed.current ? 900 : 1600);
          setPrompt(undefined);
          for (const { board, index, awarded } of free) await show(board, index, awarded);
          await ask(view, {
            prize: {
              title: 'TOTAL DO BÓNUS',
              label: free.length + ' rodadas grátis',
              amount: ((total - entry.win) * bet) / 100,
              message: 'Total da ronda · ' + formatCoins((total * bet) / 100),
            },
          });
        }
      }
      setStatus(total ? formatCoins(total / 100) + '×' : 'Até 117.649 vias');
      setAuto((n) => Math.max(0, n - 1));
    } catch (error) {
      if (!view.signal.aborted) {
        console.error(error);
        setAuto(0);
        setReady(false);
        setFailed(true);
        setStatus('Consulta o histórico');
      }
    } finally {
      round?.finish();
      lock.current = false;
      if (!view.signal.aborted) {
        setBusy(false);
        setPrompt(undefined);
        setRemaining(undefined);
        if (round?.entry.award) view.reset();
      }
    }
  }

  const nextSpin = useEffectEvent(() => {
    if (!document.hidden && auto && !busy && !overlay) void play();
  });
  useEffect(() => {
    if (!auto || busy || overlay || !ready) return;
    const timer = window.setTimeout(nextSpin, 50);
    return () => window.clearTimeout(timer);
  }, [auto, busy, overlay, ready]);
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      setPanel(undefined);
      setMenu(false);
    }
    if (e.code !== 'Space') return;
    if (prompt?.prize) {
      e.preventDefault();
      document.querySelector<HTMLButtonElement>('.aurora-prize button')?.click();
    }
  });
  useEffect(() => {
    const handle = (e: KeyboardEvent) => key(e);
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  const wheel = prompt?.wheel;
  return (
    <div className="rc aurora bg-night text-white">
      {menu && <div className="absolute inset-0 z-10" onClick={() => setMenu(false)} />}
      <header
        inert={overlay}
        className="flex items-center justify-between gap-1 border-b border-[#E5B84B]/20 bg-night px-3"
      >
        <div className="flex items-center gap-2">
          <button
            className="btn-ghost-dark rounded-lg px-2 h-8"
            aria-label="Voltar ao lobby"
            disabled={locked}
            onClick={onExitToLobby}
          >
            <ArrowLeft />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1>Forja da Aurora</h1>
        </div>
        <div className="rc-pill">
          {remaining ? status : '117.649 vias · Forja espelhada · Máx. 5.000×'}
        </div>
        <div className="rc-tools flex items-center gap-1.5">
          <span className="hidden sm:flex gap-1 items-center">
            <Gem color="#00e5ff" />
            {diamonds}
          </span>
          <button
            className="btn-ghost-dark"
            disabled={locked}
            aria-label="Missões diárias"
            onClick={() => setPanel('missions')}
          >
            <Target />
            {missions.filter((m) => m.completed).length}/{missions.length}
          </button>
          <button
            className="btn-ghost-dark"
            disabled={locked}
            aria-label="Regras"
            onClick={() => setPanel('info')}
          >
            <Info />
          </button>
          <button
            className="btn-ghost-dark"
            disabled={locked}
            aria-label="Histórico"
            onClick={onOpenHistory}
          >
            <History />
          </button>
          <button
            className="btn-ghost-dark"
            aria-label="Som"
            aria-pressed={!muted}
            onClick={() => audioManager.toggleMute()}
          >
            {muted ? <VolumeX /> : <Volume2 color="#40ecaa" />}
          </button>
          <button
            className="rc-shop btn-vip-gold"
            disabled={locked || !ready}
            aria-label="Bónus"
            onClick={() => setPanel('shop')}
          >
            <Gift />
            Bónus
          </button>
        </div>
      </header>
      <main>
        <div
          className="aurora-host"
          ref={host}
          role="img"
          aria-label="Forja da Aurora · seis rolos e faixa superior"
        />
        {!ready && (
          <div className="rc-notice">
            {failed ? (
              <button
                onClick={() => {
                  setFailed(false);
                  setRetry((n) => n + 1);
                }}
              >
                Recarregar palco
              </button>
            ) : (
              'A acender a Forja…'
            )}
          </div>
        )}
      </main>
      <footer className="vip-hud-bar relative z-20" inert={overlay}>
        <div className="rc-console mx-auto max-w-6xl">
          <div className="rc-readouts">
            <div className="rc-balance">
              <small>Saldo</small>
              <button className="tabular font-bold" disabled={locked} onClick={onOpenRefill}>
                <CoinAmount value={busy ? shown : balance} />
              </button>
            </div>
            <div className="rc-stake">
              <small>Aposta</small>
              <div className="rc-bet">
                <button
                  className="btn-ghost-dark"
                  aria-label="Diminuir aposta"
                  disabled={locked || !current}
                  onClick={() => setIndex(current - 1)}
                >
                  <Minus />
                </button>
                <button
                  className="rc-value"
                  disabled={locked}
                  aria-label="Selecionar aposta"
                  onClick={() => setPanel('bet')}
                >
                  {formatCompactCoins(bet)}
                </button>
                <button
                  className="btn-ghost-dark"
                  aria-label="Aumentar aposta"
                  disabled={locked || current === bets.length - 1}
                  onClick={() => setIndex(current + 1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <div className="rc-win">
              <small role="status">{status}</small>
              <small>Ganho total</small>
              <strong className="rc-amount text-amber-200">
                <CoinAmount value={won} />
              </strong>
            </div>
          </div>
          <SpinControls
            ready={ready}
            busy={busy}
            remaining={remaining}
            turbo={turbo}
            toggleTurbo={() => {
              speed.current = !turbo;
              setTurbo(!turbo);
            }}
            auto={auto}
            setAuto={(n) => {
              setAuto(n);
              setMenu(false);
            }}
            menu={menu}
            toggleMenu={() => setMenu(!menu)}
            spin={() => void play()}
          />
        </div>
      </footer>
      {panel && (
        <div className="rc-overlay" onClick={() => setPanel(undefined)}>
          {panel === 'missions' ? (
            <Missions close={() => setPanel(undefined)} tournament={false} />
          ) : (
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="aurora-title"
              className="glass-panel"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="rc-close btn-ghost-dark"
                aria-label="Fechar"
                onClick={() => setPanel(undefined)}
              >
                <X />
              </button>
              <h2 id="aurora-title">
                {panel === 'bet'
                  ? 'Aposta base'
                  : panel === 'shop'
                    ? 'Comprar bónus'
                    : 'Como jogar'}
              </h2>
              {panel === 'info' && <Rules />}
              {panel === 'bet' && (
                <div className="rc-steps">
                  {bets.map((n, i) => (
                    <button
                      key={n}
                      aria-pressed={n === bet}
                      onClick={() => {
                        setIndex(i);
                        setPanel(undefined);
                      }}
                    >
                      {formatCompactCoins(n)}
                    </button>
                  ))}
                </div>
              )}
              {panel === 'shop' && (
                <>
                  <p>4 a 7 runas garantidas · 10 a 22 rodadas grátis</p>
                  <p>
                    Aposta de {formatCoins(bet)} × {COST}
                  </p>
                  <button className="rc-confirm btn-vip-gold" onClick={() => void play('buy')}>
                    Confirmar · {formatCoins(bet * COST)}
                  </button>
                  {!!vouchers && (
                    <button
                      className="rc-voucher btn-ghost-dark"
                      onClick={() => void play('voucher')}
                    >
                      Usar voucher ({vouchers})
                    </button>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      )}
      {wheel && (
        <div className="rc-overlay">
          <section
            className="aurora-wheel glass-panel"
            role="dialog"
            aria-label="Rodadas grátis"
            aria-modal="true"
          >
            {odds[wheel.spins] && (
              <div className="aurora-dial">
                <div
                  style={{
                    transform: 'rotate(' + wheel.angle + 'deg)',
                    background:
                      'conic-gradient(#0a987a ' + odds[wheel.spins] * 100 + '%,#6f2035 0)',
                  }}
                />
                <b>+4</b>
              </div>
            )}
            <div>
              <h2>{wheel.spins} rodadas grátis</h2>
              {prompt.choose ? (
                <>
                  <p>
                    Verde · {Math.round(odds[wheel.spins] * 100)}% de ganhar mais 4. No vermelho
                    perdes todas as rodadas grátis.
                  </p>
                  <button
                    className="rc-confirm btn-primary-emerald"
                    onClick={() => prompt.choose?.(false)}
                  >
                    Recolher
                  </button>
                  <button
                    className="rc-voucher btn-ghost-dark"
                    onClick={() => prompt.choose?.(true)}
                  >
                    Apostar
                  </button>
                </>
              ) : (
                <p role="status">{wheel.message}</p>
              )}
            </div>
          </section>
        </div>
      )}
      {prompt?.prize && (
        <div className="rc-overlay">
          <div className="fp-prize aurora-prize" role="dialog" aria-modal="true">
            <PrizeCard {...prompt.prize} close={() => prompt.choose?.(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
