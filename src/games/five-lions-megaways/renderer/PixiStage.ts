import gsap from 'gsap';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import { formatCoins } from '../../../core/types/game';
import { FIVE_LIONS_SPRITE_URLS, imperialTempleBgUrl } from '../assets';
import { FIVE_LIONS_REELS } from '../config/mathConfig';
import type { FiveLionsSymbolId } from '../config/symbols';
import type { FiveLionsTimeline } from '../engine/spinResolver';
import { EffectsLayer } from './EffectsLayer';
import {
  MegawaysGridRenderer,
  type FiveLionsPlaybackCallbacks,
  type MegawaysBoardRect,
} from './MegawaysGridRenderer';

interface AmbientCloud {
  gfx: Graphics;
  speed: number;
  baseY: number;
  phase: number;
}

interface AmbientEmber {
  gfx: Graphics;
  vy: number;
  vx: number;
  phase: number;
}

/**
 * Full-Screen PixiJS v8 WebGL Stage for 5 Lions Megaways:
 * - Imperial Asian Night Temple background + slowly drifting golden clouds & floating embers
 * - Ornate solid 24k gold & deep midnight navy cabinet frame with Chinese corner ornaments
 * - Real-time animated "MEGAWAYS" counter marquee at the top (rolls smoothly up to 200.704!)
 * - Integrated golden Win / Free Spins display bar at the frame base
 * - Native Desktop, Mobile Portrait, and Mobile Landscape safe-inset layout
 */
export class PixiStage {
  private readonly host: HTMLElement;
  private app: Application | null = null;
  private bgSprite: Sprite | null = null;
  private ambientLayer: Container | null = null;
  private cabinetContainer: Container | null = null;
  private frameGfx: Graphics | null = null;
  private reelDividersGfx: Graphics | null = null;
  private marqueeTitleText: Text | null = null;
  private megawaysCountText: Text | null = null;
  private bottomWinText: Text | null = null;
  private fsModeOverlay: Graphics | null = null;

  private gridRenderer: MegawaysGridRenderer | null = null;
  private effects: EffectsLayer | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private clouds: AmbientCloud[] = [];
  private embers: AmbientEmber[] = [];
  private safeTop = 0;
  private safeBottom = 0;
  private safeLeft = 0;
  private safeRight = 0;

  private currentMegaways = 44_100;
  private megawaysTween: gsap.core.Tween | null = null;
  private destroyed = false;
  private isFreeSpinTheme = false;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  public async init(
    initialGrid: FiveLionsSymbolId[][],
    initialHeights: number[],
    initialMegaways: number
  ): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.host,
      backgroundColor: 0x040a1e,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    this.host.innerHTML = '';
    this.host.appendChild(app.canvas);
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';

    // Preload all 12 3D symbol WebPs + Imperial Temple BG
    const entries = Object.entries(FIVE_LIONS_SPRITE_URLS) as [FiveLionsSymbolId, string][];
    const [bgTexture, ...symTextures] = await Promise.all([
      Assets.load<Texture>(imperialTempleBgUrl),
      ...entries.map(([, url]) => Assets.load<Texture>(url)),
    ]);

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    const textureMap = {} as Record<FiveLionsSymbolId, Texture>;
    entries.forEach(([id], idx) => {
      textureMap[id] = symTextures[idx];
    });

    const root = new Container();
    app.stage.addChild(root);

    // 1. Imperial Night Temple Background
    const bg = new Sprite(bgTexture);
    bg.anchor.set(0.5);
    this.bgSprite = bg;
    root.addChild(bg);

    // Subtle crimson-gold Free Spins atmospheric tint overlay
    const fsOverlay = new Graphics();
    fsOverlay.alpha = 0;
    this.fsModeOverlay = fsOverlay;
    root.addChild(fsOverlay);

    // 2. Living Ambient Layer (slowly drifting golden stylized clouds + golden floating embers)
    const ambient = new Container();
    this.ambientLayer = ambient;
    root.addChild(ambient);
    this.createAmbientAtmosphere();

    // 3. Ornate Imperial Cabinet + Megaways Grid + VFX
    const cabinet = new Container();
    this.cabinetContainer = cabinet;
    root.addChild(cabinet);

    this.frameGfx = new Graphics();
    this.reelDividersGfx = new Graphics();
    cabinet.addChild(this.frameGfx);

