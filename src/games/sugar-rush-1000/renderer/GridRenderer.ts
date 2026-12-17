import gsap from 'gsap';
import {
  Assets,
  Container,
  Graphics,
  Sprite,
  Spritesheet,
  type Texture,
} from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCoins } from '../../../core/types/game';
import {
  SUGAR_RUSH_ATLAS_DATA,
  SUGAR_RUSH_ATLAS_URL,
  SUGAR_RUSH_SPRITE_URLS,
} from '../assets';
import {
  SUGAR_RUSH_GRID_COLS,
  SUGAR_RUSH_GRID_ROWS,
} from '../config/mathConfig';
import {
  SUGAR_RUSH_SYMBOLS,
  type SugarRushSymbolId,
} from '../config/symbols';
import type { SugarRushTimeline } from '../engine/spinResolver';
import type { EffectsLayer } from './EffectsLayer';
import type { MultiplierSpotsLayer } from './MultiplierSpotsLayer';

export interface SugarRushPlaybackCallbacks {
  onCascadeWin?: (
    stepIndex: number,
    stepWin: number,
    cumulativeWin: number,
    highestSpotMult: number
  ) => void;
  onAnticipationChange?: (active: boolean) => void;
  onBigHitShake?: (intensity: number) => void;
}

interface CellSprite {
  symbolId: SugarRushSymbolId;
  sprite: Sprite;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class GridRenderer {
  public readonly container: Container;
  private readonly maskGfx: Graphics;
  private readonly symbolLayer: Container;
  private readonly anticipationGfx: Graphics;
  private readonly spotsLayer: MultiplierSpotsLayer;
  private readonly effects: EffectsLayer;

  private textures: Partial<Record<SugarRushSymbolId, Texture>> = {};
  private spritesheet: Spritesheet | null = null;
  private cells: (CellSprite | null)[][] = [];

  private boardX = 0;
  private boardY = 0;
  private cellSize = 64;
  private destroyed = false;

  constructor(spotsLayer: MultiplierSpotsLayer, effects: EffectsLayer) {
    this.spotsLayer = spotsLayer;
    this.effects = effects;

    this.container = new Container();
    this.maskGfx = new Graphics();
    this.symbolLayer = new Container();
    this.anticipationGfx = new Graphics();
    this.anticipationGfx.blendMode = 'add';
    this.anticipationGfx.visible = false;

    this.symbolLayer.mask = this.maskGfx;
    this.container.addChild(this.maskGfx, this.anticipationGfx, this.symbolLayer);

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      this.cells.push(Array.from({ length: SUGAR_RUSH_GRID_ROWS }, () => null));
    }
  }

  public async loadAssets(): Promise<void> {
    try {
      const baseTexture = await Assets.load<Texture>(SUGAR_RUSH_ATLAS_URL);
      const sheet = new Spritesheet(
        baseTexture,
        SUGAR_RUSH_ATLAS_DATA as unknown as ConstructorParameters<typeof Spritesheet>[1]
      );
      await sheet.parse();
      this.spritesheet = sheet;
      for (const id of Object.keys(SUGAR_RUSH_SYMBOLS) as SugarRushSymbolId[]) {
        if (sheet.textures[id]) {
          this.textures[id] = sheet.textures[id];
        }
      }
    } catch {
      // Fallback: load individual high-res WebP sprites directly
      const entries = Object.entries(SUGAR_RUSH_SPRITE_URLS) as [
        SugarRushSymbolId,
        string,
      ][];
      await Promise.all(
        entries.map(async ([id, url]) => {
          this.textures[id] = await Assets.load<Texture>(url);
        })
      );
    }
  }

