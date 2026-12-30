import gsap from 'gsap';
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCompactCoins } from '../../../core/types/game';
import { GRID_COLS, GRID_ROWS } from '../config/mathConfig';
import { SYMBOLS, type SymbolId } from '../config/symbols';
import type { GridCell } from '../engine/SweetBonanzaEngine';
import type { SpinTimeline } from '../engine/spinResolver';
import type { EffectsLayer } from './EffectsLayer';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export interface BoardMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
  padding: number;
}

interface CellVisual {
  uid: number;
  symbolId: SymbolId;
  multiplier?: number;
  col: number;
  row: number;
  container: Container;
  shadow: Graphics;
  sprite: Sprite;
  bloomAura?: Sprite;
  starburstRays?: Graphics;
  badgeText?: Text;
  idleTweens: gsap.core.Tween[];
}

export interface TimelineCallbacks {
  onCascadeWin?: (cascadeIndex: number, stepWin: number, cumulativeTumbleWin: number) => void;
  onBombApplied?: (bombValue: number, runningMultiplier: number) => void;
  onAnticipationChange?: (active: boolean) => void;
  onScatterCount?: (count: number) => void;
}

/**
 * WebGL PixiJS v8 GridRenderer for Sweet Bonanza 2500.
 * Uses high-resolution 3D raster WebP Sprites from the PixiJS Spritesheet Atlas,
 * additive WebGL neon glow & rotating rays on high Multiplier Bombs (100x, 500x, 2500x),
 * dramatic golden spotlight Scatter anticipation, elastic GSAP landing, and bomb smoke/trail detonations.
 */
export class GridRenderer {
  public readonly container = new Container();
  public readonly highlightLayer = new Container();
  public readonly anticipationLayer = new Container();

  private cells = new Map<number, CellVisual>();
  private metrics: BoardMetrics;
  private textures: Record<SymbolId, Texture>;
  private effects: EffectsLayer;
  private onBoardShake?: (intensity: number) => void;
  private anticipationContainer: Container | null = null;
  private anticipationTweens: gsap.core.Tween[] = [];
  private sparkTimer: number | null = null;
  private destroyed = false;

  constructor(
    textures: Record<SymbolId, Texture>,
    effects: EffectsLayer,
    initialMetrics: BoardMetrics,
    onBoardShake?: (intensity: number) => void
  ) {
    this.textures = textures;
    this.effects = effects;
    this.metrics = initialMetrics;
    this.onBoardShake = onBoardShake;
    this.container.label = 'gridLayer';
    this.highlightLayer.label = 'winHighlightLayer';
    this.anticipationLayer.label = 'anticipationLayer';

    // Subtle live fuse sparks emitted from active Multiplier Bombs on the board
    this.sparkTimer = window.setInterval(() => {
      if (this.destroyed) return;
      this.cells.forEach((v) => {
        if (v.symbolId === 'multiplier_bomb' && Math.random() < 0.6) {
          const offset = Math.min(this.metrics.cellWidth, this.metrics.cellHeight) * 0.34;
          this.effects.emitFuseSpark(
            v.container.x + offset * 0.45,
            v.container.y - offset * 0.95,
            (v.multiplier ?? 0) >= 100
          );
        }
      });
    }, 170);
  }

  public updateMetrics(metrics: BoardMetrics): void {
    this.metrics = metrics;
    this.cells.forEach((visual) => {
      const pos = this.cellCenter(visual.col, visual.row);
      visual.container.position.set(pos.x, pos.y);
      this.fitSpriteSize(visual);
    });
  }

  public cellCenter(col: number, row: number): { x: number; y: number } {
    const { x, y, padding, cellWidth, cellHeight } = this.metrics;
    return {
      x: x + padding + col * cellWidth + cellWidth / 2,
      y: y + padding + row * cellHeight + cellHeight / 2,
    };
  }

