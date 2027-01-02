import { type Money as StakeValue } from '../../core/money';
import { EURO_STEPS, parseBetInput } from '../../core/betLadder';
import { useEffect, useState } from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import { audioManager } from '../../core/audio/audioManager';
import { formatCoins, formatHudAmount } from '../../core/formatMoney';
import {
  GoldCoinIcon,
  HistoryClockIcon,
  SoundOffIcon,
  SoundOnIcon,
} from '../../core/ui/CasinoIcons';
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
    <button className="fo-balance" aria-label={'Saldo: ' + formatCoins(balance) + ' virtuais. Recarregar'} onClick={onRefill}>
      <small className="virtual-tag">FUN</small><Money value={balance} />
    </button>
    <button className="btn-ghost-dark" aria-label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => audioManager.toggleMute()}>
      {muted ? <SoundOffIcon size={16} /> : <SoundOnIcon size={16} active />}
    </button>
    <button className="btn-ghost-dark" aria-label="Histórico da carteira" onClick={onHistory}><HistoryClockIcon size={16} /></button>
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
  const down = EURO_STEPS.findLast(n => n < Number(entered) && n <= Number(max));
  const up = EURO_STEPS.find(n => n > Number(entered) && n <= Number(max));
  const { display, full } = formatHudAmount(locked ? bet : entered);
  return <div className="fo-stake fo-panel">
    <label htmlFor={id}>Aposta <span>Máx. <Money value={max} /></span></label>
    <div className="fo-field">
      <GoldCoinIcon size={16} active />
      <input id={id} disabled={locked} inputMode="decimal" maxLength={72} title={full}
        value={editing && !locked ? amount : display}
        onFocus={e => {
          const input = e.currentTarget;
          setEditing(true);
          requestAnimationFrame(() => { if (document.activeElement === input) input.select(); });
        }}
        onChange={e => onEdit(e.target.value)}
        onBlur={() => { setEditing(false); if (!amount) onEdit(String(min)); }} />
      <button aria-label="Diminuir aposta" disabled={disabled || !down} onClick={() => down && onSet(down)}>−</button>
      <button aria-label="Aumentar aposta" disabled={disabled || !up} onClick={() => up && onSet(up)}>+</button>
      <button disabled={disabled} onClick={() => onSet(max)}>Máx</button>
    </div>
  </div>;
}
