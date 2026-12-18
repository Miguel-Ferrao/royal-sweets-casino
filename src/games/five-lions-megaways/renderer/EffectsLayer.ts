import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';

interface FlameParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  gravity: number;
}

interface ChineseCoinParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  spinSpeed: number;
  phase: number;
}

/**
 * WebGL VFX Layer for 5 Lions Megaways:
 * - Golden flame & ember bursts on winning Megaways tumbles
 * - Flying Golden Lion Wild Multiplier orb arcing from Wild -> center Win Display
 * - Dramatic golden-crimson anticipation flame column on upcoming reels
 * - Spinning Chinese Feng-Shui Gold Coins (square center hole) shower for Big/Mega/Super Wins
 */
export class EffectsLayer {
  public readonly container: Container;
  private readonly particleLayer: Container;
  private readonly anticipationLayer: Container;
  private readonly flightLayer: Container;
  private readonly coinLayer: Container;

  private particles: FlameParticle[] = [];
  private coins: ChineseCoinParticle[] = [];
  private showerActive = false;
  private stageW = 1280;
  private stageH = 720;
  private anticipationGfx: Graphics;
  private anticipationPulse = 0;
  private anticipationActive = false;
  private onShakeCallback: ((intensity: number) => void) | null = null;

  constructor() {
    this.container = new Container();
    this.anticipationLayer = new Container();
    this.particleLayer = new Container();
    this.flightLayer = new Container();
    this.coinLayer = new Container();
    this.anticipationGfx = new Graphics();

    this.anticipationLayer.addChild(this.anticipationGfx);
    this.container.addChild(
      this.anticipationLayer,
      this.particleLayer,
      this.flightLayer,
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
   * Golden flames & crimson-gold sparks bursting from exploding winning symbols.
   */
  public spawnGoldenFlameBurst(x: number, y: number, accentHex: number, count = 14): void {
    // Expanding golden shockwave ring
    const ring = new Graphics();
    ring.circle(0, 0, 14).stroke({ width: 3.5, color: 0xffe07d, alpha: 0.95 });
    ring.position.set(x, y);
    this.particleLayer.addChild(ring);
    gsap.to(ring.scale, { x: 3.2, y: 3.2, duration: 0.34, ease: 'power2.out' });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.34,
      ease: 'power2.out',
      onComplete: () => {
        ring.destroy();
      },
    });

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const isEmber = i % 3 === 0;
      const color = isEmber ? 0xffdf70 : i % 3 === 1 ? 0xff7b1c : accentHex;
      const r = isEmber ? 3.5 + Math.random() * 3.5 : 2.5 + Math.random() * 3;
      if (isEmber) {
        // Diamond flame spark
        g.poly([0, -r * 1.6, r, 0, 0, r * 1.6, -r, 0]).fill({ color, alpha: 0.96 });
      } else {
        g.circle(0, 0, r).fill({ color, alpha: 0.92 });
      }
      g.position.set(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14);
      this.particleLayer.addChild(g);

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 95 + Math.random() * 210;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 65,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.32,
        rotSpeed: (Math.random() - 0.5) * 10,
        gravity: 340,
      });
    }
  }

  /**
   * Signature 5 Lions Megaways VFX:
   * Launches a blazing Golden Multiplier badge (e.g. "15×", "30×", "40×") from the winning
   * Golden Lion Wild into the center of the reels with trailing sparks & golden shockwave!
   */
  public launchWildMultiplierFlight(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    multiplier: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((resolve) => {
      const orb = new Container();
      orb.position.set(fromX, fromY);

      const halo = new Graphics();
      halo.circle(0, 0, 44).fill({ color: 0xffb703, alpha: 0.32 });
      halo.circle(0, 0, 32).fill({ color: 0x1a0b04, alpha: 0.92 }).stroke({
        width: 3.5,
        color: 0xffe484,
      });

      const label = new Text({
        text: `${multiplier}×`,
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: multiplier >= 10 ? 26 : 30,
          fontWeight: '900',
          fill: multiplier >= 15 ? 0xfff3b0 : 0xffd15c,
          stroke: { color: 0x2a1002, width: 5 },
          dropShadow: {
            color: 0xff9f1c,
            blur: 10,
            distance: 0,
            alpha: 0.85,
          },
        }),
      });
      label.anchor.set(0.5);
      orb.addChild(halo, label);
      orb.scale.set(0.4);
      this.flightLayer.addChild(orb);

      const flyDur = turbo ? 0.32 : 0.56;
      const ctrlX = (fromX + toX) * 0.5 + (fromX < toX ? -40 : 40);
      const ctrlY = Math.min(fromY, toY) - 70;

      const prog = { t: 0 };
      let trailTick = 0;

      gsap.to(orb.scale, {
        x: 1.38,
        y: 1.38,
        duration: flyDur * 0.65,
        ease: 'back.out(2)',
      });

      gsap.to(prog, {
        t: 1,
        duration: flyDur,
        ease: 'power2.inOut',
        onUpdate: () => {
          const t = prog.t;
          const inv = 1 - t;
          const cx = inv * inv * fromX + 2 * inv * t * ctrlX + t * t * toX;
          const cy = inv * inv * fromY + 2 * inv * t * ctrlY + t * t * toY;
          orb.position.set(cx, cy);
          trailTick += 1;
          if (trailTick % 2 === 0) {
            this.spawnTrailSpark(cx, cy);
          }
        },
        onComplete: () => {
          this.spawnGoldenFlameBurst(toX, toY, 0xf59e0b, multiplier >= 10 ? 26 : 16);
          if (multiplier >= 5) {
            this.triggerShake(multiplier >= 15 ? 10 : 6);
          }
          gsap.to(orb.scale, {
            x: 1.9,
            y: 1.9,
            duration: turbo ? 0.18 : 0.28,
            ease: 'power2.out',
          });
          gsap.to(orb, {
            alpha: 0,
            duration: turbo ? 0.18 : 0.28,
            ease: 'power2.out',
            onComplete: () => {
              orb.destroy({ children: true });
              resolve();
            },
          });
        },
      });
    });
  }

  private spawnTrailSpark(x: number, y: number): void {
    const g = new Graphics();
    g.circle(0, 0, 3 + Math.random() * 2.5).fill({ color: 0xffe484, alpha: 0.9 });
    g.position.set(x + (Math.random() - 0.5) * 12, y + (Math.random() - 0.5) * 12);
    this.particleLayer.addChild(g);
    this.particles.push({
      gfx: g,
      vx: (Math.random() - 0.5) * 45,
      vy: (Math.random() - 0.5) * 45 - 20,
      life: 0,
      maxLife: 0.25,
      rotSpeed: 0,
      gravity: 120,
    });
  }

  /**
   * Floating metallic gold win popup at the center of the board.
   */
  public spawnFloatingWin(
    x: number,
    y: number,
    textStr: string,
    wildMult = 0
  ): void {
    const wrap = new Container();
    wrap.position.set(x, y);

    const txt = new Text({
      text: wildMult > 1 ? `${textStr}  (${wildMult}×)` : textStr,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: wildMult >= 10 ? 36 : 30,
        fontWeight: '900',
        fill: wildMult >= 10 ? 0xfff3b0 : 0xffd564,
        stroke: { color: 0x1e0b02, width: 6 },
        dropShadow: {
          color: 0x000000,
          blur: 8,
          distance: 3,
          alpha: 0.85,
        },
      }),
    });
    txt.anchor.set(0.5);
    wrap.addChild(txt);
    wrap.scale.set(0.35);
    this.flightLayer.addChild(wrap);

    gsap.to(wrap.scale, { x: 1.08, y: 1.08, duration: 0.24, ease: 'back.out(2.2)' });
    gsap.to(wrap, {
      y: y - 56,
      duration: 0.95,
      ease: 'power2.out',
    });
    gsap.to(wrap, {
      alpha: 0,
      delay: 0.62,
      duration: 0.34,
      onComplete: () => {
        wrap.destroy({ children: true });
      },
    });
  }

  /**
   * Illuminates a reel column with blazing imperial gold-crimson fire during 2-Scatter Taiko anticipation.
   */
  public setAnticipationColumn(
    active: boolean,
    x = 0,
    y = 0,
    w = 0,
    h = 0
  ): void {
    this.anticipationActive = active;
    this.anticipationGfx.clear();
    if (!active) return;

    this.anticipationGfx
      .roundRect(x - 3, y - 3, w + 6, h + 6, 10)
      .fill({ color: 0xffb703, alpha: 0.16 })
      .stroke({ width: 4, color: 0xffe484, alpha: 0.95 });
    this.anticipationGfx
      .roundRect(x - 7, y - 7, w + 14, h + 14, 13)
      .stroke({ width: 3, color: 0xf97316, alpha: 0.65 });
  }

  /**
   * Epic Chinese Feng-Shui Gold Coin shower (round coins with square hole!) for Big/Mega/Super Wins.
   */
  public startCelebrationShower(): void {
    if (this.showerActive) return;
    this.showerActive = true;
    for (let i = 0; i < 42; i++) {
      this.spawnChineseCoin(true);
    }
  }

  public stopCelebrationShower(): void {
    this.showerActive = false;
    for (const c of this.coins) {
      c.gfx.destroy();
    }
    this.coins = [];
  }

  private spawnChineseCoin(randomY = false): void {
    const g = new Graphics();
    const r = 11 + Math.random() * 6;
    // Outer 24k gold rim + inner bevel + authentic Chinese Feng-Shui square hole
    g.circle(0, 0, r).fill({ color: 0xfbbf24 }).stroke({ width: 2.2, color: 0xfff3b0 });
    g.circle(0, 0, r * 0.72).stroke({ width: 1.2, color: 0xb45309 });
    const sq = r * 0.48;
    g.rect(-sq * 0.5, -sq * 0.5, sq, sq).fill({ color: 0x1a0b04 }).stroke({ width: 1, color: 0xfde68a });

    g.position.set(
      Math.random() * this.stageW,
      randomY ? Math.random() * this.stageH - this.stageH * 0.4 : -25
    );
    this.coinLayer.addChild(g);

    this.coins.push({
      gfx: g,
      vx: (Math.random() - 0.5) * 90,
      vy: 210 + Math.random() * 240,
      spinSpeed: 4 + Math.random() * 6,
      phase: Math.random() * Math.PI * 2,
    });
  }

  public update(dt: number): void {
    // Update flame particles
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

    // Pulse anticipation column
    if (this.anticipationActive) {
      this.anticipationPulse += dt * 11;
      this.anticipationGfx.alpha = 0.65 + 0.35 * Math.sin(this.anticipationPulse);
    }

    // Update celebration coins
    if (this.showerActive) {
      if (this.coins.length < 48 && Math.random() < 0.35) {
        this.spawnChineseCoin(false);
      }
      for (const c of this.coins) {
        c.phase += c.spinSpeed * dt;
        c.gfx.x += c.vx * dt;
        c.gfx.y += c.vy * dt;
        c.gfx.scale.x = 0.25 + 0.75 * Math.abs(Math.cos(c.phase));
        if (c.gfx.y > this.stageH + 35) {
          c.gfx.y = -25;
          c.gfx.x = Math.random() * this.stageW;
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