  private fitSpriteSize(visual: CellVisual): void {
    const target = Math.min(this.metrics.cellWidth, this.metrics.cellHeight) * 0.92;
    const isSpecial =
      visual.symbolId === 'scatter' || visual.symbolId === 'multiplier_bomb';
    const scaleBoost = isSpecial ? 1.1 : 0.98;
    visual.sprite.width = target * scaleBoost;
    visual.sprite.height = target * scaleBoost;

    // Grounded 3D drop shadow beneath each sprite
    visual.shadow.clear();
    visual.shadow
      .ellipse(0, target * 0.37, target * 0.35, target * 0.11)
      .fill({ color: 0x05020a, alpha: 0.38 });

    if (visual.bloomAura) {
      const mult = visual.multiplier ?? 0;
      const auraSize =
        target * (mult >= 500 ? 1.95 : mult >= 100 ? 1.65 : visual.symbolId === 'multiplier_bomb' ? 1.42 : 1.32);
      visual.bloomAura.width = auraSize;
      visual.bloomAura.height = auraSize;
    }

    if (visual.starburstRays) {
      visual.starburstRays.clear();
      const mult = visual.multiplier ?? 0;
      const rayColor = mult >= 500 ? 0x38bdf8 : mult >= 100 ? 0xfef08a : 0xf472b6;
      const rayCount = mult >= 500 ? 12 : 8;
      const outerR = target * (mult >= 500 ? 0.72 : 0.62);
      for (let i = 0; i < rayCount; i++) {
        const a = (Math.PI * 2 * i) / rayCount;
        const spread = 0.08;
        visual.starburstRays
          .moveTo(0, 0)
          .lineTo(Math.cos(a - spread) * outerR, Math.sin(a - spread) * outerR)
          .lineTo(Math.cos(a + spread) * outerR, Math.sin(a + spread) * outerR)
          .closePath()
          .fill({ color: rayColor, alpha: mult >= 500 ? 0.36 : 0.24 });
      }
    }

    if (visual.badgeText) {
      const mult = visual.multiplier ?? 0;
      const fontSize = Math.max(
        17,
        Math.round(target * (mult >= 1000 ? 0.27 : mult >= 100 ? 0.31 : 0.34))
      );
      visual.badgeText.style.fontSize = fontSize;
      visual.badgeText.position.set(0, target * 0.08);
    }
  }

