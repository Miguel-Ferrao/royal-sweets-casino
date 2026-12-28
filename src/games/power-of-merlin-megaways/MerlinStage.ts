import { stopStageTweens } from '../../core/challenges/stopStageTweens';
import gsap from 'gsap';
import { Howl } from 'howler';
import thunderUrl from './assets/thunder.wav';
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
import { audioManager } from '../../core/audio/audioManager';
import { formatCompactCoins } from '../../core/types/game';
import { MERLIN_STAGE_ASSETS, MERLIN_SPRITE_URLS } from './assets';
import { EffectsLayer, type Point2D } from './EffectsLayer';
import { MERLIN_MAX_WAYS, MERLIN_REELS, MERLIN_RETRIGGER_SCATTERS, MERLIN_TRACKER_SLOTS } from './mathConfig';
import type {
  MerlinCascadeStep,
  MerlinLightningStrike,
  MerlinSpinTimeline,
} from './MerlinEngine';
import { ALL_MERLIN_SYMBOLS, MERLIN_SYMBOLS, type MerlinSymbolId } from './symbols';

export interface MerlinStageCallbacks {
  onMegawaysReveal?: (ways: number) => void;
  onLightningStrike?: (strike: MerlinLightningStrike) => void;
  onMultiplierChange?: (multiplier: number) => void;
  onCascadeWin?: (step: MerlinCascadeStep) => void;
  onScatterTease?: (count: number) => void;
  onMaxMegawaysAnticipation?: () => void;
}

/**
 * Measured normalized window bounds of `cabinet-frame.webp` (902x789 trimmed):
 * left=0.1009, top=0.2370, right=0.9002, bottom=0.8771
 */
const CABINET_WINDOW = {
  left: 0.102,
  top: 0.238,
  right: 0.898,
  bottom: 0.876,
};

const CABINET_ASPECT = 902 / 789; // ~1.1432

interface SymbolNode {
  container: Container;
  sprite: Sprite;
  glow: Graphics;
  symbol: MerlinSymbolId;
}

/**
 * Full PixiJS v8 WebGL stage for Power of Merlin Megaways:
 * - 6 dynamic vertical reels (2..7 outer, 2..6 inner) + 1 top horizontal tracker reel (cols 2..5)
 * - Ornate carved wood/gold/crystal cabinet filling ~92%-96% of Desktop usable height
 * - Static full-body Merlin with a pulsing staff crystal
 * - Guaranteed Promise.all reel + tracker synchronization & deterministic snap
 */
export class MerlinStage {
  private host: HTMLElement;
  private app: Application | null = null;
  private destroyed = false;

  private textures = new Map<MerlinSymbolId, Texture>();
  private stormTexture: Texture | null = null;
  private readonly runes = new Graphics();
  private readonly thunder = new Howl({ src: [thunderUrl], preload: false });
  private playing = false;
  private skipping = false;
  private readonly moving = new Set<gsap.core.Tween>();
  private wake?: () => void;
  private bgTexture: Texture | null = null;
  private cabinetTexture: Texture | null = null;
  private merlinCharTexture: Texture | null = null;

  private bgSprite: Sprite | null = null;
  private bgVignette = new Graphics();
  private merlinSprite: Sprite | null = null;
  private merlinAura = new Graphics();
  private maxFrame = new Graphics();
  private counterTween?: gsap.core.Tween;
  private winTween?: gsap.core.Tween;

  private cabinetGroup = new Container();
  private boardBackdrop = new Graphics();
  private trackerBackdrop = new Graphics();
  private dividersGfx = new Graphics();
  private verticalContainer = new Container();
  private verticalMask = new Graphics();
  private trackerContainer = new Container();
  private trackerMask = new Graphics();
  private cabinetFrameSprite: Sprite | null = null;

  private megawaysText: Text | null = null;
  private fsMultBadge = new Container();
  private fsMultBg = new Graphics();
  private fsMultText: Text | null = null;
  private winBannerContainer = new Container();
  private winBannerBg = new Graphics();
  private winBannerText: Text | null = null;

  private effects = new EffectsLayer();

  // Current board state & nodes
  private verticalHeights: number[] = [4, 4, 4, 4, 4, 4];
  private verticalNodes: SymbolNode[][] = Array.from({ length: MERLIN_REELS }, () => []);
  private trackerNodes: SymbolNode[] = [];

  // Cached layout geometry in stage coordinates
  private winRect = { x: 200, y: 100, w: 720, h: 520 };
  private trackerRect = { x: 320, y: 100, w: 480, h: 86 };
  private vertRect = { x: 200, y: 192, w: 720, h: 428 };
  private colW = 120;

  private isFreeSpinMode = false;
  private currentFsMult = 1;
  private isMaxGrid = false;
  private teaseFromCol: number | null = null;
  private shake: gsap.core.Timeline | null = null;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private animTime = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  async init(): Promise<void> {
    const app = new Application();
    const width = Math.max(1, this.host.clientWidth || window.innerWidth);
    const height = Math.max(1, this.host.clientHeight || window.innerHeight);

    await app.init({
      width,
      height,
      backgroundColor: 0x070a16,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      powerPreference: 'high-performance',
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    this.host.innerHTML = '';
    this.host.appendChild(app.canvas as HTMLCanvasElement);
    (app.canvas as HTMLCanvasElement).style.display = 'block';
    (app.canvas as HTMLCanvasElement).style.width = '100%';
    (app.canvas as HTMLCanvasElement).style.height = '100%';

    // Load all 13 symbol textures + chamber and storm + cabinet frame + Merlin character
    await this.loadAllTextures();
    if (this.destroyed) return;

    app.canvas.addEventListener('pointerdown', () => this.requestSkip());
    this.thunder.load();
    this.buildSceneGraph();
    this.seedInitialIdleBoard();
    this.handleResize();

    app.ticker.add((ticker) => {
      if (this.destroyed) return;
      const dt = ticker.deltaMS / 1000;
      this.animTime += dt;
      this.effects.tick(dt);
      this.animateIdleElements();
    });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);
  }

  private async loadAllTextures(): Promise<void> {
    const loadOne = async (url: string): Promise<Texture> => {
      const tex = await Assets.load<Texture>(url);
      return tex;
    };

    const [bgTex, stormTex, cabTex, charTex, ...symTexList] = await Promise.all([
      loadOne(MERLIN_STAGE_ASSETS.bgChamberUrl),
      loadOne(MERLIN_STAGE_ASSETS.bgStormUrl),
      loadOne(MERLIN_STAGE_ASSETS.cabinetFrameUrl),
      loadOne(MERLIN_STAGE_ASSETS.merlinCharUrl),
      ...ALL_MERLIN_SYMBOLS.map((sym) => loadOne(MERLIN_SPRITE_URLS[sym])),
    ]);

    this.bgTexture = bgTex;
    this.stormTexture = stormTex;
    this.cabinetTexture = cabTex;
    this.merlinCharTexture = charTex;
    ALL_MERLIN_SYMBOLS.forEach((sym, i) => {
      this.textures.set(sym, symTexList[i]);
    });
  }

  private buildSceneGraph(): void {
    const stage = this.app!.stage;

    // 1. Arcane chamber background + subtle depth vignette
    if (this.bgTexture) {
      this.bgSprite = new Sprite(this.bgTexture);
      this.bgSprite.anchor.set(0.5);
      stage.addChild(this.bgSprite);
    }
    stage.addChild(this.bgVignette);

    // 2. Floating fireflies behind cabinet
    stage.addChild(this.effects.ambientContainer);

    // 3. Cabinet & Masked Reels + Top Horizontal Tracker
    this.cabinetGroup.addChild(this.boardBackdrop);
    this.cabinetGroup.addChild(this.trackerBackdrop);
    this.cabinetGroup.addChild(this.dividersGfx);

    this.verticalContainer.mask = this.verticalMask;
    this.cabinetGroup.addChild(this.verticalMask);
    this.cabinetGroup.addChild(this.verticalContainer);

    this.trackerContainer.mask = this.trackerMask;
    this.cabinetGroup.addChild(this.trackerMask);
    this.cabinetGroup.addChild(this.trackerContainer);

    if (this.cabinetTexture) {
      this.cabinetFrameSprite = new Sprite(this.cabinetTexture);
      this.cabinetGroup.addChild(this.cabinetFrameSprite);
    }

    this.cabinetGroup.addChild(this.runes);

    // Dynamic MEGAWAYS Counter centered inside the top crest bar of the cabinet frame
    this.megawaysText = new Text({
      text: '16.384 MEGAWAYS',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        letterSpacing: 1.2,
        fill: '#FFE484',
        stroke: { color: '#1B102E', width: 5 },
        dropShadow: {
          color: '#000000',
          blur: 6,
          distance: 2,
          alpha: 0.8,
        },
      }),
    });
    this.megawaysText.anchor.set(0.5);
    this.cabinetGroup.addChild(this.megawaysText);

