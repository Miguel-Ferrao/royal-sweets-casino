import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import { artwork } from './art';
import { RUNE, WILD, FORGE, type Step, type Grid, type Board } from './engine';
import { Sound } from './sound';

const width = 150;
const top = 216;
const strip = 120;
const clamp = (n: number) => Math.max(0, Math.min(n, 1));
const idle: Grid = [
  [6, 3, 9, 1],
  [2, 7, 0],
  [0, 8, 4, 6],
  [5, 9, 1],
  [3, 6, 0, 7],
  [8, 2, 5],
  [1, 10, 4, 7],
];
type Tile = { box: Container; image: Sprite; light: Graphics; id: number; size: number };
type Art = Awaited<ReturnType<typeof artwork>>;

function clear(container: Container) {
  for (const child of container.removeChildren()) child.destroy({ children: true });
}

function label(parent: Container, text: string, x: number, y: number, size: number, fill: number) {
  const t = new Text({
    text,
    style: {
      fontFamily: 'Georgia, serif',
      fontWeight: '900',
      fontSize: size,
      fill,
      stroke: { color: 0x071022, width: 4 },
      letterSpacing: 1.5,
    },
    resolution: 2,
  });
  t.anchor.set(0.5);
  t.position.set(x, y);
  parent.addChild(t);
  return t;
}

export class Stage {
  private app = new Application();
  private world = new Container();
  private frames = new Container();
  private reels = new Container();
  private fx = new Graphics();
  private art!: Art;
  private sky?: Sprite;
  private height = 540;
  private cells = new Map<number, Tile>();
  private current = idle;
  private observer?: ResizeObserver;
  private counter!: Text;
  private meter!: Text;
  private title!: Text;
  private ready = false;
  private rolling = false;
  private stopped = new AbortController();
  sound = new Sound();
  get signal() {
    return this.stopped.signal;
  }

