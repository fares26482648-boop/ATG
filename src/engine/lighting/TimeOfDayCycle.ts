import { clamp, lerp } from '../../utils/MathUtils';

export interface SolarState {
  hours: number;
  sunElevation: number; // -1..+1
  sunDirection: [number, number, number];
  nightFactor: number; // 0 = bright day, 1 = deep night
  sunsetFactor: number; // 0..1 peak at dawn/dusk
}

/** Manages smooth 24-hour solar progression and normalized lighting weights */
export class TimeOfDayCycle {
  public hours: number;
  public autoAdvance: boolean;
  public speedMultiplier: number; // 1.0 = ~1 full day per 4 minutes

  constructor(initialHour = 16.4, autoAdvance = true, speedMultiplier = 0.12) {
    this.hours = ((initialHour % 24) + 24) % 24;
    this.autoAdvance = autoAdvance;
    this.speedMultiplier = speedMultiplier;
  }

  setHour(hour: number): void {
    this.hours = ((hour % 24) + 24) % 24;
  }

  update(dt: number): SolarState {
    if (this.autoAdvance) {
      // Base rate: 0.1 hour per real second when multiplier = 1
      this.hours = (this.hours + dt * 0.12 * this.speedMultiplier) % 24;
    }
    return this.getSolarState();
  }

  getSolarState(): SolarState {
    // Sun rises at 6:00, peaks at 12:00, sets at 18:00
    const angle = ((this.hours - 6) / 12) * Math.PI;
    const elevation = Math.sin(angle);
    const azimuth = Math.cos(angle);
    const x = azimuth * 0.85;
    const y = elevation;
    const z = 0.52;
    const len = Math.hypot(x, y, z) || 1;

    const nightFactor = clamp(lerp(1, 0, (elevation + 0.16) / 0.34), 0, 1);
    const sunsetFactor = clamp(1 - Math.abs(elevation - 0.08) / 0.34, 0, 1);

    return {
      hours: this.hours,
      sunElevation: elevation,
      sunDirection: [x / len, y / len, z / len],
      nightFactor,
      sunsetFactor,
    };
  }
}
