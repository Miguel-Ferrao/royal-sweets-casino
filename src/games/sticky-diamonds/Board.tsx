import type { CSSProperties } from 'react';
import { formatCompactCoins } from '../../core/formatMoney';
import { LINES, MYSTERY_PERCENT, PAY, SERIES_LENGTH } from './engine';
import { blurStrip, linePath } from './presentation';
import type { SymbolId } from './strips';
import { FRAME, NAMES, sprite } from './symbols';

const frameMetrics = {
  '--frame-w': FRAME.width, '--frame-h': FRAME.height,
  '--mobile-w': FRAME.mobileWidth, '--mobile-h': FRAME.mobileHeight,
  '--inset-x': FRAME.insetX, '--inset-y': FRAME.insetY,
} as CSSProperties;

export type ReelState = 'spin' | 'land' | 'still';

export interface BoardProps {
  grid: SymbolId[];
  stops: number[];
  reels: ReelState[];
  free: boolean;
  /** Células com Diamante preso desde rodadas anteriores. */
  held: number[];
  /** Diamantes que acabam de ficar presos. */
  fresh: number[];
  hits: number[];
  activeLine: number | null;
  tension: number[];
  turbo: boolean;
}

export function Board({ grid, stops, reels, free, held, fresh, hits, activeLine, tension, turbo }: BoardProps) {
  return <div className={'sd-cabinet' + (free ? ' sd-cabinet-free' : '')} style={frameMetrics}>
    <div className="sd-frame">
    <div className="sd-window" style={{ '--blur': (turbo ? 90 : 150) + 'ms' } as CSSProperties}>
      {reels.map((state, col) => (
        <div key={col} className={'sd-reel sd-reel-' + state + (tension.includes(col) ? ' sd-tension' : '')}
          data-reel={col} aria-label={'Rolo ' + (col + 1)}>
          {state === 'spin' && (
            <div className="sd-strip" aria-hidden>
              <div className="sd-strip-track">
                {[...blurStrip(col, free, stops[col] ?? 0), ...blurStrip(col, free, stops[col] ?? 0)].map((s, i) => (
                  <img key={i} src={sprite(s)} alt="" draggable={false} />
                ))}
              </div>
            </div>
          )}
          {[0, 1, 2].map(row => {
            const cell = col * 3 + row;
            const symbol = grid[cell];
            const sticky = held.includes(cell);
            const visible = state !== 'spin' || sticky;
            const cls = 'sd-cell'
              + (sticky ? ' sd-sticky' : '')
              + (fresh.includes(cell) && state !== 'spin' ? ' sd-lock' : '')
              + (hits.includes(cell) ? ' sd-hit' : '')
              + (hits.length && !hits.includes(cell) && state === 'still' ? ' sd-dim' : '')
              + (symbol === 'scatter' && state !== 'spin' ? ' sd-ray' : '');
            return <div key={row} className={cls} data-cell={cell} data-symbol={visible ? (sticky ? 'wild' : symbol) : undefined}
              style={{ visibility: visible ? undefined : 'hidden' }}>
              <img src={sprite(sticky ? 'wild' : symbol)} alt={visible ? NAMES[sticky ? 'wild' : symbol] : ''} draggable={false} />
            </div>;
          })}
        </div>
      ))}
      <svg className="sd-lines" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden>
        {activeLine !== null && <polyline key={activeLine} points={linePath(activeLine)} />}
      </svg>
    </div>
    <div className="sd-frame-art" aria-hidden>
      {[0, 25, 50, 75, 100].map(pos => (
        <span key={pos} style={{ backgroundPosition: `${pos}% ${pos}%` }} />
      ))}
    </div>
    </div>
  </div>;
}

const ORDER: (keyof typeof PAY)[] = ['seven', 'bell', 'watermelon', 'grapes', 'plum', 'orange', 'lemon', 'cherries'];
const x = (n: number) => n.toLocaleString('pt-PT') + '×';

export function Rules({ bet }: { bet: number }) {
  return <>
    <h2>Sticky Diamonds · 10 linhas</h2>
    <p>Cinco rolos, três filas e 10 linhas fixas. Os prémios pagam da esquerda para a direita,
      a partir do rolo 1, em símbolos iguais e consecutivos. Paga só o maior prémio de cada linha
      e somam-se os prémios de linhas diferentes.</p>
    <p>Os valores são múltiplos da aposta total. Entre parênteses: o prémio com a aposta atual de {formatCompactCoins(bet)}.</p>
    <table>
      <thead><tr><th>Símbolo</th><th>3</th><th>4</th><th>5</th></tr></thead>
      <tbody>
        {ORDER.map(s => <tr key={s}>
          <th><img src={sprite(s)} alt="" />{NAMES[s]}</th>
          {PAY[s].map((v, i) => <td key={i}>{x(v)}<small>{formatCompactCoins(v * bet)}</small></td>)}
        </tr>)}
        <tr>
          <th><img src={sprite('scatter')} alt="" />Raio</th>
          {PAY.scatter.map((v, i) => <td key={i}>{x(v)}<small>{formatCompactCoins(v * bet)}</small></td>)}
        </tr>
      </tbody>
    </table>
    <h3><img className="sd-rule-icon" src={sprite('wild')} alt="" /> Diamante</h3>
    <p>Aparece apenas nos rolos 1, 3 e 5 e substitui todos os símbolos exceto o Raio.</p>
    <h3><img className="sd-rule-icon" src={sprite('scatter')} alt="" /> Raio</h3>
    <p>Paga em qualquer posição. Três ou mais Raios dão {SERIES_LENGTH} Rodadas Grátis além do prémio de Raios.</p>
    <h3>Rodadas Grátis com Diamantes Sticky</h3>
    <p>Nas Rodadas Grátis não há Raios. Cada Diamante que surge nos rolos 1, 3 e 5 fica preso na sua posição
      até ao fim das {SERIES_LENGTH} rodadas. As rodadas usam a aposta que as ativou.</p>
    <p>No fim da 11.ª rodada, um Mystery Retrigger independente ({MYSTERY_PERCENT}% de probabilidade) pode
      dar mais {SERIES_LENGTH} rodadas. Os Diamantes presos são retirados antes da nova série.
      Por segurança, a sessão termina ao fim de 20 séries.</p>
    <h3>Informação</h3>
    <p>RTP teórico 96,16%. Volatilidade média. Sem Compra de Bónus. Os resultados vêm de fitas de rolos fixas,
      uma paragem uniforme por rolo, sem qualquer ajuste ao resultado. Uma falha anula todos os pagamentos e jogadas.
      As {LINES.length} linhas estão sempre ativas.</p>
  </>;
}
