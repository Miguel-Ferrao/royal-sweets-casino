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
        fontFamily: 'Fredoka, Inter, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: 0xfff8dc,
        stroke: { color: 0x831843, width: 5, join: 'round' },
        letterSpacing: 1.2,
      }),
    });
    this.marqueeTitle.anchor.set(0.5);

    this.marqueeBadge = new Text({
      text: '1024× SPOTS',
      style: new TextStyle({
        fontFamily: 'Fredoka, Inter, sans-serif',
        fontSize: 12,
        fontWeight: '900',
        fill: 0x2a081e,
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

    // Cover-fit 3D Pastel Candy Factory background
    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1280;
      const texH = this.bgSprite.texture.height || 720;
      const scale = Math.max(w / texW, h / texH) * 1.03;
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }

    this.drawMoodOverlay(w, h);
    this.effectsLayer.setStageSize(w, h);

    // Safe margins so illuminated top marquee NEVER clips and side Bonus Buy panels fit comfortably
    const topMargin = isNarrow ? 50 : 64;
    const bottomMargin = isNarrow ? 16 : 24;
    const sideMargin = w >= 1280 ? 200 : isNarrow ? 14 : 36;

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
      this.moodOverlay
        .rect(0, 0, w, h)
        .fill({ color: 0x2e064d, alpha: 0.48 });
    } else {
      this.moodOverlay
        .rect(0, 0, w, h)
        .fill({ color: 0x1e092b, alpha: 0.22 });
    }
  }

  private drawCabinetFrame(
    boardX: number,
    boardY: number,
    boardW: number,
    boardH: number,
    isNarrow: boolean
  ): void {
    const pad = isNarrow ? 9 : 14;
    const fx = boardX - pad;
    const fy = boardY - pad;
    const fw = boardW + pad * 2;
    const fh = boardH + pad * 2;
    const rad = isNarrow ? 16 : 22;

    this.cabinetGfx.clear();

    // Soft drop shadow behind 7x7 cabinet
    this.cabinetGfx
      .roundRect(fx - 4, fy + 6, fw + 8, fh + 8, rad + 4)
      .fill({ color: 0x160521, alpha: 0.52 });

    // Outer metallic gold candy bezel
    this.cabinetGfx
      .roundRect(fx - 3, fy - 3, fw + 6, fh + 6, rad + 2)
      .fill({ color: this.freeSpinMood ? 0xfbbf24 : 0xf59e0b })
      .stroke({ color: 0xfef3c7, width: 2, alpha: 0.95 });

    // Glossy berry-pink inner candy frame
    this.cabinetGfx
      .roundRect(fx + 2, fy + 2, fw - 4, fh - 4, rad - 2)
      .fill({ color: this.freeSpinMood ? 0x6d28d9 : 0xbe185d });

    // Frosted translucent cream-plum playfield backing (above bezel so grid always stays sharp!)
    this.cabinetGfx
      .roundRect(boardX - 3, boardY - 3, boardW + 6, boardH + 6, Math.max(10, rad - 6))
      .fill({ color: this.freeSpinMood ? 0x1d0936 : 0x2a0f3b, alpha: 0.86 })
      .stroke({ color: 0xf9a8d4, width: 1.5, alpha: 0.55 });

    // Compute chasing marquee bulb positions along outer perimeter
    this.bulbPositions = [];
    const step = isNarrow ? 26 : 32;
    for (let x = fx + 14; x <= fx + fw - 14; x += step) {
      this.bulbPositions.push({ x, y: fy + 2 });
      this.bulbPositions.push({ x, y: fy + fh - 2 });
    }
    for (let y = fy + 24; y <= fy + fh - 24; y += step) {
      this.bulbPositions.push({ x: fx + 2, y });
      this.bulbPositions.push({ x: fx + fw - 2, y });
    }
    this.drawChasingBulbs();

    // Illuminated top marquee plaque ("SUGAR RUSH 1000" + "1024× SPOTS")
    if (this.marqueeTitle && this.marqueeBadge) {
      const mW = Math.min(fw * 0.92, isNarrow ? 268 : 370);
      const mH = isNarrow ? 34 : 42;
      const mx = boardX + boardW * 0.5;
      const my = Math.max(mH * 0.5 + 4, fy - mH * 0.44);

      this.marqueeContainer.position.set(mx, my);
      this.marqueeBg.clear();
      this.marqueeBg
        .roundRect(-mW / 2 - 2, -mH / 2 - 2, mW + 4, mH + 4, mH / 2 + 2)
        .fill({ color: 0xfbbf24 });
      this.marqueeBg
        .roundRect(-mW / 2, -mH / 2, mW, mH, mH / 2)
        .fill({ color: this.freeSpinMood ? 0x581c87 : 0x9d174d });

      // Gold badge pill on right inside marquee
      const badgeW = isNarrow ? 76 : 96;
      const badgeH = isNarrow ? 20 : 24;
      const bx = mW / 2 - badgeW / 2 - 8;
      this.marqueeBg
        .roundRect(bx - badgeW / 2, -badgeH / 2, badgeW, badgeH, badgeH / 2)
        .fill({ color: 0xfef08a });

      this.marqueeTitle.style.fontSize = isNarrow ? 15 : 21;
      this.marqueeTitle.position.set(-badgeW * 0.48, 0);

      this.marqueeBadge.style.fontSize = isNarrow ? 10 : 12;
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
