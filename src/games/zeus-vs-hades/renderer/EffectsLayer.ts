import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { GodMode } from '../config/symbols';
import { ZVH_PAYLINE_COLORS } from '../config/mathConfig';

interface SparkParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  gravity: number;
}

interface DrachmaCoin {
  gfx: Graphics;
  vx: number;
  vy: number;
  spinSpeed: number;
  phase: number;
  gravity: number;
}

/**
 * WebGL VFX Layer for "Zeus vs Hades – Gods of War":
 * - Electric blue lightning sparks (Olympus) & molten volcanic embers (Hades)
 * - Dramatic Zeus vs Hades Expanding Wild battle clash (jagged lightning vs fire shockwave)
 * - Reel 5 Anticipation crackling lightning / blazing fire column frame
 * - Illuminated 15-Payline beams & winning cell pulse rings
 * - Big / Mega / Super Mega / Max Win Greek Gold Drachma coin fountain & screen shake
 */
export class EffectsLayer {
  public readonly container: Container;
  private readonly anticipationLayer: Container;
  private readonly paylineLayer: Container;
  private readonly battleLayer: Container;
  private readonly particleLayer: Container;
  private readonly floatLayer: Container;
  private readonly coinLayer: Container;

  private anticipationGfx: Graphics;
  private anticipationActive = false;
  private anticipationMode: GodMode = 'olympus';
  private anticipationRect = { x: 0, y: 0, w: 0, h: 0 };
  private anticipationTime = 0;

  private paylineGfx: Graphics;
  private particles: SparkParticle[] = [];
  private coins: DrachmaCoin[] = [];
  private showerActive = false;
  private stageW = 1280;
  private stageH = 720;
  private onShakeCallback: ((intensity: number) => void) | null = null;

  constructor() {
    this.container = new Container();
    this.anticipationLayer = new Container();
    this.paylineLayer = new Container();
    this.battleLayer = new Container();
    this.particleLayer = new Container();
    this.floatLayer = new Container();
    this.coinLayer = new Container();

    this.anticipationGfx = new Graphics();
    this.paylineGfx = new Graphics();

    this.anticipationLayer.addChild(this.anticipationGfx);
    this.paylineLayer.addChild(this.paylineGfx);

    this.container.addChild(
      this.anticipationLayer,
      this.paylineLayer,
      this.battleLayer,
      this.particleLayer,
      this.floatLayer,
      this.coinLayer
    );
  }

  public setStageSize(w: number, h: number): void {
    this.stageW = w;
    this.stageH = h;
  }

  public setShakeHandler(fn: (intensity: number) => void): void {
    this.onShakeCallback = fn;
  }

  public triggerShake(intensity = 6): void {
    this.onShakeCallback?.(intensity);
  }

