import gsap from 'gsap';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  type Texture,
  type Ticker,
} from 'pixi.js';
import { SUGAR_RUSH_BG_URL } from '../assets';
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
 *  1) Pastel Candy Factory 3D Background + Free Spins Atmosphere Overlay
 *  2) Ornate Pastel-Gold 7x7 Cabinet Frame + Chasing Lights + Illuminated Top Marquee
 *  3) MultiplierSpotsLayer (Glowing 7x7 tiles behind symbols)
 *  4) GridRenderer (3D Gummy Bears, Candies & Rocket Scatters)
 *  5) MultiplierSpotsLayer.overlayContainer (Always-legible 2x..1024x pills)
 *  6) EffectsLayer (Sugar bursts, electric spot shockwaves, floating wins & 3D coins)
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
  private marqueeContainer = new Container();
  private marqueeBg = new Graphics();
  private marqueeTitle: Text | null = null;
  private marqueeBadge: Text | null = null;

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
      backgroundColor: 0x260f38,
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

    // Load 3D Pastel Candy Factory background
    const bgTex = await Assets.load<Texture>(SUGAR_RUSH_BG_URL);
    if (this.destroyed) return;
    this.bgSprite = new Sprite(bgTex);
    this.bgSprite.anchor.set(0.5);

    this.spotsLayer = new MultiplierSpotsLayer(app.ticker);
    this.effectsLayer = new EffectsLayer(app.ticker);
    this.gridRenderer = new GridRenderer(this.spotsLayer, this.effectsLayer);
    await this.gridRenderer.loadAssets();
    if (this.destroyed) return;

    this.setupMarqueeText();

    this.frameContainer.addChild(this.cabinetGfx, this.bulbGfx, this.marqueeContainer);

    this.rootContainer.addChild(
      this.bgSprite,
      this.moodOverlay,
      this.frameContainer,
      this.spotsLayer.container,
      this.gridRenderer.container,
      this.spotsLayer.overlayContainer,
      this.effectsLayer.container
    );
    app.stage.addChild(this.rootContainer);

    this.gridRenderer.setGridImmediate(initialGrid);
    this.handleResize();

    this.bulbTickFn = (t: Ticker) => {
      this.bulbPhase += t.deltaMS * 0.004;
      this.drawChasingBulbs();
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

  private setupMarqueeText(): void {
    this.marqueeTitle = new Text({
      text: 'SUGAR RUSH 1000',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 18,
        fontWeight: '800',
        fill: 0xf8fafc,
        letterSpacing: 1.6,
      }),
    });
    this.marqueeTitle.anchor.set(0.5);

    this.marqueeBadge = new Text({
      text: '1024× MAX',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 11,
        fontWeight: '800',
        fill: 0x0b0e14,
        letterSpacing: 0.6,
      }),
    });
    this.marqueeBadge.anchor.set(0.5);

    this.marqueeContainer.addChild(
      this.marqueeBg,
      this.marqueeTitle,
      this.marqueeBadge
    );
  }

  private handleResize(): void {
    if (!this.app || !this.spotsLayer || !this.gridRenderer || !this.effectsLayer) return;

    const w = Math.max(320, this.app.renderer.width);
    const h = Math.max(320, this.app.renderer.height);
    const isNarrow = w < 640;

    // Cover-fit sharp HD 3D Candy Factory background
    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1280;
      const texH = this.bgSprite.texture.height || 720;
      const scale = Math.max(w / texW, h / texH) * 1.02;
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }

    this.drawMoodOverlay(w, h);
    this.effectsLayer.setStageSize(w, h);

    const topMargin = isNarrow ? 44 : 58;
    const bottomMargin = isNarrow ? 12 : 20;
    const sideMargin = w >= 1280 ? 204 : isNarrow ? 12 : 34;

    const availW = Math.max(240, w - sideMargin * 2);
    const availH = Math.max(240, h - topMargin - bottomMargin);

    const cellSize = Math.floor(
      Math.min(availW / SUGAR_RUSH_GRID_COLS, availH / SUGAR_RUSH_GRID_ROWS)
    );
    const boardW = cellSize * SUGAR_RUSH_GRID_COLS;
    const boardH = cellSize * SUGAR_RUSH_GRID_ROWS;

    const boardX = Math.round((w - boardW) * 0.5);
    const boardY = Math.round(topMargin + (availH - boardH) * 0.5);

    this.drawCabinetFrame(boardX, boardY, boardW, boardH, isNarrow);
    this.spotsLayer.layout(boardX, boardY, cellSize);
    this.gridRenderer.layout(boardX, boardY, cellSize);
  }

  private drawMoodOverlay(w: number, h: number): void {
    this.moodOverlay.clear();
    if (this.freeSpinMood) {
      this.moodOverlay.rect(0, 0, w, h).fill({ color: 0x0b0e14, alpha: 0.44 });
    } else {
      this.moodOverlay.rect(0, 0, w, h).fill({ color: 0x0b0e14, alpha: 0.24 });
    }
  }

  private drawCabinetFrame(
    boardX: number,
    boardY: number,
    boardW: number,
    boardH: number,
    isNarrow: boolean
  ): void {
    const pad = isNarrow ? 8 : 12;
    const fx = boardX - pad;
    const fy = boardY - pad;
    const fw = boardW + pad * 2;
    const fh = boardH + pad * 2;
    const rad = isNarrow ? 14 : 18;

    this.cabinetGfx.clear();

    // Deep studio elevation shadow
    this.cabinetGfx
      .roundRect(fx - 4, fy + 8, fw + 8, fh + 8, rad + 4)
      .fill({ color: 0x05070c, alpha: 0.62 });

    // Sleek dark obsidian-slate cabinet shell with subtle brushed metallic gold hairline border
    this.cabinetGfx
      .roundRect(fx, fy, fw, fh, rad)
      .fill({ color: 0x111622, alpha: 0.92 })
      .stroke({
        color: this.freeSpinMood ? 0xe5b84b : 0xffffff,
        width: this.freeSpinMood ? 2 : 1.2,
        alpha: this.freeSpinMood ? 0.78 : 0.14,
      });

    // Dark recessed 7x7 playfield surface so 3D candies & multiplier glows pop crisply
    this.cabinetGfx
      .roundRect(boardX - 3, boardY - 3, boardW + 6, boardH + 6, Math.max(8, rad - 5))
      .fill({ color: 0x0b0e14, alpha: 0.88 })
      .stroke({ color: 0xe5b84b, width: 1, alpha: this.freeSpinMood ? 0.42 : 0.22 });

    this.bulbPositions = [];
    this.bulbGfx.clear();

    // Minimalist Luxury Top Plaque ("SUGAR RUSH 1000" + subtle gold "1024× MAX" pill)
    if (this.marqueeTitle && this.marqueeBadge) {
      const mW = Math.min(fw * 0.90, isNarrow ? 256 : 340);
      const mH = isNarrow ? 30 : 36;
      const mx = boardX + boardW * 0.5;
      const my = Math.max(mH * 0.5 + 4, fy - mH * 0.46);

      this.marqueeContainer.position.set(mx, my);
      this.marqueeBg.clear();
      this.marqueeBg
        .roundRect(-mW / 2, -mH / 2, mW, mH, 10)
        .fill({ color: 0x111622, alpha: 0.96 })
        .stroke({ color: 0xe5b84b, width: 1.2, alpha: 0.55 });

      const badgeW = isNarrow ? 68 : 82;
      const badgeH = isNarrow ? 18 : 22;
      const bx = mW / 2 - badgeW / 2 - 7;
      this.marqueeBg
        .roundRect(bx - badgeW / 2, -badgeH / 2, badgeW, badgeH, 6)
        .fill({ color: 0xe5b84b });

      this.marqueeTitle.style.fontSize = isNarrow ? 12.5 : 16;
      this.marqueeTitle.position.set(-badgeW * 0.46, 0);

      this.marqueeBadge.style.fontSize = isNarrow ? 9 : 10.5;
      this.marqueeBadge.position.set(bx, 0);
    }
  }

  private drawChasingBulbs(): void {
    this.bulbGfx.clear();
    const n = this.bulbPositions.length;
    for (let i = 0; i < n; i++) {
      const b = this.bulbPositions[i];
      const glow = 0.5 + 0.5 * Math.sin(this.bulbPhase + i * 0.75);
      const color = i % 2 === 0 ? 0xfef08a : 0xf9a8d4;
      this.bulbGfx.circle(b.x, b.y, 2.4).fill({ color, alpha: 0.38 + glow * 0.62 });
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
