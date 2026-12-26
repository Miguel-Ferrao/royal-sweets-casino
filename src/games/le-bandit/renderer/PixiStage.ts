import { stopStageTweens } from '../../../core/challenges/stopStageTweens';
import gsap from 'gsap';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Texture,
} from 'pixi.js';
import {
  alleyBgUrl,
  cabinetFrameUrl,
  LE_BANDIT_REVEAL_URLS,
  LE_BANDIT_SPRITE_URLS,
  mascotUrl,
} from '../assets';
import type { LeBanditRevealId, LeBanditSymbolId } from '../config/symbols';
import type { LeBanditSpinResult } from '../engine/LeBanditEngine';
import { EffectsLayer } from './EffectsLayer';
import {
  GridRenderer,
  type LeBanditBoardRect,
  type LeBanditPlaybackCallbacks,
  type MascotMood,
} from './GridRenderer';

interface DustMote {
  gfx: Graphics;
  vx: number;
  vy: number;
  phase: number;
}

/**
 * Exact normalized 6x5 inner reel window measured from `cabinet-frame.webp` (1260x1107).
 */
const FRAME_WIN_LEFT = 0.05;
const FRAME_WIN_TOP = 0.1924;
const FRAME_WIN_W = 0.9;
const FRAME_WIN_H = 0.7588;

/**
 * Full-Screen PixiJS v8 WebGL Stage for Le Bandit:
 * - Nocturnal sepia Parisian alleyway with warm flickering streetlamp & drifting dust motes
 * - Aged brass & wrought-iron 6x5 cabinet with glowing "LE BANDIT" marquee sign
 * - Animated Smokey the Raccoon Bandit mascot standing beside the right edge of the frame:
 *   breathing/blinking idle, joyful celebration on wins, excited jump on Rainbow, and
 *   crowbar flash & swing animation on Big/Mega/Epic/Max Wins!
 */
export class PixiStage {
  private readonly host: HTMLElement;
  private app: Application | null = null;
  private bgSprite: Sprite | null = null;
  private fsModeOverlay: Graphics | null = null;
  private lampGlowGfx: Graphics | null = null;
  private ambientLayer: Container | null = null;

  private cabinetContainer: Container | null = null;
  private reelWellGfx: Graphics | null = null;
  private cabinetFrameSprite: Sprite | null = null;

  private mascotContainer: Container | null = null;
  private mascotSprite: Sprite | null = null;
  private mascotAuraGfx: Graphics | null = null;
  private mascotBlinkGfx: Graphics | null = null;
  private mascotCrowbarFlash: Graphics | null = null;

  private gridRenderer: GridRenderer | null = null;
  private effects: EffectsLayer | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private motes: DustMote[] = [];
  private ambientTime = 0;
  private blinkCountdown = 2.8;
  private mascotBaseX = 0;
  private mascotBaseY = 0;
  private mascotBaseScale = 1;
  private mascotTween: gsap.core.Timeline | null = null;

  private safeTop = 0;
  private safeBottom = 0;
  private safeLeft = 0;
  private safeRight = 0;
  private destroyed = false;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  public async init(initialGrid: LeBanditSymbolId[][]): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.host,
      backgroundColor: 0x14110e,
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

    const symEntries = Object.entries(LE_BANDIT_SPRITE_URLS) as [LeBanditSymbolId, string][];
    const revEntries = Object.entries(LE_BANDIT_REVEAL_URLS) as [LeBanditRevealId, string][];

    const [bgTex, frameTex, mascotTex, ...restTex] = await Promise.all([
      Assets.load<Texture>(alleyBgUrl),
      Assets.load<Texture>(cabinetFrameUrl),
      Assets.load<Texture>(mascotUrl),
      ...symEntries.map(([, url]) => Assets.load<Texture>(url)),
      ...revEntries.map(([, url]) => Assets.load<Texture>(url)),
    ]);

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    const symTextures = {} as Record<LeBanditSymbolId, Texture>;
    symEntries.forEach(([id], i) => {
      symTextures[id] = restTex[i];
    });
    const revTextures = {} as Record<LeBanditRevealId, Texture>;
    revEntries.forEach(([id], i) => {
      revTextures[id] = restTex[symEntries.length + i];
    });

