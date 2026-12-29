import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowDown, ArrowUp, Check, Coins, Equal, History, Info, Layers3, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatCompactCoins } from '../../core/formatMoney';
import { useProgressionStore } from '../../core/progression/progressionStore';
import type { SlotViewProps } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { getWinCelebrationTierMeta, resolveWinCelebrationTier } from '../../core/winCelebration/winCelebrationConfig';
import { Card } from './Card';
import { MAX_SKIPS, RANKS, cardName, drawCard, option, prize, rank, type Action, type Direction, type Round } from './engine';
import { betLimit, pending, place, play, resume } from './round';
import { sound } from './sound';
import './hilo.css';

interface Props extends SlotViewProps {
  onOpenHistory: () => void;
  onOpenRefill: () => void;
  onBusyChange?: (busy: boolean) => void;
}

const factor = (n: number) => formatCoins(n) + '×';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Money({ value }: { value: number }) {
  return <span className="min-w-0 overflow-hidden whitespace-nowrap tabular-nums" title={formatCoins(value)}>
    {formatCompactCoins(value)}
  </span>;
}

function Trail({ round, card }: { round: Round | null; card: number }) {
  const list = useRef<HTMLOListElement>(null);
  const length = round?.steps.length ?? 0;
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: reduced() ? 'instant' : 'smooth' });
  }, [length]);
  return <div className="fh-trail">
    <div className="fh-track-label"><Layers3 /> Ronda</div>
    <ol aria-label="Histórico da ronda" ref={list}>
      <li><Card card={round?.initial ?? card} mini /><span>Início</span></li>
      {round?.steps.map(([action, id], i) => {
        const previous = i === 0 ? round.initial : round.steps[i - 1][1];
        const step = action === 'skip' ? null : option(rank(previous), action);
        const lost = i === length - 1 && round.status === 'lost';
        return <li key={i} className={lost ? 'fh-miss' : step ? 'fh-correct' : 'fh-skipped'}>
          <Card card={id} mini />
          <b aria-label={step?.label ?? 'Salto'}>{step?.symbol ?? '↷'}</b>
          <span>{lost ? 'Perda' : step ? factor(step.multiplier) : 'Salto'}</span>
        </li>;
      })}
    </ol>
  </div>;
}

function Choice({ card, direction, disabled, choose }: {
  card: number; direction: Direction; disabled: boolean; choose: (direction: Direction) => void;
}) {
  const choice = option(rank(card), direction);
  const Icon = choice.label === 'Igual' ? Equal : direction === 'up' ? ArrowUp : ArrowDown;
  return <button className={'fh-choice fh-' + direction} disabled={disabled} onClick={() => choose(direction)}>
    <Icon strokeWidth={2.6} />
    <span>{choice.label}</span>
    <strong>{factor(choice.multiplier)}</strong>
    <small>{formatCoins(choice.probability * 100)}%</small>
  </button>;
}

