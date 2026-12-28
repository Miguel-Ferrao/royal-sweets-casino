import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { formatCompactCoins } from '../../core/types/game';

interface AmbientMote {
  gfx: Graphics;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  phase: number;
  amp: number;
}

interface EffectRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * PixiJS v8 VFX layer for Power of Merlin Megaways:
 * - Floating enchanted twilight fireflies & arcane motes
 * - Jagged branching electric Lightning Bolt arcs (tracker -> transformed reels 2..5)
 * - Purple/gold magical tumble explosions
 * - Floating payout popups
 * - Anticipation aura overlay on suspense reels
 */
export class EffectsLayer {
  readonly ambientContainer = new Container();
  readonly overlayContainer = new Container();

  private motes: AmbientMote[] = [];
  private anticipationGfx = new Graphics();
  private flashGfx = new Graphics();
  private transients = new Set<gsap.core.Timeline>();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private stageW = 1280;
  private stageH = 720;
  private elapsed = 0;

  constructor() {
    this.flashGfx.alpha = 0;
    this.overlayContainer.addChild(this.anticipationGfx, this.flashGfx);
  }

  resize(width: number, height: number): void {
    this.stageW = Math.max(1, width);
    this.stageH = Math.max(1, height);
    this.flashGfx.clear().rect(0, 0, this.stageW, this.stageH).fill(0xdbeafe);
    this.rebuildAmbientMotes();
  }

