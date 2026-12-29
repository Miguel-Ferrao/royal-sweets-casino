import { useEffect, useRef, useState } from 'react';
import { formatCompactCoins } from '../../core/formatMoney';
import { canPlay, climb, payout, split, startRisk, turnCard, type Card, type Colour, type Pot } from './risk';
import { isLost, ladderRows, pushCard } from './presentation';
import { stickySound } from './sound';

type Mode = 'choose' | 'ladder' | 'cards';
const coins = (c: number) => formatCompactCoins(c / 100);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface GambleProps {
  /** Prémio base elegível, em moedas. */
  amount: number;
  turbo: boolean;
  /** Recebe o valor final em cêntimos. Chamado exatamente uma vez. */
  onDone: (cents: number) => void;
  /** Valor atual em cêntimos, para recolher se o jogador sair a meio. */
  onChange?: (cents: number) => void;
}

export function Gamble({ amount, turbo, onDone, onChange }: GambleProps) {
  const [mode, setMode] = useState<Mode>('choose');
  const [pot, setPot] = useState<Pot>(() => startRisk(amount));
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<'high' | 'low' | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [history, setHistory] = useState<Card[]>([]);
  const [message, setMessage] = useState('Escolhe um jogo de risco ou recolhe o prémio.');
  const done = useRef(false);
  const [closed, setClosed] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { onChange?.(payout(pot)); }, [pot, onChange]);

  function finish(p: Pot) {
    if (done.current) return;
    done.current = true;
    setClosed(true);
    if (payout(p) > 0) stickySound.collect();
    onDone(payout(p));
  }

  async function end(p: Pot, text: string) {
    setMessage(text);
    await wait(turbo ? 450 : 1100);
    if (alive.current) finish(p);
  }

  async function risk() {
    if (busy || !canPlay(pot, 'ladder')) return;
    setBusy(true);
    setMessage('A escada decide…');
    const flips = turbo ? 4 : 9;
    for (let i = 0; i < flips; i++) {
      const high = i % 2 === 0;
      setFlash(high ? 'high' : 'low');
      stickySound.ladder(high);
      await wait(turbo ? 70 : 115);
      if (!alive.current) return;
    }
    const next = climb(pot);
    setFlash(next.step > pot.step ? 'high' : 'low');
    if (next.step > pot.step) stickySound.ladderWin(); else stickySound.ladderLose();
    await wait(turbo ? 160 : 380);
    if (!alive.current) return;
    setFlash(null);
    setPot(next);
    setBusy(false);
    if (isLost(next)) return end(next, next.bank ? 'Desceste a zero. Recebes a metade guardada.' : 'Desceste a zero.');
    if (!canPlay(next, 'ladder')) return end(next, next.step === 10 ? 'Topo da escada! Prémio recolhido.' : 'Limite de jogadas. Prémio recolhido.');
    setMessage(next.step > pot.step ? 'Subiste um degrau!' : 'Desceste um degrau.');
  }

  async function guess(choice: Colour) {
    if (busy || !canPlay(pot, 'cards')) return;
    setBusy(true);
    setCard(null);
    stickySound.card();
    await wait(turbo ? 120 : 320);
    if (!alive.current) return;
    const { pot: next, card: drawn } = turnCard(pot, choice);
    setCard(drawn);
    setHistory(h => pushCard(h, drawn));
    if (next.stake) stickySound.ladderWin(); else stickySound.ladderLose();
    await wait(turbo ? 220 : 520);
    if (!alive.current) return;
    setPot(next);
    setBusy(false);
    if (isLost(next)) return end(next, next.bank ? 'Carta errada. Recebes a metade guardada.' : 'Carta errada.');
    if (!canPlay(next, 'cards')) return end(next, 'Limite atingido. Prémio recolhido.');
    setMessage('Acertaste! O prémio duplicou.');
  }

  const halve = () => {
    if (busy || pot.stake < 2) return;
    stickySound.collect();
    setPot(split(pot));
    setMessage(`Guardaste ${coins(Math.floor(pot.stake / 2))}. Continua a arriscar o resto.`);
  };

  return <div className="sd-gamble" role="dialog" aria-label="Gamble">
    <div className="sd-gamble-head">
      <span>{mode === 'ladder' ? 'Escada de Risco' : mode === 'cards' ? 'Cartas' : 'Gamble'}</span>
      <strong>{coins(payout(pot))}</strong>
      {pot.bank > 0 && <small>Guardado {coins(pot.bank)} · Em jogo {coins(pot.stake)}</small>}
    </div>

    {mode === 'ladder' && (
      <ol className="sd-ladder" aria-label="Degraus">
        {ladderRows(pot).map(row => (
          <li key={row.index} className={'sd-step sd-step-' + row.state
            + (flash && row.state === flash ? ' sd-flash' : '')}>
            {coins(row.value)}
          </li>
        ))}
      </ol>
    )}

    {mode === 'cards' && (
      <div className="sd-cards">
        <div className={'sd-card' + (card ? ' sd-face sd-' + card.colour : '')} aria-live="polite">
          {card ? <><b>{card.rank}</b><span>{card.suit}</span></> : <i aria-label="Carta virada para baixo" />}
        </div>
        <div className="sd-history" aria-label="Últimas cartas">
          {history.map((c, i) => <span key={history.length - i} className={'sd-' + c.colour}>{c.rank}{c.suit}</span>)}
        </div>
      </div>
    )}

    <p className="sd-gamble-msg" aria-live="polite">{message}</p>

    <div className="sd-gamble-actions">
      {mode === 'choose' && <>
        <button type="button" onClick={() => { setMode('ladder'); setMessage('Arrisca para subir um degrau.'); }}>Escada de Risco</button>
        <button type="button" onClick={() => { setMode('cards'); setMessage('Vermelho ou Preto?'); }}>Cartas</button>
      </>}
      {mode === 'ladder' && (
        <button type="button" className="sd-go" disabled={busy || closed || !canPlay(pot, 'ladder')} onClick={() => void risk()}>Arriscar</button>
      )}
      {mode === 'cards' && <>
        <button type="button" className="sd-red-btn" disabled={busy || closed || !canPlay(pot, 'cards')} onClick={() => void guess('red')}>Vermelho</button>
        <button type="button" className="sd-black-btn" disabled={busy || closed || !canPlay(pot, 'cards')} onClick={() => void guess('black')}>Preto</button>
      </>}
      {mode !== 'choose' && (
        <button type="button" disabled={busy || closed || pot.stake < 2} onClick={halve} title="Recolher metade e arriscar o resto">Dividir ½</button>
      )}
      <button type="button" className="sd-collect" disabled={busy || closed} onClick={() => finish(pot)}>Recolher</button>
    </div>
  </div>;
}