  async init(host: HTMLElement) {
    await this.app.init({
      width: 1,
      height: 1,
      autoStart: false,
      background: 0x08192e,
      preference: 'webgl',
      resolution: Math.min(devicePixelRatio || 1, 2),
      autoDensity: true,
      antialias: true,
    });
    if (this.signal.aborted) {
      this.app.destroy(true);
      return;
    }
    this.ready = true;
    const art = await artwork();
    if (this.signal.aborted) {
      art.dispose();
      return;
    }
    this.art = art;
    if (art.background) this.sky = this.app.stage.addChild(new Sprite(art.background));
    this.app.stage.addChild(this.world);
    this.world.addChild(this.frames, this.reels, this.fx);
    host.replaceChildren(this.app.canvas);
    const resize = () => {
      const w = host.clientWidth,
        h = host.clientHeight;
      if (!w || !h || this.signal.aborted) return;
      this.app.renderer.resize(w, h);
      if (this.sky) {
        this.sky.anchor.set(0.5);
        this.sky.position.set(w / 2, h / 2);
        this.sky.scale.set(Math.max(w / this.sky.texture.width, h / this.sky.texture.height));
      }
      const height = Math.min(1010, Math.max(525, (h / w) * 970 - 260));
      if (!this.rolling && (!this.meter || this.height !== height)) {
        this.height = height;
        this.cabinet();
        this.fill(this.current);
      }
      const scale = Math.min(w / 974, h / (this.height + 286));
      this.world.scale.set(scale);
      this.world.position.set(w / 2 - 450 * scale, (h - (this.height + top) * scale) / 2);
      this.app.render();
    };
    this.resize = resize;
    this.observer = new ResizeObserver(resize);
    this.observer.observe(host);
    resize();
  }
  private resize = () => {};
  dispose() {
    this.stopped.abort();
    this.observer?.disconnect();
    this.sound.dispose();
    if (this.ready) this.app.destroy(true, { children: true });
    this.art?.dispose();
  }
  // One clock for both motion and reading pauses. Aborting rejects the active
  // frame immediately, including when the browser suspends requestAnimationFrame.
  animate(ms: number, draw?: (t: number) => void) {
    this.signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
      const start = performance.now();
      let frame = 0;
      const abort = () => {
        cancelAnimationFrame(frame);
        reject(this.signal.reason);
      };
      const tick = (now: number) => {
        const t = clamp((now - start) / ms);
        try {
          draw?.(t);
          if (draw) this.app.render();
          if (t < 1) {
            frame = requestAnimationFrame(tick);
            return;
          }
          resolve();
        } catch (error) {
          reject(error);
        }
        this.signal.removeEventListener('abort', abort);
      };
      this.signal.addEventListener('abort', abort, { once: true });
      frame = requestAnimationFrame(tick);
    });
  }

  private cabinet() {
    const oldCount = this.counter?.text,
      oldMeter = this.meter?.text,
      oldTitle = this.title?.text;
    clear(this.frames);
    clear(this.reels);
    const g = this.frames.addChild(new Graphics());
    const bottom = this.height + top;
    for (const [inset, color] of [
      [27, 0x081325],
      [24, 0x967043],
      [21, 0x4a2016],
      [16, 0x683721],
      [12, 0x211e26],
      [8, 0xc19958],
      [5, 0x332118],
    ]) {
      g.roundRect(-inset, 82 - inset, 900 + inset * 2, bottom - 82 + inset * 2, 14).fill(color);
    }
    g.rect(-2, 78, 904, bottom - 76).fill(0x061323);
    for (let x = 0; x <= 900; x += width) {
      g.moveTo(x, top).lineTo(x, bottom).stroke({ width: 3, color: 0xbd935a });
      for (const y of [67, bottom + 16]) {
        g.poly([x - 10, y, x, y - 9, x + 10, y, x, y + 9])
          .fill(0x3d2519)
          .stroke({ color: 0xf6cf7b, width: 2 });
        g.circle(x, y, 3).fill(0x8affeb);
      }
    }
    for (const x of [-16, 916])
      for (let y = 108; y < bottom - 20; y += 57) {
        g.moveTo(x - 5, y)
          .lineTo(x + 5, y + 10)
          .lineTo(x - 5, y + 21)
          .lineTo(x - 5, y - 4)
          .moveTo(x - 5, y + 21)
          .lineTo(x + 5, y + 32)
          .stroke({ color: 0xfaaf57, width: 2 });
      }
    g.roundRect(144, 87, 612, strip + 10, 7)
      .fill(0x1f171b)
      .stroke({ width: 3, color: 0xe6b767 });
    g.moveTo(-3, top - 5)
      .lineTo(903, top - 5)
      .stroke({ color: 0xe9bc74, width: 4 });
    g.roundRect(116, -13, 668, 80, 26).fill(0x101d30).stroke({ color: 0xe5bb71, width: 5 });
    g.roundRect(123, -6, 654, 66, 21).stroke({ color: 0x536270, width: 2 });
    this.title = label(this.frames, oldTitle || 'FORJA DA AURORA', 450, 28, 47, 0xffdc88);
    label(this.frames, '✦', 170, 27, 42, 0x71ffda);
    label(this.frames, '✦', 730, 27, 42, 0x71ffda);
    label(this.frames, 'VIAS', 825, 116, 22, 0x9fdcde);
    this.counter = label(this.frames, oldCount || '4.800', 825, 161, 32, 0xffde8b);
    label(this.frames, 'FORJA', 72, 116, 21, 0x9fdcde);
    this.meter = label(this.frames, oldMeter || '1×', 72, 162, 40, 0x7fffd4);
    for (let c = 0; c < 7; c++) {
      const lane = this.reels.addChild(new Container());
      lane.position.set(c === 6 ? width : c * width, c === 6 ? 92 : top);
      const mask = this.frames.addChild(
        new Graphics()
          .rect(lane.x, lane.y, c === 6 ? width * 4 : width, c === 6 ? strip : this.height)
          .fill(0xffffff)
      );
      lane.mask = mask;
    }
  }
  private tile(c: number, r: number, s: number, count: number) {
    const h = c === 6 ? strip : this.height / count;
    const box = this.reels.children[c].addChild(new Container());
    box.position.set(c === 6 ? r * width : 0, c === 6 ? 0 : r * h);
    const face = box.addChild(new Graphics());
    face
      .roundRect(3, 2, width - 6, h - 4, 7)
      .fill((r + c) % 2 ? 0x10263c : 0x112d45)
      .stroke({ width: 2, color: s >= WILD ? 0xffd679 : 0x365369 });
    face.roundRect(6, 5, width - 12, h - 10, 5).stroke({ width: 2, color: 0x081525 });
    face
      .moveTo(12, 8)
      .lineTo(width - 12, 8)
      .stroke({ width: 1.5, color: 0x52728a });
    const light = box.addChild(
      new Graphics()
        .roundRect(3, 2, width - 6, h - 4, 7)
        .fill({ color: 0xee9636, alpha: 0.48 })
        .stroke({ color: 0xffed8d, width: 5 })
    );
    light.alpha = 0;
    const image = box.addChild(new Sprite(this.art.icons[s]));
    image.anchor.set(0.5);
    image.position.set(width / 2, h / 2);
    const size = Math.min(width - 14, h - 10) / 320;
    image.scale.set(size);
    return { box, image, light, id: c * 10 + r, size };
  }
  private fill(grid: Grid) {
    this.cells.clear();
    this.current = grid;
    grid.forEach((col, c) => {
      clear(this.reels.children[c]);
      col.forEach((s, r) => this.cells.set(c * 10 + r, this.tile(c, r, s, col.length)));
    });
  }
  private point(id: number) {
    const { box, image } = this.cells.get(id)!;
    return [box.parent!.x + box.x + image.x, box.parent!.y + box.y + image.y];
  }
  private sparks(id: number, t: number) {
    const [x, y] = this.point(id);
    for (let i = 0; i < 12; i++) {
      const d = t * (66 + 23 * (i % 4));
      this.fx
        .circle(x + d * Math.cos(i * 2.4), y + d * Math.sin(i * 2.4) + 50 * t * t, 5 * (1 - t))
        .fill(i % 2 ? 0xffdc6c : 0x9cfff6);
    }
  }
  private async land(board: Board, fast: boolean) {
    const grid = board.steps[0].grid;
    let runes = 0,
      delay = fast ? 210 : 470;
    const times = grid.slice(0, 6).map((col) => {
      delay += runes >= 3 ? (fast ? 210 : 590) : fast ? 55 : 130;
      runes += col.filter((s) => s >= RUNE).length;
      return delay;
    });
    times.push(times[5]);
    const moves: ((elapsed: number) => void)[] = [];
    grid.forEach((col, c) => {
      const lane = this.reels.children[c];
      const old = [...lane.children];
      const distance = c === 6 ? 4 * width : this.height;
      const sign = c === 6 ? -1 : 1;
      const incoming = col.map((s, r) => this.tile(c, r, s, col.length));
      const filler = [0, 1, 2, 3].map((r) => this.tile(c, r, (c * 3 + r * 7) % 10, 4));
      const axis = c === 6 ? 'x' : 'y';
      for (const [tiles, index] of [
        [old, 0],
        [filler.map((i) => i.box), 1],
        [incoming.map((i) => i.box), 2],
      ] as const) {
        for (const box of tiles) {
          const initial = box[axis];
          moves.push((elapsed) => {
            const t = clamp(elapsed / times[c]);
            const offset =
              t < 0.84 ? (t * 2) / 0.84 : 2 + 0.018 * Math.sin(((t - 0.84) * Math.PI) / 0.16);
            box[axis] = initial + sign * (offset - index) * distance;
          });
        }
      }
    });
    let stopped = 0,
      seen = 0;
    this.counter.text = '…';
    await this.animate(delay, (t) => {
      const elapsed = delay * t;
      for (const move of moves) move(elapsed);
      while (stopped < 6 && elapsed >= times[stopped]) {
        this.sound.play('stop');
        for (const s of grid[stopped])
          if (s >= RUNE) {
            this.sound.play('rune', seen++);
            if (seen === 3 && stopped < 5) this.sound.play('tease');
          }
        stopped++;
      }
      this.fx.clear();
      if (seen >= 3 && stopped < 6) {
        const x = stopped * width;
        this.fx
          .roundRect(x, top, width, this.height, 6)
          .stroke({ color: 0x7effff, width: 9, alpha: 0.65 + 0.35 * Math.sin(elapsed * 0.025) });
      }
    });
    this.fill(grid);
    this.counter.text = board.ways.toLocaleString('de-DE');
    this.app.render();
  }
  private async tumble(before: Step, step: Step, fast: boolean) {
    this.fill(step.grid);
    const moves: ((t: number) => void)[] = [];
    step.grid.forEach((col, c) => {
      const survivors = col.map((_, r) => r).filter((r) => !before.removed.includes(c * 10 + r));
      const missing = col.length - survivors.length;
      col.forEach((_, r) => {
        const { box } = this.cells.get(c * 10 + r)!;
        const axis = c === 6 ? 'x' : 'y';
        const target = box[axis];
        const start =
          c === 6
            ? (survivors[r] ?? r + missing) * width
            : ((survivors[r - missing] ?? r - missing) * this.height) / col.length;
        moves.push((t) => {
          box[axis] = start + (target - start) * t * t;
        });
      });
    });
    await this.animate(fast ? 175 : 365, (t) => moves.forEach((move) => move(t)));
    this.sound.play('stop');
  }
  private async lightning({ grid, forged }: Step, fast: boolean) {
    const [x, y] = this.point(60 + grid[6].indexOf(FORGE));
    this.sound.play('strike');
    await this.animate(fast ? 420 : 840, (t) => {
      this.fx.clear();
      if (t < 0.25)
        this.fx.rect(0, 80, 900, this.height + 140).fill({ color: 0xc4ffff, alpha: 0.55 - 2 * t });
      forged.forEach((id, i) => {
        const p = clamp((t - 0.08 * i) * 1.5);
        if (!p) return;
        const [a, b] = this.point(id);
        const tile = this.cells.get(id)!;
        if (p > 0.27) tile.image.texture = this.art.icons[WILD];
        if (p < 0.8) {
          const points = [x, y];
          for (let j = 1; j < 12; j++)
            points.push(
              x + ((a - x) * j) / 12 + 18 * Math.sin(j * 31 + i + t * 72),
              y + ((b - y) * j) / 12
            );
          points.push(a, b);
          for (const w of [15, 5])
            this.fx
              .poly(points, false)
              .stroke({ color: w === 5 ? 0xffffff : 0x43ccff, width: w, alpha: w === 5 ? 1 : 0.6 });
        }
        this.sparks(id, p);
      });
    });
    this.fx.clear();
    this.current = grid.map((col, c) =>
      col.map((s, r) => (forged.includes(c * 10 + r) ? WILD : s))
    );
  }
  async play(
    board: Board,
    fast: boolean,
    index: number,
    award: number,
    update: (step: Step) => void
  ) {
    this.rolling = true;
    try {
      this.title.text = index ? 'RODADA ' + index + ' / ' + award : 'FORJA DA AURORA';
      this.meter.text = board.steps[0].factor + '×';
      await this.land(board, fast);
      await this.animate(fast ? 100 : 200);
      for (const [i, step] of board.steps.entries()) {
        if (i > 0) await this.tumble(board.steps[i - 1], step, fast);
        if (step.forged.length) await this.lightning(step, fast);
        if (!step.win) break;
        this.sound.play('cascade', step.factor + i);
        update(step);
        await this.animate(fast ? 315 : 650, (t) => {
          this.fx.clear();
          for (const id of step.removed) {
            const tile = this.cells.get(id)!;
            tile.light.alpha = Math.sin(t * Math.PI);
            const burst = clamp((t - 0.55) / 0.45);
            tile.image.scale.set(tile.size * (1 + 0.09 * Math.sin(t * Math.PI)) * (1 - burst));
            if (burst) this.sparks(id, burst);
          }
        });
        this.fx.clear();
        if (index) this.meter.text = step.factor + 1 + '×';
      }
      if (board.award) {
        this.sound.play('bonus');
        await this.animate(fast ? 520 : 1020, (t) => {
          for (const tile of this.cells.values()) {
            if (this.art.icons.indexOf(tile.image.texture) >= RUNE)
              tile.light.alpha = Math.sin(t * Math.PI * 3) ** 2;
          }
        });
      }
      if (index && board.award) {
        this.title.text = 'RODADA ' + index + ' / ' + (award + board.award);
        this.app.render();
      }
      await this.animate(fast ? 280 : 600);
    } finally {
      this.rolling = false;
      this.resize();
    }
  }
  async transition(fast: boolean) {
    this.sound.play('strike');
    await this.animate(fast ? 330 : 650, (t) => {
      this.fx.clear();
      if (t > 0.22 && this.sky) this.sky.tint = 0x805def;
      const flash = Math.sin(Math.PI * Math.sqrt(t)) ** 4;
      this.fx.rect(-3000, -3000, 7000, 7000).fill({ color: 0xd9faff, alpha: flash * 0.71 });
      for (const x of [0, 900]) {
        const points = [x, -200];
        for (let y = -100; y < this.height + 400; y += 48) {
          points.push(x + 60 * Math.sin(t * 37 + y * 3), y);
        }
        this.fx.poly(points, false).stroke({ color: 0xffffff, width: 9, alpha: flash });
      }
    });
    this.fx.clear();
  }
  reset() {
    if (this.sky) this.sky.tint = 0xffffff;
    this.title.text = 'FORJA DA AURORA';
    this.meter.text = '1×';
    this.app.render();
  }
}
