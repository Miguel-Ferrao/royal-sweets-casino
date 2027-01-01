import { parseBetInput } from '../../core/betLadder';
import { add, cents, compare, type Money as StakeValue } from '../../core/money';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Coins, Dices, X, Zap } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatCompactCoins } from '../../core/formatMoney';
import { useProgressionStore } from '../../core/progression/progressionStore';
import type { SlotViewProps } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import { Header, Money, Stake } from '../originals/Controls';
import { useArtwork } from '../originals/useArtwork';
import mine from './tile-mine.webp';
import gem from './tile-gem.webp';
import closed from './tile-closed.webp';
import mineScene from './bg-mine.webp';
import { cells, multiplier, prize, randomCell, SIZE, type Round } from './engine';
import { betLimit, place, play } from './round';
import { sound } from './sound';
import './minas.css';

const artwork = [closed, gem, mine, mineScene];

interface Props extends SlotViewProps {
  onOpenHistory: () => void;
  onOpenRefill: () => void;
  onBusyChange?: (busy: boolean) => void;
}

function Sparks() {
  return <span className="fm-sparks" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--a': i * 36 + 'deg' } as CSSProperties} />)}
  </span>;
}

function Board({ round, pick }: { round: Round | null; pick: (i: number) => void }) {
  const active = round?.status === 'active';
  return <div className={'fm-board' + (round?.status === 'lost' ? ' fm-shake' : '')}>
    {cells.map(i => {
      const opened = round?.opened.includes(i);
      const hit = round?.hit === i;
      const visible = !!round && (!active || opened);
      const danger = visible && !active && round.mines.includes(i);
      const state = !visible ? 'closed' : danger ? 'mine' : 'gem';
      const automatic = visible && !opened && !hit;
      const label = !visible ? 'fechada' : danger ? 'mina' : 'esmeralda';
      return <button key={i} className={'fm-cell fm-' + state + (hit ? ' fm-hit' : automatic ? ' fm-dim' : '')}
        disabled={!active || opened} aria-label={`Casa ${i + 1}, ${label}${automatic ? ', revelação automática' : hit ? ', atingida' : ''}`} onClick={() => pick(i)}>
        <img key={state} alt="" draggable={false} src={!visible ? closed : danger ? mine : gem} />
        {opened && <Sparks />}
      </button>;
    })}
  </div>;
}

const factor = (n: number) => (n >= 10_000 ? formatCompactCoins(n) : formatCoins(n)) + '×';

