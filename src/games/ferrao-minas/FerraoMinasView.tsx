import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Coins, Dices, History, Info, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatCompactCoins } from '../../core/formatMoney';
import { useProgressionStore } from '../../core/progression/progressionStore';
import type { SlotViewProps } from '../../core/types/game';
import { useWalletStore } from '../../core/wallet/walletStore';
import gem from './assets/gem.webp';
import mine from './assets/mine.webp';
import { cells, multiplier, prize, randomCell, SIZE, type Round } from './engine';
import { betLimit, place, play } from './round';
import { sound } from './sound';
import './minas.css';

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
      const label = !visible ? 'fechada' : danger ? 'mina' : 'diamante';
      return <button key={i} className={'fm-cell fm-' + state + (hit ? ' fm-hit' : visible && !opened ? ' fm-dim' : '')}
        disabled={!active || opened} aria-label={`Casa ${i + 1}, ${label}`} onClick={() => pick(i)}>
        {visible && <img alt="" draggable={false} src={danger ? mine : gem} />}
        {opened && <Sparks />}
      </button>;
    })}
  </div>;
}

const factor = (n: number) => formatCoins(n) + '×';

export function FerraoMinasView({ game, onExitToLobby, overlayOpen, onOpenRefill, onOpenHistory, onBusyChange }: Props) {
  const balance = useWalletStore(s => s.balance);
  const active = useWalletStore(s => s.minas);
  const level = useProgressionStore(s => s.level);
  const [amount, setAmount] = useState(String(active?.bet ?? game.minBet));
  const [mines, setMines] = useState(active?.count ?? 3);
  const [last, setLast] = useState<Round | null>(null);
  const [result, setResult] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  const rules = useRef<HTMLDialogElement>(null);
  const lock = useRef(0);
  const playing = !!active;
  useEffect(() => audioManager.subscribe(s => setMuted(s.muted)), []);
  useEffect(() => { onBusyChange?.(playing); }, [playing, onBusyChange]);
  const round = active ?? last;
  const bet = active?.bet ?? Number(amount);
  const count = active?.count ?? mines;
  const max = betLimit(count, level, balance);
  const valid = Number.isInteger(bet) && bet >= game.minBet && bet <= max;
  const found = round?.opened.length ?? 0;
  const remaining = SIZE - count - found;
  const current = last && !active && last.status === 'lost' ? 0 : found ? multiplier(found, count) : 1;
  const next = !last || active ? multiplier(found + 1, count) : null;
  const profit = next && (valid || playing) ? prize(bet, found + 1, count) - bet : null;
  const disabled = playing || max < game.minBet;

  function configure(value: number, n = count) {
    if (playing) return;
    setAmount(String(Math.max(game.minBet, Math.floor(value))));
    setMines(n);
    setLast(null);
  }

  function act(action: number | 'cashout' | 'start') {
    const now = performance.now();
    if (now < lock.current || overlayOpen || rules.current?.open) return;
    if (action === 'start') {
      if (playing || !valid || !place(bet, count)) return;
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
      setAmount(String(active.bet));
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

  return <main className={'fm-game' + (turbo ? ' fm-fast' : '')} onClickCapture={() => { if (result) setResult(false); }}>
    <header className="fm-header">
      <button aria-label="Voltar ao átrio" onClick={onExitToLobby}><ArrowLeft /></button>
      <div><small>Ferrão Originals</small><h1>{game.title}</h1></div>
      <button className="fm-balance" title={formatCoins(balance)} aria-label={'Saldo de ' + formatCoins(balance) + ' moedas. Recarregar'} onClick={onOpenRefill}>
        <Coins />{balance >= 1e6 ? formatCompactCoins(balance) : formatCoins(balance)}
      </button>
      <button aria-label="Histórico" onClick={onOpenHistory}><History /></button>
      <button aria-label="Regras" onClick={() => rules.current?.showModal()}><Info /></button>
    </header>
    <div className="fm-layout">
      <section className="fm-stage" aria-label="Tabuleiro">
        <div className="fm-hud">
          <div aria-label={count + (count === 1 ? ' mina' : ' minas')}><img src={mine} alt="Minas" />{count}</div>
          <div className="fm-odds" aria-live="polite">
            <span aria-label="Multiplicador atual">{factor(current)}</span>
            {next && <><ArrowRight /><b aria-label="Próximo multiplicador">{factor(next)}</b></>}
          </div>
          <div aria-label={remaining + (remaining === 1 ? ' diamante restante' : ' diamantes restantes')}>{remaining}<img src={gem} alt="Diamantes" /></div>
        </div>
        <div className="fm-surface">
          <Board round={round} pick={act} />
          {result && last && <button className={'fm-result' + (current >= 10 ? ' fm-jackpot' : '')} aria-live="polite">
            {current >= 10 && <Sparks />}
            <small>{last.status === 'cleared' ? 'Tabuleiro limpo' : 'Prémio levantado'}</small>
            <strong>{factor(current)}</strong>
            <span><Coins />{formatCoins(last.payout)}</span>
          </button>}
        </div>
        <div className="fm-profit" role="status">
          {next ? <>Lucro no próximo diamante <b>{profit === null ? '—' : '+' + formatCoins(profit)}</b></>
            : last?.status === 'lost' ? <span>Mina atingida · −{formatCoins(last.bet)}</span>
              : <>Prémio <b>{formatCoins(last?.payout ?? 0)}</b></>}
        </div>
      </section>
      <section className="fm-controls" aria-label="Aposta">
        <div className="fm-config">
          <label htmlFor="fm-bet">Aposta <span>Máx. {formatCompactCoins(active ? betLimit(count, level, balance + bet) : max)}</span></label>
          <div className="fm-field">
            <Coins />
            <input id="fm-bet" disabled={playing} inputMode="numeric" maxLength={10} value={active ? bet : amount}
              onChange={e => { setAmount(e.target.value.replace(/\D/g, '')); setLast(null); }}
              onBlur={() => { if (!amount) setAmount(String(game.minBet)); }} />
            <button disabled={disabled} onClick={() => configure(Math.min(max, bet / 2))}>½</button>
            <button disabled={disabled} onClick={() => configure(Math.min(max, bet * 2))}>2×</button>
            <button disabled={disabled} onClick={() => configure(max)}>Máx</button>
          </div>
        </div>
        <div className="fm-config">
          <label htmlFor="fm-count">Minas <span>{SIZE - count} {count === 24 ? 'diamante' : 'diamantes'}</span></label>
          <div className="fm-field fm-presets">
            <select id="fm-count" disabled={playing} value={count} onChange={e => configure(bet, Number(e.target.value))}>
              {cells.slice(1).map(i => <option key={i}>{i}</option>)}
            </select>
            {[1, 3, 5, 10, 20].map(n => <button key={n} aria-pressed={n === count} disabled={playing} onClick={() => configure(bet, n)}>{n}</button>)}
          </div>
        </div>
        <div className="fm-actions">
          {active ? <>
            <button className="fm-primary fm-cash" disabled={!found} onClick={() => act('cashout')}>
              {found ? <>Levantar {formatCoins(prize(bet, found, count))} <small>{factor(current)}</small></> : 'Escolhe uma casa'}
            </button>
            <button className="fm-random" onClick={() => act(randomCell(active))}><Dices /> Casa aleatória</button>
          </> : max < game.minBet ? <button className="fm-primary" onClick={onOpenRefill}>Recarregar saldo</button>
            : <button className="fm-primary" disabled={!valid} onClick={() => act('start')}>
              {valid ? 'Apostar' : bet > balance ? 'Saldo insuficiente' : 'Aposta entre 2 e ' + max}
            </button>}
        </div>
        <div className="fm-switches">
          <button aria-pressed={turbo} onClick={() => setTurbo(!turbo)}><Zap /> Turbo</button>
          <button aria-pressed={!muted} onClick={() => audioManager.toggleMute()}>{muted ? <VolumeX /> : <Volume2 />} Som</button>
        </div>
      </section>
    </div>
    <dialog ref={rules} className="fm-rules">
      <button aria-label="Fechar" onClick={() => rules.current?.close()}><X /></button>
      <h2>Como jogar</h2>
      <p>Escolhe entre 1 e 24 minas e aposta em moedas inteiras. Cada diamante aumenta o valor que podes levantar. A casa aleatória escolhe uma das casas fechadas ao acaso.</p>
      <p>Se tocares numa mina, perdes a aposta. Depois do primeiro diamante podes levantar quando quiseres. Ao encontrares o último, recebes o prémio automaticamente.</p>
      <p>Ao recarregar, manténs a aposta e os diamantes. As minas são redistribuídas ao acaso pelas casas fechadas.</p>
      <p>O retorno teórico é de 98% antes do arredondamento do multiplicador por defeito às centésimas. O retorno efetivo varia entre 97,28% e 98%.</p>
    </dialog>
  </main>;
}
