import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle, type Ticker } from 'pixi.js';
import {
  SUGAR_RUSH_GRID_COLS,
  SUGAR_RUSH_GRID_ROWS,
  spotHitsToMultiplier,
} from '../config/mathConfig';

interface SpotVisualStyle {
  fill: number;
  fillAlpha: number;
  border: number;
  borderAlpha: number;
  borderWidth: number;
  glow: number;
  glowAlpha: number;
  pillFill: number;
  pillAlpha: number;
  pillBorder: number;
  textColor: number;
  pulseSpeed: number;
  isElectric: boolean;
}

/**
 * Progressive visual intensity scale engineered for crystal-clear legibility
 * even when ALL 49 cells are active in Super Free Spins:
 * - Marked (1 hit): ultra-subtle rose outline
 * - 2x–4x: discreet translucent tint + tiny bottom-right dark badge (never covers candies!)
 * - 8x–16x: medium luminous purple glow
 * - 32x–64x: intense metallic gold (#E5B84B / #F59E0B) radiance
 * - 128x–1024x: blazing neon fire & electric plasma glow
 */
function getStyleForHits(hits: number): SpotVisualStyle {
  if (hits <= 0) {
    return {
      fill: 0x0b0e14,
      fillAlpha: 0.28,
      border: 0xffffff,
      borderAlpha: 0.06,
      borderWidth: 1,
      glow: 0xffffff,
      glowAlpha: 0,
      pillFill: 0x0b0e14,
      pillAlpha: 0,
      pillBorder: 0xffffff,
      textColor: 0xffffff,
      pulseSpeed: 0,
      isElectric: false,
    };
  }
  if (hits === 1) {
    return {
      fill: 0xf472b6,
      fillAlpha: 0.09,
      border: 0xf472b6,
      borderAlpha: 0.42,
      borderWidth: 1.2,
      glow: 0xec4899,
      glowAlpha: 0.10,
      pillFill: 0x0b0e14,
      pillAlpha: 0,
      pillBorder: 0xf472b6,
      textColor: 0xfdf2f8,
      pulseSpeed: 1.6,
      isElectric: false,
    };
  }

  const mult = spotHitsToMultiplier(hits);
  if (mult === 2) {
    // Ultra-discreet so 49 active 2x cells in Super Bonus stay 100% readable!
    return {
      fill: 0xec4899,
      fillAlpha: 0.13,
      border: 0xf472b6,
      borderAlpha: 0.42,
      borderWidth: 1.2,
      glow: 0xec4899,
      glowAlpha: 0.08,
      pillFill: 0x0b0e14,
      pillAlpha: 0.86,
      pillBorder: 0xf472b6,
      textColor: 0xf8fafc,
      pulseSpeed: 1.8,
      isElectric: false,
    };
  }
  if (mult === 4) {
    return {
      fill: 0xdb2777,
      fillAlpha: 0.21,
      border: 0xf9a8d4,
      borderAlpha: 0.56,
      borderWidth: 1.4,
      glow: 0xf43f5e,
      glowAlpha: 0.18,
      pillFill: 0x1e0b1a,
      pillAlpha: 0.90,
      pillBorder: 0xf472b6,
      textColor: 0xfce7f3,
      pulseSpeed: 2.3,
      isElectric: false,
    };
  }
  if (mult <= 16) {
    // 8x–16x: Medium Luminous Violet Glow
    return {
      fill: 0x7c3aed,
      fillAlpha: mult === 16 ? 0.36 : 0.29,
      border: 0xc084fc,
      borderAlpha: 0.78,
      borderWidth: 1.7,
      glow: 0xa855f7,
      glowAlpha: mult === 16 ? 0.36 : 0.26,
      pillFill: 0x2e1065,
      pillAlpha: 0.94,
      pillBorder: 0xd8b4fe,
      textColor: 0xf5d0fe,
      pulseSpeed: 3.2,
      isElectric: false,
    };
  }
  if (mult <= 64) {
    // 32x–64x: Intense Metallic Gold Radiance
    return {
      fill: 0xd97706,
      fillAlpha: mult === 64 ? 0.52 : 0.44,
      border: 0xe5b84b,
      borderAlpha: 0.94,
      borderWidth: 2.1,
      glow: 0xf59e0b,
      glowAlpha: mult === 64 ? 0.56 : 0.44,
      pillFill: 0x451a03,
      pillAlpha: 0.96,
      pillBorder: 0xfde047,
      textColor: 0xfef08a,
      pulseSpeed: 4.4,
      isElectric: false,
    };
  }
  // 128x–1024x: Blazing Electric Fire & Neon Plasma!
  const isMaxTier = mult >= 512;
  return {
    fill: isMaxTier ? 0xe11d48 : 0xea580c,
    fillAlpha: isMaxTier ? 0.72 : 0.62,
    border: isMaxTier ? 0x22d3ee : 0xfef08a,
    borderAlpha: 1.0,
    borderWidth: 2.5,
    glow: isMaxTier ? 0x06b6d4 : 0xff2a6d,
    glowAlpha: isMaxTier ? 0.85 : 0.70,
    pillFill: isMaxTier ? 0x083344 : 0x4c0519,
    pillAlpha: 0.98,
    pillBorder: isMaxTier ? 0x22d3ee : 0xfde047,
    textColor: 0xffffff,
    pulseSpeed: 6.2,
    isElectric: true,
  };
}

