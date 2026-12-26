import { getMotionProfile, type MotionProfile, type PaceMode } from './motion';

export interface StepRunnerContext {
  readonly profile: MotionProfile;
  readonly skipped: boolean;
  readonly disposed: boolean;
  /** Interruptible wait that resolves early when skip is pressed or runner is disposed. */
  wait: (ms: number) => Promise<void>;
}

export type StepExecutor<TStep> = (step: TStep, ctx: StepRunnerContext) => Promise<void>;

export type SkipAction = 'none' | 'overlay' | 'spin';

/**
 * Responsive Hacksaw-style animation step runner.
 * - `requestSkip()` accelerates the current *base* spin (waking active waits cleanly)
 *   without ever leaking skip state into the next spin or locking controls.
 * - During bonus spins (`runBonusSpin` / `run(..., { bonus: true })`), `requestSkip()` is
 *   blocked so tapping/clicking the screen cannot turbo or skip bonus spins; speed during
 *   bonuses is governed exclusively by the UI Turbo toggle (`setTurbo`).
 * - Dedicated modal banners (`waitOverlay`) and win celebrations (`present`) can still be
 *   dismissed cleanly by tap/click/Space without propagating skip into the following spin.
 * - `dispose()` cancels pending waits cleanly on component unmount.
 */
export class StepRunner {
  private turbo = false;
  private skipCurrentSpin = false;
  private disposed = false;
  private bonusDepth = 0;
  private overlayDepth = 0;
  private activeWakers = new Set<() => void>();
  private overlayWakers = new Set<() => void>();

  constructor(initialTurbo = false) {
    this.turbo = initialTurbo;
  }

  public isTurbo(): boolean {
    return this.turbo;
  }

  public isSkipped(): boolean {
    return this.skipCurrentSpin;
  }

  public isInBonus(): boolean {
    return this.bonusDepth > 0;
  }

  public isOverlayActive(): boolean {
    return this.overlayDepth > 0;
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

  /**
   * Handles a tap/click/Space skip request:
   * - If an entry/exit banner or win alert overlay is currently open, dismisses ONLY that
   *   overlay without enabling skip for the surrounding or next spin (`'overlay'`).
   * - During Underworld/Judgment bonus spins (and their inter-spin pause), acts as a strict
   *   no-op (`'none'`) so screen taps never turbo or skip bonus spins.
   * - Otherwise accelerates the active base spin (`'spin'`).
   */
  public requestSkip(): SkipAction {
    if (this.disposed) return 'none';
    if (this.overlayDepth > 0) {
      this.flushOverlayWakers();
      return 'overlay';
    }
    if (this.bonusDepth > 0) return 'none';
    if (this.skipCurrentSpin) return 'none';
    this.skipCurrentSpin = true;
    this.flushWakers();
    return 'spin';
  }

  public currentMode(): PaceMode {
    if (this.bonusDepth === 0 && this.skipCurrentSpin) return 'skip';
    return this.turbo ? 'turbo' : 'normal';
  }

  public currentProfile(): MotionProfile {
    return getMotionProfile(this.currentMode(), this.bonusDepth > 0);
  }

  /** Interruptible timer: resolves immediately on skip (base game) or dispose. */
  public wait(ms: number): Promise<void> {
    if (this.disposed || ms <= 0) return Promise.resolve();
    if (this.bonusDepth === 0 && this.skipCurrentSpin) return Promise.resolve();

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

  /**
   * Timed wait for a dedicated bonus entry/exit banner. Can be dismissed by click/tap/Space
   * without setting `skipCurrentSpin` or accelerating the bonus spin that follows.
   */
  public waitOverlay(ms: number): Promise<void> {
    if (this.disposed || ms <= 0) return Promise.resolve();
    this.beginSpin();
    this.overlayDepth++;
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.overlayWakers.delete(done);
        this.overlayDepth = Math.max(0, this.overlayDepth - 1);
        this.skipCurrentSpin = false;
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.overlayWakers.add(done);
    });
  }

  /** An alert owns its dismissal and starts counting only once it can be painted. */
  public present(duration: number, paint: (elapsed: number) => void): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.beginSpin();
    this.overlayDepth++;
    return new Promise((resolve) => {
      let settled = false;
      let elapsed = 0;
      let previous: number | undefined;
      const resetClock = () => { previous = undefined; };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resetClock);
      const done = () => {
        if (settled) return;
        settled = true;
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resetClock);
        cancelAnimationFrame(frame);
        this.overlayWakers.delete(done);
        this.overlayDepth = Math.max(0, this.overlayDepth - 1);
        this.skipCurrentSpin = false;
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
      this.overlayWakers.add(done);
    });
  }

  /** Keep the post-settle pause after any win presentation, including on blank spins. */
  public async runBonusSpin<TStep>(
    steps: readonly TStep[],
    execute: StepExecutor<TStep>,
    settled?: () => Promise<void>,
  ): Promise<boolean> {
    this.bonusDepth++;
    this.skipCurrentSpin = false;
    try {
      if (!await this.run(steps, execute, { bonus: true })) return false;
      if (settled) await settled();
      if (this.disposed) return false;
      this.skipCurrentSpin = false;
      await this.wait(getMotionProfile(this.currentMode(), true).betweenSpins);
      return !this.disposed;
    } finally {
      this.bonusDepth = Math.max(0, this.bonusDepth - 1);
    }
  }

  /** Executes a sequence of steps in order, stopping cleanly if disposed. */
  public async run<TStep>(
    steps: readonly TStep[],
    execute: StepExecutor<TStep>,
    options: { resetSkip?: boolean; bonus?: boolean } = {},
  ): Promise<boolean> {
    const isBonus = options.bonus === true;
    if (isBonus) this.bonusDepth++;
    try {
      if (options.resetSkip !== false || isBonus) {
        this.beginSpin();
      }
      const getProfile = () => getMotionProfile(this.currentMode(), isBonus || this.bonusDepth > 0);
      const getSkipped = () => this.bonusDepth === 0 && this.skipCurrentSpin;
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
    } finally {
      if (isBonus) this.bonusDepth = Math.max(0, this.bonusDepth - 1);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.flushWakers();
    this.flushOverlayWakers();
  }

  private flushWakers(): void {
    for (const wake of [...this.activeWakers]) {
      wake();
    }
    this.activeWakers.clear();
  }

  private flushOverlayWakers(): void {
    for (const wake of [...this.overlayWakers]) {
      wake();
    }
    this.overlayWakers.clear();
  }
}
