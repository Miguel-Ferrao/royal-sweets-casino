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
  gravity: number;
}

interface AnticipationStreak {
  gfx: Graphics;
  vy: number;
}

/**
 * AAA Commercial WebGL VFX Layer for 5 Lions Megaways:
 * - Golden & Ruby flame/ember bursts with expanding shockwave rings on winning tumbles
 * - Golden Lion Wild roar energy blast: radiating golden eye/mane glow, spark explosion &
 *   sculpted 3D metallic gold/crimson Multiplier Badge (2×–40×) arcing to the cascade win total
 * - Yin-Yang Scatter landing golden flash ring & stardust burst
 * - Dramatic blazing golden-fire Anticipation column with animated speed-blur streaks & rising sparks
 * - Gushing Chinese Feng-Shui Gold Coin fountain shower + subtle screen shake for Big/Mega/Sensational Wins
 */
export class EffectsLayer {
  public readonly container: Container;
  private readonly anticipationLayer: Container;
  private readonly particleLayer: Container;
  private readonly flightLayer: Container;
  private readonly coinLayer: Container;

  private particles: FlameParticle[] = [];
  private coins: ChineseCoinParticle[] = [];
  private showerActive = false;
  private stageW = 1280;
  private stageH = 720;

  private anticipationGfx: Graphics;
  private anticipationStreaksWrap: Container;
  private anticipationStreaks: AnticipationStreak[] = [];
  private anticipationRect = { x: 0, y: 0, w: 0, h: 0 };
  private anticipationPulse = 0;
  private anticipationSparkTimer = 0;
  private anticipationActive = false;

  private onShakeCallback: ((intensity: number) => void) | null = null;

  constructor() {
    this.container = new Container();
    this.anticipationLayer = new Container();
    this.particleLayer = new Container();
    this.flightLayer = new Container();
    this.coinLayer = new Container();

    this.anticipationGfx = new Graphics();
    this.anticipationStreaksWrap = new Container();

    this.anticipationLayer.addChild(this.anticipationStreaksWrap, this.anticipationGfx);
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
   * Golden & ruby flames/sparks bursting from exploding winning symbols.
   */
  public spawnGoldenFlameBurst(x: number, y: number, accentHex: number, count = 16): void {
    // Expanding radiant golden-ruby shockwave ring
    const ring = new Graphics();
    ring.circle(0, 0, 14).stroke({ width: 4, color: 0xffe680, alpha: 0.96 });
    ring.circle(0, 0, 10).stroke({ width: 2, color: 0xef4444, alpha: 0.72 });
    ring.position.set(x, y);
    this.particleLayer.addChild(ring);
    gsap.to(ring.scale, { x: 3.4, y: 3.4, duration: 0.36, ease: 'power2.out' });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.36,
      ease: 'power2.out',
      onComplete: () => {
        ring.destroy();
      },
    });

