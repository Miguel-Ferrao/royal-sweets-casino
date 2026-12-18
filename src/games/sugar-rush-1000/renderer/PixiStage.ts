import gsap from 'gsap';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  type Texture,
  type Ticker,
} from 'pixi.js';
import { SUGAR_RUSH_BG_URL, SUGAR_RUSH_LOGO_URL } from '../assets';
import {
  SUGAR_RUSH_GRID_COLS,
  SUGAR_RUSH_GRID_ROWS,
} from '../config/mathConfig';
import type { SugarRushSymbolId } from '../config/symbols';
import type { SugarRushTimeline } from '../engine/spinResolver';
import { EffectsLayer } from './EffectsLayer';
import {
  GridRenderer,
  type SugarRushPlaybackCallbacks,
} from './GridRenderer';
import { MultiplierSpotsLayer } from './MultiplierSpotsLayer';

/**
 * PixiJS v8 WebGL Stage for Sugar Rush 1000 (7x7 Cluster Pays).
 * Layers (back -> front):
 *  1) Bright, Sharp 3D Candy Factory Background + Subtle Free Spins Glow
 *  2) 3D Candy Machine Cabinet Frame (Cream / Metallic Gold / Glossy Rose) + 3D Illustrated Logo
 *  3) Frosted Cream Translucent Grid + MultiplierSpotsLayer (2x..1024x tiles)
 *  4) GridRenderer (Unified AAA 3D Gummy Bears, Candies & Rocket Scatters)
 *  5) MultiplierSpotsLayer.overlayContainer (Crisp bottom-right multiplier pills)
 *  6) EffectsLayer (Sugar bursts, spot shockwaves, floating wins & 3D coins)
 */
export class PixiStage {
  private readonly hostEl: HTMLElement;
  private app: Application | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private rootContainer = new Container();
  private bgSprite: Sprite | null = null;
  private moodOverlay = new Graphics();
  private frameContainer = new Container();
  private cabinetGfx = new Graphics();
  private bulbGfx = new Graphics();
  private logoSprite: Sprite | null = null;
  private logoBaseY = 0;

  private spotsLayer: MultiplierSpotsLayer | null = null;
  private gridRenderer: GridRenderer | null = null;
  private effectsLayer: EffectsLayer | null = null;

  private freeSpinMood = false;
  private bulbPhase = 0;
  private bulbPositions: { x: number; y: number }[] = [];
  private destroyed = false;
  private bulbTickFn: ((t: Ticker) => void) | null = null;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  public async init(initialGrid: SugarRushSymbolId[][]): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.hostEl,
      backgroundColor: 0x1a0f2e,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
      preference: 'webgl',
      failIfMajorPerformanceCaveat: false,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    this.hostEl.innerHTML = '';
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    this.hostEl.appendChild(app.canvas);

    // Load Bright HD 3D Candy Factory background & 3D Illustrated Logo in parallel
    const [bgTex, logoTex] = await Promise.all([
      Assets.load<Texture>(SUGAR_RUSH_BG_URL),
      Assets.load<Texture>(SUGAR_RUSH_LOGO_URL),
    ]);
    if (this.destroyed) return;

    this.bgSprite = new Sprite(bgTex);
    this.bgSprite.anchor.set(0.5);

    this.logoSprite = new Sprite(logoTex);
    this.logoSprite.anchor.set(0.5);

    this.spotsLayer = new MultiplierSpotsLayer(app.ticker);
    this.effectsLayer = new EffectsLayer(app.ticker);
    this.gridRenderer = new GridRenderer(this.spotsLayer, this.effectsLayer);
    await this.gridRenderer.loadAssets();
    if (this.destroyed) return;

    this.frameContainer.addChild(this.cabinetGfx, this.bulbGfx);

    this.rootContainer.addChild(
      this.bgSprite,
      this.moodOverlay,
      this.frameContainer,
      this.spotsLayer.container,
      this.gridRenderer.container,
      this.spotsLayer.overlayContainer,
      this.logoSprite,
      this.effectsLayer.container
    );
    app.stage.addChild(this.rootContainer);

    this.gridRenderer.setGridImmediate(initialGrid);
    this.handleResize();

