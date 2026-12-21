import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { formatCoins } from '../../core/types/game';

interface AmbientMote {
  gfx: Graphics;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  phase: number;
  amp: number;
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
  private stageW = 1280;
  private stageH = 720;
  private elapsed = 0;

  constructor() {
    this.overlayContainer.addChild(this.anticipationGfx);
  }

  resize(width: number, height: number): void {
    this.stageW = Math.max(1, width);
    this.stageH = Math.max(1, height);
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

  setAnticipationRect(rect: { x: number; y: number; w: number; h: number } | null): void {
    this.anticipationGfx.clear();
    if (!rect) return;
    this.anticipationGfx
      .roundRect(rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4, 10)
      .fill({ color: 0x38bdf8, alpha: 0.11 })
      .stroke({ color: 0xfbbf24, width: 3.5, alpha: 0.92 });
    this.anticipationGfx
      .roundRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4, 12)
      .stroke({ color: 0x38bdf8, width: 5, alpha: 0.36 });
  }

  /**
   * Fires dramatic branching electric blue-white lightning arcs from the top tracker
   * Lightning Bolt to all target cells being transformed into Wilds.
   */
  async playLightningStrike(
    origin: Point2D,
    targets: Point2D[],
    labelText: string,
    turbo: boolean
  ): Promise<void> {
    const boltLayer = new Container();
    this.overlayContainer.addChild(boltLayer);

    // Draw jagged multi-segment lightning bolts from origin to each target
    const drawBolt = (gfx: Graphics, from: Point2D, to: Point2D) => {
      const steps = 7;
      const pts: Point2D[] = [from];
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const jitter = (Math.random() - 0.5) * Math.min(34, len * 0.14);
        pts.push({
          x: from.x + dx * t + nx * jitter,
          y: from.y + dy * t + ny * jitter,
        });
      }
      pts.push(to);

      // Outer violet-blue electric glow
      gfx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
      gfx.stroke({ color: 0x38bdf8, width: 10, alpha: 0.42, cap: 'round', join: 'round' });

      // Mid cyan arc
      gfx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
      gfx.stroke({ color: 0x7dd3fc, width: 5, alpha: 0.85, cap: 'round', join: 'round' });

      // White-hot core
      gfx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
      gfx.stroke({ color: 0xffffff, width: 2.2, alpha: 1, cap: 'round', join: 'round' });

      // Impact flash ring at target
      gfx.circle(to.x, to.y, 34).fill({ color: 0x38bdf8, alpha: 0.28 });
      gfx.circle(to.x, to.y, 18).fill({ color: 0xffffff, alpha: 0.82 });
    };

    const boltsGfx = new Graphics();
    boltLayer.addChild(boltsGfx);

    // Charge flash at origin
    boltsGfx.circle(origin.x, origin.y, 44).fill({ color: 0x38bdf8, alpha: 0.35 });
    boltsGfx.circle(origin.x, origin.y, 22).fill({ color: 0xffffff, alpha: 0.9 });

    const effectiveTargets =
      targets.length > 0 ? targets : [{ x: origin.x, y: origin.y + 120 }];
    for (const t of effectiveTargets) {
      drawBolt(boltsGfx, origin, t);
    }

    // Floating arcane announcement badge
    const badge = new Text({
      text: labelText,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: this.stageW < 640 ? 18 : 24,
        fontWeight: '900',
        fill: '#E0F2FE',
        stroke: { color: '#1E1B4B', width: 6 },
        dropShadow: {
          color: '#38BDF8',
          blur: 14,
          distance: 0,
          alpha: 0.95,
        },
      }),
    });
    badge.anchor.set(0.5);
    badge.position.set(origin.x, Math.max(48, origin.y + 52));
    badge.scale.set(0.5);
    boltLayer.addChild(badge);

    const dur = turbo ? 0.34 : 0.72;
    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          boltLayer.destroy({ children: true });
          resolve();
        },
      });
      tl.to(badge.scale, { x: 1.08, y: 1.08, duration: dur * 0.3, ease: 'back.out(2)' }, 0)
        .to(boltsGfx, { alpha: 0.35, duration: 0.06, repeat: 4, yoyo: true }, 0.04)
        .to(boltLayer, { alpha: 0, duration: dur * 0.32, ease: 'power2.in' }, dur * 0.68);
    });
  }

  /**
   * Bursts purple, sapphire, and golden sparks at winning cell centers.
   */
  burstCells(centers: Point2D[], turbo: boolean): void {
    const burst = new Container();
    this.overlayContainer.addChild(burst);
    const colors = [0xfbbf24, 0xa855f7, 0x38bdf8, 0xfef08a];
    const perCell = centers.length > 10 ? 5 : 8;
    const dur = turbo ? 0.28 : 0.48;

    for (const pt of centers) {
      // Quick flash ring
      const ring = new Graphics();
      ring.circle(0, 0, 18).stroke({ color: 0xfbbf24, width: 3.5, alpha: 0.9 });
      ring.position.set(pt.x, pt.y);
      burst.addChild(ring);
      gsap.to(ring.scale, { x: 2.2, y: 2.2, duration: dur, ease: 'power2.out' });
      gsap.to(ring, { alpha: 0, duration: dur, ease: 'power2.out' });

      for (let i = 0; i < perCell; i++) {
        const p = new Graphics();
        const r = 2.2 + Math.random() * 3.2;
        const c = colors[(i + Math.floor(pt.x)) % colors.length];
        p.circle(0, 0, r).fill({ color: c, alpha: 0.95 });
        p.position.set(pt.x, pt.y);
        burst.addChild(p);
        const angle = (Math.PI * 2 * i) / perCell + Math.random() * 0.5;
        const dist = 26 + Math.random() * 44;
        gsap.to(p, {
          x: pt.x + Math.cos(angle) * dist,
          y: pt.y + Math.sin(angle) * dist + 14,
          alpha: 0,
          duration: dur * (0.8 + Math.random() * 0.3),
          ease: 'power2.out',
        });
      }
    }

    window.setTimeout(() => {
      if (!burst.destroyed) burst.destroy({ children: true });
    }, Math.ceil(dur * 1300));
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
        ? `+${formatCoins(amount)} (${multiplier}×)`
        : `+${formatCoins(amount)}`;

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
    this.overlayContainer.addChild(txt);

    const dur = turbo ? 0.58 : 1.05;
    gsap
      .timeline({
        onComplete: () => {
          if (!txt.destroyed) txt.destroy();
        },
      })
      .to(txt.scale, { x: 1.08, y: 1.08, duration: 0.2, ease: 'back.out(2.2)' }, 0)
      .to(txt, { y: center.y - 46, duration: dur, ease: 'power2.out' }, 0)
      .to(txt, { alpha: 0, duration: dur * 0.35, ease: 'power1.in' }, dur * 0.65);
  }

  destroy(): void {
    for (const m of this.motes) m.gfx.destroy();
    this.motes = [];
    this.ambientContainer.destroy({ children: true });
    this.overlayContainer.destroy({ children: true });
  }
}
