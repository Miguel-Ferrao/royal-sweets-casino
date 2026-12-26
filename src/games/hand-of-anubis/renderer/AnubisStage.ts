import { Application, Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  ALL_ANUBIS_ASSET_URLS,
  BG_ASSETS,
  JUDGMENT_BLOCK_ART,
  SYMBOL_ART,
  type StageTheme,
} from '../assets';
import { GRID_COLS, GRID_ROWS } from '../config/mathConfig';
import type { JudgmentBlockKind, SymbolId } from '../config/symbols';
import type { ColumnState, Grid } from '../engine/types';
import type { MotionProfile } from '../motion/motion';
import type { VisualStep } from '../motion/timeline';
import { EffectsLayer } from './EffectsLayer';
import { GridRenderer, type BoardRect, type GridTextures } from './GridRenderer';
import { Statues, type CoverTransform } from './Statues';

interface AmbientMote {
  gfx: Graphics;
  vx: number;
  vy: number;
  phase: number;
  baseAlpha: number;
}

export interface StageStepCallbacks {
  formatAmount: (value: number) => string;
  onCascadeWin?: (stepWin: number, cumulativeWin: number) => void;
  onFreeSpinsAwarded?: (added: number) => void;
  onBoardMultiplier?: (mult: number) => void;
}

/**
 * Top-level PixiJS v8 WebGL stage for Hand of Anubis.
 * Combines:
 * - Panoramic 16:9 dark-fantasy studio backgrounds (`cover` centered on desktop & mobile)
 * - Dynamic eye-pulse & brazier-aura statue overlay (`Statues.ts` — no procedural figures)
 * - Ambient temple dust / crimson embers / spectral jade wisps
 * - Interactive 5x6 GridRenderer with subtle screen-punch camera shake
 * - Click/tap anywhere on stage to skip/accelerate the active spin
 */
export class AnubisStage {
  private app: Application;
  private host: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private onTapSkip: () => void;

  private root = new Container();
  private bgLayer = new Container();
  private ambientLayer = new Container();
  private bgSprites: Partial<Record<StageTheme, Sprite>> = {};
  private bgAlphas: Record<StageTheme, number> = { base: 1, underworld: 0, judgment: 0 };
  private activeTheme: StageTheme = 'base';
  private fadeRemaining = 0;
  private lastMotionTime = 0;

  private statues: Statues;
  private effects: EffectsLayer;
  private grid!: GridRenderer;
  private motes: AmbientMote[] = [];

  private shakeIntensity = 0;
  private width = 1280;
  private height = 720;
  private appInitialized = false;
  private canvasEl: HTMLCanvasElement | null = null;
  private ready = false;
  private destroyed = false;

  constructor(host: HTMLElement, onTapSkip: () => void) {
    this.host = host;
    this.onTapSkip = onTapSkip;
    this.app = new Application();
    this.statues = new Statues();
    this.effects = new EffectsLayer();
  }