  /**
   * Burst of electric cyan lightning sparks or molten fire sparks.
   */
  public spawnEnergyBurst(x: number, y: number, mode: GodMode, count = 14): void {
    const primary = mode === 'olympus' ? 0x38bdf8 : 0xf97316;
    const bright = mode === 'olympus' ? 0xe0f2fe : 0xfef08a;
    const secondary = mode === 'olympus' ? 0x60a5fa : 0xef4444;

    const ring = new Graphics();
    ring.circle(0, 0, 14).stroke({ width: 3.5, color: bright, alpha: 0.94 });
    ring.position.set(x, y);
    this.particleLayer.addChild(ring);
    gsap.to(ring.scale, { x: 3.1, y: 3.1, duration: 0.34, ease: 'power2.out' });
    gsap.to(ring, { alpha: 0, duration: 0.34, onComplete: () => ring.destroy() });

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const color = i % 3 === 0 ? bright : i % 3 === 1 ? primary : secondary;
      const r = 2.4 + Math.random() * 3.6;
      if (i % 2 === 0) {
        g.poly([0, -r * 1.9, r * 0.9, 0, 0, r * 1.9, -r * 0.9, 0]).fill({ color, alpha: 0.95 });
      } else {
        g.circle(0, 0, r).fill({ color, alpha: 0.9 });
      }
      g.position.set(x + (Math.random() - 0.5) * 16, y + (Math.random() - 0.5) * 16);
      this.particleLayer.addChild(g);

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 100 + Math.random() * 220;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.3,
        rotSpeed: (Math.random() - 0.5) * 12,
        gravity: mode === 'olympus' ? 220 : 120,
      });
    }
  }

  /**
   * Dramatic Zeus vs Hades Expanding Wild Clash VFX right over the full expanded reel:
   * Blue lightning arcs from left collide against red-orange fire streams from right,
   * culminating in a shockwave impact flash!
   */
  public playBattleClash(
    reelX: number,
    reelY: number,
    reelW: number,
    reelH: number,
    winner: GodMode,
    multiplier: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((resolve) => {
      const wrap = new Container();
      const boltsGfx = new Graphics();
      const flashGfx = new Graphics();
      wrap.addChild(boltsGfx, flashGfx);
      this.battleLayer.addChild(wrap);

      const cx = reelX + reelW * 0.5;
      const cy = reelY + reelH * 0.5;
      const clashDur = turbo ? 0.3 : 0.72;
      const prog = { t: 0 };

      const drawClashFrame = () => {
        boltsGfx.clear();
        const wobble = (Math.random() - 0.5) * reelW * 0.14;
        const clashX = cx + wobble;

        // Left side Zeus electric blue lightning arcs surging into center
        for (let b = 0; b < 4; b++) {
          const sy = reelY + reelH * (0.16 + b * 0.22);
          boltsGfx.moveTo(reelX + 4, sy);
          const midX = reelX + reelW * 0.28 + (Math.random() - 0.5) * 18;
          const midY = (sy + cy) * 0.5 + (Math.random() - 0.5) * 32;
          boltsGfx
            .lineTo(midX, midY)
            .lineTo(clashX, cy + (Math.random() - 0.5) * 36)
            .stroke({ width: 5.5, color: 0x38bdf8, alpha: 0.55 });
          boltsGfx
            .moveTo(reelX + 4, sy)
            .lineTo(midX, midY)
            .lineTo(clashX, cy + (Math.random() - 0.5) * 36)
            .stroke({ width: 2.2, color: 0xe0f2fe, alpha: 0.96 });
        }

        // Right side Hades molten red-orange fire arcs surging into center
        for (let b = 0; b < 4; b++) {
          const sy = reelY + reelH * (0.16 + b * 0.22);
          boltsGfx.moveTo(reelX + reelW - 4, sy);
          const midX = reelX + reelW * 0.72 + (Math.random() - 0.5) * 18;
          const midY = (sy + cy) * 0.5 + (Math.random() - 0.5) * 32;
          boltsGfx
            .lineTo(midX, midY)
            .lineTo(clashX, cy + (Math.random() - 0.5) * 36)
            .stroke({ width: 5.5, color: 0xef4444, alpha: 0.58 });
          boltsGfx
            .moveTo(reelX + reelW - 4, sy)
            .lineTo(midX, midY)
            .lineTo(clashX, cy + (Math.random() - 0.5) * 36)
            .stroke({ width: 2.4, color: 0xfde047, alpha: 0.95 });
        }

        // Volatile central energy clash core
        const coreR = 16 + Math.random() * 14 + prog.t * 14;
        boltsGfx.circle(clashX, cy, coreR * 1.45).fill({
          color: Math.random() < 0.5 ? 0x38bdf8 : 0xf97316,
          alpha: 0.42,
        });
        boltsGfx.circle(clashX, cy, coreR * 0.75).fill({ color: 0xffffff, alpha: 0.88 });
      };

      gsap.to(prog, {
        t: 1,
        duration: clashDur,
        ease: 'power1.in',
        onUpdate: drawClashFrame,
        onComplete: () => {
          boltsGfx.clear();
          // Impact Explosion!
          const winCol = winner === 'olympus' ? 0x38bdf8 : 0xf97316;
          flashGfx
            .roundRect(reelX - 4, reelY - 4, reelW + 8, reelH + 8, 8)
            .fill({ color: 0xffffff, alpha: 0.72 })
            .stroke({ width: 6, color: winCol, alpha: 0.98 });

          this.spawnEnergyBurst(cx, cy, 'olympus', 14);
          this.spawnEnergyBurst(cx, cy, 'hades', 14);
          this.triggerShake(multiplier >= 20 ? 10 : 5.5);

          gsap.to(flashGfx, {
            alpha: 0,
            duration: turbo ? 0.14 : 0.3,
            ease: 'power2.out',
            onComplete: () => {
              wrap.destroy({ children: true });
              resolve();
            },
          });
        },
      });
    });
  }

  /**
   * Draws glowing animated payline paths connecting winning symbols.
   */
  public drawPaylines(
    lines: { lineIndex: number; points: { x: number; y: number }[] }[]
  ): void {
    this.paylineGfx.clear();
    for (const ln of lines) {
      if (ln.points.length < 2) continue;
      const col = ZVH_PAYLINE_COLORS[ln.lineIndex % ZVH_PAYLINE_COLORS.length];

      // Soft outer glow stroke
      this.paylineGfx.moveTo(ln.points[0].x, ln.points[0].y);
      for (let i = 1; i < ln.points.length; i++) {
        this.paylineGfx.lineTo(ln.points[i].x, ln.points[i].y);
      }
      this.paylineGfx.stroke({ width: 9, color: col, alpha: 0.32, cap: 'round', join: 'round' });

      // Crisp inner core line
      this.paylineGfx.moveTo(ln.points[0].x, ln.points[0].y);
      for (let i = 1; i < ln.points.length; i++) {
        this.paylineGfx.lineTo(ln.points[i].x, ln.points[i].y);
      }
      this.paylineGfx.stroke({ width: 3.4, color: 0xfffbeb, alpha: 0.92, cap: 'round', join: 'round' });

      // Glowing dots at each winning symbol center
      for (const p of ln.points) {
        this.paylineGfx
          .circle(p.x, p.y, 7)
          .fill({ color: col, alpha: 0.95 })
          .stroke({ width: 2, color: 0xffffff, alpha: 0.95 });
      }
    }
  }

  public clearPaylines(): void {
    this.paylineGfx.clear();
  }

  public spawnFloatingWin(
    x: number,
    y: number,
    targetValue: number,
    formatFn: (v: number) => string,
    mode: GodMode
  ): void {
    const wrap = new Container();
    wrap.position.set(x, y);

    const strokeCol = mode === 'olympus' ? 0x0c2d57 : 0x450a0a;
    const txt = new Text({
      text: formatFn(targetValue * 0.25),
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 42,
        fontWeight: '900',
        fill: 0xfef08a,
        stroke: { color: strokeCol, width: 7.5, join: 'round' },
        dropShadow: { color: 0x000000, blur: 12, distance: 3, alpha: 0.9 },
      }),
    });
    txt.anchor.set(0.5);
    wrap.addChild(txt);
    wrap.scale.set(0.35);
    this.floatLayer.addChild(wrap);

    const counter = { val: targetValue * 0.25 };
    gsap.to(counter, {
      val: targetValue,
      duration: 0.48,
      ease: 'power2.out',
      onUpdate: () => {
        txt.text = formatFn(counter.val);
      },
      onComplete: () => {
        txt.text = formatFn(targetValue);
      },
    });

    gsap.to(wrap.scale, { x: 1.12, y: 1.12, duration: 0.26, ease: 'back.out(2.2)' });
    gsap.to(wrap, { y: y - 58, duration: 1.15, ease: 'power2.out' });
    gsap.to(wrap, {
      alpha: 0,
      delay: 0.78,
      duration: 0.38,
      onComplete: () => wrap.destroy({ children: true }),
    });
  }

  public setAnticipationColumn(
    active: boolean,
    mode: GodMode = 'olympus',
    x = 0,
    y = 0,
    w = 0,
    h = 0
  ): void {
    this.anticipationActive = active;
    this.anticipationMode = mode;
    this.anticipationRect = { x, y, w, h };
    if (!active) {
      this.anticipationGfx.clear();
    }
  }

  private renderAnticipation(): void {
    const { x, y, w, h } = this.anticipationRect;
    const isOly = this.anticipationMode === 'olympus';
    const primary = isOly ? 0x38bdf8 : 0xf97316;
    const bright = isOly ? 0xe0f2fe : 0xfef08a;
    const pulse = 0.65 + 0.35 * Math.sin(this.anticipationTime * 14);

    this.anticipationGfx.clear();
    this.anticipationGfx
      .roundRect(x - 2, y - 2, w + 4, h + 4, 8)
      .fill({ color: primary, alpha: 0.14 * pulse })
      .stroke({ width: 4.5, color: bright, alpha: 0.92 * pulse });
    this.anticipationGfx
      .roundRect(x - 7, y - 7, w + 14, h + 14, 11)
      .stroke({ width: 3.5, color: primary, alpha: 0.68 * pulse });

    // Crackling lightning or rising flame zig-zag along vertical edges of Reel 5!
    const segs = 7;
    const stepY = h / segs;
    for (const edgeX of [x, x + w]) {
      this.anticipationGfx.moveTo(edgeX, y);
      for (let i = 1; i < segs; i++) {
        this.anticipationGfx.lineTo(
          edgeX + (Math.random() - 0.5) * 10,
          y + i * stepY
        );
      }
      this.anticipationGfx
        .lineTo(edgeX, y + h)
        .stroke({ width: 2.2, color: bright, alpha: 0.85 });
    }
  }

  public startCelebrationShower(): void {
    if (this.showerActive) return;
    this.showerActive = true;
    this.triggerShake(8);
    for (let i = 0; i < 34; i++) this.spawnCoin('fountain');
    for (let i = 0; i < 24; i++) this.spawnCoin('rain');
  }

  public stopCelebrationShower(): void {
    this.showerActive = false;
    for (const c of this.coins) c.gfx.destroy();
    this.coins = [];
  }

  private spawnCoin(mode: 'fountain' | 'rain'): void {
    const g = new Graphics();
    const r = 11 + Math.random() * 6;
    g.circle(0, 0, r)
      .fill({ color: 0xfbbf24 })
      .stroke({ width: 2.4, color: 0xfef3c7 });
    g.circle(0, 0, r * 0.72).stroke({ width: 1.5, color: 0xb45309 });

    if (mode === 'fountain') {
      g.position.set(this.stageW * 0.5 + (Math.random() - 0.5) * 200, this.stageH + 12);
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 580,
        vy: -(540 + Math.random() * 400),
        spinSpeed: 6 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
        gravity: 700,
      });
    } else {
      g.position.set(Math.random() * this.stageW, -25 - Math.random() * 160);
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 110,
        vy: 220 + Math.random() * 240,
        spinSpeed: 4.5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        gravity: 115,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.gfx.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.gfx.x += p.vx * dt;
      p.gfx.y += p.vy * dt;
      p.gfx.rotation += p.rotSpeed * dt;
      const ratio = 1 - p.life / p.maxLife;
      p.gfx.alpha = ratio;
      p.gfx.scale.set(0.45 + ratio * 0.75);
    }

    if (this.anticipationActive) {
      this.anticipationTime += dt;
      this.renderAnticipation();
    }

    if (this.showerActive) {
      if (this.coins.length < 64 && Math.random() < 0.45) {
        this.spawnCoin(Math.random() < 0.55 ? 'fountain' : 'rain');
      }
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        c.phase += c.spinSpeed * dt;
        c.vy += c.gravity * dt;
        c.gfx.x += c.vx * dt;
        c.gfx.y += c.vy * dt;
        c.gfx.scale.x = 0.22 + 0.78 * Math.abs(Math.cos(c.phase));
        if (c.gfx.y > this.stageH + 45 && c.vy > 0) {
          c.gfx.destroy();
          this.coins.splice(i, 1);
        }
      }
    }
  }

  public destroy(): void {
    this.stopCelebrationShower();
    for (const p of this.particles) p.gfx.destroy();
    this.particles = [];
    this.container.destroy({ children: true });
  }
}