export function FerraoHiLoView({ game, onExitToLobby, overlayOpen, onOpenRefill, onOpenHistory, onBusyChange }: Props) {
  const balance = useWalletStore(s => s.balance);
  const tx = useWalletStore(pending);
  const active = useMemo(() => resume(tx), [tx]);
  const level = useProgressionStore(s => s.level);
  const [base, setBase] = useState(drawCard);
  const [amount, setAmount] = useState(String(active?.bet ?? game.minBet));
  const [editing, setEditing] = useState(false);
  const [last, setLast] = useState<Round | null>(null);
  const [previous, setPrevious] = useState<number | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const rules = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const round = active ?? last;
  const card = round?.card ?? base;
  const dealing = previous !== null;
  const bet = active?.bet ?? Number(amount);
  const max = betLimit(level, balance + (active?.bet ?? 0));
  const valid = Number.isInteger(bet) && bet >= game.minBet && bet <= max;
  const total = round ? prize(round) : 0;
  const profit = round ? total - round.bet : 0;
  const hits = round?.hits ?? 0;
  const skips = MAX_SKIPS - (active?.skips ?? 0);
  const lastStep = round?.steps.at(-1)?.[0];
  const lost = round?.status === 'lost';
  const paid = !!round?.payout;
  const state = lost ? 'lost' : paid ? 'paid' : lastStep === 'skip' ? 'skip' : hits ? 'won' : 'ready';
  const tier = resolveWinCelebrationTier(round?.multiplier ?? 1, round?.status === 'capped');
  const meta = getWinCelebrationTierMeta(tier);
  const unavailable = !!tx && !active;

  useEffect(() => audioManager.subscribe(s => setMuted(s.muted)), []);
  useEffect(() => { onBusyChange?.(!!active); }, [active, onBusyChange]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!celebrate) return;
    const close = window.setTimeout(() => setCelebrate(false), meta.autoCloseMs);
    return () => window.clearTimeout(close);
  }, [celebrate, meta.autoCloseMs]);

  function feedback(result: Round) {
    if (result.payout) {
      sound('paid');
      setCelebrate(resolveWinCelebrationTier(result.multiplier) !== 'summary');
    } else if (result.status === 'lost') {
      sound('lost');
      if (!reduced()) navigator.vibrate?.(35);
    } else if (result.steps.at(-1)?.[0] !== 'skip') sound('hit', result.hits);
  }

  function deal(result?: Round) {
    setPrevious(card);
    sound('deal');
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setPrevious(null);
      if (result) feedback(result);
    }, reduced() ? 80 : 360);
  }

  function act(action: Action | 'primary') {
    if (overlayOpen || rules.current?.open || timer.current !== undefined || unavailable) return;
    if (celebrate) { setCelebrate(false); return; }
    if (!tx || !active) {
      if (action === 'skip') {
        setLast(null);
        setBase(drawCard());
        deal();
      } else if (action === 'primary') {
        if (max < game.minBet) { onOpenRefill(); return; }
        if (!valid || !place(bet, card)) return;
        setLast(null);
        audioManager.play('click');
      }
      return;
    }
    const next = play(tx, action === 'primary' ? 'cashout' : action);
    if (!next) return;
    // Wallet transitions are synchronous. Leaving during a flip never undoes a loss.
    if (next.status !== 'active') {
      setLast(next);
      setBase(next.card);
      setAmount(String(next.bet));
    }
    if (action === 'primary') feedback(next);
    else deal(next);
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (overlayOpen || rules.current?.open || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented ||
        (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea,select')))) return;
      const action = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' :
        e.key.toLowerCase() === 's' ? 'skip' : e.key === ' ' || e.key === 'Enter' ? 'primary' : null;
      if (!action) return;
      if (action === 'primary' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
      e.preventDefault();
      if (!e.repeat) act(action);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  function configure(value: number) {
    setAmount(String(Math.max(game.minBet, Math.min(max, Math.floor(value)))));
    setLast(null);
  }

  const locked = !!tx || dealing || celebrate;
  const disabled = locked || max < game.minBet;
  return <main className="fh-game">
    <header className="fh-header">
      <button aria-label="Voltar a Originals" onClick={onExitToLobby}><ArrowLeft /></button>
      <div><small>Ferrão Originals</small><h1>{game.title}</h1></div>
      <button className="fh-balance" aria-label={'Saldo: ' + formatCoins(balance) + ' moedas. Recarregar'} onClick={onOpenRefill}>
        <Coins /><Money value={balance} />
      </button>
      <button aria-label={muted ? 'Ativar som' : 'Silenciar'} aria-pressed={!muted} onClick={() => audioManager.toggleMute()}>
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
      <button aria-label="Histórico da carteira" onClick={onOpenHistory}><History /></button>
      <button aria-label="Regras" onClick={() => rules.current?.showModal()}><Info /></button>
    </header>
    <div className="fh-layout">
      <section className={'fh-table fh-' + state} aria-label="Mesa de jogo" aria-busy={dealing}>
        <div className="fh-meter" aria-live="polite">
          <div><small>Multiplicador</small><strong key={hits}>{factor(round?.multiplier ?? 1)}</strong></div>
          <div><small>Lucro</small><strong>{profit > 0 ? '+' : ''}<Money value={profit} /></strong></div>
        </div>
        <div className="fh-felt">
          <div className="fh-orbit" aria-hidden="true" />
          <div className="fh-deck" aria-hidden="true" />
          <div className="fh-hand">
            {dealing && <div className="fh-previous" aria-hidden="true"><Card card={previous} /></div>}
            <div className={dealing ? 'fh-card fh-deal' : 'fh-card'}>
              <Card card={card} />
              <div className="fh-back" />
            </div>
          </div>
          <div className="fh-streak"><span><Check />{hits}</span><small>{hits === 1 ? 'Acerto' : 'Acertos'}</small></div>
          {celebrate && <button className="fh-award" onClick={() => setCelebrate(false)} aria-label="Fechar celebração">
            <small>{meta.title}</small><strong>{factor(round?.multiplier ?? 1)}</strong>
            <span><Coins /><Money value={total} /></span>
          </button>}
        </div>
        <div className="fh-ruler" aria-label={'Carta atual: ' + cardName(card)}>
          {RANKS.map((r, i) => <span key={r} aria-current={rank(card) === i + 1}>{r}</span>)}
        </div>
        <div className="fh-status" role="status">
          {unavailable ? 'Não foi possível recuperar a ronda. Aposta bloqueada.' :
            lost ? <>Palpite errado · −<Money value={round.bet} /></> :
            paid ? <>{round.status === 'capped' ? 'Limite atingido' : 'Levantaste'} <Money value={total} /></> :
            !active ? 'Podes saltar cartas antes de apostar.' :
            lastStep === 'skip' ? 'Carta saltada · multiplicador mantido' :
            hits ? 'Acertaste! Podes levantar ou continuar.' : 'A próxima carta será maior ou menor?'}
        </div>
        <Trail round={round} card={card} />
      </section>
      <section className="fh-controls" aria-label="Controlos de jogo">
        <div className="fh-stake">
          <label htmlFor="fh-bet">Aposta <span>Máx. <Money value={max} /></span></label>
          <div className="fh-field">
            <Coins />
            <input id="fh-bet" disabled={locked} inputMode="numeric" maxLength={10} autoComplete="off"
              title={formatCoins(bet)} value={editing ? amount : formatCompactCoins(bet)}
              onFocus={e => {
                const input = e.currentTarget;
                setEditing(true);
                // Select after React has swapped the compact label for the full integer.
                requestAnimationFrame(() => { if (document.activeElement === input) input.select(); });
              }}
              onChange={e => { setAmount(e.target.value.replace(/\D/g, '')); setLast(null); }}
              onBlur={() => { setEditing(false); if (!amount) setAmount(String(game.minBet)); }} />
            <button disabled={disabled} onClick={() => configure(bet / 2)}>½</button>
            <button disabled={disabled} onClick={() => configure(bet * 2)}>2×</button>
            <button disabled={disabled} onClick={() => configure(max)}>Máx</button>
          </div>
        </div>
        <div className="fh-choices">
          <Choice card={card} direction="up" disabled={!active || dealing} choose={act} />
          <Choice card={card} direction="down" disabled={!active || dealing} choose={act} />
        </div>
        <button className="fh-skip" disabled={!skips || dealing || unavailable || celebrate} onClick={() => act('skip')}>
          <SkipForward /> Saltar carta {active && <small>{skips}/{MAX_SKIPS}</small>}
        </button>
        <button className="fh-primary" onClick={() => act('primary')}
          disabled={dealing || unavailable || celebrate || (active ? !hits : !valid && max >= game.minBet)}>
          {active ? hits ? <>Levantar <Money value={total} /></> : 'Faz o primeiro palpite' :
            max < game.minBet ? 'Recarregar saldo' : valid ? 'Apostar' :
            bet > balance ? 'Saldo insuficiente' : <>Aposta de <Money value={game.minBet} /> a <Money value={max} /></>}
        </button>
        <div className="fh-keys"><span><kbd>↑</kbd><kbd>↓</kbd> Palpite</span><span><kbd>S</kbd> Saltar</span>
          <span><kbd>Espaço</kbd> {active ? 'Levantar' : 'Apostar'}</span></div>
      </section>
    </div>
    <dialog className="fh-rules" ref={rules} aria-labelledby="fh-help">
      <button aria-label="Fechar" onClick={() => rules.current?.close()}><X /></button>
      <small>Ferrão Hi-Lo</small><h2 id="fh-help">Como jogar</h2>
      <p>Escolhe a carta inicial, aposta em moedas inteiras e prevê a próxima carta. Cada extração é independente, com reposição. O naipe não conta.</p>
      <p><b>Ás:</b> «Maior» ganha de 2 a K e «Igual» só com outro Ás. <b>Rei:</b> «Igual» ganha só com outro Rei e «Menor» de A a Q.</p>
      <p><b>De 2 a Q:</b> o empate ganha em ambas as opções. A régua vai do Ás, a carta mais baixa, ao Rei, a mais alta.</p>
      <p><b>Saltar carta:</b> sem limite antes da aposta e até {MAX_SKIPS} vezes por ronda, sem alterar o multiplicador.</p>
      <p>Cada acerto multiplica o valor em jogo. Podes levantar após o primeiro. Se errares, perdes a aposta. Aos <b>10.000×</b> o levantamento é automático. Se saíres, retomas a ronda quando voltares.</p>
      <p><b>RTP teórico: 98,00% por palpite</b> antes do teto e do arredondamento final aos cêntimos. O efeito acumula-se: em três palpites obrigatórios o retorno teórico é 94,12%.</p>
      <p>Teclado: ↑ e ↓ para escolher, S para saltar, Espaço ou Enter para apostar ou levantar.</p>
    </dialog>
  </main>;
}
