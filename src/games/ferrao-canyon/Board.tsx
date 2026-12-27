import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { forms, pays, type Tile } from './engine';
import type { Frame } from './motion';
import freeSpinsBanner from './assets/banner-freespins.webp';

const art = import.meta.glob<string>('./assets/sym-*.webp', { eager: true, import: 'default' });
const sprite = (symbol: string) => art['./assets/sym-' + symbol + '.webp'];
const names: Record<string, string> = {
  buffalo: 'Búfalo', eagle: 'Águia', cougar: 'Puma', moose: 'Alce', wolf: 'Lobo',
  wild: 'Wild', bonus: 'Bónus',
};

export function Board({ frame, free }: { frame: Frame; free: boolean }) {
  const { board, from, phase, step, duration } = frame;
  const panel = useRef<HTMLDivElement>(null);
  const counter = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (phase !== 'burst' || !counter.current || !panel.current) return;
    const target = counter.current.getBoundingClientRect();
    for (const badge of panel.current.querySelectorAll('.fc-hit b')) {
      const start = badge.getBoundingClientRect();
      const x = target.x + target.width / 2 - start.x - start.width / 2;
      const y = target.y + target.height / 2 - start.y - start.height / 2;
      badge.animate([{ transform: 'scale(1.3)' }, { transform: 'translate(' + x + 'px,' + y + 'px)', opacity: 0 }],
        { duration, easing: 'ease-in', fill: 'forwards' });
    }
  }, [frame, duration, phase]);

  function lane(tiles: Tile[], index: number) {
    const upper = index === -1;
    const previous = upper ? from?.ridge : from?.reels[index];
    const incoming = tiles.filter(t => !previous?.some(p => p.id === t.id)).length;
    return <div className={upper ? 'fc-ridge' : 'fc-reel'} key={index}>
      {tiles.map((tile, row) => {
        const before = previous?.findIndex(p => p.id === tile.id) ?? -1;
        const offset = before < 0 ? (upper ? incoming : -incoming) : before - row;
        const hit = step?.hits.includes(tile.id) || (phase === 'scatter' && tile.symbol === 'bonus');
        const moving = (phase === 'drop' || phase === 'fall') && offset;
        const style = {
          '--offset': upper ? `${offset * 100}%,0` : `0,calc(${offset * 100}% + ${offset} * var(--tile-gap))`,
          animationDuration: duration * .72 + 'ms',
          animationDelay: Math.max(0, index) * duration * .045 + 'ms',
        } as CSSProperties;
        return <div key={tile.id} style={style}
          className={'fc-tile' + (hit ? ' fc-hit' : '') + (moving ? ' fc-moving' : '')}>
          <img src={sprite(tile.symbol)} draggable={false} alt={names[tile.symbol] ?? tile.symbol.toUpperCase()} />
          {free && tile.factor > 1 && <b>{tile.factor}×</b>}
        </div>;
      })}
    </div>;
  }
  return <div ref={panel} className={'fc-panel fc-' + phase}>
    <div className="fc-counter">
      <span>{forms(board).toLocaleString('fr-FR')} FORMAS</span>
      <strong ref={counter}>{free ? 'Cascata · ' + frame.multiplier + '×' : 'Canyon Ways'}</strong>
    </div>
    <div className="fc-grid">
      {lane(board.ridge, -1)}
      {board.reels.map(lane)}
    </div>
    {frame.award && (
      <div className="fc-award" role="status">
        <img src={freeSpinsBanner} alt="Jogadas grátis" />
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
        <th><img src={sprite(symbol)} alt="" />{names[symbol] ?? symbol.toUpperCase()}</th>
        {values.slice(2).map((pay,i) => <td key={i}>{pay ? pay.toLocaleString('pt-PT') + '×' : '–'}</td>)}
      </tr>)}</tbody>
    </table>
    <p>Os vencedores desaparecem. Os símbolos descem sem mudar a altura dos rolos e a faixa desliza para a esquerda.
      O Wild surge nos rolos 2 a 5 e substitui qualquer símbolo regular.</p>
    <p>As moedas de bónus ficam nos rolos verticais durante as cascatas.
      4, 5 ou 6 moedas pagam 5×, 20× ou 100× e dão 12, 17 ou 22 jogadas grátis, respetivamente.</p>
    <p>Nas jogadas grátis, três ou mais moedas dão mais cinco jogadas sem limite de reativações.
      Cada Wild vencedor multiplica o acumulador por 2, 3 ou 5 uma vez.
      O acumulador aplica-se à soma das cascatas e volta a 1× a cada jogada.</p>
    <p>A Aposta Extra custa mais 25% e duplica a probabilidade de bónus.
      Desativa-a para comprar o bónus por 100×. Os prémios usam a aposta base.
      A ronda termina ao atingir 5.000×.</p>
  </>;
}
