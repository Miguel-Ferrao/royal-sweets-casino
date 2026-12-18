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
import { formatCoins } from '../../../core/types/game';
import {
  SUGAR_RUSH_BG_URL,
  SUGAR_RUSH_CABINET_METRICS,
  SUGAR_RUSH_CABINET_URL,
} from '../assets';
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

interface AmbientMote {
  gfx: Graphics;
  xNorm: number;
  yNorm: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  twinkleSpeed: number;
  phase: number;
  baseAlpha: number;
}

/**
 * PixiJS v8 WebGL Stage for Sugar Rush 1000 (7x7 Cluster Pays).
 * Commercial Studio Layer Stack (back -> front):
 *  1) Vibrant Sunlit Candyland Background (`sugar-factory-bg.webp`)
 *  2) Living Ambient Candyland Layer (floating sugar sparkles, stars & sunlit shimmer)
 *  3) Subtle Free Spins Festive Aura (`moodOverlay`)
 *  4) Cabinet Drop Shadow + Frosted Cream Translucent Glass Playfield (`rgba(255,245,250,0.90)`)
 *  5) MultiplierSpotsLayer (Glossy candy-wrapper 2x..1024x tiles)
 *  6) GridRenderer (Juicy 3D Gummy Bears, Candies & Rocket Scatters)
 *  7) MultiplierSpotsLayer.overlayContainer (Crisp bottom-right multiplier pills)
 *  8) Physical 3D Candy Machine Cabinet PNG (`sugar-machine-cabinet.webp`)
 *  9) Integrated Machine Base Illuminated Win Display + Decorative Free Spins Banner
 * 10) EffectsLayer (Candy bursts, gold/pink spot upgrade explosions, floating wins & 3D coins)
 */
export class PixiStage {
  private readonly hostEl: HTMLElement;
  private app: Application | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private rootContainer = new Container();
  private bgSprite: Sprite | null = null;
  private ambientBgLayer = new Container();
  private sunShimmerGfx = new Graphics();
  private ambientMotes: AmbientMote[] = [];
  private moodOverlay = new Graphics();

  private windowBackingGfx = new Graphics();
  private cabinetSprite: Sprite | null = null;

  // Integrated Machine Base Win Display (inside physical cabinet winBay recess)
  private winDisplayContainer = new Container();
  private winDisplayBg = new Graphics();
  private winDisplayGlow = new Graphics();
  private winDisplayText: Text | null = null;
  private currentWinAmount = 0;
  private currentPeakMult = 0;
  private currentWinPrefix = 'GANHO';

  // Integrated Decorative Free Spins Ribbon Banner on the Machine
  private fsBannerContainer = new Container();
  private fsBannerBg = new Graphics();
  private fsBannerText: Text | null = null;
  private fsBannerActive = false;
  private fsBannerMode: 'free_spin' | 'super_free_spin' = 'free_spin';
  private fsSpinsLeft = 0;
  private fsTotalSpins = 0;

  private spotsLayer: MultiplierSpotsLayer | null = null;
  private gridRenderer: GridRenderer | null = null;
  private effectsLayer: EffectsLayer | null = null;

  private freeSpinMood = false;
  private ambientTime = 0;
  private stageW = 1280;
  private stageH = 720;
  private winBayW = 240;
  private winBayH = 40;
  private cabinetWidth = 600;
  private destroyed = false;
  private ambientTickFn: ((t: Ticker) => void) | null = null;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  public async init(initialGrid: SugarRushSymbolId[][]): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.hostEl,
      backgroundColor: 0x1a102c,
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

    // Load Vibrant Candyland background + Physical 3D Candy Machine Cabinet PNG in parallel
    const [bgTex, cabTex] = await Promise.all([
      Assets.load<Texture>(SUGAR_RUSH_BG_URL),
      Assets.load<Texture>(SUGAR_RUSH_CABINET_URL),
    ]);
    if (this.destroyed) return;

    this.bgSprite = new Sprite(bgTex);
    this.bgSprite.anchor.set(0.5);

    this.cabinetSprite = new Sprite(cabTex);
    this.cabinetSprite.anchor.set(0, 0);

    this.setupAmbientCandyland();
    this.setupMachineDisplays();

    this.spotsLayer = new MultiplierSpotsLayer(app.ticker);
    this.effectsLayer = new EffectsLayer(app.ticker);
    this.gridRenderer = new GridRenderer(this.spotsLayer, this.effectsLayer);
    await this.gridRenderer.loadAssets();
    if (this.destroyed) return;

