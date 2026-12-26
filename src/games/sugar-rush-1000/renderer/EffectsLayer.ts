import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle, type Ticker } from 'pixi.js';

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  scale0: number;
}

interface Coin3D {
  gfx: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  spinPhase: number;
  spinSpeed: number;
  life: number;
}

/**
 * WebGL VFX Layer for Sugar Rush 1000:
 * - Juicy candy burst sugar particles
 * - Electric shockwave rings on multiplier spot upgrades (2x..1024x)
 * - Floating cluster win & multiplier badges
 * - 3D spinning gold coin celebration fountain
 */
export class EffectsLayer {
  public readonly container: Container;
  private readonly ticker: Ticker;
  private readonly particleLayer: Container;
  private readonly textLayer: Container;
  private readonly coinLayer: Container;

  private particles: Particle[] = [];
  private coins: Coin3D[] = [];
  private showerActive = false;
  private showerTimer = 0;
  private stageW = 1280;
  private stageH = 720;
  private readonly tickFn: (t: Ticker) => void;

  constructor(ticker: Ticker) {
    this.ticker = ticker;
    this.container = new Container();
    this.particleLayer = new Container();
    this.textLayer = new Container();
    this.coinLayer = new Container();

    this.container.addChild(this.particleLayer, this.textLayer, this.coinLayer);

    this.tickFn = (t: Ticker) => this.update(t.deltaMS * 0.001);
    this.ticker.add(this.tickFn);
  }

  public setStageSize(w: number, h: number): void {
    this.stageW = w;
    this.stageH = h;
  }

