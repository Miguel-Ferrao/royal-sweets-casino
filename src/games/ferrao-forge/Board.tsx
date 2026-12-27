import type { CSSProperties } from 'react';
import { formatCoins, formatCompactCoins } from '../../core/formatMoney';
import { art } from './assets';
import { FERRAO_FORGE_MOTION_TIMINGS } from './config/mathConfig';
import { isRegularSymbol, REGULAR_SYMBOL_META, SPECIAL_SYMBOL_META, type SymbolId } from './config/symbols';
import { fallDistance, type Frame } from './motion';

const GEM_SPARK_COLORS: Readonly<Record<SymbolId, string>> = {
  nexo_crm: '#ff3b5c',
  nexo_proposta: '#ffb72b',
  nexo_hub: '#6ee74b',
  nexo_wallet: '#38bdf8',
  nexo_connect: '#c084fc',
  nexo_growth: '#ff7b29',
  nexo_lite: '#22d3ee',
  wild: '#85bb39',
  bonus: '#fde436',
};

// Lightweight fixed 6-spark burst directions (GPU transform-only, 60fps on mobile)
const SPARK_ANGLES = [
  { dx: '-46%', dy: '-44%', rot: '-28deg', delay: '0ms' },
  { dx: '48%', dy: '-42%', rot: '32deg', delay: '20ms' },
  { dx: '-56%', dy: '4%', rot: '-64deg', delay: '35ms' },
  { dx: '56%', dy: '8%', rot: '60deg', delay: '15ms' },
  { dx: '-34%', dy: '48%', rot: '-120deg', delay: '40ms' },
  { dx: '38%', dy: '46%', rot: '115deg', delay: '25ms' },
] as const;

function hotSpotTierClass(val: number): string {
  if (val <= 0) return '';
  if (val <= 2) return 'hot hs-warm';
  if (val <= 5) return 'hot hs-molten';
  if (val <= 9) return 'hot hs-emerald';
  return 'hot hs-radiant';
}

/** First reel index that gets anticipation glow when 2+ BONUS symbols have already landed earlier. */
function findBonusTeaseStartCol(grid: readonly (readonly SymbolId[])[]): number {
  let seen = 0;
  for (let col = 0; col < grid.length; col++) {
    if (grid[col].includes('bonus')) {
      seen++;
      if (seen === 2 && col < grid.length - 1) return col + 1;
    }
  }
  return -1;
}

function Tile({ id }: { id: SymbolId }) {
  const meta = isRegularSymbol(id) ? REGULAR_SYMBOL_META[id] : SPECIAL_SYMBOL_META[id];
  return (
    <div className={'ff-sprite ' + id + ' tier-' + meta.tier} title={meta.name}>
      <img src={art[id]} alt={meta.name} draggable={false} />
    </div>
  );
}

export function Board({ frame }: { frame: Frame }) {
  const { phase, step, spin, turbo } = frame;
  const pace = FERRAO_FORGE_MOTION_TIMINGS[turbo ? 'turbo' : 'normal'];
  const grid = step
    ? phase === 'fall'
      ? step.gridAfter
      : step.gridBefore
    : phase === 'drop'
      ? spin.initialGrid
      : spin.finalGrid;
  const spots = step
    ? phase === 'win'
      ? step.hotSpotsBefore
      : step.hotSpotsAfter
    : phase === 'drop'
      ? spin.hotSpotsBefore
      : spin.hotSpotsAfter;
  const winners = phase === 'scatter' ? spin.scatter.positions : step?.explodedPositions;
  const teaseFromCol = phase === 'drop' && !turbo ? findBonusTeaseStartCol(spin.initialGrid) : -1;

  // Compute aggregate Hot Spot multiplier applied across the active tumble's winning lines
  const stepBestHotSpotMult = step
    ? step.lineWins.reduce((maxMult, w) => Math.max(maxMult, w.hotSpotSum > 0 ? w.hotSpotSum : 0), 0)
    : 0;
  const showFloatingWin = (phase === 'win' || phase === 'burst') && step && step.stepWin > 0;

  return (
    <div className={'ff-board ff-' + phase + (turbo ? ' ff-turbo' : '')} aria-label="Grelha de cinco rolos">
      {grid.map((column, col) => {
        const isTeaseReel = teaseFromCol >= 0 && col >= teaseFromCol;
        return (
          <div className={'ff-reel' + (isTeaseReel ? ' tease' : '')} key={col}>
            {column.map((id, row) => {
              const hit = phase !== 'fall' && Boolean(winners?.some(p => p.col === col && p.row === row));
              const hot = spots[col][row];
              const prevHot = step ? step.hotSpotsBefore[col][row] : hot;
              const leveledUp = phase === 'burst' && hit && hot > prevHot;
              const distance = phase === 'drop' ? 3 : phase === 'fall' && step ? fallDistance(step, col, row) : 0;
              const rowStagger = phase === 'drop' ? (2 - row) * (turbo ? 10 : 24) : phase === 'fall' && distance > 0 ? (2 - row) * (turbo ? 8 : 18) : 0;
              const style = {
                '--from': -distance * 100 + '%',
                '--delay': (phase === 'drop' ? col * pace.colStagger + rowStagger : rowStagger) + 'ms',
                '--ms': (phase === 'drop' ? pace.dropDuration : frame.duration) + 'ms',
                '--gem-color': GEM_SPARK_COLORS[id],
              } as CSSProperties;
              const tileAnimClass =
                phase === 'drop' || (phase === 'fall' && distance > 0)
                  ? 'ff-tile ff-tile-falling'
                  : 'ff-tile';

              return (
                <div
                  key={row}
                  className={
                    'ff-cell ' +
                    hotSpotTierClass(hot) +
                    (hit ? ' hit' : '') +
                    (leveledUp ? ' hs-levelup' : '')
                  }
                  style={style}
                >
                  <div
                    key={`${spin.mode}-${spin.spinIndex}-${phase}-${step?.tumbleIndex ?? 0}`}
                    className={tileAnimClass}
                  >
                    <Tile id={id} />
                  </div>

                  {phase === 'burst' && hit && (
                    <div className="ff-sparks" aria-hidden="true">
                      {SPARK_ANGLES.map((sp, i) => (
                        <i
                          key={i}
                          style={
                            {
                              '--dx': sp.dx,
                              '--dy': sp.dy,
                              '--rot': sp.rot,
                              '--sdelay': sp.delay,
                            } as CSSProperties
                          }
                        />
                      ))}
                    </div>
                  )}

                  {leveledUp && (
                    <span className="ff-hs-delta" aria-hidden="true">
                      +1×
                    </span>
                  )}

                  {hot > 0 && <b className="ff-hot">{hot}×</b>}
                </div>
              );
            })}
          </div>
        );
      })}

      {phase === 'win' && step && (
        <svg className="ff-lines" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true">
          {step.lineWins.map(w => (
            <polyline
              key={w.lineNumber}
              points={w.positions.map(p => [p.col * 100 + 50, p.row * 100 + 50].join(',')).join(' ')}
            />
          ))}
        </svg>
      )}

      {showFloatingWin && step && (
        <div
          key={`fw-${step.tumbleIndex}`}
          className="ff-float-win"
          aria-hidden="true"
          title={formatCoins(step.stepWin)}
        >
          <span className="ff-float-win-amt">+{formatCompactCoins(step.stepWin)}</span>
          {stepBestHotSpotMult > 1 && (
            <span className="ff-float-win-mult">×{stepBestHotSpotMult}</span>
          )}
        </div>
      )}
    </div>
  );
}
