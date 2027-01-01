import { cents, coins, type Money as StakeValue } from '../../core/money';
import { parseBetInput } from '../../core/betLadder';
import { useEffect, useState } from 'react';
import { ArrowLeft, Coins, History, Info, Volume2, VolumeX } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatHudAmount } from '../../core/formatMoney';
import './originals.css';

export function Money({ value }: { value: StakeValue }) {
  const { display, full } = formatHudAmount(value);
  return <span className="fo-money" title={full}>{display}</span>;
}

interface HeaderProps {
  title: string;
  balance: StakeValue;
  onBack: () => void;
  onRefill: () => void;
  onHistory: () => void;
  onRules: () => void;
}

export function Header({ title, balance, onBack, onRefill, onHistory, onRules }: HeaderProps) {
  const [muted, setMuted] = useState(audioManager.getSettings().muted);
  useEffect(() => audioManager.subscribe(s => setMuted(s.muted)), []);
  return <header className="fo-header">
    <button className="btn-ghost-dark fo-back" aria-label="Voltar a Originals" onClick={onBack}>
      <ArrowLeft /><span>Lobby</span>
    </button>
    <h1>{title}</h1>
    <span className="fo-brand">Ferrão Originals</span>
    <button className="fo-balance" aria-label={'Saldo: ' + formatCoins(balance) + ' moedas. Recarregar'} onClick={onRefill}>
      <Coins /><Money value={balance} />
    </button>
    <button className="btn-ghost-dark" aria-label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => audioManager.toggleMute()}>
      {muted ? <VolumeX /> : <Volume2 />}
    </button>
    <button className="btn-ghost-dark" aria-label="Histórico da carteira" onClick={onHistory}><History /></button>
    <button className="btn-ghost-dark" aria-label="Regras" onClick={onRules}><Info /></button>
  </header>;
}

interface StakeProps {
  id: string;
  amount: string;
  bet: number;
  min: number;
  max: StakeValue;
  locked: boolean;
  onEdit: (amount: string) => void;
  onSet: (value: StakeValue) => void;
}

export function Stake({ id, amount, bet, min, max, locked, onEdit, onSet }: StakeProps) {
  const [editing, setEditing] = useState(false);
  const disabled = locked || Number(max) < min;
  const entered = parseBetInput(amount) ?? 0;
  const scale = (n: bigint, d: bigint) => {
    const scaled = cents(entered) * n / (100n * d) * 100n;
    onSet(scaled > cents(max) ? max : coins(scaled));
  };
  const { display, full } = formatHudAmount(locked ? bet : entered);
  return <div className="fo-stake fo-panel">
    <label htmlFor={id}>Aposta <span>Máx. <Money value={max} /></span></label>
    <div className="fo-field">
      <Coins />
      <input id={id} disabled={locked} inputMode="text" maxLength={72} title={full}
        value={editing && !locked ? amount : display}
        onFocus={e => {
          const input = e.currentTarget;
          setEditing(true);
          requestAnimationFrame(() => { if (document.activeElement === input) input.select(); });
        }}
        onChange={e => onEdit(e.target.value)}
        onBlur={() => { setEditing(false); if (!amount) onEdit(String(min)); }} />
      <button disabled={disabled} onClick={() => scale(1n, 2n)}>½</button>
      <button disabled={disabled} onClick={() => scale(2n, 1n)}>2×</button>
      <button disabled={disabled} onClick={() => onSet(max)}>Máx</button>
    </div>
  </div>;
}
