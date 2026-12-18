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
 * Progressive visual intensity scale calibrated for the bright frosted cream
 * glass playfield (`rgba(255, 245, 250, 0.88)`) so even ALL 49 active cells
 * in Super Free Spins stay crystal-clear and candy symbols pop with contrast:
 * - Unmarked (0 hits): airy frosted cream cell with delicate pastel-rose divider
 * - Marked (1 hit): soft candy-pink translucent wrapper highlight
 * - 2x–4x: vibrant yet translucent rose/magenta wrapper + compact crisp bottom-right badge
 * - 8x–16x: rich royal violet translucent glow
 * - 32x–64x: radiant golden-amber glow
 * - 128x–1024x: blazing electric purple/magenta & neon gold energy
 */
function getStyleForHits(hits: number): SpotVisualStyle {
  if (hits <= 0) {
    return {
      fill: 0xffffff,
      fillAlpha: 0.34,
      border: 0xe3b4cc,
      borderAlpha: 0.55,
      borderWidth: 1,
      glow: 0xffffff,
      glowAlpha: 0,
      pillFill: 0xffffff,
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
      fillAlpha: 0.16,
      border: 0xec4899,
      borderAlpha: 0.55,
      borderWidth: 1.3,
      glow: 0xf472b6,
      glowAlpha: 0.14,
      pillFill: 0x9d174d,
      pillAlpha: 0,
      pillBorder: 0xf9a8d4,
      textColor: 0xffffff,
      pulseSpeed: 1.6,
      isElectric: false,
    };
  }

  const mult = spotHitsToMultiplier(hits);
  if (mult === 2) {
    // Clean, soft translucent candy-pink wrapper so all 49 cells in Super Bonus keep candies 100% legible!
    return {
      fill: 0xf472b6,
      fillAlpha: 0.22,
      border: 0xdb2777,
      borderAlpha: 0.62,
      borderWidth: 1.3,
      glow: 0xf472b6,
      glowAlpha: 0.12,
      pillFill: 0x9d174d,
      pillAlpha: 0.92,
      pillBorder: 0xfde68a,
      textColor: 0xffffff,
      pulseSpeed: 1.8,
      isElectric: false,
    };
  }
  if (mult === 4) {
    return {
      fill: 0xec4899,
      fillAlpha: 0.31,
      border: 0xbe185d,
      borderAlpha: 0.78,
      borderWidth: 1.5,
      glow: 0xf43f5e,
      glowAlpha: 0.22,
      pillFill: 0x831843,
      pillAlpha: 0.95,
      pillBorder: 0xfde047,
      textColor: 0xffffff,
      pulseSpeed: 2.3,
      isElectric: false,
    };
  }
  if (mult <= 16) {
    // 8x–16x: Vivid Royal Violet Glow
    return {
      fill: 0x8b5cf6,
      fillAlpha: mult === 16 ? 0.44 : 0.36,
      border: 0x6d28d9,
      borderAlpha: 0.88,
      borderWidth: 1.8,
      glow: 0xa855f7,
      glowAlpha: mult === 16 ? 0.38 : 0.28,
      pillFill: 0x4c1d95,
      pillAlpha: 0.96,
      pillBorder: 0xfde047,
      textColor: 0xffffff,
      pulseSpeed: 3.2,
      isElectric: false,
    };
  }
  if (mult <= 64) {
    // 32x–64x: Radiant Golden-Amber Glow
    return {
      fill: 0xf59e0b,
      fillAlpha: mult === 64 ? 0.56 : 0.46,
      border: 0xb45309,
      borderAlpha: 0.96,
      borderWidth: 2.2,
      glow: 0xfbbf24,
      glowAlpha: mult === 64 ? 0.56 : 0.44,
      pillFill: 0x78350f,
      pillAlpha: 0.98,
      pillBorder: 0xfef08a,
      textColor: 0xfef08a,
      pulseSpeed: 4.4,
      isElectric: false,
    };
  }
  // 128x–1024x: Blazing Electric Neon Purple & Golden Fire!
  const isMaxTier = mult >= 512;
  return {
    fill: isMaxTier ? 0x9333ea : 0xe11d48,
    fillAlpha: isMaxTier ? 0.72 : 0.62,
    border: isMaxTier ? 0xfde047 : 0xfbbf24,
    borderAlpha: 1.0,
    borderWidth: 2.6,
    glow: isMaxTier ? 0xd946ef : 0xf43f5e,
    glowAlpha: isMaxTier ? 0.75 : 0.62,
    pillFill: isMaxTier ? 0x3b0764 : 0x4c0519,
    pillAlpha: 0.98,
    pillBorder: isMaxTier ? 0x38bdf8 : 0xfde047,
    textColor: 0xffffff,
    pulseSpeed: 6.0,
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

    // Translucent glossy candy-wrapper foil tile
    node.tileGfx
      .roundRect(-w / 2, -w / 2, w, w, r)
      .fill({ color: style.fill, alpha: style.fillAlpha })
      .stroke({
        color: style.border,
        alpha: style.borderAlpha,
        width: style.borderWidth,
      });

    // Diagonal candy-wrapper glossy sheen reflection across upper-left facet
    const hw = w * 0.5;
    const sheenAlpha = node.hits === 1 ? 0.22 : node.hits >= 5 ? 0.34 : 0.26;
    node.tileGfx
      .moveTo(-hw + r * 0.7, -hw + 1.5)
      .lineTo(hw * 0.32, -hw + 1.5)
      .lineTo(-hw + 1.5, hw * 0.32)
      .lineTo(-hw + 1.5, -hw + r * 0.7)
      .closePath()
      .fill({ color: 0xffffff, alpha: sheenAlpha });

    // Subtle candy-wrapper corner star glints on active multiplier cells
    if (node.hits >= 2) {
      const starR = Math.max(2.4, size * 0.055);
      node.tileGfx
        .star(-hw + starR * 1.9, -hw + starR * 1.9, 4, starR, starR * 0.38)
        .fill({ color: 0xffffff, alpha: node.hits >= 5 ? 0.92 : 0.65 });
      if (node.hits >= 4) {
        node.tileGfx
          .star(hw - starR * 1.9, -hw + starR * 1.9, 4, starR * 0.85, starR * 0.34)
          .fill({ color: 0xfef08a, alpha: 0.88 });
      }
    }

    if (node.hits === 1) {
      // Subtle marked candy-wrapper sparkle dot (zero symbol obstruction)
      const dotR = Math.max(2.6, size * 0.058);
      node.tileGfx
        .star(w * 0.5 - dotR * 2.1, w * 0.5 - dotR * 2.1, 4, dotR * 1.35, dotR * 0.5)
        .fill({ color: 0xec4899, alpha: 0.82 });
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
