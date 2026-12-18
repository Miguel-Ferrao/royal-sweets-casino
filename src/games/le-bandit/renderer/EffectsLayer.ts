import gsap from 'gsap';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';

interface SparkParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
  gravity: number;
}

interface CelebrationCoin {
  gfx: Graphics;
  vx: number;
  vy: number;
  spinSpeed: number;
  phase: number;
  gravity: number;
}

const RAINBOW_COLORS = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];

/**
 * WebGL VFX Layer for Le Bandit:
 * - Warm vintage gold/amber bursts on Super Cascades
 * - Vibrant multi-color Rainbow light beam activating Golden Squares
 * - Luminous emerald green Clover beams multiplying adjacent Coins & Pots of Gold
 * - Parabolic Coin suction flights into Pots of Gold with absorption bursts
 * - Anticipation golden spotlight on upcoming columns after 2 Polaroid FS Scatters
 * - Big / Mega / Epic / Max Win vintage coin fountain shower
 */
export class EffectsLayer {
  public readonly container: Container;
  private readonly anticipationLayer: Container;
  private readonly beamLayer: Container;
  private readonly particleLayer: Container;
  private readonly flightLayer: Container;
  private readonly coinLayer: Container;

  private particles: SparkParticle[] = [];
  private coins: CelebrationCoin[] = [];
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
    this.beamLayer = new Container();
    this.particleLayer = new Container();
    this.flightLayer = new Container();
    this.coinLayer = new Container();
    this.anticipationGfx = new Graphics();