    const root = new Container();
    app.stage.addChild(root);

    // 1. Nocturnal Parisian Alleyway Background
    const bg = new Sprite(bgTex);
    bg.anchor.set(0.5);
    this.bgSprite = bg;
    root.addChild(bg);

    // Warm golden Free Spins ambient tint
    const fsOverlay = new Graphics();
    fsOverlay.alpha = 0;
    this.fsModeOverlay = fsOverlay;
    root.addChild(fsOverlay);

    // Flickering warm amber Parisian streetlamp glow
    const lampGlow = new Graphics();
    lampGlow.circle(0, 0, 125).fill({ color: 0xf59e0b, alpha: 0.16 });
    lampGlow.circle(0, 0, 62).fill({ color: 0xfef08a, alpha: 0.18 });
    this.lampGlowGfx = lampGlow;
    root.addChild(lampGlow);

    // 2. Ambient Parisian dust motes & warm alley sparkles
    const ambient = new Container();
    this.ambientLayer = ambient;
    root.addChild(ambient);
    this.createDustMotes();

    // 3. 6x5 Aged Brass Cabinet + Grid + Effects
    const cabinet = new Container();
    this.cabinetContainer = cabinet;
    root.addChild(cabinet);

    this.reelWellGfx = new Graphics();
    const frameSprite = new Sprite(frameTex);
    frameSprite.anchor.set(0, 0);
    this.cabinetFrameSprite = frameSprite;

    this.effects = new EffectsLayer();
    this.effects.setShakeHandler((intensity) => this.shakeCabinet(intensity));

    this.gridRenderer = new GridRenderer(symTextures, revTextures, this.effects);

    cabinet.addChild(
      this.reelWellGfx,
      this.gridRenderer.container,
      frameSprite
    );

    // 4. Animated Mascot (Smokey the Bandit Raccoon) standing to the right of the cabinet
    const mascotWrap = new Container();
    this.mascotContainer = mascotWrap;

    const mascotAura = new Graphics();
    mascotAura.circle(0, -340, 240).fill({ color: 0xfacc15, alpha: 0.24 });
    mascotAura.circle(0, -340, 150).fill({ color: 0xfef08a, alpha: 0.22 });
    mascotAura.alpha = 0;
    this.mascotAuraGfx = mascotAura;

    const mascotSp = new Sprite(mascotTex);
    // Anchor at bottom-center (feet) so breathing, hops & crowbar swings pivot cleanly!
    mascotSp.anchor.set(0.5, 1);
    this.mascotSprite = mascotSp;

    // Subtle eyelid blink patches aligned precisely over Smokey's cartoon eyes (615x760)
    const blinkGfx = new Graphics();
    blinkGfx.ellipse(-218, -565, 22, 16).fill({ color: 0x26211e, alpha: 0.94 });
    blinkGfx.ellipse(-125, -573, 28, 18).fill({ color: 0x26211e, alpha: 0.94 });
    blinkGfx.alpha = 0;
    this.mascotBlinkGfx = blinkGfx;

    // Metallic crowbar flash spark for Big/Mega/Epic/Max Wins!
    const crowbarFlash = new Graphics();
    crowbarFlash
      .poly([0, -48, 8, -8, 48, 0, 8, 8, 0, 48, -8, 8, -48, 0, -8, -8])
      .fill({ color: 0xfffbeb, alpha: 0.96 });
    crowbarFlash.position.set(275, -455);
    crowbarFlash.alpha = 0;
    crowbarFlash.scale.set(0.2);
    this.mascotCrowbarFlash = crowbarFlash;

    mascotWrap.addChild(mascotAura, mascotSp, blinkGfx, crowbarFlash);
    root.addChild(mascotWrap);

    // Topmost VFX layer sits over both cabinet & mascot!
    root.addChild(this.effects.container);

