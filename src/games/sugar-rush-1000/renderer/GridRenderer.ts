import gsap from 'gsap';
import {
  Assets,
  Container,
  Graphics,
  Sprite,
  Spritesheet,
  type Texture,
  type Ticker,
} from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCompactCoins } from '../../../core/types/game';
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
  baseScale: number;
}

const PREMIUM_SHINE_SET = new Set<SugarRushSymbolId>([
  'round_pink',
  'heart_orange',
  'jelly_pink',
  'star_green',
  'scatter',
]);

export class GridRenderer {
  public readonly container: Container;
  private readonly ticker: Ticker;
  private readonly maskGfx: Graphics;
  private readonly symbolLayer: Container;
  private readonly shineLayer: Container;
  private readonly anticipationGfx: Graphics;
  private readonly spotsLayer: MultiplierSpotsLayer;
  private readonly effects: EffectsLayer;

  private textures: Partial<Record<SugarRushSymbolId, Texture>> = {};
  private spritesheet: Spritesheet | null = null;
  private cells: (CellSprite | null)[][] = [];

  private boardX = 0;
  private boardY = 0;
  private cellSize = 64;
  private isPlayingSpin = false;
  private skipRequested = false;
  private activeWaitResolve: (() => void) | null = null;
  private activeWaitTimer: number | null = null;
  private idleClock = 0;
  private nextShineAt = 1.1;
  private destroyed = false;
  private readonly tickFn: (t: Ticker) => void;

  public requestSkip(): void {
    if (!this.isPlayingSpin || this.destroyed) return;
    this.skipRequested = true;
    if (this.activeWaitTimer !== null) {
      window.clearTimeout(this.activeWaitTimer);
      this.activeWaitTimer = null;
    }
    if (this.activeWaitResolve) {
      const resolve = this.activeWaitResolve;
      this.activeWaitResolve = null;
      resolve();
    }
  }