  private createCellVisual(cell: GridCell, col: number, row: number): CellVisual {
    const c = new Container();
    const pos = this.cellCenter(col, row);
    c.position.set(pos.x, pos.y);
    const idleTweens: gsap.core.Tween[] = [];

    const shadow = new Graphics();
    c.addChild(shadow);

    let starburstRays: Graphics | undefined;
    let bloomAura: Sprite | undefined;

    if (cell.symbolId === 'scatter' || cell.symbolId === 'multiplier_bomb') {
      const mult = cell.multiplier ?? 0;
      // Rotating WebGL light rays behind high-value bombs (50x+) and Scatters
      if (cell.symbolId === 'scatter' || mult >= 50) {
        starburstRays = new Graphics();
        starburstRays.blendMode = 'add';
        c.addChild(starburstRays);
        idleTweens.push(
          gsap.to(starburstRays, {
            rotation: Math.PI * 2,
            duration: mult >= 500 ? 3.5 : 6.5,
            repeat: -1,
            ease: 'none',
          })
        );
      }

      // Real additive WebGL neon bloom halo behind Bombs & Scatters
      bloomAura = new Sprite(this.effects.glowTexture);
      bloomAura.anchor.set(0.5);
      bloomAura.blendMode = 'add';
      bloomAura.tint =
        cell.symbolId === 'scatter'
          ? 0xf472b6
          : mult >= 500
            ? 0x38bdf8
            : mult >= 100
              ? 0xfef08a
              : 0xf59e0b;
      bloomAura.alpha = mult >= 100 ? 0.88 : 0.62;
      c.addChild(bloomAura);

      idleTweens.push(
        gsap.to(bloomAura, {
          alpha: mult >= 100 ? 0.45 : 0.3,
          duration: mult >= 100 ? 0.45 : 0.85,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        })
      );
    }

    const sprite = new Sprite(this.textures[cell.symbolId]);
    sprite.anchor.set(0.5);
    c.addChild(sprite);

    let badgeText: Text | undefined;
    if (cell.symbolId === 'multiplier_bomb' && cell.multiplier) {
      const mult = cell.multiplier;
      const isUltra = mult >= 500;
      const isHuge = mult >= 100;
      badgeText = new Text({
        text: `${mult}x`,
        style: {
          fontFamily: 'Fredoka, Arial Rounded MT Bold, system-ui, sans-serif',
          fontSize: 30,
          fontWeight: '800',
          fill: isUltra ? '#67e8f9' : isHuge ? '#fef08a' : '#ffffff',
          stroke: { color: isUltra ? '#1e1b4b' : isHuge ? '#7f1d1d' : '#1e1b4b', width: 6.5 },
          dropShadow: {
            color: isUltra ? '#06b6d4' : '#000000',
            alpha: 0.85,
            blur: isUltra ? 12 : 6,
            distance: 2,
          },
        },
      });
      badgeText.anchor.set(0.5);
      c.addChild(badgeText);
    }

    const visual: CellVisual = {
      uid: cell.uid,
      symbolId: cell.symbolId,
      multiplier: cell.multiplier,
      col,
      row,
      container: c,
      shadow,
      sprite,
      bloomAura,
      starburstRays,
      badgeText,
      idleTweens,
    };

    this.fitSpriteSize(visual);

    if (cell.symbolId === 'multiplier_bomb') {
      idleTweens.push(
        gsap.to(c.scale, {
          x: (cell.multiplier ?? 0) >= 100 ? 1.09 : 1.06,
          y: (cell.multiplier ?? 0) >= 100 ? 1.09 : 1.06,
          duration: (cell.multiplier ?? 0) >= 100 ? 0.46 : 0.65,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        })
      );
    } else if (cell.symbolId === 'scatter') {
      idleTweens.push(
        gsap.to(sprite, {
          rotation: 0.08,
          duration: 0.85,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        })
      );
    }

    this.container.addChild(c);
    this.cells.set(cell.uid, visual);
    return visual;
  }

  private flashWinningTiles(
    positions: Array<{ col: number; row: number }>,
    color: number,
    duration: number
  ): void {
    const { x, y, padding, cellWidth, cellHeight } = this.metrics;
    for (const pos of positions) {
      const tile = new Graphics();
      const tx = x + padding + pos.col * cellWidth + 3;
      const ty = y + padding + pos.row * cellHeight + 3;
      tile
        .roundRect(tx, ty, cellWidth - 6, cellHeight - 6, 14)
        .fill({ color, alpha: 0.28 })
        .stroke({ color: 0xfef08a, width: 2.8, alpha: 0.95 });
      tile.blendMode = 'add';
      this.highlightLayer.addChild(tile);

      gsap.to(tile, {
        alpha: 0,
        duration,
        ease: 'power2.in',
        onComplete: () => {
          if (!tile.destroyed) {
            this.highlightLayer.removeChild(tile);
            tile.destroy();
          }
        },
      });
    }
  }

