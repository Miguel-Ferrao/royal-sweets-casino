import type { CSSProperties } from 'react';
import { forms, pays, scatterAwards, type Tile } from './engine';
import { displacement, type Frame } from './motion';
import freeSpinsBanner from './assets/banner-freespins.webp';

const art = import.meta.glob<string>('./assets/sym-*.webp', { eager: true, import: 'default' });
const sprite = (symbol: string) => art['./assets/sym-' + symbol + '.webp'];
const names: Record<string, string> = {
  buffalo: 'Búfalo', eagle: 'Águia', cougar: 'Puma', moose: 'Alce', wolf: 'Lobo',
  wild: 'Wild', bonus: 'Bónus',
};

// Reuse the same twelve emitters across cascades. Positions are fractions
// of the grid, so there is no DOM measurement or JS animation loop.
const sparks = Array.from({ length: 6 }, (_, i) => <i key={i} style={{ '--angle': i * 60 + 'deg' } as CSSProperties} />);
const emitters = Array.from({ length: 12 }, (_, i) => i);
function Embers({ frame }: { frame: Frame }) {
  const points: string[] = [];
  if (frame.phase === 'burst') {
    const collect = (tiles: Tile[], col: number) => tiles.forEach((tile, row) => {
      if (!frame.step?.hits.includes(tile.id)) return;
      const x = ((col < 0 ? row + 1 : col) + .5) / 6;
      const y = col < 0 ? .085 : .17 + .83 * (row + .5) / tiles.length;
      points.push('translate(' + x * 100 + '%, ' + y * 100 + '%)');
    });
    collect(frame.board.ridge, -1);
    frame.board.reels.forEach(collect);
  }
  return <div className="fc-embers" aria-hidden>
    {emitters.map(i => {
      const position = points[Math.floor(i * Math.max(1, points.length / emitters.length))];
      return <span key={i} hidden={!position} style={{ transform: position }}>{sparks}</span>;
    })}
  </div>;
}

interface BoardProps {
  frame: Frame;
  free: boolean;
  gain: string;
  stop: () => void;
}

export function Board({ frame, free, gain, stop }: BoardProps) {
  const { board, from, phase, step, duration, plan } = frame;

  function lane(tiles: Tile[], index: number) {
    const upper = index === -1;
    const previous = upper ? from?.ridge : from?.reels[index];
    const moves = displacement(tiles, previous, upper);
    const suspense = !upper && plan?.start !== undefined && index > plan.trigger;
    return <div className={(upper ? 'fc-ridge' : 'fc-reel') + (suspense ? ' fc-tension' : '')} key={index}>
      {tiles.map((tile, row) => {
        const { offset, fresh } = moves[row];
        const { symbol } = tile;
        const hit = frame.collect?.includes(tile.id) || step?.hits.includes(tile.id) || (phase === 'scatter' && symbol === 'bonus');
        const moving = (phase === 'drop' || phase === 'fall') && offset !== 0;
        const timing = plan && (upper ? { delay: row * plan.ridge, duration: plan.ridgeDuration } : plan.reels[index]);
        const delay = timing?.delay ?? (fresh ? frame.refillDelay ?? 0 : 0);
        const style = moving ? {
          '--from': upper ? `${offset * 100}%,0` : `0,${offset * 100}%`,
          animationDuration: (timing?.duration ?? (fresh ? duration - delay : duration * .78)) + 'ms',
          animationDelay: delay + 'ms',
        } as CSSProperties : undefined;
        const kind = symbol === 'wild' || symbol === 'bonus' ? 'special' : names[symbol] ? 'animal' : 'card';
        const portrait = !upper && kind === 'animal';
        const pulse = symbol === 'bonus' && plan?.start !== undefined && !suspense;
        return <div key={tile.id} style={style} data-symbol={symbol}
          className={'fc-tile fc-' + kind + (hit ? ' fc-hit' : '') + (moving ? ' fc-moving' : '') + (pulse ? ' fc-coin' : '')}>
          {portrait && (
            <img className="fc-habitat" src={sprite(symbol)} alt="" aria-hidden="true" draggable={false} />
          )}
          <img className={portrait ? 'fc-portrait' : undefined}
            src={sprite(symbol)} draggable={false} alt={names[symbol] ?? symbol.toUpperCase()} />
          {free && tile.factor > 1 && <b>{tile.factor}×</b>}
        </div>;
      })}
    </div>;
  }
  return <div className={'fc-panel fc-' + phase} style={{
    '--phase': duration + 'ms', '--tease': (plan?.start ?? 0) + 'ms',
  } as CSSProperties}>
    <div className="fc-counter">
      <span>{forms(board).toLocaleString('pt-PT')} FORMAS</span>
      {(step || (phase === 'apply' && !!frame.gain)) && <output className="fc-gain">+{gain}</output>}
      <strong className={frame.impact ? 'fc-impact' : ''}>{free ? 'Cascata · ' + frame.multiplier + '×' : 'Canyon Ways'}</strong>
    </div>
    <div className="fc-grid">
      {frame.collect && [board.ridge, ...board.reels].map((lane, i) =>
        lane.map((tile, row) => frame.collect?.includes(tile.id) && (
          <span key={tile.id} aria-hidden className="fc-flight" style={{
            '--x': ((i ? i - 1 : row + 1) + .5) * 100 / 6 + '%',
            '--y': (i ? 17 + 83 * (row + .5) / lane.length : 8.5) + '%',
          } as CSSProperties}><b>{tile.factor}×</b></span>
        )))}

      {lane(board.ridge, -1)}
      {board.reels.map(lane)}
      <Embers frame={frame} />
      {phase === 'drop' && <button type="button" className="fc-stop" aria-label="Parar rolos" onClick={stop} />}
    </div>
    {frame.award && (
      <div className="fc-award" role="status">
        <img src={freeSpinsBanner} alt="Jogadas grátis" />
        <small>{frame.scatterCount}</small>
        <strong>{free ? '+' : ''}{frame.award}</strong>
      </div>
    )}
  </div>;
}

