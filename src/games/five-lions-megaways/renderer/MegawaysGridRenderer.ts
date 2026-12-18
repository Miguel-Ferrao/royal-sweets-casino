import gsap from 'gsap';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCoins } from '../../../core/types/game';
import { FIVE_LIONS_REELS } from '../config/mathConfig';
import { FIVE_LIONS_SYMBOLS, type FiveLionsSymbolId } from '../config/symbols';
import type { FiveLionsTimeline } from '../engine/spinResolver';
import type { EffectsLayer } from './EffectsLayer';

export interface MegawaysBoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FiveLionsPlaybackCallbacks {
  onMegawaysReveal?: (megaways: number, reelHeights: number[]) => void;
  onCascadeWin?: (
    stepIndex: number,
    stepWin: number,
    cumulativeWin: number,
    wildMultiplier: number
  ) => void;
  onAnticipationChange?: (active: boolean) => void;
}

interface MegawaysTile {
  symbol: FiveLionsSymbolId;
  wrap: Container;
  backplate: Graphics;
  sprite: Sprite;
  winGlow: Graphics;
  baseScale: number;
}

/**
 * Dynamic 6-Reel Megaways WebGL Renderer (2–7 outer reels, 2–8 inner reels = up to 200,704 Ways).
 * Dynamically divides each reel's height per spin, animates weighted drops, Taiko anticipation,
 * Golden Lion Wild roar + flying multiplier orb, golden flame explosions, and gravity tumbles.
 */
export class MegawaysGridRenderer {
  public readonly container: Container;
  private readonly clipMask: Graphics;
  private readonly tilesLayer: Container;
  private readonly textures: Record<FiveLionsSymbolId, Texture>;
  private readonly effects: EffectsLayer;

  private board: MegawaysBoardRect = { x: 0, y: 0, width: 720, height: 420 };
  private reelHeights: number[] = [5, 6, 7, 7, 6, 5];
  private tiles: (MegawaysTile | null)[][] = [];
  private activeTweens: gsap.core.Tween[] = [];
  private idleTime = 0;

  constructor(
    textures: Record<FiveLionsSymbolId, Texture>,
    effects: EffectsLayer
  ) {
    this.textures = textures;
    this.effects = effects;
    this.container = new Container();
    this.clipMask = new Graphics();
    this.tilesLayer = new Container();
    this.tilesLayer.mask = this.clipMask;
    this.container.addChild(this.clipMask, this.tilesLayer);
  }

  public setLayout(rect: MegawaysBoardRect): void {
    this.board = rect;
    this.clipMask.clear();
    this.clipMask
      .roundRect(rect.x, rect.y, rect.width, rect.height, 10)
      .fill({ color: 0xffffff });
    this.reflowExistingTiles();
  }

  public getCellCenter(col: number, row: number, rowsInCol?: number): { x: number; y: number } {
    const rows = rowsInCol ?? this.reelHeights[col] ?? 5;
    const colW = this.board.width / FIVE_LIONS_REELS;
    const rowH = this.board.height / rows;
    return {
      x: this.board.x + colW * (col + 0.5),
      y: this.board.y + rowH * (row + 0.5),
    };
  }

  public getReelColumnRect(col: number): { x: number; y: number; w: number; h: number } {
    const colW = this.board.width / FIVE_LIONS_REELS;
    return {
      x: this.board.x + colW * col,
      y: this.board.y,
      w: colW,
      h: this.board.height,
    };
  }

