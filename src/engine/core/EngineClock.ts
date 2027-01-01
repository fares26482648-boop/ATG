/** High-precision engine clock with clamped delta and fixed-timestep accumulator */
export class EngineClock {
  private lastTimeMs = 0;
  public elapsed = 0;
  public delta = 0;
  public accumulator = 0;
  private fixedStep: number;
  private maxSubsteps: number;

  constructor(fixedStep = 1 / 60, maxSubsteps = 4) {
    this.fixedStep = fixedStep;
    this.maxSubsteps = maxSubsteps;
  }

  reset(): void {
    this.lastTimeMs = performance.now();
    this.delta = 0;
    this.accumulator = 0;
  }

  tick(nowMs: number): number {
    if (this.lastTimeMs === 0) {
      this.lastTimeMs = nowMs;
      this.delta = 1 / 60;
      return this.delta;
    }
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    // Clamp to avoid spiral of death on tab switches
    this.delta = Math.max(0.0001, Math.min(rawDt, 0.05));
    this.elapsed += this.delta;
    this.accumulator += this.delta;
    return this.delta;
  }

  consumeFixedSteps(stepFn: (dt: number) => void): number {
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxSubsteps) {
      stepFn(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps++;
    }
    if (steps === this.maxSubsteps) {
      this.accumulator = 0;
    }
    return this.accumulator / this.fixedStep; // interpolation alpha [0, 1)
  }
}
