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
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { audioManager } from '../../core/audio/audioManager';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import {
  formatCoins,
  formatCompactCoins as compact,
  type SlotViewProps,
} from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { CoinAmount, Missions, SpinControls, WinAmount } from '../rip-city/Controls';
import '../rip-city/rip-city.css';
import { tiles } from './art';
import { landscape, portrait } from './landscape';
import {
  CAP,
  COST,
  SCATTER,
  bonuses,
  lines,
  names,
  pay,
  rounds,
  symbols,
  type Board,
  type Bonus,
  type Mode,
} from './engine';
import { CopperStage } from './stage';
import { CopperSound } from './sound';
import { wager } from './round';
import './copper.css';

interface Props extends SlotViewProps {
  onOpenHistory: () => void;
  onOpenRefill: () => void;
  onBusyChange?: (busy: boolean) => void;
}
const details = {
  moon: '8 rodadas com Wilds fixos',
  sun: '9 rodadas com mais Sóis em X',
  mine: '4 escavações e 2 rodadas finais',
  vault: 'Todos os Wilds e o multiplicador em cada rodada',
};
type Card = { title: string; caption: string; value?: number };
function Rules() {
  return (
    <div className="sc-rules">
      <p>
        15 linhas fixas da esquerda para a direita. Só conta a combinação mais longa em cada linha.
        Valores em múltiplos da aposta total.
      </p>
      <table>
        <thead>
          <tr>
            <th>Símbolo</th>
            <th>3</th>
            <th>4</th>
            <th>5</th>
          </tr>
        </thead>
        <tbody>
          {symbols.map((s, i) => (
            <tr key={s}>
              <th>
                <img src={tiles[i]} alt="" />
                {s}
              </th>
              {pay[i].map((x, j) => (
                <td key={j}>{x ? x.toLocaleString('pt-PT') + '×' : '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        O Wild substitui qualquer símbolo regular. Uma linha só de Wilds precisa de cinco. Cada Sol
        transforma a própria casa e as quatro diagonais adjacentes em Wilds. Multiplica as
        combinações que as atravessam por 2, 3, 5, 10, 25 ou 75. Dois Sóis na mesma combinação somam
        os fatores, uma vez por Sol.
      </p>
      <div className="grid grid-cols-5 gap-1 my-3">
        {lines.map((line, i) => (
          <svg
            key={i}
            viewBox="0 0 50 50"
            className="bg-white/5 rounded"
            aria-label={'Linha ' + (i + 1)}
          >
            {Array.from({ length: 25 }, (_, j) => (
              <circle
                key={j}
                cx={5 + 10 * Math.floor(j / 5)}
                cy={5 + 10 * (j % 5)}
                r="2"
                fill={line.includes(j) ? '#ffd670' : '#506080'}
              />
            ))}
            <polyline
              fill="none"
              stroke="#ffd670"
              points={line.map((j, k) => [5 + k * 10, 5 + 10 * (j % 5)].join(',')).join(' ')}
            />
          </svg>
        ))}
      </div>
      <p>
        Três selos iguais no jogo base ativam o bónus correspondente. Também podes comprá-lo
        diretamente.
      </p>
      {bonuses.map((b, i) => (
        <p key={b}>
          <img src={tiles[SCATTER + i]} alt="" />
          <b>
            {names[b]} · {COST[b]}×
          </b>{' '}
          — {details[b]}.
        </p>
      ))}
      <p>
        Na Mina começas com 5 Wilds e 1×. Cada escavação dá um Wild, uma gema de +2× e, por vezes,
        uma peça extra. Na Câmara de Jade, os Wilds são redistribuídos em cada rodada e o
        multiplicador acumulado aplica-se a todos os ganhos.
      </p>
      <p>
        Volatilidade alta · 4/5. RTP simulado sem boosters de 96,70% na base, 96,54% na Lua, 96,06%
        no Pico e 96,16% na Mina. A rodada termina ao atingir 12.500×, incluindo bónus e boosters.
      </p>
    </div>
  );
}

export function CopperView({
  game,
  onExitToLobby,
  onOpenRefill,
  onOpenHistory,
  onBusyChange,
}: Props) {
  const balance = useWalletStore((s) => s.balance);
  const level = useProgressionStore((s) => s.level);
  const vouchers = useProgressionStore((s) => s.bonusVouchers);
  const supers = useProgressionStore((s) => s.superVouchers);
  const missions = useProgressionStore((s) => s.missions);
  const diamonds = useWalletStore((s) => s.diamonds);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const [index, setIndex] = useState(3);
  const steps = game.betSteps.filter((n) => n <= maxBetForLevel(level));
  const current = Math.min(steps.length - 1, index),
    bet = steps[current];
  const [modal, setModal] = useState<'bet' | 'missions' | 'shop' | 'info' | null>(null);
  const [choice, select] = useState<Bonus>('moon');
  const inventory = choice === 'moon' ? vouchers : supers;
  const [auto, setAuto] = useState(0);
  const [menu, setMenu] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const fast = useRef(false);
  const [ready, setReady] = useState(false);
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<Card>();
  const [shown, setShown] = useState(balance);
  const [won, setWon] = useState(0);
  const [prior, setPrior] = useState(0);
  const [board, setBoard] = useState<Board>();
  const [stored, setStored] = useState([5, 1]);
  const [status, setStatus] = useState('15 linhas fixas');
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<CopperStage>(null);
  const sound = useRef<CopperSound>(null);
  const lock = useRef(false);
  const skip = useRef<() => void>(undefined);
  const locked = busy || auto > 0;
  const active = busy && board?.mode !== 'base' ? board : undefined;
  const mode = active?.mode ?? 'base';
  const free = mode !== 'base' ? rounds[mode] - (active?.index ?? 0) : undefined;
  const close = () => {
    setModal(null);
    setMenu(false);
  };

  useLayoutEffect(() => onBusyChange?.(locked), [locked, onBusyChange]);
  useEffect(() => {
    const scene = new CopperStage(),
      audio = new CopperSound();
    sound.current = audio;
    stage.current = scene;
    const unsub = audioManager.subscribe((s) => setMuted(s.muted));
    scene
      .init(host.current!)
      .then(() => {
        if (stage.current === scene) setReady(true);
      })
      .catch((e) => {
        if (stage.current === scene) {
          console.error(e);
          setFailed(true);
        }
      });
    return () => {
      stage.current = null;
      scene.destroy();
      audio.close();
      unsub();
      skip.current?.();
    };
  }, [attempt]);

  function show(data: Card) {
    setCard(data);
    sound.current?.chord();
    return new Promise<void>((done) => {
      function finish() {
        clearTimeout(timer);
        skip.current = undefined;
        setCard(undefined);
        done();
      }
      const timer = window.setTimeout(
        finish,
        data.value === undefined ? 1800 : fast.current ? 1700 : 2850
      );
      skip.current = finish;
    });
  }
  async function play(type: Mode = 'base', voucher = false) {
    const scene = stage.current,
      audio = sound.current;
    if (!scene || !audio || !ready || lock.current || document.hidden) return;
    lock.current = true;
    try {
      close();
      audio.unlock();
      const result = wager(type, bet, voucher);
      if (!result) {
        setAuto(0);
        setStatus(voucher ? 'Sem voucher' : 'Saldo insuficiente');
        if (!voucher) onOpenRefill();
        return;
      }
      const { boards, after, bonus } = result;
      setBusy(true);
      setShown(after);
      setWon(0);
      setPrior(0);
      setStored([5, 1]);
      if (bonus) setAuto(0);
      for (const b of boards) {
        setBoard(b);
        setStatus('A rodar…');
        if (b.mode !== 'base' && !b.index) {
          await show({ title: names[b.mode], caption: details[b.mode] });
          if (stage.current !== scene) return;
        }
        await scene.play(b, fast.current, audio, () => {
          if (b.win) setPrior(b.total - b.win);
          setWon(b.total);
          setShown(after + b.total);
          setStored([b.wilds, b.power]);
          setStatus(
            b.hits.length
              ? b.hits.length === 1
                ? '1 linha paga'
                : b.hits.length + ' linhas pagas'
              : '15 linhas fixas'
          );
        });
        if (stage.current !== scene) return;
        if (b.total >= bet * CAP) {
          setAuto(0);
          await show({ title: 'MAX WIN', caption: '12.500× · Prémio máximo', value: b.total });
          break;
        }
        const x = b.win / bet;
        if (x >= 15) {
          await show({
            title: x >= 100 ? 'Epic Win' : x >= 40 ? 'Mega Win' : 'Big Win',
            caption: compact(x) + '× a aposta',
            value: b.win,
          });
          if (stage.current !== scene) return;
        }
      }
      const total = boards.at(-1)!.total;
      if (stage.current === scene && bonus && total < bet * CAP) {
        await show({
          title: 'Ganho total',
          caption: names[bonus.mode],
          value: total - (type === 'base' ? boards[0].win : 0),
        });
      }
      if (stage.current === scene) setAuto((n) => Math.max(0, n - 1));
    } catch (e) {
      console.error(e);
      setAuto(0);
      setStatus('Consulta o histórico');
      setFailed(true);
      setReady(false);
    } finally {
      lock.current = false;
      if (stage.current === scene) setBusy(false);
    }
  }
  const run = useEffectEvent(() => {
    if (auto && !document.hidden && !modal && !busy) void play();
  });
  useEffect(() => {
    if (!auto) return;
    const stop = () => {
      if (document.hidden) setAuto(0);
    };
    document.addEventListener('visibilitychange', stop);
    const timer = !busy ? window.setTimeout(run, 240) : undefined;
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [auto, busy]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') close();
      if (e.code === 'Space' && skip.current) {
        e.preventDefault();
        if (!e.repeat) skip.current();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const stake = (
    <div className="rc-bet">
      <button
        aria-label="Diminuir aposta"
        className="btn-ghost-dark"
        disabled={locked || !current}
        onClick={() => setIndex(current - 1)}
      >
        <Minus />
      </button>
      <button
        aria-label="Selecionar aposta"
        className="rc-value tabular"
        title={formatCoins(bet)}
        disabled={locked || modal === 'shop'}
        onClick={() => setModal('bet')}
      >
        {compact(bet)}
      </button>
      <button
        aria-label="Aumentar aposta"
        className="btn-ghost-dark"
        disabled={locked || current >= steps.length - 1}
        onClick={() => setIndex(current + 1)}
      >
        <Plus />
      </button>
    </div>
  );
  return (
    <div className="rc sc bg-night text-white" onPointerDownCapture={() => sound.current?.unlock()}>
      {menu && <div className="absolute inset-0 z-10" onClick={close} />}
      <header
        inert={!!modal}
        className="flex items-center justify-between gap-1 border-b border-[#E5B84B]/18 px-2 sm:px-5"
      >
        <div className="flex items-center gap-2">
          <button
            aria-label="Voltar ao lobby"
            className="btn-ghost-dark"
            disabled={locked}
            onClick={onExitToLobby}
          >
            <ArrowLeft />
            <span className="hidden sm:inline">Lobby</span>
          </button>
          <h1 className="text-xs font-bold sm:text-sm">SOL DE COBRE</h1>
        </div>
        <div className="rc-pill rounded-lg border border-white/10 px-3 py-1 text-xs text-slate-300">
          15 linhas fixas · Sóis até 75× · Máx. 12.500×
        </div>
        <div className="rc-tools flex gap-1">
          <div
            title="Diamantes"
            className="tabular hidden h-8 items-center gap-1 rounded-lg border border-[#00E5FF]/20 bg-[#0A1224]/80 px-2.5 text-xs sm:flex"
          >
            <Gem className="text-[#00E5FF]" />
            {diamonds}
          </div>
          <button
            className="btn-ghost-dark"
            aria-label="Missões diárias"
            disabled={locked}
            onClick={() => setModal('missions')}
          >
            <Target />
            {missions.filter((m) => m.completed).length}/{missions.length}
          </button>
          <button
            className="btn-ghost-dark"
            aria-label="Regras"
            disabled={locked}
            onClick={() => setModal('info')}
          >
            <Info />
          </button>
          <button
            className="btn-ghost-dark"
            aria-label="Histórico"
            disabled={locked}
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
            {muted ? <VolumeX /> : <Volume2 className="text-emerald-400" />}
          </button>
          <button
            className="rc-shop btn-vip-gold"
            disabled={locked || !ready}
            onClick={() => setModal('shop')}
          >
            <Gift />
            Bónus
          </button>
        </div>
      </header>
      <main data-mode={mode}>
        <picture>
          <source media="(max-aspect-ratio: 7/10)" srcSet={portrait} />
          <img className="sc-scene" alt="" src={landscape} />
        </picture>
        <div className="sc-dust" />
        <div className="sc-cabinet">
          <div className="sc-name">{names[mode]}</div>
          <div className="sc-frame">
            <i />
            <i />
            <i />
            <i />
            <div
              ref={host}
              className="sc-grid"
              role="img"
              aria-label="Grelha de cinco rolos e cinco linhas"
            />
          </div>
          {active && mode !== 'base' && (
            <div className="sc-counter">
              {mode === 'mine' || mode === 'vault'
                ? 'Wilds ' + stored[0] + '  •  ' + stored[1] + '×  •  '
                : ''}
              {mode === 'mine' ? 'Escavação' : 'Rodada'} {active.index + 1}/{rounds[mode]}
            </div>
          )}
        </div>
        {!ready && (
          <div className="sc-card">
            {failed ? (
              <button
                className="btn-vip-gold p-3 rounded"
                onClick={() => {
                  setFailed(false);
                  retry((a) => a + 1);
                }}
              >
                Recarregar palco
              </button>
            ) : (
              'A preparar o palco…'
            )}
          </div>
        )}
        {card && (
          <button className="sc-card" onClick={() => skip.current?.()}>
            <span>{card.caption}</span>
            <strong>{card.title}</strong>
            {card.value !== undefined && (
              <WinAmount from={0} to={card.value} duration={turbo ? 850 : 1700} />
            )}
            <small>Continuar · Espaço</small>
          </button>
        )}
      </main>
      <footer inert={!!modal} className="vip-hud-bar relative z-20">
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
              {stake}
            </div>
            <div className="rc-win">
              <small role="status">{active ? 'Ganho total' : status}</small>
              <WinAmount key={won} from={prior} to={won} duration={turbo ? 270 : 530} />
            </div>
          </div>
          <SpinControls
            ready={ready}
            busy={busy}
            remaining={free}
            turbo={turbo}
            toggleTurbo={() => {
              fast.current = !fast.current;
              setTurbo(fast.current);
            }}
            auto={auto}
            setAuto={(n) => {
              setMenu(false);
              setAuto(n);
            }}
            menu={menu}
            toggleMenu={() => setMenu(!menu)}
            spin={() => void play()}
          />
        </div>
      </footer>
      {modal && (
        <div className="rc-overlay" onClick={close}>
          {modal === 'missions' ? (
            <Missions tournament={false} close={close} />
          ) : (
            <section
              className={'glass-panel sc-' + modal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="sc-title"
              onClick={(e) => e.stopPropagation()}
            >
              <button className="rc-close btn-ghost-dark" aria-label="Fechar" onClick={close}>
                <X />
              </button>
              <h2 id="sc-title">
                {modal === 'shop'
                  ? 'Comprar bónus'
                  : modal === 'bet'
                    ? 'Aposta base'
                    : 'Como jogar'}
              </h2>
              {modal === 'info' ? (
                <Rules />
              ) : modal === 'bet' ? (
                <div className="rc-steps">
                  {steps.map((s, i) => (
                    <button
                      key={s}
                      aria-pressed={i === current}
                      onClick={() => {
                        setIndex(i);
                        close();
                      }}
                    >
                      {compact(s)}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-3 text-xs">
                    Aposta {stake}
                  </div>
                  {bonuses.map((b, i) => (
                    <button
                      key={b}
                      className="rc-deal"
                      aria-pressed={choice === b}
                      onClick={() => select(b)}
                    >
                      <img src={tiles[i + SCATTER]} alt="" />
                      <span>
                        {names[b]}
                        <small>{details[b]}</small>
                      </span>
                      <b>{COST[b]}×</b>
                    </button>
                  ))}
                  <button className="rc-confirm btn-vip-gold" onClick={() => void play(choice)}>
                    Comprar por {formatCoins(bet * COST[choice])}
                  </button>
                  {inventory > 0 && (
                    <button
                      className="rc-voucher btn-ghost-dark"
                      onClick={() => void play(choice, true)}
                    >
                      Usar voucher {choice !== 'moon' ? 'Super' : ''} ({inventory})
                    </button>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
