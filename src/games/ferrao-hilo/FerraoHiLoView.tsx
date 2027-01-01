import { parseBetInput } from '../../core/betLadder';
import { add, cents, compare, type Money as StakeValue } from '../../core/money';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Coins, Equal, Layers3, SkipForward, X } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins } from '../../core/formatMoney';
import { useProgressionStore } from '../../core/progression/progressionStore';
import type { SlotViewProps } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { getWinCelebrationTierMeta, resolveWinCelebrationTier } from '../../core/winCelebration/winCelebrationConfig';
import { Header, Money, Stake } from '../originals/Controls';
import { useArtwork } from '../originals/useArtwork';
import { artwork } from './deck';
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

function Trail({ round, card }: { round: Round | null; card: number }) {
  const list = useRef<HTMLOListElement>(null);
  const length = round?.steps.length ?? 0;
  const firstDecision = round?.steps.findIndex(([action]) => action !== 'skip');
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: reduced() ? 'instant' : 'smooth' });
  }, [length]);
  return <div className="fh-trail fo-panel">
    <div className="fh-track-label"><Layers3 /> Ronda</div>
    <ol aria-label="Histórico da ronda" ref={list}>
      <li><Card card={round?.initial ?? card} mini /><span>Início</span></li>
      {round?.steps.map(([action, id], i) => {
        const previous = i === 0 ? round.initial : round.steps[i - 1][1];
        const step = action === 'skip' ? null : option(rank(previous), action, i === firstDecision);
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

function Choice({ card, direction, firstDecision, disabled, choose }: {
  firstDecision: boolean;
  card: number; direction: Direction; disabled: boolean; choose: (direction: Direction) => void;
}) {
  const choice = option(rank(card), direction, firstDecision);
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
  const [amount, setAmount] = useState(String(tx ? String(tx.amount).replace(/^-/, "") : game.minBet));
  const [last, setLast] = useState<Round | null>(null);
  const [previous, setPrevious] = useState<number | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const rules = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const round = active ?? last;
  const card = round?.card ?? base;
  const dealing = previous !== null;
  const entered = parseBetInput(amount) ?? 0;
  const bet = active?.bet ?? Number(entered);
  const max = betLimit(level, add(balance, active?.bet ?? 0));
  const valid = Number.isInteger(bet) && bet >= game.minBet && cents(entered) % 100n === 0n && compare(entered, max) <= 0;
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

  useArtwork(artwork);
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
        if (Number(max) < game.minBet) { onOpenRefill(); return; }
        if (!valid || !place(entered, card)) return;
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

  function configure(value: StakeValue) {
    setAmount(String(Number(value) < game.minBet ? game.minBet : value));
    setLast(null);
  }

  const locked = !!tx || dealing || celebrate;
  return <main className="fo-game fh-game">
    <Header title={game.title} balance={balance} onBack={onExitToLobby} onRefill={onOpenRefill}
      onHistory={onOpenHistory} onRules={() => rules.current?.showModal()} />
    <div className="fo-layout">
      <section className={'fo-stage fh-table fh-' + state} aria-label="Mesa de jogo" aria-busy={dealing}>
        <div className="fh-meter fo-panel" aria-live="polite">
          <div><small>Multiplicador</small><strong key={hits}>{factor(round?.multiplier ?? 1)}</strong></div>
          <div><small>Lucro</small><strong>{profit > 0 ? '+' : ''}<Money value={profit} /></strong></div>
        </div>
        <div className="fh-felt fo-frame">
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
        <div className="fh-status fo-status" role="status">
          {unavailable ? 'Não foi possível recuperar a ronda. Aposta bloqueada.' :
            lost ? <>Palpite errado · −<Money value={round.bet} /></> :
            paid ? <>{round.status === 'capped' ? 'Limite atingido' : 'Levantaste'} <Money value={total} /></> :
            !active ? 'Podes saltar cartas antes de apostar.' :
            lastStep === 'skip' ? 'Carta saltada · multiplicador mantido' :
            hits ? 'Acertaste! Podes levantar ou continuar.' : 'A próxima carta será maior ou menor?'}
        </div>
        <Trail round={round} card={card} />
      </section>
      <aside className="fo-controls fh-controls" aria-label="Controlos de jogo">
        <Stake id="fh-bet" amount={amount} bet={bet} min={game.minBet} max={max} locked={locked}
          onEdit={value => { setAmount(value); setLast(null); }} onSet={configure} />
        <div className="fh-choices fo-panel">
          <Choice card={card} direction="up" firstDecision={!active?.hits} disabled={!active || dealing} choose={act} />
          <Choice card={card} direction="down" firstDecision={!active?.hits} disabled={!active || dealing} choose={act} />
        </div>
        <button className="fh-skip fo-secondary" disabled={!skips || dealing || unavailable || celebrate} onClick={() => act('skip')}>
          <SkipForward /> Saltar carta {active && <small>{skips}/{MAX_SKIPS}</small>}
        </button>
        <button className="fh-primary fo-primary btn-vip-gold" onClick={() => act('primary')}
          disabled={dealing || unavailable || celebrate || (active ? !hits : !valid && Number(max) >= game.minBet)}>
          {active ? hits ? <>Levantar <Money value={total} /></> : 'Faz o primeiro palpite' :
            Number(max) < game.minBet ? 'Recarregar saldo' : valid ? 'Apostar' :
            compare(entered, balance) > 0 ? 'Saldo insuficiente' : <>Aposta de <Money value={game.minBet} /> a <Money value={max} /></>}
        </button>
        <div className="fh-keys"><span><kbd>↑</kbd><kbd>↓</kbd> Palpite</span><span><kbd>S</kbd> Saltar</span>
          <span><kbd>Espaço</kbd> {active ? 'Levantar' : 'Apostar'}</span></div>
      </aside>
    </div>
    <dialog className="fo-rules" ref={rules} aria-labelledby="fh-help">
      <button aria-label="Fechar" onClick={() => rules.current?.close()}><X /></button>
      <small>Ferrão Hi-Lo</small><h2 id="fh-help">Como jogar</h2>
      <p>Escolhe a carta inicial, aposta em moedas inteiras e prevê a próxima carta. Cada extração é independente, com reposição. O naipe não conta.</p>
      <p><b>Ás:</b> «Maior» ganha de 2 a K e «Igual» só com outro Ás. <b>Rei:</b> «Igual» ganha só com outro Rei e «Menor» de A a Q.</p>
      <p><b>De 2 a Q:</b> o empate ganha em ambas as opções. A régua vai do Ás, a carta mais baixa, ao Rei, a mais alta.</p>
      <p><b>Saltar carta:</b> sem limite antes da aposta e até {MAX_SKIPS} vezes por ronda, sem alterar o multiplicador.</p>
      <p>Cada acerto multiplica o valor em jogo. Podes levantar após o primeiro. Se errares, perdes a aposta. Se saíres, retomas a ronda quando voltares.</p>
      <p><b>RTP teórico: 98,00% por ronda.</b> A margem da casa de 2% aplica-se apenas ao primeiro palpite. Nos seguintes, o multiplicador é 1 a dividir pela probabilidade de acerto. Saltar cartas ou retomar a ronda não altera esta regra.</p>
      <p>O RTP teórico é calculado antes de aplicar o teto e o arredondamento.</p>
      <p><b>Teto de 10.000×:</b> se o multiplicador atingir ou ultrapassar este limite, o levantamento é automático e o excedente não é pago. O prémio só é arredondado aos cêntimos na liquidação final.</p>
      <p>Teclado: ↑ e ↓ para escolher, S para saltar, Espaço ou Enter para apostar ou levantar.</p>
    </dialog>
  </main>;
}