export function FerraoMinasView({ game, onExitToLobby, overlayOpen, onOpenRefill, onOpenHistory, onBusyChange }: Props) {
  const balance = useWalletStore(s => s.balance);
  const active = useWalletStore(s => s.minas);
  const level = useProgressionStore(s => s.level);
  const [amount, setAmount] = useState(String(active?.stake ?? active?.bet ?? game.minBet));
  const [mines, setMines] = useState(active?.count ?? 3);
  const [last, setLast] = useState<Round | null>(null);
  const [result, setResult] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const rules = useRef<HTMLDialogElement>(null);
  const lock = useRef(0);
  const playing = !!active;
  useArtwork(artwork);
  useEffect(() => { onBusyChange?.(playing); }, [playing, onBusyChange]);
  const round = active ?? last;
  const entered = parseBetInput(amount) ?? 0;
  const bet = active?.bet ?? Number(entered);
  const count = active?.count ?? mines;
  const max = betLimit(count, level, balance);
  const valid = Number.isInteger(bet) && bet >= game.minBet && cents(entered) % 100n === 0n && compare(entered, max) <= 0;
  const found = round?.opened.length ?? 0;
  const remaining = SIZE - count - found;
  const current = last && !active && last.status === 'lost' ? 0 : found ? multiplier(found, count) : 1;
  const next = !last || active ? multiplier(found + 1, count) : null;
  const profit = next && (valid || playing) ? prize(bet, found + 1, count) - bet : null;

  function configure(value: StakeValue, n = count) {
    if (playing) return;
    setAmount(String(Number(value) < game.minBet ? game.minBet : value));
    setMines(n);
    setLast(null);
  }

  function act(action: number | 'cashout' | 'start') {
    const now = performance.now();
    if (now < lock.current || overlayOpen || rules.current?.open) return;
    if (action === 'start') {
      if (playing || !valid || !place(entered, count)) return;
      setLast(null);
      setResult(false);
      audioManager.play('click');
      return;
    }
    if (!active) return;
    const updated = play(active, action);
    if (!updated) return;
    lock.current = now + (updated.status === 'active' ? turbo ? 70 : 160 : 210);
    if (updated.status !== 'active') {
      setLast(updated);
      setResult(updated.payout > 0);
      setAmount(String(active.stake ?? active.bet));
      setMines(active.count);
    }
    const k = updated.opened.length;
    if (updated.status === 'lost') sound('mine', k, 0);
    else {
      const mult = multiplier(k, count);
      if (action !== 'cashout') sound('gem', k, mult);
      if (updated.payout) sound('paid', k, mult);
    }
  }

  return <main className={'fo-game fm-game' + (turbo ? ' fm-fast' : '')} onClickCapture={() => { if (result) setResult(false); }}>
    <Header title={game.title} balance={balance} onBack={onExitToLobby} onRefill={onOpenRefill}
      onHistory={onOpenHistory} onRules={() => rules.current?.showModal()} />
    <div className="fo-layout">
      <section className="fo-stage fm-stage" aria-label="Tabuleiro">
        <div className="fm-hud fo-panel">
          <div aria-label={count + (count === 1 ? ' mina' : ' minas')}><img src={mine} alt="Minas" />{count}</div>
          <div className="fm-odds" aria-live="polite">
            <span aria-label="Multiplicador atual">{factor(current)}</span>
            {next && <><ArrowRight /><b aria-label="Próximo multiplicador">{factor(next)}</b></>}
          </div>
          <div aria-label={remaining + (remaining === 1 ? ' esmeralda restante' : ' esmeraldas restantes')}>{remaining}<img src={gem} alt="Esmeraldas" /></div>
        </div>
        <div className="fm-surface fo-frame">
          <Board round={round} pick={act} />
          {result && last && <button className={'fm-result' + (current >= 10 ? ' fm-jackpot' : '')} aria-live="polite">
            {current >= 10 && <Sparks />}
            <small>{last.status === 'cleared' ? 'Tabuleiro limpo' : 'Prémio levantado'}</small>
            <strong>{factor(current)}</strong>
            <span><Coins /><Money value={last.payout} /></span>
          </button>}
        </div>
        <div className="fm-profit fo-status" role="status">
          {next ? <>Lucro na próxima esmeralda <b>{profit === null ? '–' : <>+<Money value={profit} /></>}</b></>
            : last?.status === 'lost' ? <span>Mina atingida · −<Money value={last.bet} /></span>
              : <>Prémio <b><Money value={last?.payout ?? 0} /></b></>}
        </div>
      </section>
      <aside className="fo-controls fm-controls" aria-label="Controlos de jogo">
        <Stake id="fm-bet" amount={amount} bet={bet} min={game.minBet} max={active ? betLimit(count, level, add(balance, bet)) : max}
          locked={playing} onEdit={value => { setAmount(value); setLast(null); }} onSet={configure} />
        <div className="fo-panel fm-config">
          <label htmlFor="fm-count">Minas <span>{SIZE - count} {count === 24 ? 'esmeralda' : 'esmeraldas'}</span></label>
          <div className="fo-field fm-presets">
            <select id="fm-count" disabled={playing} value={count} onChange={e => configure(entered, Number(e.target.value))}>
              {cells.slice(1).map(i => <option key={i}>{i}</option>)}
            </select>
            {[1, 3, 5, 10, 20].map(n => <button key={n} aria-pressed={n === count} disabled={playing} onClick={() => configure(entered, n)}>{n}</button>)}
          </div>
        </div>
        <div className="fm-actions">
          {active ?
            <button className="fo-primary btn-vip-gold fm-primary fm-cash" disabled={!found} onClick={() => act('cashout')}>
              {found ? <>Levantar <Money value={prize(bet, found, count)} /></> : 'Escolhe uma casa'}
            </button>
            : Number(max) < game.minBet ? <button className="fo-primary btn-vip-gold fm-primary" onClick={onOpenRefill}>Recarregar saldo</button>
            : <button className="fo-primary btn-vip-gold fm-primary" disabled={!valid} onClick={() => act('start')}>
              {valid ? 'Apostar' : compare(entered, balance) > 0 ? 'Saldo insuficiente' : <>Aposta de <Money value={game.minBet} /> a <Money value={max} /></>}
            </button>}
        </div>
        <button className="fo-secondary fm-random" disabled={!active} onClick={() => active && act(randomCell(active))}>
          <Dices /> Casa aleatória
        </button>
        <button className="fm-turbo fo-secondary" aria-pressed={turbo} onClick={() => setTurbo(!turbo)}>
          <Zap /> Turbo <i aria-hidden="true" />
        </button>
      </aside>
    </div>
    <dialog ref={rules} className="fo-rules" aria-labelledby="fm-help">
      <button aria-label="Fechar" onClick={() => rules.current?.close()}><X /></button>
      <small>Ferrão Minas</small><h2 id="fm-help">Como jogar</h2>
      <p>Escolhe entre 1 e 24 minas e aposta em moedas inteiras. Cada esmeralda aumenta o valor que podes levantar. A casa aleatória escolhe uma das casas fechadas ao acaso.</p>
      <p>Se tocares numa mina, perdes a aposta. Depois da primeira esmeralda podes levantar quando quiseres. Ao encontrares a última, recebes o prémio automaticamente.</p>
      <p>Ao recarregar, manténs a aposta e as esmeraldas. As minas são redistribuídas ao acaso pelas casas fechadas.</p>
      <p>O retorno teórico é de 98% antes do arredondamento do multiplicador por defeito às centésimas. O retorno efetivo varia entre 97,28% e 98%.</p>
    </dialog>
  </main>;
}
