import { stopStageTweens } from '../../../core/challenges/stopStageTweens';
import gsap from 'gsap';
import {
  Application,
  Assets,
  Container,
  Graphics,
  FillGradient,
  Sprite,
  Text,
  TextStyle,
  type Texture,
  type Ticker,
} from 'pixi.js';
import { formatCompactCoins } from '../../../core/types/game';
import {
  SUGAR_RUSH_BG_URL,
  SUGAR_RUSH_CABINET_METRICS,
  SUGAR_RUSH_CABINET_URL,
  SUGAR_RUSH_DESKTOP_CABINET_METRICS,
  SUGAR_RUSH_DESKTOP_CABINET_URL,
  SUGAR_RUSH_FS_BG_URL,
  SUGAR_RUSH_MOBILE_CANOPY_URL,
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

interface DriftingCloud {
  gfx: Graphics;
  xNorm: number;
  yNorm: number;
  speedX: number;
  scale: number;
  baseAlpha: number;
}

/**
 * PixiJS v8 WebGL Stage for Super Rush (7x7 Cluster Pays).
 * Renders full-bleed behind translucent glassmorphic casino controls:
 *  - Desktop (>= 640px): Full Physical 3D Candy Machine Cabinet (`sugar-machine-cabinet-desktop.webp`)
 *  - Mobile (< 640px): Ultra-slim 10px 3D pearl-white & candy-pink bezel (~94% screen width for huge 7x7 symbols)
 *    + compact sliced 3D dripping icing canopy + integrated mechanical base Win Display
 *  - Living Candyland Background: smooth crossfade between Base pastel Candy World and magical twilight Free Spins world
 */
export class PixiStage {
  private readonly hostEl: HTMLElement;
  private app: Application | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private rootContainer = new Container();
  private bgSprite: Sprite | null = null;
  private bgFsSprite: Sprite | null = null;
  private bgBaseScale = 1;
  private bgFsBaseScale = 1;
  private ambientBgLayer = new Container();
  private sunRaysGfx = new Graphics();
  private ambientClouds: DriftingCloud[] = [];
  private ambientMotes: AmbientMote[] = [];
  private moodOverlay = new Graphics();

  private windowBackingGfx = new Graphics();
  private cabinetSprite: Sprite | null = null;
  private desktopCabinetSprite: Sprite | null = null;
  private mobileFrameGfx = new Graphics();
  private mobileCanopySprite: Sprite | null = null;

  // Integrated Machine Base Win Display
  private winDisplayContainer = new Container();
  private winDisplayBg = new Graphics();
  private winDisplayGlow = new Graphics();
  private winDisplayText: Text | null = null;
  private currentWinAmount = 0;
  private currentPeakMult = 0;
  private currentWinPrefix = 'GANHO';

  // Integrated Decorative Free Spins Ribbon Banner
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
  private safeTopInset = 52;
  private safeBottomInset = 92;
  private safeLeftInset = 0;
  private safeRightInset = 0;
  private winBayW = 240;
  private winBayH = 38;
  private cabinetWidth = 600;
  private destroyed = false;
  private ambientTickFn: ((t: Ticker) => void) | null = null;

  private readonly glass = new FillGradient({
    type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
    colorStops: [{ offset: 0, color: 0x86dbff }, { offset: 0.55, color: 0xcddcff }, { offset: 1, color: 0xffbade }],
  });
  private readonly plaque = new Graphics();
  private readonly title = new Text({ style: {
    fontFamily: 'Arial Black, Arial, sans-serif', fontSize: 60, fontWeight: '900',
    fill: 0xe83279, stroke: { color: 0xffffff, width: 5, join: 'round' },
    dropShadow: { color: 0x972053, distance: 4, angle: Math.PI / 2, blur: 1 },
  } });

  constructor(hostEl: HTMLElement, title: string) {
    this.title.text = title;
    this.title.anchor.set(0.5);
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

    // Load Base + Free Spins Candyland backgrounds + Desktop 3D Cabinet + Compact Cabinet + Mobile Canopy in parallel
    const [bgTex, bgFsTex, cabTex, desktopCabTex, mobileCanopyTex] = await Promise.all([
      Assets.load<Texture>(SUGAR_RUSH_BG_URL),
      Assets.load<Texture>(SUGAR_RUSH_FS_BG_URL),
      Assets.load<Texture>(SUGAR_RUSH_CABINET_URL),
      Assets.load<Texture>(SUGAR_RUSH_DESKTOP_CABINET_URL),
      Assets.load<Texture>(SUGAR_RUSH_MOBILE_CANOPY_URL),
    ]);
    if (this.destroyed) return;

    this.bgSprite = new Sprite(bgTex);
    this.bgSprite.anchor.set(0.5);

    this.bgFsSprite = new Sprite(bgFsTex);
    this.bgFsSprite.anchor.set(0.5);
    this.bgFsSprite.alpha = this.freeSpinMood ? 1 : 0;

    this.cabinetSprite = new Sprite(cabTex);
    this.cabinetSprite.anchor.set(0, 0);

    this.desktopCabinetSprite = new Sprite(desktopCabTex);
    this.desktopCabinetSprite.anchor.set(0, 0);
    this.desktopCabinetSprite.visible = false;

    this.mobileCanopySprite = new Sprite(mobileCanopyTex);
    this.mobileCanopySprite.anchor.set(0.5, 1);

    this.setupAmbientCandyland();
    this.setupMachineDisplays();

    this.spotsLayer = new MultiplierSpotsLayer(app.ticker);
    this.effectsLayer = new EffectsLayer(app.ticker);
    this.gridRenderer = new GridRenderer(this.spotsLayer, this.effectsLayer, app.ticker);
    await this.gridRenderer.loadAssets();
    if (this.destroyed) return;

    this.rootContainer.addChild(
      this.bgSprite,
      this.bgFsSprite,
      this.ambientBgLayer,
      this.moodOverlay,
      this.windowBackingGfx,
      this.mobileFrameGfx,
      this.spotsLayer.container,
      this.gridRenderer.container,
      this.spotsLayer.overlayContainer,
      this.cabinetSprite,
      this.desktopCabinetSprite,
      this.mobileCanopySprite,
      this.plaque,
      this.title,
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

  /**
   * Called by SugarRushView whenever header, bottom HUD, or Mobile Landscape right-dock dimensions change.
   */
  public setSafeInsets(
    topPx: number,
    bottomPx: number,
    leftPx = 0,
    rightPx = 0
  ): void {
    const nextTop = Math.max(0, Math.round(topPx));
    const nextBottom = Math.max(0, Math.round(bottomPx));
    const nextLeft = Math.max(0, Math.round(leftPx));
    const nextRight = Math.max(0, Math.round(rightPx));
    if (
      nextTop === this.safeTopInset &&
      nextBottom === this.safeBottomInset &&
      nextLeft === this.safeLeftInset &&
      nextRight === this.safeRightInset
    ) {
      return;
    }
    this.safeTopInset = nextTop;
    this.safeBottomInset = nextBottom;
    this.safeLeftInset = nextLeft;
    this.safeRightInset = nextRight;
    this.handleResize();
  }

  private setupAmbientCandyland(): void {
    // 1. Soft sunlit rotating god-rays behind the clouds
    this.sunRaysGfx.blendMode = 'add';
    const rayCount = 8;
    for (let i = 0; i < rayCount; i++) {
      const a0 = (Math.PI * 2 * i) / rayCount;
      const a1 = a0 + 0.16;
      const len = 760;
      this.sunRaysGfx
        .moveTo(0, 0)
        .lineTo(Math.cos(a0) * len, Math.sin(a0) * len)
        .lineTo(Math.cos(a1) * len, Math.sin(a1) * len)
        .closePath()
        .fill({ color: 0xfef08a, alpha: 0.055 });
    }
    this.ambientBgLayer.addChild(this.sunRaysGfx);

    // 2. Fluffy drifting pastel cotton-candy clouds in the upper sky
    const cloudSpecs = [
      { x: 0.12, y: 0.11, speed: 0.009, scale: 1.05, alpha: 0.28 },
      { x: 0.44, y: 0.08, speed: 0.006, scale: 0.82, alpha: 0.22 },
      { x: 0.78, y: 0.14, speed: 0.011, scale: 1.18, alpha: 0.25 },
      { x: 0.28, y: 0.20, speed: 0.0075, scale: 0.9, alpha: 0.18 },
      { x: 0.88, y: 0.22, speed: 0.0085, scale: 0.76, alpha: 0.20 },
    ];
    for (const cs of cloudSpecs) {
      const cg = new Graphics();
      cg.circle(-34, 6, 22).fill({ color: 0xffe4f3, alpha: 0.9 });
      cg.circle(-10, -4, 30).fill({ color: 0xfff5fa, alpha: 0.95 });
      cg.circle(20, 0, 26).fill({ color: 0xffebf6, alpha: 0.92 });
      cg.circle(42, 8, 18).fill({ color: 0xfbcfe8, alpha: 0.85 });
      cg.roundRect(-48, 8, 100, 18, 9).fill({ color: 0xfff0f7, alpha: 0.88 });
      cg.scale.set(cs.scale);
      cg.alpha = cs.alpha;
      this.ambientBgLayer.addChild(cg);
      this.ambientClouds.push({
        gfx: cg,
        xNorm: cs.x,
        yNorm: cs.y,
        speedX: cs.speed,
        scale: cs.scale,
        baseAlpha: cs.alpha,
      });
    }

    // 3. Drifting sugar sparkles & tiny pastel candy glints across the ENTIRE viewport
    const palette = [0xffffff, 0xfef08a, 0xfbcfe8, 0xe9d5ff, 0xbae6fd];
    const moteCount = 38;
    for (let i = 0; i < moteCount; i++) {
      const g = new Graphics();
      const isStar = i % 3 === 0;
      const color = palette[i % palette.length];
      if (isStar) {
        const r = 3.6 + (i % 4) * 1.4;
        g.star(0, 0, 4, r, r * 0.36).fill({ color, alpha: 0.95 });
      } else {
        const r = 2.4 + (i % 5) * 1.1;
        g.circle(0, 0, r).fill({ color, alpha: 0.82 });
      }
      g.blendMode = 'add';
      this.ambientBgLayer.addChild(g);

      this.ambientMotes.push({
        gfx: g,
        xNorm: (i * 0.6180339887) % 1,
        yNorm: ((i * 0.3819660113) + 0.13) % 1,
        speedY: 0.014 + (i % 6) * 0.005,
        driftAmp: 14 + (i % 5) * 7,
        driftFreq: 0.5 + (i % 4) * 0.22,
        twinkleSpeed: 2.0 + (i % 5) * 0.55,
        phase: i * 1.37,
        baseAlpha: isStar ? 0.72 : 0.46,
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

  // The original canopy has lettering baked into it. Keep the icing and use the live lobby title.
  private fitTitle(x: number, y: number, w: number, h: number): void {
    this.plaque.clear().roundRect(x - w / 2, y - h / 2, w, h, h * 0.41)
      .fill(0xfff3da).stroke({ color: 0xe29a79, width: 2 })
      .roundRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4, h * 0.38)
      .stroke({ color: 0xffffff, width: 2 });
    this.title.position.set(x, y - h * 0.035);
    this.title.scale.set(1);
    this.title.scale.set(Math.min(w * 0.91 / this.title.width, h * 0.93 / this.title.height));
  }

  private updateAmbientLife(dt: number): void {
    this.ambientTime += dt;
    const w = this.stageW;
    const h = this.stageH;

    // 1. Subtle slow living breeze on both Base & Free Spins Candyland backgrounds
    const breathe = 1.0 + 0.015 * Math.sin(this.ambientTime * 0.35);
    // Bias portrait framing towards the lollipop hill instead of cropping both sides.
    const overflow = (this.bgSprite?.width ?? w) - w;
    const bgX = w * 0.5 + (w < h ? overflow * 0.38 : 0) + Math.sin(this.ambientTime * 0.22) * 8;
    const bgY = h * 0.5 + Math.cos(this.ambientTime * 0.18) * 4;
    if (this.bgSprite) {
      this.bgSprite.scale.set(this.bgBaseScale * breathe);
      this.bgSprite.position.set(bgX, bgY);
    }
    if (this.bgFsSprite) {
      this.bgFsSprite.scale.set(this.bgFsBaseScale * breathe);
      this.bgFsSprite.position.set(bgX, bgY);
    }

    // 2. Slow rotating golden sunbeams radiating from upper-right sky (subtle in twilight FS)
    this.sunRaysGfx.position.set(w * 0.72, this.safeTopInset + h * 0.08);
    this.sunRaysGfx.rotation = this.ambientTime * 0.045;
    const rayMoodMul = this.freeSpinMood ? 0.35 : 1.0;
    this.sunRaysGfx.alpha = (0.72 + 0.24 * Math.sin(this.ambientTime * 0.9)) * rayMoodMul;

    // 3. Gently drifting pastel cotton-candy clouds
    for (let i = 0; i < this.ambientClouds.length; i++) {
      const c = this.ambientClouds[i];
      c.xNorm += c.speedX * dt;
      if (c.xNorm > 1.15) c.xNorm = -0.15;
      c.gfx.position.set(
        c.xNorm * w,
        this.safeTopInset + c.yNorm * (h - this.safeTopInset) + Math.sin(this.ambientTime * 0.6 + i) * 3.5
      );
      c.gfx.alpha = c.baseAlpha * (this.freeSpinMood ? 0.52 : 1.0);
    }

    // 4. Twinkling rising sugar sparkles across the entire full-screen stage (brighter in Free Spins!)
    const moteBoost = this.freeSpinMood ? 1.32 : 1.0;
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
      m.gfx.alpha = Math.min(1, m.baseAlpha * tw * moteBoost);
      m.gfx.scale.set(0.75 + tw * 0.45);
      m.gfx.rotation = Math.sin(this.ambientTime * 0.9 + m.phase) * 0.35;
    }

    // 5. Festive glow pulse on illuminated Win Display & Final Free Spin banner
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

    const w = Math.max(320, this.app.screen.width);
    const h = Math.max(260, this.app.screen.height);
    this.stageW = w;
    this.stageH = h;
    const isMobilePortrait = w < 640 && h >= w;
    const isMobileLandscape = w > h && h <= 520;

    // Cover-fit both Base & Free Spins Candyland scenarios across the ENTIRE full-screen viewport
    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1600;
      const texH = this.bgSprite.texture.height || 900;
      this.bgBaseScale = Math.max(w / texW, h / texH) * 1.04;
      this.bgSprite.scale.set(this.bgBaseScale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }
    if (this.bgFsSprite) {
      const texW = this.bgFsSprite.texture.width || 1600;
      const texH = this.bgFsSprite.texture.height || 900;
      this.bgFsBaseScale = Math.max(w / texW, h / texH) * 1.04;
      this.bgFsSprite.scale.set(this.bgFsBaseScale);
      this.bgFsSprite.position.set(w * 0.5, h * 0.5);
    }

    this.drawMoodOverlay(w, h);
    this.effectsLayer.setStageSize(w, h);

    // Clear playable zone strictly inside safe HUD insets (top/bottom in portrait/desktop, left/right in mobile landscape)
    const playLeft = this.safeLeftInset;
    const playW = Math.max(240, w - this.safeLeftInset - this.safeRightInset);
    const playTop = this.safeTopInset;
    const playBottom = Math.max(playTop + 220, h - this.safeBottomInset);
    const playH = playBottom - playTop;

    if (isMobilePortrait) {
      this.layoutMobileEdgeToEdge(w, playTop, playH);
    } else {
      this.layoutDesktopCabinet(playLeft, playW, playTop, playH, isMobileLandscape);
    }
  }

  /**
   * MOBILE EDGE-TO-EDGE LAYOUT (< 640px portrait):
   * Ultra-slim 10px sculpted 3D pearl-white & candy-pink side bezel (~94% screen width for huge 7x7 candies)
   * + compact sliced 3D dripping icing canopy on top
   * + translucent pastel glass cell backing + integrated mechanical base Win Display.
   */
  private layoutMobileEdgeToEdge(w: number, playTop: number, playH: number): void {
    if (!this.spotsLayer || !this.gridRenderer) return;

    if (this.cabinetSprite) this.cabinetSprite.visible = false;
    if (this.desktopCabinetSprite) this.desktopCabinetSprite.visible = false;
    this.mobileFrameGfx.visible = true;
    if (this.mobileCanopySprite) this.mobileCanopySprite.visible = true;

    const sideBezel = 10; // slim 10px 3D side bezel (total ~12px each side => ~94% screen width for 7x7!)
    const outerSideGap = 2;
    const maxBoardW = Math.max(252, w - (sideBezel + outerSideGap) * 2);

    // Compact top canopy (~52–60px) and compact base display (~34px) so maximum height goes to the 7x7 grid
    const canopyTargetH = Math.min(60, Math.max(46, Math.round(playH * 0.11)));
    const baseBarH = 34;
    const verticalChrome = canopyTargetH + baseBarH + 22;
    const maxBoardH = Math.max(252, playH - verticalChrome);

    const cellSize = Math.floor(
      Math.min(maxBoardW / SUGAR_RUSH_GRID_COLS, maxBoardH / SUGAR_RUSH_GRID_ROWS)
    );
    const boardW = cellSize * SUGAR_RUSH_GRID_COLS;
    const boardH = cellSize * SUGAR_RUSH_GRID_ROWS;

    const totalMachineH = canopyTargetH + 6 + boardH + 8 + baseBarH;
    const topStartY = Math.round(playTop + Math.max(2, (playH - totalMachineH) * 0.5));
    const boardX = Math.round((w - boardW) * 0.5);
    const boardY = topStartY + canopyTargetH + 4;
    const frameX = boardX - sideBezel;
    const frameW = boardW + sideBezel * 2;
    this.cabinetWidth = frameW;

    // 1. Translucent candy glass
    this.windowBackingGfx.clear();
    this.windowBackingGfx
      .roundRect(frameX - 3, boardY - 8, frameW + 6, boardH + baseBarH + 22, 18)
      .fill({ color: 0xffefff, alpha: 0.27 });
    this.windowBackingGfx
      .roundRect(boardX - 3, boardY - 3, boardW + 6, boardH + 6, 10)
      .fill({ fill: this.glass, alpha: 0.86 });
    this.windowBackingGfx
      .roundRect(boardX, boardY, boardW, 10, 5)
      .fill({ color: 0xf9a8d4, alpha: 0.10 });

    // 2. Slim 3D sculpted pearl-white, candy-pink & rose-gold mobile machine frame + mechanical base
    this.mobileFrameGfx.clear();
    const totalBoxY = boardY - 9;

    // Top glossy pink-white rim bar
    this.mobileFrameGfx
      .roundRect(frameX, totalBoxY, frameW, 10, 6)
      .fill({ color: 0xf472b6 })
      .stroke({ color: 0xe8b496, width: 1.8 });
    // Left slim 3D pearl-white/pink pillar
    this.mobileFrameGfx
      .roundRect(frameX, totalBoxY + 4, sideBezel, boardH + 10, 5)
      .fill({ color: 0xfdf2f8 })
      .stroke({ color: 0xd99b84, width: 1.6 });
    this.mobileFrameGfx
      .roundRect(frameX + 2.5, totalBoxY + 8, 3.2, boardH + 2, 1.6)
      .fill({ color: 0xf472b6, alpha: 0.65 });
    // Right slim 3D pearl-white/pink pillar
    this.mobileFrameGfx
      .roundRect(boardX + boardW, totalBoxY + 4, sideBezel, boardH + 10, 5)
      .fill({ color: 0xfdf2f8 })
      .stroke({ color: 0xd99b84, width: 1.6 });
    this.mobileFrameGfx
      .roundRect(boardX + boardW + sideBezel - 5.7, totalBoxY + 8, 3.2, boardH + 2, 1.6)
      .fill({ color: 0xf472b6, alpha: 0.65 });
    // Inner rose-gold window bezel around 7x7 grid
    this.mobileFrameGfx
      .roundRect(boardX - 2, boardY - 2, boardW + 4, boardH + 4, 9)
      .stroke({ color: 0xe8b496, width: 2.3 });
    // Compact sculpted pearl-white & candy-pink mechanical base directly beneath the 7x7 grid
    const baseY = boardY + boardH + 3;
    this.mobileFrameGfx
      .roundRect(frameX - 1, baseY, frameW + 2, baseBarH + 8, 12)
      .fill({ color: 0xfdf2f8 })
      .stroke({ color: 0xd99b84, width: 2.0 });
    // Candy-pink decorative side accents on mobile base
    this.mobileFrameGfx
      .roundRect(frameX + 3, baseY + (baseBarH + 8) * 0.5 - 3, frameW - 6, 6, 3)
      .fill({ color: 0xf472b6, alpha: 0.45 });
    // Glossy top lip shimmer
    this.mobileFrameGfx
      .roundRect(frameX + 6, baseY + 2, frameW - 12, 3.2, 2)
      .fill({ color: 0xffffff, alpha: 0.8 });
    // Decorative rose-gold rivets on mobile base corners
    this.mobileFrameGfx
      .circle(frameX + 11, baseY + (baseBarH + 8) * 0.5, 3.2)
      .fill({ color: 0xf472b6 })
      .stroke({ color: 0xd99b84, width: 1.2 });
    this.mobileFrameGfx
      .circle(frameX + frameW - 11, baseY + (baseBarH + 8) * 0.5, 3.2)
      .fill({ color: 0xf472b6 })
      .stroke({ color: 0xd99b84, width: 1.2 });

    // 3. Compact 3D Dripping Icing Canopy perched cleanly on top
    if (this.mobileCanopySprite) {
      const texW = this.mobileCanopySprite.texture.width || 840;
      const texH = this.mobileCanopySprite.texture.height || 172;
      const scale = Math.min((frameW * 0.84) / texW, (canopyTargetH * 1.08) / texH);
      this.mobileCanopySprite.scale.set(scale);
      this.mobileCanopySprite.position.set(w * 0.5, boardY + 1);
      this.fitTitle(w / 2, boardY - texH * scale * 0.44, texW * scale * 0.74, texH * scale * 0.65);
    }

    // 4. Layout 7x7 spots & symbols inside the wide mobile window
    this.spotsLayer.layout(boardX, boardY, cellSize);
    this.gridRenderer.layout(boardX, boardY, cellSize);

    // 5. Position Illuminated Win Display inside the compact mobile mechanical base
    this.winBayW = Math.min(frameW - 40, Math.max(180, frameW * 0.78));
    this.winBayH = baseBarH - 2;
    this.winDisplayContainer.position.set(w * 0.5, baseY + (baseBarH + 8) * 0.5);
    this.redrawWinDisplay();

    // 6. Decorative Free Spins Ribbon Banner tucked neatly along top bezel rim
    // Keep the first row clear. On short screens the ribbon occupies the title plaque.
    this.fsBannerContainer.position.set(w / 2, topStartY - playTop >= 34 ? topStartY - 18 : this.title.y);
    this.redrawFsBanner();
  }

  /**
   * DESKTOP & MOBILE LANDSCAPE FULL PHYSICAL 3D CABINET LAYOUT:
   *  - Desktop (!isMobileLandscape): Wide-window 3D Candy Dispenser (`sugar-machine-cabinet-desktop.webp`)
   *    filling ~86–88% of usable vertical height between top & bottom HUD bars with a huge, razor-sharp 7x7 grid
   *    and guaranteed clearance from the left side Bonus Buy panel.
   *  - Mobile Landscape: choose the larger window when the dock leaves enough room.
   */
  private layoutDesktopCabinet(
    playLeft: number,
    playW: number,
    playTop: number,
    playH: number,
    isMobileLandscape: boolean
  ): void {
    if (!this.spotsLayer || !this.gridRenderer) return;

    this.mobileFrameGfx.visible = false;
    if (this.mobileCanopySprite) this.mobileCanopySprite.visible = false;

    const useWideDesktop = (!isMobileLandscape || playW >= playH) && Boolean(this.desktopCabinetSprite);
    const activeSprite = useWideDesktop ? this.desktopCabinetSprite : this.cabinetSprite;
    const metrics = useWideDesktop
      ? SUGAR_RUSH_DESKTOP_CABINET_METRICS
      : SUGAR_RUSH_CABINET_METRICS;

    if (this.cabinetSprite) this.cabinetSprite.visible = !useWideDesktop;
    if (this.desktopCabinetSprite) this.desktopCabinetSprite.visible = useWideDesktop;

    const cabAspect = metrics.width / metrics.height;

    let cabH: number;
    let cabW: number;
    let cabX: number;
    let cabY: number;

    if (useWideDesktop && !isMobileLandscape) {
      // Desktop: target ~87% of usable vertical height (comfortably within 82%–88%), matching 5 Lions & Le Bandit!
      const sideMargin = 16;
      const maxCabW = Math.max(260, playW - sideMargin * 2);
      const targetCabH = Math.max(240, Math.round(playH * 0.875));

      cabH = targetCabH;
      cabW = cabH * cabAspect;
      if (cabW > maxCabW) {
        cabW = maxCabW;
        cabH = cabW / cabAspect;
      }

      // Prefer visual viewport centering when clear of the left side panel; shift gently right only if needed
      const idealCenterX = this.stageW * 0.5 - cabW * 0.5;
      const minLeftX = playLeft + sideMargin;
      const maxRightX = playLeft + playW - cabW - sideMargin;
      cabX = Math.round(Math.max(minLeftX, Math.min(maxRightX, idealCenterX)));
      cabY = Math.round(playTop + (playH - cabH) * 0.5);
    } else {
      // Mobile landscape uses the full height between safe insets
      const padX = 8;
      const padTop = 4;
      const padBottom = 4;
      const maxCabW = Math.max(240, playW - padX * 2);
      const maxCabH = Math.max(220, playH - padTop - padBottom);

      cabH = maxCabH;
      cabW = cabH * cabAspect;
      if (cabW > maxCabW) {
        cabW = maxCabW;
        cabH = cabW / cabAspect;
      }

      cabX = Math.round(playLeft + (playW - cabW) * 0.5);
      cabY = Math.round(playTop + padTop + (maxCabH - cabH) * 0.5);
    }

    this.cabinetWidth = cabW;

    if (activeSprite) {
      activeSprite.position.set(cabX, cabY);
      activeSprite.width = cabW;
      activeSprite.height = cabH;
    }

    this.fitTitle(cabX + cabW / 2, cabY + cabH * (useWideDesktop ? 0.116 : 0.115),
      cabW * (useWideDesktop ? 0.62 : 0.59), cabH * (useWideDesktop ? 0.119 : 0.177));

    const winM = metrics.window;
    const winX = cabX + winM.x * cabW;
    const winY = cabY + winM.y * cabH;
    const winW = winM.w * cabW;
    const winH = winM.h * cabH;

    const innerPad = Math.max(2, Math.round(Math.min(winW, winH) * 0.01));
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

    this.drawDesktopWindowBacking(cabX, cabY, cabW, cabH, winX, winY, winW, winH);
    this.spotsLayer.layout(boardX, boardY, cellSize);
    this.gridRenderer.layout(boardX, boardY, cellSize);

    const bayM = metrics.winBay;
    const bayX = cabX + (bayM.x + bayM.w * 0.5) * cabW;
    const bayY = cabY + (bayM.y + bayM.h * 0.5) * cabH;
    this.winBayW = Math.max(110, bayM.w * cabW - 4);
    this.winBayH = Math.max(18, bayM.h * cabH - 4);
    this.winDisplayContainer.position.set(bayX, bayY);
    this.redrawWinDisplay();

    const bannerY = Math.round(winY - Math.max(4, cabH * 0.014));
    this.fsBannerContainer.position.set(cabX + cabW * 0.5, bannerY);
    this.redrawFsBanner();
  }

  private drawMoodOverlay(w: number, h: number): void {
    this.moodOverlay.clear();
    if (this.freeSpinMood) {
      // Subtle magical lilac glow vignette to unify the twilight Free Spins world
      this.moodOverlay.rect(0, 0, w, h).fill({ color: 0x581c87, alpha: 0.08 });
    }
  }

  private drawDesktopWindowBacking(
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

    const shadowTop = Math.max(cabY + cabH * 0.14, winY - 12);
    const shadowBottom = cabY + cabH * 0.96;
    this.windowBackingGfx
      .roundRect(
        cabX + cabW * 0.09,
        shadowTop,
        cabW * 0.82,
        Math.max(40, shadowBottom - shadowTop),
        22
      )
      .fill({ color: 0xffefff, alpha: 0.27 });

    // Translucent candy glass
    const bleed = 7;
    this.windowBackingGfx
      .roundRect(
        winX - bleed,
        winY - bleed,
        winW + bleed * 2,
        winH + bleed * 2,
        14
      )
      .fill({ fill: this.glass, alpha: 0.86 });

    // Soft glossy glass top specular reflection inside window
    this.windowBackingGfx
      .roundRect(winX, winY, winW, Math.max(10, winH * 0.045), 8)
      .fill({ color: 0xf9a8d4, alpha: 0.11 });
  }

  private redrawWinDisplay(): void {
    if (!this.winDisplayText) return;
    const bw = this.winBayW;
    const bh = this.winBayH;
    const hasWin = this.currentWinAmount > 0;

    this.winDisplayBg.clear();
    this.winDisplayGlow.clear();

    this.winDisplayBg
      .roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(8, bh * 0.28))
      .fill({ color: hasWin ? 0x3b0734 : 0x1e0722, alpha: 0.94 })
      .stroke({
        color: hasWin ? 0xfde047 : 0xe5b84b,
        width: hasWin ? 2 : 1.1,
        alpha: hasWin ? 0.95 : 0.55,
      });

    this.winDisplayBg
      .roundRect(-bw / 2 + 3, -bh / 2 + 2, bw - 6, bh * 0.34, 4)
      .fill({ color: 0xffffff, alpha: hasWin ? 0.16 : 0.08 });

    if (hasWin) {
      this.winDisplayGlow
        .roundRect(-bw / 2 - 3, -bh / 2 - 3, bw + 6, bh + 6, Math.min(10, bh * 0.32))
        .fill({ color: 0xfbbf24, alpha: 0.22 });
      const multSuffix =
        this.currentPeakMult >= 2 ? `  ×${this.currentPeakMult}` : '';
      this.winDisplayText.text = `${this.currentWinPrefix} ${formatCompactCoins(this.currentWinAmount)}${multSuffix}`;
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
      const idleFont = Math.max(9.5, Math.min(13, Math.round(bh * 0.38)));
      this.winDisplayText.style.fontSize = idleFont;
      this.winDisplayText.style.fill = 0xfce7f3;
      this.winDisplayText.style.stroke = { color: 0x2a0624, width: 2.2, join: 'round' };
    }

    this.winDisplayText.scale.set(1);
    const maxTextW = bw - 14;
    if (this.winDisplayText.width > maxTextW && this.winDisplayText.width > 0) {
      const s = maxTextW / this.winDisplayText.width;
      this.winDisplayText.scale.set(s);
    }
  }

  private redrawFsBanner(): void {
    if (!this.fsBannerText) return;
    this.title.visible = !this.fsBannerActive || this.fsBannerContainer.y !== this.title.y;
    this.fsBannerContainer.visible = this.fsBannerActive;
    if (!this.fsBannerActive) return;

    const isLast = this.fsSpinsLeft <= 1;
    const isSuper = this.fsBannerMode === 'super_free_spin';
    const label = isLast
      ? '★ ÚLTIMA RODADA GRÁTIS! ★'
      : isSuper
        ? `★ SUPER RODADAS GRÁTIS: ${this.fsSpinsLeft}/${this.fsTotalSpins} ★`
        : `★ RODADAS GRÁTIS: ${this.fsSpinsLeft}/${this.fsTotalSpins} ★`;

    const bw = Math.min(this.cabinetWidth * 0.72, 320);
    const bh = Math.max(21, Math.min(28, Math.round(this.cabinetWidth * 0.058)));

    this.fsBannerBg.clear();
    this.fsBannerBg
      .roundRect(-bw / 2 - 3, -bh / 2 - 2, bw + 6, bh + 4, bh * 0.5)
      .fill({ color: isLast ? 0xfde047 : 0xf472b6, alpha: 0.32 });
    this.fsBannerBg
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh * 0.5)
      .fill({ color: isLast ? 0xb45309 : isSuper ? 0x9d174d : 0x7e22ce, alpha: 0.96 })
      .stroke({ color: 0xfde047, width: 2.2, alpha: 0.98 });
    this.fsBannerBg
      .roundRect(-bw / 2 + 8, -bh / 2 + 2, bw - 16, bh * 0.35, bh * 0.25)
      .fill({ color: 0xffffff, alpha: 0.24 });

    this.fsBannerText.text = label;
    this.fsBannerText.style.fontSize = Math.max(10, Math.min(13, Math.round(bh * 0.48)));
    this.fsBannerText.style.fill = isLast ? 0xfef08a : 0xffffff;
    this.fsBannerText.scale.set(1);
    const maxW = bw - 20;
    if (this.fsBannerText.width > maxW && this.fsBannerText.width > 0) {
      this.fsBannerText.scale.set(maxW / this.fsBannerText.width);
    }
  }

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
    if (this.bgFsSprite) {
      gsap.killTweensOf(this.bgFsSprite);
      gsap.to(this.bgFsSprite, {
        alpha: active ? 1 : 0,
        duration: 0.85,
        ease: 'power2.inOut',
      });
    }
    this.handleResize();
  }

  public requestSkip(): void {
    this.gridRenderer?.requestSkip();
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
    stopStageTweens(this.app?.stage);
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    gsap.killTweensOf(this.rootContainer.position);
    gsap.killTweensOf(this.winDisplayContainer.scale);
    gsap.killTweensOf(this.fsBannerContainer.scale);
    if (this.bgFsSprite) gsap.killTweensOf(this.bgFsSprite);
    if (this.app && this.ambientTickFn) {
      this.app.ticker.remove(this.ambientTickFn);
    }
    this.glass.destroy();
    this.spotsLayer?.destroy();
    this.gridRenderer?.destroy();
    this.effectsLayer?.destroy();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