    this.anticipationLayer.addChild(this.anticipationGfx);
    this.container.addChild(
      this.anticipationLayer,
      this.beamLayer,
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
   * Warm vintage gold & dust sparks when winning clusters or Super Cascade symbols pop.
   */
  public spawnCascadeBurst(x: number, y: number, accentHex: number, count = 12): void {
    const ring = new Graphics();
    ring.circle(0, 0, 12).stroke({ width: 3.2, color: 0xfef08a, alpha: 0.92 });
    ring.position.set(x, y);
    this.particleLayer.addChild(ring);
    gsap.to(ring.scale, { x: 2.9, y: 2.9, duration: 0.32, ease: 'power2.out' });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.32,
      onComplete: () => ring.destroy(),
    });

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const color = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf59e0b : accentHex;
      const r = 2.4 + Math.random() * 3.2;
      if (i % 2 === 0) {
        g.poly([0, -r * 1.6, r, 0, 0, r * 1.6, -r, 0]).fill({ color, alpha: 0.95 });
      } else {
        g.circle(0, 0, r).fill({ color, alpha: 0.9 });
      }
      g.position.set(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14);
      this.particleLayer.addChild(g);

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 90 + Math.random() * 195;
      this.particles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 55,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.28,
        rotSpeed: (Math.random() - 0.5) * 10,
        gravity: 320,
      });
    }
  }

  /**
   * Vibrant multi-color Rainbow Beam shooting from the Rainbow symbol to a Golden Square!
   */
  public fireRainbowBeam(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((resolve) => {
      const wrap = new Container();
      const g = new Graphics();
      wrap.addChild(g);
      this.beamLayer.addChild(wrap);

      const dx = toX - fromX;
      const dy = toY - fromY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const prog = { t: 0 };
      const dur = turbo ? 0.08 : 0.2;

      gsap.to(prog, {
        t: 1,
        duration: dur,
        ease: 'power2.out',
        onUpdate: () => {
          g.clear();
          const ex = fromX + dx * prog.t;
          const ey = fromY + dy * prog.t;
          for (let i = 0; i < RAINBOW_COLORS.length; i++) {
            const off = (i - 2.5) * 2.2;
            g.moveTo(fromX + nx * off, fromY + ny * off)
              .lineTo(ex + nx * off, ey + ny * off)
              .stroke({ width: 2.8, color: RAINBOW_COLORS[i], alpha: 0.92 });
          }
        },
        onComplete: () => {
          this.spawnCascadeBurst(toX, toY, 0xfacc15, 8);
          gsap.to(wrap, {
            alpha: 0,
            duration: turbo ? 0.08 : 0.22,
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
   * Radiant emerald green Clover multiplication beams fanning out to all adjacent targets!
   */
  public fireCloverBeams(
    fromX: number,
    fromY: number,
    targets: { x: number; y: number }[],
    multiplier: number,
    turbo: boolean
  ): Promise<void> {
    return new Promise((resolve) => {
      const wrap = new Container();
      const g = new Graphics();
      wrap.addChild(g);
      this.beamLayer.addChild(wrap);

      const prog = { t: 0 };
      const dur = turbo ? 0.12 : 0.28;

      gsap.to(prog, {
        t: 1,
        duration: dur,
        ease: 'power2.out',
        onUpdate: () => {
          g.clear();
          for (const tg of targets) {
            const ex = fromX + (tg.x - fromX) * prog.t;
            const ey = fromY + (tg.y - fromY) * prog.t;
            g.moveTo(fromX, fromY)
              .lineTo(ex, ey)
              .stroke({ width: 8, color: 0x22c55e, alpha: 0.45 });
            g.moveTo(fromX, fromY)
              .lineTo(ex, ey)
              .stroke({ width: 3.4, color: 0xbbf7d0, alpha: 0.98 });
          }
        },
        onComplete: () => {
          for (const tg of targets) {
            this.spawnCascadeBurst(tg.x, tg.y, 0x22c55e, 11);
            this.spawnMiniBadge(tg.x, tg.y - 18, `×${multiplier}`, 0x86efac);
          }
          gsap.to(wrap, {
            alpha: 0,
            delay: turbo ? 0.02 : 0.08,
            duration: turbo ? 0.1 : 0.22,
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
   * Flies glowing coin/value orbs from all source cells straight into an active Pot of Gold!
   * Supports optional launch & arrival hooks so the Pot counter visibly rolls up per coin.
   */
  public flyCoinsIntoPot(
    sources: { x: number; y: number; color: number }[],
    potX: number,
    potY: number,
    turbo: boolean,
    hooks?: {
      onCoinLaunch?: (index: number) => void;
      onCoinArrive?: (index: number) => void;
    }
  ): Promise<void> {
    if (sources.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      const dur = turbo ? 0.19 : 0.44;
      const perCoinStagger = turbo
        ? Math.min(0.014, 0.12 / Math.max(1, sources.length))
        : Math.min(0.055, 0.26 / Math.max(1, sources.length));
      let done = 0;

      sources.forEach((src, idx) => {
        const orb = new Graphics();
        orb.circle(0, 0, 12.5).fill({ color: src.color, alpha: 0.97 }).stroke({
          width: 2.6,
          color: 0xfef9c3,
        });
        orb.position.set(src.x, src.y);
        orb.visible = false;
        this.flightLayer.addChild(orb);

        const ctrlX = (src.x + potX) * 0.5 + (src.x < potX ? -32 : 32);
        const ctrlY = Math.min(src.y, potY) - 52;
        const prog = { t: 0 };

        gsap.to(prog, {
          t: 1,
          duration: dur,
          delay: idx * perCoinStagger,
          ease: 'power2.in',
          onStart: () => {
            orb.visible = true;
            hooks?.onCoinLaunch?.(idx);
          },
          onUpdate: () => {
            const t = prog.t;
            const inv = 1 - t;
            orb.x = inv * inv * src.x + 2 * inv * t * ctrlX + t * t * potX;
            orb.y = inv * inv * src.y + 2 * inv * t * ctrlY + t * t * potY;
            orb.scale.set(1.08 - t * 0.44);
          },
          onComplete: () => {
            orb.destroy();
            this.spawnCascadeBurst(potX, potY, 0xfacc15, 7);
            hooks?.onCoinArrive?.(idx);
            done += 1;
            if (done === sources.length) {
              this.triggerShake(4.8);
              resolve();
            }
          },
        });
      });
    });
  }

  private spawnMiniBadge(x: number, y: number, label: string, colorHex: number): void {
    const txt = new Text({
      text: label,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: colorHex,
        stroke: { color: 0x0d1b0f, width: 4.5 },
      }),
    });
    txt.anchor.set(0.5);
    txt.position.set(x, y);
    txt.scale.set(0.4);
    this.flightLayer.addChild(txt);

    gsap.to(txt.scale, { x: 1.15, y: 1.15, duration: 0.18, ease: 'back.out(2.2)' });
    gsap.to(txt, {
      y: y - 34,
      alpha: 0,
      delay: 0.25,
      duration: 0.32,
      onComplete: () => txt.destroy(),
    });
  }

  public spawnFloatingWin(
    x: number,
    y: number,
    targetValue: number,
    formatFn: (v: number) => string,
    labelPrefix = ''
  ): void {
    const wrap = new Container();
    wrap.position.set(x, y);

    const txt = new Text({
      text: `${labelPrefix}${formatFn(targetValue * 0.25)}`,
      style: new TextStyle({
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 34,
        fontWeight: '900',
        fill: 0xfef08a,
        stroke: { color: 0x261607, width: 6.5 },
        dropShadow: { color: 0x000000, blur: 10, distance: 3, alpha: 0.85 },
      }),
    });
    txt.anchor.set(0.5);
    wrap.addChild(txt);
    wrap.scale.set(0.35);
    this.flightLayer.addChild(wrap);

    const counter = { val: targetValue * 0.25 };
    gsap.to(counter, {
      val: targetValue,
      duration: 0.4,
      ease: 'power2.out',
      onUpdate: () => {
        txt.text = `${labelPrefix}${formatFn(counter.val)}`;
      },
      onComplete: () => {
        txt.text = `${labelPrefix}${formatFn(targetValue)}`;
      },
    });

    gsap.to(wrap.scale, { x: 1.12, y: 1.12, duration: 0.24, ease: 'back.out(2.2)' });
    gsap.to(wrap, { y: y - 56, duration: 1.0, ease: 'power2.out' });
    gsap.to(wrap, {
      alpha: 0,
      delay: 0.68,
      duration: 0.34,
      onComplete: () => wrap.destroy({ children: true }),
    });
  }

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
      .roundRect(x - 2, y - 2, w + 4, h + 4, 8)
      .fill({ color: 0xfacc15, alpha: 0.14 })
      .stroke({ width: 4, color: 0xfef08a, alpha: 0.96 });
    this.anticipationGfx
      .roundRect(x - 6, y - 6, w + 12, h + 12, 11)
      .stroke({ width: 3, color: 0xf59e0b, alpha: 0.65 });
  }

  public startCelebrationShower(): void {
    if (this.showerActive) return;
    this.showerActive = true;
    this.triggerShake(7.5);
    for (let i = 0; i < 32; i++) this.spawnVintageCoin('fountain');
    for (let i = 0; i < 22; i++) this.spawnVintageCoin('rain');
  }

  public stopCelebrationShower(): void {
    this.showerActive = false;
    for (const c of this.coins) c.gfx.destroy();
    this.coins = [];
  }

  private spawnVintageCoin(mode: 'fountain' | 'rain'): void {
    const g = new Graphics();
    const r = 11 + Math.random() * 6;
    const isGold = Math.random() < 0.68;
    const fillCol = isGold ? 0xfbbf24 : 0xd1d5db;
    const rimCol = isGold ? 0xfef3c7 : 0xf9fafb;
    const innerCol = isGold ? 0xb45309 : 0x6b7280;

    g.circle(0, 0, r).fill({ color: fillCol }).stroke({ width: 2.3, color: rimCol });
    g.circle(0, 0, r * 0.72).stroke({ width: 1.5, color: innerCol });

    if (mode === 'fountain') {
      g.position.set(
        this.stageW * 0.5 + (Math.random() - 0.5) * 180,
        this.stageH + 12
      );
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 540,
        vy: -(520 + Math.random() * 380),
        spinSpeed: 6 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
        gravity: 690,
      });
    } else {
      g.position.set(Math.random() * this.stageW, -25 - Math.random() * 160);
      this.coinLayer.addChild(g);
      this.coins.push({
        gfx: g,
        vx: (Math.random() - 0.5) * 100,
        vy: 210 + Math.random() * 240,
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
      this.anticipationPulse += dt * 12;
      this.anticipationGfx.alpha = 0.65 + 0.35 * Math.sin(this.anticipationPulse);
    }

    if (this.showerActive) {
      if (this.coins.length < 60 && Math.random() < 0.45) {
        this.spawnVintageCoin(Math.random() < 0.55 ? 'fountain' : 'rain');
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
