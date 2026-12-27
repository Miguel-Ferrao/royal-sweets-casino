import type { CSSProperties } from 'react';
import { art } from './assets';
import { FERRAO_FORGE_MOTION_TIMINGS } from './config/mathConfig';
import { isRegularSymbol, REGULAR_SYMBOL_META, SPECIAL_SYMBOL_META, type SymbolId } from './config/symbols';
import { fallDistance, type Frame } from './motion';

function Tile({ id }: { id: SymbolId }) {
  const meta = isRegularSymbol(id) ? REGULAR_SYMBOL_META[id] : SPECIAL_SYMBOL_META[id];
  return <div className={'ff-sprite ' + id + ' tier-' + meta.tier} title={meta.name}>
    <img src={art[id]} alt={meta.name} draggable={false} />
  </div>;
}

export function Board({ frame }: { frame: Frame }) {
  const { phase, step, spin, turbo } = frame;
  const pace = FERRAO_FORGE_MOTION_TIMINGS[turbo ? 'turbo' : 'normal'];
  const grid = step ? phase === 'fall' ? step.gridAfter : step.gridBefore :
    phase === 'drop' ? spin.initialGrid : spin.finalGrid;
  const spots = step ? phase === 'win' ? step.hotSpotsBefore : step.hotSpotsAfter :
    phase === 'drop' ? spin.hotSpotsBefore : spin.hotSpotsAfter;
  const winners = phase === 'scatter' ? spin.scatter.positions : step?.explodedPositions;
  return <div className={'ff-board ff-' + phase} aria-label="Grelha de cinco rolos">
    {grid.map((column, col) => <div className="ff-reel" key={col}>
      {column.map((id, row) => {
        const hit = phase !== 'fall' && winners?.some(p => p.col === col && p.row === row);
        const hot = spots[col][row];
        const distance = phase === 'drop' ? 3 : phase === 'fall' && step ? fallDistance(step, col, row) : 0;
        const style = {
          '--from': -distance * 100 + '%',
          '--delay': (phase === 'drop' ? col * pace.colStagger : 0) + 'ms',
          '--ms': (phase === 'drop' ? pace.dropDuration : frame.duration) + 'ms',
        } as CSSProperties;
        return <div key={row} className={'ff-cell' + (hit ? ' hit' : '') + (hot ? ' hot' : '')} style={style}>
          <div key={phase} className="ff-tile"><Tile id={id} /></div>
          {hot > 0 && <b className="ff-hot">{hot}×</b>}
        </div>;
      })}
    </div>)}
    {phase === 'win' && step && <svg className="ff-lines" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden>
      {step.lineWins.map(w => <polyline key={w.lineNumber} points={w.positions.map(p =>
        [p.col * 100 + 50, p.row * 100 + 50].join(',')).join(' ')} />)}
    </svg>}
  </div>;
}
