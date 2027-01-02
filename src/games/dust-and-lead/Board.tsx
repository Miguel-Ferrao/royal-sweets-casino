import { formatCompactCoins } from '../../core/formatMoney';
import {
  GRID_COLS,
  GRID_ROWS,
  WANTED_SYMBOLS,
} from '../wanted-dead-or-a-wild/config/symbols';
import type {
  CollectCell,
  DuelReelResult,
  Grid,
  GridPosition,
  LineWin,
} from '../wanted-dead-or-a-wild/engine/types';
import { DUEL_REEL_ART, SYMBOL_ART } from './assets';
import { collectBlurStrip, paylineSvgPoints, spinBlurStrip } from './motion';

export type ReelMotion = 'still' | 'spin' | 'land';
export type DuelAnimPhase = 'hidden' | 'expanding' | 'aim' | 'shot' | 'locked';

export interface ActiveDuelDisplay {
  readonly result: DuelReelResult;
  readonly phase: DuelAnimPhase;
}

export interface BoardProps {
  /** Standard 5×5 symbol grid (Base, Train Robbery, High Noon Duel, Dead Showdown). */
  grid: Grid;
  /** Optional Dead Man's Hand Phase 1 collect grid (renders dead/wild/multiplier cells). */
  collectGrid?: CollectCell[][] | null;
  /** Highlighted collect cells (newly landed Wilds / Multipliers in Phase 1). */
  collectHighlightCells?: readonly GridPosition[];
  reelStates: readonly ReelMotion[];
  tensionReels: readonly number[];
  turbo: boolean;
  allowVsInStrip?: boolean;
  /** Expanded DuelReels™ currently displayed on columns. */
  activeDuels: readonly ActiveDuelDisplay[];
  /** Sticky wild coordinates (Iron Rail Robbery) or placed wilds (Dead Man's Hand Showdown). */
  stickyWilds?: readonly GridPosition[];
  freshStickyWilds?: readonly GridPosition[];
  stickyBadgeText?: string;
  /** Highlighted cells and active winning line. */
  hitCells: readonly GridPosition[];
  scatterCells?: readonly GridPosition[];
  activeLineWin?: LineWin | null;
  /** Optional Showdown global multiplier badge shown alongside active line wins. */
  showdownMultiplier?: number;
  calloutText?: string;
  /** Summed VS multipliers on active winning line (when 2+ expanded VS reels cross it). */
  vsSumBadges?: readonly number[];
  /** Shake the cabinet slightly during duel shots. */
  shake?: boolean;
  /** Optional tap/click callback on stage (used to skip win count-up immediately). */
  onStageTap?: () => void;
}

function posSet(list: readonly GridPosition[] | undefined): Set<string> {
  const s = new Set<string>();
  if (!list) return s;
  for (const p of list) s.add(`${p.col},${p.row}`);
  return s;
}