    this.rootContainer.addChild(
      this.bgSprite,
      this.ambientBgLayer,
      this.moodOverlay,
      this.windowBackingGfx,
      this.spotsLayer.container,
      this.gridRenderer.container,
      this.spotsLayer.overlayContainer,
      this.cabinetSprite,
      this.winDisplayContainer,
      this.fsBannerContainer,
      this.effectsLayer.container
    );
    app.stage.addChild(this.rootContainer);

    this.gridRenderer.setGridImmediate(initialGrid);
    this.handleResize();

    this.ambientTickFn = (t: Ticker) => {
      this.updateAmbientLife(t.deltaMS * 0.001);
    };
    app.ticker.add(this.ambientTickFn);

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed && this.app) {
        this.app.resize();
        this.handleResize();
      }
    });
    this.resizeObserver.observe(this.hostEl);
  }

  private setupAmbientCandyland(): void {
    this.sunShimmerGfx.blendMode = 'add';
    this.ambientBgLayer.addChild(this.sunShimmerGfx);

    const palette = [0xffffff, 0xfef08a, 0xfbcfe8, 0xe9d5ff, 0xbae6fd];
    const moteCount = 34;
    for (let i = 0; i < moteCount; i++) {
      const g = new Graphics();
      const isStar = i % 3 === 0;
      const color = palette[i % palette.length];
      if (isStar) {
        const r = 3.5 + (i % 4) * 1.4;
        g.star(0, 0, 4, r, r * 0.36).fill({ color, alpha: 0.95 });
      } else {
        const r = 2.2 + (i % 5) * 1.1;
        g.circle(0, 0, r).fill({ color, alpha: 0.8 });
      }
      g.blendMode = 'add';
      this.ambientBgLayer.addChild(g);

      this.ambientMotes.push({
        gfx: g,
        xNorm: (i * 0.6180339887) % 1,
        yNorm: ((i * 0.3819660113) + 0.13) % 1,
        speedY: 0.012 + (i % 6) * 0.0045,
        driftAmp: 12 + (i % 5) * 7,
        driftFreq: 0.45 + (i % 4) * 0.22,
        twinkleSpeed: 1.8 + (i % 5) * 0.55,
        phase: i * 1.37,
        baseAlpha: isStar ? 0.68 : 0.42,
      });
    }
  }

  private setupMachineDisplays(): void {
    this.winDisplayGlow.blendMode = 'add';
    this.winDisplayText = new Text({
      text: '5+ DOCES LIGADOS • ATÉ 1024×',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 16,
        fontWeight: '900',
        fill: 0xfef3c7,
        stroke: { color: 0x380830, width: 3.5, join: 'round' },
        dropShadow: {
          color: 0x000000,
          alpha: 0.55,
          blur: 4,
          distance: 2,
        },
        letterSpacing: 0.6,
        align: 'center',
      }),
    });
    this.winDisplayText.anchor.set(0.5);
    this.winDisplayContainer.addChild(
      this.winDisplayBg,
      this.winDisplayGlow,
      this.winDisplayText
    );

    this.fsBannerText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 13,
        fontWeight: '900',
        fill: 0xffffff,
        stroke: { color: 0x4a044e, width: 3.2, join: 'round' },
        letterSpacing: 0.8,
        align: 'center',
      }),
    });
    this.fsBannerText.anchor.set(0.5);
    this.fsBannerContainer.addChild(this.fsBannerBg, this.fsBannerText);
    this.fsBannerContainer.visible = false;
  }

  private updateAmbientLife(dt: number): void {
    this.ambientTime += dt;
    const w = this.stageW;
    const h = this.stageH;

    // Gentle sunlit golden shimmer breathing in the upper Candyland sky
    this.sunShimmerGfx.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 0.85);
    this.sunShimmerGfx
      .circle(w * 0.65, h * 0.14, Math.max(w, h) * (0.20 + pulse * 0.03))
      .fill({ color: 0xfef08a, alpha: 0.055 + pulse * 0.045 });
    this.sunShimmerGfx
      .circle(w * 0.22, h * 0.26, Math.max(w, h) * (0.16 + (1 - pulse) * 0.025))
      .fill({ color: 0xf9a8d4, alpha: 0.045 + (1 - pulse) * 0.035 });

    // Drifting sugar sparkles & twinkling stars across the entire Candyland scene
    for (let i = 0; i < this.ambientMotes.length; i++) {
      const m = this.ambientMotes[i];
      m.yNorm -= m.speedY * dt;
      if (m.yNorm < -0.04) {
        m.yNorm = 1.04;
      }
      const x =
        m.xNorm * w +
        Math.sin(this.ambientTime * m.driftFreq + m.phase) * m.driftAmp;
      const y = m.yNorm * h;
      const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(this.ambientTime * m.twinkleSpeed + m.phase));
      m.gfx.position.set(x, y);
      m.gfx.alpha = m.baseAlpha * tw;
      m.gfx.scale.set(0.75 + tw * 0.45);
      m.gfx.rotation = Math.sin(this.ambientTime * 0.9 + m.phase) * 0.35;
    }

    // Subtle festive glow pulse on Win Display / Final Free Spin banner
    if (this.currentWinAmount > 0) {
      const wg = 0.5 + 0.5 * Math.sin(this.ambientTime * 5.2);
      this.winDisplayGlow.alpha = 0.35 + wg * 0.45;
    }
    if (this.fsBannerActive && this.fsSpinsLeft <= 1) {
      const s = 1 + 0.035 * Math.sin(this.ambientTime * 7.0);
      this.fsBannerContainer.scale.set(s);
    } else if (this.fsBannerContainer.scale.x !== 1) {
      this.fsBannerContainer.scale.set(1);
    }
  }

  private handleResize(): void {
    if (!this.app || !this.spotsLayer || !this.gridRenderer || !this.effectsLayer) return;

    const w = Math.max(320, this.app.renderer.width);
    const h = Math.max(320, this.app.renderer.height);
    this.stageW = w;
    this.stageH = h;
    const isNarrow = w < 640;

    // Cover-fit ultra-vibrant sunlit Candyland background
    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1600;
      const texH = this.bgSprite.texture.height || 900;
      const scale = Math.max(w / texW, h / texH) * 1.02;
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }

    this.drawMoodOverlay(w, h);
    this.effectsLayer.setStageSize(w, h);

    // Fit the Physical 3D Candy Machine Cabinet cleanly on BOTH Desktop and Mobile!
    const cabAspect =
      SUGAR_RUSH_CABINET_METRICS.width / SUGAR_RUSH_CABINET_METRICS.height;
    const padX = w >= 1280 ? 196 : isNarrow ? 4 : 24;
    const padTop = isNarrow ? 4 : 6;
    const padBottom = isNarrow ? 4 : 8;

    const maxCabW = Math.max(280, w - padX * 2);
    const maxCabH = Math.max(300, h - padTop - padBottom);

    let cabH = maxCabH;
    let cabW = cabH * cabAspect;
    if (cabW > maxCabW) {
      cabW = maxCabW;
      cabH = cabW / cabAspect;
    }

    const cabX = Math.round((w - cabW) * 0.5);
    const cabY = Math.round(padTop + (maxCabH - cabH) * 0.5);
    this.cabinetWidth = cabW;

    if (this.cabinetSprite) {
      this.cabinetSprite.position.set(cabX, cabY);
      this.cabinetSprite.width = cabW;
      this.cabinetSprite.height = cabH;
    }

    // Exact normalized center window inside the 3D Candy Machine artwork
    const winM = SUGAR_RUSH_CABINET_METRICS.window;
    const winX = cabX + winM.x * cabW;
    const winY = cabY + winM.y * cabH;
    const winW = winM.w * cabW;
    const winH = winM.h * cabH;

    // Fit the 7x7 grid squarely centered inside the physical golden window cutout
    const innerPad = Math.max(2, Math.round(Math.min(winW, winH) * 0.012));
    const cellSize = Math.floor(
      Math.min(
        (winW - innerPad * 2) / SUGAR_RUSH_GRID_COLS,
        (winH - innerPad * 2) / SUGAR_RUSH_GRID_ROWS
      )
    );
    const boardW = cellSize * SUGAR_RUSH_GRID_COLS;
    const boardH = cellSize * SUGAR_RUSH_GRID_ROWS;
    const boardX = Math.round(winX + (winW - boardW) * 0.5);
    const boardY = Math.round(winY + (winH - boardH) * 0.5);

    this.drawWindowBacking(cabX, cabY, cabW, cabH, winX, winY, winW, winH);
    this.spotsLayer.layout(boardX, boardY, cellSize);
    this.gridRenderer.layout(boardX, boardY, cellSize);

    // Position the Illuminated Win Display right inside the physical base LED bay!
    const bayM = SUGAR_RUSH_CABINET_METRICS.winBay;
    const bayX = cabX + (bayM.x + bayM.w * 0.5) * cabW;
    const bayY = cabY + (bayM.y + bayM.h * 0.5) * cabH;
    this.winBayW = Math.max(110, bayM.w * cabW - 4);
    this.winBayH = Math.max(20, bayM.h * cabH - 4);
    this.winDisplayContainer.position.set(bayX, bayY);
    this.redrawWinDisplay();

    // Position the Decorative Free Spins Ribbon Banner cleanly on the upper rim of the 3D machine
    const bannerY = Math.round(winY - Math.max(4, cabH * 0.014));
    this.fsBannerContainer.position.set(cabX + cabW * 0.5, bannerY);
    this.redrawFsBanner();
  }

  private drawMoodOverlay(w: number, h: number): void {
    this.moodOverlay.clear();
    // Base game stays 100% sunlit, bright, and vivid!
    // Free Spins adds only a delicate magical magenta-violet shimmer.
    if (this.freeSpinMood) {
      this.moodOverlay.rect(0, 0, w, h).fill({ color: 0x7e22ce, alpha: 0.14 });
    }
  }

  private drawWindowBacking(
    cabX: number,
    cabY: number,
    cabW: number,
    cabH: number,
    winX: number,
    winY: number,
    winW: number,
    winH: number
  ): void {
    this.windowBackingGfx.clear();

    // Soft ambient studio shadow grounding the physical 3D machine on Candyland
    this.windowBackingGfx
      .roundRect(
        cabX + cabW * 0.07,
        cabY + cabH * 0.12,
        cabW * 0.86,
        cabH * 0.86,
        28
      )
      .fill({ color: 0x2d092b, alpha: 0.28 });

    // Bright Frosted Cream-Pink Translucent Glass Playfield tucked seamlessly behind the physical 3D bezel
    const bleed = 6;
    this.windowBackingGfx
      .roundRect(
        winX - bleed,
        winY - bleed,
        winW + bleed * 2,
        winH + bleed * 2,
        12
      )
      .fill({ color: 0xfff5fa, alpha: 0.90 });

    // Gentle top recessed glass shadow inside the physical candy machine window
    this.windowBackingGfx
      .roundRect(winX, winY, winW, Math.max(8, winH * 0.03), 6)
      .fill({ color: 0xc084a8, alpha: 0.18 });
  }

  private redrawWinDisplay(): void {
    if (!this.winDisplayText) return;
    const bw = this.winBayW;
    const bh = this.winBayH;
    const hasWin = this.currentWinAmount > 0;

    this.winDisplayBg.clear();
    this.winDisplayGlow.clear();

    // Glossy recessed candy-machine LED screen backing
    this.winDisplayBg
      .roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(8, bh * 0.28))
      .fill({ color: hasWin ? 0x3b0734 : 0x1e0722, alpha: 0.94 })
      .stroke({
        color: hasWin ? 0xfde047 : 0xe5b84b,
        width: hasWin ? 2 : 1,
        alpha: hasWin ? 0.95 : 0.45,
      });

    // Upper glass specular reflection streak on LED screen
    this.winDisplayBg
      .roundRect(-bw / 2 + 3, -bh / 2 + 2, bw - 6, bh * 0.34, 4)
      .fill({ color: 0xffffff, alpha: hasWin ? 0.16 : 0.08 });

    if (hasWin) {
      this.winDisplayGlow
        .roundRect(-bw / 2 - 3, -bh / 2 - 3, bw + 6, bh + 6, Math.min(10, bh * 0.32))
        .fill({ color: 0xfbbf24, alpha: 0.22 });
      const multSuffix =
        this.currentPeakMult >= 2 ? `  ×${this.currentPeakMult}` : '';
      this.winDisplayText.text = `${this.currentWinPrefix} ${formatCoins(this.currentWinAmount)}${multSuffix}`;
      const targetFont = Math.max(11, Math.min(22, Math.round(bh * 0.56)));
      this.winDisplayText.style.fontSize = targetFont;
      this.winDisplayText.style.fill = 0xfef08a;
      this.winDisplayText.style.stroke = { color: 0x450a3c, width: 4, join: 'round' };
    } else {
      this.winDisplayText.text = this.freeSpinMood
        ? this.fsBannerMode === 'super_free_spin'
          ? 'SUPER BÓNUS • 49 CÉLULAS ATIVAS'
          : 'CÉLULAS FIXAS ATÉ 1024×'
        : '5+ DOCES LIGADOS • ATÉ 1024×';
      const idleFont = Math.max(8.5, Math.min(13, Math.round(bh * 0.36)));
      this.winDisplayText.style.fontSize = idleFont;
      this.winDisplayText.style.fill = 0xfce7f3;
      this.winDisplayText.style.stroke = { color: 0x2a0624, width: 2.2, join: 'round' };
    }

    // Clamp text width gracefully inside the physical LED bay on every screen size
    this.winDisplayText.scale.set(1);
    const maxTextW = bw - 14;
    if (this.winDisplayText.width > maxTextW && this.winDisplayText.width > 0) {
      const s = maxTextW / this.winDisplayText.width;
      this.winDisplayText.scale.set(s);
    }
  }

  private redrawFsBanner(): void {
    if (!this.fsBannerText) return;
    this.fsBannerContainer.visible = this.fsBannerActive;
    if (!this.fsBannerActive) return;

    const isLast = this.fsSpinsLeft <= 1;
    const isSuper = this.fsBannerMode === 'super_free_spin';
    const label = isLast
      ? '★ ÚLTIMA RODADA GRÁTIS! ★'
      : isSuper
        ? `★ SUPER RODADAS GRÁTIS: ${this.fsSpinsLeft}/${this.fsTotalSpins} ★`
        : `★ RODADAS GRÁTIS: ${this.fsSpinsLeft}/${this.fsTotalSpins} ★`;

    const bw = Math.min(this.cabinetWidth * 0.68, 320);
    const bh = Math.max(22, Math.min(30, Math.round(this.cabinetWidth * 0.055)));

    this.fsBannerBg.clear();
    // Outer soft golden halo
    this.fsBannerBg
      .roundRect(-bw / 2 - 3, -bh / 2 - 2, bw + 6, bh + 4, bh * 0.5)
      .fill({ color: isLast ? 0xfde047 : 0xf472b6, alpha: 0.32 });
    // Glossy candy-ribbon badge body
    this.fsBannerBg
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh * 0.5)
      .fill({ color: isLast ? 0xb45309 : isSuper ? 0x9d174d : 0x7e22ce, alpha: 0.96 })
      .stroke({ color: 0xfde047, width: 2.2, alpha: 0.98 });
    // Top ribbon gloss sheen
    this.fsBannerBg
      .roundRect(-bw / 2 + 8, -bh / 2 + 2, bw - 16, bh * 0.35, bh * 0.25)
      .fill({ color: 0xffffff, alpha: 0.24 });

    this.fsBannerText.text = label;
    this.fsBannerText.style.fontSize = Math.max(10, Math.min(13.5, Math.round(bh * 0.48)));
    this.fsBannerText.style.fill = isLast ? 0xfef08a : 0xffffff;
    this.fsBannerText.scale.set(1);
    const maxW = bw - 20;
    if (this.fsBannerText.width > maxW && this.fsBannerText.width > 0) {
      this.fsBannerText.scale.set(maxW / this.fsBannerText.width);
    }
  }

  /**
   * Updates the illuminated win display built into the base of the 3D Candy Machine
   * with an energetic GSAP pop-up bounce on every winning cascade!
   */
  public setMachineWin(
    amount: number,
    peakMult = 0,
    animatePop = true,
    prefixLabel = 'GANHO'
  ): void {
    this.currentWinAmount = amount;
    this.currentPeakMult = peakMult;
    this.currentWinPrefix = prefixLabel;
    this.redrawWinDisplay();

    if (animatePop && amount > 0) {
      gsap.killTweensOf(this.winDisplayContainer.scale);
      this.winDisplayContainer.scale.set(1.22);
      gsap.to(this.winDisplayContainer.scale, {
        x: 1,
        y: 1,
        duration: 0.36,
        ease: 'back.out(2.6)',
      });
    }
  }

  /**
   * Controls the decorative Free Spins banner integrated onto the 3D machine.
   */
  public setFreeSpinBanner(
    active: boolean,
    mode: 'free_spin' | 'super_free_spin' = 'free_spin',
    spinsLeft = 0,
    totalSpins = 0
  ): void {
    const justAppeared = active && !this.fsBannerActive;
    this.fsBannerActive = active;
    this.fsBannerMode = mode;
    this.fsSpinsLeft = spinsLeft;
    this.fsTotalSpins = totalSpins;
    this.redrawFsBanner();
    this.redrawWinDisplay();

    if (justAppeared) {
      gsap.fromTo(
        this.fsBannerContainer.scale,
        { x: 0.65, y: 0.65 },
        { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.2)' }
      );
    }
  }

  public setFreeSpinMode(active: boolean): void {
    this.freeSpinMood = active;
    if (!active) {
      this.fsBannerActive = false;
    }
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
    gsap.killTweensOf(this.rootContainer.position);
    gsap.killTweensOf(this.winDisplayContainer.scale);
    gsap.killTweensOf(this.fsBannerContainer.scale);
    if (this.app && this.ambientTickFn) {
      this.app.ticker.remove(this.ambientTickFn);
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
