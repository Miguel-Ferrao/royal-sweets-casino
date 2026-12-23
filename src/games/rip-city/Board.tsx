import type { CSSProperties } from 'react';
import type { RipSpin } from './engine';
import { FS, LINES, symbols } from './math';
import type { reelStops } from './motion';

import { images, stretched } from './assets';

const idle = [7, 1, 6, 3, 9, 4, 8, 0, 5, 2, 6, 3, 11, 1, 7, 0, 9, 2, 4, 6, 8, 5, 1, 10, 3];
export type Phase = 'rolling' | 'landed' | 'expand' | 'won';

export function Board({
  result,
  phase,
  active,
  line,
  stops,
  stopped,
  cats,
}: {
  result?: RipSpin;
  phase: Phase;
  active: number;
  line: number;
  stops: ReturnType<typeof reelStops>;
  stopped: number;
  cats: RipSpin['newExpandingWilds'];
}) {
  const grid = result?.grid ?? idle;
  const lines = phase === 'won' && result ? result.lines : [];
  const hit = lines[line];
  const anticipating = phase === 'rolling' && stops[stopped - 1]?.scatters >= 2;
  const expanded = phase === 'expand' || phase === 'won';
  return (
    <div className="rc-frame">
      <div className={'rc-grid rc-' + phase}>
        {[0, 1, 2, 3, 4].map((reel) => {
          const cat = expanded && cats.find((c) => c.reel === reel);
          return (
            <div
              key={reel}
              style={
                {
                  '--cycles': stops[reel]?.cycles,
                  '--strip-cycle': stops[reel] && stops[reel].cycle + 'ms',
                } as CSSProperties
              }
              className={
                'rc-reel' +
                (active & (1 << reel) ? ' rc-lit' : '') +
                (anticipating && reel === stopped ? ' rc-anticipating' : '')
              }
            >
              <div className="rc-strip">
                {grid.slice(reel * 5, reel * 5 + 5).map((id, row) => {
                  const paid = lines.some((l) => reel < l.count && LINES[l.line][reel] === row);
                  return (
                    <div
                      key={row}
                      className={
                        'rc-cell' +
                        (paid ? ' rc-hit' : '') +
                        (anticipating && reel < stopped && id === FS ? ' rc-scatter' : '')
                      }
                    >
                      {(!cat || row < cat.row) && (
                        <img draggable={false} src={images[id]} alt={symbols[id]} />
                      )}
                    </div>
                  );
                })}
                {phase === 'rolling' &&
                  [0, 1].map((copy) =>
                    idle.slice(reel * 5, reel * 5 + 5).map((id, row) => (
                      <div key={'tail' + copy + row} className="rc-cell" aria-hidden="true">
                        <img alt="" src={images[id]} />
                      </div>
                    ))
                  )}
              </div>
              {cat && (
                <div
                  className={'rc-cat' + (cat.multiplier > 1 ? ' rc-charge' : '')}
                  style={
                    {
                      top: cat.row * 20 + '%',
                      // Relative CSS variables otherwise resolve against the compiled stylesheet.
                      '--cat': 'url("' + new URL(stretched, document.baseURI).href + '")',
                    } as CSSProperties
                  }
                >
                  <div />
                  <div />
                  <div />
                  {cat.multiplier > 1 && <strong>{cat.multiplier}×</strong>}
                </div>
              )}
            </div>
          );
        })}
        {hit && (
          <svg className="rc-line" viewBox="0 0 100 100" aria-hidden="true">
            <polyline
              points={LINES[hit.line]
                .slice(0, hit.count)
                .map((row, i) => 10 + 20 * i + ',' + (10 + 20 * row))
                .join(' ')}
            />
          </svg>
        )}
      </div>
    </div>
  );
}
