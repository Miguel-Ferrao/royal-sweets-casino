import { stopStageTweens } from '../../../core/challenges/stopStageTweens';
import gsap from 'gsap';
import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  ZVH_BG_URLS,
  ZVH_CABINET_METRICS,
  ZVH_CABINET_URLS,
  ZVH_EXP_WILD_BATTLE_URL,
  ZVH_GOD_URLS,
  ZVH_SPRITE_URLS,
} from '../assets';
import type { GodMode, ZvhSymbolId } from '../config/symbols';
import type {
  StickyExpandingWild,
  ZvhSpinResult,
} from '../engine/ZeusVsHadesEngine';
import { EffectsLayer } from './EffectsLayer';
import {
  GridRenderer,
  type GodReaction,
  type ZvhBoardRect,
  type ZvhPlaybackCallbacks,
} from './GridRenderer';

interface AmbientParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  phase: number;
}

/**
 * Dual-Mode WebGL PixiJS v8 Stage for "Zeus vs Hades – Gods of War":
 * - Seamless live switching between OLYMPUS (marble temples, electric blue lightning, Zeus)
 *   and HADES (volcanic underworld, molten lava embers, Hades)
 * - Desktop cabinet comfortably fills ~85–87% of usable vertical height between top & bottom bars
 *   without overlapping the left side panel
 * - Responsive Mobile Portrait & Mobile Landscape support
 */
export class PixiStage {
  private readonly hostEl: HTMLElement;
  private app: Application | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private rootContainer = new Container();
  private bgOlympusSprite: Sprite | null = null;
  private bgHadesSprite: Sprite | null = null;
  private ambientLayer = new Container();
  private lightningFlashGfx = new Graphics();
  private fsMoodOverlay = new Graphics();

  private godContainer = new Container();
  private godAuraGfx = new Graphics();
  private godZeusSprite: Sprite | null = null;
  private godHadesSprite: Sprite | null = null;
  private godBaseScale = 1;
  private godBaseX = 0;
  private godBaseY = 0;
  private godTween: gsap.core.Timeline | null = null;

  private cabinetOlympusSprite: Sprite | null = null;
  private cabinetHadesSprite: Sprite | null = null;

  private gridRenderer: GridRenderer | null = null;
  private effects: EffectsLayer | null = null;

  private mode: GodMode = 'olympus';
  private ambientTime = 0;
  private lightningCooldown = 2.4;
  private motes: AmbientParticle[] = [];