  public renderImmediateGrid(grid: FiveLionsSymbolId[][], reelHeights: number[]): void {
    this.killTweens();
    this.clearTiles();
    this.reelHeights = reelHeights.slice();

    this.tiles = [];
    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const rows = reelHeights[col];
      const colArr: (MegawaysTile | null)[] = [];
      for (let row = 0; row < rows; row++) {
        const tile = this.createTile(grid[col][row], col, row, rows);
        this.tilesLayer.addChild(tile.wrap);
        colArr.push(tile);
      }
      this.tiles.push(colArr);
    }
  }

  private createTile(
    symbol: FiveLionsSymbolId,
    col: number,
    row: number,
    rowsInCol: number
  ): MegawaysTile {
    const wrap = new Container();
    const colW = this.board.width / FIVE_LIONS_REELS;
    const rowH = this.board.height / rowsInCol;

    const backplate = new Graphics();
    const winGlow = new Graphics();
    winGlow.visible = false;

    const sprite = new Sprite(this.textures[symbol]);
    sprite.anchor.set(0.5);

    wrap.addChild(backplate, winGlow, sprite);

    const tile: MegawaysTile = {
      symbol,
      wrap,
      backplate,
      sprite,
      winGlow,
      baseScale: 1,
    };
    this.applyTileGeometry(tile, col, row, rowsInCol, colW, rowH);
    return tile;
  }

  private applyTileGeometry(
    tile: MegawaysTile,
    col: number,
    row: number,
    rowsInCol: number,
    colW: number,
    rowH: number
  ): void {
    const padX = Math.max(2, colW * 0.045);
    const padY = Math.max(1.5, rowH * 0.035);
    const innerW = Math.max(10, colW - padX * 2);
    const innerH = Math.max(10, rowH - padY * 2);

    // Subtle dark imperial lacquer tile cell divider
    tile.backplate.clear();
    tile.backplate
      .roundRect(-innerW * 0.5, -innerH * 0.5, innerW, innerH, Math.min(8, innerH * 0.14))
      .fill({ color: 0x0a1533, alpha: 0.72 })
      .stroke({ width: 1, color: 0xe5b84b, alpha: 0.22 });

    // Golden winning border glow
    tile.winGlow.clear();
    tile.winGlow
      .roundRect(-innerW * 0.5 - 1, -innerH * 0.5 - 1, innerW + 2, innerH + 2, Math.min(9, innerH * 0.16))
      .fill({ color: 0xffc83d, alpha: 0.24 })
      .stroke({ width: 2.5, color: 0xffe680, alpha: 0.98 });

    // Scale 512x512 sprite crisply inside the dynamic Megaways slot cell
    const isSpecial = tile.symbol === 'wild' || tile.symbol === 'scatter';
    const maxW = innerW * (isSpecial ? 0.96 : 0.92);
    const maxH = innerH * (isSpecial ? 0.96 : 0.92);
    const texW = Math.max(1, tile.sprite.texture.width);
    const texH = Math.max(1, tile.sprite.texture.height);
    const sc = Math.min(maxW / texW, maxH / texH);
    tile.baseScale = sc;
    tile.sprite.scale.set(sc);

    const pos = this.getCellCenter(col, row, rowsInCol);
    tile.wrap.position.set(pos.x, pos.y);
  }

  private reflowExistingTiles(): void {
    if (this.tiles.length === 0) return;
    const colW = this.board.width / FIVE_LIONS_REELS;
    for (let col = 0; col < this.tiles.length; col++) {
      const colArr = this.tiles[col];
      const rows = this.reelHeights[col] ?? colArr.length;
      const rowH = this.board.height / Math.max(1, rows);
      for (let row = 0; row < colArr.length; row++) {
        const tile = colArr[row];
        if (!tile) continue;
        this.applyTileGeometry(tile, col, row, rows, colW, rowH);
      }
    }
  }

  private clearTiles(): void {
    for (const colArr of this.tiles) {
      for (const t of colArr) {
        t?.wrap.destroy({ children: true });
      }
    }
    this.tiles = [];
  }

  private killTweens(): void {
    for (const tw of this.activeTweens) tw.kill();
    this.activeTweens = [];
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  private trackTween(tw: gsap.core.Tween): gsap.core.Tween {
    this.activeTweens.push(tw);
    return tw;
  }

  /**
   * Plays a full 5 Lions Megaways spin timeline:
   * 1) Old symbols sweep down & clear
   * 2) Dynamic 6-reel weighted drop-in with real-time Megaways reveal & Taiko 2-Scatter anticipation
   * 3) Tumble loop: dim non-winners, ignite winning ways, Golden Lion roar + flying multiplier orb,
   *    golden flame explosions, gravity drop + top refill preserving reel heights!
   */
  public async playTimeline(
    timeline: FiveLionsTimeline,
    turbo: boolean,
    callbacks?: FiveLionsPlaybackCallbacks
  ): Promise<void> {
    this.killTweens();

    // 1. Sweep previous tiles downward quickly
    const exitPromises: Promise<void>[] = [];
    const exitDur = turbo ? 0.14 : 0.22;
    for (let col = 0; col < this.tiles.length; col++) {
      for (let row = 0; row < this.tiles[col].length; row++) {
        const tile = this.tiles[col][row];
        if (!tile) continue;
        const targetY = this.board.y + this.board.height + 90;
        exitPromises.push(
          new Promise((res) => {
            this.trackTween(
              gsap.to(tile.wrap, {
                y: targetY,
                alpha: 0.3,
                duration: exitDur,
                delay: col * (turbo ? 0.015 : 0.025),
                ease: 'power2.in',
                onComplete: () => res(),
              })
            );
          })
        );
      }
    }
    if (exitPromises.length > 0) {
      await Promise.all(exitPromises);
    }
    this.clearTiles();

    // 2. Build new dynamic Megaways reel heights & drop reels left-to-right with anticipation!
    this.reelHeights = timeline.reelHeights.slice();
    callbacks?.onMegawaysReveal?.(timeline.megaways, timeline.reelHeights);

    this.tiles = Array.from({ length: FIVE_LIONS_REELS }, (_, c) =>
      new Array<MegawaysTile | null>(timeline.reelHeights[c]).fill(null)
    );

    let anticipationTriggered = false;

    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const rows = timeline.reelHeights[col];
      const isAnticipatedReel =
        timeline.hasAnticipation &&
        !turbo &&
        col >= timeline.anticipationStartReel;

      if (isAnticipatedReel && !anticipationTriggered) {
        anticipationTriggered = true;
        callbacks?.onAnticipationChange?.(true);
        audioManager.play('taiko_anticipation', { volumeScale: 0.9 });
      }

      if (isAnticipatedReel) {
        const colRect = this.getReelColumnRect(col);
        this.effects.setAnticipationColumn(true, colRect.x, colRect.y, colRect.w, colRect.h);
        await this.wait(460);
      }

      const dropDur = isAnticipatedReel ? 0.42 : turbo ? 0.14 : 0.34;
      const colPromises: Promise<void>[] = [];
      let landedScatter = false;

      for (let row = 0; row < rows; row++) {
        const sym = timeline.initialGrid[col][row];
        if (sym === 'scatter') landedScatter = true;
        const tile = this.createTile(sym, col, row, rows);
        const finalPos = this.getCellCenter(col, row, rows);
        tile.wrap.position.set(finalPos.x, this.board.y - (rows - row) * 78 - 30);
        this.tilesLayer.addChild(tile.wrap);
        this.tiles[col][row] = tile;

        colPromises.push(
          new Promise((res) => {
            this.trackTween(
              gsap.to(tile.wrap, {
                y: finalPos.y,
                duration: dropDur,
                delay: (rows - 1 - row) * (turbo ? 0.008 : 0.02),
                ease: 'power2.in',
                onComplete: () => {
                  // Tactile weighted squash & elastic settle
                  this.trackTween(
                    gsap.fromTo(
                      tile.sprite.scale,
                      { x: tile.baseScale * 1.09, y: tile.baseScale * 0.91 },
                      {
                        x: tile.baseScale,
                        y: tile.baseScale,
                        duration: turbo ? 0.09 : 0.18,
                        ease: 'elastic.out(1, 0.5)',
                      }
                    )
                  );
                  res();
                },
              })
            );
          })
        );
      }

      if (isAnticipatedReel) {
        await Promise.all(colPromises);
        audioManager.play('megaways_reel', { rate: 0.92 + col * 0.04 });
        if (landedScatter) {
          audioManager.play('scatter_land', { rate: 1.0 + col * 0.05 });
          this.pulseScattersInColumn(col);
        }
      } else {
        // Stagger reels naturally (~640ms total in Normal; ~260ms in Turbo)
        const staggerWait = turbo ? 34 : 84;
        void Promise.all(colPromises).then(() => {
          audioManager.play('megaways_reel', { rate: 0.95 + col * 0.03 });
          if (landedScatter) {
            audioManager.play('scatter_land', { rate: 0.96 + col * 0.04 });
            this.pulseScattersInColumn(col);
          }
        });
        await this.wait(staggerWait);
      }
    }

    await this.wait(turbo ? 120 : 250);
    if (anticipationTriggered) {
      this.effects.setAnticipationColumn(false);
      callbacks?.onAnticipationChange?.(false);
    }

    // 3. Play each Tumble Cascade step with clear reading pause & cascade rhythm
    for (const step of timeline.cascades) {
      const removedSet = new Set(step.removedCells.map((c) => `${c.col}:${c.row}`));

      // Dim non-winning tiles & highlight winning Ways + roaring Golden Lion Wilds
      for (let col = 0; col < FIVE_LIONS_REELS; col++) {
        for (let row = 0; row < this.tiles[col].length; row++) {
          const tile = this.tiles[col][row];
          if (!tile) continue;
          const isWin = removedSet.has(`${col}:${row}`);
          if (isWin) {
            tile.winGlow.visible = true;
            tile.wrap.alpha = 1;
            const boost = tile.symbol === 'wild' ? 1.22 : 1.14;
            this.trackTween(
              gsap.to(tile.sprite.scale, {
                x: tile.baseScale * boost,
                y: tile.baseScale * boost,
                duration: turbo ? 0.12 : 0.24,
                ease: 'back.out(2.2)',
              })
            );
          } else {
            this.trackTween(
              gsap.to(tile.wrap, {
                alpha: 0.36,
                duration: turbo ? 0.1 : 0.18,
              })
            );
          }
        }
      }

      audioManager.playCascade(step.stepIndex);

      const centerX = this.board.x + this.board.width * 0.5;
      const centerY = this.board.y + this.board.height * 0.48;

      // Signature Golden Lion Wild Multiplier roar & orb flight, or dedicated reading pause!
      if (step.wildMultiplier > 0 && step.winningWildCells.length > 0) {
        // Brief beat so player spots the glowing Golden Lion & winning Ways first
        await this.wait(turbo ? 115 : 280);
        audioManager.play('lion_roar', {
          volumeScale: step.wildMultiplier >= 10 ? 1.0 : 0.85,
        });
        const leadWild = step.winningWildCells[0];
        const wPos = this.getCellCenter(
          leadWild.col,
          leadWild.row,
          this.reelHeights[leadWild.col]
        );
        await this.effects.launchWildMultiplierFlight(
          wPos.x,
          wPos.y,
          centerX,
          centerY,
          step.wildMultiplier,
          turbo
        );
      } else {
        // Pausa de leitura (~540ms Normal / ~220ms Turbo) before bursting winning Ways
        await this.wait(turbo ? 220 : 540);
      }

      // Show floating gold win payout & notify HUD
      this.effects.spawnFloatingWin(
        centerX,
        centerY,
        formatCoins(step.stepTotalWin),
        step.wildMultiplier
      );
      callbacks?.onCascadeWin?.(
        step.stepIndex,
        step.stepTotalWin,
        step.cumulativeWin,
        step.wildMultiplier
      );

      // Explode winning tiles in golden flames!
      for (const cell of step.removedCells) {
        const tile = this.tiles[cell.col]?.[cell.row];
        if (!tile) continue;
        const pos = this.getCellCenter(cell.col, cell.row, this.reelHeights[cell.col]);
        const accent = FIVE_LIONS_SYMBOLS[tile.symbol]?.accentHex ?? 0xf59e0b;
        this.effects.spawnGoldenFlameBurst(pos.x, pos.y, accent, 12);
        tile.wrap.destroy({ children: true });
        this.tiles[cell.col][cell.row] = null;
      }

      // Restore full brightness on surviving tiles
      for (let col = 0; col < FIVE_LIONS_REELS; col++) {
        for (let row = 0; row < this.tiles[col].length; row++) {
          const tile = this.tiles[col][row];
          if (tile) tile.wrap.alpha = 1;
        }
      }

      // Tumble cascade pause (~300ms Normal / ~125ms Turbo) between explosion and gravity refill
      await this.wait(turbo ? 125 : 300);

      // Apply gravity drops & spawn new symbols matching each reel's locked row count
      const nextTiles: (MegawaysTile | null)[][] = Array.from(
        { length: FIVE_LIONS_REELS },
        (_, c) => new Array<MegawaysTile | null>(this.reelHeights[c]).fill(null)
      );
      const dropPromises: Promise<void>[] = [];
      const gravDur = turbo ? 0.14 : 0.3;

      for (let col = 0; col < FIVE_LIONS_REELS; col++) {
        const rows = this.reelHeights[col];
        // Collect surviving tiles top-to-bottom and place them at the bottom
        const survivors: MegawaysTile[] = [];
        for (let r = 0; r < rows; r++) {
          const t = this.tiles[col][r];
          if (t) survivors.push(t);
        }
        const missing = rows - survivors.length;
        for (let i = 0; i < survivors.length; i++) {
          const toRow = missing + i;
          const tile = survivors[i];
          nextTiles[col][toRow] = tile;
          const target = this.getCellCenter(col, toRow, rows);
          if (Math.abs(tile.wrap.y - target.y) > 2) {
            dropPromises.push(
              new Promise((res) => {
                this.trackTween(
                  gsap.to(tile.wrap, {
                    y: target.y,
                    duration: gravDur,
                    ease: 'bounce.out',
                    onComplete: () => res(),
                  })
                );
              })
            );
          }
        }

        // Spawn fresh symbols entering from above
        for (let row = 0; row < missing; row++) {
          const sym = step.gridAfter[col][row];
          const tile = this.createTile(sym, col, row, rows);
          const target = this.getCellCenter(col, row, rows);
          tile.wrap.position.set(
            target.x,
            this.board.y - (missing - row) * (this.board.height / rows) - 24
          );
          this.tilesLayer.addChild(tile.wrap);
          nextTiles[col][row] = tile;
          dropPromises.push(
            new Promise((res) => {
              this.trackTween(
                gsap.to(tile.wrap, {
                  y: target.y,
                  duration: gravDur + (turbo ? 0.02 : 0.05),
                  delay: col * (turbo ? 0.008 : 0.02),
                  ease: 'power2.in',
                  onComplete: () => {
                    this.trackTween(
                      gsap.fromTo(
                        tile.sprite.scale,
                        { x: tile.baseScale * 1.08, y: tile.baseScale * 0.92 },
                        {
                          x: tile.baseScale,
                          y: tile.baseScale,
                          duration: turbo ? 0.08 : 0.16,
                          ease: 'elastic.out(1, 0.5)',
                        }
                      )
                    );
                    res();
                  },
                })
              );
            })
          );
        }
      }

      this.tiles = nextTiles;
      if (dropPromises.length > 0) {
        await Promise.all(dropPromises);
        audioManager.play('megaways_reel', { volumeScale: 0.65 });
      }
      await this.wait(turbo ? 115 : 240);
    }

    // 4. Celebrate 3+ Yin-Yang Scatters with deep Temple Gong!
    if (timeline.scatterResult.count >= 3) {
      audioManager.play('gong');
      for (const pos of timeline.scatterResult.positions) {
        const tile = this.tiles[pos.col]?.[pos.row];
        if (!tile) continue;
        tile.winGlow.visible = true;
        const cPos = this.getCellCenter(pos.col, pos.row, this.reelHeights[pos.col]);
        this.effects.spawnGoldenFlameBurst(cPos.x, cPos.y, 0xe5b84b, 18);
        this.trackTween(
          gsap.fromTo(
            tile.sprite.scale,
            { x: tile.baseScale * 1.25, y: tile.baseScale * 1.25 },
            {
              x: tile.baseScale,
              y: tile.baseScale,
              duration: 0.55,
              ease: 'elastic.out(1, 0.45)',
            }
          )
        );
      }
      await this.wait(turbo ? 380 : 780);
    }
  }

  private pulseScattersInColumn(col: number): void {
    const colArr = this.tiles[col];
    if (!colArr) return;
    for (let r = 0; r < colArr.length; r++) {
      const tile = colArr[r];
      if (!tile || tile.symbol !== 'scatter') continue;
      tile.winGlow.visible = true;
      this.trackTween(
        gsap.fromTo(
          tile.sprite.scale,
          { x: tile.baseScale * 1.22, y: tile.baseScale * 1.22 },
          {
            x: tile.baseScale,
            y: tile.baseScale,
            duration: 0.42,
            ease: 'elastic.out(1, 0.45)',
          }
        )
      );
    }
  }

  /** Subtle living breathing shimmer on Golden Lion Wilds & Yin-Yang Scatters when idle */
  public updateIdle(dt: number): void {
    this.idleTime += dt;
    const pulse = 1 + 0.032 * Math.sin(this.idleTime * 3.4);
    for (let col = 0; col < this.tiles.length; col++) {
      for (let row = 0; row < this.tiles[col].length; row++) {
        const t = this.tiles[col][row];
        if (!t) continue;
        if (t.symbol === 'wild' || t.symbol === 'scatter') {
          if (!gsap.isTweening(t.sprite.scale)) {
            t.sprite.scale.set(t.baseScale * pulse);
          }
        }
      }
    }
  }

  public destroy(): void {
    this.killTweens();
    this.clearTiles();
    this.container.destroy({ children: true });
  }
}
