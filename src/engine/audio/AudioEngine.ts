import { clamp } from '../../utils/MathUtils';

/**
 * Procedural Web Audio Engine synthesizing realistic driving sounds with zero external MP3 dependencies:
 * - Multi-oscillator engine synth reacting to RPM & throttle
 * - Filtered white-noise tire friction / screech on drifts
 * - Aerodynamic wind rush scaled to speed
 * - Coastal ocean surf ambience
 * - Velocity-scaled collision impact thud
 * - Rhythmic turn-signal relay click & horn
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private oceanGain: GainNode | null = null;
  private unlocked = false;

  private masterVol = 0.72;
  private engineVol = 0.65;
  private ambientVol = 0.45;
  private muted = false;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVol;
      this.masterGain.connect(this.ctx.destination);

      // Engine harmonic pair through low-pass filter
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 380;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 62;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 124;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white noise buffer for wind, tire screech, and ocean waves
      const bufLen = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Tire screech (bandpass filtered noise)
      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1350;
      tireFilter.Q.value = 2.6;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      tireSrc.start();

      // Wind rush
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 620;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // Coastal ocean ambient waves (slow LFO modulating lowpass noise)
      const oceanSrc = this.ctx.createBufferSource();
      oceanSrc.buffer = noiseBuf;
      oceanSrc.loop = true;
      const oceanFilter = this.ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 320;
      this.oceanGain = this.ctx.createGain();
      this.oceanGain.gain.value = this.ambientVol * 0.08;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(oceanFilter.frequency);
      oceanSrc.connect(oceanFilter);
      oceanFilter.connect(this.oceanGain);
      this.oceanGain.connect(this.masterGain);
      oceanSrc.start();
      lfo.start();

      this.unlocked = true;
    } catch {
      // ignore audio init restrictions
    }
  }

  setVolumes(master: number, engine: number, ambient: number, muted: boolean): void {
    this.masterVol = clamp(master, 0, 1);
    this.engineVol = clamp(engine, 0, 1);
    this.ambientVol = clamp(ambient, 0, 1);
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, this.ctx.currentTime, 0.06);
    }
    if (this.oceanGain && this.ctx) {
      this.oceanGain.gain.setTargetAtTime(this.ambientVol * 0.09, this.ctx.currentTime, 0.1);
    }
  }

  update(rpm: number, speedMs: number, throttle: number, lateralSlip: number): void {
    if (!this.unlocked || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain || !this.tireGain || !this.windGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const baseFreq = clamp(42 + (rpm / 7500) * 145, 42, 220);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(240 + (rpm / 7500) * 900 + throttle * 450, now, 0.06);
    this.engineGain.gain.setTargetAtTime(
      (0.055 + throttle * 0.07 + (rpm / 7500) * 0.05) * this.engineVol,
      now,
      0.06,
    );

    // Tire screech during drift/hard turn
    const screech = lateralSlip > 0.24 ? clamp((lateralSlip - 0.24) * 0.22, 0, 0.16) : 0;
    this.tireGain.gain.setTargetAtTime(screech * this.engineVol, now, 0.05);

    // Wind noise grows smoothly with speed
    const wind = clamp(speedMs / 55, 0, 1) * 0.12 * this.ambientVol;
    this.windGain.gain.setTargetAtTime(wind, now, 0.08);
  }

  playCollision(intensity: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    gain.gain.setValueAtTime(clamp(intensity * 0.35, 0.06, 0.35), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /** Soft low-frequency hydraulic coilover thump when hitting speed bumps or landing from airtime */
  playSuspensionThump(intensity: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const clamped = clamp(intensity, 0.08, 1);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76 + clamped * 28, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.14);
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    gain.gain.setValueAtTime(clamped * 0.24 * this.engineVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playBlinkerClick(on: boolean): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 880 : 660, now);
    gain.gain.setValueAtTime(0.025, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  playHorn(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const freq of [392, 494]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  }

  dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
