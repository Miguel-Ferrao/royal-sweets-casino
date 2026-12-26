import { stopStageTweens } from '../../../core/challenges/stopStageTweens';
import gsap from 'gsap';
import {
  Application,
  Container,
  Graphics,
  Sprite,
  Spritesheet,
  Text,
  Texture,
  type SpritesheetData,
} from 'pixi.js';
import {
  candylandBgUrl,
  symbolsAtlasJson,
  symbolsAtlasUrl,
} from '../assets';
import { GRID_COLS, GRID_ROWS } from '../config/mathConfig';
import { SYMBOLS, type SymbolId } from '../config/symbols';
import type { GridCell } from '../engine/SweetBonanzaEngine';
import type { SpinTimeline } from '../engine/spinResolver';
import { EffectsLayer } from './EffectsLayer';
import {
  GridRenderer,
  type BoardMetrics,
  type TimelineCallbacks,
} from './GridRenderer';

function decodeImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * PixiStage manages the full PixiJS v8 WebGL Application lifecycle:
 * - High-res 3D Candyland backdrop & 11-symbol Spritesheet Atlas (zero-fetch decode)
 * - 3D Candy-striped & Gold Cabinet Frame with animated marquee bulbs
 * - Illuminated top crest: "SWEET BONANZA 2500" + "2500X MAX WIN"
 * - Layered rendering pipeline + GSAP camera shake
 */
export class PixiStage {
  private app: Application | null = null;
  private hostElement: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;

  private bgSprite: Sprite | null = null;
  private freeSpinTint: Graphics | null = null;
  private boardContainer = new Container();
  private frameLayer = new Container();
  private frameGfx = new Graphics();
  private stripeMask = new Graphics();
  private stripeGfx = new Graphics();
  private innerBoardGfx = new Graphics();
  private bulbsGfx = new Graphics();
  private marqueeContainer = new Container();
  private marqueeTitle: Text | null = null;
  private marqueeSub: Text | null = null;
  private marqueeBg = new Graphics();
  private gridMask = new Graphics();

  private gridRenderer: GridRenderer | null = null;
  private effectsLayer: EffectsLayer | null = null;
  private atlasSheet: Spritesheet | null = null;
  private bulbPulseTimer: number | null = null;
  private bulbPhase = 0;

  private destroyed = false;
  private initialized = false;
  private freeSpinMode = false;
  private lastMetrics: BoardMetrics | null = null;

  constructor(hostElement: HTMLElement) {
    this.hostElement = hostElement;
  }

  public async init(initialGrid: GridCell[][]): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.hostElement,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
      failIfMajorPerformanceCaveat: false,
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    this.hostElement.innerHTML = '';
    this.hostElement.appendChild(app.canvas);

    // Decode bundled 3D Candyland backdrop & 11-symbol 3D WebP spritesheet atlas
    const [bgImg, atlasImg] = await Promise.all([
      decodeImage(candylandBgUrl),
      decodeImage(symbolsAtlasUrl),
    ]);

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    const bgTexture = Texture.from(bgImg);
    const atlasBaseTexture = Texture.from(atlasImg);
    const sheet = new Spritesheet(
      atlasBaseTexture,
      symbolsAtlasJson as unknown as SpritesheetData
    );
    await sheet.parse();
    this.atlasSheet = sheet;

    if (this.destroyed) {
      sheet.destroy(true);
      app.destroy(true, { children: true });
      return;
    }

    const textures = {} as Record<SymbolId, Texture>;
    (Object.keys(SYMBOLS) as SymbolId[]).forEach((id) => {
      const tex = sheet.textures[id];
      if (!tex) {
        throw new Error(`Missing texture "${id}" in bundled spritesheet atlas`);
      }
      textures[id] = tex;
    });

    // Layer 0: Candyland 3D WebGL Background
    const bgSprite = new Sprite(bgTexture);
    bgSprite.anchor.set(0.5);
    this.bgSprite = bgSprite;
    app.stage.addChild(bgSprite);

    // Layer 0.5: Atmospheric tint
    const freeSpinTint = new Graphics();
    this.freeSpinTint = freeSpinTint;
    app.stage.addChild(freeSpinTint);

    // Effects layer (ambient sparkles + foreground bursts/smoke/3D coins)
    this.effectsLayer = new EffectsLayer(app.ticker);
    app.stage.addChild(this.effectsLayer.ambientContainer);

    // Board Container (camera shake target)
    this.boardContainer.label = 'boardContainer';
    app.stage.addChild(this.boardContainer);