function DeadCellPlate() {
  return (
    <div className="dl-dead-cell" data-collect="dead" aria-label="Célula inativa">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M32 10 C22 24 12 28 12 38 C12 45 18 49 24 47 C27 46 29 44 30 42 L26 54 H38 L34 42 C35 44 37 46 40 47 C46 49 52 45 52 38 C52 28 42 24 32 10 Z"
          fill="#6f5c4a"
        />
        <line x1="12" y1="12" x2="52" y2="52" stroke="#9a7b5c" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="52" y1="12" x2="12" y2="52" stroke="#9a7b5c" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Board({
  grid,
  collectGrid = null,
  collectHighlightCells,
  reelStates,
  tensionReels,
  turbo,
  allowVsInStrip = true,
  activeDuels,
  stickyWilds,
  freshStickyWilds,
  stickyBadgeText = 'FIXO',
  hitCells,
  scatterCells,
  activeLineWin = null,
  showdownMultiplier = 0,
  calloutText = '',
  vsSumBadges = [],
  shake = false,
  onStageTap,
}: BoardProps) {
  const stickySet = posSet(stickyWilds);
  const freshSet = posSet(freshStickyWilds);
  const collectHitSet = posSet(collectHighlightCells);
  const hitSet = posSet(hitCells);
  const scatterSet = posSet(scatterCells);
  const tensionSet = new Set(tensionReels);
  const duelByCol = new Map(activeDuels.map((d) => [d.result.reel, d]));
  const hasFocusHighlight = hitSet.size > 0;

  return (
    <div
      className={`dl-stage${shake ? ' dl-stage-shake' : ''}`}
      onClick={onStageTap}
    >
      <div className="dl-board" role="grid" aria-label="Grelha 5 por 5 Dust & Lead">
        {Array.from({ length: GRID_COLS }, (_, col) => {
          const motion = reelStates[col] ?? 'still';
          const isSpinning = motion === 'spin';
          const isLanding = motion === 'land';
          const isTension = tensionSet.has(col) && isSpinning;
          const duel = duelByCol.get(col);
          const showDuel = duel && duel.phase !== 'hidden';

          return (
            <div
              key={col}
              data-reel={col}
              className={
                'dl-reel' +
                (isLanding ? ' dl-reel-land' : '') +
                (isTension ? ' dl-reel-tension' : '')
              }
            >
              {/* Spinning motion strip (standard symbols OR Dead Man's Hand collect plates) */}
              {isSpinning && !collectGrid && (
                <div className={'dl-spin-strip' + (turbo ? ' dl-turbo-strip' : '')} aria-hidden="true">
                  {spinBlurStrip(col, allowVsInStrip).map((sym, idx) => (
                    <img key={idx} src={SYMBOL_ART[sym]} alt="" draggable={false} />
                  ))}
                </div>
              )}
              {isSpinning && collectGrid && (
                <div className={'dl-spin-strip' + (turbo ? ' dl-turbo-strip' : '')} aria-hidden="true">
                  {collectBlurStrip(col).map((kind, idx) =>
                    kind === 'wild' ? (
                      <img key={idx} src={SYMBOL_ART.wild} alt="" draggable={false} />
                    ) : kind === 'mult' ? (
                      <div key={idx} className="dl-collect-strip-mult">
                        +×
                      </div>
                    ) : (
                      <div key={idx} className="dl-collect-strip-dead" />
                    ),
                  )}
                </div>
              )}

              {Array.from({ length: GRID_ROWS }, (_, row) => {
                const key = `${col},${row}`;
                const isSticky = stickySet.has(key);
                const isFresh = freshSet.has(key);
                const isHit = hitSet.has(key);
                const isScatter = scatterSet.has(key);

                if (collectGrid) {
                  const cell = collectGrid[col]?.[row] ?? { kind: 'dead' };
                  const isCollectGlow = collectHitSet.has(key) && cell.kind !== 'dead';
                  return (
                    <div
                      key={row}
                      data-cell={key}
                      className={
                        'dl-cell' +
                        (cell.kind !== 'dead' && !isSpinning ? ' dl-cell-sticky-fresh' : '') +
                        (isCollectGlow ? ' dl-cell-collect-glow' : '')
                      }
                      style={isSpinning ? { opacity: 0.12 } : undefined}
                    >
                      {cell.kind === 'dead' ? (
                        <DeadCellPlate />
                      ) : cell.kind === 'wild' ? (
                        <>
                          <img src={SYMBOL_ART.wild} alt="Wild recolhido" draggable={false} />
                          <span className="dl-sticky-tag">+1 WILD</span>
                        </>
                      ) : (
                        <div className="dl-collect-mult" data-collect="multiplier">
                          <span className="dl-collect-mult-val">+{cell.value}×</span>
                          <span className="dl-collect-mult-sub">MULT</span>
                        </div>
                      )}
                    </div>
                  );
                }

                const sym = isSticky ? 'wild' : grid[col]?.[row] ?? '10';
                const dim = hasFocusHighlight && !isHit && !showDuel;

                return (
                  <div
                    key={row}
                    data-cell={key}
                    data-symbol={sym}
                    className={
                      'dl-cell' +
                      (isHit ? ' dl-cell-hit' : '') +
                      (isScatter ? ' dl-cell-scatter' : '') +
                      (isSticky ? ' dl-cell-sticky' : '') +
                      (isFresh ? ' dl-cell-sticky-fresh' : '') +
                      (dim ? ' dl-cell-dim' : '')
                    }
                    style={isSpinning && !isSticky ? { opacity: 0.12 } : undefined}
                  >
                    <img
                      src={SYMBOL_ART[sym]}
                      alt={WANTED_SYMBOLS[sym].name}
                      draggable={false}
                    />
                    {isSticky && <span className="dl-sticky-tag">{stickyBadgeText}</span>}
                  </div>
                );
              })}

              {/* Expanded 1×5 DuelReels™ Overlay */}
              {showDuel && (
                <div
                  data-duel-reel={col}
                  data-duel-phase={duel.phase}
                  data-duel-winner={duel.result.winner ?? ''}
                  data-duel-multiplier={duel.result.multiplier}
                  className={
                    'dl-duel-col' + (duel.phase === 'locked' ? ' dl-duel-col-locked' : '')
                  }
                >
                  <img
                    src={DUEL_REEL_ART}
                    alt={`DuelReel ${duel.result.multiplier}×`}
                    className="dl-duel-art"
                    draggable={false}
                  />

                  {/* Top Gunslinger (Outlaw) */}
                  <div
                    className={
                      'dl-duelist-badge dl-duelist-top' +
                      (duel.phase === 'aim' ? ' dl-duelist-aim' : '') +
                      (duel.phase === 'locked'
                        ? duel.result.winner === 'outlaw'
                          ? ' dl-duelist-won'
                          : ' dl-duelist-lost'
                        : '')
                    }
                  >
                    <span className="dl-duelist-role">Bandido</span>
                    <span className="dl-duelist-mult">{duel.result.outlawMultiplier}×</span>
                  </div>

                  {/* Bottom Gunslinger (Sheriff) */}
                  <div
                    className={
                      'dl-duelist-badge dl-duelist-bottom' +
                      (duel.phase === 'aim' ? ' dl-duelist-aim' : '') +
                      (duel.phase === 'locked'
                        ? duel.result.winner === 'sheriff'
                          ? ' dl-duelist-won'
                          : ' dl-duelist-lost'
                        : '')
                    }
                  >
                    <span className="dl-duelist-role">Xerife</span>
                    <span className="dl-duelist-mult">{duel.result.sheriffMultiplier}×</span>
                  </div>

                  {/* Gunshot Muzzle Flash */}
                  {duel.phase === 'shot' && <div className="dl-duel-flash" aria-hidden="true" />}

                  {/* Locked Winning Multiplier Crest */}
                  {duel.phase === 'locked' && (
                    <div className="dl-duel-crest">
                      <strong>{duel.result.multiplier}×</strong>
                      <span>WILD</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Active Winning Payline SVG */}
        {activeLineWin && !collectGrid && (
          <svg
            className="dl-paylines-svg"
            viewBox="0 0 500 500"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              className="dl-payline-glow"
              points={paylineSvgPoints(activeLineWin.lineIndex, activeLineWin.count)}
            />
            <polyline
              className="dl-payline-core"
              points={paylineSvgPoints(activeLineWin.lineIndex, activeLineWin.count)}
            />
          </svg>
        )}

        {/* Win Line & Multi-VS Sum Callout */}
        {(calloutText || activeLineWin) && (
          <div className="dl-callout" aria-live="polite">
            {activeLineWin ? (
              <>
                <span>
                  Linha {activeLineWin.lineIndex + 1} · {activeLineWin.count}×{' '}
                  {WANTED_SYMBOLS[activeLineWin.symbol].name}
                </span>
                {vsSumBadges.length > 1 ? (
                  <span className="dl-callout-vs-sum">
                    VS {vsSumBadges.map((m) => `${m}×`).join(' + ')} = {activeLineWin.vsMultiplierSum}×
                  </span>
                ) : activeLineWin.vsMultiplierSum > 0 ? (
                  <span className="dl-callout-vs-sum">VS {activeLineWin.vsMultiplierSum}×</span>
                ) : null}
                {showdownMultiplier > 1 && (
                  <span className="dl-callout-vs-sum">×{showdownMultiplier} SHOWDOWN</span>
                )}
                <span className="text-[#fde68a]">
                  {formatCompactCoins(activeLineWin.totalPayout)}
                </span>
              </>
            ) : (
              <span>{calloutText}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