    this.bulbTickFn = (t: Ticker) => {
      this.bulbPhase += t.deltaMS * 0.0028;
      this.drawCabinetPearls();
      if (this.logoSprite) {
        this.logoSprite.y = this.logoBaseY + Math.sin(this.bulbPhase * 0.75) * 1.6;
      }
    };
    app.ticker.add(this.bulbTickFn);

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed && this.app) {
        this.app.resize();
        this.handleResize();
      }
    });
    this.resizeObserver.observe(this.hostEl);
  }

  private handleResize(): void {
    if (!this.app || !this.spotsLayer || !this.gridRenderer || !this.effectsLayer) return;

    const w = Math.max(320, this.app.renderer.width);
    const h = Math.max(320, this.app.renderer.height);
    const isNarrow = w < 640;

    // Cover-fit crisp, vibrant HD Candy Factory background
    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1600;
      const texH = this.bgSprite.texture.height || 900;
      const scale = Math.max(w / texW, h / texH) * 1.02;
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }

    this.drawMoodOverlay(w, h);
    this.effectsLayer.setStageSize(w, h);

    // Reserve clean headroom at top for the 3D illustrated Sugar Rush 1000 logo crest
    const topMargin = isNarrow ? 72 : Math.min(96, Math.max(76, Math.round(h * 0.13)));
    const bottomMargin = isNarrow ? 14 : 22;
    const sideMargin = w >= 1280 ? 204 : isNarrow ? 14 : 38;

    const availW = Math.max(240, w - sideMargin * 2);
    const availH = Math.max(240, h - topMargin - bottomMargin);

    const cellSize = Math.floor(
      Math.min(availW / SUGAR_RUSH_GRID_COLS, availH / SUGAR_RUSH_GRID_ROWS)
    );
    const boardW = cellSize * SUGAR_RUSH_GRID_COLS;
    const boardH = cellSize * SUGAR_RUSH_GRID_ROWS;

    const boardX = Math.round((w - boardW) * 0.5);
    const boardY = Math.round(topMargin + (availH - boardH) * 0.45);

    this.drawCabinetFrame(boardX, boardY, boardW, boardH, isNarrow);
    this.spotsLayer.layout(boardX, boardY, cellSize);
    this.gridRenderer.layout(boardX, boardY, cellSize);
  }

  private drawMoodOverlay(w: number, h: number): void {
    this.moodOverlay.clear();
    // Keep the Candy Factory bright, luminous, and crystal-sharp!
    // Only add a gentle rosy-violet celebratory tint during Free Spins.
    if (this.freeSpinMood) {
      this.moodOverlay.rect(0, 0, w, h).fill({ color: 0x581c87, alpha: 0.16 });
    }
  }

  private drawCabinetFrame(
    boardX: number,
    boardY: number,
    boardW: number,
    boardH: number,
    isNarrow: boolean
  ): void {
    const pad = isNarrow ? 11 : 16;
    const fx = boardX - pad;
    const fy = boardY - pad;
    const fw = boardW + pad * 2;
    const fh = boardH + pad * 2;
    const rad = isNarrow ? 18 : 24;

    this.cabinetGfx.clear();

    // 1. Soft warm ambient drop shadow beneath the 3D candy machine cabinet
    this.cabinetGfx
      .roundRect(fx - 5, fy + 10, fw + 10, fh + 10, rad + 6)
      .fill({ color: 0x2c0a24, alpha: 0.34 });

    // 2. Deep 3D extruded metallic gold bottom bevel thickness
    this.cabinetGfx
      .roundRect(fx - 2, fy + 4, fw + 4, fh + 2, rad + 2)
      .fill({ color: 0xb67b1d, alpha: 0.98 });

    // 3. Outer sculpted champagne-gold metallic casing
    this.cabinetGfx
      .roundRect(fx - 2, fy - 2, fw + 4, fh + 4, rad + 2)
      .fill({ color: 0xf4cc5b })
      .stroke({ color: 0xfff5c2, width: 1.6, alpha: 0.9 });

    // 4. Glossy strawberry-rose & cream candy machine body inset
    const bodyInset = isNarrow ? 3.5 : 4.5;
    this.cabinetGfx
      .roundRect(
        fx + bodyInset,
        fy + bodyInset,
        fw - bodyInset * 2,
        fh - bodyInset * 2,
        Math.max(12, rad - 3)
      )
      .fill({ color: this.freeSpinMood ? 0xd94690 : 0xef6fa8 })
      .stroke({ color: 0xffd6ea, width: 1.5, alpha: 0.82 });

    // 5. Top specular glossy candy rim sheen along cabinet top bar
    this.cabinetGfx
      .roundRect(
        fx + bodyInset + 6,
        fy + bodyInset + 1.5,
        fw - (bodyInset + 6) * 2,
        isNarrow ? 3.5 : 4.5,
        3
      )
      .fill({ color: 0xffffff, alpha: 0.42 });

    // 6. Inner brushed gold lip around the frosted glass playfield
    const innerPad = isNarrow ? 3 : 4;
    this.cabinetGfx
      .roundRect(
        boardX - innerPad - 1.5,
        boardY - innerPad - 1.5,
        boardW + (innerPad + 1.5) * 2,
        boardH + (innerPad + 1.5) * 2,
        Math.max(10, rad - 7)
      )
      .fill({ color: 0xe8b948 })
      .stroke({ color: 0xb57a1c, width: 1.2, alpha: 0.75 });

    // 7. Bright Frosted Cream-Pink Translucent Glass Playfield (rgba(255, 245, 250, 0.88))
    const boardRad = Math.max(8, rad - 9);
    this.cabinetGfx
      .roundRect(boardX - innerPad, boardY - innerPad, boardW + innerPad * 2, boardH + innerPad * 2, boardRad)
      .fill({ color: 0xfff5fa, alpha: 0.88 })
      .stroke({ color: 0xffffff, width: 1.2, alpha: 0.92 });

    // 8. Delicate recessed inner top shadow along frosted glass top edge for real 3D depth
    this.cabinetGfx
      .roundRect(boardX - innerPad + 2, boardY - innerPad + 1, boardW + (innerPad - 2) * 2, 8, 5)
      .fill({ color: 0xc88aa8, alpha: 0.14 });

    // 9. Subtle warm recessed pearl lights along left & right candy machine pillars
    this.bulbPositions = [];
    const pearlCount = isNarrow ? 6 : 8;
    const leftX = fx + pad * 0.46;
    const rightX = fx + fw - pad * 0.46;
    for (let i = 0; i < pearlCount; i++) {
      const t = (i + 0.5) / pearlCount;
      const py = boardY + boardH * (0.06 + t * 0.88);
      this.bulbPositions.push({ x: leftX, y: py });
      this.bulbPositions.push({ x: rightX, y: py });
    }
    this.drawCabinetPearls();

    // 10. 3D Illustrated "SUGAR RUSH 1000" Logo crest integrated cleanly at the top of the frame
    if (this.logoSprite) {
      const texW = this.logoSprite.texture.width || 800;
      const texH = this.logoSprite.texture.height || 370;
      const maxLogoW = Math.min(fw * 0.62, isNarrow ? 210 : 285);
      const maxLogoH = isNarrow ? 74 : 96;
      const scale = Math.min(maxLogoW / texW, maxLogoH / texH);
      this.logoSprite.scale.set(scale);

      const renderedH = texH * scale;
      const lx = boardX + boardW * 0.5;
      // Sit the 3D candy logo cleanly atop the golden frame arch with zero top clipping
      const ly = Math.max(renderedH * 0.5 + 3, fy - renderedH * 0.24);
      this.logoBaseY = ly;
      this.logoSprite.position.set(lx, ly);
    }
  }

  private drawCabinetPearls(): void {
    this.bulbGfx.clear();
    const n = this.bulbPositions.length;
    for (let i = 0; i < n; i++) {
      const b = this.bulbPositions[i];
      const glow = 0.5 + 0.5 * Math.sin(this.bulbPhase + i * 0.65);
      // Warm soft pearl halo + creamy gold bead
      this.bulbGfx
        .circle(b.x, b.y, 4.0)
        .fill({ color: this.freeSpinMood ? 0xfde047 : 0xfff3c4, alpha: 0.16 + glow * 0.22 });
      this.bulbGfx
        .circle(b.x, b.y, 2.2)
        .fill({ color: 0xfffbeb, alpha: 0.72 + glow * 0.28 })
        .stroke({ color: 0xd99b26, width: 0.7, alpha: 0.65 });
    }
  }

  public setFreeSpinMode(active: boolean): void {
    this.freeSpinMood = active;
    this.handleResize();
  }

  public setSpotsMatrix(spots: number[][], animateWave = false): void {
    this.spotsLayer?.setAllSpots(spots, animateWave);
  }

  public clearSpots(animate = true): void {
    this.spotsLayer?.clearAll(animate);
  }

  public shakeCamera(intensity = 6): void {
    gsap.killTweensOf(this.rootContainer.position);
    const obj = { t: 0 };
    gsap.to(obj, {
      t: 1,
      duration: 0.32,
      onUpdate: () => {
        const decay = 1 - obj.t;
        this.rootContainer.position.set(
          (Math.random() - 0.5) * intensity * 2 * decay,
          (Math.random() - 0.5) * intensity * 2 * decay
        );
      },
      onComplete: () => {
        this.rootContainer.position.set(0, 0);
      },
    });
  }

  public async playTimeline(
    timeline: SugarRushTimeline,
    turbo: boolean,
    callbacks: SugarRushPlaybackCallbacks = {}
  ): Promise<void> {
    if (!this.gridRenderer) return;
    await this.gridRenderer.playTimeline(timeline, turbo, {
      ...callbacks,
      onBigHitShake: (intensity) => {
        this.shakeCamera(intensity);
        callbacks.onBigHitShake?.(intensity);
      },
    });
  }

  public startCelebrationShower(): void {
    this.effectsLayer?.startCelebrationShower();
  }

  public stopCelebrationShower(): void {
    this.effectsLayer?.stopCelebrationShower();
  }

  public destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    if (this.app && this.bulbTickFn) {
      this.app.ticker.remove(this.bulbTickFn);
    }
    this.spotsLayer?.destroy();
    this.gridRenderer?.destroy();
    this.effectsLayer?.destroy();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
