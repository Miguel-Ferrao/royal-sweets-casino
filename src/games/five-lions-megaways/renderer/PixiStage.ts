import { stopStageTweens } from '../../../core/challenges/stopStageTweens';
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
import { formatCompactCoins } from '../../../core/types/game';
import {
  cabinetFrameUrl,
  FIVE_LIONS_SPRITE_URLS,
  imperialTempleBgUrl,
  lanternUrl,
} from '../assets';
import { FIVE_LIONS_REELS } from '../config/mathConfig';
import type { FiveLionsSymbolId } from '../config/symbols';
import type { FiveLionsTimeline } from '../engine/spinResolver';
import { EffectsLayer } from './EffectsLayer';
import {
  MegawaysGridRenderer,
  type FiveLionsPlaybackCallbacks,
  type MegawaysBoardRect,
} from './MegawaysGridRenderer';

interface AmbientEmber {
  gfx: Graphics;
  vy: number;
  vx: number;
  phase: number;
  isPetal: boolean;
}

interface HangingLantern {
  wrap: Container;
  glow: Graphics;
  sprite: Sprite;
  phase: number;
  amp: number;
}

/**
 * Exact normalized inner window & Megaways counter plaque measured from `cabinet-frame.webp` (1600x1102).
 */
const FRAME_WIN_LEFT = 0.0656;
const FRAME_WIN_TOP = 0.2768;
const FRAME_WIN_W = 0.8687;
const FRAME_WIN_H = 0.6307;
const FRAME_MEGAWAYS_CY = 0.2287;
const FRAME_BOTTOM_BAR_CY = 0.948;

/**
 * Full-Screen PixiJS v8 WebGL Stage for 5 Lions Megaways (Commercial AAA Presentation):
 * - Nocturnal Imperial Mountain Sanctuary BG (full moon, misty peaks, golden pagodas, cherry blossoms)
 * - Gently swaying 3D Red Silk Lanterns with warm flickering candlelight glow on both sides
 * - Drifting golden temple embers & soft falling cherry blossom petals
 * - Sculpted 3D 24k Gold Twin-Dragon Cabinet Frame (`cabinet-frame.webp`) framing the 6 Megaways reels
 *   with crisp thin 24k gold column dividers & real-time rolling Megaways counter inside the top plaque
 * - Progressive rolling golden Win display integrated at the cabinet base
 * - Native Desktop, Mobile Portrait, and Mobile Landscape safe-inset layout
 */
export class PixiStage {
  private readonly host: HTMLElement;
  private app: Application | null = null;
  private bgSprite: Sprite | null = null;
  private fsModeOverlay: Graphics | null = null;
  private ambientLayer: Container | null = null;
  private cabinetContainer: Container | null = null;

  private reelWellGfx: Graphics | null = null;
  private reelDividersGfx: Graphics | null = null;
  private cabinetFrameSprite: Sprite | null = null;
  private bottomWinPlaqueGfx: Graphics | null = null;
  private megawaysCountText: Text | null = null;
  private bottomWinText: Text | null = null;

  private leftLantern: HangingLantern | null = null;
  private rightLantern: HangingLantern | null = null;

  private gridRenderer: MegawaysGridRenderer | null = null;
  private effects: EffectsLayer | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private embers: AmbientEmber[] = [];
  private ambientTime = 0;
  private safeTop = 0;
  private safeBottom = 0;
  private safeLeft = 0;
  private safeRight = 0;

  private currentMegaways = 44_100;
  private currentDisplayedWin = 0;
  private megawaysTween: gsap.core.Tween | null = null;
  private winRollTween: gsap.core.Tween | null = null;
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

