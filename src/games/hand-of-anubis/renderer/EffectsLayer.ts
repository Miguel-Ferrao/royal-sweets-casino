import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { clamp01, easeOutCubic } from '../motion/motion';

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface Beam {
  gfx: Graphics;
  age: number;
  life: number;
}

interface Ring {
  gfx: Graphics;
  age: number;
  life: number;
  maxScale: number;
}

interface Popup {
  text: Text;
  startY: number;
  rise: number;
  age: number;
  life: number;
  scale: number;
}

/**
 * WebGL PixiJS VFX layer for Hand of Anubis:
 * - Crisp non-blocking energy beams (Soul Orbs, Anubis multipliers, Judgment Skulls)
 * - Obsidian/gemstone/frost/magma particle shatter bursts
 * - Shockwave rings (Green Orb activation, Crusher slam)
 * - Rising floating win/multiplier callouts
 */
export class EffectsLayer {
  public readonly container = new Container();

  private particles: Particle[] = [];
  private beams: Beam[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private destroyed = false;

  constructor() {
    this.container.label = 'effectsLayer';
  }

  /** Shatter burst of glowing sparks/shards at (x, y). */
  public emitBurst(
    x: number,
    y: number,
    color: number,
    count = 10,
    options: { speed?: number; gravity?: number; size?: number; life?: number } = {},
  ): void {
    if (this.destroyed) return;
    const speed = options.speed ?? 190;
    const gravity = options.gravity ?? 420;
    const size = options.size ?? 4.5;
    const life = options.life ?? 360;

    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const gfx = new Graphics();
      const r = size * (0.65 + Math.random() * 0.7);
      if (i % 3 === 0) {
        gfx.poly([0, -r * 1.4, r, 0, 0, r * 1.4, -r, 0]).fill({ color, alpha: 0.95 });
      } else {
        gfx.circle(0, 0, r).fill({ color, alpha: 0.9 });
      }
      gfx.position.set(x, y);
      gfx.blendMode = 'add';
      this.container.addChild(gfx);
      this.particles.push({
        gfx,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        gravity,
        age: 0,
        life: life * (0.75 + Math.random() * 0.45),
        startScale: 1.15,
        endScale: 0.12,
      });
    }
  }

  /** A flat trace to the upper rim only. No additive light, impact or sparks on locked counters. */
  public traceToLockedCounter(x: number, y: number, endX: number, rimY: number, duration: number): void {
    if (this.destroyed) return;
    const gfx = new Graphics();
    gfx.moveTo(x, y).lineTo(endX, rimY).stroke({ width: 2, color: 0xb79478, alpha: 0.7 });
    this.container.addChild(gfx);
    this.beams.push({ gfx, age: 0, life: Math.max(90, duration) });
  }

  /** Fast curved energy beam from (x1, y1) to (x2, y2). Never stalls the grid. */
  public shootBeam(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    durationMs = 210,
  ): void {
    if (this.destroyed) return;
    const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * 52;
    const my = (y1 + y2) * 0.5 - 24 + (Math.random() - 0.5) * 34;

    const gfx = new Graphics();
    gfx.moveTo(x1, y1).quadraticCurveTo(mx, my, x2, y2).stroke({
      width: 9,
      color,
      alpha: 0.38,
      cap: 'round',
    });
    gfx.moveTo(x1, y1).quadraticCurveTo(mx, my, x2, y2).stroke({
      width: 3.5,
      color: 0xffffff,
      alpha: 0.9,
      cap: 'round',
    });
    gfx.circle(x2, y2, 12).fill({ color, alpha: 0.55 });
    gfx.blendMode = 'add';
    this.container.addChild(gfx);
    this.beams.push({ gfx, age: 0, life: Math.max(90, durationMs) });
    this.emitBurst(x2, y2, color, 7, { speed: 150, gravity: 140, size: 3.8, life: 260 });
  }

