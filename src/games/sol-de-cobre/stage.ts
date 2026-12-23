import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { tiles } from './art';
import { EMPTY, lines, SCATTER, WILD, type Board } from './engine';
import type { CopperSound } from './sound';

const initial = [6, 4, 7, 2, 8, 1, 5, 0, 9, 3, 8, 2, 11, 4, 6, 0, 9, 3, 5, 1, 7, 3, 6, 0, 8];
const cx = (pos: number) => Math.floor(pos / 5) * 100 + 50;
const cy = (pos: number) => (pos % 5) * 100 + 50;
export function timings(b: Board, turbo: boolean) {
  let time = turbo ? 208 : 396,
    seen = 0;
  const stops = Array.from({ length: 5 }, (_, i) => {
    const tease = seen === 2;
    if (i) time += tease ? (turbo ? 240 : 503) : turbo ? 48 : 93;
    const seal = b.mode === 'base' && b.grid.slice(i * 5, i * 5 + 5).some((t) => t >= SCATTER);
    if (seal) seen++;
    return { time, tease, seal };
  });
  const burst = time + (turbo ? 120 : 215);
  const reveal = burst + (b.flares.length ? (turbo ? 340 : 570) : 0);
  return { stops, burst, reveal };
}
type Timing = ReturnType<typeof timings>;
async function load(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  // Rasterise each print once, including its embedded display face.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 240;
  canvas.getContext('2d')!.drawImage(img, 0, 0, 240, 240);
  return Texture.from(canvas, true);
}