  public async init(initialGrid?: Grid): Promise<void> {
    const rect = this.host.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width || 1024));
    this.height = Math.max(320, Math.floor(rect.height || 640));

    await this.app.init({
      width: this.width,
      height: this.height,
      backgroundColor: 0x07080c,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
    });
    this.appInitialized = true;

    if (this.destroyed) {
      try {
        this.app.destroy(true, { children: true });
      } catch {
        // Ignore teardown errors if destroyed mid-init
      }
      return;
    }

    const canvas = this.app.canvas;
    this.canvasEl = canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.cursor = 'pointer';
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.host.appendChild(canvas);

    // Preload all studio .webp assets in parallel
    await Assets.load([...ALL_ANUBIS_ASSET_URLS]);
    if (this.destroyed) {
      this.cleanupApp();
      return;
    }

    // Build panoramic background sprites
    for (const theme of ['base', 'underworld', 'judgment'] as const) {
      const tex = Assets.get<Texture>(BG_ASSETS[theme]) ?? Texture.WHITE;
      const sp = new Sprite(tex);
      sp.alpha = theme === 'base' ? 1 : 0;
      this.bgSprites[theme] = sp;
      this.bgLayer.addChild(sp);
    }

    const textures: GridTextures = {
      symbols: {},
      blocks: {},
    };
    for (const [key, url] of Object.entries(SYMBOL_ART)) {
      if (url) textures.symbols[key as SymbolId] = Assets.get<Texture>(url);
    }
    for (const [key, url] of Object.entries(JUDGMENT_BLOCK_ART)) {
      if (url) textures.blocks[key as JudgmentBlockKind] = Assets.get<Texture>(url);
    }

    this.grid = new GridRenderer(
      textures,
      this.effects,
      (px) => this.shake(px),
      (side, strength) => this.statues.pulse(side, strength),
    );

    this.root.addChild(
      this.bgLayer,
      this.statues.container,
      this.ambientLayer,
      this.grid.container,
      this.effects.container,
    );
    this.app.stage.addChild(this.root);

    this.seedAmbientMotes();
    this.layout();

    if (initialGrid) {
      this.grid.setStaticGrid(initialGrid, 'base');
    }

    this.resizeObserver = new ResizeObserver(() => {
      if (this.destroyed) return;
      const r = this.host.getBoundingClientRect();
      const w = Math.max(320, Math.floor(r.width));
      const h = Math.max(320, Math.floor(r.height));
      if (w !== this.width || h !== this.height) {
        this.width = w;
        this.height = h;
        this.app.renderer.resize(w, h);
        this.layout();
      }
    });
    this.resizeObserver.observe(this.host);

    this.app.ticker.add(this.tick);
    this.ready = true;
  }

  public isReady(): boolean {
    return this.ready && !this.destroyed;
  }

  public setTheme(theme: StageTheme, duration = 0): void {
    if (this.destroyed) return;
    this.fadeRemaining = duration;
    this.activeTheme = theme;
    this.statues.setTheme(theme);
    this.grid?.setTheme(theme);
    this.recolorAmbientMotes();
  }

  public setStaticGrid(grid: Grid, mode: 'base' | 'underworld' = 'base', columns?: readonly ColumnState[]): void {
    if (!this.ready || this.destroyed) return;
    this.grid.setStaticGrid(grid, mode, columns);
  }

  public enterJudgmentBoard(initialTops: readonly number[], respinsLeft = 3): void {
    if (!this.ready || this.destroyed) return;
    this.setTheme('judgment');
    this.grid.enterJudgmentBoard(initialTops, respinsLeft);
  }

  public snapInFlight(): void {
    if (!this.ready || this.destroyed) return;
    this.fadeRemaining = 0;
    this.grid.skipSpin();
    this.effects.clear();
  }

  public shake(intensityPx: number): void {
    if (intensityPx <= 0) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(12, intensityPx));
  }

  /** Plays a single compiled VisualStep against the PixiJS stage. */
  public async playStep(
    step: VisualStep,
    profile: MotionProfile,
    callbacks: StageStepCallbacks,
  ): Promise<void> {
    if (!this.ready || this.destroyed) return;
    this.lastMotionTime = performance.now();
    switch (step.kind) {
      case 'drop_grid':
        await this.grid.animateDropGrid(step.grid, step.mode, profile, step.columns);
        break;
      case 'underworld_specials':
        await this.grid.animateUnderworldSpecials(
          step.specials,
          step.columnsBefore,
          profile,
          callbacks.onFreeSpinsAwarded,
        );
        break;
      case 'cascade_win':
        callbacks.onCascadeWin?.(step.step.stepWin, step.cumulativeWin);
        await this.grid.animateCascadeWin(step.step, step.mode, profile, callbacks.formatAmount);
        break;
      case 'cascade_gravity':
        await this.grid.animateCascadeGravity(step.step, profile);
        break;
      case 'scatter_trigger':
        this.statues.pulse('both', 1.7);
        this.shake(7);
        break;
      case 'judgment_drop':
        await this.grid.animateJudgmentDrop(step.respin, profile);
        break;
      case 'judgment_modifiers':
        await this.grid.animateJudgmentModifiers(step.respin, profile);
        break;
      case 'judgment_ice':
        await this.grid.animateJudgmentIce(step.respin, profile);
        callbacks.onBoardMultiplier?.(step.respin.boardMultiplier);
        break;
      case 'judgment_crushers':
        await this.grid.animateJudgmentCrushers(step.respin, profile);
        callbacks.onBoardMultiplier?.(step.respin.boardMultiplier);
        break;
      case 'judgment_settle':
        this.grid.settleJudgmentRespin(step.respin);
        callbacks.onBoardMultiplier?.(step.respin.boardMultiplier);
        break;
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ready = false;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.canvasEl) {
      this.canvasEl.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvasEl.remove();
      this.canvasEl = null;
    }
    this.grid?.destroy();
    this.statues.destroy();
    this.effects.destroy();
    this.cleanupApp();
  }

  private cleanupApp(): void {
    if (!this.appInitialized) return;
    this.appInitialized = false;
    try {
      this.app.ticker?.remove(this.tick);
      this.app.destroy(true, { children: true });
    } catch {
      // Ignore teardown errors if Pixi init was interrupted
    }
  }

  // -------------------------------------------------------------------------
  // Layout & Ticker
  // -------------------------------------------------------------------------

  private handlePointerDown = (): void => {
    this.onTapSkip();
  };

  private computeCoverTransform(): CoverTransform {
    const srcW = 1344;
    const srcH = 756;
    const scale = Math.max(this.width / srcW, this.height / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    return {
      x: (this.width - drawW) * 0.5,
      y: (this.height - drawH) * 0.5,
      width: drawW,
      height: drawH,
      viewportWidth: this.width,
      viewportHeight: this.height,
    };
  }

  private computeBoardRect(cover: CoverTransform): BoardRect {
    const isNarrow = this.width < 680;
    const topMargin = isNarrow ? 76 : Math.max(82, Math.round(this.height * 0.145));
    const bottomMargin = isNarrow ? 16 : Math.max(24, Math.round(this.height * 0.055));
    const availH = Math.max(200, this.height - topMargin - bottomMargin);
    // On wide desktop, fit neatly inside the temple's central dark obsidian clearing between the statues
    const maxW = isNarrow
      ? this.width - 28
      : Math.min(this.width * 0.56, cover.width * 0.435);

    const cellSize = Math.floor(Math.min(maxW / GRID_COLS, availH / GRID_ROWS));
    const boardW = cellSize * GRID_COLS;
    const boardH = cellSize * GRID_ROWS;
    const pedestalH = Math.max(30, Math.min(44, Math.round(cellSize * 0.48)));

    const bx = Math.round((this.width - boardW) * 0.5);
    const by = Math.round(topMargin + (availH - boardH) * 0.5);

    return {
      x: bx,
      y: by,
      width: boardW,
      height: boardH,
      cellW: cellSize,
      cellH: cellSize,
      pedestalH,
    };
  }

  private layout(): void {
    const cover = this.computeCoverTransform();
    for (const sp of Object.values(this.bgSprites)) {
      if (!sp) continue;
      sp.position.set(cover.x, cover.y);
      sp.width = cover.width;
      sp.height = cover.height;
    }
    this.statues.layout(cover);
    const boardRect = this.computeBoardRect(cover);
    this.grid?.layout(boardRect);
  }

  private seedAmbientMotes(): void {
    const count = 24;
    for (let i = 0; i < count; i++) {
      const gfx = new Graphics();
      gfx.position.set(Math.random() * this.width, Math.random() * this.height);
      gfx.blendMode = 'add';
      this.ambientLayer.addChild(gfx);
      this.motes.push({
        gfx,
        vx: (Math.random() - 0.5) * 14,
        vy: -(12 + Math.random() * 24),
        phase: Math.random() * Math.PI * 2,
        baseAlpha: 0.16 + Math.random() * 0.32,
      });
    }
    this.recolorAmbientMotes();
  }

  private recolorAmbientMotes(): void {
    const colors =
      this.activeTheme === 'underworld'
        ? [0xff5a1f, 0xff922b, 0xff3b30]
        : this.activeTheme === 'judgment'
          ? [0x2dff9e, 0x10b981, 0x67e8f9]
          : [0x22e6ff, 0xf59e0b, 0x94a3b8];
    for (const [i, m] of this.motes.entries()) {
      m.gfx.clear();
      const r = 1.6 + (i % 3) * 0.9;
      m.gfx.circle(0, 0, r).fill({ color: colors[i % colors.length], alpha: 0.95 });
    }
  }

  private tick = (): void => {
    if (this.destroyed) return;
    const deltaMs = Math.min(50, this.app.ticker.deltaMS);
    const dt = deltaMs * 0.001;

    // Gradual, cinematic background theme crossfade
    const now = performance.now();
    const motionMs = Math.max(0, now - this.lastMotionTime);
    this.lastMotionTime = now;
    const fadeSpeed = this.fadeRemaining > 0 ? Math.min(1, motionMs / this.fadeRemaining) : 1;
    this.fadeRemaining = Math.max(0, this.fadeRemaining - motionMs);
    for (const theme of ['base', 'underworld', 'judgment'] as const) {
      const target = theme === this.activeTheme ? 1 : 0;
      const cur = this.bgAlphas[theme];
      const next = cur + (target - cur) * Math.min(1, fadeSpeed);
      this.bgAlphas[theme] = next;
      const sp = this.bgSprites[theme];
      if (sp) {
        sp.alpha = next;
        sp.visible = next > 0.005;
      }
    }

    // Drift atmospheric embers/soul wisps
    for (const m of this.motes) {
      m.phase += dt * 1.8;
      m.gfx.x += (m.vx + Math.sin(m.phase) * 8) * dt;
      m.gfx.y += m.vy * dt;
      m.gfx.alpha = m.baseAlpha * (0.6 + 0.4 * Math.sin(m.phase * 1.4));
      if (m.gfx.y < -10) {
        m.gfx.y = this.height + 10;
        m.gfx.x = Math.random() * this.width;
      }
      if (m.gfx.x < -10) m.gfx.x = this.width + 10;
      if (m.gfx.x > this.width + 10) m.gfx.x = -10;
    }

    // Subtle damped camera punch
    if (this.shakeIntensity > 0.15) {
      this.root.position.set(
        (Math.random() - 0.5) * 2 * this.shakeIntensity,
        (Math.random() - 0.5) * 2 * this.shakeIntensity,
      );
      this.shakeIntensity *= Math.exp(-deltaMs * 0.014);
    } else if (this.shakeIntensity > 0) {
      this.shakeIntensity = 0;
      this.root.position.set(0, 0);
    }

    this.statues.update(deltaMs);
    // Keep the decorative particle physics capped, never the gameplay clock.
    this.effects.update(motionMs);
    this.grid?.update(motionMs);
  };
}
