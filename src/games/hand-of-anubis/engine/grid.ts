import { MATH_CONFIG, MIN_CLUSTER_SIZE } from '../config/mathConfig';
import { PAYING_SYMBOLS, isSoulOrb } from '../config/symbols';
import type { PayingSymbolId } from '../config/symbols';
import type {
  Cell,
  CellFall,
  CellSpawn,
  Cluster,
  ColumnState,
  Grid,
  GridPosition,
  PlayMode,
  SpawnedSymbol,
  SymbolFill,
} from './types';

/** Key of a grid position: `${col}:${row}`. */
export const posKey = (col: number, row: number): string => `${col}:${row}`;

/** Deep copy of a grid (new column arrays and new cell objects). */
export function cloneGrid(grid: Grid): Grid {
  return grid.map((column) => column.map((cell) => ({ ...cell })));
}

function comparePositions(a: GridPosition, b: GridPosition): number {
  return a.col !== b.col ? a.col - b.col : a.row - b.row;
}

const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

/**
 * Clusters of a grid, without the PRNG. For each paying symbol `s`: orthogonal components
 * over cells that are `s` or a Wild (Soul Orb, base game only; Underworld grids have no
 * Wilds, so their clusters are same-symbol only). A component pays with ≥ MIN_CLUSTER_SIZE
 * cells; it always has ≥ 1 `s` because BFS only starts on `s`, so Wild-only groups never pay.
 * `visited` is local to each symbol, so one Wild can join clusters of different symbols.
 * Order: PAYING_SYMBOLS order, then the first position (col, row) of each cluster.
 */
export function findClusters(grid: Grid): Cluster[] {
  const result: Cluster[] = [];
  const cols = grid.length;

  for (const symbol of PAYING_SYMBOLS) {
    const visited = new Set<string>();
    const found: Cluster[] = [];

    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < grid[col].length; row++) {
        if (grid[col][row].symbol !== symbol || visited.has(posKey(col, row))) continue;

        const positions: GridPosition[] = [];
        const queue: GridPosition[] = [{ col, row }];
        visited.add(posKey(col, row));
        while (queue.length > 0) {
          const current = queue.shift() as GridPosition;
          positions.push(current);
          for (const [dc, dr] of NEIGHBOURS) {
            const nc = current.col + dc;
            const nr = current.row + dr;
            if (nc < 0 || nc >= cols || nr < 0 || nr >= grid[nc].length) continue;
            const key = posKey(nc, nr);
            if (visited.has(key)) continue;
            const neighbour = grid[nc][nr].symbol;
            if (neighbour === symbol || isSoulOrb(neighbour)) {
              visited.add(key);
              queue.push({ col: nc, row: nr });
            }
          }
        }

        if (positions.length < MIN_CLUSTER_SIZE) continue;
        positions.sort(comparePositions);
        found.push(buildCluster(grid, symbol, positions));
      }
    }

    found.sort((a, b) => comparePositions(a.positions[0], b.positions[0]));
    result.push(...found);
  }

  return result;
}

function buildCluster(grid: Grid, symbol: PayingSymbolId, positions: GridPosition[]): Cluster {
  const symbolPositions: GridPosition[] = [];
  const wildPositions: GridPosition[] = [];
  for (const p of positions) {
    if (grid[p.col][p.row].symbol === symbol) symbolPositions.push(p);
    else wildPositions.push(p);
  }
  return { symbol, positions, size: positions.length, symbolPositions, wildPositions };
}

/** Cells matching `pred`, in (col, row) order. */
export function findCells(
  grid: Grid,
  pred: (c: Cell) => boolean,
): Array<GridPosition & { cell: Cell }> {
  const out: Array<GridPosition & { cell: Cell }> = [];
  for (let col = 0; col < grid.length; col++) {
    for (let row = 0; row < grid[col].length; row++) {
      const cell = grid[col][row];
      if (pred(cell)) out.push({ col, row, cell });
    }
  }
  return out;
}

/** New cell from a fill result: Soul Orbs start at 1x; `modifierValue` is kept when present. */
export function createCell(uid: number, spawned: SpawnedSymbol): Cell {
  const cell: Cell = { uid, symbol: spawned.symbol };
  if (isSoulOrb(spawned.symbol)) cell.orbMultiplier = 1;
  if (spawned.modifierValue !== undefined) cell.modifierValue = spawned.modifierValue;
  return cell;
}

