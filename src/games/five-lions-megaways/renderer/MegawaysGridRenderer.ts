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
  winGlow: Graphics;
  wildAura: Graphics;
  sprite: Sprite;
  baseScale: number;
  baseX: number;
  baseY: number;
}

/**
 * Dynamic 6-Reel Megaways WebGL Renderer (2–7 outer reels, 2–8 inner reels = up to 200,704 Ways).
 * Pragmatic Play-style animations:
 * - Gravitational drops with smooth acceleration + tactile elastic bounce settle
 * - Yin-Yang Scatter smooth rotation + golden flash on land, 2-Scatter Taiko blazing anticipation
 * - Winning cells: radiant golden contour + synchronized pulsation/tremor before golden/ruby explosion
 * - Golden Lion Wild: zoom + energetic pulse + glowing eyes/mane aura + sparks + 3D multiplier badge flight
 */
export class MegawaysGridRenderer {
  public readonly container: Container;
  private readonly clipMask: Graphics;
  private readonly tilesLayer: Container;
  private readonly textures: Record<FiveLionsSymbolId, Texture>;
  private readonly effects: EffectsLayer;

  private board: MegawaysBoardRect = { x: 0, y: 0, width: 720, height: 420 };
  private winTarget: { x: number; y: number } | null = null;
  private reelHeights: number[] = [5, 6, 7, 7, 6, 5];
  private tiles: (MegawaysTile | null)[][] = [];
  private activeTweens: (gsap.core.Tween | gsap.core.Timeline)[] = [];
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