  public layout(boardX: number, boardY: number, cellSize: number): void {
    this.boardX = boardX;
    this.boardY = boardY;
    this.cellSize = cellSize;

    const boardW = cellSize * SUGAR_RUSH_GRID_COLS;
    const boardH = cellSize * SUGAR_RUSH_GRID_ROWS;

    this.container.position.set(boardX, boardY);
    this.maskGfx.clear();
    this.maskGfx.roundRect(-2, -2, boardW + 4, boardH + 4, 14).fill({ color: 0xffffff });

    // Reposition existing sprites cleanly on resize
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (!node) continue;
        this.applySpriteMetrics(node.sprite, node.symbolId);
        node.sprite.position.set(this.cellCenterX(c), this.cellCenterY(r));
      }
    }
  }

  private cellCenterX(col: number): number {
    return col * this.cellSize + this.cellSize * 0.5;
  }

  private cellCenterY(row: number): number {
    return row * this.cellSize + this.cellSize * 0.5;
  }

  private applySpriteMetrics(sprite: Sprite, symbolId: SugarRushSymbolId): void {
    const scaleFactor = symbolId === 'scatter' ? 0.90 : 0.84;
    const target = this.cellSize * scaleFactor;
    const tex = sprite.texture;
    const maxDim = Math.max(tex.width || 256, tex.height || 256);
    const s = target / maxDim;
    sprite.scale.set(s);
  }

  private createSymbolSprite(symbolId: SugarRushSymbolId): Sprite {
    const tex = this.textures[symbolId];
    const sp = new Sprite(tex);
    sp.anchor.set(0.5);
    this.applySpriteMetrics(sp, symbolId);
    return sp;
  }

  public setGridImmediate(grid: SugarRushSymbolId[][]): void {
    this.clearSymbols();
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const sym = grid[c][r];
        const sp = this.createSymbolSprite(sym);
        sp.position.set(this.cellCenterX(c), this.cellCenterY(r));
        this.symbolLayer.addChild(sp);
        this.cells[c][r] = { symbolId: sym, sprite: sp };
      }
    }
  }

  private clearSymbols(): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (node) {
          gsap.killTweensOf(node.sprite);
          gsap.killTweensOf(node.sprite.scale);
          node.sprite.destroy();
          this.cells[c][r] = null;
        }
      }
    }
  }

  private showAnticipationColumn(col: number): void {
    const h = this.cellSize * SUGAR_RUSH_GRID_ROWS;
    this.anticipationGfx.clear();
    this.anticipationGfx
      .roundRect(col * this.cellSize + 2, 0, this.cellSize - 4, h, 10)
      .fill({ color: 0xfbbf24, alpha: 0.24 })
      .stroke({ color: 0xfef08a, width: 3, alpha: 0.9 });
    this.anticipationGfx.visible = true;
  }

  private hideAnticipation(): void {
    this.anticipationGfx.visible = false;
    this.anticipationGfx.clear();
  }

  /**
   * Plays the complete deterministic spin timeline:
   * 1) Old grid sweeps out smoothly
   * 2) New 7x7 grid drops in column-by-column (with dramatic anticipation from 2+ Scatters)
   * 3) Each winning cluster pulses, explodes with candy particles, upgrades/doubles spots,
   *    drops surviving symbols by gravity, and refills new candies from top!
   */
  public async playTimeline(
    timeline: SugarRushTimeline,
    turbo: boolean,
    callbacks: SugarRushPlaybackCallbacks = {}
  ): Promise<void> {
    if (this.destroyed) return;
    const speed = turbo ? 0.55 : 1.0;

    // 1) Sweep old symbols out downward
    const oldPromises: Promise<void>[] = [];
    const boardH = this.cellSize * SUGAR_RUSH_GRID_ROWS;
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (!node) continue;
        const p = new Promise<void>((resolve) => {
          gsap.to(node.sprite, {
            y: node.sprite.y + boardH + this.cellSize * 1.4,
            alpha: 0.35,
            duration: 0.22 * speed,
            delay: c * 0.018 * speed,
            ease: 'power2.in',
            onComplete: () => {
              node.sprite.destroy();
              resolve();
            },
          });
        });
        oldPromises.push(p);
        this.cells[c][r] = null;
      }
    }
    await Promise.all(oldPromises);
    if (this.destroyed) return;

    // Sync initial spots (zero in base game, sticky/pre-marked 2x in Free Spins)
    this.spotsLayer.setAllSpots(timeline.initialSpots, false);

    // 2) Drop in initial 7x7 grid column-by-column
    const { hasAnticipation, anticipationStartCol } = timeline.scatterResult;
    let anticipationOn = false;

    const dropPromises: Promise<void>[] = [];
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      const isAnticipatedCol = hasAnticipation && c >= anticipationStartCol;

      if (isAnticipatedCol && !anticipationOn) {
        anticipationOn = true;
        callbacks.onAnticipationChange?.(true);
        audioManager.play('anticipation', { volumeScale: 0.78 });
      }

      if (isAnticipatedCol) {
        this.showAnticipationColumn(c);
        await waitMs(turbo ? 190 : 390);
        if (this.destroyed) return;
      }

      let colHasScatter = false;
      const colPromises: Promise<void>[] = [];
      for (let r = SUGAR_RUSH_GRID_ROWS - 1; r >= 0; r--) {
        const sym = timeline.initialGrid[c][r];
        if (sym === 'scatter') colHasScatter = true;
        const sp = this.createSymbolSprite(sym);
        const targetX = this.cellCenterX(c);
        const targetY = this.cellCenterY(r);
        sp.position.set(targetX, targetY - boardH - this.cellSize * (1.2 + (6 - r) * 0.2));
        this.symbolLayer.addChild(sp);
        this.cells[c][r] = { symbolId: sym, sprite: sp };

        const delaySec = isAnticipatedCol
          ? (6 - r) * 0.018 * speed
          : (c * 0.042 + (6 - r) * 0.014) * speed;

        const dur = (isAnticipatedCol ? 0.34 : 0.30) * speed;
        const dp = new Promise<void>((resolve) => {
          gsap.to(sp, {
            y: targetY,
            duration: dur,
            delay: delaySec,
            ease: 'back.out(1.15)',
            onComplete: resolve,
          });
        });
        colPromises.push(dp);
      }

      if (isAnticipatedCol) {
        await Promise.all(colPromises);
        if (this.destroyed) return;
        audioManager.playDrop(c);
        if (colHasScatter) {
          audioManager.play('scatter_land');
          this.bounceScattersInColumn(c);
        }
      } else {
        const colIdx = c;
        const hasSc = colHasScatter;
        const wrapped = Promise.all(colPromises).then(() => {
          if (this.destroyed) return;
          audioManager.playDrop(colIdx);
          if (hasSc) {
            audioManager.play('scatter_land');
            this.bounceScattersInColumn(colIdx);
          }
        });
        dropPromises.push(wrapped);
      }
    }

    await Promise.all(dropPromises);
    if (this.destroyed) return;

    if (anticipationOn) {
      this.hideAnticipation();
      callbacks.onAnticipationChange?.(false);
    }

    // 3) Play cascading cluster wins & escalating multiplier spot upgrades
    for (let stepIdx = 0; stepIdx < timeline.cascades.length; stepIdx++) {
      if (this.destroyed) return;
      const step = timeline.cascades[stepIdx];

      const winningKeySet = new Set(step.removedCells.map((x) => `${x.col},${x.row}`));

      // 3a) Spotlight effect: subtly dim non-winning symbols while brightly illuminating the winning cluster!
      const highlightGfx = new Graphics();
      highlightGfx.blendMode = 'add';
      for (const cell of step.removedCells) {
        const cx = this.cellCenterX(cell.col);
        const cy = this.cellCenterY(cell.row);
        const hw = this.cellSize * 0.88;
        highlightGfx
          .roundRect(cx - hw / 2, cy - hw / 2, hw, hw, Math.max(8, this.cellSize * 0.16))
          .fill({ color: 0xfef08a, alpha: 0.22 })
          .stroke({ color: 0xffffff, width: 2.4, alpha: 0.92 });
      }
      this.symbolLayer.addChildAt(highlightGfx, 0);

      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
          const node = this.cells[c][r];
          if (!node) continue;
          if (!winningKeySet.has(`${c},${r}`)) {
            gsap.to(node.sprite, {
              alpha: 0.30,
              duration: 0.14 * speed,
              ease: 'power2.out',
            });
          } else {
            node.sprite.alpha = 1;
          }
        }
      }

      const pulsePromises: Promise<void>[] = [];
      for (const cell of step.removedCells) {
        const node = this.cells[cell.col][cell.row];
        if (!node) continue;
        const baseScale = node.sprite.scale.x;
        const p = new Promise<void>((resolve) => {
          gsap.to(node.sprite.scale, {
            x: baseScale * 1.22,
            y: baseScale * 1.22,
            duration: 0.18 * speed,
            yoyo: true,
            repeat: 1,
            ease: 'power2.out',
            onComplete: resolve,
          });
        });
        pulsePromises.push(p);
      }
      await Promise.all(pulsePromises);
      highlightGfx.destroy();
      if (this.destroyed) return;

      // 3b) Audio pop (C Major Scale ascending!) + floating cluster win labels
      audioManager.playCascade(stepIdx);

      let highestStepMult = 0;
      for (const up of step.spotUpgrades) {
        if (up.newMultiplier > highestStepMult) highestStepMult = up.newMultiplier;
      }

      for (const cl of step.clusters) {
        let sumX = 0;
        let sumY = 0;
        for (const cell of cl.cells) {
          sumX += this.boardX + this.cellCenterX(cell.col);
          sumY += this.boardY + this.cellCenterY(cell.row);
        }
        const cx = sumX / cl.cells.length;
        const cy = sumY / cl.cells.length;
        this.effects.spawnClusterWinText(
          cx,
          cy,
          `+${formatCoins(cl.totalPayout)}`,
          cl.multiplierSum
        );
      }

      callbacks.onCascadeWin?.(
        stepIdx,
        step.stepWin,
        step.cumulativeWin,
        highestStepMult
      );

      // 3c) Explode winning candies with sugar bursts + upgrade/double multiplier spots!
      const popPromises: Promise<void>[] = [];
      for (const cell of step.removedCells) {
        const node = this.cells[cell.col][cell.row];
        if (!node) continue;
        const wx = this.boardX + this.cellCenterX(cell.col);
        const wy = this.boardY + this.cellCenterY(cell.row);
        const accent = SUGAR_RUSH_SYMBOLS[node.symbolId].accentHex;
        this.effects.spawnCandyBurst(wx, wy, accent, 10);

        const p = new Promise<void>((resolve) => {
          gsap.to(node.sprite.scale, {
            x: 0.05,
            y: 0.05,
            duration: 0.17 * speed,
            ease: 'back.in(2)',
          });
          gsap.to(node.sprite, {
            alpha: 0,
            duration: 0.17 * speed,
            onComplete: () => {
              node.sprite.destroy();
              resolve();
            },
          });
        });
        popPromises.push(p);
        this.cells[cell.col][cell.row] = null;
      }

      // Restore non-winning symbols smoothly to full brightness right as the cluster pops
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
          const node = this.cells[c][r];
          if (node) {
            gsap.to(node.sprite, {
              alpha: 1,
              duration: 0.16 * speed,
              ease: 'power2.out',
            });
          }
        }
      }

      // Upgrade multiplier spots simultaneously with satisfying charge chime & shockwave!
      let hadCharge = false;
      let hadMarkOnly = false;
      for (const up of step.spotUpgrades) {
        this.spotsLayer.upgradeCell(up.col, up.row, up.newHits);
        if (up.newMultiplier >= 2) {
          hadCharge = true;
          const wx = this.boardX + this.cellCenterX(up.col);
          const wy = this.boardY + this.cellCenterY(up.row);
          this.effects.spawnSpotChargeRing(wx, wy, up.newMultiplier, this.cellSize);
        } else {
          hadMarkOnly = true;
        }
      }

      if (hadCharge) {
        audioManager.playSpotCharge(highestStepMult);
        if (highestStepMult >= 16) {
          callbacks.onBigHitShake?.(highestStepMult >= 128 ? 9 : 4.5);
        }
      } else if (hadMarkOnly) {
        audioManager.play('spot_mark');
      }

      await Promise.all(popPromises);
      if (this.destroyed) return;

      // 3d) Gravity drop for surviving symbols + new candies entering from top
      const tumblePromises: Promise<void>[] = [];
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        // Collect surviving sprites bottom-to-top
        const survivors: CellSprite[] = [];
        for (let r = SUGAR_RUSH_GRID_ROWS - 1; r >= 0; r--) {
          const node = this.cells[c][r];
          if (node) {
            survivors.push(node);
            this.cells[c][r] = null;
          }
        }

        const nextColSymbols = step.gridAfter[c];
        // Place survivors into lowest rows
        let targetRow = SUGAR_RUSH_GRID_ROWS - 1;
        for (const surv of survivors) {
          this.cells[c][targetRow] = surv;
          const destY = this.cellCenterY(targetRow);
          if (Math.abs(surv.sprite.y - destY) > 1) {
            const p = new Promise<void>((resolve) => {
              gsap.to(surv.sprite, {
                y: destY,
                duration: 0.24 * speed,
                ease: 'bounce.out',
                onComplete: resolve,
              });
            });
            tumblePromises.push(p);
          }
          targetRow--;
        }

        // Spawn newly dropped symbols from top for remaining rows (targetRow down to 0)
        const numNew = targetRow + 1;
        for (let r = targetRow; r >= 0; r--) {
          const sym = nextColSymbols[r];
          const sp = this.createSymbolSprite(sym);
          const destX = this.cellCenterX(c);
          const destY = this.cellCenterY(r);
          sp.position.set(destX, destY - (numNew + 1.2) * this.cellSize);
          this.symbolLayer.addChild(sp);
          this.cells[c][r] = { symbolId: sym, sprite: sp };

          const p = new Promise<void>((resolve) => {
            gsap.to(sp, {
              y: destY,
              duration: 0.28 * speed,
              delay: (targetRow - r) * 0.025 * speed,
              ease: 'back.out(1.2)',
              onComplete: resolve,
            });
          });
          tumblePromises.push(p);
        }
      }

      await Promise.all(tumblePromises);
      if (this.destroyed) return;
      audioManager.playDrop(2);

      await waitMs(turbo ? 110 : 210);
    }

    // 4) Celebrate Scatter Trigger / Retrigger rockets if 3+ Scatters on final grid!
    if (
      timeline.scatterResult.triggeredFreeSpins ||
      timeline.scatterResult.retriggeredFreeSpins
    ) {
      audioManager.play('free_spins_trigger');
      const scPromises: Promise<void>[] = [];
      for (const pos of timeline.scatterResult.positions) {
        const node = this.cells[pos.col][pos.row];
        if (!node) continue;
        const baseScale = node.sprite.scale.x;
        const wx = this.boardX + this.cellCenterX(pos.col);
        const wy = this.boardY + this.cellCenterY(pos.row);
        this.effects.spawnCandyBurst(wx, wy, 0xfbbf24, 18);

        scPromises.push(
          new Promise<void>((resolve) => {
            gsap.to(node.sprite.scale, {
              x: baseScale * 1.26,
              y: baseScale * 1.26,
              duration: 0.22,
              yoyo: true,
              repeat: 3,
              ease: 'sine.inOut',
              onComplete: resolve,
            });
          })
        );
      }
      await Promise.all(scPromises);
    }
  }

  private bounceScattersInColumn(col: number): void {
    for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
      const node = this.cells[col][r];
      if (!node || node.symbolId !== 'scatter') continue;
      const base = node.sprite.scale.x;
      gsap.fromTo(
        node.sprite.scale,
        { x: base * 1.24, y: base * 1.24 },
        { x: base, y: base, duration: 0.38, ease: 'elastic.out(1, 0.45)' }
      );
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.clearSymbols();
    this.spritesheet?.destroy(false);
    this.container.destroy({ children: true });
  }
}