    // Warm flash core
    const flash = new Graphics();
    flash.circle(0, 0, 26).fill({ color: 0xfff5cc, alpha: 0.72 });
    flash.position.set(x, y);
    this.particleLayer.addChild(flash);
    gsap.to(flash.scale, { x: 1.9, y: 1.9, duration: 0.22, ease: 'power2.out' });
    gsap.to(flash, {
      alpha: 0,
      duration: 0.22,
      onComplete: () => flash.destroy(),
    });

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const bucket = i % 4;
      const color =
        bucket === 0
          ? 0xffe478
          : bucket === 1
            ? 0xf43f5e
            : bucket === 2
              ? 0xff8c1a
              : accentHex;
      const r = bucket === 0 ? 4 + Math.random() * 3.5 : 2.6 + Math.random() * 3.2;
      if (bucket === 0 || bucket === 2) {
        // Faceted diamond spark
        g.poly([0, -r * 1.75, r * 0.95, 0, 0, r * 1.75, -r * 0.95, 0]).fill({
          color,
          alpha: 0.96,
        });
      } else {
        g.circle(0, 0, r).fill({ color, alpha: 0.94 });
      }
      g.position.set(x + (Math.random() - 0.5) * 16, y + (Math.random() - 0.5) * 16);
      this.particleLayer.addChild(g);

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 110 + Math.random() * 230;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 75,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.34,
        rotSpeed: (Math.random() - 0.5) * 12,
        gravity: 360,
      });
    }
  }

  /**
   * Radiant golden flash & aura wave when a Yin-Yang Scatter lands on a reel.
   */
  public spawnScatterFlash(x: number, y: number): void {
    const disc = new Graphics();
    disc.circle(0, 0, 38).fill({ color: 0xffe484, alpha: 0.55 });
    disc.circle(0, 0, 26).stroke({ width: 3.5, color: 0xffffff, alpha: 0.95 });
    disc.position.set(x, y);
    disc.scale.set(0.5);
    this.particleLayer.addChild(disc);

    gsap.to(disc.scale, { x: 2.25, y: 2.25, duration: 0.42, ease: 'power2.out' });
    gsap.to(disc, {
      alpha: 0,
      duration: 0.42,
      ease: 'power2.out',
      onComplete: () => disc.destroy(),
    });

    for (let i = 0; i < 12; i++) {
      const g = new Graphics();
      const r = 2.5 + Math.random() * 2.5;
      g.poly([0, -r * 1.8, r, 0, 0, r * 1.8, -r, 0]).fill({
        color: i % 2 === 0 ? 0xfff3b0 : 0xe5b84b,
        alpha: 0.95,
      });
      g.position.set(x, y);
      this.particleLayer.addChild(g);
      const angle = (Math.PI * 2 * i) / 12;
      const speed = 85 + Math.random() * 125;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.22,
        rotSpeed: 8,
        gravity: 90,
      });
    }
  }

  /**
   * Golden Lion Wild activation burst: glowing golden aura around eyes/mane + energetic sparks.
   */
  public spawnWildRoarBlast(x: number, y: number): void {
    // Double golden shockwaves + blazing mane aura
    const aura = new Graphics();
    aura.circle(0, 0, 46).fill({ color: 0xffc83d, alpha: 0.38 });
    aura.circle(0, 0, 34).stroke({ width: 4.5, color: 0xfff5c0, alpha: 0.98 });
    aura.position.set(x, y);
    aura.scale.set(0.55);
    this.particleLayer.addChild(aura);

    gsap.to(aura.scale, { x: 2.4, y: 2.4, duration: 0.45, ease: 'power2.out' });
    gsap.to(aura, {
      alpha: 0,
      duration: 0.45,
      ease: 'power2.out',
      onComplete: () => aura.destroy(),
    });

    // Eye flare beams (twin bright amber glints slightly above center)
    for (const dx of [-13, 13]) {
      const glint = new Graphics();
      glint.poly([0, -14, 3, -3, 14, 0, 3, 3, 0, 14, -3, 3, -14, 0, -3, -3]).fill({
        color: 0xfff8d6,
        alpha: 0.96,
      });
      glint.position.set(x + dx, y - 10);
      glint.scale.set(0.3);
      this.particleLayer.addChild(glint);
      gsap.to(glint.scale, { x: 1.55, y: 1.55, duration: 0.24, ease: 'back.out(2.4)' });
      gsap.to(glint, {
        alpha: 0,
        rotation: Math.PI * 0.5,
        delay: 0.16,
        duration: 0.28,
        onComplete: () => glint.destroy(),
      });
    }

    this.spawnGoldenFlameBurst(x, y, 0xfbbf24, 22);
  }

  /**
   * Signature 5 Lions Megaways VFX:
   * Launches a sculpted 3D Gold-and-Ruby Multiplier Medallion (2×–40×) from the roaring
   * Golden Lion Wild straight to the cascade win total with blazing trail & impact burst!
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
      const badge = new Container();
      badge.position.set(fromX, fromY);

      // Sculpted 3D Metallic Gold & Imperial Ruby Medallion Badge
      const body = new Graphics();
      const radius = multiplier >= 15 ? 39 : 35;
      // Outer golden glow aura
      body.circle(0, 0, radius + 14).fill({ color: 0xffb703, alpha: 0.30 });
      // 3D depth rim shadow
      body.circle(0, 4, radius + 2).fill({ color: 0x5c2d06, alpha: 0.95 });
      // Thick 24k metallic gold bezel
      body.circle(0, 0, radius + 2).fill({ color: 0xe5b84b }).stroke({
        width: 3,
        color: 0xfff3b0,
      });
      // Deep crimson imperial jewel core
      body
        .circle(0, 0, radius - 5)
        .fill({ color: multiplier >= 15 ? 0x7f0e16 : 0x2b0a0c, alpha: 0.97 })
        .stroke({ width: 1.8, color: 0xffd564 });
      // Top glossy specular crescent
      body
        .ellipse(0, -radius * 0.42, radius * 0.56, radius * 0.22)
        .fill({ color: 0xffffff, alpha: 0.22 });

      const label = new Text({
        text: `${multiplier}×`,
        style: new TextStyle({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: multiplier >= 10 ? 28 : 32,
          fontWeight: '900',
          fill: multiplier >= 15 ? 0xfff5c0 : 0xffd86b,
          stroke: { color: 0x2a0e02, width: 5.5 },
          dropShadow: {
            color: 0xff9f1c,
            blur: 10,
            distance: 0,
            alpha: 0.9,
          },
        }),
      });
      label.anchor.set(0.5);
      badge.addChild(body, label);
      badge.scale.set(0.25);
      this.flightLayer.addChild(badge);

      // Phase 1: Leap up from the Lion Wild with juicy overshoot
      const popDur = turbo ? 0.12 : 0.24;
      const flyDur = turbo ? 0.28 : 0.58;
      const liftY = fromY - 34;

      gsap.to(badge, {
        y: liftY,
        duration: popDur,
        ease: 'back.out(2.4)',
      });
      gsap.to(badge.scale, {
        x: 1.32,
        y: 1.32,
        duration: popDur,
        ease: 'back.out(2.6)',
        onComplete: () => {
          // Phase 2: Parabolic arc from lifted Wild position -> Cascade Win target!
          const startX = badge.x;
          const startY = badge.y;
          const ctrlX = (startX + toX) * 0.5 + (startX < toX ? -48 : 48);
          const ctrlY = Math.min(startY, toY) - 68;
          const prog = { t: 0 };
          let trailTick = 0;

          gsap.to(badge.scale, {
            x: 1.05,
            y: 1.05,
            duration: flyDur,
            ease: 'power1.in',
          });

          gsap.to(prog, {
            t: 1,
            duration: flyDur,
            ease: 'power2.inOut',
            onUpdate: () => {
              const t = prog.t;
              const inv = 1 - t;
              const cx = inv * inv * startX + 2 * inv * t * ctrlX + t * t * toX;
              const cy = inv * inv * startY + 2 * inv * t * ctrlY + t * t * toY;
              badge.position.set(cx, cy);
              trailTick += 1;
              if (trailTick % 2 === 0) {
                this.spawnTrailSpark(cx, cy);
              }
            },
            onComplete: () => {
              this.spawnGoldenFlameBurst(toX, toY, 0xf59e0b, multiplier >= 10 ? 28 : 18);
              if (multiplier >= 5) {
                this.triggerShake(multiplier >= 15 ? 9 : 5.5);
              }
              gsap.to(badge.scale, {
                x: 1.85,
                y: 1.85,
                duration: turbo ? 0.14 : 0.28,
                ease: 'power2.out',
              });
              gsap.to(badge, {
                alpha: 0,
                duration: turbo ? 0.14 : 0.28,
                ease: 'power2.out',
                onComplete: () => {
                  badge.destroy({ children: true });
                  resolve();
                },
              });
            },
          });
        },
      });
    });
  }

  private spawnTrailSpark(x: number, y: number): void {
    const g = new Graphics();
    const r = 2.8 + Math.random() * 2.8;
    g.poly([0, -r * 1.6, r, 0, 0, r * 1.6, -r, 0]).fill({
      color: Math.random() > 0.3 ? 0xffe484 : 0xf43f5e,
      alpha: 0.92,
    });
    g.position.set(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14);
    this.particleLayer.addChild(g);
    this.particles.push({
      gfx: g,
      vx: (Math.random() - 0.5) * 50,
      vy: (Math.random() - 0.5) * 50 - 18,
      life: 0,
      maxLife: 0.28,
      rotSpeed: 6,
      gravity: 130,
    });
  }

  /**
   * Floating metallic gold win popup at the center of the board with rolling count-up.
   */
  public spawnFloatingWin(
    x: number,
    y: number,
    targetValue: number,
    formatFn: (v: number) => string,
    wildMult = 0
  ): void {
    const wrap = new Container();
    wrap.position.set(x, y);

    const suffix = wildMult > 1 ? `  (${wildMult}×)` : '';
    const txt = new Text({
      text: `${formatFn(targetValue * 0.25)}${suffix}`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: wildMult >= 10 ? 38 : 32,
        fontWeight: '900',
        fill: wildMult >= 10 ? 0xfff5c0 : 0xffd86b,
        stroke: { color: 0x220a02, width: 6.5 },
        dropShadow: {
          color: 0x000000,
          blur: 10,
          distance: 3,
          alpha: 0.9,
        },
      }),
    });
    txt.anchor.set(0.5);
    wrap.addChild(txt);
    wrap.scale.set(0.35);
    this.flightLayer.addChild(wrap);

    const counter = { val: targetValue * 0.25 };
    gsap.to(counter, {
      val: targetValue,
      duration: 0.42,
      ease: 'power2.out',
      onUpdate: () => {
        txt.text = `${formatFn(counter.val)}${suffix}`;
      },
      onComplete: () => {
        txt.text = `${formatFn(targetValue)}${suffix}`;
      },
    });

    gsap.to(wrap.scale, { x: 1.12, y: 1.12, duration: 0.26, ease: 'back.out(2.3)' });
    gsap.to(wrap, {
      y: y - 58,
      duration: 1.05,
      ease: 'power2.out',
    });
    gsap.to(wrap, {
      alpha: 0,
      delay: 0.7,
      duration: 0.36,
      onComplete: () => {
        wrap.destroy({ children: true });
      },
    });
  }

  /**
   * Illuminates a reel column with blazing imperial gold-crimson fire + rapid vertical speed streaks
   * during 2-Scatter Taiko anticipation!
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
    for (const st of this.anticipationStreaks) {
      st.gfx.destroy();
    }
    this.anticipationStreaks = [];

    if (!active) return;

    this.anticipationRect = { x, y, w, h };

    // Inner blazing golden-crimson reel frame
    this.anticipationGfx
      .roundRect(x - 2, y - 2, w + 4, h + 4, 8)
      .fill({ color: 0xffb703, alpha: 0.14 })
      .stroke({ width: 4, color: 0xffe680, alpha: 0.98 });
    this.anticipationGfx
      .roundRect(x - 6, y - 6, w + 12, h + 12, 11)
      .stroke({ width: 3.5, color: 0xf97316, alpha: 0.78 });
    this.anticipationGfx
      .roundRect(x - 10, y - 10, w + 20, h + 20, 14)
      .stroke({ width: 2.5, color: 0xdc2626, alpha: 0.45 });

    // Rapid vertical golden speed-blur streaks simulating accelerated spinning reel!
    for (let i = 0; i < 9; i++) {
      const g = new Graphics();
      const sw = 2.2 + Math.random() * 4.5;
      const sh = 38 + Math.random() * 68;
      g.roundRect(-sw * 0.5, -sh * 0.5, sw, sh, sw * 0.5).fill({
        color: i % 3 === 0 ? 0xfff3b0 : i % 3 === 1 ? 0xffb703 : 0xf43f5e,
        alpha: 0.42,
      });
      g.position.set(
        x + 8 + Math.random() * Math.max(4, w - 16),
        y + Math.random() * Math.max(10, h)
      );
      this.anticipationStreaksWrap.addChild(g);
      this.anticipationStreaks.push({
        gfx: g,
        vy: 980 + Math.random() * 640,
      });
    }
  }

  /**
   * Epic Chinese Feng-Shui Gold Coin Fountain & Shower (round 24k gold coins with square hole!)
   * for Big / Mega / Sensational Wins, accompanied by subtle celebratory screen shake!
   */
  public startCelebrationShower(): void {
    if (this.showerActive) return;
    this.showerActive = true;
    this.triggerShake(7.5);
    // Initial erupting fountain burst from bottom-center + raining coins from top
    for (let i = 0; i < 28; i++) {
      this.spawnChineseCoin('fountain');
    }
    for (let i = 0; i < 24; i++) {
      this.spawnChineseCoin('rain');
    }
  }

  public stopCelebrationShower(): void {
    this.showerActive = false;
    for (const c of this.coins) {
      c.gfx.destroy();
    }
    this.coins = [];
  }

  private spawnChineseCoin(mode: 'fountain' | 'rain'): void {
    const g = new Graphics();
    const r = 11 + Math.random() * 6.5;
    // Outer 24k gold rim + inner bevel + authentic Chinese Feng-Shui square center hole
    g.circle(0, 0, r).fill({ color: 0xfbbf24 }).stroke({ width: 2.4, color: 0xfff5c0 });
    g.circle(0, 0, r * 0.72).stroke({ width: 1.3, color: 0xb45309 });
    const sq = r * 0.46;
    g.rect(-sq * 0.5, -sq * 0.5, sq, sq)
      .fill({ color: 0x1a0b04 })
      .stroke({ width: 1.1, color: 0xfde68a });

    if (mode === 'fountain') {
      g.position.set(
        this.stageW * 0.5 + (Math.random() - 0.5) * 160,
        this.stageH + 10
      );
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 520,
        vy: -(520 + Math.random() * 380),
        spinSpeed: 6 + Math.random() * 7,
        phase: Math.random() * Math.PI * 2,
        gravity: 680,
      });
    } else {
      g.position.set(Math.random() * this.stageW, -25 - Math.random() * 160);
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 110,
        vy: 210 + Math.random() * 250,
        spinSpeed: 4.5 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
        gravity: 110,
      });
    }
  }

  public update(dt: number): void {
    // Update flame & spark particles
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
      p.gfx.scale.set(0.45 + ratio * 0.78);
    }

    // Pulse blazing anticipation column + animate accelerated reel streaks + edge embers
    if (this.anticipationActive) {
      this.anticipationPulse += dt * 13;
      this.anticipationGfx.alpha = 0.68 + 0.32 * Math.sin(this.anticipationPulse);

      const r = this.anticipationRect;
      for (const st of this.anticipationStreaks) {
        st.gfx.y += st.vy * dt;
        if (st.gfx.y > r.y + r.h + 25) {
          st.gfx.y = r.y - 25;
          st.gfx.x = r.x + 8 + Math.random() * Math.max(4, r.w - 16);
        }
      }

      this.anticipationSparkTimer += dt;
      if (this.anticipationSparkTimer >= 0.045) {
        this.anticipationSparkTimer = 0;
        const onLeft = Math.random() < 0.5;
        const sx = onLeft ? r.x : r.x + r.w;
        const sy = r.y + Math.random() * r.h;
        const g = new Graphics();
        const rad = 2.4 + Math.random() * 2.6;
        g.circle(0, 0, rad).fill({
          color: Math.random() < 0.6 ? 0xffe484 : 0xff7b1c,
          alpha: 0.92,
        });
        g.position.set(sx, sy);
        this.particleLayer.addChild(g);
        this.particles.push({
          gfx: g,
          vx: (onLeft ? -1 : 1) * (25 + Math.random() * 55),
          vy: -(90 + Math.random() * 140),
          life: 0,
          maxLife: 0.32 + Math.random() * 0.24,
          rotSpeed: 0,
          gravity: 80,
        });
      }
    }

    // Update celebration coins (fountain + rain)
    if (this.showerActive) {
      if (this.coins.length < 62 && Math.random() < 0.45) {
        this.spawnChineseCoin(Math.random() < 0.55 ? 'fountain' : 'rain');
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
    for (const st of this.anticipationStreaks) st.gfx.destroy();
    this.anticipationStreaks = [];
    this.container.destroy({ children: true });
  }
}
