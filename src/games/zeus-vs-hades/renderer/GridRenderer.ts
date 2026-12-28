import gsap from 'gsap';
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { audioManager } from '../../../core/audio/audioManager';
import { formatCompactCoins } from '../../../core/types/game';
import {
  ZVH_BATTLE_MULTIPLIERS,
  ZVH_COLS,
  ZVH_ROWS,
} from '../config/mathConfig';
import type { GodMode, ZvhSymbolId } from '../config/symbols';
import type {
  StickyExpandingWild,
  ZvhSpinResult,
} from '../engine/ZeusVsHadesEngine';
import type { EffectsLayer } from './EffectsLayer';

export interface ZvhBoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type GodReaction = 'idle' | 'win' | 'battle' | 'big_win';

export interface ZvhPlaybackCallbacks {
  onExpandingWildBattle?: (col: number, multiplier: number, winner: GodMode) => void;
  onPaylineWin?: (totalWin: number, lineCount: number) => void;
  onGodReaction?: (reaction: GodReaction) => void;
  onAnticipationChange?: (active: boolean) => void;
}

interface ReelTile {
  symbol: ZvhSymbolId;
  wrap: Container;
  sprite: Sprite;
  winOutline: Graphics;
  baseScale: number;
}

interface ExpandedReelBanner {
  col: number;
  multiplier: number;
  winner: GodMode;
  wrap: Container;
  bgSprite: Sprite;
  bgMask: Graphics;
  frameGfx: Graphics;
  medallionBg: Graphics;
  multText: Text;
}

/**
 * 5x5 Dual-Mode WebGL Reel & Expanding Wild Battle Renderer for "Zeus vs Hades – Gods of War".
 */
export class GridRenderer {
  public readonly container: Container;
  private readonly clipMask: Graphics;
  private readonly reelWellLayer: Container;
  private readonly tilesLayer: Container;
  private readonly expandedLayer: Container;

  private readonly symTextures: Record<GodMode, Record<ZvhSymbolId, Texture>>;
  private readonly battleTex: Texture;
  private readonly effects: EffectsLayer;

  private mode: GodMode = 'olympus';
  private board: ZvhBoardRect = { x: 0, y: 0, width: 700, height: 580 };
  private reelWellGfx = new Graphics();
  private tiles: (ReelTile | null)[][] = [];
  private expandedBanners = new Map<number, ExpandedReelBanner>();
  private activeTweens: (gsap.core.Tween | gsap.core.Timeline)[] = [];
  private idleTime = 0;

  constructor(
    symTextures: Record<GodMode, Record<ZvhSymbolId, Texture>>,
    battleTex: Texture,
    effects: EffectsLayer
  ) {
    this.symTextures = symTextures;
    this.battleTex = battleTex;
    this.effects = effects;

    this.container = new Container();
    this.clipMask = new Graphics();
    this.reelWellLayer = new Container();
    this.tilesLayer = new Container();
    this.expandedLayer = new Container();

    this.reelWellLayer.addChild(this.reelWellGfx);
    this.tilesLayer.mask = this.clipMask;
    this.expandedLayer.mask = this.clipMask;

    this.container.addChild(
      this.clipMask,
      this.reelWellLayer,
      this.tilesLayer,
      this.expandedLayer
    );
  }