    // Layer 1: 3D Candy-Striped & Gold Cabinet Frame + Frosted Glass Playfield + Chasing Bulbs
    this.frameLayer.label = 'boardFrameLayer';
    this.stripeGfx.mask = this.stripeMask;
    this.frameLayer.addChild(this.frameGfx);
    this.frameLayer.addChild(this.stripeMask);
    this.frameLayer.addChild(this.stripeGfx);
    this.frameLayer.addChild(this.innerBoardGfx);
    this.frameLayer.addChild(this.bulbsGfx);
    this.boardContainer.addChild(this.frameLayer);

    // Illuminated Gold & Candy Top Marquee Crest ("SWEET BONANZA 2500" + "2500X MAX WIN")
    this.marqueeContainer.label = 'marqueeHeader';
    this.marqueeContainer.addChild(this.marqueeBg);
    this.marqueeTitle = new Text({
      text: 'SWEET BONANZA 2500',
      style: {
        fontFamily: 'Fredoka, Arial Rounded MT Bold, system-ui, sans-serif',
        fontSize: 22,
        fontWeight: '800',
        fill: '#fffbeb',
        stroke: { color: '#9d174d', width: 5 },
        dropShadow: { color: '#000000', alpha: 0.65, blur: 6, distance: 2 },
        letterSpacing: 1.5,
      },
    });
    this.marqueeTitle.anchor.set(0.5);
    this.marqueeContainer.addChild(this.marqueeTitle);

    this.marqueeSub = new Text({
      text: '★ 2500× BOMB • 25.000× MAX WIN ★',
      style: {
        fontFamily: 'Fredoka, Arial Rounded MT Bold, system-ui, sans-serif',
        fontSize: 11,
        fontWeight: '800',
        fill: '#fde047',
        stroke: { color: '#78350f', width: 3 },
        letterSpacing: 1.2,
      },
    });
    this.marqueeSub.anchor.set(0.5);
    this.marqueeContainer.addChild(this.marqueeSub);
    this.boardContainer.addChild(this.marqueeContainer);

    // Layer 2: Masked 6x5 WebGL Grid
    const metrics = this.computeMetrics();
    this.gridRenderer = new GridRenderer(
      textures,
      this.effectsLayer,
      metrics,
      (intensity) => this.shakeBoard(intensity)
    );
    this.gridRenderer.container.mask = this.gridMask;

    this.boardContainer.addChild(this.gridMask);
    this.boardContainer.addChild(this.gridRenderer.highlightLayer);
    this.boardContainer.addChild(this.gridRenderer.container);
    this.boardContainer.addChild(this.gridRenderer.anticipationLayer);

    // Foreground Effects (explosions, smoke, light trails, 3D spinning gold coins)
    app.stage.addChild(this.effectsLayer.container);

    this.initialized = true;
    this.layoutAll();
    this.gridRenderer.setGridImmediate(initialGrid);

