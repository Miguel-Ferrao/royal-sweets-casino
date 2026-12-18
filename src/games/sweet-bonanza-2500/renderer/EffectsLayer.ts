import gsap from 'gsap';
import { Container, Graphics, Sprite, Text, Texture, Ticker } from 'pixi.js';

interface SugarParticle {
  obj: Sprite | Graphics;
  vx: number;
  vy: number;
  gravity: number;
  vr: number;
  life: number;
  maxLife: number;
  baseScale: number;
  isSmoke?: boolean;
  spinSpeed?: number;
  spinPhase?: number;
}

interface AmbientSpark {
  sprite: Sprite;
  baseX: number;
  y: number;
  speedY: number;
  swayAmp: number;
  phase: number;
}

/**
 * Generates a soft radial bloom texture once for WebGL additive glow effects.
 */
function createRadialGlowTexture(): Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,245,200,0.72)');
  g.addColorStop(0.62, 'rgba(255,200,100,0.22)');
  g.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/**
 * Generates a soft volumetric smoke puff texture for bomb detonations.
 */
function createSmokeTexture(): Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,248,255,0.55)');
  g.addColorStop(0.45, 'rgba(216,180,254,0.28)');
  g.addColorStop(1, 'rgba(120,80,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/**
 * Generates a metallic 3D-shaded embossed gold casino coin texture
 * spun along its vertical axis (scale.x = cos(phase)) in WebGL for Big/Mega Wins.
 */
function createGoldCoinTexture(): Texture {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = 42;

  // Metallic outer rim
  const rim = ctx.createLinearGradient(8, 8, size - 8, size - 8);
  rim.addColorStop(0, '#fef9c3');
  rim.addColorStop(0.35, '#f59e0b');
  rim.addColorStop(0.7, '#b45309');
  rim.addColorStop(1, '#fde047');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner embossed face
  const face = ctx.createRadialGradient(cx - 12, cy - 12, 4, cx, cy, r * 0.84);
  face.addColorStop(0, '#fffbeb');
  face.addColorStop(0.3, '#fde047');
  face.addColorStop(0.75, '#d97706');
  face.addColorStop(1, '#92400e');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // Embossed central star / crown emblem
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 18 : 8;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();

  // Diagonal glossy shine streak
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx - 12, cy - 14, 15, 6, -0.65, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(c);
}

/**
 * Pure WebGL PixiJS v8 EffectsLayer:
 * - Additive WebGL bloom halos & sparkling sugar crystal bursts
 * - Volumetric smoke puffs + light-trail ribbons on Multiplier Bomb blasts
 * - 3D spinning gold coins fountain across the full screen on Big/Mega/Sensational Wins
 * - Floating ambient Candyland sugar dust
 */
export class EffectsLayer {
  public readonly container = new Container();
  public readonly ambientContainer = new Container();

  public readonly glowTexture: Texture;
  private readonly smokeTexture: Texture;
  private readonly coinTexture: Texture;

  private particles: SugarParticle[] = [];
  private ambientSparks: AmbientSpark[] = [];
  private stageW = 1280;
  private stageH = 720;
  private elapsed = 0;

  private readonly ticker: Ticker;
  private tickerFn: (ticker: Ticker) => void;
  private celebrationInterval: number | null = null;
  private destroyed = false;

  constructor(ticker: Ticker) {
    this.ticker = ticker;
    this.container.label = 'effectsLayer';
    this.ambientContainer.label = 'ambientSparklesLayer';

    this.glowTexture = createRadialGlowTexture();
    this.smokeTexture = createSmokeTexture();
    this.coinTexture = createGoldCoinTexture();

    this.spawnAmbientSparks();
    this.tickerFn = (t: Ticker) => this.update(t.deltaMS / 1000);
    this.ticker.add(this.tickerFn);
  }

  public setStageBounds(w: number, h: number): void {
    this.stageW = Math.max(320, w);
    this.stageH = Math.max(240, h);
  }

  private spawnAmbientSparks(): void {
    const tints = [0xffffff, 0xfef08a, 0xf9a8d4, 0x7dd3fc];
    for (let i = 0; i < 28; i++) {
      const sp = new Sprite(this.glowTexture);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.tint = tints[i % tints.length];
      const sc = 0.08 + Math.random() * 0.16;
      sp.scale.set(sc);
      const x = Math.random() * this.stageW;
      const y = Math.random() * this.stageH;
      sp.position.set(x, y);
      this.ambientContainer.addChild(sp);

      this.ambientSparks.push({
        sprite: sp,
        baseX: x,
        y,
        speedY: 10 + Math.random() * 18,
        swayAmp: 14 + Math.random() * 26,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private update(dt: number): void {
    if (this.destroyed) return;
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

    for (let i = 0; i < this.ambientSparks.length; i++) {
      const s = this.ambientSparks[i];
      s.y -= s.speedY * clampedDt;
      if (s.y < -24) {
        s.y = this.stageH + 24;
        s.baseX = Math.random() * this.stageW;
      }
      s.sprite.x = s.baseX + Math.sin(this.elapsed * 0.85 + s.phase) * s.swayAmp;
      s.sprite.y = s.y;
      s.sprite.alpha =
        0.22 + 0.58 * (0.5 + 0.5 * Math.sin(this.elapsed * 2.4 + s.phase));
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += clampedDt;
      if (p.life >= p.maxLife) {
        this.container.removeChild(p.obj);
        p.obj.destroy();
        this.particles.splice(i, 1);
        continue;
      }

      p.vy += p.gravity * clampedDt;
      p.obj.x += p.vx * clampedDt;
      p.obj.y += p.vy * clampedDt;
      p.obj.rotation += p.vr * clampedDt;

      const progress = p.life / p.maxLife;
      if (p.isSmoke) {
        const sc = p.baseScale * (0.65 + progress * 1.45);
        p.obj.scale.set(sc);
        p.obj.alpha = (1 - progress) * 0.65;
      } else if (p.spinSpeed !== undefined && p.spinPhase !== undefined) {
        // 3D spinning metallic gold coin perspective flip
        p.spinPhase += p.spinSpeed * clampedDt;
        const flipX = Math.cos(p.spinPhase);
        p.obj.scale.set(
          Math.max(0.14, Math.abs(flipX)) * p.baseScale * (flipX < 0 ? -1 : 1),
          p.baseScale
        );
        p.obj.alpha = progress < 0.78 ? 1 : (1 - progress) / 0.22;
      } else {
        const alpha = progress < 0.68 ? 1 : 1 - (progress - 0.68) / 0.32;
        p.obj.alpha = Math.max(0, alpha);
        const scale = p.baseScale * (1 - progress * 0.45);
        p.obj.scale.set(scale);
      }
    }
  }

  /**
   * Emits additive WebGL bloom flash + sparkling sugar crystals when winning symbols pop.
   */
  public emitSymbolBurst(x: number, y: number, color: number, count = 16): void {
    if (this.destroyed) return;

    // Additive radial bloom burst
    const bloom = new Sprite(this.glowTexture);
    bloom.anchor.set(0.5);
    bloom.blendMode = 'add';
    bloom.tint = color;
    bloom.position.set(x, y);
    bloom.scale.set(0.3);
    bloom.alpha = 0.95;
    this.container.addChild(bloom);

    gsap.to(bloom.scale, { x: 1.45, y: 1.45, duration: 0.34, ease: 'power2.out' });
    gsap.to(bloom, {
      alpha: 0,
      duration: 0.34,
      ease: 'power2.out',
      onComplete: () => {
        if (!bloom.destroyed) {
          this.container.removeChild(bloom);
          bloom.destroy();
        }
      },
    });

    // Crisp expanding sugar ring
    const ring = new Graphics();
    ring.circle(0, 0, 14).stroke({ color: 0xffffff, width: 3.5, alpha: 0.9 });
    ring.circle(0, 0, 11).stroke({ color, width: 5, alpha: 0.78 });
    ring.position.set(x, y);
    this.container.addChild(ring);
    gsap.to(ring.scale, { x: 3.3, y: 3.3, duration: 0.32, ease: 'power2.out' });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.32,
      onComplete: () => {
        if (!ring.destroyed) {
          this.container.removeChild(ring);
          ring.destroy();
        }
      },
    });

    // Sparkling sugar crystals & additive starlight shards
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 120 + Math.random() * 235;
      let obj: Sprite | Graphics;

      if (i % 2 === 0) {
        const sp = new Sprite(this.glowTexture);
        sp.anchor.set(0.5);
        sp.blendMode = 'add';
        sp.tint = i % 4 === 0 ? 0xffffff : color;
        sp.position.set(x, y);
        obj = sp;
        this.container.addChild(sp);
        this.particles.push({
          obj,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 70,
          gravity: 440,
          vr: 0,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.24,
          baseScale: 0.16 + Math.random() * 0.14,
        });
      } else {
        const g = new Graphics();
        g.star(0, 0, 4, 9, 3.6).fill({ color: i % 3 === 0 ? 0xffffff : color, alpha: 0.96 });
        g.position.set(x, y);
        obj = g;
        this.container.addChild(g);
        this.particles.push({
          obj,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 75,
          gravity: 510,
          vr: (Math.random() - 0.5) * 14,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.25,
          baseScale: 0.8 + Math.random() * 0.55,
        });
      }
    }
  }

  /**
   * Emits a continuous subtle spark from a live Multiplier Bomb fuse.
   */
  public emitFuseSpark(x: number, y: number, isMega: boolean): void {
    if (this.destroyed) return;
    const sp = new Sprite(this.glowTexture);
    sp.anchor.set(0.5);
    sp.blendMode = 'add';
    sp.tint = isMega ? 0x38bdf8 : 0xfde047;
    sp.position.set(x, y);
    this.container.addChild(sp);

    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const speed = 55 + Math.random() * 85;
    this.particles.push({
      obj: sp,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: 160,
      vr: 0,
      life: 0,
      maxLife: 0.26 + Math.random() * 0.18,
      baseScale: 0.14 + Math.random() * 0.1,
    });
  }

  /**
   * Full Pragmatic-style Multiplier Bomb detonation:
   * Additive neon bloom flash + dual shockwaves + expanding smoke puffs + sparkling sugar explosion.
   */
  public emitBombExplosion(x: number, y: number, multiplier: number): void {
    if (this.destroyed) return;
    const isMegaBomb = multiplier >= 100;
    const palette = [0xf43f5e, 0xfbbf24, 0x38bdf8, 0xc084fc, 0x34d399, 0xffffff];

    // Massive additive WebGL core bloom
    const flash = new Sprite(this.glowTexture);
    flash.anchor.set(0.5);
    flash.blendMode = 'add';
    flash.tint = isMegaBomb ? 0xfef08a : 0xffedd5;
    flash.position.set(x, y);
    flash.scale.set(0.4);
    this.container.addChild(flash);

    gsap.to(flash.scale, {
      x: isMegaBomb ? 3.8 : 2.6,
      y: isMegaBomb ? 3.8 : 2.6,
      duration: 0.42,
      ease: 'power2.out',
    });
    gsap.to(flash, {
      alpha: 0,
      duration: 0.44,
      ease: 'power2.out',
      onComplete: () => {
        if (!flash.destroyed) {
          this.container.removeChild(flash);
          flash.destroy();
        }
      },
    });

    // Dual neon shockwave rings
    [0, 0.08].forEach((delay, idx) => {
      const wave = new Graphics();
      wave
        .circle(0, 0, 20)
        .stroke({
          color: idx === 0 ? 0xfef08a : isMegaBomb ? 0x38bdf8 : 0xf43f5e,
          width: isMegaBomb ? 9 : 6,
          alpha: 0.96,
        });
      wave.position.set(x, y);
      this.container.addChild(wave);

      gsap.to(wave.scale, {
        x: isMegaBomb ? 7.2 : 5.2,
        y: isMegaBomb ? 7.2 : 5.2,
        duration: 0.54,
        delay,
        ease: 'power3.out',
      });
      gsap.to(wave, {
        alpha: 0,
        duration: 0.54,
        delay,
        onComplete: () => {
          if (!wave.destroyed) {
            this.container.removeChild(wave);
            wave.destroy();
          }
        },
      });
    });

    // Volumetric translucent smoke puffs drifting upward
    const smokeCount = isMegaBomb ? 10 : 6;
    for (let i = 0; i < smokeCount; i++) {
      const sm = new Sprite(this.smokeTexture);
      sm.anchor.set(0.5);
      sm.tint = i % 2 === 0 ? 0xfde68a : 0xf472b6;
      sm.position.set(x + (Math.random() - 0.5) * 32, y + (Math.random() - 0.5) * 24);
      this.container.addChild(sm);
      this.particles.push({
        obj: sm,
        vx: (Math.random() - 0.5) * 90,
        vy: -(45 + Math.random() * 80),
        gravity: -25,
        vr: (Math.random() - 0.5) * 1.5,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
        baseScale: isMegaBomb ? 1.05 : 0.78,
        isSmoke: true,
      });
    }

    // Sparkling sugar & neon additive shards
    const sparkCount = isMegaBomb ? 48 : 30;
    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 160 + Math.random() * (isMegaBomb ? 410 : 290);
      const color = palette[i % palette.length];

      if (i % 2 === 0) {
        const glow = new Sprite(this.glowTexture);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = color;
        glow.position.set(x, y);
        this.container.addChild(glow);
        this.particles.push({
          obj: glow,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 95,
          gravity: 400,
          vr: 0,
          life: 0,
          maxLife: 0.58 + Math.random() * 0.35,
          baseScale: isMegaBomb ? 0.28 : 0.21,
        });
      } else {
        const star = new Graphics();
        star.star(0, 0, 5, 11, 4.5).fill({ color, alpha: 1 });
        star.position.set(x, y);
        this.container.addChild(star);
        this.particles.push({
          obj: star,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 100,
          gravity: 450,
          vr: (Math.random() - 0.5) * 16,
          life: 0,
          maxLife: 0.56 + Math.random() * 0.34,
          baseScale: isMegaBomb ? 1.15 : 0.92,
        });
      }
    }
  }

  /**
   * Launches a glowing multiplier orb with a continuous luminous light-trail & spark stream
   * from the bomb straight into the top multiplier counter.
   */
  public flyMultiplierBadge(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    value: number,
    speed = 1.0
  ): Promise<void> {
    return new Promise((resolve) => {
      if (this.destroyed) {
        resolve();
        return;
      }

      const isHuge = value >= 100;
      const badge = new Container();
      badge.position.set(fromX, fromY);

      const aura = new Sprite(this.glowTexture);
      aura.anchor.set(0.5);
      aura.blendMode = 'add';
      aura.tint = isHuge ? 0x38bdf8 : 0xfbbf24;
      aura.scale.set(isHuge ? 1.25 : 0.95);
      badge.addChild(aura);

      const pill = new Graphics();
      pill
        .circle(0, 0, isHuge ? 35 : 29)
        .fill({ color: isHuge ? 0xe11d48 : 0xf59e0b, alpha: 0.97 })
        .stroke({ color: 0xfef08a, width: 3.5 });
      badge.addChild(pill);

      const label = new Text({
        text: `${value}x`,
        style: {
          fontFamily: 'Fredoka, Arial Rounded MT Bold, system-ui, sans-serif',
          fontSize: value >= 1000 ? 20 : 24,
          fontWeight: '700',
          fill: '#ffffff',
          stroke: { color: '#450a0a', width: 4 },
        },
      });
      label.anchor.set(0.5);
      badge.addChild(label);

      badge.scale.set(0.45);
      this.container.addChild(badge);

      // Shed glowing light trail orbs along the trajectory
      const dropTrail = () => {
        if (this.destroyed || badge.destroyed) return;
        const orb = new Sprite(this.glowTexture);
        orb.anchor.set(0.5);
        orb.blendMode = 'add';
        orb.tint = isHuge ? 0xfef08a : 0xfb7185;
        orb.position.set(badge.x, badge.y);
        this.container.addChild(orb);
        this.particles.push({
          obj: orb,
          vx: (Math.random() - 0.5) * 45,
          vy: (Math.random() - 0.5) * 45,
          gravity: 30,
          vr: 0,
          life: 0,
          maxLife: 0.34,
          baseScale: isHuge ? 0.35 : 0.25,
        });
      };

      const tl = gsap.timeline({
        onComplete: () => {
          if (!badge.destroyed) {
            this.emitSymbolBurst(toX, toY, 0xfef08a, 14);
            this.container.removeChild(badge);
            badge.destroy({ children: true });
          }
          resolve();
        },
      });

      const popDur = 0.22 * speed;
      const flyDur = 0.54 * speed;
      const landDur = 0.2 * speed;
      tl.to(badge.scale, { x: 1.44, y: 1.44, duration: popDur, ease: 'back.out(2)' })
        .to(badge, {
          x: toX,
          y: toY,
          duration: flyDur,
          ease: 'power3.inOut',
          onUpdate: dropTrail,
        })
        .to(badge.scale, { x: 0.65, y: 0.65, duration: landDur, ease: 'power2.in' }, `-=${landDur}`);
    });
  }

  public spawnFloatingText(
    x: number,
    y: number,
    message: string,
    opts?: { color?: string; strokeColor?: string; fontSize?: number; duration?: number }
  ): void {
    if (this.destroyed) return;

    const txt = new Text({
      text: message,
      style: {
        fontFamily: 'Fredoka, Arial Rounded MT Bold, system-ui, sans-serif',
        fontSize: opts?.fontSize ?? 34,
        fontWeight: '700',
        fill: opts?.color ?? '#fef08a',
        stroke: { color: opts?.strokeColor ?? '#7c2d12', width: 6 },
        dropShadow: {
          color: '#000000',
          alpha: 0.65,
          blur: 8,
          distance: 3,
        },
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(x, y);
    txt.scale.set(0.35);
    this.container.addChild(txt);

    const dur = opts?.duration ?? 1.08;
    gsap
      .timeline({
        onComplete: () => {
          if (!txt.destroyed) {
            this.container.removeChild(txt);
            txt.destroy();
          }
        },
      })
      .to(txt.scale, { x: 1.15, y: 1.15, duration: 0.22, ease: 'back.out(2.2)' })
      .to(txt.scale, { x: 1, y: 1, duration: 0.14 })
      .to(txt, { y: y - 62, duration: dur, ease: 'power1.out' }, 0)
      .to(txt, { alpha: 0, duration: 0.35, ease: 'power2.in' }, dur - 0.35);
  }

  /**
   * Full-screen fountain of 3D-spinning metallic gold casino coins + additive golden sparkles
   * for Big Win / Mega Win / Sensational Win celebrations.
   */
  public startCelebrationShower(stageWidth: number, stageHeight: number): void {
    this.stopCelebrationShower();
    if (this.destroyed) return;

    const spawnCoins = () => {
      if (this.destroyed) return;
      for (let i = 0; i < 9; i++) {
        const coin = new Sprite(this.coinTexture);
        coin.anchor.set(0.5);
        const startX = stageWidth * (0.12 + Math.random() * 0.76);
        coin.position.set(startX, stageHeight + 24);
        this.container.addChild(coin);

        this.particles.push({
          obj: coin,
          vx: (stageWidth * 0.5 - startX) * 0.32 + (Math.random() - 0.5) * 380,
          vy: -(680 + Math.random() * 340),
          gravity: 860,
          vr: (Math.random() - 0.5) * 4.5,
          life: 0,
          maxLife: 1.85 + Math.random() * 0.65,
          baseScale: 0.44 + Math.random() * 0.34,
          spinSpeed: 8 + Math.random() * 10,
          spinPhase: Math.random() * Math.PI * 2,
        });
      }

      // Accompanying golden glints
      for (let j = 0; j < 4; j++) {
        const sp = new Sprite(this.glowTexture);
        sp.anchor.set(0.5);
        sp.blendMode = 'add';
        sp.tint = j % 2 === 0 ? 0xfef08a : 0xfb7185;
        sp.position.set(Math.random() * stageWidth, stageHeight * (0.2 + Math.random() * 0.6));
        this.container.addChild(sp);
        this.particles.push({
          obj: sp,
          vx: (Math.random() - 0.5) * 60,
          vy: -(40 + Math.random() * 60),
          gravity: 10,
          vr: 0,
          life: 0,
          maxLife: 0.65,
          baseScale: 0.32 + Math.random() * 0.25,
        });
      }
    };

    spawnCoins();
    this.celebrationInterval = window.setInterval(spawnCoins, 145);
  }

  public stopCelebrationShower(): void {
    if (this.celebrationInterval !== null) {
      window.clearInterval(this.celebrationInterval);
      this.celebrationInterval = null;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopCelebrationShower();
    this.ticker.remove(this.tickerFn);
    this.particles.forEach((p) => {
      if (!p.obj.destroyed) p.obj.destroy();
    });
    this.particles = [];
    this.ambientSparks = [];
    this.ambientContainer.destroy({ children: true });
    this.container.destroy({ children: true });
    this.glowTexture.destroy(true);
    this.smokeTexture.destroy(true);
    this.coinTexture.destroy(true);
  }
}
