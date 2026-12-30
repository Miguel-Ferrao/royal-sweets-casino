import gsap from 'gsap';
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCompactCoins } from '../../../core/types/game';
import { LE_BANDIT_COLS, LE_BANDIT_ROWS } from '../config/mathConfig';
import {
  LE_BANDIT_SYMBOLS,
  type LeBanditRevealId,
  type LeBanditSymbolId,
} from '../config/symbols';
import type {
  GoldenFeatureResult,
  LeBanditSpinResult,
} from '../engine/LeBanditEngine';
import type { EffectsLayer } from './EffectsLayer';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export interface LeBanditBoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type MascotMood = 'idle' | 'win' | 'rainbow' | 'big_win';

export interface LeBanditPlaybackCallbacks {
  onCascadeWin?: (stepIndex: number, stepWin: number, cumulativeWin: number) => void;
  onGoldenFeatureWin?: (featureWin: number, totalSpinWin: number) => void;
  onMascotMood?: (mood: MascotMood) => void;
  onAnticipationChange?: (active: boolean) => void;
}

interface GridTile {
  symbol: LeBanditSymbolId;
  wrap: Container;
  sprite: Sprite;
  winOutline: Graphics;
  baseScale: number;
}

interface RevealBadgeTile {
  type: LeBanditRevealId;
  value: number;
  wrap: Container;
  sprite: Sprite;
  label: Text;
  baseScale: number;
}

function formatMultBadge(v: number): string {
  const clean = roundCoinAmount(v);
  if (Number.isInteger(clean)) return `×${clean}`;
  return `×${clean.toFixed(1)}`;
}

/**
 * 6x5 Cluster Pays + Super Cascade + Golden Squares WebGL Renderer for Le Bandit.
 */
export class GridRenderer {
  public readonly container: Container;
  private readonly clipMask: Graphics;
  private readonly cellBgLayer: Container;
  private readonly goldenSquaresLayer: Container;
  private readonly tilesLayer: Container;
  private readonly revealLayer: Container;

  private readonly symTextures: Record<LeBanditSymbolId, Texture>;
  private readonly revealTextures: Record<LeBanditRevealId, Texture>;
  private readonly effects: EffectsLayer;

  private board: LeBanditBoardRect = { x: 0, y: 0, width: 756, height: 560 };
  private cellBgs: Graphics[][] = [];
  private goldenCellsGfx: Graphics[][] = [];
  private goldenActive: boolean[][] = Array.from({ length: LE_BANDIT_COLS }, () =>
    new Array<boolean>(LE_BANDIT_ROWS).fill(false)
  );
  private tiles: (GridTile | null)[][] = [];
  private revealTiles = new Map<string, RevealBadgeTile>();
  private activeTweens: (gsap.core.Tween | gsap.core.Timeline)[] = [];
  private idleTime = 0;

  constructor(
    symTextures: Record<LeBanditSymbolId, Texture>,
    revealTextures: Record<LeBanditRevealId, Texture>,
    effects: EffectsLayer
  ) {
    this.symTextures = symTextures;
    this.revealTextures = revealTextures;
    this.effects = effects;

    this.container = new Container();
    this.clipMask = new Graphics();
    this.cellBgLayer = new Container();
    this.goldenSquaresLayer = new Container();
    this.tilesLayer = new Container();
    this.revealLayer = new Container();

    this.tilesLayer.mask = this.clipMask;
    this.revealLayer.mask = this.clipMask;

    this.container.addChild(
      this.clipMask,
      this.cellBgLayer,
      this.goldenSquaresLayer,
      this.tilesLayer,
      this.revealLayer
    );

    this.initStaticCellLayers();
  }

