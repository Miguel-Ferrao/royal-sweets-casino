import { useEffect, useState } from 'react';
import { ArrowLeft, Coins, History, Info, Volume2, VolumeX } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatHudAmount } from '../../core/formatMoney';
import './originals.css';

export function Money({ value }: { value: number }) {
  const { display, full } = formatHudAmount(value);
  return <span className="fo-money" title={full}>{display}</span>;
}

interface HeaderProps {
  title: string;
  balance: number;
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
  max: number;
  locked: boolean;
  onEdit: (amount: string) => void;
  onSet: (value: number) => void;
}

export function Stake({ id, amount, bet, min, max, locked, onEdit, onSet }: StakeProps) {
  const [editing, setEditing] = useState(false);
  const disabled = locked || max < min;
  const { display, full } = formatHudAmount(bet);
  return <div className="fo-stake fo-panel">
    <label htmlFor={id}>Aposta <span>Máx. <Money value={max} /></span></label>
    <div className="fo-field">
      <Coins />
      <input id={id} disabled={locked} inputMode="numeric" maxLength={10} title={full}
        value={editing && !locked ? amount : display}
        onFocus={e => {
          const input = e.currentTarget;
          setEditing(true);
          requestAnimationFrame(() => { if (document.activeElement === input) input.select(); });
        }}
        onChange={e => onEdit(e.target.value.replace(/\D/g, ''))}
        onBlur={() => { setEditing(false); if (!amount) onEdit(String(min)); }} />
      <button disabled={disabled} onClick={() => onSet(Math.min(max, bet / 2))}>½</button>
      <button disabled={disabled} onClick={() => onSet(Math.min(max, bet * 2))}>2×</button>
      <button disabled={disabled} onClick={() => onSet(max)}>Máx</button>
    </div>
  </div>;
}