    this.effects = new EffectsLayer();
    this.effects.setShakeHandler((intensity) => this.shakeCabinet(intensity));

    this.gridRenderer = new MegawaysGridRenderer(textureMap, this.effects);
    cabinet.addChild(this.gridRenderer.container, this.reelDividersGfx, this.effects.container);

    // Top Imperial Marquee Title & Live Animated Megaways Counter
    this.marqueeTitleText = new Text({
      text: '5 LIONS MEGAWAYS',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 2.2,
        fill: 0xffe484,
        stroke: { color: 0x1a0b02, width: 3.5 },
      }),
    });
    this.marqueeTitleText.anchor.set(0.5);

    this.megawaysCountText = new Text({
      text: `${initialMegaways.toLocaleString('pt-PT')} MEGAWAYS`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 16,
        fontWeight: '900',
        letterSpacing: 1.2,
        fill: 0xffffff,
        stroke: { color: 0x1a0b02, width: 4 },
        dropShadow: { color: 0xe5b84b, blur: 8, distance: 0, alpha: 0.7 },
      }),
    });
    this.megawaysCountText.anchor.set(0.5);

    this.bottomWinText = new Text({
      text: '200.704 MEGAWAYS • WILD MULTIPLICADOR ATÉ 40×',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 13,
        fontWeight: '800',
        letterSpacing: 0.8,
        fill: 0xffe07d,
        stroke: { color: 0x140802, width: 3 },
      }),
    });
    this.bottomWinText.anchor.set(0.5);

    cabinet.addChild(this.marqueeTitleText, this.megawaysCountText, this.bottomWinText);

    this.currentMegaways = initialMegaways;
    this.handleResize();
    this.gridRenderer.renderImmediateGrid(initialGrid, initialHeights);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);

    app.ticker.add((ticker) => {
      const dt = Math.min(0.05, ticker.deltaMS / 1000);
      this.updateAmbient(dt);
      this.effects?.update(dt);
      this.gridRenderer?.updateIdle(dt);
    });
  }

  private createAmbientAtmosphere(): void {
    if (!this.ambientLayer) return;
    // 5 stylized translucent golden Chinese scroll clouds drifting slowly across the sky
    for (let i = 0; i < 5; i++) {
      const g = new Graphics();
      g.circle(-38, 6, 18).circle(-14, -4, 24).circle(16, -6, 26).circle(44, 4, 18)
        .fill({ color: 0xe5b84b, alpha: 0.08 });
      g.moveTo(-64, 14)
        .bezierCurveTo(-48, 14, -44, -14, -20, -14)
        .bezierCurveTo(-4, -14, 0, -28, 20, -26)
        .bezierCurveTo(40, -24, 46, -6, 62, 12)
        .stroke({ width: 1.5, color: 0xffe082, alpha: 0.24 });
      g.scale.set(0.9 + Math.random() * 0.8);
      this.ambientLayer.addChild(g);
      this.clouds.push({
        gfx: g,
        speed: 8 + Math.random() * 12,
        baseY: 0.12 + i * 0.14,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // 26 gently rising golden temple embers
    for (let i = 0; i < 26; i++) {
      const g = new Graphics();
      const r = 1.6 + Math.random() * 2.4;
      g.circle(0, 0, r).fill({ color: i % 3 === 0 ? 0xfff0b3 : 0xfbbf24, alpha: 0.55 });
      g.position.set(Math.random() * 1280, Math.random() * 720);
      this.ambientLayer.addChild(g);
      this.embers.push({
        gfx: g,
        vy: -(12 + Math.random() * 22),
        vx: (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateAmbient(dt: number): void {
    if (!this.app) return;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    for (const c of this.clouds) {
      c.phase += dt * 0.45;
      c.gfx.x += c.speed * dt;
      c.gfx.y = H * c.baseY + Math.sin(c.phase) * 7;
      if (c.gfx.x > W + 140) c.gfx.x = -140;
    }
    for (const e of this.embers) {
      e.phase += dt * 2.2;
      e.gfx.y += e.vy * dt;
      e.gfx.x += (e.vx + Math.sin(e.phase) * 8) * dt;
      e.gfx.alpha = 0.25 + 0.45 * Math.abs(Math.sin(e.phase));
      if (e.gfx.y < -15) {
        e.gfx.y = H + 15;
        e.gfx.x = Math.random() * W;
      }
    }
  }

  public setSafeInsets(topPx: number, bottomPx: number, leftPx = 0, rightPx = 0): void {
    this.safeTop = Math.max(0, topPx);
    this.safeBottom = Math.max(0, bottomPx);
    this.safeLeft = Math.max(0, leftPx);
    this.safeRight = Math.max(0, rightPx);
    this.handleResize();
  }

  public handleResize(): void {
    if (!this.app || !this.bgSprite || !this.frameGfx || !this.reelDividersGfx || !this.gridRenderer) {
      return;
    }
    const W = Math.max(200, this.app.screen.width);
    const H = Math.max(200, this.app.screen.height);

    // Cover-fit Imperial Night Temple Background
    const texW = Math.max(1, this.bgSprite.texture.width);
    const texH = Math.max(1, this.bgSprite.texture.height);
    const bgScale = Math.max(W / texW, H / texH);
    this.bgSprite.scale.set(bgScale);
    this.bgSprite.position.set(W * 0.5, H * 0.5);

    if (this.fsModeOverlay) {
      this.fsModeOverlay.clear();
      this.fsModeOverlay.rect(0, 0, W, H).fill({ color: 0x7c1118, alpha: 0.34 });
    }

    this.effects?.setStageSize(W, H);

    // Compute exact safe play zone (Desktop, Mobile Portrait, and Mobile Landscape!)
    const isMobileLandscape = W > H && H <= 520;
    const isMobilePortrait = W < 640 && H >= W;

    const padX = isMobilePortrait ? 8 : isMobileLandscape ? 10 : 28;
    const padY = isMobileLandscape ? 6 : isMobilePortrait ? 8 : 16;

    const playLeft = this.safeLeft + padX;
    const playTop = this.safeTop + padY;
    const playW = Math.max(180, W - this.safeLeft - this.safeRight - padX * 2);
    const playH = Math.max(160, H - this.safeTop - this.safeBottom - padY * 2);

    // Header marquee height & bottom win strip height scale cleanly with viewport
    const topMarqueeH = isMobileLandscape ? 32 : isMobilePortrait ? 40 : 48;
    const botBarH = isMobileLandscape ? 24 : isMobilePortrait ? 30 : 34;
    const framePad = isMobilePortrait ? 6 : isMobileLandscape ? 7 : 12;

    const availBoardW = playW - framePad * 2;
    const availBoardH = playH - topMarqueeH - botBarH - framePad * 2;

    // Ideal 6-reel Megaways aspect ratio (~1.48 wide on desktop/landscape, taller ~1.05 on mobile portrait)
    const targetAspect = isMobilePortrait ? 1.02 : isMobileLandscape ? 1.56 : 1.48;
    let boardW = availBoardW;
    let boardH = boardW / targetAspect;
    if (boardH > availBoardH) {
      boardH = availBoardH;
      boardW = Math.min(availBoardW, boardH * (isMobilePortrait ? 1.18 : 1.72));
    }

    const totalFrameW = boardW + framePad * 2;
    const totalFrameH = topMarqueeH + boardH + botBarH + framePad * 2;
    const frameX = playLeft + (playW - totalFrameW) * 0.5;
    const frameY = playTop + (playH - totalFrameH) * 0.5;

    const boardRect: MegawaysBoardRect = {
      x: frameX + framePad,
      y: frameY + framePad + topMarqueeH,
      width: boardW,
      height: boardH,
    };

    this.drawImperialFrame(frameX, frameY, totalFrameW, totalFrameH, boardRect, topMarqueeH, botBarH, isMobileLandscape);
    this.gridRenderer.setLayout(boardRect);

    // Position Marquee Title, Animated Megaways Counter & Bottom Win Bar
    if (this.marqueeTitleText && this.megawaysCountText && this.bottomWinText) {
      const marqueeCenterY = frameY + framePad * 0.5 + topMarqueeH * 0.5;
      if (isMobileLandscape) {
        // Side-by-side compact marquee on Mobile Landscape to maximize vertical reel height!
        this.marqueeTitleText.style.fontSize = 11;
        this.megawaysCountText.style.fontSize = 13;
        this.marqueeTitleText.position.set(frameX + totalFrameW * 0.30, marqueeCenterY);
        this.megawaysCountText.position.set(frameX + totalFrameW * 0.72, marqueeCenterY);
      } else {
        this.marqueeTitleText.style.fontSize = isMobilePortrait ? 11 : 13;
        this.megawaysCountText.style.fontSize = isMobilePortrait ? 14 : 17;
        this.marqueeTitleText.position.set(frameX + totalFrameW * 0.5, frameY + framePad * 0.4 + topMarqueeH * 0.27);
        this.megawaysCountText.position.set(frameX + totalFrameW * 0.5, frameY + framePad * 0.4 + topMarqueeH * 0.72);
      }

      this.bottomWinText.style.fontSize = isMobileLandscape ? 11 : isMobilePortrait ? 11 : 13;
      this.bottomWinText.position.set(
        frameX + totalFrameW * 0.5,
        boardRect.y + boardRect.height + botBarH * 0.52 + 2
      );
    }
  }

  private drawImperialFrame(
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    board: MegawaysBoardRect,
    topH: number,
    botH: number,
    compact: boolean
  ): void {
    if (!this.frameGfx || !this.reelDividersGfx) return;
    const g = this.frameGfx;
    g.clear();

    // Soft exterior golden halo shadow
    g.roundRect(fx - 6, fy - 6, fw + 12, fh + 12, 18).fill({
      color: this.isFreeSpinTheme ? 0xdc2626 : 0x020612,
      alpha: this.isFreeSpinTheme ? 0.35 : 0.65,
    });

    // Main ornate Imperial Navy & Solid 24k Gold Cabinet Frame
    g.roundRect(fx, fy, fw, fh, 14)
      .fill({ color: this.isFreeSpinTheme ? 0x1e070c : 0x08122b, alpha: 0.94 })
      .stroke({ width: compact ? 3 : 4.5, color: 0xe5b84b });

    // Inner bright gold bevel hairline
    g.roundRect(fx + 4, fy + 4, fw - 8, fh - 8, 11).stroke({
      width: 1.5,
      color: 0xfff0b3,
      alpha: 0.65,
    });

    // Ornate Chinese corner filigree brackets (4 corners)
    const cLen = compact ? 14 : 22;
    const corners: [number, number, number, number][] = [
      [fx + 6, fy + 6, 1, 1],
      [fx + fw - 6, fy + 6, -1, 1],
      [fx + 6, fy + fh - 6, 1, -1],
      [fx + fw - 6, fy + fh - 6, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      g.moveTo(cx, cy + sy * cLen)
        .lineTo(cx, cy)
        .lineTo(cx + sx * cLen, cy)
        .stroke({ width: 3, color: 0xffd564 });
      g.circle(cx + sx * 6, cy + sy * 6, 2.5).fill({ color: 0xffe999 });
    }

    // Top illuminated Imperial Crimson-Gold Marquee Header Backing
    const mqW = Math.min(fw - 28, compact ? fw * 0.88 : Math.max(300, fw * 0.68));
    const mqX = fx + (fw - mqW) * 0.5;
    const mqY = fy + 5;
    g.roundRect(mqX, mqY, mqW, topH - 2, 9)
      .fill({ color: this.isFreeSpinTheme ? 0x5c0b12 : 0x0d1b3e, alpha: 0.96 })
      .stroke({ width: 2, color: 0xe5b84b });

    // Dark imperial lacquer reel well behind the 6 dynamic columns
    g.roundRect(board.x - 2, board.y - 2, board.width + 4, board.height + 4, 10)
      .fill({ color: 0x050b1c, alpha: 0.96 })
      .stroke({ width: 2, color: 0xc9942a });

    // Bottom illuminated Win Display Bay
    const wbW = Math.min(fw - 28, board.width * 0.92);
    const wbX = fx + (fw - wbW) * 0.5;
    const wbY = board.y + board.height + 4;
    g.roundRect(wbX, wbY, wbW, botH - 3, 7)
      .fill({ color: 0x050a18, alpha: 0.94 })
      .stroke({ width: 1.5, color: 0xe5b84b, alpha: 0.68 });

    // Crisp vertical 24k gold column dividers between the 6 Megaways reels
    const dv = this.reelDividersGfx;
    dv.clear();
    const colW = board.width / FIVE_LIONS_REELS;
    for (let c = 1; c < FIVE_LIONS_REELS; c++) {
      const lx = board.x + colW * c;
      dv.moveTo(lx, board.y + 3)
        .lineTo(lx, board.y + board.height - 3)
        .stroke({ width: 1.8, color: 0xe5b84b, alpha: 0.42 });
    }
  }

  public animateMegawaysCounter(targetWays: number): void {
    this.megawaysTween?.kill();
    const obj = { val: this.currentMegaways };
    this.megawaysTween = gsap.to(obj, {
      val: targetWays,
      duration: 0.42,
      ease: 'power2.out',
      onUpdate: () => {
        this.currentMegaways = Math.round(obj.val);
        if (this.megawaysCountText) {
          this.megawaysCountText.text = `${this.currentMegaways.toLocaleString('pt-PT')} MEGAWAYS`;
        }
      },
      onComplete: () => {
        this.currentMegaways = targetWays;
        if (this.megawaysCountText) {
          this.megawaysCountText.text = `${targetWays.toLocaleString('pt-PT')} MEGAWAYS`;
          // Subtle golden pop on big Megaways counts (50,000+)
          if (targetWays >= 30_000) {
            gsap.fromTo(
              this.megawaysCountText.scale,
              { x: 1.22, y: 1.22 },
              { x: 1, y: 1, duration: 0.35, ease: 'elastic.out(1, 0.5)' }
            );
          }
        }
      },
    });
  }

  public setBottomBanner(text: string, highlightGold = false): void {
    if (!this.bottomWinText) return;
    this.bottomWinText.text = text;
    this.bottomWinText.style.fill = highlightGold ? 0xfff3b0 : 0xe5b84b;
    if (highlightGold) {
      gsap.fromTo(
        this.bottomWinText.scale,
        { x: 1.15, y: 1.15 },
        { x: 1, y: 1, duration: 0.25, ease: 'back.out(2)' }
      );
    }
  }

  public setMachineWin(amount: number, wildMult = 0, label = 'GANHO'): void {
    if (amount <= 0) {
      this.setBottomBanner('200.704 MEGAWAYS • WILD MULTIPLICADOR ATÉ 40×', false);
      return;
    }
    const multPart = wildMult > 1 ? `  •  LEÃO WILD ${wildMult}×` : '';
    this.setBottomBanner(`${label}  ${formatCoins(amount)}${multPart}`, true);
  }

  public setFreeSpinMode(active: boolean): void {
    this.isFreeSpinTheme = active;
    if (this.fsModeOverlay) {
      gsap.to(this.fsModeOverlay, { alpha: active ? 1 : 0, duration: 0.5 });
    }
    this.handleResize();
  }

  private shakeCabinet(intensity: number): void {
    if (!this.cabinetContainer) return;
    const origX = 0;
    const origY = 0;
    gsap.killTweensOf(this.cabinetContainer, 'x,y');
    const tl = gsap.timeline();
    for (let i = 0; i < 6; i++) {
      const decay = 1 - i / 6;
      tl.to(this.cabinetContainer, {
        x: origX + (Math.random() - 0.5) * intensity * 2 * decay,
        y: origY + (Math.random() - 0.5) * intensity * 1.6 * decay,
        duration: 0.036,
      });
    }
    tl.to(this.cabinetContainer, { x: origX, y: origY, duration: 0.05 });
  }

  public async playTimeline(
    timeline: FiveLionsTimeline,
    turbo: boolean,
    callbacks?: FiveLionsPlaybackCallbacks
  ): Promise<void> {
    if (!this.gridRenderer) return;
    await this.gridRenderer.playTimeline(timeline, turbo, {
      ...callbacks,
      onMegawaysReveal: (ways, heights) => {
        this.animateMegawaysCounter(ways);
        callbacks?.onMegawaysReveal?.(ways, heights);
      },
    });
  }

  public startCelebrationShower(): void {
    this.effects?.startCelebrationShower();
  }

  public stopCelebrationShower(): void {
    this.effects?.stopCelebrationShower();
  }

  public destroy(): void {
    this.destroyed = true;
    this.megawaysTween?.kill();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.gridRenderer?.destroy();
    this.effects?.destroy();
    this.app?.destroy(true);
    this.app = null;
  }
}