export class CopperStage {
  private app = new Application();
  private textures: Texture[] = [];
  private symbols: Sprite[] = [];
  private trails: Sprite[] = [];
  private under = new Graphics();
  private ink = new Graphics();
  private loaded = false;
  private disposed = false;
  private timer = 0;
  private end?: () => void;
  private multipliers: Sprite[] = [];
  async init(host: HTMLElement) {
    const app = this.app;
    await app.init({
      width: 500,
      height: 500,
      resolution: 2,
      backgroundAlpha: 0,
      antialias: true,
      autoStart: false,
      preference: 'webgl',
      failIfMajorPerformanceCaveat: false,
    });
    this.loaded = true;
    if (this.disposed) {
      this.destroy();
      return;
    }
    const textures = await Promise.all(tiles.map(load));
    if (this.disposed) {
      textures.forEach((t) => t.destroy(true));
      return;
    }
    this.textures = textures;
    host.replaceChildren(app.canvas);
    const reels = new Container();
    app.stage.addChild(this.under, reels, this.ink);
    for (let i = 0; i < 35; i++) {
      const s = new Sprite(),
        trail = new Sprite();
      s.anchor.set(0.5);
      trail.anchor.set(0.5);
      trail.alpha = 0.21;
      this.symbols.push(s);
      this.trails.push(trail);
      reels.addChild(trail, s);
    }
    for (let i = 0; i < 2; i++) {
      const s = new Sprite();
      s.anchor.set(0.5);
      s.visible = false;
      this.multipliers.push(s);
      app.stage.addChild(s);
    }
    this.draw();
  }
  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.timer);
    this.end?.();
    for (const s of this.multipliers) if (s.texture !== Texture.EMPTY) s.texture.destroy(true);
    if (this.loaded) {
      this.loaded = false;
      this.app.destroy(true, { children: true });
    }
    this.textures.forEach((t) => t.destroy(true));
  }
  private draw(b?: Board, t = 0, plan?: Timing) {
    const grid = b?.grid ?? initial;
    const glow = this.under.clear(),
      ink = this.ink.clear();
    const elapsed = plan ? t - plan.reveal : 0;
    const hit =
      elapsed >= 0 && b?.hits.length ? b.hits[Math.floor(elapsed / 730) % b.hits.length] : null;
    const path = hit ? lines[hit.line].slice(0, hit.count) : [];
    const pulse = 1 + 0.05 * Math.sin(elapsed / 125);
    const flash = plan ? t - plan.burst : -1;
    const spread = flash < 0 ? 0 : Math.min(1, flash / 220);
    for (let c = 0; c < 5; c++) {
      const stop = plan?.stops[c];
      const time = stop ? t - stop.time : 1000;
      const rolling = time < 0;
      if (stop?.tease && rolling && t >= plan!.stops[c - 1].time) {
        glow.rect(c * 100, 0, 100, 500).fill({ color: 0xff9415, alpha: 0.24 });
        ink
          .rect(c * 100 + 2, 2, 96, 496)
          .stroke({ width: 4, color: 0xffdb65, alpha: 0.75 + 0.22 * Math.sin(t / 55) });
      }
      // One continuous strip, with a short spring after the last whole cell.
      const offset = rolling
        ? time * (stop?.tease ? 0.91 : 1.98)
        : time < 115
          ? 9 * Math.sin((time * Math.PI) / 115)
          : 0;
      const shift = Math.floor(offset / 100);
      for (let r = -1; r <= 5; r++) {
        const i = c * 7 + r + 1,
          s = this.symbols[i],
          trail = this.trails[i];
        const pos = c * 5 + r,
          x = cx(c * 5),
          y = r * 100 + 50;
        const fixed = r >= 0 && r < 5 && b?.kept.includes(pos);
        const k = r - shift;
        trail.visible = false;
        s.visible = (r >= 0 && r < 5) || rolling;
        if (!s.visible) continue;
        const wild = spread > 0.56 && b?.flares.some((f) => f.cells.includes(pos));
        const value =
          fixed || wild ? WILD : k >= 0 && k < 5 ? grid[c * 5 + k] : (k * 7 + c * 3 + 500) % 10;
        s.texture = this.textures[value];
        s.position.set(x, y + (fixed ? 0 : offset - shift * 100));
        const on = path.includes(pos);
        const sticky = b?.mode === 'moon' && value === WILD && (!rolling || fixed);
        const land = !rolling && time < 250 && value >= WILD && value !== EMPTY && !fixed;
        const size = on ? 101 * pulse : land ? 94 + 11 * Math.sin((Math.PI * time) / 250) : 94;
        s.width = size;
        s.height = size;
        s.alpha = hit && !on ? 0.49 : rolling && !fixed ? 0.76 : 1;
        if (rolling && !fixed) {
          trail.visible = true;
          trail.texture = s.texture;
          trail.position.set(x, s.y - 13);
          trail.width = size;
          trail.height = size + 12;
        }
        if (on || sticky || wild) {
          const color = sticky ? 0x69e5ff : 0xffb42b;
          glow
            .roundRect(x - 47, y - 47, 94, 94, 10)
            .fill({ color, alpha: 0.18 })
            .stroke({ width: on ? 3 : 1.5, color });
        }
      }
    }
    if (b?.mode === 'mine' && flash >= 0 && flash < 500) {
      const u = flash / 500;
      for (const [i, v] of b.grid.entries())
        if (v !== EMPTY) {
          const dest = v === WILD ? 130 : 260;
          const x = cx(i) + (dest - cx(i)) * u;
          const y = cy(i) + (500 - cy(i)) * u * u;
          ink.circle(x, y, 9 * (1 - u)).fill(v === WILD ? 0xffce4c : 0x7dffdb);
          ink
            .moveTo(x, y)
            .lineTo(x + (cx(i) - dest) * 0.08, y - 45 * u)
            .stroke({ color: 0xfff6b1, width: 3, alpha: 1 - u });
        }
    }
    if (hit) {
      for (const width of [9, 2]) {
        ink.moveTo(0, cy(path[0]));
        for (const p of path) ink.lineTo(cx(p), cy(p));
        ink
          .lineTo(path.length * 100, cy(path[path.length - 1]))
          .stroke({
            width,
            color: width === 2 ? 0xfffac2 : 0xff8b12,
            alpha: width === 2 ? 0.97 : 0.4,
          });
      }
    }
    if (b && spread > 0)
      b.flares.forEach(({ origin, cells }, i) => {
        const x = cx(origin),
          y = cy(origin);
        const mult = this.multipliers[i];
        mult.visible = true;
        mult.position.set(x, y);
        mult.scale.set(0.5 * Math.min(1, spread * 2) * (1 + Math.sin(spread * Math.PI) * 0.45));
        if (spread < 1)
          for (const p of cells) {
            ink
              .moveTo(x, y)
              .lineTo(x + (cx(p) - x) * spread, y + (cy(p) - y) * spread)
              .stroke({ color: 0xffe991, width: 18 * (1 - spread) });
          }
        if (flash < 620)
          for (let j = 0; j < 38; j++) {
            const a = j * 2.4,
              d = (0.09 + (j % 7) * 0.04) * flash;
            ink
              .circle(x + Math.cos(a) * d, y + Math.sin(a) * d + flash * flash * 0.00013, 3)
              .fill({ color: 0xffda6b, alpha: 1 - flash / 620 });
          }
      });
    this.app.render();
  }
  play(b: Board, turbo: boolean, sound: CopperSound, reveal: () => void) {
    cancelAnimationFrame(this.timer);
    const plan = timings(b, turbo);
    this.multipliers.forEach((s, i) => {
      s.visible = false;
      if (s.texture !== Texture.EMPTY) s.texture.destroy(true);
      s.texture = Texture.EMPTY;
      if (!b.flares[i]) return;
      const canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 110;
      const ctx = canvas.getContext('2d')!;
      ctx.font = 'bold 72px Georgia,serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff9ab';
      ctx.strokeStyle = '#491525';
      ctx.lineWidth = 16;
      const label = b.flares[i].factor + '×';
      ctx.strokeText(label, 100, 82);
      ctx.fillText(label, 100, 82);
      s.texture = Texture.from(canvas, true);
    });
    return new Promise<void>((done, fail) => {
      this.end = done;
      const start = performance.now();
      let prev = -1;
      const animate = (now: number) => {
        try {
          const t = Math.max(0, now - start);
          for (const [i, stop] of plan.stops.entries()) {
            if (prev < stop.time && t >= stop.time) {
              sound.stop(i);
              if (stop.seal) sound.bell(i + 3);
              if (plan.stops[i + 1]?.tease) sound.bell(12);
              if (
                b.mode === 'moon' &&
                b.grid.some((v, j) => Math.floor(j / 5) === i && v === WILD && !b.kept.includes(j))
              )
                sound.bell(9);
            }
          }
          if (prev < plan.burst && t >= plan.burst) {
            if (b.flares.length) sound.strike();
            if (b.mode === 'mine') sound.bell(3 * b.index);
          }
          this.draw(b, t, plan);
          if (prev < plan.reveal && t >= plan.reveal) {
            reveal();
            if (b.win) sound.bell(5);
          }
          prev = t;
          const hold = b.win ? (turbo ? 407 : 805) : b.mode === 'mine' ? 530 : 140;
          if (t >= plan.reveal + hold) {
            if (this.end) {
              this.end = undefined;
              done();
            }
            if (!b.win || t >= plan.reveal + Math.max(3000, b.hits.length * 730)) return;
          }
          this.timer = requestAnimationFrame(animate);
        } catch (e) {
          fail(e);
        }
      };
      this.timer = requestAnimationFrame(animate);
    });
  }
}
