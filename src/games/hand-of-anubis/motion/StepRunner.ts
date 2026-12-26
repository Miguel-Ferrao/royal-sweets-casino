import { getMotionProfile, type MotionProfile, type PaceMode } from './motion';

export interface StepRunnerContext {
  readonly profile: MotionProfile;
  readonly skipped: boolean;
  readonly disposed: boolean;
  /** Interruptible wait that resolves early when skip is pressed or runner is disposed. */
  wait: (ms: number) => Promise<void>;
}

export type StepExecutor<TStep> = (step: TStep, ctx: StepRunnerContext) => Promise<void>;

/**
 * Responsive Hacksaw-style animation step runner.
 * - `requestSkip()` immediately accelerates the *current* spin (waking active waits cleanly)
 *   without ever leaking skip state into the next spin or locking controls.
 * - `setTurbo()` takes effect immediately between steps.
 * - `dispose()` cancels pending waits cleanly on component unmount.
 */
export class StepRunner {
  private turbo = false;
  private skipCurrentSpin = false;
  private disposed = false;
  private activeWakers = new Set<() => void>();

  constructor(initialTurbo = false) {
    this.turbo = initialTurbo;
  }

  public isTurbo(): boolean {
    return this.turbo;
  }

  public isSkipped(): boolean {
    return this.skipCurrentSpin;
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public setTurbo(enabled: boolean): void {
    this.turbo = enabled;
  }

  /** Resets per-spin skip state at the start of every new spin so skip never bleeds over. */
  public beginSpin(): void {
    this.skipCurrentSpin = false;
  }

  /** Accelerates the currently playing spin immediately and wakes any active sleep timer. */
  public requestSkip(): void {
    if (this.disposed || this.skipCurrentSpin) return;
    this.skipCurrentSpin = true;
    this.flushWakers();
  }

  public currentMode(): PaceMode {
    if (this.skipCurrentSpin) return 'skip';
    return this.turbo ? 'turbo' : 'normal';
  }

  public currentProfile(): MotionProfile {
    return getMotionProfile(this.currentMode());
  }

  /** Interruptible timer: resolves immediately on skip or dispose. */
  public wait(ms: number): Promise<void> {
    if (this.disposed || ms <= 0) return Promise.resolve();
    if (this.skipCurrentSpin) return Promise.resolve();

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.activeWakers.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.activeWakers.add(done);
    });
  }

  /** An alert owns its skip and starts counting only once it can be painted. */
  public present(duration: number, paint: (elapsed: number) => void): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.beginSpin();
    return new Promise(resolve => {
      let elapsed = 0;
      let previous: number | undefined;
      const resetClock = () => { previous = undefined; };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resetClock);
      const done = () => {
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resetClock);
        cancelAnimationFrame(frame);
        this.activeWakers.delete(done);
        resolve();
      };
      const tick = (now: number) => {
        if (previous !== undefined) elapsed += now - previous;
        previous = now;
        paint(elapsed);
        if (elapsed >= duration) done();
        else frame = requestAnimationFrame(tick);
      };
      let frame = requestAnimationFrame(tick);
      this.activeWakers.add(done);
    });
  }

  /** Keep the post-settle pause after any win presentation, including on blank spins. */
  public async runBonusSpin<TStep>(
    steps: readonly TStep[],
    execute: StepExecutor<TStep>,
    settled?: () => Promise<void>,
  ): Promise<boolean> {
    if (!await this.run(steps, execute, { bonus: true })) return false;
    if (settled) await settled();
    await this.wait(getMotionProfile(this.currentMode(), true).betweenSpins);
    return !this.disposed;
  }

  /** Executes a sequence of steps in order, stopping cleanly if disposed. */
  public async run<TStep>(
    steps: readonly TStep[],
    execute: StepExecutor<TStep>,
    options: { resetSkip?: boolean; bonus?: boolean } = {},
  ): Promise<boolean> {
    if (options.resetSkip !== false) {
      this.beginSpin();
    }
    const getProfile = () => getMotionProfile(this.currentMode(), options.bonus);
    const getSkipped = () => this.skipCurrentSpin;
    const getDisposed = () => this.disposed;
    const wait = (ms: number) => this.wait(ms);

    for (const step of steps) {
      if (this.disposed) return false;
      const ctx: StepRunnerContext = {
        get profile() {
          return getProfile();
        },
        get skipped() {
          return getSkipped();
        },
        get disposed() {
          return getDisposed();
        },
        wait,
      };
      await execute(step, ctx);
    }
    return !this.disposed;
  }

  public dispose(): void {
    this.disposed = true;
    this.flushWakers();
  }

  private flushWakers(): void {
    for (const wake of [...this.activeWakers]) {
      wake();
    }
    this.activeWakers.clear();
  }
}