    // Animated marquee chasing bulbs
    this.bulbPulseTimer = window.setInterval(() => {
      if (!this.destroyed && this.lastMetrics) {
        this.bulbPhase = (this.bulbPhase + 1) % 2;
        this.drawMarqueeBulbs(this.lastMetrics);
      }
    }, 480);

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed && this.app) {
        this.app.resize();
        this.layoutAll();
      }
    });
    this.resizeObserver.observe(this.hostElement);
  }

  public shakeBoard(intensity = 8): void {
    if (this.destroyed) return;
    gsap.killTweensOf(this.boardContainer, 'x,y');
    const tl = gsap.timeline();
    for (let i = 0; i < 6; i++) {
      const decay = 1 - i / 6;
      tl.to(this.boardContainer, {
        x: (Math.random() - 0.5) * 2 * intensity * decay,
        y: (Math.random() - 0.5) * 2 * intensity * decay,
        duration: 0.038,
        ease: 'none',
      });
    }
    tl.to(this.boardContainer, { x: 0, y: 0, duration: 0.06 });
  }

  private safeTopInset = 0;
  private safeBottomInset = 0;
  private safeLeftInset = 0;
  private safeRightInset = 0;

  public setSafeInsets(
    topPx: number,
    bottomPx: number,
    leftPx = 0,
    rightPx = 0
  ): void {
    const nt = Math.max(0, Math.round(topPx));
    const nb = Math.max(0, Math.round(bottomPx));
    const nl = Math.max(0, Math.round(leftPx));
    const nr = Math.max(0, Math.round(rightPx));
    if (
      nt === this.safeTopInset &&
      nb === this.safeBottomInset &&
      nl === this.safeLeftInset &&
      nr === this.safeRightInset
    ) {
      return;
    }
    this.safeTopInset = nt;
    this.safeBottomInset = nb;
    this.safeLeftInset = nl;
    this.safeRightInset = nr;
    this.layoutAll();
  }

  private computeMetrics(): BoardMetrics {
    const w = Math.max(300, this.app?.screen.width ?? this.hostElement.clientWidth);
    const h = Math.max(220, this.app?.screen.height ?? this.hostElement.clientHeight);

    const isMobileLandscape = w > h && h <= 520;
    const isMobilePortrait = w < 640 && !isMobileLandscape;

    const playLeft = this.safeLeftInset;
    const playW = Math.max(220, w - this.safeLeftInset - this.safeRightInset);
    const playTop = this.safeTopInset;
    const playH = Math.max(180, h - this.safeTopInset - this.safeBottomInset);

    const horizontalMargin = isMobileLandscape
      ? 10
      : isMobilePortrait
        ? 10
        : w >= 1280
          ? 188
          : 24;
    const topMargin = isMobileLandscape
      ? 42
      : isMobilePortrait
        ? 54
        : playH < 520
          ? 64
          : 82;
    const bottomMargin = isMobileLandscape
      ? 10
      : isMobilePortrait
        ? 22
        : playH < 520
          ? 24
          : 40;

    const availW = Math.max(200, playW - horizontalMargin * 2);
    const availH = Math.max(140, playH - topMargin - bottomMargin);

    const aspect = 6.2 / 5.0;
    let boardW = availW;
    let boardH = boardW / aspect;

    if (boardH > availH) {
      boardH = availH;
      boardW = boardH * aspect;
    }

    const padding = Math.max(6, Math.round(boardW * 0.018));
    const cellWidth = (boardW - padding * 2) / GRID_COLS;
    const cellHeight = (boardH - padding * 2) / GRID_ROWS;

    return {
      x: Math.round(playLeft + (playW - boardW) / 2),
      y: Math.round(playTop + topMargin + (availH - boardH) / 2),
      width: Math.round(boardW),
      height: Math.round(boardH),
      cellWidth,
      cellHeight,
      padding,
    };
  }

  private layoutAll(): void {
    if (!this.app || !this.initialized) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;

    if (this.bgSprite) {
      const texW = this.bgSprite.texture.width || 1600;
      const texH = this.bgSprite.texture.height || 900;
      const scale = Math.max(w / texW, h / texH);
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w / 2, h / 2);
    }

    if (this.freeSpinTint) {
      this.freeSpinTint.clear();
      if (this.freeSpinMode) {
        this.freeSpinTint.rect(0, 0, w, h).fill({ color: 0x701a75, alpha: 0.3 });
      } else {
        this.freeSpinTint.rect(0, 0, w, h).fill({ color: 0x0b0f1a, alpha: 0.14 });
      }
    }

    this.effectsLayer?.setStageBounds(w, h);

    const m = this.computeMetrics();
    this.lastMetrics = m;
    this.drawBoardFrame(m);
    this.drawMarqueeBulbs(m);
    this.drawTopMarquee(m);

    this.gridMask.clear();
    this.gridMask
      .roundRect(m.x + 6, m.y + 6, m.width - 12, m.height - 12, 20)
      .fill({ color: 0xffffff });

    this.gridRenderer?.updateMetrics(m);
  }

  private drawBoardFrame(m: BoardMetrics): void {
    const g = this.frameGfx;
    g.clear();

    // Deep 3D cabinet drop shadow
    g.roundRect(m.x - 14, m.y + 12, m.width + 28, m.height + 16, 34).fill({
      color: 0x160622,
      alpha: 0.52,
    });

    // Extruded brushed gold outer rim
    g.roundRect(m.x - 13, m.y - 13, m.width + 26, m.height + 26, 32)
      .fill({ color: 0xb45309, alpha: 1 })
      .stroke({ color: 0xfef08a, width: 3.5, alpha: 0.98 });

    // Candy-cane striped bezel band (clipped via stripeMask)
    this.stripeMask.clear();
    this.stripeMask
      .roundRect(m.x - 9, m.y - 9, m.width + 18, m.height + 18, 28)
      .fill({ color: 0xffffff });

    const s = this.stripeGfx;
    s.clear();
    const baseCandy = this.freeSpinMode ? 0xf59e0b : 0xe11d48;
    const altCandy = this.freeSpinMode ? 0xfef08a : 0xfff1f2;
    s.rect(m.x - 12, m.y - 12, m.width + 24, m.height + 24).fill({ color: baseCandy });

    const step = 28;
    for (let sx = -m.height; sx < m.width + m.height; sx += step * 2) {
      s.poly([
        m.x + sx, m.y - 14,
        m.x + sx + step, m.y - 14,
        m.x + sx + step - m.height - 28, m.y + m.height + 14,
        m.x + sx - m.height - 28, m.y + m.height + 14,
      ]).fill({ color: altCandy, alpha: 0.85 });
    }

    // Inner gold bevel lip + frosted dark-glass playfield (drawn ABOVE candy-cane bezel stripes)
    const inner = this.innerBoardGfx;
    inner.clear();
    inner
      .roundRect(m.x - 2, m.y - 2, m.width + 4, m.height + 4, 23)
      .fill({ color: 0xf59e0b, alpha: 1 });

    inner
      .roundRect(m.x + 1, m.y + 1, m.width - 2, m.height - 2, 21)
      .fill({ color: this.freeSpinMode ? 0x260b34 : 0x131d30, alpha: 0.8 })
      .stroke({ color: 0xfef08a, width: 1.8, alpha: 0.6 });

    // Soft glass column separators
    for (let col = 1; col < GRID_COLS; col++) {
      const lx = m.x + m.padding + col * m.cellWidth;
      inner
        .moveTo(lx, m.y + m.padding + 8)
        .lineTo(lx, m.y + m.height - m.padding - 8)
        .stroke({ color: 0xfef08a, width: 1, alpha: 0.12 });
    }

    // Top inner glass specular highlight
    inner.roundRect(m.x + 18, m.y + 6, m.width - 36, 5, 3).fill({
      color: 0xffffff,
      alpha: 0.2,
    });
  }

  private drawMarqueeBulbs(m: BoardMetrics): void {
    const b = this.bulbsGfx;
    b.clear();
    const spacing = 46;
    const drawDot = (px: number, py: number, idx: number) => {
      const lit = (idx + this.bulbPhase) % 2 === 0;
      b.circle(px, py, lit ? 3.8 : 2.6).fill({
        color: lit ? 0xfffbeb : 0xf59e0b,
        alpha: lit ? 0.98 : 0.45,
      });
    };
    let idx = 0;
    for (let x = m.x + 26; x <= m.x + m.width - 26; x += spacing) {
      drawDot(x, m.y - 10, idx++);
      drawDot(x, m.y + m.height + 10, idx++);
    }
    for (let y = m.y + 26; y <= m.y + m.height - 26; y += spacing) {
      drawDot(m.x - 10, y, idx++);
      drawDot(m.x + m.width + 10, y, idx++);
    }
  }

  private drawTopMarquee(m: BoardMetrics): void {
    const cx = m.x + m.width / 2;
    const crestW = Math.min(m.width * 0.72, 430);
    const crestH = m.width < 460 ? 40 : 48;
    const cy = Math.max(crestH / 2 + 12, m.y - crestH / 2 - 14);

    const g = this.marqueeBg;
    g.clear();
    // Outer gold glow plate
    g.roundRect(cx - crestW / 2 - 4, cy - crestH / 2 - 3, crestW + 8, crestH + 6, 20)
      .fill({ color: 0x78350f, alpha: 0.92 })
      .stroke({ color: 0xfef08a, width: 3, alpha: 0.98 });

    // Illuminated ruby-candy inner plaque
    g.roundRect(cx - crestW / 2, cy - crestH / 2, crestW, crestH, 16)
      .fill({ color: this.freeSpinMode ? 0x9d174d : 0xbe123c, alpha: 0.96 });

    // Top specular glass highlight on marquee
    g.roundRect(cx - crestW / 2 + 12, cy - crestH / 2 + 4, crestW - 24, 6, 4).fill({
      color: 0xffffff,
      alpha: 0.25,
    });

    if (this.marqueeTitle && this.marqueeSub) {
      const compact = m.width < 460;
      this.marqueeTitle.style.fontSize = compact ? 15 : 21;
      this.marqueeTitle.position.set(cx, cy - (compact ? 6 : 8));
      this.marqueeSub.style.fontSize = compact ? 9 : 11;
      this.marqueeSub.position.set(cx, cy + (compact ? 10 : 12));
    }
  }

  public setFreeSpinMode(active: boolean): void {
    if (this.freeSpinMode === active) return;
    this.freeSpinMode = active;
    this.layoutAll();
  }

  public async playTimeline(
    timeline: SpinTimeline,
    turbo: boolean,
    callbacks?: TimelineCallbacks
  ): Promise<void> {
    if (!this.gridRenderer || this.destroyed) return;
    await this.gridRenderer.playSpinTimeline(timeline, turbo, callbacks);
  }

  public startCelebrationShower(): void {
    if (!this.app || !this.effectsLayer) return;
    this.effectsLayer.startCelebrationShower(
      this.app.screen.width,
      this.app.screen.height
    );
  }

  public stopCelebrationShower(): void {
    this.effectsLayer?.stopCelebrationShower();
  }

  public destroy(): void {
    stopStageTweens(this.app?.stage);
    this.destroyed = true;
    if (this.bulbPulseTimer !== null) {
      window.clearInterval(this.bulbPulseTimer);
      this.bulbPulseTimer = null;
    }
    gsap.killTweensOf(this.boardContainer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.gridRenderer?.destroy();
    this.gridRenderer = null;
    this.effectsLayer?.destroy();
    this.effectsLayer = null;
    this.atlasSheet?.destroy(true);
    this.atlasSheet = null;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