  private rebuildAmbientMotes(): void {
    for (const m of this.motes) {
      m.gfx.destroy();
    }
    this.motes = [];
    this.ambientContainer.removeChildren();

    const count = this.stageW < 640 ? 18 : 34;
    const palette = [0x38bdf8, 0xa855f7, 0xfbbf24, 0x7dd3fc];

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const radius = 1.6 + Math.random() * 2.8;
      const color = palette[i % palette.length];
      g.circle(0, 0, radius * 2.4).fill({ color, alpha: 0.16 });
      g.circle(0, 0, radius).fill({ color: 0xffffff, alpha: 0.72 });
      const bx = Math.random() * this.stageW;
      const by = Math.random() * this.stageH;
      g.position.set(bx, by);
      this.ambientContainer.addChild(g);
      this.motes.push({
        gfx: g,
        baseX: bx,
        baseY: by,
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        amp: 12 + Math.random() * 22,
      });
    }
  }

  tick(dtSeconds: number): void {
    this.elapsed += dtSeconds;
    this.anticipationGfx.alpha = this.reducedMotion ? 0.85 : 0.78 + 0.22 * Math.sin(this.elapsed * 7);
    for (const m of this.motes) {
      m.baseX += m.vx * dtSeconds;
      m.baseY += m.vy * dtSeconds;
      if (m.baseY < -20) {
        m.baseY = this.stageH + 20;
        m.baseX = Math.random() * this.stageW;
      }
      if (m.baseX < -20) m.baseX = this.stageW + 20;
      if (m.baseX > this.stageW + 20) m.baseX = -20;

      m.gfx.x = m.baseX + Math.sin(this.elapsed * 1.4 + m.phase) * m.amp * 0.35;
      m.gfx.y = m.baseY;
      m.gfx.alpha = 0.32 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsed * 2.3 + m.phase));
    }
  }

  setAnticipationRect(rect: EffectRect | null): void {
    this.anticipationGfx.clear();
    if (!rect) return;
    const { x, y, w, h } = rect;
    this.anticipationGfx
      .roundRect(x + 1, y + 1, w - 2, h - 2, 8)
      .fill({ color: 0x38bdf8, alpha: 0.08 })
      .stroke({ color: 0x60a5fa, width: 5, alpha: 0.3 })
      .roundRect(x + 3, y + 3, w - 6, h - 6, 6)
      .stroke({ color: 0xfde68a, width: 1.5, alpha: 0.92 });
  }

  flash(strength: number): void {
    gsap.killTweensOf(this.flashGfx);
    this.flashGfx.alpha = this.reducedMotion ? strength * 0.35 : strength;
    gsap.to(this.flashGfx, { alpha: 0, duration: 0.18, ease: 'power2.out' });
  }

  private transient(layer: Container, resolve?: () => void): gsap.core.Timeline {
    const cleanup = () => {
      this.transients.delete(animation);
      layer.destroy({ children: true });
      resolve?.();
    };
    const animation = gsap.timeline({ onComplete: cleanup, onInterrupt: cleanup });
    this.transients.add(animation);
    this.overlayContainer.addChild(layer);
    return animation;
  }

  flashGrid(rect: EffectRect, turbo: boolean): void {
    const glow = new Graphics().roundRect(rect.x, rect.y, rect.w, rect.h, 8)
      .fill({ color: 0xb5faff, alpha: this.reducedMotion ? 0.07 : 0.28 })
      .stroke({ color: 0xe7ffff, alpha: 0.9, width: 3 });
    this.transient(glow).to(glow, { alpha: 0, duration: turbo ? 0.12 : 0.28, ease: 'power2.out' });
  }

  traceWins(paths: Point2D[][], turbo: boolean): void {
    const lines = new Graphics();
    for (const [i, points] of paths.entries()) {
      if (points.length < 2) continue;
      const tint = i % 2 ? 0x5cfaff : 0xffbb35;
      for (const [width, alpha] of [[9, 0.21], [3, 0.84], [1, 1]]) {
        lines.moveTo(points[0].x, points[0].y);
        for (const pt of points.slice(1)) lines.lineTo(pt.x, pt.y);
        lines.stroke({ width, color: width === 1 ? 0xffffff : tint, alpha, join: 'round' });
      }
      for (const pt of points) lines.circle(pt.x, pt.y, 3).fill(0xfffee2);
    }
    this.transient(lines).to(lines, { alpha: 0, duration: turbo ? 0.11 : 0.4 }, turbo ? 0.07 : 0.42);
  }

  private drawBolt(gfx: Graphics, from: Point2D, to: Point2D, scale: number, color: number): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const segments = Math.max(4, Math.min(13, Math.round(length / (24 * scale))));
    const points = [from];
    const normalX = -dy / length;
    const normalY = dx / length;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const displacement = (Math.random() - 0.5) * Math.min(50 * scale, length * 0.28);
      points.push({
        x: from.x + dx * t + normalX * displacement,
        y: from.y + dy * t + normalY * displacement,
      });
    }
    points.push(to);

    const path = (pts: Point2D[], width: number, tint: number, alpha: number) => {
      gfx.moveTo(pts[0].x, pts[0].y);
      for (const pt of pts.slice(1)) gfx.lineTo(pt.x, pt.y);
      gfx.stroke({ width: width * scale, color: tint, alpha, cap: 'round', join: 'round' });
    };

    path(points, 22, color, 0.12);
    path(points, 12, color, 0.28);
    path(points, 7, color, 0.24);
    path(points, 3.4, color, 0.85);
    path(points, 2, 0xffffff, 1);

    for (const t of [0.22, 0.46, 0.72]) {
      const joint = points[Math.floor(segments * t)];
      const spread = (t < 0.5 ? 1 : -1) * Math.min(65 * scale, length * 0.31);
      const branch = [
        joint,
        { x: joint.x + dx * 0.07 + normalX * spread * 0.35, y: joint.y + dy * 0.07 + normalY * spread * 0.35 },
        { x: joint.x + dx * 0.11 + normalX * spread * 0.31, y: joint.y + dy * 0.11 + normalY * spread * 0.31 },
        { x: joint.x + dx * 0.18 + normalX * spread, y: joint.y + dy * 0.18 + normalY * spread },
      ];
      const tip = branch[3];
      path([branch[2], { x: tip.x - normalX * spread * 0.55, y: tip.y - normalY * spread * 0.55 },
        { x: tip.x + dx * 0.12, y: tip.y + dy * 0.12 }], 1.1, color, 0.86);
      path(branch, 5, color, 0.46);
      path(branch, 0.95, 0xe0f2fe, 0.74);
    }
  }

  playLightningStrike(
    origin: Point2D,
    targets: Point2D[],
    turbo: boolean,
    options: { label?: string; center?: Point2D; color?: number } = {}
  ): Promise<void> {
    const layer = new Container();
    const arcs = new Graphics();
    const afterimage = new Graphics();
    const impact = new Graphics();
    layer.addChild(afterimage, arcs, impact);

    const color = options.color ?? 0x67caff;
    const scale = this.stageW < 640 ? 0.65 : 1;
    const points = targets.length ? targets : [{ x: origin.x, y: origin.y + 80 * scale }];
    // Keep every target marked. Limit fully branched paths when a bolt converts a crowded board.
    const stride = Math.ceil(points.length / (this.stageW < 640 ? 6 : 10));
    for (const [i, pt] of points.entries()) {
      if (i % stride === 0) {
        this.drawBolt(arcs, origin, pt, scale, color);
        if (!this.reducedMotion) this.drawBolt(afterimage, origin, pt, scale * 0.8, color);
      }
      impact.circle(pt.x, pt.y, 13 * scale).fill({ color, alpha: 0.22 });
      impact.circle(pt.x, pt.y, 7 * scale).stroke({ color: 0xf8fbff, alpha: 0.9, width: 1.3 * scale });
      impact.circle(pt.x, pt.y, 2.6 * scale).fill(0xf8fbff);
    }
    impact.circle(origin.x, origin.y, 18 * scale).fill({ color, alpha: 0.24 });
    impact.circle(origin.x, origin.y, 5 * scale).fill(0xf8fbff);

    const duration = turbo ? 0.34 : 0.72;
    afterimage.alpha = 0;
    return new Promise((resolve) => {
      const animation = this.transient(layer, resolve)
        .to(arcs, { alpha: 0, duration: duration * 0.34, ease: 'power2.out' }, 0.035)
        .to(impact, { alpha: 0, duration: duration * 0.65, ease: 'power2.out' }, 0.025)
        .to(layer, { alpha: 0, duration: duration * 0.23 }, duration * 0.77);

      if (!this.reducedMotion) {
        // Prebuild sparse impact fans. Animate transforms only, never redraw per frame.
        for (let i = 0; i < points.length; i += stride) {
          const fan = new Graphics();
          fan.position.set(points[i].x, points[i].y);
          fan.circle(0, 0, 22).stroke({ width: 1.5, color, alpha: 0.7 });
          for (let j = 0; j < 12; j++) {
            const angle = j * Math.PI / 6 + i;
            const dx = Math.cos(angle);
            const dy = Math.sin(angle);
            const r = 26 + (j % 4) * 6;
            fan.moveTo(dx * r, dy * r).lineTo(dx * (r + 9), dy * (r + 9))
              .stroke({ width: 2, color: j % 2 ? color : 0xffffff, cap: 'round' });
          }
          layer.addChild(fan);
          animation.fromTo(fan.scale, { x: 0.12, y: 0.12 },
            { x: scale, y: scale, duration: duration * 0.72, ease: 'power2.out' }, 0.03)
            .to(fan, { alpha: 0, duration: duration * 0.46 }, duration * 0.28);
        }
        animation.fromTo(afterimage, { alpha: 0.56 }, {
          alpha: 0, duration: duration * 0.45, ease: 'power2.out',
        }, 0.09);
      }

      if (options.label) {
        const caption = new Text({
          text: options.label,
          style: {
            fontFamily: 'Inter, system-ui, sans-serif',
            fontWeight: '900',
            fontSize: this.stageW < 640 ? 17 : 25,
            letterSpacing: 1,
            fill: '#f4faff',
            dropShadow: { color: '#030617', blur: 5, distance: 2, alpha: 0.9 },
          },
        });
        const center = options.center ?? { x: this.stageW / 2, y: origin.y + 38 };
        caption.anchor.set(0.5);
        const limit = this.stageW * 0.8;
        if (caption.width > limit) caption.scale.set(limit / caption.width);
        const plate = new Graphics();
        const w = caption.width + 24;
        const h = caption.height + 13;
        plate.roundRect(-w / 2, -h / 2, w, h, 8)
          .fill({ color: 0x0b1026, alpha: 0.94 })
          .stroke({ color, width: 1.4, alpha: 0.85 });
        const badge = new Container();
        badge.addChild(plate, caption);
        badge.position.set(center.x, center.y);
        layer.addChild(badge);
        animation.from(badge, { alpha: 0, duration: 0.08 }, 0);
      }
    });
  }

  burstCells(centers: Point2D[], turbo: boolean): void {
    if (centers.length === 0) return;
    const burst = new Container();
    const scale = this.stageW < 640 ? 0.64 : 1;
    const duration = turbo ? 0.28 : 0.44;
    const animation = this.transient(burst);
    const perCell = this.reducedMotion ? 0 : Math.max(1, Math.min(6, Math.floor(84 / centers.length)));

    for (const pt of centers) {
      const ring = new Graphics();
      ring.circle(0, 0, 10 * scale).stroke({ color: 0xffe4a3, width: 1.6 * scale, alpha: 0.9 });
      ring.position.set(pt.x, pt.y);
      burst.addChild(ring);
      animation.to(ring.scale, { x: 2, y: 2, duration, ease: 'power2.out' }, 0)
        .to(ring, { alpha: 0, duration: duration * 0.68, ease: 'power1.out' }, 0);

      for (let i = 0; i < perCell; i++) {
        const spark = new Graphics();
        const size = (1 + Math.random()) * scale;
        const color = i % 3 === 0 ? 0xb9e6ff : 0xffd477;
        spark.moveTo(0, -size * 2).lineTo(size, 0).lineTo(0, size * 2)
          .lineTo(-size, 0).closePath().fill(color);
        const angle = (Math.PI * 2 * i) / perCell + Math.random() * 0.7;
        const distance = (14 + Math.random() * 28) * scale;
        spark.position.set(pt.x, pt.y);
        spark.rotation = angle + Math.PI / 2;
        burst.addChild(spark);
        animation.to(spark, {
          x: pt.x + Math.cos(angle) * distance,
          y: pt.y + Math.sin(angle) * distance + 7 * scale,
          duration,
          ease: 'power3.out',
        }, 0).to(spark, { alpha: 0, duration: duration * 0.8 }, duration * 0.2);
      }
    }
  }

  /**
   * Pops a readable golden payout label over the board during cascades.
   */
  showFloatingWin(
    center: Point2D,
    amount: number,
    multiplier: number,
    turbo: boolean
  ): void {
    const labelStr =
      multiplier > 1
        ? `+${formatCompactCoins(amount)} (${multiplier}×)`
        : `+${formatCompactCoins(amount)}`;

    const txt = new Text({
      text: labelStr,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: this.stageW < 640 ? 22 : 30,
        fontWeight: '900',
        fill: '#FFE484',
        stroke: { color: '#1A0D36', width: 6 },
        dropShadow: {
          color: '#000000',
          blur: 10,
          distance: 3,
          alpha: 0.85,
        },
      }),
    });
    txt.anchor.set(0.5);
    txt.position.set(center.x, center.y);
    txt.scale.set(0.55);

    const dur = turbo ? 0.58 : 1.05;
    this.transient(txt)
      .to(txt.scale, { x: 1.08, y: 1.08, duration: 0.2, ease: 'back.out(2.2)' }, 0)
      .to(txt, { y: center.y - 46, duration: dur, ease: 'power2.out' }, 0)
      .to(txt, { alpha: 0, duration: dur * 0.35, ease: 'power1.in' }, dur * 0.65);
  }

  finish(): void {
    for (const animation of this.transients) animation.kill();
    gsap.killTweensOf(this.flashGfx);
    this.flashGfx.alpha = 0;
  }

  destroy(): void {
    this.finish();
    for (const m of this.motes) m.gfx.destroy();
    this.motes = [];
    this.ambientContainer.destroy({ children: true });
    this.overlayContainer.destroy({ children: true });
  }
}
