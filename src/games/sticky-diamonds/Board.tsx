import type { CSSProperties } from 'react';
import { formatCompactCoins } from '../../core/formatMoney';
import { LINES, MYSTERY_PERCENT, PAY, SERIES_LENGTH } from './engine';
import { blurStrip, lineMarkers, linePath } from './presentation';
import type { SymbolId } from './strips';
import { FRAME, NAMES, sprite } from './symbols';
import frame from './assets/frame.webp';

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
  winLines: number[];
  tension: number[];
  turbo: boolean;
}

function Markers({ side, active, wins }: { side: 'left' | 'right'; active: number | null; wins: number[] }) {
  return <div className={'sd-markers sd-markers-' + side} aria-hidden>
    {lineMarkers(side).map(m => (
      <span key={m.line} style={{ top: FRAME.top + m.top * FRAME.innerHeight + '%' }}
        className={(m.line === active ? 'sd-on ' : '') + (wins.includes(m.line) ? 'sd-won' : '')}>
        {m.line}
      </span>
    ))}
  </div>;
}

export function Board({ grid, stops, reels, free, held, fresh, hits, activeLine, winLines, tension, turbo }: BoardProps) {
  return <div className={'sd-cabinet' + (free ? ' sd-cabinet-free' : '')}>
    <Markers side="left" active={activeLine} wins={winLines} />
    <div className="sd-frame">
    <div className="sd-window" style={{ '--blur': (turbo ? 90 : 150) + 'ms' } as CSSProperties}>
      {reels.map((state, col) => (
        <div key={col} className={'sd-reel sd-reel-' + state + (tension.includes(col) ? ' sd-tension' : '')}
          data-reel={col} aria-label={'Rolo ' + (col + 1)}>
          {state === 'spin' && (
            <div className="sd-strip" aria-hidden>
              {[...blurStrip(col, free, stops[col] ?? 0), ...blurStrip(col, free, stops[col] ?? 0)].map((s, i) => (
                <img key={i} src={sprite(s)} alt="" draggable={false} />
              ))}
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
    <img className="sd-frame-art" src={frame} alt="" aria-hidden draggable={false} />
    </div>
    <Markers side="right" active={activeLine} wins={winLines} />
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
    <h3>Gamble: Escada de Risco e Cartas</h3>
    <p>Depois de um prémio do jogo base, fora das Rodadas Grátis e do modo automático, podes arriscar:</p>
    <ul>
      <li>Escada de Risco: os degraus 0, 1, 2, 3, 5, 8, 12, 18, 25, 35 e 50 multiplicam o prémio inicial.
        Ao arriscar, sobes um degrau ou desces um degrau. A probabilidade de subir é a que mantém o valor esperado do prémio atual.</li>
      <li>Cartas: escolhe Vermelho ou Preto num baralho completo de 52 cartas. Se acertares, o prémio duplica; se falhares, perdes a parte arriscada.</li>
      <li>Dividir recolhe metade e continua a arriscar a outra metade. Recolher termina e paga tudo.</li>
    </ul>
    <p>Ambos os jogos de risco têm um retorno exato de 100%. São permitidas até 10 jogadas de risco por prémio.</p>
    <h3>Informação</h3>
    <p>RTP teórico 96,16%. Volatilidade média. Sem Compra de Bónus. Os resultados vêm de fitas de rolos fixas,
      uma paragem uniforme por rolo, sem qualquer ajuste ao resultado. Uma falha anula todos os pagamentos e jogadas.
      As {LINES.length} linhas estão sempre ativas.</p>
  </>;
}