interface SpotCellNode {
  container: Container;
  overlayNode: Container;
  glowGfx: Graphics;
  tileGfx: Graphics;
  pillBg: Graphics;
  label: Text;
  hits: number;
  phaseOffset: number;
}

/**
 * Renders Sugar Rush 1000 7x7 multiplier spots behind symbols (`container`)
 * and compact, clean bottom-right corner badges above symbols (`overlayContainer`).
 */
export class MultiplierSpotsLayer {
  public readonly container: Container;
  public readonly overlayContainer: Container;
  private readonly ticker: Ticker;
  private cells: SpotCellNode[][] = [];
  private cellSize = 64;
  private elapsed = 0;
  private readonly tickFn: (t: Ticker) => void;

  constructor(ticker: Ticker) {
    this.ticker = ticker;
    this.container = new Container();
    this.overlayContainer = new Container();

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      const colNodes: SpotCellNode[] = [];
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const cellContainer = new Container();
        const glowGfx = new Graphics();
        glowGfx.blendMode = 'add';
        const tileGfx = new Graphics();
        cellContainer.addChild(glowGfx, tileGfx);
        this.container.addChild(cellContainer);

        const overlayNode = new Container();
        const pillBg = new Graphics();
        const label = new Text({
          text: '',
          style: new TextStyle({
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: 12,
            fontWeight: '800',
            fill: 0xffffff,
            align: 'center',
          }),
        });
        label.anchor.set(0.5);
        overlayNode.addChild(pillBg, label);
        this.overlayContainer.addChild(overlayNode);

        colNodes.push({
          container: cellContainer,
          overlayNode,
          glowGfx,
          tileGfx,
          pillBg,
          label,
          hits: 0,
          phaseOffset: c * 0.43 + r * 0.67,
        });
      }
      this.cells.push(colNodes);
    }

    this.tickFn = (t: Ticker) => {
      this.elapsed += t.deltaMS * 0.001;
      this.updateAmbientPulse();
    };
    this.ticker.add(this.tickFn);
  }

  public layout(boardX: number, boardY: number, cellSize: number): void {
    this.cellSize = cellSize;
    this.container.position.set(boardX, boardY);
    this.overlayContainer.position.set(boardX, boardY);

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        const cx = c * cellSize + cellSize * 0.5;
        const cy = r * cellSize + cellSize * 0.5;
        node.container.position.set(cx, cy);
        node.overlayNode.position.set(cx, cy);
        this.redrawCell(node);
      }
    }
  }

  public setAllSpots(spots: number[][], animateWave = false): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const hits = spots[c]?.[r] ?? 0;
        const node = this.cells[c][r];
        node.hits = hits;
        this.redrawCell(node);

        if (animateWave && hits > 0) {
          node.container.scale.set(0.55);
          node.overlayNode.scale.set(0.55);
          gsap.to([node.container.scale, node.overlayNode.scale], {
            x: 1,
            y: 1,
            duration: 0.36,
            delay: (c + r) * 0.022,
            ease: 'back.out(1.8)',
          });
        }
      }
    }
  }

  public upgradeCell(col: number, row: number, newHits: number): void {
    const node = this.cells[col]?.[row];
    if (!node) return;
    node.hits = newHits;
    this.redrawCell(node);

    gsap.killTweensOf(node.container.scale);
    gsap.killTweensOf(node.overlayNode.scale);
    node.container.scale.set(1.22);
    node.overlayNode.scale.set(1.36);
    gsap.to(node.container.scale, {
      x: 1,
      y: 1,
      duration: 0.38,
      ease: 'elastic.out(1, 0.5)',
    });
    gsap.to(node.overlayNode.scale, {
      x: 1,
      y: 1,
      duration: 0.42,
      ease: 'elastic.out(1, 0.45)',
    });
  }

  public clearAll(animate = false): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (animate && node.hits > 0) {
          gsap.to([node.container, node.overlayNode], {
            alpha: 0.2,
            duration: 0.16,
            onComplete: () => {
              node.hits = 0;
              node.container.alpha = 1;
              node.overlayNode.alpha = 1;
              this.redrawCell(node);
            },
          });
        } else {
          node.hits = 0;
          node.container.alpha = 1;
          node.overlayNode.alpha = 1;
          this.redrawCell(node);
        }
      }
    }
  }

  private redrawCell(node: SpotCellNode): void {
    const size = this.cellSize;
    const pad = Math.max(2, size * 0.048);
    const w = size - pad * 2;
    const r = Math.max(6, size * 0.14);
    const style = getStyleForHits(node.hits);

    node.glowGfx.clear();
    node.tileGfx.clear();
    node.pillBg.clear();

    if (node.hits <= 0) {
      node.tileGfx
        .roundRect(-w / 2, -w / 2, w, w, r)
        .fill({ color: style.fill, alpha: style.fillAlpha })
        .stroke({ color: style.border, alpha: style.borderAlpha, width: 1 });
      node.label.visible = false;
      node.overlayNode.visible = false;
      return;
    }

    // Progressive outer glow (very subtle at 2x, blazing at 32x–1024x)
    if (style.glowAlpha > 0.01) {
      node.glowGfx
        .roundRect(-w / 2 - 2, -w / 2 - 2, w + 4, w + 4, r + 2)
        .fill({ color: style.glow, alpha: style.glowAlpha * 0.55 });
    }

    // Translucent tinted tile
    node.tileGfx
      .roundRect(-w / 2, -w / 2, w, w, r)
      .fill({ color: style.fill, alpha: style.fillAlpha })
      .stroke({
        color: style.border,
        alpha: style.borderAlpha,
        width: style.borderWidth,
      });

    if (node.hits === 1) {
      // Subtle marked corner indicator dot (zero symbol obstruction)
      const dotR = Math.max(2.5, size * 0.055);
      node.tileGfx
        .circle(w * 0.5 - dotR * 2.1, w * 0.5 - dotR * 2.1, dotR)
        .fill({ color: 0xf9a8d4, alpha: 0.72 });
      node.label.visible = false;
      node.overlayNode.visible = false;
      return;
    }

    const mult = spotHitsToMultiplier(node.hits);
    const textStr = `${mult}×`;
    // Compact, crisp corner badge: tiny for 2x–4x, progressively bolder for 32x–1024x
    const isHighTier = mult >= 32;
    const fontScale =
      mult >= 1000
        ? 0.165
        : mult >= 100
          ? 0.18
          : isHighTier
            ? 0.21
            : 0.19;
    const fontSize = Math.max(8, Math.round(size * fontScale));

    node.label.text = textStr;
    node.label.style.fontSize = fontSize;
    node.label.style.fill = style.textColor;

    const pillH = Math.max(12, Math.round(fontSize * 1.38));
    const pillW = Math.min(
      w - 3,
      Math.max(pillH * 1.35, Math.round(textStr.length * fontSize * 0.64 + 7))
    );

    // Pin cleanly to bottom-right corner so the candy center stays 100% unobstructed!
    const px = w * 0.5 - pillW * 0.5 - 1.5;
    const py = w * 0.5 - pillH * 0.5 - 1.5;

    node.pillBg
      .roundRect(px - pillW / 2, py - pillH / 2, pillW, pillH, Math.min(5, pillH / 2))
      .fill({ color: style.pillFill, alpha: style.pillAlpha })
      .stroke({
        color: style.pillBorder,
        width: style.isElectric ? 1.6 : 1,
        alpha: mult <= 4 ? 0.65 : 0.95,
      });

    node.label.position.set(px, py);
    node.label.visible = true;
    node.overlayNode.visible = true;
  }

  private updateAmbientPulse(): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (node.hits < 2) continue;
        const style = getStyleForHits(node.hits);
        const wave = 0.5 + 0.5 * Math.sin(this.elapsed * style.pulseSpeed + node.phaseOffset);
        // 2x stays calm & steady; 32x+ breathes intensely
        const amp = style.isElectric ? 0.65 : node.hits >= 6 ? 0.42 : 0.18;
        node.glowGfx.alpha = 0.65 + wave * amp;
      }
    }
  }

  public destroy(): void {
    this.ticker.remove(this.tickFn);
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        gsap.killTweensOf(this.cells[c][r].container);
        gsap.killTweensOf(this.cells[c][r].container.scale);
        gsap.killTweensOf(this.cells[c][r].overlayNode);
        gsap.killTweensOf(this.cells[c][r].overlayNode.scale);
      }
    }
    this.container.destroy({ children: true });
    this.overlayContainer.destroy({ children: true });
  }
}
