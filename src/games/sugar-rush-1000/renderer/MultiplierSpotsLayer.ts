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
  glow: number;
  glowAlpha: number;
  textColor: number;
  pulseSpeed: number;
  isElectric: boolean;
}

function getStyleForHits(hits: number): SpotVisualStyle {
  if (hits <= 0) {
    return {
      fill: 0x1a0c2e,
      fillAlpha: 0.24,
      border: 0xffffff,
      glow: 0xffffff,
      glowAlpha: 0,
      textColor: 0xffffff,
      pulseSpeed: 0,
      isElectric: false,
    };
  }
  if (hits === 1) {
    // Luminous pink marked spot (ready to become 2x on next hit)
    return {
      fill: 0xf472b6,
      fillAlpha: 0.34,
      border: 0xfbcfe8,
      glow: 0xec4899,
      glowAlpha: 0.32,
      textColor: 0xfdf2f8,
      pulseSpeed: 2.2,
      isElectric: false,
    };
  }
  const mult = spotHitsToMultiplier(hits);
  if (mult <= 4) {
    // 2x - 4x: Vibrant Candy Pink / Magenta
    return {
      fill: 0xdb2777,
      fillAlpha: 0.62,
      border: 0xf9a8d4,
      glow: 0xf43f5e,
      glowAlpha: 0.48,
      textColor: 0xffffff,
      pulseSpeed: 3.0,
      isElectric: false,
    };
  }
  if (mult <= 16) {
    // 8x - 16x: Royal Electric Purple
    return {
      fill: 0x7c3aed,
      fillAlpha: 0.72,
      border: 0xd8b4fe,
      glow: 0xa855f7,
      glowAlpha: 0.60,
      textColor: 0xfef08a,
      pulseSpeed: 3.8,
      isElectric: false,
    };
  }
  if (mult <= 64) {
    // 32x - 64x: Radiant Liquid Gold
    return {
      fill: 0xd97706,
      fillAlpha: 0.80,
      border: 0xfef08a,
      glow: 0xfbbf24,
      glowAlpha: 0.74,
      textColor: 0xffffff,
      pulseSpeed: 4.8,
      isElectric: false,
    };
  }
  // 128x - 1024x: Blazing Electric Neon Fire!
  return {
    fill: mult >= 512 ? 0xe11d48 : 0xea580c,
    fillAlpha: 0.90,
    border: mult >= 512 ? 0x22d3ee : 0xfef08a,
    glow: mult >= 512 ? 0x06b6d4 : 0xff2a6d,
    glowAlpha: 0.92,
    textColor: 0xffffff,
    pulseSpeed: 6.5,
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
 * Renders the 7x7 Sugar Rush 1000 luminous multiplier spots behind the symbols (`container`)
 * plus crisp always-legible multiplier pills above the symbols (`overlayContainer`).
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
            fontFamily: 'Fredoka, Inter, sans-serif',
            fontSize: 16,
            fontWeight: '900',
            fill: 0xffffff,
            stroke: { color: 0x220728, width: 3.5, join: 'round' },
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
          node.container.scale.set(0.4);
          gsap.to(node.container.scale, {
            x: 1,
            y: 1,
            duration: 0.42,
            delay: (c + r) * 0.025,
            ease: 'back.out(2.2)',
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
    node.container.scale.set(1.32);
    node.overlayNode.scale.set(1.42);
    gsap.to(node.container.scale, {
      x: 1,
      y: 1,
      duration: 0.42,
      ease: 'elastic.out(1, 0.48)',
    });
    gsap.to(node.overlayNode.scale, {
      x: 1,
      y: 1,
      duration: 0.46,
      ease: 'elastic.out(1, 0.45)',
    });
  }

  public clearAll(animate = false): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (animate && node.hits > 0) {
          gsap.to([node.container, node.overlayNode], {
            alpha: 0.25,
            duration: 0.18,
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
    const pad = Math.max(2, size * 0.055);
    const w = size - pad * 2;
    const r = Math.max(6, size * 0.16);
    const style = getStyleForHits(node.hits);

    node.glowGfx.clear();
    node.tileGfx.clear();
    node.pillBg.clear();

    if (node.hits <= 0) {
      node.tileGfx
        .roundRect(-w / 2, -w / 2, w, w, r)
        .fill({ color: style.fill, alpha: style.fillAlpha })
        .stroke({ color: 0xfbcfe8, alpha: 0.14, width: 1 });
      node.label.visible = false;
      node.overlayNode.visible = false;
      return;
    }

    // Additive outer aura glow
    node.glowGfx
      .roundRect(-w / 2 - 3, -w / 2 - 3, w + 6, w + 6, r + 2)
      .fill({ color: style.glow, alpha: style.glowAlpha * 0.62 });

    // Main vibrant luminous tile
    node.tileGfx
      .roundRect(-w / 2, -w / 2, w, w, r)
      .fill({ color: style.fill, alpha: style.fillAlpha })
      .stroke({
        color: style.border,
        alpha: node.hits >= 2 ? 0.95 : 0.72,
        width: style.isElectric ? 2.8 : 2,
      });

    // Glossy inner top-half candy highlight strip
    node.tileGfx
      .roundRect(-w / 2 + 3, -w / 2 + 2, w - 6, w * 0.36, Math.max(3, r * 0.6))
      .fill({ color: 0xffffff, alpha: node.hits >= 2 ? 0.26 : 0.16 });

    if (node.hits === 1) {
      // Marked spot (ready for 2x on next explosion): subtle glowing candy dot marker
      node.tileGfx
        .circle(0, 0, Math.max(4, size * 0.11))
        .fill({ color: 0xfdf2f8, alpha: 0.42 });
      node.label.visible = false;
      node.overlayNode.visible = false;
      return;
    }

    const mult = spotHitsToMultiplier(node.hits);
    const textStr = `${mult}×`;
    const fontScale = mult >= 1000 ? 0.20 : mult >= 100 ? 0.225 : mult >= 10 ? 0.25 : 0.28;
    const fontSize = Math.max(9, Math.round(size * fontScale));

    node.label.text = textStr;
    node.label.style.fontSize = fontSize;
    node.label.style.fill = style.textColor;
    node.label.style.stroke = {
      color: style.isElectric ? 0x1a0415 : 0x220728,
      width: Math.max(2, Math.round(size * 0.048)),
      join: 'round',
    };

    // Compact legible badge pinned to lower edge of cell so both candy & multiplier shine clearly!
    const pillW = Math.min(w - 2, Math.max(size * 0.56, textStr.length * fontSize * 0.66 + 10));
    const pillH = Math.max(14, Math.round(fontSize * 1.28));
    const py = w * 0.5 - pillH * 0.52;

    node.pillBg
      .roundRect(-pillW / 2, py - pillH / 2, pillW, pillH, pillH / 2)
      .fill({ color: style.fill, alpha: 0.92 })
      .stroke({ color: style.border, width: style.isElectric ? 2 : 1.4, alpha: 0.98 });

    node.label.position.set(0, py);
    node.label.visible = true;
    node.overlayNode.visible = true;
  }

  private updateAmbientPulse(): void {
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        const node = this.cells[c][r];
        if (node.hits <= 0) continue;
        const style = getStyleForHits(node.hits);
        const wave = 0.5 + 0.5 * Math.sin(this.elapsed * style.pulseSpeed + node.phaseOffset);
        node.glowGfx.alpha = 0.55 + wave * (style.isElectric ? 0.75 : 0.45);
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