export function Rules() {
  return <>
    <h2>Ferrão Canyon · 200.704 Formas</h2>
    <p>Seis rolos com 2 a 7 casas e uma faixa de quatro casas sobre os rolos 2 a 5.
      Uma rajada ocasional abre todos os rolos para 4 a 7 casas.</p>
    <p>Conta o percurso mais longo desde a esquerda, sem intervalos.
      Multiplica as ocorrências em cada rolo pelo valor da tabela e pela aposta base.</p>
    <table>
      <thead><tr><th>Símbolo</th>{[2,3,4,5,6].map(n => <th key={n}>{n}</th>)}</tr></thead>
      <tbody>{Object.entries(pays).map(([symbol, values]) => <tr key={symbol}>
        <th><img data-symbol={symbol} src={sprite(symbol)} alt="" />{names[symbol] ?? symbol.toUpperCase()}</th>
        {values.slice(2).map((pay,i) => <td key={i}>{pay ? pay.toLocaleString('pt-PT') + '×' : '–'}</td>)}
      </tr>)}</tbody>
    </table>
    <p>Os vencedores desaparecem. Os símbolos descem sem mudar a altura dos rolos e a faixa desliza para a esquerda.
      O Wild surge nos rolos 2 a 5 e substitui qualquer símbolo regular.</p>
    <p>As euros virtuais de bónus ficam nos rolos verticais durante as cascatas.
      A mesma tabela aplica-se à entrada natural e à compra.</p>
    <table>
      <thead><tr><th>Euros virtuais</th><th>Prémio</th><th>Jogadas grátis</th></tr></thead>
      <tbody>{Object.entries(scatterAwards).map(([count, award]) => (
        <tr key={count}><th>{count}</th><td>{award.pay}×</td><td>{award.spins}</td></tr>
      ))}</tbody>
    </table>
    <p>Nas jogadas grátis, três ou mais euros virtuais dão mais cinco jogadas sem limite de reativações.
      Se houver prémio nas cascatas, todos os Wilds dessa jogada multiplicam o acumulador por 2, 3 ou 5, uma única vez por símbolo. Os que ficam na grelha são recolhidos no fim.
      O acumulador aplica-se à soma das cascatas e volta a 1× a cada jogada.</p>
    <p>A Aposta Extra custa mais 25% e duplica a probabilidade de bónus.
      Desativa-a para comprar o bónus por 100×. Os prémios usam a aposta base.
      A ronda termina ao atingir 5.000×.</p>
  </>;
}
