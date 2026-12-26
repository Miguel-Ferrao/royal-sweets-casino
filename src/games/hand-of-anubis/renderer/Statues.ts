import { Container, Graphics, Texture } from 'pixi.js';
import type { StageTheme } from '../assets';

export interface CoverTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

interface EyeAnchor {
  /** Normalized X coordinate (0..1) on the 1344x756 background image. */
  nx: number;
  /** Normalized Y coordinate (0..1) on the 1344x756 background image. */
  ny: number;
  color: number;
}

interface ThemeStatueConfig {
  left: EyeAnchor;
  right: EyeAnchor;
  leftBrazier: { nx: number; ny: number; color: number };
  rightBrazier: { nx: number; ny: number; color: number };
}

/**
 * Exact normalized anchor points calibrated to the painted 1344x756 temple backgrounds
 * (`bg-base.webp`, `bg-underworld.webp`, `bg-judgment.webp`).
 * Zero procedural statues are drawn — only dynamic eye glow pulses and subtle brazier aura.
 */
const STATUE_ANCHORS: Readonly<Record<StageTheme, ThemeStatueConfig>> = {
  base: {
    left: { nx: 0.172, ny: 0.273, color: 0x22e6ff },
    right: { nx: 0.828, ny: 0.273, color: 0xff2e3d },
    leftBrazier: { nx: 0.135, ny: 0.885, color: 0x22e6ff },
    rightBrazier: { nx: 0.865, ny: 0.885, color: 0xff3b30 },
  },
  underworld: {
    left: { nx: 0.169, ny: 0.286, color: 0xff451a },
    right: { nx: 0.831, ny: 0.286, color: 0xff451a },
    leftBrazier: { nx: 0.135, ny: 0.885, color: 0xff5a1f },
    rightBrazier: { nx: 0.865, ny: 0.885, color: 0xff5a1f },
  },
  judgment: {
    left: { nx: 0.172, ny: 0.273, color: 0x2dff9e },
    right: { nx: 0.828, ny: 0.273, color: 0x2dff9e },
    leftBrazier: { nx: 0.135, ny: 0.885, color: 0x1ee88c },
    rightBrazier: { nx: 0.865, ny: 0.885, color: 0x1ee88c },
  },
};

function makeGlowCircle(radius: number, color: number, peakAlpha: number): Graphics {
  const g = new Graphics();
  const layers = 6;
  for (let i = layers; i >= 1; i--) {
    const r = (radius * i) / layers;
    const t = 1 - i / (layers + 1);
    g.circle(0, 0, r).fill({ color, alpha: peakAlpha * t * t * 0.55 });
  }
  g.circle(0, 0, radius * 0.16).fill({ color: 0xffffff, alpha: peakAlpha * 0.85 });
  g.blendMode = 'add';
  return g;
}

/**
 * Dynamic eye-pulse and brazier-aura overlay aligned to the painted studio backgrounds.
 * Draws NO procedural character shapes; automatically hides anchors cropped outside mobile viewports.
 */
export class Statues {
  public readonly container = new Container();

  private theme: StageTheme = 'base';
  private cover: CoverTransform = {
    x: 0,
    y: 0,
    width: 1344,
    height: 756,
    viewportWidth: 1344,
    viewportHeight: 756,
  };
  private leftEye = new Container();
  private rightEye = new Container();
  private leftBrazier = new Container();
  private rightBrazier = new Container();
  private leftFlare = 0;
  private rightFlare = 0;
  private elapsed = 0;
  private destroyed = false;

  constructor() {
    this.container.label = 'statueEyeOverlay';
    this.container.addChild(this.leftBrazier, this.rightBrazier, this.leftEye, this.rightEye);
    this.rebuildVisuals();
  }

  public setTheme(theme: StageTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.rebuildVisuals();
    this.layout(this.cover);
  }