/** Scatter positions in (col, row) order. */
export function findScatters(grid: Grid): GridPosition[] {
  return findCells(grid, (c) => c.symbol === 'scatter').map(({ col, row }) => ({ col, row }));
}

/**
 * Removes the cells in `removed` (keys from `posKey`), drops the survivors of each column to
 * the bottom keeping their order, and fills the empty top rows with `fill`, bottom to top
 * (spawnRow = toRow − emptySlots, as in Sweet Bonanza). New cells take uids from `nextUid`.
 * Each fill request carries `redOrbOnGrid` / `blueOrbOnGrid` (orbs that survive the removal
 * plus orbs spawned earlier in this call). Soul Orbs spawn at 1x. Does not mutate `grid`.
 */
export function applyGravity(
  grid: Grid,
  removed: ReadonlySet<string>,
  fill: SymbolFill,
  nextUid: number,
  mode: PlayMode,
  columns?: readonly ColumnState[],
): { grid: Grid; falls: CellFall[]; spawns: CellSpawn[]; nextUid: number } {
  const falls: CellFall[] = [];
  const spawns: CellSpawn[] = [];
  const nextGrid: Grid = [];
  let uid = nextUid;

  // Soul Orbs that stay on the grid; updated as this step's spawns create orbs, so the fill
  // never receives a request that would allow a second red/blue orb (base game, max 1 each).
  let redOrbs = 0;
  let blueOrbs = 0;
  for (let col = 0; col < grid.length; col++) {
    for (let row = 0; row < grid[col].length; row++) {
      if (removed.has(posKey(col, row))) continue;
      const symbol = grid[col][row].symbol;
      if (symbol === 'red_orb') redOrbs += 1;
      else if (symbol === 'blue_orb') blueOrbs += 1;
    }
  }

  for (let col = 0; col < grid.length; col++) {
    const rows = grid[col].length;
    const survivors: Array<{ cell: Cell; fromRow: number }> = [];
    for (let row = 0; row < rows; row++) {
      if (!removed.has(posKey(col, row))) survivors.push({ cell: grid[col][row], fromRow: row });
    }

    const emptySlots = rows - survivors.length;
    const nextColumn: Cell[] = new Array<Cell>(rows);
    let columnHasScatter = false;
    let columnActive = mode === 'underworld' && columns?.[col]?.active === true;

    for (let i = 0; i < survivors.length; i++) {
      const toRow = emptySlots + i;
      const { cell, fromRow } = survivors[i];
      nextColumn[toRow] = { ...cell };
      if (cell.symbol === 'scatter') columnHasScatter = true;
      if (mode === 'underworld' && cell.symbol === 'green_orb') columnActive = true;
      if (fromRow !== toRow) {
        falls.push({ uid: cell.uid, col, fromRow, toRow, symbol: cell.symbol });
      }
    }

    for (let toRow = emptySlots - 1; toRow >= 0; toRow--) {
      const spawned = fill({
        col,
        toRow,
        mode,
        columnHasScatter,
        redOrbOnGrid: redOrbs >= MATH_CONFIG.maxRedOrbsOnGrid,
        blueOrbOnGrid: blueOrbs >= MATH_CONFIG.maxBlueOrbsOnGrid,
        columnActive,
        ...(mode === 'underworld' && {
          verticalNeighbour: nextColumn[toRow + 1]?.symbol,
          horizontalNeighbour: nextGrid[col - 1]?.[toRow]?.symbol,
        }),
      });
      if (spawned.symbol === 'red_orb') redOrbs += 1;
      else if (spawned.symbol === 'blue_orb') blueOrbs += 1;
      if (spawned.symbol === 'scatter') columnHasScatter = true;
      if (mode === 'underworld' && spawned.symbol === 'green_orb') columnActive = true;
      nextColumn[toRow] = createCell(uid, spawned);

      const spawn: CellSpawn = {
        uid,
        col,
        toRow,
        spawnRow: toRow - emptySlots,
        symbol: spawned.symbol,
      };
      if (spawned.modifierValue !== undefined) spawn.modifierValue = spawned.modifierValue;
      spawns.push(spawn);
      uid += 1;
    }

    nextGrid.push(nextColumn);
  }

  return { grid: nextGrid, falls, spawns, nextUid: uid };
}