    // Preload Imperial Temple BG, 3D Sculpted Dragon Cabinet Frame, 3D Silk Lantern & all 12 3D symbols
    const entries = Object.entries(FIVE_LIONS_SPRITE_URLS) as [FiveLionsSymbolId, string][];
    const [bgTexture, frameTexture, lanternTexture, ...symTextures] = await Promise.all([
      Assets.load<Texture>(imperialTempleBgUrl),
      Assets.load<Texture>(cabinetFrameUrl),
      Assets.load<Texture>(lanternUrl),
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

    // 2. Living Ambient Layer (golden temple embers + drifting cherry blossom petals)
    const ambient = new Container();
    this.ambientLayer = ambient;
    root.addChild(ambient);
    this.createAmbientAtmosphere();

    // 3. Animated Hanging 3D Red Silk Lanterns (swaying gently on left & right!)
    const lanterns = new Container();
    root.addChild(lanterns);
    this.leftLantern = this.createHangingLantern(lanternTexture, 0, 0.052);
    this.rightLantern = this.createHangingLantern(lanternTexture, Math.PI * 0.72, 0.048);
    lanterns.addChild(this.leftLantern.wrap, this.rightLantern.wrap);

    // 4. Sculpted 3D Twin-Dragon Gold Cabinet + Megaways Grid + VFX
    const cabinet = new Container();
    this.cabinetContainer = cabinet;
    root.addChild(cabinet);

    this.reelWellGfx = new Graphics();
    this.reelDividersGfx = new Graphics();
    this.bottomWinPlaqueGfx = new Graphics();

    const frameSprite = new Sprite(frameTexture);
    frameSprite.anchor.set(0, 0);
    this.cabinetFrameSprite = frameSprite;

    this.effects = new EffectsLayer();
    this.effects.setShakeHandler((intensity) => this.shakeCabinet(intensity));

    this.gridRenderer = new MegawaysGridRenderer(textureMap, this.effects);

    // Live Animated Megaways Counter positioned inside the sculpted dark navy-gold top plaque
    this.megawaysCountText = new Text({
      text: `${initialMegaways.toLocaleString('pt-PT')} MEGAWAYS`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 18,
        fontWeight: '900',
        letterSpacing: 1.5,
        fill: 0xfff5cc,
        stroke: { color: 0x160902, width: 3.5 },
        dropShadow: { color: 0xe5b84b, blur: 8, distance: 0, alpha: 0.75 },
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
        fill: 0xffe484,
        stroke: { color: 0x160702, width: 3 },
      }),
    });
    this.bottomWinText.anchor.set(0.5);

    // Exact depth order:
    // Reel Well -> Megaways Reels -> Gold Column Dividers -> 3D Dragon Gold Frame OVER edges ->
    // Megaways Counter -> Bottom Win Plaque & Text -> Topmost VFX Layer
    cabinet.addChild(
      this.reelWellGfx,
      this.gridRenderer.container,
      this.reelDividersGfx,
      frameSprite,
      this.megawaysCountText,
      this.bottomWinPlaqueGfx,
      this.bottomWinText,
      this.effects.container
    );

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

  private createHangingLantern(
    texture: Texture,
    phase: number,
    amp: number
  ): HangingLantern {
    const wrap = new Container();
    const glow = new Graphics();
    glow.circle(0, 210, 115).fill({ color: 0xff6b2b, alpha: 0.24 });
    glow.circle(0, 210, 68).fill({ color: 0xffc83d, alpha: 0.22 });

    const sprite = new Sprite(texture);
    // Anchor at top cord center so pendulum rotation pivots naturally from the hanging rope!
    sprite.anchor.set(0.5, 0);
    wrap.addChild(glow, sprite);

    return { wrap, glow, sprite, phase, amp };
  }