  private safeTop = 50;
  private safeBottom = 86;
  private safeLeft = 204;
  private safeRight = 0;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  public async init(initialGrid: ZvhSymbolId[][], initialMode: GodMode = 'olympus'): Promise<void> {
    this.mode = initialMode;

    const app = new Application();
    await app.init({
      resizeTo: this.hostEl,
      backgroundColor: initialMode === 'olympus' ? 0x0e1d38 : 0x1e0908,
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

    // Load all dual-mode worlds, cabinets, gods, battle banner, and sprites in parallel!
    const symKeys = Object.keys(ZVH_SPRITE_URLS.olympus) as ZvhSymbolId[];
    const uniqueUrls = new Set<string>([
      ZVH_BG_URLS.olympus,
      ZVH_BG_URLS.hades,
      ZVH_CABINET_URLS.olympus,
      ZVH_CABINET_URLS.hades,
      ZVH_GOD_URLS.olympus,
      ZVH_GOD_URLS.hades,
      ZVH_EXP_WILD_BATTLE_URL,
      ...symKeys.map((k) => ZVH_SPRITE_URLS.olympus[k]),
      ...symKeys.map((k) => ZVH_SPRITE_URLS.hades[k]),
    ]);

    const loadedMap = new Map<string, Texture>();
    await Promise.all(
      Array.from(uniqueUrls).map(async (url) => {
        const tex = await Assets.load<Texture>(url);
        loadedMap.set(url, tex);
      })
    );
    if (this.destroyed) return;

    const getTex = (url: string) => loadedMap.get(url)!;

    this.bgOlympusSprite = new Sprite(getTex(ZVH_BG_URLS.olympus));
    this.bgOlympusSprite.anchor.set(0.5);

    this.bgHadesSprite = new Sprite(getTex(ZVH_BG_URLS.hades));
    this.bgHadesSprite.anchor.set(0.5);

    this.cabinetOlympusSprite = new Sprite(getTex(ZVH_CABINET_URLS.olympus));
    this.cabinetOlympusSprite.anchor.set(0, 0);

    this.cabinetHadesSprite = new Sprite(getTex(ZVH_CABINET_URLS.hades));
    this.cabinetHadesSprite.anchor.set(0, 0);

    this.godZeusSprite = new Sprite(getTex(ZVH_GOD_URLS.olympus));
    this.godZeusSprite.anchor.set(0.5, 1);

    this.godHadesSprite = new Sprite(getTex(ZVH_GOD_URLS.hades));
    this.godHadesSprite.anchor.set(0.5, 1);

    this.godAuraGfx.alpha = 0;
    this.godContainer.addChild(this.godAuraGfx, this.godZeusSprite, this.godHadesSprite);

    const symTextures: Record<GodMode, Record<ZvhSymbolId, Texture>> = {
      olympus: {} as Record<ZvhSymbolId, Texture>,
      hades: {} as Record<ZvhSymbolId, Texture>,
    };
    for (const k of symKeys) {
      symTextures.olympus[k] = getTex(ZVH_SPRITE_URLS.olympus[k]);
      symTextures.hades[k] = getTex(ZVH_SPRITE_URLS.hades[k]);
    }

    this.effects = new EffectsLayer();
    this.effects.setShakeHandler((intensity) => this.triggerShake(intensity));
    this.gridRenderer = new GridRenderer(symTextures, getTex(ZVH_EXP_WILD_BATTLE_URL), this.effects);
    this.gridRenderer.setMode(initialMode);

    this.lightningFlashGfx.alpha = 0;
    this.fsMoodOverlay.visible = false;

    this.rootContainer.addChild(
      this.bgOlympusSprite,
      this.bgHadesSprite,
      this.ambientLayer,
      this.lightningFlashGfx,
      this.fsMoodOverlay,
      this.godContainer,
      this.gridRenderer.container,
      this.cabinetOlympusSprite,
      this.cabinetHadesSprite,
      this.effects.container
    );
    app.stage.addChild(this.rootContainer);

    this.rebuildAmbientMotes();
    this.applyModeVisibility(false);
    this.gridRenderer.renderImmediateGrid(initialGrid);
    this.handleResize();

    app.ticker.add((ticker) => {
      const dt = Math.min(0.05, ticker.deltaMS / 1000);
      this.updateAmbientAndGod(dt);
      this.effects?.update(dt);
      this.gridRenderer?.updateIdle(dt);
    });

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed && this.app) {
        this.app.resize();
        this.handleResize();
      }
    });
    this.resizeObserver.observe(this.hostEl);
  }

  private rebuildAmbientMotes(): void {
    for (const m of this.motes) m.gfx.destroy();
    this.motes = [];
    const isOly = this.mode === 'olympus';
    const count = 28;
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const r = 1.6 + Math.random() * 2.8;
      const col = isOly
        ? i % 2 === 0
          ? 0xbae6fd
          : 0xfef08a
        : i % 2 === 0
          ? 0xf97316
          : 0xfef08a;
      g.circle(0, 0, r).fill({ color: col, alpha: 0.65 });
      g.position.set(Math.random() * 1280, Math.random() * 720);
      this.ambientLayer.addChild(g);
      this.motes.push({
        gfx: g,
        vx: (Math.random() - 0.5) * (isOly ? 16 : 26),
        vy: isOly ? -(6 + Math.random() * 14) : -(24 + Math.random() * 44),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private applyModeVisibility(animate: boolean): void {
    const isOly = this.mode === 'olympus';
    if (animate) {
      if (this.bgOlympusSprite && this.bgHadesSprite) {
        gsap.to(this.bgOlympusSprite, { alpha: isOly ? 1 : 0, duration: 0.42, ease: 'power2.out' });
        gsap.to(this.bgHadesSprite, { alpha: isOly ? 0 : 1, duration: 0.42, ease: 'power2.out' });
      }
      if (this.cabinetOlympusSprite && this.cabinetHadesSprite) {
        gsap.to(this.cabinetOlympusSprite, { alpha: isOly ? 1 : 0, duration: 0.36 });
        gsap.to(this.cabinetHadesSprite, { alpha: isOly ? 0 : 1, duration: 0.36 });
      }
      if (this.godZeusSprite && this.godHadesSprite) {
        this.godZeusSprite.visible = isOly;
        this.godHadesSprite.visible = !isOly;
        gsap.fromTo(this.godContainer, { alpha: 0.2 }, { alpha: 1, duration: 0.35 });
      }
    } else {
      if (this.bgOlympusSprite) this.bgOlympusSprite.alpha = isOly ? 1 : 0;
      if (this.bgHadesSprite) this.bgHadesSprite.alpha = isOly ? 0 : 1;
      if (this.cabinetOlympusSprite) this.cabinetOlympusSprite.alpha = isOly ? 1 : 0;
      if (this.cabinetHadesSprite) this.cabinetHadesSprite.alpha = isOly ? 0 : 1;
      if (this.godZeusSprite) this.godZeusSprite.visible = isOly;
      if (this.godHadesSprite) this.godHadesSprite.visible = !isOly;
    }

    this.godAuraGfx.clear();
    this.godAuraGfx
      .circle(0, -480, 220)
      .fill({ color: isOly ? 0x38bdf8 : 0xf97316, alpha: 0.34 });
  }

  public setMode(mode: GodMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.gridRenderer?.setMode(mode);
    this.rebuildAmbientMotes();
    this.applyModeVisibility(true);
    this.handleResize();
  }

  public setFreeSpinMode(active: boolean): void {
    this.fsMoodOverlay.visible = active;
    this.handleResize();
  }

  public syncStickyWilds(sticky: Partial<Record<number, StickyExpandingWild>>): void {
    this.gridRenderer?.syncStickyWilds(sticky);
  }

  public clearExpandedBanners(): void {
    this.gridRenderer?.clearExpandedBanners();
  }

  public setSafeInsets(topPx: number, bottomPx: number, leftPx = 0, rightPx = 0): void {
    this.safeTop = Math.max(0, Math.round(topPx));
    this.safeBottom = Math.max(0, Math.round(bottomPx));
    this.safeLeft = Math.max(0, Math.round(leftPx));
    this.safeRight = Math.max(0, Math.round(rightPx));
    this.handleResize();
  }

  public handleResize(): void {
    if (!this.app || !this.gridRenderer || !this.effects) return;

    const W = Math.max(240, this.app.screen.width);
    const H = Math.max(240, this.app.screen.height);

    // 1. Cover-fit both dual-mode worlds seamlessly
    for (const bg of [this.bgOlympusSprite, this.bgHadesSprite]) {
      if (!bg) continue;
      const sc = Math.max(
        W / Math.max(1, bg.texture.width),
        H / Math.max(1, bg.texture.height)
      ) * 1.03;
      bg.scale.set(sc);
      bg.position.set(W * 0.5, H * 0.5);
    }

    this.lightningFlashGfx.clear();
    this.lightningFlashGfx
      .rect(0, 0, W, H)
      .fill({ color: this.mode === 'olympus' ? 0x7dd3fc : 0xf97316, alpha: 0.22 });

    this.fsMoodOverlay.clear();
    this.fsMoodOverlay
      .rect(0, 0, W, H)
      .fill({ color: this.mode === 'olympus' ? 0x1d4ed8 : 0x991b1b, alpha: 0.16 });

    this.effects.setStageSize(W, H);

    // 2. Responsive safe play zone (Desktop 82–88% height + Mobile Portrait + Mobile Landscape)
    const isMobileLandscape = W > H && H <= 520;
    const isMobilePortrait = W < 640 && H >= W;

    const playLeft = this.safeLeft;
    const playW = Math.max(220, W - this.safeLeft - this.safeRight);
    const playTop = this.safeTop;
    const playH = Math.max(180, H - this.safeTop - this.safeBottom);

    const cabAspect = ZVH_CABINET_METRICS.width / ZVH_CABINET_METRICS.height; // ~1.123
    const activeGodTex =
      this.mode === 'olympus' ? this.godZeusSprite?.texture : this.godHadesSprite?.texture;
    const godAspect =
      Math.max(1, activeGodTex?.width ?? 360) / Math.max(1, activeGodTex?.height ?? 575); // ~0.626

    let cabH: number;
    let cabW: number;
    let cabX: number;
    let cabY: number;
    let showGodBeside = false;
    let godTargetH = 0;
    let godTargetW = 0;

    if (isMobilePortrait) {
      // Mobile Portrait: nearly full-width 5x5 cabinet (~96% screen width)
      const padX = 6;
      const maxCabW = Math.max(220, playW - padX * 2);
      const maxCabH = Math.max(220, playH * 0.88);
      cabW = maxCabW;
      cabH = cabW / cabAspect;
      if (cabH > maxCabH) {
        cabH = maxCabH;
        cabW = cabH * cabAspect;
      }
      cabX = Math.round(playLeft + (playW - cabW) * 0.5);
      cabY = Math.round(playTop + Math.max(8, (playH - cabH) * 0.42));
    } else if (isMobileLandscape) {
      // Mobile Landscape: ~95% height cabinet cleanly inside safe play zone
      const padX = 8;
      const maxCabW = Math.max(220, playW - padX * 2);
      const maxCabH = Math.max(180, playH - 8);
      cabH = maxCabH;
      cabW = cabH * cabAspect;
      if (cabW > maxCabW) {
        cabW = maxCabW;
        cabH = cabW / cabAspect;
      }
      // Show God beside cabinet if wide enough
      const availForGod = playW - cabW - 24;
      if (availForGod >= 115) {
        showGodBeside = true;
        godTargetH = Math.min(playH - 10, cabH * 0.94);
        godTargetW = Math.min(availForGod, godTargetH * godAspect);
        godTargetH = godTargetW / godAspect;
      }
      const totalGroupW = cabW + (showGodBeside ? godTargetW + 10 : 0);
      const groupLeft = playLeft + (playW - totalGroupW) * 0.5;
      cabX = Math.round(
        showGodBeside && this.mode === 'olympus' ? groupLeft + godTargetW + 10 : groupLeft
      );
      cabY = Math.round(playTop + (playH - cabH) * 0.5);
    } else {
      // Desktop: Cabinet fills ~86% of usable vertical height with full-body Zeus/Hades standing
      // heroically beside the cabinet (left in Olympus, right in Hades), head-to-feet unclipped.
      const sideMargin = 16;
      const availW = Math.max(280, playW - sideMargin * 2);
      const targetCabH = Math.round(playH * 0.865);
      cabH = targetCabH;
      cabW = cabH * cabAspect;

      if (cabW > availW) {
        cabW = availW;
        cabH = cabW / cabAspect;
      }

      // Check room for full-body Zeus/Hades god beside the cabinet without shrinking cabinet below 82% playH
      const minCabH = Math.round(playH * 0.82);
      const maxGodH = Math.max(160, playH - 18);
      const desiredGodH = Math.min(maxGodH, cabH * 0.96);
      const desiredGodW = desiredGodH * godAspect;

      if (cabW + desiredGodW + 18 <= availW) {
        showGodBeside = true;
        godTargetH = desiredGodH;
        godTargetW = desiredGodW;
      } else {
        const combinedAspect = cabAspect + 0.90 * godAspect;
        const fitH = (availW - 18) / combinedAspect;
        if (fitH >= minCabH) {
          cabH = Math.round(fitH);
          cabW = cabH * cabAspect;
          showGodBeside = true;
          godTargetH = Math.min(maxGodH, cabH * 0.90);
          godTargetW = godTargetH * godAspect;
        }
      }

      const totalGroupW = cabW + (showGodBeside ? godTargetW + 14 : 0);
      const groupLeft = Math.round(playLeft + (playW - totalGroupW) * 0.5);
      cabX =
        showGodBeside && this.mode === 'olympus'
          ? Math.round(groupLeft + godTargetW + 14)
          : groupLeft;
      cabY = Math.round(playTop + (playH - cabH) * 0.5);
    }

    for (const cab of [this.cabinetOlympusSprite, this.cabinetHadesSprite]) {
      if (!cab) continue;
      cab.position.set(cabX, cabY);
      cab.width = cabW;
      cab.height = cabH;
    }

    // 3. Map inner 5x5 reel window precisely from cabinet metrics
    const winM = ZVH_CABINET_METRICS.window;
    const boardRect: ZvhBoardRect = {
      x: Math.round(cabX + winM.x * cabW),
      y: Math.round(cabY + winM.y * cabH),
      width: Math.round(winM.w * cabW),
      height: Math.round(winM.h * cabH),
    };
    this.gridRenderer.setLayout(boardRect);

    // 4. Position full-body Zeus (Olympus) or Hades (Hades) grounded on feet inside safe play zone
    if (showGodBeside && activeGodTex) {
      this.godContainer.visible = true;
      const sc = godTargetH / Math.max(1, activeGodTex.height);
      this.godBaseScale = sc;
      const minX = playLeft + godTargetW * 0.5 + 6;
      const maxX = W - this.safeRight - godTargetW * 0.5 - 6;
      this.godBaseX =
        this.mode === 'olympus'
          ? Math.max(minX, cabX - godTargetW * 0.5 - 8)
          : Math.min(maxX, cabX + cabW + godTargetW * 0.5 + 8);
      // Anchor is (0.5, 1) (feet): align cleanly with cabinet bottom & always keep full boots above bottom bar
      this.godBaseY = Math.round(Math.min(playTop + playH - 8, cabY + cabH + 4));
      this.godContainer.position.set(this.godBaseX, this.godBaseY);
      this.godContainer.scale.set(sc);
    } else if (isMobilePortrait && activeGodTex && playTop + playH - (cabY + cabH) >= 95) {
      // On tall Mobile Portrait, tuck active god cleanly below-right beneath the cabinet!
      this.godContainer.visible = true;
      const belowSpace = playTop + playH - (cabY + cabH) - 6;
      const gH = Math.min(belowSpace, 175);
      const sc = gH / Math.max(1, activeGodTex.height);
      const gW = activeGodTex.width * sc;
      this.godBaseScale = sc;
      this.godBaseX = Math.min(W - gW * 0.5 - 8, cabX + cabW - gW * 0.45);
      this.godBaseY = Math.round(playTop + playH - 4);
      this.godContainer.position.set(this.godBaseX, this.godBaseY);
      this.godContainer.scale.set(sc);
    } else {
      this.godContainer.visible = false;
    }
  }

  private updateAmbientAndGod(dt: number): void {
    if (!this.app) return;
    this.ambientTime += dt;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const isOly = this.mode === 'olympus';

    for (const m of this.motes) {
      m.phase += dt * (isOly ? 1.8 : 2.8);
      m.gfx.x += (m.vx + Math.sin(m.phase) * (isOly ? 8 : 16)) * dt;
      m.gfx.y += m.vy * dt;
      m.gfx.alpha = 0.22 + 0.52 * Math.abs(Math.sin(m.phase));
      if (m.gfx.y < -12) {
        m.gfx.y = H + 12;
        m.gfx.x = Math.random() * W;
      }
    }

    // Subtle atmospheric lightning flash (Olympus) or volcanic lava surge (Hades)
    this.lightningCooldown -= dt;
    if (this.lightningCooldown <= 0) {
      this.lightningCooldown = isOly ? 3.5 + Math.random() * 4.5 : 2.8 + Math.random() * 3.8;
      gsap.killTweensOf(this.lightningFlashGfx);
      gsap.fromTo(
        this.lightningFlashGfx,
        { alpha: isOly ? 0.48 : 0.22 },
        { alpha: 0, duration: isOly ? 0.35 : 0.85, ease: 'power2.out' }
      );
    }

    // Heroic breathing idle animation anchored at feet (boots stay grounded, never clipped below bar)
    if (this.godContainer.visible && (!this.godTween || !this.godTween.isActive())) {
      const breath = Math.sin(this.ambientTime * 2.1);
      this.godContainer.scale.set(
        this.godBaseScale * (1 - breath * 0.008),
        this.godBaseScale * (1 + breath * 0.016)
      );
      this.godContainer.y = this.godBaseY;
    }
  }

  public triggerGodReaction(reaction: GodReaction): void {
    if (!this.godContainer.visible) return;
    this.godTween?.kill();
    const s = this.godBaseScale;
    const by = this.godBaseY;
    const tl = gsap.timeline();
    this.godTween = tl;

    if (reaction === 'win') {
      gsap.fromTo(this.godAuraGfx, { alpha: 0.75 }, { alpha: 0, duration: 0.8 });
      tl.to(this.godContainer, { y: by - 16, duration: 0.18, ease: 'power2.out' })
        .to(this.godContainer.scale, { x: s * 1.06, y: s * 1.06, duration: 0.18 }, '<')
        .to(this.godContainer, { y: by, duration: 0.26, ease: 'bounce.out' })
        .to(this.godContainer.scale, { x: s, y: s, duration: 0.2 }, '<');
    } else if (reaction === 'battle' || reaction === 'big_win') {
      gsap.fromTo(this.godAuraGfx, { alpha: 1 }, { alpha: 0, duration: 1.25 });
      tl.to(this.godContainer, { y: by - 26, duration: 0.2, ease: 'power2.out' })
        .to(this.godContainer.scale, { x: s * 1.11, y: s * 1.11, duration: 0.2 }, '<')
        .to(this.godContainer, { y: by, duration: 0.3, ease: 'bounce.out' })
        .to(this.godContainer.scale, { x: s, y: s, duration: 0.24 }, '<');
    }
  }

  public triggerShake(intensity = 6): void {
    gsap.killTweensOf(this.rootContainer);
    const tl = gsap.timeline();
    for (let i = 0; i < 6; i++) {
      const f = 1 - i / 6;
      tl.to(this.rootContainer, {
        x: (Math.random() - 0.5) * intensity * 2 * f,
        y: (Math.random() - 0.5) * intensity * 1.6 * f,
        duration: 0.04,
      });
    }
    tl.to(this.rootContainer, { x: 0, y: 0, duration: 0.05 });
  }

  public async playSpin(
    result: ZvhSpinResult,
    turbo: boolean,
    isFreeSpin: boolean,
    callbacks?: ZvhPlaybackCallbacks
  ): Promise<void> {
    if (!this.gridRenderer) return;
    await this.gridRenderer.playSpin(result, turbo, isFreeSpin, {
      ...callbacks,
      onGodReaction: (r) => {
        this.triggerGodReaction(r);
        callbacks?.onGodReaction?.(r);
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
    this.godTween?.kill();
    gsap.killTweensOf(this.rootContainer);
    this.resizeObserver?.disconnect();
    this.gridRenderer?.destroy();
    this.effects?.destroy();
    this.app?.destroy(true);
    this.app = null;
  }
}