    // Free Spins Global Multiplier Badge (shown cleanly in top-left corner of tracker row during FS)
    this.fsMultText = new Text({
      text: '×1',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 24,
        fontWeight: '900',
        fill: '#7DF9FF',
        stroke: { color: '#130D2E', width: 5 },
      }),
    });
    this.fsMultText.anchor.set(0.5);
    this.fsMultBadge.addChild(this.fsMultBg, this.fsMultText);
    this.fsMultBadge.visible = false;
    this.cabinetGroup.addChild(this.fsMultBadge);

    // Integrated Machine Win Banner along bottom frame trim
    this.winBannerText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: '#FFE484',
        stroke: { color: '#120B24', width: 5 },
      }),
    });
    this.winBannerText.anchor.set(0.5);
    this.winBannerContainer.addChild(this.winBannerBg);
    this.winBannerContainer.addChild(this.winBannerText);
    this.winBannerContainer.visible = false;
    this.cabinetGroup.addChild(this.winBannerContainer);

    stage.addChild(this.cabinetGroup);

    // 4. The staff glow sits above the fixed character.
    stage.addChild(this.maxFrame);
    if (this.merlinCharTexture) {
      this.merlinSprite = new Sprite(this.merlinCharTexture);
      this.merlinSprite.anchor.set(0.5, 1.0); // Feet flush on bottom: 0!
      stage.addChild(this.merlinSprite, this.merlinAura);
    }

    // 5. Top VFX Overlay (Lightning arcs, win bursts, floating wins, anticipation)
    stage.addChild(this.effects.overlayContainer);
  }

  private createSymbolNode(symbol: MerlinSymbolId): SymbolNode {
    const container = new Container();
    const glow = new Graphics();
    const tex = this.textures.get(symbol) ?? Texture.WHITE;
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5);
    container.addChild(glow);
    container.addChild(sprite);
    return { container, sprite, glow, symbol };
  }

  private setNodeSymbol(node: SymbolNode, symbol: MerlinSymbolId): void {
    node.symbol = symbol;
    node.sprite.texture = this.textures.get(symbol) ?? Texture.WHITE;
  }

  private seedInitialIdleBoard(): void {
    const sampleCols: MerlinSymbolId[][] = [
      ['merlin', 'ace', 'potion', 'king'],
      ['owl', 'queen', 'staff', 'jack'],
      ['staff', 'wild', 'ten', 'merlin'],
      ['potion', 'nine', 'owl', 'ace'],
      ['king', 'merlin', 'jack', 'queen'],
      ['ace', 'staff', 'ten', 'owl'],
    ];
    const sampleTracker: MerlinSymbolId[] = ['wild', 'lightning', 'merlin', 'owl'];
    this.verticalHeights = [4, 4, 4, 4, 4, 4];
    this.rebuildBoardNodes(sampleCols, sampleTracker);
    this.updateMegawaysDisplay(4 * 5 * 5 * 5 * 5 * 4);
  }

  private clearAllBoardNodes(): void {
    gsap.killTweensOf(this.verticalContainer.children);
    gsap.killTweensOf(this.trackerContainer.children);
    for (const col of this.verticalNodes) {
      for (const n of col) {
        gsap.killTweensOf(n.container);
        gsap.killTweensOf(n.container.scale);
        gsap.killTweensOf(n.sprite);
        n.container.destroy({ children: true });
      }
    }
    for (const n of this.trackerNodes) {
      gsap.killTweensOf(n.container);
      gsap.killTweensOf(n.container.scale);
      gsap.killTweensOf(n.sprite);
      n.container.destroy({ children: true });
    }
    this.verticalNodes = Array.from({ length: MERLIN_REELS }, () => []);
    this.trackerNodes = [];
    this.verticalContainer.removeChildren();
    this.trackerContainer.removeChildren();
  }

  private rebuildBoardNodes(
    vertical: MerlinSymbolId[][],
    tracker: MerlinSymbolId[]
  ): void {
    this.clearAllBoardNodes();
    this.verticalHeights = vertical.map((c) => c.length);
    const isMaxGrid = this.verticalHeights.every((height, col) =>
      height + (col > 0 && col <= MERLIN_TRACKER_SLOTS ? 1 : 0) === 7
    );
    if (this.isMaxGrid !== isMaxGrid) {
      this.isMaxGrid = isMaxGrid;
      this.maxFrame.visible = isMaxGrid;
      this.redrawVerticalMask();
      this.redrawFsMultiplierBadge();
    }

    for (let col = 0; col < MERLIN_REELS; col++) {
      for (let row = 0; row < vertical[col].length; row++) {
        const node = this.createSymbolNode(vertical[col][row]);
        this.verticalContainer.addChild(node.container);
        this.verticalNodes[col].push(node);
      }
    }

    for (let slot = 0; slot < MERLIN_TRACKER_SLOTS; slot++) {
      const node = this.createSymbolNode(tracker[slot] ?? 'ace');
      this.trackerContainer.addChild(node.container);
      this.trackerNodes.push(node);
    }

    this.snapAllCellsToExactSlots();
  }

  private getVerticalCellRect(col: number, row: number, rowsInCol: number) {
    const outerMaxReel = this.isMaxGrid && (col === 0 || col === MERLIN_REELS - 1);
    const cx = this.vertRect.x + (col + 0.5) * this.colW;
    if (outerMaxReel && row === 0) {
      return { cx, cy: this.trackerRect.y + this.trackerRect.h / 2, w: this.colW, h: this.trackerRect.h };
    }
    const cellH = this.vertRect.h / (outerMaxReel ? rowsInCol - 1 : rowsInCol);
    return {
      cx,
      cy: this.vertRect.y + (row + (outerMaxReel ? -0.5 : 0.5)) * cellH,
      w: this.colW,
      h: cellH,
    };
  }

  private redrawVerticalMask(): void {
    const { x, y, w, h } = this.vertRect;
    this.verticalMask.clear().rect(x, y, w, h).fill(0xffffff);
    if (this.isMaxGrid) {
      const top = this.winRect.y;
      this.verticalMask.rect(x, top, this.colW, y - top).fill(0xffffff);
      this.verticalMask.rect(x + w - this.colW, top, this.colW, y - top).fill(0xffffff);
    }
  }

  private setScatterTease(fromCol: number | null): void {
    this.teaseFromCol = fromCol;
    const { x, y, h } = this.vertRect;
    const top = this.isMaxGrid ? this.winRect.y : y;
    this.effects.setAnticipationRect(fromCol === null ? null : {
      x: x + fromCol * this.colW,
      y: top,
      w: (MERLIN_REELS - fromCol) * this.colW,
      h: y + h - top,
    });
  }

  private getTrackerSlotRect(slot: number) {
    // Tracker sits over cols 1, 2, 3, 4 (reels 2..5)
    return {
      cx: this.vertRect.x + (slot + 1.5) * this.colW,
      cy: this.trackerRect.y + this.trackerRect.h * 0.5,
      w: this.colW,
      h: this.trackerRect.h,
    };
  }

  private sizeNodeSprite(node: SymbolNode, cellW: number, cellH: number): void {
    const tex = node.sprite.texture;
    const tw = Math.max(1, tex.width || 512);
    const th = Math.max(1, tex.height || 512);
    const padFactor = node.symbol === 'scatter' || node.symbol === 'wild' ? 0.94 : 0.88;
    const scale = Math.min((cellW * padFactor) / tw, (cellH * padFactor) / th);
    node.sprite.scale.set(scale);
    node.container.scale.set(1);
    node.container.alpha = 1;
    node.glow.clear();
  }

  /**
   * Deterministic pixel-exact snap for all 6 vertical columns & 4 top horizontal tracker slots.
   */
  private snapAllCellsToExactSlots(): void {
    for (let col = 0; col < MERLIN_REELS; col++) {
      const colArr = this.verticalNodes[col];
      const rows = colArr.length;
      for (let row = 0; row < rows; row++) {
        const node = colArr[row];
        const rect = this.getVerticalCellRect(col, row, rows);
        gsap.killTweensOf(node.container);
        gsap.killTweensOf(node.container.scale);
        node.container.position.set(rect.cx, rect.cy);
        this.sizeNodeSprite(node, rect.w, rect.h);
      }
    }

    for (let slot = 0; slot < this.trackerNodes.length; slot++) {
      const node = this.trackerNodes[slot];
      const rect = this.getTrackerSlotRect(slot);
      gsap.killTweensOf(node.container);
      gsap.killTweensOf(node.container.scale);
      node.container.position.set(rect.cx, rect.cy);
      this.sizeNodeSprite(node, rect.w, rect.h);
    }
  }

  handleResize(): void {
    if (!this.app || this.destroyed) return;
    const w = Math.max(1, this.host.clientWidth || window.innerWidth);
    const h = Math.max(1, this.host.clientHeight || window.innerHeight);
    this.app.renderer.resize(w, h);

    // 1. Cover chamber background cleanly (no stretching)
    if (this.bgSprite && this.bgTexture) {
      const scale = Math.max(w / this.bgTexture.width, h / this.bgTexture.height);
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(w * 0.5, h * 0.5);
    }

    // Subtle twilight atmospheric vignette
    this.bgVignette.clear();
    this.bgVignette.rect(0, 0, w, h).fill({ color: 0x050816, alpha: 0.24 });

    // Reserve room for the character and the desktop controls before fitting the cabinet.
    const stacked = h > w * 1.12;
    const left = w >= 1024 && !stacked ? 222 : 0;
    const available = w - left;
    const cabW = Math.min(available * (stacked ? 0.98 : 0.75), h * (stacked ? 0.72 : 0.95) * CABINET_ASPECT);
    const cabH = cabW / CABINET_ASPECT;
    const cabX = left + (available - cabW) * (stacked ? 0.5 : 0.12);
    const cabY = stacked ? h - cabH - 4 : (h - cabH) / 2;

    if (this.cabinetFrameSprite) {
      this.cabinetFrameSprite.position.set(cabX, cabY);
      this.cabinetFrameSprite.width = cabW;
      this.cabinetFrameSprite.height = cabH;
    }

    // Compute exact inner window coordinates from measured cabinet bounds
    const winX = cabX + cabW * CABINET_WINDOW.left;
    const winY = cabY + cabH * CABINET_WINDOW.top;
    const winW = cabW * (CABINET_WINDOW.right - CABINET_WINDOW.left);
    const winH = cabH * (CABINET_WINDOW.bottom - CABINET_WINDOW.top);
    this.winRect = { x: winX, y: winY, w: winW, h: winH };

    // Etch matching runes inside the two side rails, in cabinet coordinates.
    this.runes.clear();
    const ink = this.isFreeSpinMode ? 0x8bffff : 0xffde87;
    const r = cabW * 0.012;
    for (const x of [winX - r * 2.4, winX + winW + r * 2.4]) {
      for (let i = 1; i <= 5; i++) {
        const y = winY + winH * i / 6;
        for (const [width, alpha] of [[r, 0.32], [Math.max(1, r * 0.24), 1]]) {
          this.runes.moveTo(x, y - r * 1.6).lineTo(x, y + r * 1.6)
            .moveTo(x - r, y).lineTo(x, y - r).lineTo(x + r, y);
          if (i % 2) this.runes.lineTo(x, y + r).lineTo(x - r, y);
          this.runes.stroke({ color: ink, width, alpha });
        }
      }
    }
    this.colW = winW / MERLIN_REELS;
    const trackerH = winH * 0.175;
    const gap = Math.max(3, Math.round(winH * 0.01));
    this.trackerRect = {
      x: winX + this.colW,
      y: winY + 2,
      w: this.colW * MERLIN_TRACKER_SLOTS,
      h: trackerH - 2,
    };
    this.vertRect = {
      x: winX,
      y: winY + trackerH + gap,
      w: winW,
      h: winH - trackerH - gap - 2,
    };

    // Draw rich enchanted obsidian-indigo parchment backing inside reel window
    this.boardBackdrop.clear();
    this.boardBackdrop
      .roundRect(winX - 2, winY - 2, winW + 4, winH + 4, 8)
      .fill({ color: this.isFreeSpinMode ? 0x12092a : 0x0b1228, alpha: 0.91 });

    // Top horizontal tracker bay frame (over cols 2..5)
    this.trackerBackdrop.clear();
    this.trackerBackdrop
      .roundRect(
        this.trackerRect.x,
        this.trackerRect.y,
        this.trackerRect.w,
        this.trackerRect.h,
        8
      )
      .fill({ color: this.isFreeSpinMode ? 0x221048 : 0x131e3d, alpha: 0.95 })
      .stroke({ color: 0xe5b84b, width: 2.2, alpha: 0.85 });

    // Side arcane ornament boxes on left (col 0) & right (col 5) of the top tracker row
    const sidePad = 4;
    this.trackerBackdrop
      .roundRect(
        winX + sidePad,
        this.trackerRect.y + 2,
        this.colW - sidePad * 2,
        this.trackerRect.h - 4,
        7
      )
      .fill({ color: 0x090f22, alpha: 0.85 })
      .stroke({ color: 0x38bdf8, width: 1.4, alpha: 0.4 });
    this.trackerBackdrop
      .roundRect(
        winX + this.colW * 5 + sidePad,
        this.trackerRect.y + 2,
        this.colW - sidePad * 2,
        this.trackerRect.h - 4,
        7
      )
      .fill({ color: 0x090f22, alpha: 0.85 })
      .stroke({ color: 0x38bdf8, width: 1.4, alpha: 0.4 });

    // Crisp gilded vertical reel separators & horizontal tracker divider
    this.dividersGfx.clear();
    for (let c = 1; c < MERLIN_REELS; c++) {
      const x = winX + c * this.colW;
      this.dividersGfx
        .moveTo(x, this.vertRect.y + 4)
        .lineTo(x, this.vertRect.y + this.vertRect.h - 4)
        .stroke({ color: 0xd4a438, width: 1.5, alpha: 0.34 });
    }
    for (let s = 1; s < MERLIN_TRACKER_SLOTS; s++) {
      const x = this.trackerRect.x + s * this.colW;
      this.dividersGfx
        .moveTo(x, this.trackerRect.y + 6)
        .lineTo(x, this.trackerRect.y + this.trackerRect.h - 6)
        .stroke({ color: 0x7dd3fc, width: 1.2, alpha: 0.3 });
    }
    this.dividersGfx
      .moveTo(winX + 4, this.vertRect.y - gap * 0.5)
      .lineTo(winX + winW - 4, this.vertRect.y - gap * 0.5)
      .stroke({ color: 0xe5b84b, width: 2, alpha: 0.65 });

    // Clip masks for reels & tracker
    this.redrawVerticalMask();

    this.trackerMask.clear();
    this.trackerMask
      .rect(
        this.trackerRect.x + 1,
        this.trackerRect.y + 1,
        this.trackerRect.w - 2,
        this.trackerRect.h - 2
      )
      .fill({ color: 0xffffff });

    // Position Megaways counter centered cleanly inside the carved oak top crest bar
    if (this.megawaysText) {
      const fontSize = Math.max(12, Math.min(24, Math.round(cabW * 0.028)));
      this.megawaysText.style.fontSize = fontSize;
      this.megawaysText.position.set(cabX + cabW * 0.5, cabY + cabH * 0.142);
    }

    // Position FS Progressive Multiplier badge inside left tracker side box
    this.redrawFsMultiplierBadge();

    // Position integrated win banner on bottom cabinet rim
    this.winBannerContainer.position.set(
      cabX + cabW * 0.5,
      cabY + cabH * 0.935
    );
    if (this.winBannerText) {
      this.winBannerText.style.fontSize = Math.max(
        13,
        Math.min(22, Math.round(cabW * 0.025))
      );
    }

    if (this.merlinSprite && this.merlinCharTexture) {
      // Always fit from the original texture. Sprite.height already includes scale.
      const texture = this.merlinCharTexture;
      const rightSpace = w - cabX - cabW;
      const topInset = w < 1024 && this.isFreeSpinMode ? 46 : 8;
      const bottom = stacked ? cabY : h - 4;
      const scale = Math.min(
        (stacked ? w * 0.5 : rightSpace - 8) / texture.width,
        Math.max(1, bottom - topInset) / texture.height
      );
      this.merlinSprite.scale.set(scale);
      const mx = stacked ? w / 2 : cabX + cabW + rightSpace / 2;
      this.merlinSprite.position.set(mx, bottom);
      const charW = texture.width * scale;
      const charH = texture.height * scale;
      this.merlinAura.position.set(mx - charW * 0.365, bottom - charH * 0.92);
      this.merlinAura.clear();
      for (const radius of [0.105, 0.07, 0.038]) {
        this.merlinAura.circle(0, 0, charW * radius).fill({ color: 0x9afaff, alpha: 0.28 });
      }
    }

    this.maxFrame.clear().roundRect(winX, winY, winW, winH, 8)
      .stroke({ color: 0x42caff, width: 9, alpha: 0.24 })
      .roundRect(winX, winY, winW, winH, 8)
      .stroke({ color: 0xd5ffff, width: 2 });
    this.maxFrame.visible = this.isMaxGrid;
    this.effects.resize(w, h);
    this.setScatterTease(this.teaseFromCol);
    this.snapAllCellsToExactSlots();
  }

  private redrawFsMultiplierBadge(): void {
    const bw = Math.max(this.isMaxGrid ? 38 : 54, this.colW - 10);
    const bh = Math.max(this.isMaxGrid ? 19 : 30, this.trackerRect.h - 8);
    this.fsMultBg.clear().roundRect(-bw / 2, -bh / 2, bw, bh, 8)
      .fill({ color: 0x1e1142, alpha: 0.95 })
      .stroke({ color: 0x38bdf8, width: 2, alpha: 0.9 });

    if (this.fsMultText) {
      this.fsMultText.text = `×${this.currentFsMult}`;
      this.fsMultText.style.fontSize = Math.max(12, Math.min(26, Math.round(bh * 0.46)));
    }

    this.fsMultBadge.position.set(
      this.winRect.x + this.colW * 0.5,
      this.isMaxGrid
        ? this.winRect.y - bh / 2 - 3
        : this.trackerRect.y + this.trackerRect.h * 0.5
    );
  }

  private animateIdleElements(): void {
    this.merlinAura.alpha = 0.6 + 0.3 * Math.sin(this.animTime * 2.1);

    // Gentle arcane pulse on visible Lightning Bolts
    for (const node of this.trackerNodes) {
      if (node.symbol === 'lightning') {
        const p = 1 + Math.sin(this.animTime * 5.2) * 0.045;
        node.container.scale.set(p);
      }
    }
  }

  setFreeSpinMode(active: boolean, multiplier = 1): void {
    if (this.bgSprite && this.stormTexture && this.bgTexture && active !== this.isFreeSpinMode) {
      this.bgSprite.texture = active ? this.stormTexture : this.bgTexture;
      this.effects.flash(0.18);
    }
    this.isFreeSpinMode = active;
    this.currentFsMult = Math.max(1, multiplier);
    this.fsMultBadge.visible = active;
    this.handleResize();
  }

  setFsMultiplier(multiplier: number): void {
    this.currentFsMult = Math.max(1, multiplier);
    if (this.fsMultText) {
      this.fsMultText.text = `×${this.currentFsMult}`;
    }
    if (this.fsMultBadge.visible) {
      gsap.fromTo(
        this.fsMultBadge.scale,
        { x: 1.4, y: 1.4 },
        { x: 1, y: 1, duration: 0.35, ease: 'back.out(2.2)' }
      );
    }
  }

  setMachineWin(amount: number, label = 'GANHO'): void {
    if (!this.winBannerText) return;
    if (amount <= 0) {
      this.winBannerContainer.visible = false;
      return;
    }
    this.winBannerContainer.visible = true;
    this.winBannerText.text = `${label}  ${formatCompactCoins(amount)}`;
    const padX = 22;
    const bw = Math.max(180, this.winBannerText.width + padX * 2);
    const bh = Math.max(30, this.winBannerText.height + 10);
    this.winBannerBg.clear();
    this.winBannerBg
      .roundRect(-bw / 2, -bh / 2, bw, bh, 12)
      .fill({ color: 0x0b0f24, alpha: 0.94 })
      .stroke({ color: 0xe5b84b, width: 2, alpha: 0.9 });
    gsap.fromTo(
      this.winBannerContainer.scale,
      { x: 0.88, y: 0.88 },
      { x: 1, y: 1, duration: 0.26, ease: 'back.out(2)' }
    );
  }

  private updateMegawaysDisplay(ways: number): void {
    if (!this.megawaysText) return;
    const max = ways === MERLIN_MAX_WAYS;
    this.megawaysText.text = max ? '117 649 MEGAWAYS' : `${ways.toLocaleString('pt-PT')} MEGAWAYS`;
    this.megawaysText.style.fill = max ? '#C6F4FF' : '#FFE484';
  }

  private pulseMerlinCast(): void {
    gsap.fromTo(this.merlinAura.scale, { x: 1.8, y: 1.8 }, {
      x: 1, y: 1, duration: 0.5, ease: 'power2.out', overwrite: true,
    });
  }

  private microShake(intensity = 6, duration = 0.26): void {
    if (this.reducedMotion) return;
    this.shake?.kill();
    this.cabinetGroup.position.set(0);
    const amount = Math.min(intensity, this.colW * 0.06);
    this.shake = gsap.timeline()
      .to(this.cabinetGroup, { x: amount, y: -amount * 0.45, duration: duration * 0.2 })
      .to(this.cabinetGroup, { x: -amount * 0.6, y: amount * 0.3, duration: duration * 0.25 })
      .to(this.cabinetGroup, { x: amount * 0.25, y: 0, duration: duration * 0.25 })
      .to(this.cabinetGroup, { x: 0, y: 0, duration: duration * 0.3 });
  }

  requestSkip(): void {
    if (!this.playing || this.skipping) return;
    this.skipping = true;
    this.wake?.();
    for (const tween of this.moving) tween.kill();
    for (const node of [...this.verticalNodes.flat(), ...this.trackerNodes]) {
      gsap.killTweensOf([node.container, node.container.scale]);
    }
    this.shake?.progress(1);
    this.winTween?.kill();
    this.counterTween?.kill();
    this.thunder.stop();
    this.effects.finish();
  }

  private waitMs(ms: number): Promise<void> {
    return new Promise(resolve => {
      const done = () => {
        window.clearTimeout(timer);
        this.wake = undefined;
        resolve();
      };
      const timer = window.setTimeout(done, ms);
      this.wake = done;
    });
  }

  private moveCell(duration: number, delay: number, ease: string, update: (progress: number) => void): Promise<void> {
    const motion = { progress: 0 };
    update(0);
    return new Promise((resolve) => {
      const tween = gsap.to(motion, {
        progress: 1,
        duration,
        delay,
        ease,
        onUpdate: () => { if (!this.destroyed) update(motion.progress); },
        onComplete: () => { this.moving.delete(tween); resolve(); },
        onInterrupt: () => { this.moving.delete(tween); resolve(); },
      });
      this.moving.add(tween);
    });
  }

  private async landReels(timeline: MerlinSpinTimeline, turbo: boolean, callbacks: MerlinStageCallbacks): Promise<void> {
    const scattersNeeded = timeline.mode === 'free_spin' ? MERLIN_RETRIGGER_SCATTERS : 4;
    let scattersSeen = 0;
    let turboDelay = 0;
    const turboStops: Promise<void>[] = [];

    for (const nodes of this.verticalNodes) {
      for (const node of nodes) node.container.renderable = false;
    }

    const trackerStops = this.trackerNodes.map((node, slot) =>
      this.moveCell(turbo ? 0.26 : 0.54, slot * (turbo ? 0.03 : 0.06), 'back.out(1.1)', (progress) => {
        const target = this.getTrackerSlotRect(slot);
        const startX = this.trackerRect.x + this.trackerRect.w + this.colW * (slot + 0.6);
        node.container.renderable = progress > 0;
        node.container.position.set(startX + (target.cx - startX) * progress, target.cy);
      }).then(() => {
        if (!this.destroyed && !this.skipping && node.symbol === 'lightning') audioManager.play('spot_charge');
      })
    );

    if (this.isMaxGrid) {
      callbacks.onMaxMegawaysAnticipation?.();
      audioManager.play('spot_charge');
      const { x, y, w, h } = this.winRect;
      gsap.fromTo(this.maxFrame, { alpha: 1 }, {
        alpha: 0.35, duration: turbo ? 0.16 : 0.38, repeat: 2, yoyo: true, overwrite: true,
      });
      this.effects.flash(0.14);
      this.microShake(4, 0.2);
      this.pulseMerlinCast();
      void this.effects.playLightningStrike(
        { x: this.merlinAura.x, y: this.merlinAura.y },
        [0.05, 0.25, 0.75, 0.95].map((t) => ({ x: x + w * t, y: y + h * 0.85 })),
        turbo,
        { label: 'MAX MEGAWAYS • 117 649', center: { x: x + w * 0.5, y: y + h * 0.36 }, color: 0x84dfff }
      );
    }

    for (let col = 0; col < MERLIN_REELS; col++) {
      const nodes = this.verticalNodes[col];
      const scatters = timeline.initialVertical[col].filter((symbol) => symbol === 'scatter').length;
      const teased = scattersSeen >= 2 && scattersSeen < scattersNeeded;
      const turboTeased = scattersSeen >= scattersNeeded - 1;
      const duration = turbo ? (turboTeased ? 0.42 : 0.24) : (teased ? 0.5 : 0.28);
      const delay = turbo ? turboDelay : 0;
      if (turbo) turboDelay += turboTeased ? 0.22 : 0.045;

      const stop = Promise.all(nodes.map((node, row) =>
        this.moveCell(duration, delay + (nodes.length - 1 - row) * 0.012,
          turbo ? 'power3.out' : 'back.out(0.65)', (progress) => {
            const target = this.getVerticalCellRect(col, row, nodes.length);
            const startY = this.isMaxGrid
              ? this.winRect.y + this.winRect.h / 2
              : this.winRect.y - (nodes.length - row) * target.h - target.h;
            if (this.isMaxGrid) {
              node.container.scale.set(0.2 + progress * 0.8);
              node.container.alpha = Math.min(1, progress * 2);
            }
            node.container.renderable = progress > 0;
            node.container.position.set(target.cx, startY + (target.cy - startY) * progress);
          })
      )).then(() => {
        if (this.destroyed || this.skipping) return;
        audioManager.play(scatters ? 'scatter_land' : 'megaways_reel');
        for (const node of nodes) {
          gsap.fromTo(node.container.scale, { x: 1.045, y: 0.955 }, {
            x: 1, y: 1, duration: 0.12, ease: 'power2.out',
          });
        }
      });

      if (turbo) {
        turboStops.push(stop);
      } else {
        await stop;
        if (this.destroyed || this.skipping) return;
        const landed = scattersSeen + scatters;
        const nextTeased = landed >= 2 && landed < scattersNeeded && col < MERLIN_REELS - 1;
        this.setScatterTease(nextTeased ? col + 1 : null);
        if (nextTeased && scatters > 0) {
          callbacks.onScatterTease?.(landed);
          audioManager.play('anticipation');
        }
      }
      scattersSeen += scatters;
    }
    await Promise.all([...trackerStops, ...turboStops]);
  }

  /** Plays the resolved spin, including tracker strikes and successive tumbles. */
  async playTimeline(
    timeline: MerlinSpinTimeline,
    turbo: boolean,
    callbacks: MerlinStageCallbacks = {}
  ): Promise<void> {
    if (!this.app || this.destroyed) return;

    this.playing = true;
    this.skipping = false;
    try {
      await this.animateSpin(timeline, turbo, callbacks);
    } finally {
      this.playing = false;
      if (this.skipping && !this.destroyed) {
        this.setScatterTease(null);
        this.rebuildBoardNodes(timeline.finalVertical, timeline.finalTracker);
        this.updateMegawaysDisplay(timeline.megawaysCount);
        this.setMachineWin(timeline.totalWin);
        callbacks.onMegawaysReveal?.(timeline.megawaysCount);
        if (timeline.mode === 'free_spin') {
          this.setFsMultiplier(timeline.endingMultiplier);
          callbacks.onMultiplierChange?.(timeline.endingMultiplier);
        }
      }
      this.skipping = false;
    }
  }

  private async animateSpin(timeline: MerlinSpinTimeline, turbo: boolean, callbacks: MerlinStageCallbacks) {
    this.setScatterTease(null);
    this.setMachineWin(0);
    this.rebuildBoardNodes(timeline.initialVertical, timeline.initialTracker);

    const waysCounter = { v: 1024 };
    this.counterTween?.kill();
    this.counterTween = gsap.to(waysCounter, {
      v: timeline.megawaysCount,
      duration: turbo ? 0.28 : this.isMaxGrid ? 1.65 : 0.75,
      ease: this.isMaxGrid ? 'power2.in' : 'power2.out',
      onUpdate: () => this.updateMegawaysDisplay(Math.round(waysCounter.v)),
    });
    if (!this.isMaxGrid) callbacks.onMegawaysReveal?.(timeline.megawaysCount);

    await this.landReels(timeline, turbo, callbacks);
    if (this.destroyed || this.skipping) return;

    this.snapAllCellsToExactSlots();
    this.updateMegawaysDisplay(timeline.megawaysCount);
    if (this.isMaxGrid) {
      callbacks.onMegawaysReveal?.(timeline.megawaysCount);
      if (this.megawaysText) {
        gsap.fromTo(this.megawaysText.scale, { x: 1.12, y: 1.12 }, {
          x: 1, y: 1, duration: turbo ? 0.18 : 0.42, ease: 'power2.out',
        });
      }
    }

    // 2. Play every cascade step sequentially
    for (const step of timeline.cascades) {
      if (this.destroyed || this.skipping) return;

      // 2a. Lightning Bolt strikes (initial or cascade shift re-trigger!)
      if (step.lightningStrikes.length > 0) {
        await this.playLightningStrikes(step.lightningStrikes, turbo, callbacks);
        if (this.destroyed || this.skipping) return;
      }

      // Sync exact pre-explode board (after lightning -> wild transforms)
      this.syncBoardTexturesOnly(step.preExplodeVertical, step.preExplodeTracker);

      // 2b. Highlight winning cells clearly for readable win perception
      const winCenters: Point2D[] = [];
      for (const c of step.winningVerticalCells) {
        const node = this.verticalNodes[c.col]?.[c.row];
        if (!node) continue;
        const rect = this.getVerticalCellRect(c.col, c.row, this.verticalHeights[c.col]);
        winCenters.push({ x: rect.cx, y: rect.cy });
        node.glow.clear();
        node.glow
          .roundRect(-rect.w * 0.45, -rect.h * 0.45, rect.w * 0.9, rect.h * 0.9, 10)
          .fill({ color: 0xfbbf24, alpha: 0.22 })
          .stroke({ color: 0xfbbf24, width: 3, alpha: 0.95 });
        gsap.to(node.container.scale, {
          x: 1.12,
          y: 1.12,
          duration: turbo ? 0.12 : 0.22,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        });
      }
      for (const ts of step.winningTrackerSlots) {
        const node = this.trackerNodes[ts];
        if (!node) continue;
        const rect = this.getTrackerSlotRect(ts);
        winCenters.push({ x: rect.cx, y: rect.cy });
        node.glow.clear();
        node.glow
          .roundRect(-rect.w * 0.45, -rect.h * 0.42, rect.w * 0.9, rect.h * 0.84, 8)
          .fill({ color: 0x38bdf8, alpha: 0.25 })
          .stroke({ color: 0xfbbf24, width: 3, alpha: 0.95 });
        gsap.to(node.container.scale, {
          x: 1.12,
          y: 1.12,
          duration: turbo ? 0.12 : 0.22,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        });
      }

      // One representative path per paying symbol. Every branch is an actual winning cell.
      this.effects.traceWins(step.wins.map(win => {
        const points: Point2D[] = [];
        for (let col = 0; col < win.reelCount; col++) {
          const cell = win.verticalCells.find(c => c.col === col);
          const rect = cell ? this.getVerticalCellRect(col, cell.row, this.verticalHeights[col])
            : win.trackerSlots.includes(col - 1) ? this.getTrackerSlotRect(col - 1) : null;
          if (rect) points.push({ x: rect.cx, y: rect.cy });
        }
        return points;
      }), turbo);
      audioManager.playCascade(step.stepIndex);
      callbacks.onCascadeWin?.(step);
      const label = step.appliedMultiplier > 1 ? `GANHO (${step.appliedMultiplier}×)` : 'GANHO';
      this.setMachineWin(step.cumulativeWin, label);
      if (!turbo) {
        const counter = { amount: step.cumulativeWin - step.stepWin };
        this.winTween = gsap.to(counter, {
          amount: step.cumulativeWin, duration: 0.42, ease: 'power2.out',
          onUpdate: () => {
            if (this.winBannerText) this.winBannerText.text = `${label}  ${formatCompactCoins(counter.amount)}`;
          },
        });
      }

      // Keep the payout visible during the highlight.
      const payoutCenter = winCenters.length > 0 ? {
        x: winCenters.reduce((sum, point) => sum + point.x, 0) / winCenters.length,
        y: winCenters.reduce((sum, point) => sum + point.y, 0) / winCenters.length,
      } : null;
      if (payoutCenter) {
        this.effects.showFloatingWin(payoutCenter, step.stepWin, step.appliedMultiplier, turbo);
      }

      await this.waitMs(turbo ? 190 : 850);
      if (this.destroyed || this.skipping) return;

      // 2c. Explode winning symbols with purple/gold magic bursts
      this.effects.burstCells(winCenters, turbo);
      this.effects.flash(0.07);
      this.microShake(2.5, 0.16);
      const shrinkPromises: Promise<void>[] = [];
      for (const c of step.winningVerticalCells) {
        const node = this.verticalNodes[c.col]?.[c.row];
        if (!node) continue;
        shrinkPromises.push(
          new Promise<void>((resolve) => {
            gsap.to(node.container, {
              alpha: 0,
              duration: turbo ? 0.12 : 0.2,
              onComplete: resolve,
              onInterrupt: resolve,
            });
            gsap.to(node.container.scale, {
              x: 0.2,
              y: 0.2,
              duration: turbo ? 0.12 : 0.2,
            });
          })
        );
      }
      for (const ts of step.winningTrackerSlots) {
        const node = this.trackerNodes[ts];
        if (!node) continue;
        shrinkPromises.push(
          new Promise<void>((resolve) => {
            gsap.to(node.container, {
              alpha: 0,
              duration: turbo ? 0.12 : 0.2,
              onComplete: resolve,
              onInterrupt: resolve,
            });
            gsap.to(node.container.scale, {
              x: 0.2,
              y: 0.2,
              duration: turbo ? 0.12 : 0.2,
            });
          })
        );
      }
      await Promise.all(shrinkPromises);
      if (this.destroyed || this.skipping) return;

      // Update Free Spins progressive multiplier (+1x after each winning tumble!)
      if (timeline.mode === 'free_spin') {
        this.setFsMultiplier(step.nextMultiplier);
        callbacks.onMultiplierChange?.(step.nextMultiplier);
        // Milestones are much rarer than the per-tumble +1, so the effect stays distinct.
        if (step.nextMultiplier % 5 === 0) {
          const badge = this.fsMultBadge.position;
          const edge = this.getTrackerSlotRect(MERLIN_TRACKER_SLOTS - 1);
          this.effects.flash(0.12);
          this.microShake(4, 0.2);
          void this.effects.playLightningStrike(
            { x: badge.x, y: badge.y },
            [{ x: edge.cx, y: edge.cy }],
            turbo,
            {
              label: `MULTIPLICADOR ×${step.nextMultiplier}`,
              color: 0xfacc75,
              center: { x: this.winRect.x + this.winRect.w / 2, y: this.vertRect.y + this.vertRect.h * 0.26 },
            }
          );
        }
      }

      // 2d. Tumble refill: vertical gravity drop + right-to-left top tracker slide!
      await this.animateTumbleRefill(step, turbo);
      if (this.destroyed || this.skipping) return;

      await this.waitMs(turbo ? 70 : 180);
    }

    // 3. Play trailing Lightning Bolt strikes if a bolt landed/shifted on the final non-winning board
    if (timeline.trailingLightningStrikes.length > 0) {
      await this.playLightningStrikes(
        timeline.trailingLightningStrikes,
        turbo,
        callbacks
      );
      if (this.destroyed || this.skipping) return;
    }

    // 4. Final rock-solid deterministic sync to engine's final board
    this.rebuildBoardNodes(timeline.finalVertical, timeline.finalTracker);
    this.updateMegawaysDisplay(timeline.megawaysCount);

    // Highlight Scatter Books if Free Spins triggered or retriggered!
    if (
      timeline.scatterSummary.triggeredFreeSpins ||
      timeline.scatterSummary.retriggeredFreeSpins
    ) {
      audioManager.play('free_spins_trigger');
      this.pulseMerlinCast();
      this.microShake(5, 0.24);
      void this.effects.playLightningStrike(
        { x: this.merlinAura.x, y: this.merlinAura.y },
        timeline.scatterSummary.positions.map(({ col, row }) => {
          const rect = this.getVerticalCellRect(col, row, this.verticalHeights[col]);
          return { x: rect.cx, y: rect.cy };
        }), turbo, { label: 'JOGADAS GRÁTIS', color: 0xffc84c, center: {
          x: this.winRect.x + this.winRect.w / 2, y: this.winRect.y + this.winRect.h / 2,
        } }
      );
      for (const pos of timeline.scatterSummary.positions) {
        const node = this.verticalNodes[pos.col]?.[pos.row];
        if (!node) continue;
        gsap.to(node.container.scale, {
          x: 1.2,
          y: 1.2,
          duration: 0.24,
          yoyo: true,
          repeat: 3,
          ease: 'sine.inOut',
        });
      }
      await this.waitMs(turbo ? 420 : 1100);
    }
  }

  private async playLightningStrikes(
    strikes: MerlinLightningStrike[],
    turbo: boolean,
    callbacks: MerlinStageCallbacks
  ): Promise<void> {
    for (const strike of strikes) {
      if (this.destroyed || this.skipping) return;
      callbacks.onLightningStrike?.(strike);
      // Howler applies the global master and mute. Keep this short effect local to the slot.
      const { muted, sfxVolume } = audioManager.getSettings();
      if (!muted && sfxVolume > 0) {
        this.thunder.stop();
        this.thunder.volume(sfxVolume * 0.82);
        this.thunder.rate(turbo ? 1.45 : 1);
        this.thunder.play();
      }
      this.pulseMerlinCast();
      this.effects.flashGrid(this.winRect, turbo);
      this.microShake(5, 0.24);

      const originRect = this.getTrackerSlotRect(strike.trackerSlot);
      const targets: Point2D[] = [];
      for (const vc of strike.transformedVertical) {
        const r = this.getVerticalCellRect(vc.col, vc.row, this.verticalHeights[vc.col]);
        targets.push({ x: r.cx, y: r.cy });
      }
      for (const ts of strike.transformedTracker) {
        const r = this.getTrackerSlotRect(ts);
        targets.push({ x: r.cx, y: r.cy });
      }

      const symName = MERLIN_SYMBOLS[strike.targetSymbol]?.name ?? strike.targetSymbol;
      const label = strike.isCascadeRetrigger
        ? `RE-RAIO WILD! (${symName})`
        : `RAIO WILD! (${symName})`;

      await this.effects.playLightningStrike(
        { x: originRect.cx, y: originRect.cy },
        targets,
        turbo,
        { label, center: { x: this.winRect.x + this.winRect.w / 2, y: this.vertRect.y + this.vertRect.h * 0.23 } }
      );
      if (this.destroyed || this.skipping) return;

      // Immediately swap transformed cells to Flaming Red Orb WILD with pop scale
      for (const vc of strike.transformedVertical) {
        const node = this.verticalNodes[vc.col]?.[vc.row];
        if (!node) continue;
        const r = this.getVerticalCellRect(vc.col, vc.row, this.verticalHeights[vc.col]);
        this.setNodeSymbol(node, 'wild');
        this.sizeNodeSprite(node, r.w, r.h);
        gsap.fromTo(
          node.container.scale,
          { x: 1.32, y: 1.32 },
          { x: 1, y: 1, duration: turbo ? 0.16 : 0.3, ease: 'back.out(2)' }
        );
      }
      for (const ts of strike.transformedTracker) {
        const node = this.trackerNodes[ts];
        if (!node) continue;
        const r = this.getTrackerSlotRect(ts);
        this.setNodeSymbol(node, 'wild');
        this.sizeNodeSprite(node, r.w, r.h);
        gsap.fromTo(
          node.container.scale,
          { x: 1.32, y: 1.32 },
          { x: 1, y: 1, duration: turbo ? 0.16 : 0.3, ease: 'back.out(2)' }
        );
      }

      await this.waitMs(turbo ? 130 : 280);
    }
  }

  private syncBoardTexturesOnly(
    vertical: MerlinSymbolId[][],
    tracker: MerlinSymbolId[]
  ): void {
    for (let col = 0; col < MERLIN_REELS; col++) {
      for (let row = 0; row < vertical[col].length; row++) {
        const node = this.verticalNodes[col]?.[row];
        if (node && node.symbol !== vertical[col][row]) {
          const r = this.getVerticalCellRect(col, row, vertical[col].length);
          this.setNodeSymbol(node, vertical[col][row]);
          this.sizeNodeSprite(node, r.w, r.h);
        }
      }
    }
    for (let slot = 0; slot < MERLIN_TRACKER_SLOTS; slot++) {
      const node = this.trackerNodes[slot];
      if (node && node.symbol !== tracker[slot]) {
        const r = this.getTrackerSlotRect(slot);
        this.setNodeSymbol(node, tracker[slot]);
        this.sizeNodeSprite(node, r.w, r.h);
      }
    }
  }

  private async animateTumbleRefill(
    step: MerlinCascadeStep,
    turbo: boolean
  ): Promise<void> {
    this.rebuildBoardNodes(step.afterVertical, step.afterTracker);
    const promises: Promise<void>[] = [];
    const duration = turbo ? 0.22 : 0.39;

    for (let col = 0; col < MERLIN_REELS; col++) {
      const incoming = step.newVerticalRowsPerCol[col].length;
      if (!incoming) continue;

      const nodes = this.verticalNodes[col];
      const survivingRows = step.preExplodeVertical[col]
        .map((_, row) => row)
        .filter((row) => !step.winningVerticalCells.some((cell) => cell.col === col && cell.row === row));

      for (const [row, node] of nodes.entries()) {
        const oldRow = survivingRows[row - incoming];
        if (oldRow === row) continue;
        promises.push(this.moveCell(duration, col * (turbo ? 0.015 : 0.02),
          turbo ? 'bounce.out' : 'power2.inOut', (progress) => {
            const target = this.getVerticalCellRect(col, row, nodes.length);
            const startY = oldRow === undefined
              ? (this.isMaxGrid && (col === 0 || col === MERLIN_REELS - 1) ? this.winRect.y : this.vertRect.y)
                - (incoming - row - 0.5) * target.h
              : this.getVerticalCellRect(col, oldRow, nodes.length).cy;
            node.container.position.set(target.cx, startY + (target.cy - startY) * progress);
          }));
      }
    }

    const survivingSlots = this.trackerNodes
      .map((_, slot) => slot)
      .filter((slot) => !step.winningTrackerSlots.includes(slot));
    const incomingSlots = step.newTrackerSlots;
    if (incomingSlots.length > 0) {
      for (const [slot, node] of this.trackerNodes.entries()) {
        const oldSlot = survivingSlots[slot] ?? MERLIN_TRACKER_SLOTS + slot - survivingSlots.length;
        if (oldSlot === slot) continue;
        promises.push(this.moveCell(duration, 0, 'power2.out', (progress) => {
          const target = this.getTrackerSlotRect(slot);
          const startX = this.getTrackerSlotRect(oldSlot).cx;
          node.container.position.set(startX + (target.cx - startX) * progress, target.cy);
        }));
      }
    }

    if (promises.length > 0) {
      audioManager.play('drop');
      await Promise.all(promises);
    }
    if (!this.destroyed) this.snapAllCellsToExactSlots();
  }

  destroy(): void {
    stopStageTweens(this.app?.stage);
    this.requestSkip();
    this.destroyed = true;
    this.shake?.kill();
    this.counterTween?.kill();
    this.winTween?.kill();
    gsap.killTweensOf([this.maxFrame, this.merlinAura.scale, this.fsMultBadge.scale, this.winBannerContainer.scale]);
    if (this.megawaysText) gsap.killTweensOf(this.megawaysText.scale);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.clearAllBoardNodes();
    this.thunder.unload();
    this.effects.destroy();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
