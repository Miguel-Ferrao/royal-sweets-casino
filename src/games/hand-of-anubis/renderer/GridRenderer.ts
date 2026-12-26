import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { StageTheme } from '../assets';
import { anubisSfx } from '../audio/anubisSfx';
import { GRID_COLS, GRID_ROWS } from '../config/mathConfig';
import type { JudgmentBlockKind, LowSymbolId, SymbolId } from '../config/symbols';
import type {
  CascadeStep,
  Cell,
  ColumnState,
  Grid,
  JudgmentRespinTimeline,
  JudgmentState,
  PersistentBlock,
  SpecialApplication,
} from '../engine/types';
import {
  clamp01,
  computeDropDelay,
  cascadeTiming,
  dryBounceOffset,
  easeOutCubic,
  gravityEase,
  punchIntensity,
  type MotionProfile,
} from '../motion/motion';
import {
  computeUnderworldPedestalBoardState,
  describeUnderworldSpecialEffect,
} from '../motion/timeline';
import type { EffectsLayer } from './EffectsLayer';

export interface BoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
  cellW: number;
  cellH: number;
  pedestalH: number;
}

export interface GridTextures {
  symbols: Partial<Record<SymbolId, Texture>>;
  blocks: Partial<Record<JudgmentBlockKind, Texture>>;
}

interface CellNode {
  uid: number;
  symbol: SymbolId;
  col: number;
  row: number;
  container: Container;
  sprite: Sprite;
  glow: Graphics;
  badge?: Text;
}

interface JudgmentBlockNode {
  uid: number;
  col: number;
  row: number;
  kind: JudgmentBlockKind | 'crushed';
  container: Container;
  sprite: Sprite;
  badge?: Text;
}

interface TweenTask {
  delay: number;
  duration: number;
  elapsed: number;
  update: (t: number) => void;
  done?: () => void;
  resolve?: () => void;
}

const SYMBOL_BURST_COLORS: Readonly<Record<SymbolId, number>> = {
  ten: 0x94a3b8,
  jack: 0xb08d6b,
  queen: 0xd17d56,
  king: 0xe2b24e,
  ace: 0xf4c95d,
  scarab: 0x2dd4bf,
  eye_of_ra: 0xa855f7,
  ankh: 0xef4444,
  cobra: 0x10b981,
  pharaoh: 0xf59e0b,
  red_orb: 0xff3b30,
  blue_orb: 0x22e6ff,
  green_orb: 0x2dff9e,
  scatter: 0x38e8ff,
  anubis_mult: 0xff7b29,
  epic_anubis_mult: 0xff3450,
};

const LOW_SYMBOL_STYLE: Readonly<
  Record<LowSymbolId, { label: string; fillTop: string; fillBot: string; accent: string }>
> = {
  ten: { label: '10', fillTop: '#dce3ee', fillBot: '#7c899c', accent: '#64748b' },
  jack: { label: 'J', fillTop: '#e6c8a8', fillBot: '#8b623f', accent: '#9a7149' },
  queen: { label: 'Q', fillTop: '#f0b89e', fillBot: '#9e4c36', accent: '#b85c42' },
  king: { label: 'K', fillTop: '#fae09e', fillBot: '#a87828', accent: '#c99738' },
  ace: { label: 'A', fillTop: '#fff0be', fillBot: '#c9881d', accent: '#e5a93c' },
};