  public setGridImmediate(grid: GridCell[][]): void {
    this.clearGrid();
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        this.createCellVisual(grid[col][row], col, row);
      }
    }
  }

  public clearGrid(): void {
    this.stopAnticipation();
    this.highlightLayer.removeChildren().forEach((c) => c.destroy());
    this.cells.forEach((v) => {
      v.idleTweens.forEach((t) => t.kill());
      gsap.killTweensOf(v.container);
      gsap.killTweensOf(v.container.scale);
      gsap.killTweensOf(v.sprite);
      if (!v.container.destroyed) {
        this.container.removeChild(v.container);
        v.container.destroy({ children: true });
      }
    });
    this.cells.clear();
  }

  private showAnticipationOnColumn(col: number): void {
    this.stopAnticipation();
    if (this.destroyed) return;

    const { x, y, padding, cellWidth, height } = this.metrics;
    const colX = x + padding + col * cellWidth;
    const colY = y + padding;
    const colH = height - padding * 2;

    const wrap = new Container();

    // Additive golden curtain + neon rails
    const curtain = new Graphics();
    curtain
      .roundRect(colX + 2, colY + 2, cellWidth - 4, colH - 4, 14)
      .fill({ color: 0xfde047, alpha: 0.18 })
      .stroke({ color: 0xfef08a, width: 4.5, alpha: 0.98 });
    curtain.blendMode = 'add';
    wrap.addChild(curtain);

    // Top & bottom spotlight flares
    const topFlare = new Sprite(this.effects.glowTexture);
    topFlare.anchor.set(0.5);
    topFlare.blendMode = 'add';
    topFlare.tint = 0xfef08a;
    topFlare.position.set(colX + cellWidth / 2, colY + 12);
    topFlare.width = cellWidth * 1.4;
    topFlare.height = cellWidth * 0.9;
    wrap.addChild(topFlare);

    const botFlare = new Sprite(this.effects.glowTexture);
    botFlare.anchor.set(0.5);
    botFlare.blendMode = 'add';
    botFlare.tint = 0xf472b6;
    botFlare.position.set(colX + cellWidth / 2, colY + colH - 12);
    botFlare.width = cellWidth * 1.4;
    botFlare.height = cellWidth * 0.9;
    wrap.addChild(botFlare);

    this.anticipationLayer.addChild(wrap);
    this.anticipationContainer = wrap;

    this.anticipationTweens.push(
      gsap.to(curtain, {
        alpha: 0.35,
        duration: 0.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      }),
      gsap.to([topFlare.scale, botFlare.scale], {
        x: 1.25,
        y: 1.25,
        duration: 0.28,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
    );
  }

  private stopAnticipation(): void {
    this.anticipationTweens.forEach((t) => t.kill());
    this.anticipationTweens = [];
    if (this.anticipationContainer && !this.anticipationContainer.destroyed) {
      this.anticipationLayer.removeChild(this.anticipationContainer);
      this.anticipationContainer.destroy({ children: true });
    }
    this.anticipationContainer = null;
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(() => {
      if (!this.container.destroyed) resolve();
    }, ms));
  }

  public async playSpinTimeline(
    timeline: SpinTimeline,
    turbo: boolean,
    callbacks?: TimelineCallbacks
  ): Promise<void> {
    // Normal = 1.0 (enjoyable, readable cadence); Turbo = 0.42 (~58% faster)
    const speed = turbo ? 0.42 : 1.0;

    // 1) Drop existing symbols out bottom of the board
    if (this.cells.size > 0) {
      const dropOutPromises: Promise<void>[] = [];
      const dropDistance = this.metrics.height + this.metrics.cellHeight * 1.4;

      this.cells.forEach((visual) => {
        visual.idleTweens.forEach((t) => t.kill());
        dropOutPromises.push(
          new Promise((resolve) => {
            gsap.to(visual.container, {
              y: visual.container.y + dropDistance,
              duration: 0.28 * speed,
              delay: visual.col * 0.032 * speed,
              ease: 'power2.in',
              onComplete: resolve,
            });
          })
        );
      });
      await Promise.all(dropOutPromises);
      this.clearGrid();
    }

    if (this.destroyed) return;

    // 2) Drop new 6x5 grid column-by-column (~640ms Normal / ~270ms Turbo) with Scatter anticipation
    let landedScatters = 0;
    const anticipationStart = timeline.anticipationFromCol;

    for (let col = 0; col < GRID_COLS; col++) {
      if (this.destroyed) return;
      const inAnticipation =
        anticipationStart !== null && col >= anticipationStart && !turbo;

      if (inAnticipation) {
        this.showAnticipationOnColumn(col);
        callbacks?.onAnticipationChange?.(true);
        audioManager.play('anticipation', { volumeScale: 0.9 });
        await this.wait(460);
      }

      const colPromises: Promise<void>[] = [];
      let colHasScatter = false;
      let colHasBomb = false;

      for (let row = GRID_ROWS - 1; row >= 0; row--) {
        const cell = timeline.initialGrid[col][row];
        if (cell.symbolId === 'scatter') colHasScatter = true;
        if (cell.symbolId === 'multiplier_bomb') colHasBomb = true;

        const visual = this.createCellVisual(cell, col, row);
        const dest = this.cellCenter(col, row);
        const startY =
          this.metrics.y - this.metrics.cellHeight * (GRID_ROWS - row + 0.6);
        visual.container.position.set(dest.x, startY);

        const rowDelay = (GRID_ROWS - 1 - row) * (inAnticipation ? 0.056 : 0.032) * speed;
        const duration = (inAnticipation ? 0.62 : 0.42) * speed;

        colPromises.push(
          new Promise((resolve) => {
            gsap.to(visual.container, {
              y: dest.y,
              duration,
              delay: rowDelay,
              ease: 'back.out(1.2)',
              onComplete: () => {
                gsap.fromTo(
                  visual.container.scale,
                  { x: 1.14, y: 0.86 },
                  { x: 1, y: 1, duration: 0.19 * speed, ease: 'elastic.out(1.15, 0.45)' }
                );
                resolve();
              },
            });
          })
        );
      }

      if (inAnticipation) {
        await Promise.all(colPromises);
      } else {
        await this.wait(Math.round(78 * speed));
        window.setTimeout(() => {
          if (!this.destroyed) audioManager.playDrop(col);
        }, Math.round(210 * speed));
      }

      if (colHasScatter) {
        landedScatters++;
        window.setTimeout(() => {
          if (!this.destroyed) {
            audioManager.play('scatter_land', { rate: 1 + (landedScatters - 1) * 0.08 });
            callbacks?.onScatterCount?.(landedScatters);
          }
        }, Math.round((inAnticipation ? 0 : 230) * speed));
      }
      if (colHasBomb) {
        window.setTimeout(() => {
          if (!this.destroyed) audioManager.play('bomb_land');
        }, Math.round(250 * speed));
      }

      if (col === GRID_COLS - 1 && !inAnticipation) {
        await Promise.all(colPromises);
      }
    }

    this.stopAnticipation();
    callbacks?.onAnticipationChange?.(false);
    // Natural beat so the player clearly sees the landed board before wins evaluate
    await this.wait(Math.round(180 * speed));

    // 3) Cascading tumbles with clear win reading pause & tumble cascade rhythm
    let cumulativeTumbleWin = 0;

    for (const step of timeline.cascades) {
      if (this.destroyed) return;

      cumulativeTumbleWin = roundCoinAmount((cumulativeTumbleWin + step.stepWin));
      audioManager.playCascade(step.cascadeIndex);
      callbacks?.onCascadeWin?.(step.cascadeIndex, step.stepWin, cumulativeTumbleWin);

      const winnerUids = new Set(step.removed.map((r) => r.uid));

      // Dim non-winning symbols subtly so winning symbols stand out unmistakably
      this.cells.forEach((visual) => {
        if (!winnerUids.has(visual.uid)) {
          gsap.to(visual.container, { alpha: 0.34, duration: 0.16 * speed, ease: 'power1.out' });
        }
      });

      for (const cl of step.clusters) {
        this.flashWinningTiles(cl.positions, SYMBOLS[cl.symbolId].particleColor, 0.72 * speed);
      }
      if (step.removed.length >= 10) {
        this.onBoardShake?.(6);
      }

      // Highlight & swell winning symbols for clear reading
      for (const rem of step.removed) {
        const visual = this.cells.get(rem.uid);
        if (!visual) continue;
        visual.idleTweens.forEach((t) => t.kill());
        gsap
          .timeline()
          .to(visual.container.scale, {
            x: 1.24,
            y: 1.24,
            duration: 0.18 * speed,
            ease: 'back.out(2.2)',
          })
          .to(visual.container, {
            rotation: 0.1,
            duration: 0.08 * speed,
            yoyo: true,
            repeat: 3,
            ease: 'sine.inOut',
          });
      }

      const mainCluster = step.clusters[0];
      if (mainCluster) {
        const avgPos = mainCluster.positions.reduce(
          (acc, p) => {
            const c = this.cellCenter(p.col, p.row);
            return { x: acc.x + c.x, y: acc.y + c.y };
          },
          { x: 0, y: 0 }
        );
        const cx = avgPos.x / mainCluster.positions.length;
        const cy = avgPos.y / mainCluster.positions.length;
        const label =
          step.cascadeIndex > 0
            ? `+${formatCompactCoins(step.stepWin)}  (×${step.cascadeIndex + 1} CASCATA)`
            : `+${formatCompactCoins(step.stepWin)}`;
        this.effects.spawnFloatingText(cx, cy, label, {
          color: '#fef08a',
          strokeColor: '#881337',
          fontSize: step.cascadeIndex >= 2 ? 32 : 28,
          duration: Math.max(0.75, 1.25 * speed),
        });
      }

      // Pausa de leitura (~520ms Normal / ~220ms Turbo) before exploding winners
      await this.wait(Math.round(520 * speed));
      if (this.destroyed) return;

      // Pop & shrink winners cleanly
      const popPromises: Promise<void>[] = [];
      for (const rem of step.removed) {
        const visual = this.cells.get(rem.uid);
        if (!visual) continue;
        popPromises.push(
          new Promise((resolve) => {
            gsap.to(visual.container.scale, {
              x: 0.05,
              y: 0.05,
              duration: 0.15 * speed,
              ease: 'back.in(1.8)',
              onComplete: resolve,
            });
          })
        );
      }
      await Promise.all(popPromises);

      for (const rem of step.removed) {
        const visual = this.cells.get(rem.uid);
        if (!visual) continue;
        const pos = this.cellCenter(rem.col, rem.row);
        const color = SYMBOLS[rem.symbolId].particleColor;
        this.effects.emitSymbolBurst(pos.x, pos.y, color, turbo ? 10 : 16);

        this.container.removeChild(visual.container);
        visual.container.destroy({ children: true });
        this.cells.delete(rem.uid);
      }

      // Restore non-winning symbols brightness before gravity drop
      this.cells.forEach((visual) => {
        gsap.to(visual.container, { alpha: 1, duration: 0.14 * speed, ease: 'power1.out' });
      });

      if (this.destroyed) return;

      // Tumble cascade pause (~300ms Normal / ~125ms Turbo) between explosion and new fall
      await this.wait(Math.round(300 * speed));
      if (this.destroyed) return;

      const gravityPromises: Promise<void>[] = [];

      for (const fall of step.falls) {
        const visual = this.cells.get(fall.uid);
        if (!visual) continue;
        visual.row = fall.toRow;
        const dest = this.cellCenter(fall.col, fall.toRow);
        const distRows = fall.toRow - fall.fromRow;
        gravityPromises.push(
          new Promise((resolve) => {
            gsap.to(visual.container, {
              y: dest.y,
              duration: (0.26 + distRows * 0.058) * speed,
              ease: 'bounce.out',
              onComplete: resolve,
            });
          })
        );
      }

      let spawnedBomb = false;
      for (const spawn of step.spawns) {
        if (spawn.symbolId === 'multiplier_bomb') spawnedBomb = true;
        const visual = this.createCellVisual(
          {
            uid: spawn.uid,
            symbolId: spawn.symbolId,
            multiplier: spawn.multiplier,
          },
          spawn.col,
          spawn.toRow
        );
        const dest = this.cellCenter(spawn.col, spawn.toRow);
        const startY =
          this.metrics.y +
          this.metrics.padding +
          spawn.spawnRow * this.metrics.cellHeight -
          this.metrics.cellHeight * 0.5;
        visual.container.position.set(dest.x, startY);

        gravityPromises.push(
          new Promise((resolve) => {
            gsap.to(visual.container, {
              y: dest.y,
              duration: (0.33 + Math.abs(spawn.spawnRow) * 0.048) * speed,
              delay: spawn.col * 0.022 * speed,
              ease: 'back.out(1.2)',
              onComplete: resolve,
            });
          })
        );
      }

      await Promise.all(gravityPromises);
      audioManager.playDrop(2);
      if (spawnedBomb) {
        audioManager.play('bomb_land');
      }
      await this.wait(Math.round(220 * speed));
    }

    // 4) Detonate Multiplier Bombs (~600-700ms per bomb Normal / ~260ms Turbo)
    if (timeline.tumbleWin > 0 && timeline.bombs.length > 0 && !this.destroyed) {
      const targetX = this.metrics.x + this.metrics.width / 2;
      const targetY = this.metrics.y + this.metrics.height + 6;
      let runningMult = 0;

      await this.wait(Math.round(180 * speed));

      for (const bomb of timeline.bombs) {
        if (this.destroyed) return;
        const visual = this.cells.get(bomb.uid);
        const pos = this.cellCenter(bomb.col, bomb.row);

        if (visual) {
          visual.idleTweens.forEach((t) => t.kill());
          await new Promise<void>((resolve) => {
            gsap
              .timeline({ onComplete: resolve })
              .to(visual.container.scale, {
                x: 1.48,
                y: 1.48,
                duration: 0.25 * speed,
                ease: 'back.out(2.6)',
              })
              .to(visual.container.scale, { x: 0.9, y: 0.9, duration: 0.11 * speed })
              .to(visual.container.scale, { x: 1.2, y: 1.2, duration: 0.14 * speed });
          });
        }

        audioManager.play('bomb_explode', {
          rate: bomb.value >= 100 ? 0.85 : 1.05,
        });
        this.onBoardShake?.(bomb.value >= 100 ? 14 : 8);
        this.effects.emitBombExplosion(pos.x, pos.y, bomb.value);

        await this.effects.flyMultiplierBadge(
          pos.x,
          pos.y,
          targetX,
          targetY,
          bomb.value,
          speed
        );

        runningMult += bomb.value;
        callbacks?.onBombApplied?.(bomb.value, runningMult);
        await this.wait(Math.round(180 * speed));
      }

      if (timeline.totalMultiplier > 1) {
        this.effects.spawnFloatingText(
          this.metrics.x + this.metrics.width / 2,
          this.metrics.y + this.metrics.height * 0.45,
          `${formatCompactCoins(timeline.tumbleWin)} × ${timeline.totalMultiplier} = ${formatCompactCoins(timeline.totalWin)}!`,
          {
            color: '#fef08a',
            strokeColor: '#7f1d1d',
            fontSize: 34,
            duration: Math.max(0.95, 1.65 * speed),
          }
        );
        await this.wait(Math.round(720 * speed));
      }
    }

    // 5) Scatter Celebration
    if (
      (timeline.scatterResult.triggeredFreeSpins ||
        timeline.scatterResult.retriggeredFreeSpins) &&
      !this.destroyed
    ) {
      audioManager.play('free_spins_trigger');
      this.onBoardShake?.(9);
      for (const pos of timeline.scatterResult.positions) {
        const pt = this.cellCenter(pos.col, pos.row);
        this.effects.emitSymbolBurst(pt.x, pt.y, 0xf472b6, 20);
      }
      this.effects.spawnFloatingText(
        this.metrics.x + this.metrics.width / 2,
        this.metrics.y + this.metrics.height * 0.48,
        timeline.scatterResult.retriggeredFreeSpins
          ? `+${timeline.scatterResult.awardedSpins} RODADAS GRÁTIS!`
          : `${timeline.scatterResult.count}× SCATTER! +${timeline.scatterResult.awardedSpins} RODADAS GRÁTIS!`,
        {
          color: '#ffffff',
          strokeColor: '#9d174d',
          fontSize: 32,
          duration: 1.6,
        }
      );
      await this.wait(Math.round(850 * (turbo ? 0.55 : 1.0)));
    }
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.sparkTimer !== null) {
      window.clearInterval(this.sparkTimer);
      this.sparkTimer = null;
    }
    this.clearGrid();
    this.highlightLayer.destroy({ children: true });
    this.container.destroy({ children: true });
    this.anticipationLayer.destroy({ children: true });
  }
}