  public setLayout(rect: MegawaysBoardRect, winTarget?: { x: number; y: number }): void {
    this.board = rect;
    this.winTarget = winTarget ?? {
      x: rect.x + rect.width * 0.5,
      y: rect.y + rect.height * 0.5,
    };
    this.clipMask.clear();
    this.clipMask
      .roundRect(rect.x, rect.y, rect.width, rect.height, 6)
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

    const wildAura = new Graphics();
    wildAura.visible = false;

    const sprite = new Sprite(this.textures[symbol]);
    sprite.anchor.set(0.5);

    wrap.addChild(backplate, wildAura, winGlow, sprite);

    const tile: MegawaysTile = {
      symbol,
      wrap,
      backplate,
      winGlow,
      wildAura,
      sprite,
      baseScale: 1,
      baseX: 0,
      baseY: 0,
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
    const padX = Math.max(2, colW * 0.042);
    const padY = Math.max(1.5, rowH * 0.032);
    const innerW = Math.max(10, colW - padX * 2);
    const innerH = Math.max(10, rowH - padY * 2);
    const radius = Math.min(8, innerH * 0.14);

    // Subtle dark imperial lacquer cell tile (high contrast for 3D gold & gemstone symbols)
    tile.backplate.clear();
    tile.backplate
      .roundRect(-innerW * 0.5, -innerH * 0.5, innerW, innerH, radius)
      .fill({ color: 0x08132e, alpha: 0.78 })
      .stroke({ width: 1, color: 0xe5b84b, alpha: 0.18 });

    // Radiant double-layered golden winning contour
    tile.winGlow.clear();
    tile.winGlow
      .roundRect(-innerW * 0.5 - 1, -innerH * 0.5 - 1, innerW + 2, innerH + 2, radius + 1)
      .fill({ color: 0xffc83d, alpha: 0.24 })
      .stroke({ width: 3, color: 0xfff0a8, alpha: 0.98 });
    tile.winGlow
      .roundRect(-innerW * 0.5 - 3.5, -innerH * 0.5 - 3.5, innerW + 7, innerH + 7, radius + 3)
      .stroke({ width: 2, color: 0xf59e0b, alpha: 0.55 });

    // Golden radiant mane/eye aura (used when Golden Lion Wild activates)
    const auraR = Math.min(innerW, innerH) * 0.56;
    tile.wildAura.clear();
    tile.wildAura
      .circle(0, 0, auraR)
      .fill({ color: 0xffd15c, alpha: 0.36 })
      .circle(0, 0, auraR * 0.72)
      .fill({ color: 0xfff5cc, alpha: 0.48 });

    // Scale 512x512 3D sprite crisply inside the dynamic Megaways slot cell
    const isSpecial = tile.symbol === 'wild' || tile.symbol === 'scatter';
    const maxW = innerW * (isSpecial ? 0.98 : 0.94);
    const maxH = innerH * (isSpecial ? 0.98 : 0.94);
    const texW = Math.max(1, tile.sprite.texture.width);
    const texH = Math.max(1, tile.sprite.texture.height);
    const sc = Math.min(maxW / texW, maxH / texH);
    tile.baseScale = sc;
    tile.sprite.scale.set(sc);

    const pos = this.getCellCenter(col, row, rowsInCol);
    tile.baseX = pos.x;
    tile.baseY = pos.y;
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
    return new Promise((resolve) => window.setTimeout(() => {
      if (!this.container.destroyed) resolve();
    }, ms));
  }

  private trackTween<T extends gsap.core.Tween | gsap.core.Timeline>(tw: T): T {
    this.activeTweens.push(tw);
    return tw;
  }

  /**
   * Gravitational drop + subtle elastic overshoot bounce & tactile squash-stretch settle.
   */
  private animateTileLanding(
    tile: MegawaysTile,
    targetY: number,
    dropDur: number,
    delay: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((res) => {
      const bounceOvershoot = turbo ? 3.5 : 7.5;
      const tl = this.trackTween(
        gsap.timeline({
          delay,
          onComplete: () => res(),
        })
      );
      // Gravity-accelerated fall past rest point slightly
      tl.to(tile.wrap, {
        y: targetY + bounceOvershoot,
        duration: dropDur,
        ease: 'power2.in',
      });
      // Elastic settle back to exact cell center + subtle squash & stretch
      tl.to(
        tile.wrap,
        {
          y: targetY,
          duration: turbo ? 0.09 : 0.19,
          ease: 'elastic.out(1.05, 0.52)',
        },
        '>'
      );
      tl.fromTo(
        tile.sprite.scale,
        { x: tile.baseScale * 1.09, y: tile.baseScale * 0.91 },
        {
          x: tile.baseScale,
          y: tile.baseScale,
          duration: turbo ? 0.09 : 0.2,
          ease: 'elastic.out(1, 0.5)',
        },
        '<'
      );
    });
  }

  /**
   * Plays a full 5 Lions Megaways spin timeline:
   * 1) Old symbols sweep down & clear
   * 2) Dynamic 6-reel gravity drop-in with real-time Megaways reveal, Yin-Yang rotation flash & Taiko anticipation
   * 3) Tumble loop: golden contours, synchronized win pulse + tremor, Golden Lion Wild roar + 3D multiplier flight,
   *    golden/ruby flame explosion, gravitational drop + elastic bounce refill preserving locked reel heights!
   */
  public async playTimeline(
    timeline: FiveLionsTimeline,
    turbo: boolean,
    callbacks?: FiveLionsPlaybackCallbacks
  ): Promise<void> {
    this.killTweens();

    // 1. Sweep previous tiles downward cleanly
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
                alpha: 0.25,
                duration: exitDur,
                delay: col * (turbo ? 0.014 : 0.024),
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
        audioManager.play('taiko_anticipation', { volumeScale: 0.92 });
      }

      if (isAnticipatedReel) {
        const colRect = this.getReelColumnRect(col);
        this.effects.setAnticipationColumn(true, colRect.x, colRect.y, colRect.w, colRect.h);
        await this.wait(520);
      }

      const dropDur = isAnticipatedReel ? 0.28 : turbo ? 0.14 : 0.32;
      const colPromises: Promise<void>[] = [];
      let landedScatter = false;

      for (let row = 0; row < rows; row++) {
        const sym = timeline.initialGrid[col][row];
        if (sym === 'scatter') landedScatter = true;
        const tile = this.createTile(sym, col, row, rows);
        const finalPos = this.getCellCenter(col, row, rows);
        tile.baseX = finalPos.x;
        tile.baseY = finalPos.y;
        tile.wrap.position.set(finalPos.x, this.board.y - (rows - row) * 82 - 36);
        this.tilesLayer.addChild(tile.wrap);
        this.tiles[col][row] = tile;

        colPromises.push(
          this.animateTileLanding(
            tile,
            finalPos.y,
            dropDur,
            (rows - 1 - row) * (turbo ? 0.008 : 0.018),
            turbo
          )
        );
      }

      if (isAnticipatedReel) {
        await Promise.all(colPromises);
        audioManager.play('megaways_reel', { rate: 0.92 + col * 0.04 });
        if (landedScatter) {
          audioManager.play('scatter_land', { rate: 1.0 + col * 0.05 });
          this.animateScattersInColumn(col);
        }
      } else {
        const staggerWait = turbo ? 34 : 84;
        void Promise.all(colPromises).then(() => {
          audioManager.play('megaways_reel', { rate: 0.95 + col * 0.03 });
          if (landedScatter) {
            audioManager.play('scatter_land', { rate: 0.96 + col * 0.04 });
            this.animateScattersInColumn(col);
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

    // 3. Play each Tumble Cascade step with golden contours, win tremor, Wild Lion roar & gravity bounce!
    for (const step of timeline.cascades) {
      const removedSet = new Set(step.removedCells.map((c) => `${c.col}:${c.row}`));
      const winningTiles: MegawaysTile[] = [];
      const winningWildTiles: MegawaysTile[] = [];

      // Dim non-winning tiles & illuminate all winning Ways with glowing golden contours
      for (let col = 0; col < FIVE_LIONS_REELS; col++) {
        for (let row = 0; row < this.tiles[col].length; row++) {
          const tile = this.tiles[col][row];
          if (!tile) continue;
          const isWin = removedSet.has(`${col}:${row}`);
          if (isWin) {
            tile.winGlow.visible = true;
            tile.wrap.alpha = 1;
            winningTiles.push(tile);
            if (tile.symbol === 'wild') {
              winningWildTiles.push(tile);
            }
          } else {
            this.trackTween(
              gsap.to(tile.wrap, {
                alpha: 0.34,
                duration: turbo ? 0.1 : 0.18,
              })
            );
          }
        }
      }

      // Synchronized pulsation + energetic tremor on all winning tiles
      for (const tile of winningTiles) {
        const isWild = tile.symbol === 'wild';
        const peak = tile.baseScale * (isWild ? 1.26 : 1.15);
        const mid = tile.baseScale * (isWild ? 1.14 : 1.07);

        const pulseTl = this.trackTween(gsap.timeline());
        pulseTl
          .to(tile.sprite.scale, {
            x: peak,
            y: peak,
            duration: turbo ? 0.09 : 0.18,
            ease: 'back.out(2.2)',
          })
          .to(tile.sprite.scale, {
            x: mid,
            y: mid,
            duration: turbo ? 0.07 : 0.14,
            ease: 'sine.inOut',
          })
          .to(tile.sprite.scale, {
            x: peak,
            y: peak,
            duration: turbo ? 0.07 : 0.14,
            ease: 'sine.out',
          });

        // Synchronized micro-tremor (rotation + horizontal vibration)
        const tremorTl = this.trackTween(gsap.timeline());
        const amp = isWild ? 0.065 : 0.042;
        const stepT = turbo ? 0.032 : 0.055;
        tremorTl
          .to(tile.sprite, { rotation: -amp, duration: stepT })
          .to(tile.sprite, { rotation: amp, duration: stepT })
          .to(tile.sprite, { rotation: -amp * 0.7, duration: stepT })
          .to(tile.sprite, { rotation: amp * 0.7, duration: stepT })
          .to(tile.sprite, { rotation: 0, duration: stepT });

        // Shimmering golden contour pulse
        this.trackTween(
          gsap.fromTo(
            tile.winGlow,
            { alpha: 0.6 },
            {
              alpha: 1,
              duration: turbo ? 0.1 : 0.18,
              repeat: 2,
              yoyo: true,
              ease: 'sine.inOut',
            }
          )
        );
      }

      audioManager.playCascade(step.stepIndex);

      const centerX = this.board.x + this.board.width * 0.5;
      const centerY = this.board.y + this.board.height * 0.48;
      const flyTarget = this.winTarget ?? { x: centerX, y: centerY };

      // Signature Golden Lion Wild activation: mane/eye glow, roar sparks & 3D Multiplier Badge flight!
      if (step.wildMultiplier > 0 && step.winningWildCells.length > 0) {
        // Activate radiant golden aura on ALL winning Golden Lion Wilds
        for (const wt of winningWildTiles) {
          wt.wildAura.visible = true;
          this.trackTween(
            gsap.fromTo(
              wt.wildAura.scale,
              { x: 0.75, y: 0.75 },
              {
                x: 1.32,
                y: 1.32,
                duration: turbo ? 0.14 : 0.28,
                repeat: 1,
                yoyo: true,
                ease: 'sine.inOut',
              }
            )
          );
        }

        // Brief beat so player enjoys the roaring Lions & golden contours
        await this.wait(turbo ? 120 : 280);
        audioManager.play('lion_roar', {
          volumeScale: step.wildMultiplier >= 10 ? 1.0 : 0.88,
        });

        // Blast golden eye flares & sparks from every winning Wild Lion
        for (const wc of step.winningWildCells) {
          const wp = this.getCellCenter(wc.col, wc.row, this.reelHeights[wc.col]);
          this.effects.spawnWildRoarBlast(wp.x, wp.y);
        }

        const leadWild = step.winningWildCells[0];
        const wPos = this.getCellCenter(
          leadWild.col,
          leadWild.row,
          this.reelHeights[leadWild.col]
        );
        await this.effects.launchWildMultiplierFlight(
          wPos.x,
          wPos.y,
          flyTarget.x,
          flyTarget.y,
          step.wildMultiplier,
          turbo
        );
      } else {
        // Clear reading pause (~540ms Normal / ~220ms Turbo) before exploding winning Ways
        await this.wait(turbo ? 220 : 540);
      }

      // Rolling floating gold win payout & notify HUD / bottom cabinet rolling counter
      this.effects.spawnFloatingWin(
        centerX,
        centerY,
        step.stepTotalWin,
        formatCoins,
        step.wildMultiplier
      );
      callbacks?.onCascadeWin?.(
        step.stepIndex,
        step.stepTotalWin,
        step.cumulativeWin,
        step.wildMultiplier
      );

      // Explode winning tiles in golden & ruby flames!
      for (const cell of step.removedCells) {
        const tile = this.tiles[cell.col]?.[cell.row];
        if (!tile) continue;
        const pos = this.getCellCenter(cell.col, cell.row, this.reelHeights[cell.col]);
        const accent = FIVE_LIONS_SYMBOLS[tile.symbol]?.accentHex ?? 0xf59e0b;
        this.effects.spawnGoldenFlameBurst(pos.x, pos.y, accent, 16);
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

      // Tumble cascade pause (~290ms Normal / ~120ms Turbo) between explosion and gravity refill
      await this.wait(turbo ? 120 : 290);

      // Apply gravity drops & spawn new symbols matching each reel's locked row count
      const nextTiles: (MegawaysTile | null)[][] = Array.from(
        { length: FIVE_LIONS_REELS },
        (_, c) => new Array<MegawaysTile | null>(this.reelHeights[c]).fill(null)
      );
      const dropPromises: Promise<void>[] = [];
      const gravDur = turbo ? 0.14 : 0.28;

      for (let col = 0; col < FIVE_LIONS_REELS; col++) {
        const rows = this.reelHeights[col];
        const survivors: MegawaysTile[] = [];
        for (let r = 0; r < rows; r++) {
          const t = this.tiles[col][r];
          if (t) survivors.push(t);
        }
        const missing = rows - survivors.length;

        // Surviving symbols fall by gravity + elastic settle
        for (let i = 0; i < survivors.length; i++) {
          const toRow = missing + i;
          const tile = survivors[i];
          nextTiles[col][toRow] = tile;
          const target = this.getCellCenter(col, toRow, rows);
          tile.baseX = target.x;
          tile.baseY = target.y;
          if (Math.abs(tile.wrap.y - target.y) > 2) {
            dropPromises.push(
              this.animateTileLanding(tile, target.y, gravDur, 0, turbo)
            );
          }
        }

        // Fresh symbols accelerate in from above + elastic bounce on landing
        for (let row = 0; row < missing; row++) {
          const sym = step.gridAfter[col][row];
          const tile = this.createTile(sym, col, row, rows);
          const target = this.getCellCenter(col, row, rows);
          tile.baseX = target.x;
          tile.baseY = target.y;
          tile.wrap.position.set(
            target.x,
            this.board.y - (missing - row) * (this.board.height / rows) - 28
          );
          this.tilesLayer.addChild(tile.wrap);
          nextTiles[col][row] = tile;

          dropPromises.push(
            this.animateTileLanding(
              tile,
              target.y,
              gravDur + (turbo ? 0.02 : 0.04),
              col * (turbo ? 0.008 : 0.018),
              turbo
            )
          );
        }
      }

      this.tiles = nextTiles;
      if (dropPromises.length > 0) {
        await Promise.all(dropPromises);
        audioManager.play('megaways_reel', { volumeScale: 0.65 });
      }
      await this.wait(turbo ? 115 : 230);
    }

    // 4. Celebrate 3+ Yin-Yang Scatters with smooth rotation, golden flash & deep Temple Gong!
    if (timeline.scatterResult.count >= 3) {
      audioManager.play('gong');
      for (const pos of timeline.scatterResult.positions) {
        const tile = this.tiles[pos.col]?.[pos.row];
        if (!tile) continue;
        tile.winGlow.visible = true;
        const cPos = this.getCellCenter(pos.col, pos.row, this.reelHeights[pos.col]);
        this.effects.spawnScatterFlash(cPos.x, cPos.y);
        this.effects.spawnGoldenFlameBurst(cPos.x, cPos.y, 0xe5b84b, 18);
        this.trackTween(
          gsap.fromTo(
            tile.sprite,
            { rotation: 0 },
            {
              rotation: Math.PI * 2,
              duration: 0.72,
              ease: 'power2.inOut',
              onComplete: () => {
                tile.sprite.rotation = 0;
              },
            }
          )
        );
        this.trackTween(
          gsap.fromTo(
            tile.sprite.scale,
            { x: tile.baseScale * 1.28, y: tile.baseScale * 1.28 },
            {
              x: tile.baseScale,
              y: tile.baseScale,
              duration: 0.6,
              ease: 'elastic.out(1, 0.45)',
            }
          )
        );
      }
      await this.wait(turbo ? 380 : 800);
    }
  }

  /**
   * Smooth Yin-Yang rotation + radiant golden flash when a Scatter lands on a reel.
   */
  private animateScattersInColumn(col: number): void {
    const colArr = this.tiles[col];
    if (!colArr) return;
    for (let r = 0; r < colArr.length; r++) {
      const tile = colArr[r];
      if (!tile || tile.symbol !== 'scatter') continue;
      tile.winGlow.visible = true;
      const pos = this.getCellCenter(col, r, colArr.length);
      this.effects.spawnScatterFlash(pos.x, pos.y);
      this.trackTween(
        gsap.fromTo(
          tile.sprite,
          { rotation: -Math.PI * 0.5 },
          {
            rotation: Math.PI * 2,
            duration: 0.62,
            ease: 'power2.out',
            onComplete: () => {
              tile.sprite.rotation = 0;
            },
          }
        )
      );
      this.trackTween(
        gsap.fromTo(
          tile.sprite.scale,
          { x: tile.baseScale * 1.24, y: tile.baseScale * 1.24 },
          {
            x: tile.baseScale,
            y: tile.baseScale,
            duration: 0.46,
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