/** Generates crisp carved-obsidian stone textures for 10, J, Q, K, A matching the studio art tiles. */
function buildLowSymbolTextures(): Record<LowSymbolId, Texture> {
  const result = {} as Record<LowSymbolId, Texture>;
  const size = 256;

  for (const id of ['ten', 'jack', 'queen', 'king', 'ace'] as const) {
    const cfg = LOW_SYMBOL_STYLE[id];
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      result[id] = Texture.WHITE;
      continue;
    }

    // Dark obsidian stone slab gradient
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, '#22262e');
    bg.addColorStop(0.45, '#13161c');
    bg.addColorStop(1, '#0b0d12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Subtle stone grain texture
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let i = 0; i < 420; i++) {
      const gx = (i * 73) % size;
      const gy = (i * 137) % size;
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Outer chiseled stone bevel
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, size - 12, size - 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, size - 24, size - 24);

    // Recessed inner stone tablet with subtle Egyptian corner ticks
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(24, 24, size - 48, size - 48);
    ctx.strokeStyle = cfg.accent;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, size - 48, size - 48);

    // Subtle corner triangles
    ctx.fillStyle = cfg.accent;
    const cs = 16;
    for (const [cx, cy, dx, dy] of [
      [24, 24, 1, 1],
      [size - 24, 24, -1, 1],
      [24, size - 24, 1, -1],
      [size - 24, size - 24, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + dx * cs, cy);
      ctx.lineTo(cx, cy + dy * cs);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle diagonal carved crack line
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(32, 54);
    ctx.lineTo(64, 72);
    ctx.lineTo(80, 66);
    ctx.moveTo(size - 36, size - 48);
    ctx.lineTo(size - 72, size - 68);
    ctx.stroke();

    // Bold engraved metallic-stone letter
    const fontSize = id === 'ten' ? 124 : 142;
    ctx.font = `900 ${fontSize}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Deep chiseled shadow
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(cfg.label, size / 2 + 4, size / 2 + 7);

    // Metallic beveled gradient fill
    const letterGrad = ctx.createLinearGradient(0, size * 0.22, 0, size * 0.78);
    letterGrad.addColorStop(0, cfg.fillTop);
    letterGrad.addColorStop(0.55, cfg.accent);
    letterGrad.addColorStop(1, cfg.fillBot);
    ctx.fillStyle = letterGrad;
    ctx.fillText(cfg.label, size / 2, size / 2 + 2);

    // Crisp dark carved outline
    ctx.strokeStyle = 'rgba(5,6,10,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeText(cfg.label, size / 2, size / 2 + 2);

    result[id] = Texture.from(canvas);
  }
  return result;
}

function sumJudgmentBlocks(blocks: JudgmentState['blocks']): number {
  let sum = 0;
  for (const column of blocks) {
    for (const blk of column) {
      if (blk !== null) sum += blk.value;
    }
  }
  return sum;
}

/**
 * PixiJS v8 5x6 Grid & Bonus Renderer for Hand of Anubis.
 * Renders studio WebP art tiles, carved obsidian low symbols, stepped Egyptian pyramid frame,
 * top 5-column Underworld/Judgment multiplier pedestals, real-gravity drops with dry stone bounce,
 * and non-blocking Soul Orb / Crusher visual effects.
 */
export class GridRenderer {
  public readonly container = new Container();

  private frameGfx = new Graphics();
  private pedestalLayer = new Container();
  private boardMask = new Graphics();
  private cellsLayer = new Container();
  private overlayLayer = new Container();

  private rect: BoardRect = { x: 0, y: 0, width: 400, height: 480, cellW: 80, cellH: 80, pedestalH: 52 };
  private layoutRect = this.rect;
  private theme: StageTheme = 'base';
  private textures: GridTextures;
  private lowTextures: Record<LowSymbolId, Texture>;
  private effects: EffectsLayer;
  private onShake: (px: number) => void;
  private onEyePulse: (side: 'left' | 'right' | 'both', strength: number) => void;

  private cells = new Map<number, CellNode>();
  private judgmentNodes = new Map<number, JudgmentBlockNode>();
  private judgmentTempNodes = new Map<number, Container>();
  private skipping = false;
  private pedestalBoxes: Array<{ bg: Graphics; label: Text }> = [];
  private pedestalHeaderBadge: Text;
  private tweens: TweenTask[] = [];
  private destroyed = false;

  constructor(
    textures: GridTextures,
    effects: EffectsLayer,
    onShake: (px: number) => void,
    onEyePulse: (side: 'left' | 'right' | 'both', strength: number) => void,
  ) {
    this.textures = textures;
    this.lowTextures = buildLowSymbolTextures();
    this.effects = effects;
    this.onShake = onShake;
    this.onEyePulse = onEyePulse;

    this.container.label = 'gridRenderer';
    this.cellsLayer.mask = this.boardMask;

    this.pedestalHeaderBadge = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 13,
        fontWeight: '800',
        fill: 0xffe484,
        letterSpacing: 1.2,
      }),
    });
    this.pedestalHeaderBadge.anchor.set(0.5);

    for (let c = 0; c < GRID_COLS; c++) {
      const bg = new Graphics();
      const label = new Text({
        text: '0×',
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 18,
          fontWeight: '900',
          fill: 0xe2e8f0,
          stroke: { color: 0x05070c, width: 4 },
        }),
      });
      label.anchor.set(0.5);
      this.pedestalLayer.addChild(bg, label);
      this.pedestalBoxes.push({ bg, label });
    }
    this.pedestalLayer.addChild(this.pedestalHeaderBadge);

    this.container.addChild(
      this.frameGfx,
      this.boardMask,
      this.cellsLayer,
      this.pedestalLayer,
      this.overlayLayer,
    );
  }

  public setTheme(theme: StageTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.layout(this.layoutRect);
  }

  public layout(layoutRect: BoardRect): void {
    // Reuse the same footprint, moving one row of counters below the grid only in Underworld.
    this.layoutRect = layoutRect;
    const rect = this.theme === 'underworld'
      ? { ...layoutRect, y: layoutRect.y - layoutRect.pedestalH }
      : layoutRect;
    this.rect = rect;
    this.drawFrame();
    this.boardMask.clear();
    this.boardMask.rect(rect.x - 4, rect.y - 4, rect.width + 8, rect.height + 8).fill(0xffffff);

    // Reposition active cells
    for (const node of this.cells.values()) {
      const pos = this.cellCenter(node.col, node.row);
      node.container.position.set(pos.x, pos.y);
      this.sizeCellVisual(node);
    }

    // Reposition persistent Judgment blocks
    for (const node of this.judgmentNodes.values()) {
      const pos = this.cellCenter(node.col, node.row);
      node.container.position.set(pos.x, pos.y);
      this.sizeJudgmentVisual(node);
    }

    this.layoutPedestals();
  }

  public cellCenter(col: number, row: number): { x: number; y: number } {
    return {
      x: this.rect.x + col * this.rect.cellW + this.rect.cellW * 0.5,
      y: this.rect.y + row * this.rect.cellH + this.rect.cellH * 0.5,
    };
  }

  public pedestalCenter(col: number): { x: number; y: number } {
    return {
      x: this.rect.x + col * this.rect.cellW + this.rect.cellW * 0.5,
      y: this.theme === 'underworld'
        ? this.rect.y + this.rect.height + this.rect.pedestalH * 0.5
        : this.rect.y - this.rect.pedestalH * 0.5,
    };
  }

  /** Aim at the grid-facing edge, leaving the multiplier text readable during the flash. */
  private counterEdge(col: number): { x: number; y: number } {
    const { x, y } = this.pedestalCenter(col);
    const halfHeight = Math.max(13, this.rect.pedestalH * 0.33);
    return { x, y: y + (this.theme === 'underworld' ? -halfHeight : halfHeight) };
  }

  public update(deltaMs: number): void {
    if (this.destroyed) return;
    // Skip/turbo can start several specials on the same frame. Preserve engine order,
    // just like snapTweens(), so an earlier multiplier cannot undo a later Green Orb.
    for (let i = 0; i < this.tweens.length; i++) {
      const tw = this.tweens[i];
      tw.elapsed += deltaMs;
      if (tw.elapsed < tw.delay) continue;
      const t = clamp01((tw.elapsed - tw.delay) / Math.max(1, tw.duration));
      tw.update(t);
      if (t >= 1) {
        this.tweens.splice(i, 1);
        i -= 1;
        tw.done?.();
        tw.resolve?.();
      }
    }
  }

  public skipSpin(): void {
    this.skipping = true;
    this.snapTweens();
  }

  /** Fast-completes all in-flight cell animations (used when user skips mid-step). */
  public snapTweens(): void {
    const pending = [...this.tweens];
    this.tweens = [];
    for (const tw of pending) {
      tw.update(1);
      tw.done?.();
      tw.resolve?.();
    }
  }

  /** Renders a static grid immediately (initial idle display before first spin). */
  public setStaticGrid(grid: Grid, mode: 'base' | 'underworld' = 'base', columns?: readonly ColumnState[]): void {
    this.clearAll();
    this.updatePedestalsForMode(mode, columns);
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        const cell = grid[col][row];
        const node = this.createCellNode(cell, col, row);
        const pos = this.cellCenter(col, row);
        node.container.position.set(pos.x, pos.y);
        this.cells.set(cell.uid, node);
        this.cellsLayer.addChild(node.container);
      }
    }
  }

  /** Drops an entire 5x6 grid with Hacksaw-style gravity, subtle column stagger, and dry stone bounce. */
  public async animateDropGrid(
    grid: Grid,
    mode: 'base' | 'underworld',
    profile: MotionProfile,
    columns?: readonly ColumnState[],
  ): Promise<void> {
    this.skipping = profile.mode === 'skip';
    // Exit runs underneath the staggered entry, inside the same drop budget.
    if (this.cells.size > 0 && profile.mode !== 'skip') {
      const exiting = [...this.cells.values()];
      this.cells.clear();
      const exitDur = Math.round(profile.dropDuration * 0.45);
      const exitDist = this.rect.height + this.rect.cellH * 1.4;
      void Promise.all(
        exiting.map((node) => {
          const startY = node.container.y;
          const delay = node.col * Math.round(profile.colStagger * 0.5);
          return this.addTween(delay, exitDur, (t) => {
            node.container.y = startY + gravityEase(t) * exitDist;
            node.container.alpha = 1 - t * 0.6;
          }, () => node.container.destroy({ children: true }));
        }),
      );
    } else {
      this.clearCells();
    }
    this.clearJudgment();
    this.updatePedestalsForMode(mode, columns);

    const dropPromises: Promise<void>[] = [];
    let scattersSeen = 0;
    const colPlayedSound = new Set<number>();

    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = GRID_ROWS - 1; row >= 0; row--) {
        const cell = grid[col][row];
        const node = this.createCellNode(cell, col, row);
        const target = this.cellCenter(col, row);
        const startY = this.rect.y - (GRID_ROWS - row) * this.rect.cellH * 0.92;
        node.container.position.set(target.x, startY);
        this.cells.set(cell.uid, node);
        this.cellsLayer.addChild(node.container);

        const delay = computeDropDelay(col, row, GRID_ROWS, profile);
        const fallDur = profile.dropDuration;
        const bounceDur = profile.bounceDuration;
        const totalDur = fallDur + bounceDur;
        const fallFrac = fallDur / Math.max(1, totalDur);
        const isScatter = cell.symbol === 'scatter';
        let landed = false;

        dropPromises.push(
          this.addTween(delay, totalDur, (t) => {
            if (t < fallFrac) {
              const ft = t / fallFrac;
              node.container.y = startY + (target.y - startY) * gravityEase(ft);
            } else {
              if (!landed) {
                landed = true;
                if (!colPlayedSound.has(col)) {
                  colPlayedSound.add(col);
                  anubisSfx.stoneDrop(col);
                }
                if (isScatter) {
                  scattersSeen += 1;
                  anubisSfx.scatterLand(scattersSeen);
                  this.effects.emitBurst(target.x, target.y, 0x38e8ff, 8, { speed: 145, gravity: 90, size: 4 });
                  this.onEyePulse('both', 0.9);
                }
              }
              const bt = (t - fallFrac) / Math.max(0.001, 1 - fallFrac);
              node.container.y = target.y + dryBounceOffset(bt, this.rect.cellH, profile.bounceAmplitude);
            }
          }, () => {
            node.container.y = target.y;
          }),
        );
      }
    }

    await Promise.all(dropPromises);
  }

  /** Animates Underworld Green Orbs (column activation +3 FS) and Anubis Multipliers sequentially per column state. */
  public async animateUnderworldSpecials(
    specials: readonly SpecialApplication[],
    columnsBefore: readonly ColumnState[],
    profile: MotionProfile,
    onFreeSpinsAwarded?: (added: number) => void,
  ): Promise<void> {
    if (specials.length === 0) return;

    const workingCols: ColumnState[] = columnsBefore.map((c) => ({ ...c }));
    this.renderUnderworldPedestals(workingCols);

    const anims: Promise<void>[] = [];

    for (const [idx, sp] of specials.entries()) {
      const fx = describeUnderworldSpecialEffect(sp);
      const node = this.cells.get(sp.uid);
      const from = node ? { x: node.container.x, y: node.container.y } : this.cellCenter(sp.col, sp.row);
      const to = this.counterEdge(sp.col);
      const beamY = from.y + this.rect.cellH * 0.42;
      const delay = profile.mode === 'skip' ? 0 : idx * profile.specialPulse;
      const pulseDur = profile.specialPulse;
      let triggered = false;

      const fireEffect = () => {
        if (triggered) return;
        triggered = true;
        if (fx.kind === 'mult_epic' && sp.allMultipliersAfter) {
          sp.allMultipliersAfter.forEach((value, col) => {
            workingCols[col].multiplier = value;
          });
        } else if (workingCols[sp.col]) {
          workingCols[sp.col] = { ...fx.columnAfter };
        }
        this.renderUnderworldPedestals(workingCols);

        if (fx.kind === 'green_activate') {
          onFreeSpinsAwarded?.(sp.freeSpinsAwarded);
          anubisSfx.greenOrbActivate();
          this.effects.shootBeam(from.x, from.y, to.x, to.y, 0x2dff9e, profile.orbBeamDuration);
          this.effects.emitShockwave(to.x, to.y, 0x2dff9e, 58, 380);
          if (fx.popupText) {
            this.effects.showPopup(from.x, from.y - 12, fx.popupText, 0x4dffae, 22, pulseDur);
          }
          this.onEyePulse('both', 1.35);
          this.onShake(punchIntensity('green_orb'));
        } else if (sp.symbol !== 'green_orb') {
          const epic = fx.kind === 'mult_epic';
          if (epic) {
            this.effects.emitShockwave(from.x, from.y, 0xff364d, this.rect.cellW * 0.4, profile.specialPulse);
          }
          if (epic || fx.kind === 'mult_active') anubisSfx.columnBoost(true);
          for (const [col, state] of workingCols.entries()) {
            if (!epic && col !== sp.col) continue;
            const target = this.counterEdge(col);
            if (state.active) {
              this.effects.shootBeam(from.x, beamY, target.x, target.y, epic ? 0xffb627 : 0xff7b29, profile.orbBeamDuration);
            } else {
              this.effects.traceToLockedCounter(from.x, beamY, target.x, target.y - 2, profile.orbBeamDuration);
            }
          }
          if (fx.kind === 'mult_active') {
            if (fx.popupText) this.effects.showPopup(to.x, to.y - 14, fx.popupText, 0xffb347, 21, pulseDur);
            this.onEyePulse(sp.col < 2 ? 'left' : 'right', 1.1);
            this.onShake(punchIntensity('anubis_mult'));
          }
        }
      };

      anims.push(
        this.addTween(
          delay,
          pulseDur,
          (t) => {
            fireEffect();
            if (node && (fx.kind === 'green_activate' || fx.kind === 'mult_active' || fx.kind === 'mult_epic')) {
              const amp = fx.kind === 'green_activate' ? 0.22 : 0.2;
              node.container.scale.set(1 + Math.sin(t * Math.PI) * amp);
            }
          },
          () => {
            fireEffect();
            if (node) node.container.scale.set(1);
          },
        ),
      );
    }

    await Promise.all(anims);
  }

  /**
   * Animate each orb, then highlight every paid cluster before removing its symbols.
   */
  public async animateCascadeWin(
    step: CascadeStep,
    mode: 'base' | 'underworld',
    profile: MotionProfile,
    formatAmount: (v: number) => string,
  ): Promise<void> {
    const maxClusterSize = step.clusters.reduce((m, c) => Math.max(m, c.size), 0);
    const winningUids = new Set<number>();
    const clusterCenters: Array<{ x: number; y: number; win: number; mult: number }> = [];

    for (const cl of step.clusters) {
      let sx = 0;
      let sy = 0;
      for (const p of cl.positions) {
        const c = step.gridBefore[p.col][p.row];
        winningUids.add(c.uid);
        const pt = this.cellCenter(p.col, p.row);
        sx += pt.x;
        sy += pt.y;
      }
      const cx = sx / cl.positions.length;
      const cy = sy / cl.positions.length;
      clusterCenters.push({
        x: cx,
        y: cy,
        win: cl.win,
        mult: mode === 'base' ? cl.orbProduct : cl.columnFactor,
      });
    }

    // One beat per growing orb, even when it participates in multiple clusters.
    for (const growth of step.orbGrowth) {
      const from = this.cellCenter(growth.col, growth.row);
      const red = growth.symbol === 'red_orb';
      step.clusters.forEach((cl, index) => {
        if (!cl.orbs.some(orb => orb.uid === growth.uid)) return;
        const target = clusterCenters[index];
        this.effects.shootBeam(from.x, from.y, target.x, target.y, red ? 0xff3b30 : 0x22e6ff, profile.orbBeamDuration);
      });
      anubisSfx.orbBeam(red ? 'red' : 'blue');
      this.onEyePulse(red ? 'right' : 'left', 1.2);
      const node = this.cells.get(growth.uid);
      await this.addTween(0, profile.orbBeamDuration, t => {
        if (!node) return;
        if (node.badge && t >= 0.5) node.badge.text = `${growth.after}×`;
        node.container.scale.set(1 + Math.sin(t * Math.PI) * 0.24);
      });
    }

    // Phase A: Crisp cluster glow + pulse
    const highlightAnims: Promise<void>[] = [];
    for (const uid of winningUids) {
      const node = this.cells.get(uid);
      if (!node) continue;
      const color = SYMBOL_BURST_COLORS[node.symbol] ?? 0xffe484;
      node.glow.clear();
      const s = Math.min(this.rect.cellW, this.rect.cellH) * 0.48;
      node.glow.roundRect(-s, -s, s * 2, s * 2, 10).stroke({ width: 4, color, alpha: 0.95 });
      node.glow.alpha = 1;
      highlightAnims.push(
        this.addTween(0, profile.clusterHighlight, (t) => {
          const pulse = 1 + Math.sin(t * Math.PI) * 0.12;
          node.container.scale.set(pulse);
        }, () => {
          node.container.scale.set(1);
          node.glow.alpha = 0;
        }),
      );
    }

    // Show crisp floating win callouts right on cluster ignition
    for (const cc of clusterCenters) {
      const multSuffix = cc.mult > 1 ? ` (${cc.mult}×)` : '';
      this.effects.showPopup(
        cc.x,
        cc.y,
        `+${formatAmount(cc.win)}${multSuffix}`,
        cc.mult > 1 ? 0xffe484 : 0xf8fafc,
        Math.max(22, Math.min(36, this.rect.cellW * 0.42)),
        profile.clusterHighlight + profile.clusterPop,
        this.rect,
      );
    }

    await Promise.all(highlightAnims);

    // Phase B: shatter and Underworld column increments.
    anubisSfx.clusterPop(step.cascadeIndex, maxClusterSize);
    if (maxClusterSize >= 8) {
      this.onShake(punchIntensity(maxClusterSize >= 10 ? 'cluster_large' : 'cluster_small', maxClusterSize));
    }

    // Overlap Underworld column increments right alongside cluster shatter!
    if (mode === 'underworld' && step.underworld) {
      if (step.underworld.increments.length > 0) {
        anubisSfx.columnBoost(false);
        for (const inc of step.underworld.increments) {
          // Even a muted beam adds a white highlight and sparks at its destination.
          if (!step.underworld.columnsAfter[inc.col].active) continue;
          const to = this.counterEdge(inc.col);
          const from = this.cellCenter(inc.col, 1);
          this.effects.shootBeam(from.x, from.y, to.x, to.y, 0x2dff9e, profile.orbBeamDuration);
        }
        this.renderUnderworldPedestals(step.underworld.columnsAfter);
      }
    }

    const popAnims: Promise<void>[] = [];
    for (const rem of step.removed) {
      const node = this.cells.get(rem.uid);
      if (!node) continue;
      this.cells.delete(rem.uid);
      const color = SYMBOL_BURST_COLORS[rem.symbol] ?? 0xffe484;
      this.effects.emitBurst(node.container.x, node.container.y, color, 6, {
        speed: 175,
        gravity: 320,
        size: 3.6,
        life: 280,
      });
      popAnims.push(
        this.addTween(0, profile.clusterPop, (t) => {
          const ease = easeOutCubic(t);
          node.container.scale.set(1 + ease * 0.25 - t * 0.95);
          node.container.alpha = 1 - t;
        }, () => {
          node.container.destroy({ children: true });
        }),
      );
    }

    await Promise.all(popAnims);
  }

  /** Executes gravity fall for surviving cells + spawned top cells immediately with dry landing bounce. */
  public async animateCascadeGravity(step: CascadeStep, profile: MotionProfile): Promise<void> {
    const anims: Promise<void>[] = [];
    const soundedCols = new Set<number>();

    // Surviving cells fall to lower rows
    for (const fall of step.falls) {
      const node = this.cells.get(fall.uid);
      if (!node) continue;
      node.col = fall.col;
      node.row = fall.toRow;
      node.glow.alpha = 0;
      const startY = node.container.y;
      const target = this.cellCenter(fall.col, fall.toRow);
      const { delay, totalDur, fallFrac } = cascadeTiming(fall.col, profile);
      let landed = false;

      anims.push(
        this.addTween(delay, totalDur, (t) => {
          if (t < fallFrac) {
            node.container.y = startY + (target.y - startY) * gravityEase(t / fallFrac);
          } else {
            if (!landed) {
              landed = true;
              if (!soundedCols.has(fall.col)) {
                soundedCols.add(fall.col);
                anubisSfx.stoneDrop(fall.col);
              }
            }
            const bt = (t - fallFrac) / Math.max(0.001, 1 - fallFrac);
            node.container.y = target.y + dryBounceOffset(bt, this.rect.cellH, profile.bounceAmplitude * 0.85);
          }
        }, () => {
          node.container.y = target.y;
        }),
      );
    }

    // Newly spawned cells drop from above the grid
    for (const sp of step.spawns) {
      const cell = step.gridAfter[sp.col][sp.toRow];
      const existing = this.cells.get(cell.uid);
      if (existing) {
        existing.container.destroy({ children: true });
        this.cells.delete(cell.uid);
      }
      const node = this.createCellNode(cell, sp.col, sp.toRow);
      const target = this.cellCenter(sp.col, sp.toRow);
      const startY = this.rect.y + sp.spawnRow * this.rect.cellH - this.rect.cellH * 0.4;
      node.container.position.set(target.x, startY);
      this.cells.set(cell.uid, node);
      this.cellsLayer.addChild(node.container);

      const { delay, totalDur, fallFrac } = cascadeTiming(sp.col, profile);
      let landed = false;

      anims.push(
        this.addTween(delay, totalDur, (t) => {
          if (t < fallFrac) {
            node.container.y = startY + (target.y - startY) * gravityEase(t / fallFrac);
          } else {
            if (!landed) {
              landed = true;
              if (!soundedCols.has(sp.col)) {
                soundedCols.add(sp.col);
                anubisSfx.stoneDrop(sp.col);
              }
            }
            const bt = (t - fallFrac) / Math.max(0.001, 1 - fallFrac);
            node.container.y = target.y + dryBounceOffset(bt, this.rect.cellH, profile.bounceAmplitude);
          }
        }, () => {
          node.container.y = target.y;
        }),
      );
    }

    await Promise.all(anims);
  }

  // -------------------------------------------------------------------------
  // Judgment Bonus Rendering
  // -------------------------------------------------------------------------

  /** Prepares the board for a Judgment bonus session with initial tops and empty persistent stack. */
  public enterJudgmentBoard(initialTops: readonly number[], respinsLeft = 3): void {
    this.clearAll();
    this.renderJudgmentPedestals(initialTops, respinsLeft, 0);
  }

  /** Drops the 5 column blocks of a Judgment respin into their landing rows. */
  public async animateJudgmentDrop(respin: JudgmentRespinTimeline, profile: MotionProfile): Promise<void> {
    this.skipping = profile.mode === 'skip';
    this.clearJudgmentTemp();
    this.syncJudgmentPersistent(respin.blocksBefore);
    const boardMultBefore = sumJudgmentBlocks(respin.blocksBefore);
    this.renderJudgmentPedestals(respin.topsBefore, respin.respinsBefore, boardMultBefore);

    const anims: Promise<void>[] = [];
    for (let col = 0; col < GRID_COLS; col++) {
      const drop = respin.drops[col];
      if (!drop) {
        // A full rightmost column must not shorten the respin.
        if (col === GRID_COLS - 1) {
          anims.push(this.addTween(col * profile.colStagger, profile.judgmentDrop + profile.bounceDuration, () => {}));
        }
        continue;
      }
      const target = this.cellCenter(col, drop.landingRow);
      const startY = this.rect.y - this.rect.cellH * 0.7;
      const node = this.createJudgmentTempVisual(drop.kind, drop.value);
      node.position.set(target.x, startY);
      this.cellsLayer.addChild(node);
      this.judgmentTempNodes.set(col, node);

      const delay = col * profile.colStagger;
      const fallDur = profile.judgmentDrop;
      const totalDur = fallDur + profile.bounceDuration;
      const fallFrac = fallDur / Math.max(1, totalDur);
      let landed = false;

      anims.push(
        this.addTween(delay, totalDur, (t) => {
          if (t < fallFrac) {
            node.y = startY + (target.y - startY) * gravityEase(t / fallFrac);
          } else {
            if (!landed) {
              landed = true;
              if (drop.kind !== 'blank') anubisSfx.stoneDrop(col);
            }
            const bt = (t - fallFrac) / Math.max(0.001, 1 - fallFrac);
            node.y = target.y + dryBounceOffset(bt, this.rect.cellH, profile.bounceAmplitude);
          }
        }, () => {
          node.y = target.y;
        }),
      );
    }

    await Promise.all(anims);
  }

  /** Animates Skull / Epic Skull / Anubis Skull beams upgrading Judgment top pedestals. */
  public async animateJudgmentModifiers(respin: JudgmentRespinTimeline, profile: MotionProfile): Promise<void> {
    if (respin.topUpdates.length === 0) return;
    const tops = [...respin.topsBefore];
    const board = sumJudgmentBlocks(respin.blocksBefore);
    const sources = [...new Set(respin.topUpdates.map(update => update.sourceCol))];
    // Schedule all sources now so a single skip resolves the whole sequence in order.
    await Promise.all(sources.map((source, index) => {
      const updates = respin.topUpdates.filter(update => update.sourceCol === source);
      const { kind } = updates[0];
      const epic = kind === 'epic_skull' || kind === 'epic_anubis_skull';
      const color = { epic_anubis_skull: 0x4dffae, anubis_skull: 0x10b981, epic_skull: 0xfbbf24, skull: 0xe2e8f0 }[kind];
      let fired = false;
      const fire = () => {
        if (fired) return;
        fired = true;
        const from = this.cellCenter(source, respin.drops[source]?.landingRow ?? 2);
        for (const update of updates) {
          const to = this.counterEdge(update.col);
          this.effects.shootBeam(from.x, from.y - this.rect.cellH * 0.42, to.x, to.y, color, profile.orbBeamDuration);
          if (epic) this.effects.emitShockwave(to.x, to.y, color, this.rect.cellW * 0.36, profile.judgmentResolve);
          tops[update.col] = update.after;
        }
        anubisSfx.skullModifier(epic);
        if (epic) this.onShake(punchIntensity('epic_skull'));
        this.onEyePulse('both', epic ? 1.4 : 0.9);
        this.renderJudgmentPedestals(tops, respin.respinsBefore, board);
      };
      if (index === 0) fire();
      return this.addTween(index * profile.judgmentResolve, profile.judgmentResolve, fire);
    }));
  }

  /** Solidifies landed Ice blocks into persistent blocks carrying their column top multiplier. */
  public async animateJudgmentIce(respin: JudgmentRespinTimeline, profile: MotionProfile): Promise<void> {
    if (respin.ice.length === 0) return;
    let iceAdded = 0;
    for (const ev of respin.ice) {
      anubisSfx.iceFreeze();
      iceAdded += ev.value;
      const pt = this.cellCenter(ev.col, ev.toRow);
      this.effects.emitBurst(pt.x, pt.y, 0x67e8f9, 10, { speed: 160, gravity: 180, size: 4, life: 360 });
      this.effects.showPopup(pt.x, pt.y - 10, `${ev.value}×`, 0x7dd3fc, 22, profile.iceFreeze);
      const temp = this.judgmentTempNodes.get(ev.col);
      if (temp) temp.visible = false;
      this.addOrUpdateJudgmentPersistent(ev.col, ev.toRow, { uid: ev.uid, value: ev.value, origin: 'ice' });
      const boardMultAfterIce = sumJudgmentBlocks(respin.blocksBefore) + iceAdded;
      this.renderJudgmentPedestals(respin.topsAfter, respin.respinsBefore, boardMultAfterIce);
      const node = this.judgmentNodes.get(ev.uid);
      await this.addTween(0, profile.iceFreeze, t => {
        if (node) node.container.scale.set(1 + 0.16 * Math.sin(t * Math.PI));
      });
    }
  }

  /** Animates volcanic Crusher slam compressing all column blocks into one molten sum block at row 5. */
  public async animateJudgmentCrushers(respin: JudgmentRespinTimeline, profile: MotionProfile): Promise<void> {
    if (respin.crushers.length === 0) return;
    const descent = Math.round(profile.crusherSlam * 0.55);
    const visible = respin.blocksAfter.map((column, col) =>
      respin.crushers.some(cr => cr.col === col) ? respin.blocksBefore[col] : column);
    for (const cr of respin.crushers) {
      await this.addTween(0, descent, t => {
        const temp = this.judgmentTempNodes.get(cr.col);
        const start = this.cellCenter(cr.col, respin.drops[cr.col]?.landingRow ?? 0);
        const end = this.cellCenter(cr.col, GRID_ROWS - 1);
        const y = start.y + (end.y - start.y) * gravityEase(t);
        if (temp) {
          temp.y = y;
          temp.visible = t < 1;
        }
        for (const block of cr.destroyed) {
          const node = this.judgmentNodes.get(block.uid);
          if (node) node.container.y = Math.max(node.container.y, y);
        }
      });
      anubisSfx.crusherSlam();
      this.onShake(punchIntensity('crusher'));
      this.onEyePulse('both', 1.65);
      const bottom = this.cellCenter(cr.col, GRID_ROWS - 1);
      this.effects.emitShockwave(bottom.x, bottom.y, 0xff5a1f, 76, 420);
      this.effects.emitBurst(bottom.x, bottom.y, 0xff7b29, 16, { speed: 240, gravity: 480, size: 4.8, life: 430 });
      if (cr.result) {
        this.effects.showPopup(bottom.x, bottom.y - 16, `CRUSH ${cr.result.value}×`, 0xffa94d, 23, profile.crusherSlam - descent);
      }
      visible[cr.col] = respin.blocksAfter[cr.col];
      this.syncJudgmentPersistent(visible);
      await this.addTween(0, profile.crusherSlam - descent, () => undefined);
    }
  }

  /** Cleans transient non-persistent drops and updates final respin counters & board sum. */
  public settleJudgmentRespin(respin: JudgmentRespinTimeline): void {
    this.clearJudgmentTemp();
    this.syncJudgmentPersistent(respin.blocksAfter);
    this.renderJudgmentPedestals(respin.topsAfter, respin.respinsAfter, respin.boardMultiplier);
  }

  public destroy(): void {
    this.destroyed = true;
    this.snapTweens();
    this.clearAll();
    for (const tex of Object.values(this.lowTextures)) {
      tex.destroy(true);
    }
    this.container.destroy({ children: true });
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private addTween(
    delay: number,
    duration: number,
    update: (t: number) => void,
    done?: () => void,
  ): Promise<void> {
    if (this.destroyed) {
      update(1);
      done?.();
      return Promise.resolve();
    }
    if (this.skipping || (duration <= 0 && delay <= 0)) {
      update(1);
      done?.();
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.tweens.push({ delay, duration, elapsed: 0, update, done, resolve });
    });
  }

  private drawFrame(): void {
    const { x, y, width, height, cellW, cellH, pedestalH } = this.rect;
    const g = this.frameGfx;
    g.clear();

    const trimColor =
      this.theme === 'underworld' ? 0xd94826 : this.theme === 'judgment' ? 0x10b981 : 0xc99c43;
    const trimAlpha = this.theme === 'base' ? 0.62 : 0.78;
    const pad = Math.max(8, Math.round(cellW * 0.14));

    // Stepped pyramid crown backing behind pedestals + dedicated title frieze above pedestals
    const friezeH = Math.max(20, Math.round(pedestalH * 0.56));
    const bottomCounters = this.theme === 'underworld';
    const topBandY = y - (bottomCounters ? 0 : pedestalH) - friezeH;
    const frameBottom = y + height + (bottomCounters ? pedestalH : pad);
    const stepInset = Math.round(width * 0.04);
    g.poly([
      x - pad + stepInset,
      topBandY,
      x + width + pad - stepInset,
      topBandY,
      x + width + pad,
      y - pad * 0.3,
      x + width + pad + 4,
      frameBottom,
      x - pad - 4,
      frameBottom,
      x - pad,
      y - pad * 0.3,
    ])
      .fill({ color: 0x090b10, alpha: 0.9 })
      .stroke({ width: 2.5, color: trimColor, alpha: trimAlpha });

    // Inner obsidian grid well
    g.roundRect(x - 3, y - 3, width + 6, height + 6, 6)
      .fill({ color: 0x06080d, alpha: 0.92 })
      .stroke({ width: 1.5, color: 0x2a2f3a, alpha: 0.75 });

    // Subtle stone grid dividers
    for (let c = 1; c < GRID_COLS; c++) {
      const gx = x + c * cellW;
      g.moveTo(gx, y + 2).lineTo(gx, y + height - 2).stroke({ width: 1, color: 0xffffff, alpha: 0.05 });
    }
    for (let r = 1; r < GRID_ROWS; r++) {
      const gy = y + r * cellH;
      g.moveTo(x + 2, gy).lineTo(x + width - 2, gy).stroke({ width: 1, color: 0xffffff, alpha: 0.05 });
    }

    // Stepped pyramid corner capstone bar seated cleanly above the frieze
    const capW = Math.round(width * 0.28);
    g.rect(x + (width - capW) * 0.5, topBandY - 5, capW, 5).fill({ color: trimColor, alpha: 0.85 });
  }

  private layoutPedestals(): void {
    const { x, y, width, cellW, pedestalH } = this.rect;
    const boxW = Math.max(28, cellW - 8);
    const boxH = Math.max(26, pedestalH * 0.66);
    const boxY = this.pedestalCenter(0).y;
    const friezeH = Math.max(20, Math.round(pedestalH * 0.56));
    const headerY = y - (this.theme === 'underworld' ? 0 : pedestalH) - friezeH * 0.48;

    for (let c = 0; c < GRID_COLS; c++) {
      const cx = x + c * cellW + cellW * 0.5;
      const box = this.pedestalBoxes[c];
      box.bg.position.set(cx, boxY);
      box.label.position.set(cx, boxY);
      box.label.style.fontSize = Math.max(12, Math.min(20, Math.round(boxH * 0.52)));
      box.bg.pivot.set(boxW * 0.5, boxH * 0.5);
    }

    this.pedestalHeaderBadge.position.set(x + width * 0.5, headerY);
    this.pedestalHeaderBadge.style.fontSize = Math.max(9, Math.min(12, Math.round(cellW * 0.15)));
  }

  private updatePedestalsForMode(mode: 'base' | 'underworld', columns?: readonly ColumnState[]): void {
    if (mode === 'underworld' && columns) {
      this.pedestalLayer.visible = true;
      this.renderUnderworldPedestals(columns);
    } else {
      // Base game keeps a clean temple crest inside the frieze without Underworld column counters
      this.pedestalLayer.visible = true;
      for (const box of this.pedestalBoxes) {
        box.bg.visible = false;
        box.label.visible = false;
      }
      const friezeH = Math.max(20, Math.round(this.rect.pedestalH * 0.56));
      this.pedestalHeaderBadge.visible = true;
      this.pedestalHeaderBadge.text = 'HAND OF ANUBIS · 5×6 CLUSTER';
      this.pedestalHeaderBadge.style.fill = 0xd9b86c;
      this.pedestalHeaderBadge.position.set(
        this.rect.x + this.rect.width * 0.5,
        this.rect.y - this.rect.pedestalH * 0.55 - friezeH * 0.25,
      );
    }
  }

  private renderUnderworldPedestals(columns: readonly ColumnState[]): void {
    this.pedestalLayer.visible = true;
    const boxW = Math.max(28, this.rect.cellW - 8);
    const boxH = Math.max(26, this.rect.pedestalH * 0.66);
    const friezeH = Math.max(20, Math.round(this.rect.pedestalH * 0.56));
    const board = computeUnderworldPedestalBoardState(columns);

    for (let c = 0; c < GRID_COLS; c++) {
      const colState = board.columns[c];
      const box = this.pedestalBoxes[c];
      box.bg.visible = true;
      box.label.visible = true;
      box.bg.clear();
      box.bg.pivot.set(boxW * 0.5, boxH * 0.5);

      if (colState.tone === 'active') {
        box.bg.alpha = 1;
        box.label.alpha = 1;
        box.bg
          .roundRect(0, 0, boxW, boxH, 7)
          .fill({ color: 0x0a2e1f, alpha: 0.97 })
          .stroke({ width: 2.4, color: 0x2dff9e, alpha: 0.98 });
        // Crisp emerald top glow bar signalling an unlocked active multiplier
        box.bg
          .roundRect(6, 2, Math.max(8, boxW - 12), 2.5, 1.5)
          .fill({ color: 0x6ee7b7, alpha: 0.9 });
        box.label.style.fill = 0x7effc6;
      } else {
        // Clearly dormant/locked pedestal: subdued obsidian box + dimmed slate text
        box.bg.alpha = 0.85;
        box.label.alpha = 0.72;
        box.bg
          .roundRect(0, 0, boxW, boxH, 7)
          .fill({ color: 0x0b0d12, alpha: 0.88 })
          .stroke({ width: 1.2, color: 0x334155, alpha: 0.55 });
        box.label.style.fill = 0x64748b;
      }
      box.label.text = colState.label;
      box.label.style.fontSize = Math.min(20, boxH * 0.52, (boxW - 4) / (colState.label.length * 0.7));
    }

    this.pedestalHeaderBadge.visible = true;
    this.pedestalHeaderBadge.text = board.headerText;
    this.pedestalHeaderBadge.style.fill =
      board.activeSum > 0 ? 0x4dffae : board.activeCount > 0 ? 0x6ee7b7 : 0xfca5a5;
    this.pedestalHeaderBadge.position.set(
      this.rect.x + this.rect.width * 0.5,
      this.rect.y - friezeH * 0.48,
    );
  }

  private renderJudgmentPedestals(tops: readonly number[], respinsLeft: number, boardMult: number): void {
    this.pedestalLayer.visible = true;
    const boxW = Math.max(28, this.rect.cellW - 8);
    const boxH = Math.max(26, this.rect.pedestalH * 0.66);
    const friezeH = Math.max(20, Math.round(this.rect.pedestalH * 0.56));

    for (let c = 0; c < GRID_COLS; c++) {
      const val = tops[c] ?? 0;
      const box = this.pedestalBoxes[c];
      box.bg.visible = true;
      box.label.visible = true;
      box.bg.alpha = 1;
      box.label.alpha = 1;
      box.bg.clear();
      box.bg.pivot.set(boxW * 0.5, boxH * 0.5);
      box.bg
        .roundRect(0, 0, boxW, boxH, 7)
        .fill({ color: 0x08231c, alpha: 0.96 })
        .stroke({ width: 2, color: 0x10b981, alpha: 0.92 });
      box.label.style.fill = 0x99f6e4;
      box.label.text = `${val}×`;
      box.label.style.fontSize = Math.min(20, boxH * 0.52, (boxW - 4) / (box.label.text.length * 0.7));
    }

    this.pedestalHeaderBadge.visible = true;
    this.pedestalHeaderBadge.text = `JUDGMENT · RESPINS ${respinsLeft}/3 · TABULEIRO ${boardMult}×`;
    this.pedestalHeaderBadge.style.fill = 0x6ee7b7;
    this.pedestalHeaderBadge.position.set(
      this.rect.x + this.rect.width * 0.5,
      this.rect.y - this.rect.pedestalH - friezeH * 0.48,
    );
  }

  private textureForSymbol(symbol: SymbolId): Texture {
    if (symbol === 'ten' || symbol === 'jack' || symbol === 'queen' || symbol === 'king' || symbol === 'ace') {
      return this.lowTextures[symbol];
    }
    return this.textures.symbols[symbol] ?? Texture.WHITE;
  }

  private createCellNode(cell: Cell, col: number, row: number): CellNode {
    const container = new Container();
    const sprite = new Sprite(this.textureForSymbol(cell.symbol));
    sprite.anchor.set(0.5);
    const glow = new Graphics();
    glow.alpha = 0;
    container.addChild(sprite, glow);

    let badge: Text | undefined;
    if (cell.symbol === 'red_orb' || cell.symbol === 'blue_orb') {
      badge = new Text({
        text: `${cell.orbMultiplier ?? 1}×`,
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 22,
          fontWeight: '900',
          fill: 0xffffff,
          stroke: { color: 0x05070c, width: 5 },
          dropShadow: { color: 0x000000, blur: 6, distance: 1, alpha: 0.9 },
        }),
      });
      badge.anchor.set(0.5);
      container.addChild(badge);
    } else if (cell.symbol === 'green_orb') {
      badge = new Text({
        text: '+3',
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 20,
          fontWeight: '900',
          fill: 0xd1fae5,
          stroke: { color: 0x042f2e, width: 5 },
        }),
      });
      badge.anchor.set(0.5);
      container.addChild(badge);
    } else if (cell.symbol === 'anubis_mult' || cell.symbol === 'epic_anubis_mult') {
      badge = new Text({
        text: `×${cell.modifierValue ?? 2}`,
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 20,
          fontWeight: '900',
          fill: 0xffe484,
          stroke: { color: 0x05070c, width: 5 },
        }),
      });
      badge.anchor.set(0.5);
      container.addChild(badge);
    }

    const node: CellNode = { uid: cell.uid, symbol: cell.symbol, col, row, container, sprite, glow, badge };
    this.sizeCellVisual(node);
    return node;
  }

  private sizeCellVisual(node: CellNode): void {
    const pad = Math.max(3, Math.round(Math.min(this.rect.cellW, this.rect.cellH) * 0.06));
    const size = Math.max(20, Math.min(this.rect.cellW, this.rect.cellH) - pad * 2);
    node.sprite.width = size;
    node.sprite.height = size;
    if (node.badge) {
      node.badge.style.fontSize = Math.max(12, Math.round(size * 0.31));
      node.badge.y = node.symbol === 'epic_anubis_mult' ? size * 0.32 : node.symbol === 'anubis_mult' ? size * 0.24 : 0;
    }
  }

  private createJudgmentTempVisual(kind: JudgmentBlockKind, value?: number): Container {
    const c = new Container();
    const size = Math.max(20, Math.min(this.rect.cellW, this.rect.cellH) - 6);
    if (kind === 'blank') {
      const g = new Graphics();
      g.roundRect(-size * 0.44, -size * 0.44, size * 0.88, size * 0.88, 8)
        .fill({ color: 0x0e1118, alpha: 0.72 })
        .stroke({ width: 1.5, color: 0x1e293b, alpha: 0.65 });
      c.addChild(g);
      return c;
    }
    const tex = this.textures.blocks[kind] ?? Texture.WHITE;
    const sp = new Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = size;
    sp.height = size;
    c.addChild(sp);

    if (value !== undefined) {
      const isMult = kind === 'anubis_skull' || kind === 'epic_anubis_skull';
      if (kind.startsWith('epic')) {
        const rim = new Graphics();
        const color = isMult ? 0x37ffbd : 0xffd14a;
        rim.roundRect(-size / 2, -size / 2, size, size, 5).stroke({ width: 3, color });
        for (let i = -2; i <= 2; i++) rim.circle(i * size * 0.14, -size * 0.41, size * 0.034).fill(color);
        c.addChild(rim);
      }
      const label = new Text({
        text: isMult ? `×${value}` : `+${value}`,
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: Math.max(13, Math.round(size * 0.3)),
          fontWeight: '900',
          fill: isMult ? 0x85ffcf : kind === 'epic_skull' ? 0xffe484 : 0xf8fafc,
          stroke: { color: 0x05070c, width: 5 },
        }),
      });
      label.anchor.set(0.5);
      label.y = size * 0.26;
      c.addChild(label);
    }
    return c;
  }

  private syncJudgmentPersistent(blocks: JudgmentState['blocks']): void {
    const keepUids = new Set<number>();
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        const blk = blocks[col][row];
        if (!blk) continue;
        keepUids.add(blk.uid);
        this.addOrUpdateJudgmentPersistent(col, row, blk);
      }
    }
    for (const [uid, node] of this.judgmentNodes.entries()) {
      if (!keepUids.has(uid)) {
        node.container.destroy({ children: true });
        this.judgmentNodes.delete(uid);
      }
    }
  }

  private addOrUpdateJudgmentPersistent(col: number, row: number, blk: PersistentBlock): void {
    const existing = this.judgmentNodes.get(blk.uid);
    const pos = this.cellCenter(col, row);
    if (existing) {
      existing.col = col;
      existing.row = row;
      existing.container.position.set(pos.x, pos.y);
      if (existing.badge) existing.badge.text = `${blk.value}×`;
      return;
    }

    const container = new Container();
    const tex = blk.origin === 'crushed' ? this.textures.blocks.crusher : this.textures.blocks.ice;
    const sprite = new Sprite(tex ?? Texture.WHITE);
    sprite.anchor.set(0.5);
    const badge = new Text({
      text: `${blk.value}×`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: blk.origin === 'crushed' ? 0xffe484 : 0xe0f2fe,
        stroke: { color: 0x05070c, width: 5 },
      }),
    });
    badge.anchor.set(0.5);
    container.addChild(sprite, badge);
    container.position.set(pos.x, pos.y);
    this.cellsLayer.addChild(container);

    const node: JudgmentBlockNode = {
      uid: blk.uid,
      col,
      row,
      kind: blk.origin === 'crushed' ? 'crushed' : 'ice',
      container,
      sprite,
      badge,
    };
    this.sizeJudgmentVisual(node);
    this.judgmentNodes.set(blk.uid, node);
  }

  private sizeJudgmentVisual(node: JudgmentBlockNode): void {
    const size = Math.max(20, Math.min(this.rect.cellW, this.rect.cellH) - 6);
    node.sprite.width = size;
    node.sprite.height = size;
    if (node.badge) {
      node.badge.style.fontSize = Math.max(12, Math.round(size * 0.3));
    }
  }

  private clearCells(): void {
    for (const node of this.cells.values()) node.container.destroy({ children: true });
    this.cells.clear();
  }

  private clearJudgmentTemp(): void {
    for (const c of this.judgmentTempNodes.values()) c.destroy({ children: true });
    this.judgmentTempNodes.clear();
  }

  private clearJudgment(): void {
    this.clearJudgmentTemp();
    for (const node of this.judgmentNodes.values()) node.container.destroy({ children: true });
    this.judgmentNodes.clear();
  }

  private clearAll(): void {
    this.snapTweens();
    this.clearCells();
    this.clearJudgment();
  }
}