  public layout(cover: CoverTransform): void {
    this.cover = cover;
    const cfg = STATUE_ANCHORS[this.theme];
    const scale = Math.max(0.55, Math.min(1.45, cover.height / 756));

    const place = (node: Container, nx: number, ny: number, baseScale: number) => {
      const px = cover.x + nx * cover.width;
      const py = cover.y + ny * cover.height;
      // Hide cleanly when background cover-crop pushes the flanking statues off-screen (portrait mobile)
      const visible =
        px > 12 &&
        px < cover.viewportWidth - 12 &&
        py > 12 &&
        py < cover.viewportHeight - 12;
      node.visible = visible;
      node.position.set(px, py);
      node.scale.set(scale * baseScale);
    };

    place(this.leftEye, cfg.left.nx, cfg.left.ny, 1);
    place(this.rightEye, cfg.right.nx, cfg.right.ny, 1);
    place(this.leftBrazier, cfg.leftBrazier.nx, cfg.leftBrazier.ny, 1);
    place(this.rightBrazier, cfg.rightBrazier.nx, cfg.rightBrazier.ny, 1);
  }

  /** Reactive flare on the left, right, or both statue eyes (e.g. Soul Orb hit or bonus trigger). */
  public pulse(side: 'left' | 'right' | 'both', strength = 1): void {
    const s = Math.min(1.8, Math.max(0.4, strength));
    if (side === 'left' || side === 'both') this.leftFlare = Math.max(this.leftFlare, s);
    if (side === 'right' || side === 'both') this.rightFlare = Math.max(this.rightFlare, s);
  }

  public update(deltaMs: number): void {
    if (this.destroyed) return;
    this.elapsed += deltaMs * 0.001;
    const decay = Math.exp(-deltaMs * 0.0055);
    this.leftFlare *= decay;
    this.rightFlare *= decay;

    const breathL = 0.72 + 0.28 * Math.sin(this.elapsed * 2.1);
    const breathR = 0.72 + 0.28 * Math.sin(this.elapsed * 2.1 + 1.1);
    const flickerL = 0.55 + 0.2 * Math.sin(this.elapsed * 5.7) + 0.1 * Math.cos(this.elapsed * 11.3);
    const flickerR = 0.55 + 0.2 * Math.sin(this.elapsed * 5.3 + 2.0) + 0.1 * Math.cos(this.elapsed * 10.7);

    this.leftEye.alpha = Math.min(1, breathL * 0.58 + this.leftFlare * 0.65);
    this.rightEye.alpha = Math.min(1, breathR * 0.58 + this.rightFlare * 0.65);

    const baseScale = Math.max(0.55, Math.min(1.45, this.cover.height / 756));
    this.leftEye.scale.set(baseScale * (1 + this.leftFlare * 0.45));
    this.rightEye.scale.set(baseScale * (1 + this.rightFlare * 0.45));

    this.leftBrazier.alpha = flickerL * 0.52 + this.leftFlare * 0.25;
    this.rightBrazier.alpha = flickerR * 0.52 + this.rightFlare * 0.25;
  }

  public getEyePosition(side: 'left' | 'right'): { x: number; y: number } {
    const node = side === 'left' ? this.leftEye : this.rightEye;
    return { x: node.x, y: node.y };
  }

  public destroy(): void {
    this.destroyed = true;
    this.container.destroy({ children: true });
  }

  private rebuildVisuals(): void {
    const cfg = STATUE_ANCHORS[this.theme];
    this.leftEye.removeChildren().forEach((c) => c.destroy());
    this.rightEye.removeChildren().forEach((c) => c.destroy());
    this.leftBrazier.removeChildren().forEach((c) => c.destroy());
    this.rightBrazier.removeChildren().forEach((c) => c.destroy());

    this.leftEye.addChild(makeGlowCircle(28, cfg.left.color, 0.85));
    this.rightEye.addChild(makeGlowCircle(28, cfg.right.color, 0.85));
    this.leftBrazier.addChild(makeGlowCircle(56, cfg.leftBrazier.color, 0.45));
    this.rightBrazier.addChild(makeGlowCircle(56, cfg.rightBrazier.color, 0.45));
  }
}

export type UnusedTextureGuard = Texture;