  public setMode(mode: GodMode): void {
    this.mode = mode;
    this.drawReelWell();
    // Hot-swap all currently displayed symbol textures immediately!
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < this.tiles[c].length; r++) {
        const t = this.tiles[c][r];
        if (!t) continue;
        t.sprite.texture = this.symTextures[mode][t.symbol];
        this.applyTileGeometry(t, c, r);
      }
    }
  }

  public setLayout(rect: ZvhBoardRect): void {
    this.board = rect;
    this.clipMask.clear();
    this.clipMask.rect(rect.x, rect.y, rect.width, rect.height).fill({ color: 0xffffff });
    this.drawReelWell();
    this.reflowAll();
  }

  private drawReelWell(): void {
    const { x, y, width, height } = this.board;
    const colW = width / ZVH_COLS;
    const isOly = this.mode === 'olympus';

    this.reelWellGfx.clear();
    // Deep dramatic Greek marble-navy (Olympus) or obsidian-crimson (Hades) reel well
    this.reelWellGfx
      .rect(x, y, width, height)
      .fill({ color: isOly ? 0x0b162b : 0x200a0e, alpha: 0.94 });

    // Subtle alternating reel tint & vertical sculpted column dividers
    for (let c = 0; c < ZVH_COLS; c++) {
      if (c % 2 === 1) {
        this.reelWellGfx
          .rect(x + c * colW, y, colW, height)
          .fill({ color: isOly ? 0x112242 : 0x2b0e14, alpha: 0.42 });
      }
      if (c > 0) {
        const dx = x + c * colW;
        this.reelWellGfx
          .moveTo(dx, y + 6)
          .lineTo(dx, y + height - 6)
          .stroke({ width: 2, color: isOly ? 0x60a5fa : 0xea580c, alpha: 0.28 });
      }
    }
  }

  public getCellCenter(col: number, row: number): { x: number; y: number } {
    const colW = this.board.width / ZVH_COLS;
    const rowH = this.board.height / ZVH_ROWS;
    return {
      x: this.board.x + colW * (col + 0.5),
      y: this.board.y + rowH * (row + 0.5),
    };
  }

  private createTile(symbol: ZvhSymbolId, col: number, row: number): ReelTile {
    const wrap = new Container();
    const winOutline = new Graphics();
    winOutline.visible = false;

    const sprite = new Sprite(this.symTextures[this.mode][symbol]);
    sprite.anchor.set(0.5);

    wrap.addChild(winOutline, sprite);
    const tile: ReelTile = { symbol, wrap, sprite, winOutline, baseScale: 1 };
    this.applyTileGeometry(tile, col, row);
    return tile;
  }

  private applyTileGeometry(tile: ReelTile, col: number, row: number): void {
    const colW = this.board.width / ZVH_COLS;
    const rowH = this.board.height / ZVH_ROWS;
    const padX = Math.max(3, colW * 0.045);
    const padY = Math.max(3, rowH * 0.045);
    const maxW = Math.max(12, colW - padX * 2);
    const maxH = Math.max(12, rowH - padY * 2);

    const outlineCol = this.mode === 'olympus' ? 0x7dd3fc : 0xfb923c;
    tile.winOutline.clear();
    tile.winOutline
      .roundRect(-maxW * 0.5, -maxH * 0.5, maxW, maxH, 10)
      .fill({ color: outlineCol, alpha: 0.2 })
      .stroke({ width: 3.4, color: 0xfef08a, alpha: 0.98 });

    const texW = Math.max(1, tile.sprite.texture.width);
    const texH = Math.max(1, tile.sprite.texture.height);
    const sc = Math.min(maxW / texW, maxH / texH);
    tile.baseScale = sc;
    tile.sprite.scale.set(sc);

    const pos = this.getCellCenter(col, row);
    tile.wrap.position.set(pos.x, pos.y);
  }

  private createExpandedBanner(
    col: number,
    multiplier: number,
    winner: GodMode,
    initialMultLabel?: string
  ): ExpandedReelBanner {
    const existing = this.expandedBanners.get(col);
    if (existing) {
      existing.wrap.destroy({ children: true });
      this.expandedBanners.delete(col);
    }

    const wrap = new Container();
    const bgSprite = new Sprite(this.battleTex);
    bgSprite.anchor.set(0.5);
    const bgMask = new Graphics();
    bgSprite.mask = bgMask;

    const frameGfx = new Graphics();
    const medallionBg = new Graphics();

    const multText = new Text({
      text: initialMultLabel ?? `${multiplier}×`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 38,
        fontWeight: '900',
        fill: 0xfef08a,
        stroke: { color: 0x3b1704, width: 7, join: 'round' },
        dropShadow: { color: 0x000000, blur: 10, distance: 3, alpha: 0.9 },
      }),
    });
    multText.anchor.set(0.5);

    wrap.addChild(bgSprite, bgMask, frameGfx, medallionBg, multText);
    this.expandedLayer.addChild(wrap);

    const banner: ExpandedReelBanner = {
      col,
      multiplier,
      winner,
      wrap,
      bgSprite,
      bgMask,
      frameGfx,
      medallionBg,
      multText,
    };
    this.expandedBanners.set(col, banner);
    this.layoutExpandedBanner(banner);
    return banner;
  }

  private layoutExpandedBanner(banner: ExpandedReelBanner): void {
    const colW = this.board.width / ZVH_COLS;
    const reelX = this.board.x + banner.col * colW;
    const cx = reelX + colW * 0.5;
    const cy = this.board.y + this.board.height * 0.5;
    const innerW = Math.max(24, colW - 4);
    const innerH = Math.max(40, this.board.height - 4);

    banner.wrap.position.set(cx, cy);
    // True aspect-preserving cover scale clipped cleanly to the 1x5 reel column (zero squashing!)
    const texW = Math.max(1, banner.bgSprite.texture.width);
    const texH = Math.max(1, banner.bgSprite.texture.height);
    const coverScale = Math.max(innerW / texW, innerH / texH);
    banner.bgSprite.scale.set(coverScale);
    banner.bgMask.clear();
    banner.bgMask
      .roundRect(-innerW * 0.5, -innerH * 0.5, innerW, innerH, 8)
      .fill({ color: 0xffffff, alpha: 1 });

    const rimCol = banner.winner === 'olympus' ? 0x38bdf8 : 0xf97316;
    banner.frameGfx.clear();
    banner.frameGfx
      .roundRect(-innerW * 0.5, -innerH * 0.5, innerW, innerH, 8)
      .stroke({ width: 3.6, color: 0xfde047, alpha: 0.96 });
    banner.frameGfx
      .roundRect(-innerW * 0.5 + 3, -innerH * 0.5 + 3, innerW - 6, innerH - 6, 6)
      .stroke({ width: 2.2, color: rimCol, alpha: 0.85 });

    // Sculpted 3D metallic octagonal gold/fire/lightning medallion crest behind multiplier!
    const medR = Math.min(innerW * 0.44, innerH * 0.105);
    const octPts = (r: number, sx = 1.12, sy = 0.88): number[] => {
      const pts: number[] = [];
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI / 8) + (i * Math.PI) / 4;
        pts.push(Math.cos(ang) * r * sx, Math.sin(ang) * r * sy);
      }
      return pts;
    };
    const isZeusWin = banner.winner === 'olympus';
    const glowHex = isZeusWin ? 0x38bdf8 : 0xf97316;
    const innerCoreHex = isZeusWin ? 0x0c2447 : 0x3b0c06;
    const midRimHex = isZeusWin ? 0x7dd3fc : 0xfb923c;

    banner.medallionBg.clear();
    // Outer radiant aura halo
    banner.medallionBg
      .poly(octPts(medR * 1.24))
      .fill({ color: glowHex, alpha: 0.34 });
    // Sculpted burnished gold outer shield plate
    banner.medallionBg
      .poly(octPts(medR * 1.08))
      .fill({ color: 0xb45309, alpha: 0.96 })
      .stroke({ width: 3.2, color: 0xfef08a, alpha: 0.98 });
    // Inner metallic energy ring & deep enameled crest face
    banner.medallionBg
      .poly(octPts(medR * 0.92))
      .fill({ color: innerCoreHex, alpha: 0.94 })
      .stroke({ width: 2.2, color: midRimHex, alpha: 0.95 });
    // Top specular glass highlight inside crest
    banner.medallionBg
      .roundRect(-medR * 0.62, -medR * 0.56, medR * 1.24, medR * 0.36, medR * 0.18)
      .fill({ color: 0xffffff, alpha: 0.16 });
    banner.medallionBg.position.set(0, -innerH * 0.02);

    const fontSz = Math.max(20, Math.min(46, Math.round(innerW * 0.34)));
    banner.multText.style.fontSize = fontSz;
    banner.multText.position.set(0, -innerH * 0.02);
  }

  private reflowAll(): void {
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < this.tiles[c].length; r++) {
        const t = this.tiles[c][r];
        if (t) this.applyTileGeometry(t, c, r);
      }
    }
    this.expandedBanners.forEach((b) => this.layoutExpandedBanner(b));
  }

  /**
   * Deterministically locks every one of the 25 cells (5x5) to exact grid center coordinates,
   * valid scale, and visibility so no cell can ever remain empty or clipped at the top edge.
   */
  private snapAllTilesToGrid(): void {
    for (let c = 0; c < ZVH_COLS; c++) {
      const colIsSticky = this.expandedBanners.has(c);
      for (let r = 0; r < ZVH_ROWS; r++) {
        const t = this.tiles[c]?.[r];
        if (!t) continue;
        const pos = this.getCellCenter(c, r);
        t.wrap.position.set(pos.x, pos.y);
        t.wrap.alpha = colIsSticky ? 0 : 1;
        t.sprite.scale.set(t.baseScale);
      }
    }
  }

  public syncStickyWilds(sticky: Partial<Record<number, StickyExpandingWild>>): void {
    // Remove banners no longer sticky and restore underlying tile visibility cleanly
    Array.from(this.expandedBanners.keys()).forEach((col) => {
      if (!sticky[col]) {
        this.expandedBanners.get(col)?.wrap.destroy({ children: true });
        this.expandedBanners.delete(col);
        for (let r = 0; r < ZVH_ROWS; r++) {
          const t = this.tiles[col]?.[r];
          if (t) t.wrap.alpha = 1;
        }
      }
    });
    // Ensure all active sticky banners are present
    for (let c = 0; c < ZVH_COLS; c++) {
      const st = sticky[c];
      if (st && !this.expandedBanners.has(c)) {
        this.createExpandedBanner(c, st.multiplier, st.winner);
      }
    }
  }

  public clearExpandedBanners(): void {
    this.expandedBanners.forEach((b) => b.wrap.destroy({ children: true }));
    this.expandedBanners.clear();
    this.effects.clearPaylines();
    for (let c = 0; c < this.tiles.length; c++) {
      for (let r = 0; r < (this.tiles[c]?.length ?? 0); r++) {
        const t = this.tiles[c][r];
        if (t) {
          t.wrap.alpha = 1;
          t.winOutline.visible = false;
        }
      }
    }
  }

  public renderImmediateGrid(grid: ZvhSymbolId[][]): void {
    this.killTweens();
    this.effects.clearPaylines();
    this.clearExpandedBanners();
    this.clearTiles();
    this.tiles = [];
    for (let c = 0; c < ZVH_COLS; c++) {
      const colArr: (ReelTile | null)[] = [];
      for (let r = 0; r < ZVH_ROWS; r++) {
        const t = this.createTile(grid[c][r], c, r);
        this.tilesLayer.addChild(t.wrap);
        colArr.push(t);
      }
      this.tiles.push(colArr);
    }
  }

  private clearTiles(): void {
    for (const colArr of this.tiles) {
      for (const t of colArr) t?.wrap.destroy({ children: true });
    }
    this.tiles = [];
  }

  private killTweens(): void {
    for (const tw of this.activeTweens) tw.kill();
    this.activeTweens = [];
  }

  private trackTween<T extends gsap.core.Tween | gsap.core.Timeline>(tw: T): T {
    this.activeTweens.push(tw);
    return tw;
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(() => {
      if (!this.container.destroyed) resolve();
    }, ms));
  }

  private animateLanding(
    tile: ReelTile,
    targetY: number,
    dur: number,
    delay: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((res) => {
      const overshoot = turbo ? 4 : 9;
      const tl = this.trackTween(gsap.timeline({ delay, onComplete: () => res() }));
      tl.to(tile.wrap, { y: targetY + overshoot, duration: dur, ease: 'power2.in' });
      tl.to(
        tile.wrap,
        { y: targetY, duration: turbo ? 0.08 : 0.19, ease: 'elastic.out(1, 0.5)' },
        '>'
      );
      tl.fromTo(
        tile.sprite.scale,
        { x: tile.baseScale * 1.07, y: tile.baseScale * 0.93 },
        {
          x: tile.baseScale,
          y: tile.baseScale,
          duration: turbo ? 0.08 : 0.18,
          ease: 'elastic.out(1, 0.5)',
        },
        '<'
      );
    });
  }

  public async playSpin(
    result: ZvhSpinResult,
    turbo: boolean,
    isFreeSpin: boolean,
    callbacks?: ZvhPlaybackCallbacks
  ): Promise<void> {
    this.killTweens();
    this.effects.clearPaylines();

    // In base game, clear previous spin's temporary expanded banners before spinning
    if (!isFreeSpin) {
      this.clearExpandedBanners();
    }

    // 1. Drop outgoing non-sticky tiles cleanly
    const exitDur = turbo ? 0.1 : 0.2;
    const exitPromises: Promise<void>[] = [];
    for (let c = 0; c < this.tiles.length; c++) {
      if (this.expandedBanners.has(c)) continue;
      for (let r = 0; r < this.tiles[c].length; r++) {
        const tile = this.tiles[c][r];
        if (!tile) continue;
        exitPromises.push(
          new Promise((res) => {
            this.trackTween(
              gsap.to(tile.wrap, {
                y: this.board.y + this.board.height + 90,
                alpha: 0.2,
                duration: exitDur,
                delay: c * (turbo ? 0.01 : 0.025),
                ease: 'power2.in',
                onComplete: () => res(),
              })
            );
          })
        );
      }
    }
    if (exitPromises.length > 0) await Promise.all(exitPromises);
    this.clearTiles();

    // 2. Drop new 5x5 reels with dramatic Reel 5 anticipation after 2 Scatters (Reels 1 & 3)!
    this.tiles = Array.from({ length: ZVH_COLS }, () =>
      new Array<ReelTile | null>(ZVH_ROWS).fill(null)
    );

    const hasScatterReel0 = result.rawGrid[0].includes('scatter');
    const hasScatterReel2 = result.rawGrid[2].includes('scatter');
    let anticipationActive = false;
    const allColLandedPromises: Promise<void>[] = [];

    for (let c = 0; c < ZVH_COLS; c++) {
      const colIsSticky = this.expandedBanners.has(c);
      const colHasScatter = result.rawGrid[c].includes('scatter');
      const colHasNewExpWild = result.newExpandingWilds.some((e) => e.col === c);

      // Dramatic Reel 5 Anticipation when Scatters landed on BOTH Reel 1 (col 0) and Reel 3 (col 2)!
      const isReel5Anticipation = !turbo && !isFreeSpin && c === 4 && hasScatterReel0 && hasScatterReel2;
      if (isReel5Anticipation) {
        anticipationActive = true;
        callbacks?.onAnticipationChange?.(true);
        audioManager.play(this.mode === 'olympus' ? 'anticipation' : 'taiko_anticipation', {
          volumeScale: 0.9,
        });
        const colW = this.board.width / ZVH_COLS;
        this.effects.setAnticipationColumn(
          true,
          this.mode,
          this.board.x + colW * c,
          this.board.y,
          colW,
          this.board.height
        );
        await this.wait(920);
      }

      const dropDur = isReel5Anticipation ? 0.42 : turbo ? 0.13 : 0.34;
      const colPromises: Promise<void>[] = [];
      const rowH = this.board.height / ZVH_ROWS;

      for (let r = 0; r < ZVH_ROWS; r++) {
        const sym = result.rawGrid[c][r];
        const tile = this.createTile(sym, c, r);
        const pos = this.getCellCenter(c, r);
        tile.wrap.position.set(pos.x, this.board.y - (ZVH_ROWS - r) * rowH - 24);
        tile.wrap.alpha = colIsSticky ? 0 : 1;
        this.tilesLayer.addChild(tile.wrap);
        this.tiles[c][r] = tile;

        if (!colIsSticky) {
          colPromises.push(
            this.animateLanding(
              tile,
              pos.y,
              dropDur,
              (ZVH_ROWS - 1 - r) * (turbo ? 0.008 : 0.022),
              turbo
            )
          );
        } else {
          tile.wrap.y = pos.y;
        }
      }

      const onColLanded = () => {
        if (!colIsSticky) audioManager.playDrop(c);
        if (colHasScatter) {
          audioManager.play('scatter_land', { rate: 0.96 + c * 0.04 });
          this.pulseSymbolsInCol(c, 'scatter');
        }
        if (colHasNewExpWild) {
          audioManager.play('spot_charge', { rate: 1.05, volumeScale: 0.9 });
          this.pulseSymbolsInCol(c, 'exp_wild');
        }
      };

      const colDone = Promise.all(colPromises).then(onColLanded);
      allColLandedPromises.push(colDone);

      if (isReel5Anticipation) {
        await colDone;
      } else {
        await this.wait(turbo ? 32 : 95);
      }
    }

    // CRITICAL: Wait for EVERY reel (including Reels 4 & 5!) to finish landing and snap all 25 cells!
    await Promise.all(allColLandedPromises);
    this.snapAllTilesToGrid();
    await this.wait(turbo ? 70 : 180);
    if (anticipationActive) {
      this.effects.setAnticipationColumn(false);
      callbacks?.onAnticipationChange?.(false);
    }

    // 3. EXPANDING WILDS WITH ZEUS VS HADES BATTLE (~1000ms per reel in Normal mode!)
    for (const ew of result.newExpandingWilds) {
      callbacks?.onGodReaction?.('battle');

      const colW = this.board.width / ZVH_COLS;
      const reelX = this.board.x + ew.col * colW;
      const reelY = this.board.y;

      // Pulse the landed Expanding Wild tile briefly before vertical expansion
      const landedTile = this.tiles[ew.col]?.[ew.landedRow];
      if (landedTile) {
        landedTile.winOutline.visible = true;
        this.trackTween(
          gsap.to(landedTile.sprite.scale, {
            x: landedTile.baseScale * 1.24,
            y: landedTile.baseScale * 1.24,
            duration: turbo ? 0.09 : 0.2,
            ease: 'back.out(2.4)',
          })
        );
      }
      await this.wait(turbo ? 90 : 220);

      // Expand vertically across all 5 rows of this reel!
      const banner = this.createExpandedBanner(ew.col, ew.multiplier, ew.winner, 'VS');
      banner.wrap.scale.set(1, 0.16);
      banner.medallionBg.alpha = 0;
      banner.multText.alpha = 0;

      audioManager.play('gong', { rate: 1.18, volumeScale: 0.65 });
      await new Promise<void>((res) => {
        this.trackTween(
          gsap.to(banner.wrap.scale, {
            x: 1,
            y: 1,
            duration: turbo ? 0.12 : 0.26,
            ease: 'back.out(1.4)',
            onComplete: () => res(),
          })
        );
      });

      // Hide underlying tiles on this column cleanly
      for (let r = 0; r < ZVH_ROWS; r++) {
        const t = this.tiles[ew.col]?.[r];
        if (t) t.wrap.alpha = 0;
      }

      // Dramatic Zeus vs Hades Battle Clash + Cycling Multiplier Ticker!
      banner.medallionBg.alpha = 0.85;
      banner.multText.alpha = 1;
      let cycleIdx = 0;
      const tickerId = window.setInterval(() => {
        const sample = ZVH_BATTLE_MULTIPLIERS[cycleIdx % ZVH_BATTLE_MULTIPLIERS.length];
        banner.multText.text = `${sample}×`;
        cycleIdx += 1;
      }, turbo ? 45 : 68);

      audioManager.play('lion_roar', { rate: ew.winner === 'olympus' ? 1.12 : 0.86, volumeScale: 0.72 });
      await this.effects.playBattleClash(
        reelX,
        reelY,
        colW,
        this.board.height,
        ew.winner,
        ew.multiplier,
        turbo
      );
      window.clearInterval(tickerId);

      // Lock & Pop the Winning Multiplier Medallion (2x to 100x)!
      banner.multText.text = `${ew.multiplier}×`;
      banner.medallionBg.alpha = 1;
      audioManager.play(ew.multiplier >= 20 ? 'bomb_explode' : 'spot_charge', {
        rate: ew.multiplier >= 20 ? 0.95 : 1.25,
        volumeScale: 0.92,
      });

      this.trackTween(
        gsap.fromTo(
          banner.multText.scale,
          { x: 2.1, y: 2.1 },
          { x: 1, y: 1, duration: turbo ? 0.16 : 0.38, ease: 'elastic.out(1, 0.45)' }
        )
      );
      this.trackTween(
        gsap.fromTo(
          banner.medallionBg.scale,
          { x: 1.5, y: 1.5 },
          { x: 1, y: 1, duration: turbo ? 0.16 : 0.34, ease: 'back.out(2)' }
        )
      );

      callbacks?.onExpandingWildBattle?.(ew.col, ew.multiplier, ew.winner);
      await this.wait(turbo ? 160 : 380);
    }

    // 4. Illuminate Winning Paylines & Celebrate Wins!
    if (result.lineWins.length > 0 && result.totalWin > 0) {
      callbacks?.onGodReaction?.(result.winMultiplier >= 15 ? 'big_win' : 'win');
      audioManager.play(result.winMultiplier >= 15 ? 'big_win' : 'cascade', { volumeScale: 0.78 });

      const winCellKeys = new Set<string>();
      const paylineVisuals = result.lineWins.map((lw) => {
        const pts = lw.positions.map((p) => {
          winCellKeys.add(`${p.col}:${p.row}`);
          return this.getCellCenter(p.col, p.row);
        });
        return { lineIndex: lw.lineIndex, points: pts };
      });

      this.effects.drawPaylines(paylineVisuals);

      // Highlight winning tiles & gently dim non-winning tiles
      for (let c = 0; c < ZVH_COLS; c++) {
        if (this.expandedBanners.has(c)) continue;
        for (let r = 0; r < ZVH_ROWS; r++) {
          const tile = this.tiles[c]?.[r];
          if (!tile) continue;
          const isWin = winCellKeys.has(`${c}:${r}`);
          tile.winOutline.visible = isWin;
          if (isWin) {
            this.trackTween(
              gsap.fromTo(
                tile.sprite.scale,
                { x: tile.baseScale * 1.18, y: tile.baseScale * 1.18 },
                { x: tile.baseScale, y: tile.baseScale, duration: turbo ? 0.2 : 0.48, ease: 'elastic.out(1, 0.5)' }
              )
            );
          } else {
            this.trackTween(gsap.to(tile.wrap, { alpha: 0.42, duration: turbo ? 0.1 : 0.22 }));
          }
        }
      }

      // Pulse participating Expanded Wild reels!
      this.expandedBanners.forEach((b) => {
        this.trackTween(
          gsap.fromTo(
            b.multText.scale,
            { x: 1.28, y: 1.28 },
            { x: 1, y: 1, duration: turbo ? 0.18 : 0.44, ease: 'elastic.out(1, 0.5)' }
          )
        );
      });

      const cx = this.board.x + this.board.width * 0.5;
      const cy = this.board.y + this.board.height * 0.48;
      this.effects.spawnFloatingWin(cx, cy, result.totalWin, formatCompactCoins, this.mode);
      callbacks?.onPaylineWin?.(result.totalWin, result.lineWins.length);

      await this.wait(turbo ? 320 : 880);

      // Restore full brightness cleanly
      for (let c = 0; c < ZVH_COLS; c++) {
        if (this.expandedBanners.has(c)) continue;
        for (let r = 0; r < ZVH_ROWS; r++) {
          const tile = this.tiles[c]?.[r];
          if (tile) {
            tile.wrap.alpha = 1;
            tile.winOutline.visible = false;
          }
        }
      }
    }

    // 5. Celebrate 3 Temple Scatters (Free Spins Trigger!)
    if (result.triggeredFreeSpins) {
      audioManager.play('free_spins_trigger');
      for (const pos of result.scatterPositions) {
        const t = this.tiles[pos.col]?.[pos.row];
        if (!t) continue;
        t.winOutline.visible = true;
        const cPos = this.getCellCenter(pos.col, pos.row);
        this.effects.spawnEnergyBurst(cPos.x, cPos.y, this.mode, 18);
        this.trackTween(
          gsap.fromTo(
            t.sprite.scale,
            { x: t.baseScale * 1.32, y: t.baseScale * 1.32 },
            { x: t.baseScale, y: t.baseScale, duration: 0.65, ease: 'elastic.out(1, 0.45)' }
          )
        );
      }
      await this.wait(turbo ? 420 : 980);
    }
  }

  private pulseSymbolsInCol(col: number, targetSym: ZvhSymbolId): void {
    const colArr = this.tiles[col];
    if (!colArr) return;
    for (let r = 0; r < colArr.length; r++) {
      const t = colArr[r];
      if (!t || t.symbol !== targetSym) continue;
      const pos = this.getCellCenter(col, r);
      this.effects.spawnEnergyBurst(pos.x, pos.y, this.mode, 12);
      this.trackTween(
        gsap.fromTo(
          t.sprite.scale,
          { x: t.baseScale * 1.26, y: t.baseScale * 1.26 },
          { x: t.baseScale, y: t.baseScale, duration: 0.44, ease: 'elastic.out(1, 0.45)' }
        )
      );
    }
  }

  public updateIdle(dt: number): void {
    this.idleTime += dt;
    const pulse = 1 + 0.032 * Math.sin(this.idleTime * 3.6);
    for (let c = 0; c < this.tiles.length; c++) {
      if (this.expandedBanners.has(c)) continue;
      for (let r = 0; r < this.tiles[c].length; r++) {
        const t = this.tiles[c][r];
        if (!t) continue;
        if (t.symbol === 'scatter' || t.symbol === 'exp_wild' || t.symbol === 'wild') {
          if (!gsap.isTweening(t.sprite.scale)) {
            t.sprite.scale.set(t.baseScale * pulse);
          }
        }
      }
    }
    // Gentle energy pulse on Sticky Expanded Wild medallions
    const medPulse = 1 + 0.04 * Math.sin(this.idleTime * 4.4);
    this.expandedBanners.forEach((b) => {
      if (!gsap.isTweening(b.multText.scale)) {
        b.multText.scale.set(medPulse);
      }
    });
  }

  public destroy(): void {
    this.killTweens();
    this.clearExpandedBanners();
    this.clearTiles();
    this.container.destroy({ children: true });
  }
}