    this.handleResize();
    this.gridRenderer.renderImmediateGrid(initialGrid);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);

    app.ticker.add((ticker) => {
      const dt = Math.min(0.05, ticker.deltaMS / 1000);
      this.updateAmbientAndMascot(dt);
      this.effects?.update(dt);
      this.gridRenderer?.updateIdle(dt);
    });
  }

  private createDustMotes(): void {
    if (!this.ambientLayer) return;
    for (let i = 0; i < 24; i++) {
      const g = new Graphics();
      const r = 1.4 + Math.random() * 2.2;
      g.circle(0, 0, r).fill({
        color: i % 3 === 0 ? 0xfef3c7 : 0xf59e0b,
        alpha: 0.45,
      });
      g.position.set(Math.random() * 1280, Math.random() * 720);
      this.ambientLayer.addChild(g);
      this.motes.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 14,
        vy: -(8 + Math.random() * 16),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateAmbientAndMascot(dt: number): void {
    if (!this.app) return;
    this.ambientTime += dt;
    const W = this.app.screen.width;
    const H = this.app.screen.height;

    if (this.lampGlowGfx) {
      this.lampGlowGfx.alpha = 0.72 + 0.28 * Math.sin(this.ambientTime * 3.4);
    }

    for (const m of this.motes) {
      m.phase += dt * 1.9;
      m.gfx.x += (m.vx + Math.sin(m.phase) * 7) * dt;
      m.gfx.y += m.vy * dt;
      m.gfx.alpha = 0.18 + 0.36 * Math.abs(Math.sin(m.phase));
      if (m.gfx.y < -10) {
        m.gfx.y = H + 10;
        m.gfx.x = Math.random() * W;
      }
    }

    // Idle breathing + periodic eye blinks on Smokey the Raccoon Bandit
    if (this.mascotContainer && this.mascotContainer.visible) {
      if (!this.mascotTween || !this.mascotTween.isActive()) {
        const breath = Math.sin(this.ambientTime * 2.3);
        this.mascotContainer.scale.set(
          this.mascotBaseScale * (1 - breath * 0.008),
          this.mascotBaseScale * (1 + breath * 0.018)
        );
        this.mascotContainer.rotation = Math.sin(this.ambientTime * 1.15) * 0.012;
      }

      this.blinkCountdown -= dt;
      if (this.blinkCountdown <= 0 && this.mascotBlinkGfx) {
        this.blinkCountdown = 2.8 + Math.random() * 3.2;
        gsap.killTweensOf(this.mascotBlinkGfx);
        gsap.to(this.mascotBlinkGfx, {
          alpha: 1,
          duration: 0.06,
          yoyo: true,
          repeat: 1,
          repeatDelay: 0.06,
        });
      }
    }
  }

  public triggerMascotMood(mood: MascotMood): void {
    if (!this.mascotContainer || !this.mascotContainer.visible) return;
    this.mascotTween?.kill();

    const s = this.mascotBaseScale;
    const bx = this.mascotBaseX;
    const by = this.mascotBaseY;
    const tl = gsap.timeline();
    this.mascotTween = tl;

    if (mood === 'win') {
      tl.to(this.mascotContainer, { y: by - 18, rotation: -0.04, duration: 0.16, ease: 'power2.out' })
        .to(this.mascotContainer.scale, { x: s * 1.05, y: s * 1.05, duration: 0.16 }, '<')
        .to(this.mascotContainer, { y: by, rotation: 0.03, duration: 0.22, ease: 'bounce.out' })
        .to(this.mascotContainer, { rotation: 0, duration: 0.15 })
        .to(this.mascotContainer.scale, { x: s, y: s, duration: 0.15 }, '<');
    } else if (mood === 'rainbow') {
      if (this.mascotAuraGfx) {
        gsap.fromTo(this.mascotAuraGfx, { alpha: 0.9 }, { alpha: 0, duration: 0.95 });
      }
      tl.to(this.mascotContainer, { y: by - 30, rotation: -0.06, duration: 0.18, ease: 'power2.out' })
        .to(this.mascotContainer.scale, { x: s * 1.09, y: s * 1.09, duration: 0.18 }, '<')
        .to(this.mascotContainer, { y: by, rotation: 0.05, duration: 0.2, ease: 'power2.in' })
        .to(this.mascotContainer, { y: by - 22, rotation: -0.04, duration: 0.16, ease: 'power2.out' })
        .to(this.mascotContainer, { y: by, rotation: 0, duration: 0.24, ease: 'bounce.out' })
        .to(this.mascotContainer.scale, { x: s, y: s, duration: 0.2 }, '<');
    } else if (mood === 'big_win') {
      // Energetic crowbar swing & gleaming flash on Big / Mega / Epic / Max Win!
      if (this.mascotAuraGfx) {
        gsap.fromTo(this.mascotAuraGfx, { alpha: 1 }, { alpha: 0, duration: 1.4 });
      }
      if (this.mascotCrowbarFlash) {
        gsap.fromTo(
          this.mascotCrowbarFlash,
          { alpha: 1, rotation: 0 },
          { alpha: 0, rotation: Math.PI, duration: 0.65, repeat: 2 }
        );
        gsap.fromTo(
          this.mascotCrowbarFlash.scale,
          { x: 0.3, y: 0.3 },
          { x: 1.5, y: 1.5, duration: 0.32, yoyo: true, repeat: 3 }
        );
      }
      tl.to(this.mascotContainer, { x: bx - 10, y: by - 26, rotation: -0.1, duration: 0.16, ease: 'power2.out' })
        .to(this.mascotContainer.scale, { x: s * 1.12, y: s * 1.12, duration: 0.16 }, '<')
        .to(this.mascotContainer, { x: bx + 8, y: by - 6, rotation: 0.09, duration: 0.14, ease: 'power2.in' })
        .to(this.mascotContainer, { x: bx - 6, y: by - 22, rotation: -0.08, duration: 0.16, ease: 'power2.out' })
        .to(this.mascotContainer, { x: bx, y: by, rotation: 0, duration: 0.28, ease: 'elastic.out(1, 0.5)' })
        .to(this.mascotContainer.scale, { x: s, y: s, duration: 0.28 }, '<');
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
      !this.gridRenderer
    ) {
      return;
    }

    const W = Math.max(200, this.app.screen.width);
    const H = Math.max(200, this.app.screen.height);

    // 1. Cover-fit Parisian Alleyway Background
    const bgScale = Math.max(
      W / Math.max(1, this.bgSprite.texture.width),
      H / Math.max(1, this.bgSprite.texture.height)
    );
    this.bgSprite.scale.set(bgScale);
    this.bgSprite.position.set(W * 0.5, H * 0.5);

    if (this.lampGlowGfx) {
      // Position flickering glow directly on the Parisian streetlamp (~26% X, 38% Y of BG)
      this.lampGlowGfx.position.set(W * 0.5 - this.bgSprite.width * 0.24, H * 0.5 - this.bgSprite.height * 0.14);
    }

    if (this.fsModeOverlay) {
      this.fsModeOverlay.clear();
      this.fsModeOverlay.rect(0, 0, W, H).fill({ color: 0xca8a04, alpha: 0.22 });
    }

    this.effects?.setStageSize(W, H);

    // 2. Responsive safe play zone (Desktop, Mobile Portrait & Mobile Landscape)
    const isMobileLandscape = W > H && H <= 520;
    const isMobilePortrait = W < 640 && H >= W;

    const padX = isMobilePortrait ? 4 : isMobileLandscape ? 8 : 18;
    const padY = isMobileLandscape ? 4 : isMobilePortrait ? 6 : 10;

    const playLeft = this.safeLeft + padX;
    const playTop = this.safeTop + padY;
    const playW = Math.max(180, W - this.safeLeft - this.safeRight - padX * 2);
    const playH = Math.max(160, H - this.safeTop - this.safeBottom - padY * 2);

    // Reserve clean space on right for Smokey on wide screens so he stands beside the cabinet with ZERO overlap over column 6!
    const showSideMascot = !isMobilePortrait && playW >= 540;
    const frameAspect =
      Math.max(1, this.cabinetFrameSprite.texture.width) /
      Math.max(1, this.cabinetFrameSprite.texture.height); // ~1.138
    const mascotAspect =
      Math.max(1, this.mascotSprite?.texture.width ?? 571) /
      Math.max(1, this.mascotSprite?.texture.height ?? 680); // ~0.84

    let frameH = playH;
    let frameW = frameH * frameAspect;
    let mascotTargetH = 0;
    let mascotTargetW = 0;

    if (showSideMascot) {
      // Mascot height is 66% of cabinet height, sitting cleanly to the right of the brass frame
      const combinedAspect = frameAspect + 0.66 * mascotAspect + 0.03;
      frameH = Math.min(playH, playW / combinedAspect);
      frameW = frameH * frameAspect;
      mascotTargetH = frameH * 0.66;
      mascotTargetW = mascotTargetH * mascotAspect;
    } else if (frameW > playW) {
      frameW = playW;
      frameH = frameW / frameAspect;
    }

    const totalGroupW = frameW + (showSideMascot ? mascotTargetW + 6 : 0);
    const frameX = playLeft + (playW - totalGroupW) * 0.5;
    const frameY = isMobilePortrait
      ? playTop + Math.max(8, (playH - frameH) * 0.34)
      : playTop + (playH - frameH) * 0.5;

    this.cabinetFrameSprite.position.set(frameX, frameY);
    this.cabinetFrameSprite.width = frameW;
    this.cabinetFrameSprite.height = frameH;

    // 3. Exact 6x5 inner reel window
    const boardRect: LeBanditBoardRect = {
      x: frameX + frameW * FRAME_WIN_LEFT,
      y: frameY + frameH * FRAME_WIN_TOP,
      width: frameW * FRAME_WIN_W,
      height: frameH * FRAME_WIN_H,
    };

    this.reelWellGfx.clear();
    this.reelWellGfx
      .roundRect(boardRect.x - 3, boardRect.y - 3, boardRect.width + 6, boardRect.height + 6, 6)
      .fill({ color: 0x161411, alpha: 0.98 });

    this.gridRenderer.setLayout(boardRect);

    // 4. Position Smokey the Raccoon Bandit cleanly beside the cabinet (or below-right on tall Mobile Portrait!)
    if (this.mascotContainer && this.mascotSprite) {
      if (showSideMascot) {
        this.mascotContainer.visible = true;
        const sc = mascotTargetH / Math.max(1, this.mascotSprite.texture.height);
        this.mascotBaseScale = sc;
        // Left edge of Smokey starts flush outside the right brass frame border (ZERO overlap with column 6!)
        this.mascotBaseX = frameX + frameW + mascotTargetW * 0.52 + 4;
        this.mascotBaseY = frameY + frameH + 6;
        this.mascotContainer.scale.set(sc);
        this.mascotContainer.position.set(this.mascotBaseX, this.mascotBaseY);
      } else {
        // Tall Mobile Portrait: show Smokey standing cleanly in the lower-right alley below the frame
        const belowSpace = playTop + playH - (frameY + frameH);
        const showPortraitMascot = isMobilePortrait && belowSpace >= 95;
        this.mascotContainer.visible = showPortraitMascot;
        if (showPortraitMascot) {
          const pH = Math.min(belowSpace * 0.96, 165);
          const sc = pH / Math.max(1, this.mascotSprite.texture.height);
          const pW = this.mascotSprite.texture.width * sc;
          this.mascotBaseScale = sc;
          this.mascotBaseX = Math.min(W - pW * 0.5 - 6, frameX + frameW - pW * 0.42);
          this.mascotBaseY = playTop + playH + 4;
          this.mascotContainer.scale.set(sc);
          this.mascotContainer.position.set(this.mascotBaseX, this.mascotBaseY);
        }
      }
    }
  }

  public setGoldenSquares(matrix: boolean[][]): void {
    this.gridRenderer?.setGoldenSquares(matrix, false);
  }

  public setFreeSpinMode(active: boolean): void {
    if (this.fsModeOverlay) {
      gsap.to(this.fsModeOverlay, { alpha: active ? 1 : 0, duration: 0.45 });
    }
  }

  public triggerCelebrationShake(intensity = 7): void {
    this.shakeCabinet(intensity);
    this.triggerMascotMood('big_win');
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

  public async playSpin(
    result: LeBanditSpinResult,
    turbo: boolean,
    callbacks?: LeBanditPlaybackCallbacks
  ): Promise<void> {
    if (!this.gridRenderer) return;
    await this.gridRenderer.playSpin(result, turbo, {
      ...callbacks,
      onMascotMood: (mood) => {
        this.triggerMascotMood(mood);
        callbacks?.onMascotMood?.(mood);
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
    this.mascotTween?.kill();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.gridRenderer?.destroy();
    this.effects?.destroy();
    this.app?.destroy(true);
    this.app = null;
  }
}