  public spawnCandyBurst(x: number, y: number, colorHex: number, count = 14): void {
    // Crisp glossy pop ring expanding cleanly from burst center
    const popRing = new Graphics();
    popRing
      .circle(0, 0, 14)
      .fill({ color: 0xffffff, alpha: 0.35 })
      .stroke({ color: colorHex, width: 3, alpha: 0.92 });
    popRing.blendMode = 'add';
    popRing.position.set(x, y);
    popRing.scale.set(0.45);
    this.particleLayer.addChild(popRing);

    gsap.to(popRing.scale, {
      x: 2.35,
      y: 2.35,
      duration: 0.28,
      ease: 'power2.out',
    });
    gsap.to(popRing, {
      alpha: 0,
      duration: 0.28,
      ease: 'power2.out',
      onComplete: () => {
        popRing.destroy();
      },
    });

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const isStar = i % 3 === 0;
      const isShard = i % 3 === 1;
      const r = isStar ? 6.2 : 3.6 + Math.random() * 3.8;
      if (isStar) {
        g.star(0, 0, 4, r, r * 0.42).fill({ color: i % 6 === 0 ? 0xfef08a : 0xffffff, alpha: 0.96 });
      } else if (isShard) {
        g.roundRect(-r * 0.9, -r * 0.5, r * 1.8, r, r * 0.45).fill({ color: colorHex, alpha: 0.95 });
      } else {
        g.circle(0, 0, r).fill({ color: i % 2 === 0 ? colorHex : 0xfff5fa, alpha: 0.92 });
      }
      g.blendMode = 'add';
      g.position.set(x, y);
      this.particleLayer.addChild(g);

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const speed = 105 + Math.random() * 225;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 72,
        gravity: 410,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.28,
        rotSpeed: (Math.random() - 0.5) * 12,
        scale0: 0.85 + Math.random() * 0.52,
      });
    }
  }

  public spawnSpotChargeRing(x: number, y: number, multiplier: number, cellSize: number): void {
    const color =
      multiplier >= 512
        ? 0x22d3ee
        : multiplier >= 128
          ? 0xff2a6d
          : multiplier >= 32
            ? 0xfbbf24
            : multiplier >= 8
              ? 0xc084fc
              : 0xf472b6;

    const ring = new Graphics();
    ring.circle(0, 0, cellSize * 0.34).stroke({ color, width: multiplier >= 32 ? 5 : 3.2, alpha: 0.95 });
    ring.blendMode = 'add';
    ring.position.set(x, y);
    this.particleLayer.addChild(ring);

    gsap.to(ring.scale, {
      x: multiplier >= 64 ? 2.25 : 1.75,
      y: multiplier >= 64 ? 2.25 : 1.75,
      duration: 0.42,
      ease: 'power2.out',
    });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.42,
      ease: 'power2.out',
      onComplete: () => {
        ring.destroy();
      },
    });

    // Golden & rose-pink sparkle explosion EVERY time a multiplier activates or doubles (2x -> 1024x)!
    const sparkCount =
      multiplier >= 128 ? 22 : multiplier >= 32 ? 16 : multiplier >= 8 ? 12 : 8;
    const sparkColors = [0xfde047, 0xf472b6, 0xfbbf24, 0xffffff, color];
    for (let i = 0; i < sparkCount; i++) {
      const sp = new Graphics();
      const isStar = i % 2 === 0;
      const colHex = sparkColors[i % sparkColors.length];
      const r = isStar
        ? (multiplier >= 32 ? 6.5 : 4.8) + Math.random() * 2.5
        : 2.8 + Math.random() * 2.6;
      if (isStar) {
        sp.star(0, 0, 4, r, r * 0.38).fill({ color: colHex, alpha: 0.98 });
      } else {
        sp.circle(0, 0, r).fill({ color: colHex, alpha: 0.95 });
      }
      sp.blendMode = 'add';
      sp.position.set(x, y);
      this.particleLayer.addChild(sp);

      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.45;
      const spd = (multiplier >= 32 ? 125 : 85) + Math.random() * 145;
      this.particles.push({
        gfx: sp,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 45,
        gravity: 260,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.24,
        rotSpeed: (Math.random() - 0.5) * 14,
        scale0: 0.85 + Math.random() * 0.55,
      });
    }
  }

  public spawnClusterWinText(
    x: number,
    y: number,
    winLabel: string,
    multiplierSum: number
  ): void {
    const wrap = new Container();
    wrap.position.set(x, y);

    const textStr =
      multiplierSum > 0 ? `${winLabel}  (×${multiplierSum})` : winLabel;
    const isHuge = multiplierSum >= 8;

    const txt = new Text({
      text: textStr,
      style: new TextStyle({
        fontFamily: 'Fredoka, Inter, sans-serif',
        fontSize: isHuge ? 26 : 21,
        fontWeight: '900',
        fill: isHuge ? 0xfef08a : 0xffffff,
        stroke: { color: 0x3b0734, width: 5, join: 'round' },
        dropShadow: {
          color: 0x000000,
          alpha: 0.55,
          blur: 6,
          distance: 3,
        },
      }),
    });
    txt.anchor.set(0.5);
    wrap.addChild(txt);
    this.textLayer.addChild(wrap);

    wrap.scale.set(0.5);
    gsap.to(wrap.scale, {
      x: 1.08,
      y: 1.08,
      duration: 0.24,
      ease: 'back.out(2.4)',
    });
    gsap.to(wrap, {
      y: y - 56,
      alpha: 0,
      duration: 1.05,
      delay: 0.25,
      ease: 'power2.out',
      onComplete: () => wrap.destroy({ children: true }),
    });
  }

  public startCelebrationShower(): void {
    this.showerActive = true;
    this.showerTimer = 0;
  }

  public stopCelebrationShower(): void {
    this.showerActive = false;
  }

  private spawnCoin(): void {
    const g = new Graphics();
    const r = 13 + Math.random() * 6;
    g.circle(0, 0, r)
      .fill({ color: 0xfbbf24 })
      .stroke({ color: 0xfef08a, width: 2.5 });
    g.circle(0, 0, r * 0.68).stroke({ color: 0xb45309, width: 1.6 });

    const startX = this.stageW * (0.15 + Math.random() * 0.7);
    g.position.set(startX, this.stageH + 20);
    this.coinLayer.addChild(g);

    this.coins.push({
      gfx: g,
      vx: (Math.random() - 0.5) * 340,
      vy: -(580 + Math.random() * 340),
      gravity: 980,
      spinPhase: Math.random() * Math.PI * 2,
      spinSpeed: 8 + Math.random() * 6,
      life: 0,
    });
  }

  private update(dt: number): void {
    // Update candy burst particles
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
      const t = p.life / p.maxLife;
      p.gfx.alpha = 1 - t;
      p.gfx.scale.set(p.scale0 * (1 - t * 0.65));
    }

    // Spawn celebration coins if active
    if (this.showerActive) {
      this.showerTimer += dt;
      while (this.showerTimer >= 0.032) {
        this.showerTimer -= 0.032;
        this.spawnCoin();
      }
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life += dt;
      c.vy += c.gravity * dt;
      c.gfx.x += c.vx * dt;
      c.gfx.y += c.vy * dt;
      c.spinPhase += c.spinSpeed * dt;
      c.gfx.scale.set(Math.max(0.15, Math.abs(Math.cos(c.spinPhase))), 1);
      c.gfx.rotation = c.vx * 0.0012;

      if (c.gfx.y > this.stageH + 80 || c.life > 3.5) {
        c.gfx.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  public destroy(): void {
    this.ticker.remove(this.tickFn);
    this.particles.forEach((p) => p.gfx.destroy());
    this.coins.forEach((c) => c.gfx.destroy());
    this.particles = [];
    this.coins = [];
    this.container.destroy({ children: true });
  }
}
