import { useEffect, useRef } from 'react';
import { SERIES_LENGTH } from './engine';
import { GATE_LABEL, type Gate } from './bonusFlow';

export interface BonusGateProps {
  gate: Exclude<Gate, { kind: 'spin' }>;
  /** Prémio já formatado: Raios na entrada, total das Rodadas Grátis no resumo. */
  amount: string;
  onConfirm: () => void;
}

// Ecrãs de espera do bónus. Nenhum fecha sozinho: só o botão, Espaço ou Enter continuam.
export function BonusGate({ gate, amount, onConfirm }: BonusGateProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { button.current?.focus({ preventScroll: true }); }, [gate.kind]);

  const content = gate.kind === 'start'
    ? { title: `${SERIES_LENGTH} Rodadas Grátis`, lead: 'Prémio dos Raios', detail: 'Os Diamantes nos rolos 1, 3 e 5 ficam presos até ao fim da série.' }
    : gate.kind === 'retrigger'
      ? { title: 'Mystery Retrigger', lead: `+${SERIES_LENGTH} Rodadas Grátis`, detail: 'Os Diamantes presos são libertados antes da nova série.' }
      : { title: 'Rodadas Grátis', lead: 'Prémio total', detail: `${gate.spins} rodadas jogadas` };

  return <div className={'sd-banner sd-gate' + (gate.kind === 'retrigger' ? ' sd-mystery' : '')}
    role="dialog" aria-modal="true" aria-label={content.title} data-gate={gate.kind}>
    <strong>{content.title}</strong>
    <small>{content.lead}</small>
    {gate.kind !== 'retrigger' && <b className="sd-gate-amount">{amount}</b>}
    <span>{content.detail}</span>
    <button ref={button} type="button" className="sd-gate-btn" onClick={onConfirm}>
      {GATE_LABEL[gate.kind]}
    </button>
    <em>Espaço ou Enter</em>
  </div>;
}