  /** Expanding shockwave ring (Crusher slam, Green Orb unlock, Epic Skull). */
  public emitShockwave(x: number, y: number, color: number, radius = 64, life = 320): void {
    if (this.destroyed) return;
    const gfx = new Graphics();
    gfx.circle(0, 0, radius * 0.35).stroke({ width: 5, color, alpha: 0.92 });
    gfx.circle(0, 0, radius * 0.25).stroke({ width: 2, color: 0xffffff, alpha: 0.85 });
    gfx.position.set(x, y);
    gfx.blendMode = 'add';
    this.container.addChild(gfx);
    this.rings.push({ gfx, age: 0, life, maxScale: 3.1 });
  }

  /** Crisp rising callout text (e.g. "+12,50", "×4", "+3 FS"). */
  public showPopup(
    x: number,
    y: number,
    label: string,
    color = 0xffe484,
    fontSize = 24,
    life = 640,
    bounds?: { x: number; y: number; width: number; height: number },
  ): void {
    if (this.destroyed) return;
    const style = new TextStyle({
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize,
      fontWeight: '900',
      fill: color,
      stroke: { color: 0x05070c, width: Math.max(4, Math.round(fontSize * 0.22)) },
      dropShadow: { color: 0x000000, blur: 6, distance: 2, alpha: 0.8 },
    });
    const text = new Text({ text: label, style });
    text.anchor.set(0.5);
    let scale = 1;
    if (bounds) {
      // Keep the amount inside the board even on an outside column in portrait.
      scale = Math.min(1, bounds.width * 0.84 / Math.max(1, text.width));
      const dx = text.width * scale * 0.56;
      const dy = text.height * scale * 0.56;
      x = Math.max(bounds.x + dx, Math.min(x, bounds.x + bounds.width - dx));
      y = Math.max(bounds.y + dy + 8, Math.min(y, bounds.y + bounds.height - dy));
      text.scale.set(scale);
    }
    text.position.set(x, y);
    this.container.addChild(text);
    this.popups.push({ text, startY: y, rise: bounds ? 8 : 42, age: 0, life, scale });
  }

  public update(deltaMs: number): void {
    if (this.destroyed) return;
    const dt = deltaMs * 0.001;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += deltaMs;
      const t = clamp01(p.age / p.life);
      if (t >= 1) {
        p.gfx.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.gfx.x += p.vx * dt;
      p.gfx.y += p.vy * dt;
      p.gfx.alpha = 1 - t * t;
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.gfx.scale.set(sc);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += deltaMs;
      const t = clamp01(b.age / b.life);
      if (t >= 1) {
        b.gfx.destroy();
        this.beams.splice(i, 1);
        continue;
      }
      b.gfx.alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += deltaMs;
      const t = clamp01(r.age / r.life);
      if (t >= 1) {
        r.gfx.destroy();
        this.rings.splice(i, 1);
        continue;
      }
      const ease = easeOutCubic(t);
      r.gfx.scale.set(0.5 + ease * (r.maxScale - 0.5));
      r.gfx.alpha = (1 - t) * 0.9;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += deltaMs;
      const t = clamp01(pop.age / pop.life);
      if (t >= 1) {
        pop.text.destroy();
        this.popups.splice(i, 1);
        continue;
      }
      const ease = easeOutCubic(t);
      pop.text.y = pop.startY - ease * pop.rise;
      const popScale = t < 0.16 ? 0.65 + (t / 0.16) * 0.45 : t < 0.3 ? 1.1 - ((t - 0.16) / 0.14) * 0.1 : 1;
      pop.text.scale.set(popScale * pop.scale);
      pop.text.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    }
  }

  public clear(): void {
    for (const p of this.particles) p.gfx.destroy();
    for (const b of this.beams) b.gfx.destroy();
    for (const r of this.rings) r.gfx.destroy();
    for (const pop of this.popups) pop.text.destroy();
    this.particles = [];
    this.beams = [];
    this.rings = [];
    this.popups = [];
  }

  public destroy(): void {
    this.destroyed = true;
    this.clear();
    this.container.destroy({ children: true });
  }
}