  private createAmbientAtmosphere(): void {
    if (!this.ambientLayer) return;
    // 18 rising golden temple embers + 14 softly drifting cherry blossom petals
    for (let i = 0; i < 32; i++) {
      const isPetal = i >= 18;
      const g = new Graphics();
      if (isPetal) {
        g.ellipse(0, 0, 4.2, 2.3).fill({
          color: i % 2 === 0 ? 0xffc4d6 : 0xffdde8,
          alpha: 0.62,
        });
      } else {
        const r = 1.6 + Math.random() * 2.3;
        g.circle(0, 0, r).fill({
          color: i % 3 === 0 ? 0xfff3b0 : 0xfbbf24,
          alpha: 0.58,
        });
      }
      g.position.set(Math.random() * 1280, Math.random() * 720);
      this.ambientLayer.addChild(g);
      this.embers.push({
        gfx: g,
        vy: isPetal ? 18 + Math.random() * 18 : -(13 + Math.random() * 22),
        vx: isPetal ? -(16 + Math.random() * 22) : (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
        isPetal,
      });
    }
  }

  private updateAmbient(dt: number): void {
    if (!this.app) return;
    this.ambientTime += dt;
    const W = this.app.screen.width;
    const H = this.app.screen.height;

    // Gentle pendulum sway & warm candlelight flicker on both hanging red silk lanterns
    for (const lan of [this.leftLantern, this.rightLantern]) {
      if (!lan || !lan.wrap.visible) continue;
      lan.wrap.rotation = Math.sin(this.ambientTime * 1.32 + lan.phase) * lan.amp;
      lan.glow.alpha = 0.72 + 0.28 * Math.sin(this.ambientTime * 3.1 + lan.phase * 1.7);
    }

    // Floating embers & drifting cherry petals
    for (const e of this.embers) {
      e.phase += dt * (e.isPetal ? 1.8 : 2.3);
      e.gfx.y += e.vy * dt;
      e.gfx.x += (e.vx + Math.sin(e.phase) * (e.isPetal ? 14 : 8)) * dt;
      if (e.isPetal) {
        e.gfx.rotation += dt * 1.1;
        e.gfx.alpha = 0.42 + 0.25 * Math.sin(e.phase);
        if (e.gfx.y > H + 15 || e.gfx.x < -20) {
          e.gfx.y = -12;
          e.gfx.x = Math.random() * (W + 120);
        }
      } else {
        e.gfx.alpha = 0.24 + 0.48 * Math.abs(Math.sin(e.phase));
        if (e.gfx.y < -15) {
          e.gfx.y = H + 15;
          e.gfx.x = Math.random() * W;
        }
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
    if (
      !this.app ||
      !this.bgSprite ||
      !this.cabinetFrameSprite ||
      !this.reelWellGfx ||
      !this.reelDividersGfx ||
      !this.bottomWinPlaqueGfx ||
      !this.gridRenderer
    ) {
      return;
    }

    const W = Math.max(200, this.app.screen.width);
    const H = Math.max(200, this.app.screen.height);

    // 1. Cover-fit Imperial Night Temple Background
    const texW = Math.max(1, this.bgSprite.texture.width);
    const texH = Math.max(1, this.bgSprite.texture.height);
    const bgScale = Math.max(W / texW, H / texH);
    this.bgSprite.scale.set(bgScale);
    this.bgSprite.position.set(W * 0.5, H * 0.5);

    if (this.fsModeOverlay) {
      this.fsModeOverlay.clear();
      this.fsModeOverlay.rect(0, 0, W, H).fill({ color: 0x7c1118, alpha: 0.32 });
    }

    this.effects?.setStageSize(W, H);

    // 2. Compute safe play zone (Desktop, Mobile Portrait, and Mobile Landscape!)
    const isMobileLandscape = W > H && H <= 520;
    const isMobilePortrait = W < 640 && H >= W;

    const padX = isMobilePortrait ? 4 : isMobileLandscape ? 8 : 22;
    const padY = isMobileLandscape ? 4 : isMobilePortrait ? 6 : 12;

    const playLeft = this.safeLeft + padX;
    const playTop = this.safeTop + padY;
    const playW = Math.max(180, W - this.safeLeft - this.safeRight - padX * 2);
    const playH = Math.max(160, H - this.safeTop - this.safeBottom - padY * 2);

    // Fit the 3D sculpted dragon cabinet cleanly inside playW x playH
    const frameTexW = Math.max(1, this.cabinetFrameSprite.texture.width);
    const frameTexH = Math.max(1, this.cabinetFrameSprite.texture.height);
    const frameAspect = frameTexW / frameTexH; // ~1.452

    let frameW = playW;
    let frameH = frameW / frameAspect;
    if (frameH > playH) {
      frameH = playH;
      frameW = frameH * frameAspect;
    }

    // On tall Mobile Portrait, allow slightly taller vertical cabinet stretch (~1.16x) so reels stay large & crisp
    const portraitHeightBoost = isMobilePortrait ? Math.min(1.18, playH / Math.max(1, frameH)) : 1.0;
    frameH = Math.min(playH, frameH * portraitHeightBoost);

    const frameX = playLeft + (playW - frameW) * 0.5;
    const frameY = playTop + (playH - frameH) * 0.5;

    this.cabinetFrameSprite.position.set(frameX, frameY);
    this.cabinetFrameSprite.width = frameW;
    this.cabinetFrameSprite.height = frameH;

    // 3. Exact inner Megaways reel window mapped directly from the 3D frame cutout
    const boardRect: MegawaysBoardRect = {
      x: frameX + frameW * FRAME_WIN_LEFT,
      y: frameY + frameH * FRAME_WIN_TOP,
      width: frameW * FRAME_WIN_W,
      height: frameH * FRAME_WIN_H,
    };

    const bottomBarCenterY = frameY + frameH * FRAME_BOTTOM_BAR_CY;
    const winTarget = { x: frameX + frameW * 0.5, y: bottomBarCenterY };

    this.drawReelWellAndDividers(boardRect, frameX, frameY, frameW, frameH, isMobilePortrait);
    this.gridRenderer.setLayout(boardRect, winTarget);

    // 4. Position Megaways Counter dead-center inside the dark navy-gold top plaque
    if (this.megawaysCountText) {
      const plaqueFontSize = Math.max(10, Math.min(20, Math.round(frameH * 0.031)));
      this.megawaysCountText.style.fontSize = plaqueFontSize;
      this.megawaysCountText.position.set(
        frameX + frameW * 0.5,
        frameY + frameH * FRAME_MEGAWAYS_CY
      );
    }

    // 5. Position Bottom Win Display cleanly centered on the sculpted gold base bar
    if (this.bottomWinText) {
      const winFontSize = Math.max(10, Math.min(14, Math.round(frameH * 0.024)));
      this.bottomWinText.style.fontSize = winFontSize;
      this.bottomWinText.position.set(frameX + frameW * 0.5, bottomBarCenterY);
    }

    // 6. Position Animated Hanging Red Silk Lanterns flanking the cabinet
    if (this.leftLantern && this.rightLantern) {
      const sideMarginLeft = frameX - this.safeLeft;
      const sideMarginRight = W - this.safeRight - (frameX + frameW);
      const showLanterns = !isMobilePortrait && Math.min(sideMarginLeft, sideMarginRight) >= 48;

      this.leftLantern.wrap.visible = showLanterns;
      this.rightLantern.wrap.visible = showLanterns;

      if (showLanterns) {
        const lanTargetH = Math.min(H * 0.42, Math.max(130, Math.min(sideMarginLeft, sideMarginRight) * 2.15));
        const lanScale = lanTargetH / Math.max(1, this.leftLantern.sprite.texture.height);
        this.leftLantern.wrap.scale.set(lanScale);
        this.rightLantern.wrap.scale.set(lanScale);

        const leftX = Math.max(this.safeLeft + 36, frameX - sideMarginLeft * 0.48);
        const rightX = Math.min(W - this.safeRight - 36, frameX + frameW + sideMarginRight * 0.48);
        const hangY = Math.max(0, this.safeTop - 8);

        this.leftLantern.wrap.position.set(leftX, hangY);
        this.rightLantern.wrap.position.set(rightX, hangY);
      }
    }
  }

  private drawReelWellAndDividers(
    board: MegawaysBoardRect,
    frameX: number,
    frameY: number,
    frameW: number,
    frameH: number,
    compact: boolean
  ): void {
    if (!this.reelWellGfx || !this.reelDividersGfx || !this.bottomWinPlaqueGfx) return;

    // Deep imperial obsidian-navy reel well cleanly filling slightly under the sculpted gold lip
    const rw = this.reelWellGfx;
    rw.clear();
    rw.roundRect(board.x - 4, board.y - 4, board.width + 8, board.height + 8, 8).fill({
      color: this.isFreeSpinTheme ? 0x160509 : 0x050c20,
      alpha: 0.96,
    });
    // Subtle deep crimson/gold inner rim shadow for depth
    rw.roundRect(board.x - 1, board.y - 1, board.width + 2, board.height + 2, 6).stroke({
      width: 2.5,
      color: this.isFreeSpinTheme ? 0xdc2626 : 0x1b336b,
      alpha: 0.55,
    });

    // Crisp thin sculpted 24k gold vertical dividers between the 6 Megaways reels
    const dv = this.reelDividersGfx;
    dv.clear();
    const colW = board.width / FIVE_LIONS_REELS;
    for (let c = 1; c < FIVE_LIONS_REELS; c++) {
      const lx = board.x + colW * c;
      // Soft dark bronze shadow edge
      dv.moveTo(lx + 1.2, board.y + 3)
        .lineTo(lx + 1.2, board.y + board.height - 3)
        .stroke({ width: 2.4, color: 0x261203, alpha: 0.65 });
      // Metallic 24k gold core line
      dv.moveTo(lx, board.y + 2)
        .lineTo(lx, board.y + board.height - 2)
        .stroke({ width: 1.8, color: 0xe5b84b, alpha: 0.72 });
      // Bright specular highlight hairline
      dv.moveTo(lx - 0.5, board.y + 4)
        .lineTo(lx - 0.5, board.y + board.height - 4)
        .stroke({ width: 0.8, color: 0xfff3b0, alpha: 0.55 });
      // Tiny ornate top/bottom gold finial beads
      dv.circle(lx, board.y + 3, 2.3).fill({ color: 0xffe484, alpha: 0.88 });
      dv.circle(lx, board.y + board.height - 3, 2.3).fill({ color: 0xffe484, alpha: 0.88 });
    }

    // Sleek dark-navy & 24k gold Win Counter Plaque integrated onto the cabinet bottom bar
    const bp = this.bottomWinPlaqueGfx;
    bp.clear();
    const plaqueW = Math.min(board.width * (compact ? 0.92 : 0.72), 540);
    const plaqueH = Math.max(22, Math.min(30, frameH * 0.048));
    const plaqueX = frameX + (frameW - plaqueW) * 0.5;
    const plaqueY = frameY + frameH * FRAME_BOTTOM_BAR_CY - plaqueH * 0.5;

    bp.roundRect(plaqueX, plaqueY, plaqueW, plaqueH, plaqueH * 0.48)
      .fill({ color: this.isFreeSpinTheme ? 0x2d070e : 0x07122b, alpha: 0.94 })
      .stroke({ width: 1.8, color: 0xe5b84b, alpha: 0.92 });
    bp.roundRect(plaqueX + 2, plaqueY + 2, plaqueW - 4, plaqueH - 4, plaqueH * 0.42).stroke({
      width: 0.9,
      color: 0xfff0b3,
      alpha: 0.35,
    });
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
          if (targetWays >= 30_000) {
            gsap.fromTo(
              this.megawaysCountText.scale,
              { x: 1.2, y: 1.2 },
              { x: 1, y: 1, duration: 0.35, ease: 'elastic.out(1, 0.5)' }
            );
          }
        }
      },
    });
  }

  public setBottomBanner(text: string, highlightGold = false): void {
    if (!this.bottomWinText) return;
    this.winRollTween?.kill();
    this.bottomWinText.text = text;
    this.bottomWinText.style.fill = highlightGold ? 0xfff5cc : 0xffe484;
    if (highlightGold) {
      gsap.fromTo(
        this.bottomWinText.scale,
        { x: 1.14, y: 1.14 },
        { x: 1, y: 1, duration: 0.25, ease: 'back.out(2)' }
      );
    }
  }

  /**
   * Progressively rolls the integrated bottom machine win counter on every cascade!
   */
  public setMachineWin(amount: number, wildMult = 0, label = 'GANHO'): void {
    if (!this.bottomWinText) return;
    this.winRollTween?.kill();

    if (amount <= 0) {
      this.currentDisplayedWin = 0;
      this.setBottomBanner('200.704 MEGAWAYS • WILD MULTIPLICADOR ATÉ 40×', false);
      return;
    }

    const multPart = wildMult > 1 ? `  •  LEÃO WILD ${wildMult}×` : '';
    const startVal = amount > this.currentDisplayedWin ? this.currentDisplayedWin : amount * 0.35;
    const obj = { val: startVal };
    this.bottomWinText.style.fill = 0xfff5cc;

    gsap.fromTo(
      this.bottomWinText.scale,
      { x: 1.15, y: 1.15 },
      { x: 1, y: 1, duration: 0.28, ease: 'back.out(2)' }
    );

    this.winRollTween = gsap.to(obj, {
      val: amount,
      duration: 0.45,
      ease: 'power2.out',
      onUpdate: () => {
        this.currentDisplayedWin = obj.val;
        if (this.bottomWinText) {
          this.bottomWinText.text = `${label}  ${formatCompactCoins(obj.val)}${multPart}`;
        }
      },
      onComplete: () => {
        this.currentDisplayedWin = amount;
        if (this.bottomWinText) {
          this.bottomWinText.text = `${label}  ${formatCompactCoins(amount)}${multPart}`;
        }
      },
    });
  }

  public setFreeSpinMode(active: boolean): void {
    this.isFreeSpinTheme = active;
    if (this.fsModeOverlay) {
      gsap.to(this.fsModeOverlay, { alpha: active ? 1 : 0, duration: 0.5 });
    }
    this.handleResize();
  }

  public triggerCelebrationShake(intensity = 7): void {
    this.shakeCabinet(intensity);
  }

  private shakeCabinet(intensity: number): void {
    if (!this.cabinetContainer) return;
    gsap.killTweensOf(this.cabinetContainer, 'x,y');
    const tl = gsap.timeline();
    for (let i = 0; i < 6; i++) {
      const decay = 1 - i / 6;
      tl.to(this.cabinetContainer, {
        x: (Math.random() - 0.5) * intensity * 2 * decay,
        y: (Math.random() - 0.5) * intensity * 1.6 * decay,
        duration: 0.036,
      });
    }
    tl.to(this.cabinetContainer, { x: 0, y: 0, duration: 0.05 });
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
    stopStageTweens(this.app?.stage);
    this.destroyed = true;
    this.megawaysTween?.kill();
    this.winRollTween?.kill();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.gridRenderer?.destroy();
    this.effects?.destroy();
    this.app?.destroy(true);
    this.app = null;
  }
}