  private initStaticCellLayers(): void {
    this.cellBgs = [];
    this.goldenCellsGfx = [];
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      const bgCol: Graphics[] = [];
      const gCol: Graphics[] = [];
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const bg = new Graphics();
        this.cellBgLayer.addChild(bg);
        bgCol.push(bg);

        const gg = new Graphics();
        gg.visible = false;
        this.goldenSquaresLayer.addChild(gg);
        gCol.push(gg);
      }
      this.cellBgs.push(bgCol);
      this.goldenCellsGfx.push(gCol);
    }
  }

  public setLayout(rect: LeBanditBoardRect): void {
    this.board = rect;
    this.clipMask.clear();
    this.clipMask
      .roundRect(rect.x, rect.y, rect.width, rect.height, 4)
      .fill({ color: 0xffffff });
    this.redrawCellLayers();
    this.reflowTiles();
  }

  private redrawCellLayers(): void {
    const colW = this.board.width / LE_BANDIT_COLS;
    const rowH = this.board.height / LE_BANDIT_ROWS;
    const padX = Math.max(2, colW * 0.035);
    const padY = Math.max(2, rowH * 0.035);
    const innerW = Math.max(8, colW - padX * 2);
    const innerH = Math.max(8, rowH - padY * 2);

    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const cx = this.board.x + c * colW + padX;
        const cy = this.board.y + r * rowH + padY;

        const bg = this.cellBgs[c][r];
        bg.clear();
        bg.roundRect(cx, cy, innerW, innerH, 5)
          .fill({ color: 0x1e1b18, alpha: 0.94 })
          .stroke({ width: 1, color: 0x4b3b28, alpha: 0.5 });

        const gg = this.goldenCellsGfx[c][r];
        gg.clear();
        // Warm luminous Golden Square glow matching Le Bandit aesthetic!
        gg.roundRect(cx - 2, cy - 2, innerW + 4, innerH + 4, 7)
          .fill({ color: 0xfacc15, alpha: 0.24 })
          .stroke({ width: 3.5, color: 0xfef08a, alpha: 0.96 });
        gg.roundRect(cx + 2, cy + 2, innerW - 4, innerH - 4, 4)
          .fill({ color: 0xd97706, alpha: 0.34 })
          .stroke({ width: 1.5, color: 0xfde047, alpha: 0.85 });
        gg.visible = this.goldenActive[c][r];
      }
    }
  }

  public getCellCenter(col: number, row: number): { x: number; y: number } {
    const colW = this.board.width / LE_BANDIT_COLS;
    const rowH = this.board.height / LE_BANDIT_ROWS;
    return {
      x: this.board.x + colW * (col + 0.5),
      y: this.board.y + rowH * (row + 0.5),
    };
  }

  public setGoldenSquares(matrix: boolean[][], popNew = false): void {
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const prev = this.goldenActive[c][r];
        const next = Boolean(matrix[c]?.[r]);
        this.goldenActive[c][r] = next;
        const gg = this.goldenCellsGfx[c][r];
        gg.visible = next;
        if (next && !prev && popNew) {
          this.trackTween(
            gsap.fromTo(gg, { alpha: 0.2 }, { alpha: 1, duration: 0.28, ease: 'power2.out' })
          );
        }
      }
    }
  }

  private createTile(symbol: LeBanditSymbolId, col: number, row: number): GridTile {
    const wrap = new Container();
    const winOutline = new Graphics();
    winOutline.visible = false;

    const sprite = new Sprite(this.symTextures[symbol]);
    sprite.anchor.set(0.5);

    wrap.addChild(winOutline, sprite);
    const tile: GridTile = { symbol, wrap, sprite, winOutline, baseScale: 1 };
    this.applyTileGeometry(tile, col, row);
    return tile;
  }

  private applyTileGeometry(tile: GridTile, col: number, row: number): void {
    const colW = this.board.width / LE_BANDIT_COLS;
    const rowH = this.board.height / LE_BANDIT_ROWS;
    const innerW = Math.max(10, colW * 0.9);
    const innerH = Math.max(10, rowH * 0.9);

    tile.winOutline.clear();
    tile.winOutline
      .roundRect(-innerW * 0.5, -innerH * 0.5, innerW, innerH, 6)
      .fill({ color: 0xfacc15, alpha: 0.22 })
      .stroke({ width: 3, color: 0xfef08a, alpha: 0.98 });

    const maxW = innerW * 0.94;
    const maxH = innerH * 0.94;
    const texW = Math.max(1, tile.sprite.texture.width);
    const texH = Math.max(1, tile.sprite.texture.height);
    const sc = Math.min(maxW / texW, maxH / texH);
    tile.baseScale = sc;
    tile.sprite.scale.set(sc);

    const pos = this.getCellCenter(col, row);
    tile.wrap.position.set(pos.x, pos.y);
  }

  private reflowTiles(): void {
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < this.tiles[c].length; r++) {
        const t = this.tiles[c][r];
        if (t) this.applyTileGeometry(t, c, r);
      }
    }
    this.revealTiles.forEach((rt, key) => {
      const [cs, rs] = key.split(':');
      const c = Number(cs);
      const r = Number(rs);
      const pos = this.getCellCenter(c, r);
      rt.wrap.position.set(pos.x, pos.y);
      const colW = this.board.width / LE_BANDIT_COLS;
      const rowH = this.board.height / LE_BANDIT_ROWS;
      const maxDim = Math.min(colW, rowH) * 0.86;
      const sc = maxDim / Math.max(1, rt.sprite.texture.width);
      rt.baseScale = sc;
      rt.sprite.scale.set(sc);
    });
  }

  public renderImmediateGrid(grid: LeBanditSymbolId[][]): void {
    this.killTweens();
    this.clearReveals();
    this.clearTiles();
    this.tiles = [];
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      const colArr: (GridTile | null)[] = [];
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const tile = this.createTile(grid[c][r], c, r);
        this.tilesLayer.addChild(tile.wrap);
        colArr.push(tile);
      }
      this.tiles.push(colArr);
    }
  }

  private clearTiles(): void {
    for (const colArr of this.tiles) {
      for (const t of colArr) t?.wrap.destroy({ children: true });
    }
    this.tiles = [];
  }

  private clearReveals(): void {
    this.revealTiles.forEach((rt) => rt.wrap.destroy({ children: true }));
    this.revealTiles.clear();
  }

  private killTweens(): void {
    for (const tw of this.activeTweens) tw.kill();
    this.activeTweens = [];
  }

  private trackTween<T extends gsap.core.Tween | gsap.core.Timeline>(tw: T): T {
    this.activeTweens.push(tw);
    return tw;
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(() => {
      if (!this.container.destroyed) resolve();
    }, ms));
  }

  private animateLanding(
    tile: GridTile,
    targetY: number,
    dur: number,
    delay: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((res) => {
      const overshoot = turbo ? 3.5 : 7;
      const tl = this.trackTween(gsap.timeline({ delay, onComplete: () => res() }));
      tl.to(tile.wrap, { y: targetY + overshoot, duration: dur, ease: 'power2.in' });
      tl.to(
        tile.wrap,
        { y: targetY, duration: turbo ? 0.08 : 0.17, ease: 'elastic.out(1, 0.5)' },
        '>'
      );
      tl.fromTo(
        tile.sprite.scale,
        { x: tile.baseScale * 1.08, y: tile.baseScale * 0.92 },
        {
          x: tile.baseScale,
          y: tile.baseScale,
          duration: turbo ? 0.08 : 0.18,
          ease: 'elastic.out(1, 0.5)',
        },
        '<'
      );
    });
  }

  private createRevealTile(
    col: number,
    row: number,
    type: LeBanditRevealId,
    value: number
  ): RevealBadgeTile {
    const key = `${col}:${row}`;
    const existing = this.revealTiles.get(key);
    if (existing) {
      existing.wrap.destroy({ children: true });
      this.revealTiles.delete(key);
    }

    const wrap = new Container();
    const pos = this.getCellCenter(col, row);
    wrap.position.set(pos.x, pos.y);

    const sprite = new Sprite(this.revealTextures[type]);
    sprite.anchor.set(0.5);

    const colW = this.board.width / LE_BANDIT_COLS;
    const rowH = this.board.height / LE_BANDIT_ROWS;
    const maxDim = Math.min(colW, rowH) * 0.88;
    const baseScale = maxDim / Math.max(1, sprite.texture.width);
    sprite.scale.set(baseScale);

    const isPot = type === 'pot';
    const isClover = type === 'clover';
    const fontSize = Math.max(14, Math.min(26, Math.round(maxDim * (isPot ? 0.27 : 0.30))));
    const fillHex = isClover
      ? 0xdcfce7
      : type === 'coin_gold'
        ? 0xfffbeb
        : type === 'coin_silver'
          ? 0x1e293b
          : isPot
            ? 0xfef08a
            : 0xfff7ed;
    const strokeHex =
      type === 'coin_silver' ? 0xf8fafc : isClover ? 0x052e16 : 0x2a1406;

    const textStr = isPot ? (value > 0 ? formatMultBadge(value) : '') : formatMultBadge(value);
    const label = new Text({
      text: textStr,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize,
        fontWeight: '900',
        fill: fillHex,
        stroke: { color: strokeHex, width: Math.max(3, Math.round(fontSize * 0.2)) },
      }),
    });
    label.anchor.set(0.5);
    label.position.set(0, isPot ? maxDim * 0.12 : 0);

    wrap.addChild(sprite, label);
    this.revealLayer.addChild(wrap);

    const rt: RevealBadgeTile = { type, value, wrap, sprite, label, baseScale };
    this.revealTiles.set(key, rt);
    return rt;
  }

  public async playSpin(
    result: LeBanditSpinResult,
    turbo: boolean,
    callbacks?: LeBanditPlaybackCallbacks
  ): Promise<void> {
    this.killTweens();
    this.clearReveals();

    // 1. Sweep previous tiles out cleanly
    const exitDur = turbo ? 0.11 : 0.23;
    const exitPromises: Promise<void>[] = [];
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < this.tiles[c].length; r++) {
        const tile = this.tiles[c][r];
        if (!tile) continue;
        exitPromises.push(
          new Promise((res) => {
            this.trackTween(
              gsap.to(tile.wrap, {
                y: this.board.y + this.board.height + 90,
                alpha: 0.25,
                duration: exitDur,
                delay: c * (turbo ? 0.01 : 0.026),
                ease: 'power2.in',
                onComplete: () => res(),
              })
            );
          })
        );
      }
    }
    if (exitPromises.length > 0) await Promise.all(exitPromises);
    this.clearTiles();

    // 2. Drop new 6x5 grid with clear Hacksaw cadence & 2-Scatter anticipation!
    this.tiles = Array.from({ length: LE_BANDIT_COLS }, () =>
      new Array<GridTile | null>(LE_BANDIT_ROWS).fill(null)
    );

    let scattersSeen = 0;
    let anticipationActive = false;
    const allColLandedPromises: Promise<void>[] = [];

    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      const colHasScatter = result.initialGrid[c].includes('scatter');
      const colHasRainbow = result.initialGrid[c].includes('rainbow');
      const isAnticipated = !turbo && scattersSeen >= 2;

      if (isAnticipated && !anticipationActive) {
        anticipationActive = true;
        callbacks?.onAnticipationChange?.(true);
        audioManager.play('anticipation', { volumeScale: 0.85 });
      }
      if (isAnticipated) {
        const colW = this.board.width / LE_BANDIT_COLS;
        this.effects.setAnticipationColumn(
          true,
          this.board.x + colW * c,
          this.board.y,
          colW,
          this.board.height
        );
        await this.wait(440);
      }

      const dropDur = isAnticipated ? 0.34 : turbo ? 0.13 : 0.36;
      const colPromises: Promise<void>[] = [];
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const sym = result.initialGrid[c][r];
        const tile = this.createTile(sym, c, r);
        const pos = this.getCellCenter(c, r);
        tile.wrap.position.set(pos.x, this.board.y - (LE_BANDIT_ROWS - r) * 86 - 30);
        this.tilesLayer.addChild(tile.wrap);
        this.tiles[c][r] = tile;

        colPromises.push(
          this.animateLanding(
            tile,
            pos.y,
            dropDur,
            (LE_BANDIT_ROWS - 1 - r) * (turbo ? 0.008 : 0.024),
            turbo
          )
        );
      }

      const onColLanded = () => {
        audioManager.playDrop(c);
        if (colHasScatter) {
          audioManager.play('scatter_land', { rate: 0.98 + c * 0.04 });
          this.pulseSymbolsInCol(c, 'scatter');
        }
        if (colHasRainbow) {
          audioManager.play('spot_charge', { rate: 1.15, volumeScale: 0.9 });
          this.pulseSymbolsInCol(c, 'rainbow');
          callbacks?.onMascotMood?.('rainbow');
        }
      };

      const colDone = Promise.all(colPromises).then(onColLanded);
      allColLandedPromises.push(colDone);

      if (isAnticipated) {
        await colDone;
      } else {
        await this.wait(turbo ? 30 : 94);
      }

      if (colHasScatter) scattersSeen += 1;
    }

    // Wait for ALL 6 columns (including columns 5 & 6 and any Rainbow landing there!) before cascades/feature
    await Promise.all(allColLandedPromises);
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const t = this.tiles[c]?.[r];
        if (!t) continue;
        const pos = this.getCellCenter(c, r);
        t.wrap.position.set(pos.x, pos.y);
        t.wrap.alpha = 1;
      }
    }
    await this.wait(turbo ? 70 : 180);
    if (anticipationActive) {
      this.effects.setAnticipationColumn(false);
      callbacks?.onAnticipationChange?.(false);
    }

    // 3. Super Cascade Loop — deliberate Hacksaw highlight & reading beat before bursting!
    for (const step of result.cascades) {
      const clusterSet = new Set(step.clusterCells.map((p) => `${p.col}:${p.row}`));
      const removedSet = new Set(step.removedCells.map((p) => `${p.col}:${p.row}`));

      callbacks?.onMascotMood?.('win');

      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          const tile = this.tiles[c][r];
          if (!tile) continue;
          const k = `${c}:${r}`;
          if (removedSet.has(k)) {
            tile.winOutline.visible = clusterSet.has(k);
            tile.wrap.alpha = 1;
            const peak = tile.baseScale * (clusterSet.has(k) ? 1.16 : 1.09);
            this.trackTween(
              gsap.to(tile.sprite.scale, {
                x: peak,
                y: peak,
                duration: turbo ? 0.1 : 0.24,
                ease: 'back.out(2.1)',
              })
            );
            if (!turbo && clusterSet.has(k)) {
              // Subtle tactile tremor while holding winning cluster so it reads unmistakably
              this.trackTween(
                gsap.to(tile.sprite, {
                  rotation: 0.05,
                  duration: 0.075,
                  yoyo: true,
                  repeat: 3,
                  ease: 'sine.inOut',
                })
              );
            }
          } else {
            this.trackTween(gsap.to(tile.wrap, { alpha: 0.32, duration: turbo ? 0.08 : 0.18 }));
          }
        }
      }

      audioManager.playCascade(step.stepIndex);
      // 240ms pop-in + ~300ms visible reading pause in Normal mode (total 540ms before burst!)
      await this.wait(turbo ? 180 : 540);

      // Illuminate new Golden Squares behind winning cluster cells!
      this.setGoldenSquares(step.goldenAfter, true);
      audioManager.play('spot_mark', { volumeScale: 0.85 });

      const centerX = this.board.x + this.board.width * 0.5;
      const centerY = this.board.y + this.board.height * 0.46;
      this.effects.spawnFloatingWin(centerX, centerY, step.stepWin, formatCompactCoins);
      callbacks?.onCascadeWin?.(step.stepIndex, step.stepWin, step.cumulativeClusterWin);

      // Pop all cluster + Super Cascade symbols
      for (const cell of step.removedCells) {
        const tile = this.tiles[cell.col]?.[cell.row];
        if (!tile) continue;
        const pos = this.getCellCenter(cell.col, cell.row);
        const accent = LE_BANDIT_SYMBOLS[tile.symbol]?.accentHex ?? 0xfacc15;
        this.effects.spawnCascadeBurst(pos.x, pos.y, accent, 10);
        tile.wrap.destroy({ children: true });
        this.tiles[cell.col][cell.row] = null;
      }

      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          const t = this.tiles[c][r];
          if (t) t.wrap.alpha = 1;
        }
      }

      await this.wait(turbo ? 95 : 290);

      // Gravity fall & top refill with clear cadence
      const nextTiles: (GridTile | null)[][] = Array.from({ length: LE_BANDIT_COLS }, () =>
        new Array<GridTile | null>(LE_BANDIT_ROWS).fill(null)
      );
      const dropPromises: Promise<void>[] = [];
      const gravDur = turbo ? 0.13 : 0.34;

      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        const survivors: GridTile[] = [];
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          const t = this.tiles[c][r];
          if (t) survivors.push(t);
        }
        const missing = LE_BANDIT_ROWS - survivors.length;

        for (let i = 0; i < survivors.length; i++) {
          const toRow = missing + i;
          const t = survivors[i];
          nextTiles[c][toRow] = t;
          const target = this.getCellCenter(c, toRow);
          if (Math.abs(t.wrap.y - target.y) > 2) {
            dropPromises.push(
              this.animateLanding(t, target.y, gravDur, c * (turbo ? 0.005 : 0.016), turbo)
            );
          }
        }

        for (let r = 0; r < missing; r++) {
          const sym = step.gridAfter[c][r];
          const tile = this.createTile(sym, c, r);
          const target = this.getCellCenter(c, r);
          tile.wrap.position.set(
            target.x,
            this.board.y - (missing - r) * (this.board.height / LE_BANDIT_ROWS) - 24
          );
          this.tilesLayer.addChild(tile.wrap);
          nextTiles[c][r] = tile;
          dropPromises.push(
            this.animateLanding(tile, target.y, gravDur + 0.03, c * (turbo ? 0.008 : 0.026), turbo)
          );
        }
      }

      this.tiles = nextTiles;
      if (dropPromises.length > 0) {
        await Promise.all(dropPromises);
        audioManager.playDrop(2);
      }
      await this.wait(turbo ? 95 : 280);
    }

    // 4. Rainbow Activation & Golden Squares Feature!
    if (result.goldenFeature) {
      await this.playGoldenSquaresFeature(
        result.goldenFeature,
        result.clusterTotalWin,
        turbo,
        callbacks
      );
    }

    // 5. Celebrate 3+ Polaroid Scatters (Bonus Trigger / Retrigger)
    if (result.triggeredBonus || result.retriggerSpins > 0) {
      audioManager.play('free_spins_trigger');
      for (const pos of result.scatterPositions) {
        const t = this.tiles[pos.col]?.[pos.row];
        if (!t) continue;
        t.winOutline.visible = true;
        const cPos = this.getCellCenter(pos.col, pos.row);
        this.effects.spawnCascadeBurst(cPos.x, cPos.y, 0xfacc15, 16);
        this.trackTween(
          gsap.fromTo(
            t.sprite.scale,
            { x: t.baseScale * 1.3, y: t.baseScale * 1.3 },
            { x: t.baseScale, y: t.baseScale, duration: 0.62, ease: 'elastic.out(1, 0.45)' }
          )
        );
      }
      await this.wait(turbo ? 380 : 920);
    }
  }

  private async playGoldenSquaresFeature(
    feature: GoldenFeatureResult,
    priorClusterWin: number,
    turbo: boolean,
    callbacks?: LeBanditPlaybackCallbacks
  ): Promise<void> {
    callbacks?.onMascotMood?.('rainbow');
    audioManager.play('free_spins_trigger', { rate: 1.12, volumeScale: 0.78 });

    const rbTile = this.tiles[feature.rainbowPos.col]?.[feature.rainbowPos.row];
    const rbCenter = this.getCellCenter(feature.rainbowPos.col, feature.rainbowPos.row);

    // Pulse Rainbow dramatically with a ~420ms dramatic hold before firing beams!
    if (rbTile) {
      rbTile.wrap.alpha = 1;
      rbTile.winOutline.visible = true;
      this.trackTween(
        gsap.fromTo(
          rbTile.sprite.scale,
          { x: rbTile.baseScale * 1.38, y: rbTile.baseScale * 1.38 },
          {
            x: rbTile.baseScale * 1.12,
            y: rbTile.baseScale * 1.12,
            duration: turbo ? 0.16 : 0.42,
            ease: 'back.out(2)',
          }
        )
      );
    }
    await this.wait(turbo ? 140 : 420);

    // Dim regular symbols sitting on Golden Squares (keep Rainbow bright while firing its beams!)
    for (const gc of feature.goldenCells) {
      if (gc.col === feature.rainbowPos.col && gc.row === feature.rainbowPos.row) continue;
      const t = this.tiles[gc.col]?.[gc.row];
      if (t) {
        this.trackTween(gsap.to(t.wrap, { alpha: 0.12, duration: turbo ? 0.1 : 0.28 }));
      }
    }

    // Fire Rainbow beams in crisp waves across Golden Squares
    const sortedGolden = [...feature.goldenCells].sort((a, b) => a.row - b.row || a.col - b.col);
    const beamBatch: Promise<void>[] = [];
    for (let i = 0; i < sortedGolden.length; i++) {
      const gc = sortedGolden[i];
      const target = this.getCellCenter(gc.col, gc.row);
      beamBatch.push(this.effects.fireRainbowBeam(rbCenter.x, rbCenter.y, target.x, target.y, turbo));
      if (turbo ? i % 3 === 2 : i % 2 === 1) {
        audioManager.play('spot_charge', { rate: 1.0 + Math.min(0.6, i * 0.04), volumeScale: 0.55 });
        await this.wait(turbo ? 20 : 62);
      }
    }
    await Promise.all(beamBatch);
    await this.wait(turbo ? 90 : 240);

    // If Rainbow itself sat atop a Golden Square after gravity, dim it cleanly right before coins reveal
    if (
      rbTile &&
      feature.goldenCells.some(
        (gc) => gc.col === feature.rainbowPos.col && gc.row === feature.rainbowPos.row
      )
    ) {
      this.trackTween(gsap.to(rbTile.wrap, { alpha: 0.12, duration: turbo ? 0.08 : 0.18 }));
    }

    // Execute every Golden Square cycle in exact Hacksaw Gaming order!
    for (const cycle of feature.cycles) {
      // Step 1: Flip & reveal Coins, Clovers, Pots SEQUENTIALLY (reading order) so player can read every value!
      const sortedReveals = [...cycle.reveals].sort((a, b) => a.row - b.row || a.col - b.col);
      const revealStagger = turbo
        ? Math.min(18, Math.round(140 / Math.max(1, sortedReveals.length)))
        : Math.max(55, Math.min(105, Math.round(860 / Math.max(1, sortedReveals.length))));

      for (let i = 0; i < sortedReveals.length; i++) {
        const item = sortedReveals[i];
        const rt = this.createRevealTile(item.col, item.row, item.type, item.value);
        rt.wrap.scale.set(0.05, 1);
        this.trackTween(
          gsap.to(rt.wrap.scale, {
            x: 1,
            y: 1,
            duration: turbo ? 0.11 : 0.26,
            ease: 'back.out(2.2)',
          })
        );
        if (!turbo || i % 2 === 0) {
          const isSpecial =
            item.type === 'coin_gold' || item.type === 'clover' || item.type === 'pot';
          audioManager.play('coin_tick', {
            rate: 0.94 + Math.min(0.55, i * 0.035),
            volumeScale: isSpecial ? 0.95 : 0.68,
          });
          if (isSpecial && !turbo) {
            const p = this.getCellCenter(item.col, item.row);
            this.effects.spawnCascadeBurst(
              p.x,
              p.y,
              item.type === 'clover' ? 0x22c55e : 0xfacc15,
              7
            );
          }
        }
        if (i < sortedReveals.length - 1) {
          await this.wait(revealStagger);
        }
      }
      // Pause cleanly after the last coin flips so all revealed values are comfortably readable
      await this.wait(turbo ? 170 : 500);

      // Step 2: Activate Clovers ONE BY ONE (~450–520ms each in Normal) with emerald green beams & value updates!
      for (const clv of cycle.clovers) {
        const cPos = this.getCellCenter(clv.col, clv.row);
        const clvKey = `${clv.col}:${clv.row}`;
        const clvTile = this.revealTiles.get(clvKey);

        if (clvTile) {
          this.trackTween(
            gsap.to(clvTile.wrap.scale, {
              x: 1.36,
              y: 1.36,
              duration: turbo ? 0.1 : 0.2,
              ease: 'back.out(2.4)',
            })
          );
        }
        await this.wait(turbo ? 45 : 120);

        if (clv.targets.length > 0) {
          audioManager.playSpotCharge(clv.multiplier);
          const targetPts = clv.targets.map((tg) => this.getCellCenter(tg.col, tg.row));
          await this.effects.fireCloverBeams(cPos.x, cPos.y, targetPts, clv.multiplier, turbo);

          // Update each multiplied Coin or Pot with juicy pop!
          for (const tg of clv.targets) {
            const tKey = `${tg.col}:${tg.row}`;
            const rt = this.revealTiles.get(tKey);
            if (rt) {
              rt.value = tg.after;
              rt.label.text = formatMultBadge(tg.after);
              this.trackTween(
                gsap.fromTo(
                  rt.wrap.scale,
                  { x: 1.42, y: 1.42 },
                  { x: 1, y: 1, duration: turbo ? 0.14 : 0.34, ease: 'elastic.out(1, 0.45)' }
                )
              );
            }
          }
          await this.wait(turbo ? 105 : 290);
        }

        // Fade out spent Clover cleanly before moving to the next one
        if (clvTile) {
          this.trackTween(
            gsap.to(clvTile.wrap, {
              alpha: 0,
              duration: turbo ? 0.1 : 0.2,
              onComplete: () => {
                clvTile.wrap.destroy({ children: true });
                this.revealTiles.delete(clvKey);
              },
            })
          );
        }
        await this.wait(turbo ? 40 : 110);
      }

      // Step 3: Await every collection before the next Pot; never start the next reveal mid-transfer.
      for (const potAct of cycle.pots) {
        const potPos = this.getCellCenter(potAct.col, potAct.row);
        const potKey = `${potAct.col}:${potAct.row}`;
        const potTile = this.revealTiles.get(potKey);

        if (potTile) {
          this.trackTween(
            gsap.to(potTile.wrap.scale, {
              x: 1.24,
              y: 1.24,
              duration: turbo ? 0.08 : 0.18,
              ease: 'back.out(2.2)',
            })
          );
        }
        await this.wait(turbo ? 45 : 130);

        if (potAct.sources.length > 0) {
          audioManager.play('bomb_explode', { rate: 1.15, volumeScale: 0.82 });
          const flySources = potAct.sources.map((src) => {
            const p = this.getCellCenter(src.col, src.row);
            const colHex =
              src.type === 'coin_gold' || src.type === 'pot'
                ? 0xfacc15
                : src.type === 'coin_silver'
                  ? 0xe2e8f0
                  : 0xf97316;
            return { x: p.x, y: p.y, color: colHex };
          });

          // Use the engine ledger rather than potentially stale animated tile state.
          const incomingTotal = potAct.sources.reduce((sum, src) => sum + src.value, 0);
          let runningTotal = roundCoinAmount((potAct.totalAfter - incomingTotal));

          await this.effects.flyCoinsIntoPot(flySources, potPos.x, potPos.y, turbo, {
            onCoinLaunch: (idx) => {
              const src = potAct.sources[idx];
              if (!src) return;
              const sk = `${src.col}:${src.row}`;
              const srt = this.revealTiles.get(sk);
              if (!srt) return;
              if (src.type === 'pot') {
                srt.value = 0;
                srt.label.text = '';
                srt.wrap.alpha = 0.55;
              } else {
                this.trackTween(
                  gsap.to(srt.wrap, {
                    alpha: 0,
                    duration: turbo ? 0.09 : 0.18,
                    onComplete: () => {
                      srt.wrap.destroy({ children: true });
                      this.revealTiles.delete(sk);
                    },
                  })
                );
              }
            },
            onCoinArrive: (idx) => {
              const src = potAct.sources[idx];
              if (!src || !potTile) return;
              runningTotal = roundCoinAmount((runningTotal + src.value));
              potTile.value = runningTotal;
              potTile.label.text = formatMultBadge(runningTotal);
              audioManager.play('coin_tick', {
                rate: 1.0 + Math.min(0.6, idx * 0.04),
                volumeScale: 0.65,
              });
              this.trackTween(
                gsap.fromTo(
                  potTile.wrap.scale,
                  { x: 1.26, y: 1.26 },
                  { x: 1.06, y: 1.06, duration: turbo ? 0.08 : 0.16, ease: 'power2.out' }
                )
              );
            },
          });
        }

        if (potTile) {
          potTile.value = potAct.totalAfter;
          potTile.label.text = potAct.totalAfter > 0 ? formatMultBadge(potAct.totalAfter) : '';
          this.trackTween(
            gsap.fromTo(
              potTile.wrap.scale,
              { x: 1.4, y: 1.4 },
              { x: 1, y: 1, duration: turbo ? 0.16 : 0.36, ease: 'elastic.out(1, 0.45)' }
            )
          );
        }
        await this.wait(turbo ? 140 : 380);
      }

      // Step 4: Pause ~420ms in Normal mode before reactivating remaining Golden Squares for the next cycle!
      if (cycle.willRespin) {
        audioManager.play('spot_mark', { rate: 1.25 });
        await this.wait(turbo ? 160 : 420);
      }
    }

    // Step 5: Grand Golden Squares Total Tally with readable hold!
    await this.wait(turbo ? 80 : 280);
    const centerX = this.board.x + this.board.width * 0.5;
    const centerY = this.board.y + this.board.height * 0.48;
    if (feature.totalWin > 0) {
      audioManager.play('big_win', { volumeScale: 0.72 });
      this.effects.spawnFloatingWin(
        centerX,
        centerY,
        feature.totalWin,
        formatCompactCoins,
        `OURO `
      );
      callbacks?.onGoldenFeatureWin?.(feature.totalWin, priorClusterWin + feature.totalWin);
      callbacks?.onMascotMood?.(feature.totalMultiplier >= 15 ? 'big_win' : 'win');
      await this.wait(turbo ? 420 : 1050);
    }

    // Cleanly fade out reveal overlay & restore underlying symbols
    this.clearReveals();
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        const t = this.tiles[c]?.[r];
        if (t) {
          t.wrap.alpha = 1;
          t.winOutline.visible = false;
        }
      }
    }
  }

  private pulseSymbolsInCol(col: number, targetSym: LeBanditSymbolId): void {
    const colArr = this.tiles[col];
    if (!colArr) return;
    for (let r = 0; r < colArr.length; r++) {
      const t = colArr[r];
      if (!t || t.symbol !== targetSym) continue;
      const pos = this.getCellCenter(col, r);
      this.effects.spawnCascadeBurst(pos.x, pos.y, 0xfacc15, 10);
      this.trackTween(
        gsap.fromTo(
          t.sprite.scale,
          { x: t.baseScale * 1.25, y: t.baseScale * 1.25 },
          { x: t.baseScale, y: t.baseScale, duration: 0.42, ease: 'elastic.out(1, 0.45)' }
        )
      );
    }
  }

  public updateIdle(dt: number): void {
    this.idleTime += dt;
    const goldenPulse = 0.76 + 0.24 * Math.sin(this.idleTime * 4.2);
    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        if (this.goldenActive[c][r]) {
          this.goldenCellsGfx[c][r].alpha = goldenPulse;
        }
      }
    }
    const symPulse = 1 + 0.03 * Math.sin(this.idleTime * 3.4);
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < this.tiles[c].length; r++) {
        const t = this.tiles[c][r];
        if (!t) continue;
        if (t.symbol === 'rainbow' || t.symbol === 'scatter' || t.symbol === 'wild') {
          if (!gsap.isTweening(t.sprite.scale)) {
            t.sprite.scale.set(t.baseScale * symPulse);
          }
        }
      }
    }
  }

  public destroy(): void {
    this.killTweens();
    this.clearReveals();
    this.clearTiles();
    this.container.destroy({ children: true });
  }
}