  private waitInterruptible(ms: number): Promise<void> {
    if (this.skipRequested || ms <= 0 || this.destroyed) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.activeWaitResolve = resolve;
      this.activeWaitTimer = window.setTimeout(() => {
        this.activeWaitTimer = null;
        this.activeWaitResolve = null;
        resolve();
      }, ms);
    });
  }

  constructor(
    spotsLayer: MultiplierSpotsLayer,
    effects: EffectsLayer,
    ticker: Ticker
  ) {
    this.spotsLayer = spotsLayer;
    this.effects = effects;
    this.ticker = ticker;

    this.container = new Container();
    this.maskGfx = new Graphics();
    this.symbolLayer = new Container();
    this.shineLayer = new Container();
    this.anticipationGfx = new Graphics();
    this.anticipationGfx.blendMode = 'add';
    this.anticipationGfx.visible = false;

    this.symbolLayer.mask = this.maskGfx;
    this.shineLayer.mask = this.maskGfx;
    this.container.addChild(
      this.maskGfx,
      this.anticipationGfx,
      this.symbolLayer,
      this.shineLayer
    );

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      this.cells.push(Array.from({ length: SUGAR_RUSH_GRID_ROWS }, () => null));
    }

    this.tickFn = (t: Ticker) => this.updateIdleJuice(t.deltaMS * 0.001);
    this.ticker.add(this.tickFn);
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
    this.maskGfx.roundRect(-2, -2, boardW + 4, boardH + 4, 12).fill({ color: 0xffffff });

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (!node) continue;
        node.baseScale = this.applySpriteMetrics(node.sprite, node.symbolId);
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

  private applySpriteMetrics(sprite: Sprite, symbolId: SugarRushSymbolId): number {
    const scaleFactor = symbolId === 'scatter' ? 0.96 : 0.92;
    const target = this.cellSize * scaleFactor;
    const tex = sprite.texture;
    const maxDim = Math.max(tex.width || 512, tex.height || 512);
    const s = target / maxDim;
    sprite.scale.set(s);
    return s;
  }

  private createSymbolNode(symbolId: SugarRushSymbolId): CellSprite {
    const tex = this.textures[symbolId];
    const sp = new Sprite(tex);
    sp.anchor.set(0.5);
    const baseScale = this.applySpriteMetrics(sp, symbolId);
    return { symbolId, sprite: sp, baseScale };
  }

  /**
   * Jelly / Gummy Squash & Stretch landing impulse:
   * Flattens briefly (scaleX: 1.12, scaleY: 0.88 over ~80ms) and rebounds elastically to 1.0!
   */
  private triggerSquashStretch(node: CellSprite, speed: number): void {
    const b = node.baseScale;
    gsap.killTweensOf(node.sprite.scale);
    const tl = gsap.timeline();
    tl.to(node.sprite.scale, {
      x: b * 1.13,
      y: b * 0.87,
      duration: Math.max(0.055, 0.08 * speed),
      ease: 'power2.out',
    }).to(node.sprite.scale, {
      x: b,
      y: b,
      duration: Math.max(0.16, 0.24 * speed),
      ease: 'elastic.out(1.1, 0.42)',
    });
  }

  /**
   * Living Idle Juice:
   * - Scatters breathe gently in place so they immediately catch the eye.
   * - Periodically sweeps a crisp diagonal specular glint across random premium candies & Scatters.
   */
  private updateIdleJuice(dt: number): void {
    this.idleClock += dt;
    if (this.isPlayingSpin || this.destroyed) return;

    // Gentle living Scatter breathing pulse
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (!node || node.symbolId !== 'scatter') continue;
        const pulse = 1 + 0.048 * Math.sin(this.idleClock * 3.4 + c * 0.9 + r * 0.7);
        node.sprite.scale.set(node.baseScale * pulse);
      }
    }

    // Periodic glossy diagonal shine sweep across premium candies & Scatters
    if (this.idleClock >= this.nextShineAt) {
      this.nextShineAt = this.idleClock + 1.35 + Math.random() * 1.1;
      const candidates: { c: number; r: number; isScatter: boolean }[] = [];
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
          const node = this.cells[c][r];
          if (node && PREMIUM_SHINE_SET.has(node.symbolId)) {
            candidates.push({ c, r, isScatter: node.symbolId === 'scatter' });
          }
        }
      }
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        this.spawnSymbolShineGlint(pick.c, pick.r, pick.isScatter);
      }
    }
  }

  private spawnSymbolShineGlint(col: number, row: number, isScatter: boolean): void {
    const cx = this.cellCenterX(col);
    const cy = this.cellCenterY(row);
    const r = this.cellSize * 0.36;

    const glint = new Graphics();
    glint.blendMode = 'add';
    // Crisp 4-point candy star glint + diagonal specular streak
    glint
      .star(0, 0, 4, r * 0.52, r * 0.16)
      .fill({ color: isScatter ? 0xfef08a : 0xffffff, alpha: 0.92 });
    glint
      .circle(0, 0, r * 0.24)
      .fill({ color: isScatter ? 0xfbbf24 : 0xfff5fa, alpha: 0.55 });

    glint.position.set(cx - r * 0.55, cy - r * 0.45);
    glint.scale.set(0.2);
    glint.alpha = 0;
    this.shineLayer.addChild(glint);

    const tl = gsap.timeline({
      onComplete: () => {
        glint.destroy();
      },
    });
    tl.to(glint, {
      x: cx + r * 0.5,
      y: cy + r * 0.35,
      rotation: Math.PI * 0.65,
      duration: 0.52,
      ease: 'power1.inOut',
    }, 0)
      .to(glint, { alpha: 0.95, duration: 0.18, ease: 'power2.out' }, 0)
      .to(glint, { alpha: 0, duration: 0.26, ease: 'power2.in' }, 0.26)
      .to(glint.scale, { x: 1.15, y: 1.15, duration: 0.22, ease: 'back.out(2)' }, 0)
      .to(glint.scale, { x: 0.2, y: 0.2, duration: 0.28, ease: 'power2.in' }, 0.24);
  }

  public setGridImmediate(grid: SugarRushSymbolId[][]): void {
    this.clearSymbols();
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const sym = grid[c][r];
        const node = this.createSymbolNode(sym);
        node.sprite.position.set(this.cellCenterX(c), this.cellCenterY(r));
        this.symbolLayer.addChild(node.sprite);
        this.cells[c][r] = node;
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
      .stroke({ color: 0xfef08a, width: 3, alpha: 0.92 });
    this.anticipationGfx.visible = true;
  }

  private hideAnticipation(): void {
    this.anticipationGfx.visible = false;
    this.anticipationGfx.clear();
  }

  /**
   * Plays the complete deterministic spin timeline with commercial studio Game Feel:
   * 1) Old grid sweeps out smoothly
   * 2) New 7x7 grid drops in with jelly Squash & Stretch on landing + Scatter pulse
   * 3) Each winning cluster pops up (1.18x) with radiant glow, explodes with colorful candy droplets/stars,
   *    triggers micro screen-shake on big combos or 16x+ multipliers, upgrades spots, and drops new candies with Squash & Stretch!
   */
  public async playTimeline(
    timeline: SugarRushTimeline,
    turbo: boolean,
    callbacks: SugarRushPlaybackCallbacks = {}
  ): Promise<void> {
    if (this.destroyed) return;
    this.isPlayingSpin = true;
    this.skipRequested = false;
    // Normal = 1.0 (readable, juicy cadence); Turbo = 0.42 (~58% faster); Skip = 0.18 (snappy fast-forward)
    const getSpeed = () => (this.skipRequested ? 0.18 : turbo ? 0.504 : 1.2);

    try {
      // 1) Sweep old symbols out downward
      const oldPromises: Promise<void>[] = [];
      const boardH = this.cellSize * SUGAR_RUSH_GRID_ROWS;
      const sweepSpeed = getSpeed();
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
          const node = this.cells[c][r];
          if (!node) continue;
          const p = new Promise<void>((resolve) => {
            gsap.to(node.sprite, {
              y: node.sprite.y + boardH + this.cellSize * 1.4,
              alpha: 0.35,
              duration: 0.26 * sweepSpeed,
              delay: c * 0.022 * sweepSpeed,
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

      this.spotsLayer.setAllSpots(timeline.initialSpots, false);

      // 2) Drop in initial 7x7 grid column-by-column (~650ms Normal / ~270ms Turbo) with Squash & Stretch!
      const { hasAnticipation, anticipationStartCol } = timeline.scatterResult;
      let anticipationOn = false;

      const dropPromises: Promise<void>[] = [];
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        const dropSpeed = getSpeed();
        const isAnticipatedCol =
          hasAnticipation && c >= anticipationStartCol && !turbo && !this.skipRequested;

        if (isAnticipatedCol && !anticipationOn) {
          anticipationOn = true;
          callbacks.onAnticipationChange?.(true);
          audioManager.play('anticipation', { volumeScale: 0.78 });
        }

        if (isAnticipatedCol) {
          this.showAnticipationColumn(c);
          await this.waitInterruptible(440);
          if (this.destroyed) return;
        }

        let colHasScatter = false;
        const colPromises: Promise<void>[] = [];
        for (let r = SUGAR_RUSH_GRID_ROWS - 1; r >= 0; r--) {
          const sym = timeline.initialGrid[c][r];
          if (sym === 'scatter') colHasScatter = true;
          const node = this.createSymbolNode(sym);
          const targetX = this.cellCenterX(c);
          const targetY = this.cellCenterY(r);
          node.sprite.position.set(
            targetX,
            targetY - boardH - this.cellSize * (1.15 + (6 - r) * 0.18)
          );
          this.symbolLayer.addChild(node.sprite);
          this.cells[c][r] = node;

          const delaySec = isAnticipatedCol
            ? (6 - r) * 0.022 * dropSpeed
            : (c * 0.052 + (6 - r) * 0.018) * dropSpeed;

          const dur = (isAnticipatedCol ? 0.42 : 0.36) * dropSpeed;
          const dp = new Promise<void>((resolve) => {
            gsap.to(node.sprite, {
              y: targetY,
              duration: dur,
              delay: delaySec,
              ease: 'power2.in',
              onComplete: () => {
                if (!this.destroyed) {
                  this.triggerSquashStretch(node, getSpeed());
                }
                resolve();
              },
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
      // Let landing squash-stretch settle cleanly before evaluating clusters
      await this.waitInterruptible(Math.round(190 * getSpeed()));
      if (this.destroyed) return;

      if (anticipationOn) {
        this.hideAnticipation();
        callbacks.onAnticipationChange?.(false);
      }

      // 3) Play cascading cluster wins with clear reading pause, high-impact pop, spot upgrades & tumble cadence
      for (let stepIdx = 0; stepIdx < timeline.cascades.length; stepIdx++) {
        if (this.destroyed) return;
        const speed = getSpeed();
        const step = timeline.cascades[stepIdx];
        const winningKeySet = new Set(step.removedCells.map((x) => `${x.col},${x.row}`));

        // 3a) Spotlight dimming + radiant flash highlight behind winning cluster cells
        const highlightGfx = new Graphics();
        for (const cell of step.removedCells) {
          const cx = this.cellCenterX(cell.col);
          const cy = this.cellCenterY(cell.row);
          const hw = this.cellSize * 0.92;
          highlightGfx
            .roundRect(cx - hw / 2, cy - hw / 2, hw, hw, Math.max(8, this.cellSize * 0.16))
            .fill({ color: 0xfef08a, alpha: 0.48 })
            .stroke({ color: 0xf59e0b, width: 3.0, alpha: 0.98 });
        }
        this.symbolLayer.addChildAt(highlightGfx, 0);

        for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
          for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
            const node = this.cells[c][r];
            if (!node) continue;
            if (!winningKeySet.has(`${c},${r}`)) {
              gsap.to(node.sprite, {
                alpha: 0.32,
                duration: 0.15 * speed,
                ease: 'power2.out',
              });
            } else {
              node.sprite.alpha = 1;
            }
          }
        }

        // High-impact winning swell: grow swiftly to 1.18x with intense shine before holding for reading!
        const pulsePromises: Promise<void>[] = [];
        for (const cell of step.removedCells) {
          const node = this.cells[cell.col][cell.row];
          if (!node) continue;
          const b = node.baseScale;
          gsap.killTweensOf(node.sprite.scale);
          this.spawnSymbolShineGlint(cell.col, cell.row, true);
          const p = new Promise<void>((resolve) => {
            gsap.to(node.sprite.scale, {
              x: b * 1.18,
              y: b * 1.18,
              duration: 0.17 * speed,
              ease: 'back.out(2.4)',
              onComplete: resolve,
            });
          });
          pulsePromises.push(p);
        }

        // Ascending C Major scale pop + floating cluster win labels shown during reading beat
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
            `+${formatCompactCoins(cl.totalPayout)}`,
            cl.multiplierSum
          );
        }

        callbacks.onCascadeWin?.(
          stepIdx,
          step.stepWin,
          step.cumulativeWin,
          highestStepMult
        );

        await Promise.all(pulsePromises);
        if (this.destroyed) {
          highlightGfx.destroy();
          return;
        }

        // Pausa de leitura (~500ms Normal / ~210ms Turbo) so player clearly sees the winning cluster!
        await this.waitInterruptible(Math.round(500 * getSpeed()));
        highlightGfx.destroy();
        if (this.destroyed) return;

        // Micro screen-shake on big combos (3+ cascades or 9+ cluster cells) or 16x+ multipliers!
        if (highestStepMult >= 16) {
          callbacks.onBigHitShake?.(highestStepMult >= 128 ? 9 : 5.5);
        } else if (step.removedCells.length >= 9 || stepIdx >= 2) {
          callbacks.onBigHitShake?.(3.8);
        }

        const popSpeed = getSpeed();
        // 3c) Burst winning candies into vibrant droplets & stars + upgrade multiplier spots!
        const popPromises: Promise<void>[] = [];
        for (const cell of step.removedCells) {
          const node = this.cells[cell.col][cell.row];
          if (!node) continue;
          const wx = this.boardX + this.cellCenterX(cell.col);
          const wy = this.boardY + this.cellCenterY(cell.row);
          const accent = SUGAR_RUSH_SYMBOLS[node.symbolId].accentHex;
          this.effects.spawnCandyBurst(wx, wy, accent, 14);

          const p = new Promise<void>((resolve) => {
            gsap.to(node.sprite.scale, {
              x: 0.04,
              y: 0.04,
              duration: 0.16 * popSpeed,
              ease: 'back.in(2.2)',
            });
            gsap.to(node.sprite, {
              alpha: 0,
              duration: 0.16 * popSpeed,
              onComplete: () => {
                node.sprite.destroy();
                resolve();
              },
            });
          });
          popPromises.push(p);
          this.cells[cell.col][cell.row] = null;
        }

        for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
          for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
            const node = this.cells[c][r];
            if (node) {
              gsap.to(node.sprite, {
                alpha: 1,
                duration: 0.16 * popSpeed,
                ease: 'power2.out',
              });
            }
          }
        }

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
        } else if (hadMarkOnly) {
          audioManager.play('spot_mark');
        }

        await Promise.all(popPromises);
        if (this.destroyed) return;

        // Tumble cascade & multiplier-charge pause (~300ms Normal, ~420ms when multiplier doubles!)
        await this.waitInterruptible(Math.round((hadCharge ? 420 : 300) * getSpeed()));
        if (this.destroyed) return;

        const tumbleSpeed = getSpeed();
        // 3d) Gravity drop for surviving candies + new candies refilling from top with Squash & Stretch!
        const tumblePromises: Promise<void>[] = [];
        for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
          const survivors: CellSprite[] = [];
          for (let r = SUGAR_RUSH_GRID_ROWS - 1; r >= 0; r--) {
            const node = this.cells[c][r];
            if (node) {
              survivors.push(node);
              this.cells[c][r] = null;
            }
          }

          const nextColSymbols = step.gridAfter[c];
          let targetRow = SUGAR_RUSH_GRID_ROWS - 1;
          for (const surv of survivors) {
            this.cells[c][targetRow] = surv;
            const destY = this.cellCenterY(targetRow);
            if (Math.abs(surv.sprite.y - destY) > 1) {
              const p = new Promise<void>((resolve) => {
                gsap.to(surv.sprite, {
                  y: destY,
                  duration: 0.25 * tumbleSpeed,
                  ease: 'power2.in',
                  onComplete: () => {
                    if (!this.destroyed) {
                      this.triggerSquashStretch(surv, getSpeed());
                    }
                    resolve();
                  },
                });
              });
              tumblePromises.push(p);
            }
            targetRow--;
          }

          const numNew = targetRow + 1;
          for (let r = targetRow; r >= 0; r--) {
            const sym = nextColSymbols[r];
            const node = this.createSymbolNode(sym);
            const destX = this.cellCenterX(c);
            const destY = this.cellCenterY(r);
            node.sprite.position.set(destX, destY - (numNew + 1.15) * this.cellSize);
            this.symbolLayer.addChild(node.sprite);
            this.cells[c][r] = node;

            const p = new Promise<void>((resolve) => {
              gsap.to(node.sprite, {
                y: destY,
                duration: 0.3 * tumbleSpeed,
                delay: (targetRow - r) * 0.026 * tumbleSpeed,
                ease: 'power2.in',
                onComplete: () => {
                  if (!this.destroyed) {
                    this.triggerSquashStretch(node, getSpeed());
                    if (sym === 'scatter') {
                      audioManager.play('scatter_land');
                      this.spawnSymbolShineGlint(c, r, true);
                    }
                  }
                  resolve();
                },
              });
            });
            tumblePromises.push(p);
          }
        }

        await Promise.all(tumblePromises);
        if (this.destroyed) return;
        audioManager.playDrop(2);

        await this.waitInterruptible(Math.round(240 * getSpeed()));
      }

      // 4) Celebrate Scatter Trigger / Retrigger rockets if 3+ Scatters on final grid!
      if (
        timeline.scatterResult.triggeredFreeSpins ||
        timeline.scatterResult.retriggeredFreeSpins
      ) {
        audioManager.play('free_spins_trigger');
        callbacks.onBigHitShake?.(6);
        const scPromises: Promise<void>[] = [];
        for (const pos of timeline.scatterResult.positions) {
          const node = this.cells[pos.col][pos.row];
          if (!node) continue;
          const b = node.baseScale;
          const wx = this.boardX + this.cellCenterX(pos.col);
          const wy = this.boardY + this.cellCenterY(pos.row);
          this.effects.spawnCandyBurst(wx, wy, 0xfbbf24, 18);

          scPromises.push(
            new Promise<void>((resolve) => {
              gsap.to(node.sprite.scale, {
                x: b * 1.26,
                y: b * 1.26,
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
    } finally {
      this.isPlayingSpin = false;
      this.skipRequested = false;
    }
  }

  private bounceScattersInColumn(col: number): void {
    for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
      const node = this.cells[col][r];
      if (!node || node.symbolId !== 'scatter') continue;
      const b = node.baseScale;
      const wx = this.boardX + this.cellCenterX(col);
      const wy = this.boardY + this.cellCenterY(r);
      this.effects.spawnCandyBurst(wx, wy, 0xfde047, 10);
      this.spawnSymbolShineGlint(col, r, true);
      gsap.killTweensOf(node.sprite.scale);
      gsap.fromTo(
        node.sprite.scale,
        { x: b * 1.26, y: b * 1.26 },
        { x: b, y: b, duration: 0.42, ease: 'elastic.out(1, 0.42)' }
      );
    }
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.activeWaitTimer !== null) {
      window.clearTimeout(this.activeWaitTimer);
      this.activeWaitTimer = null;
    }
    this.activeWaitResolve = null;
    this.ticker.remove(this.tickFn);
    this.clearSymbols();
    for (const glint of this.shineLayer.children) {
      gsap.killTweensOf([glint, glint.scale]);
    }
    this.shineLayer.destroy({ children: true });
    this.spritesheet?.destroy(false);
    this.container.destroy({ children: true });
  }
}
