import { level, machine, type SensorId } from '../config/sensors';
import type { Values } from './telemetry';

export const scenarios = ['Nominal load', 'Progressive bearing wear', 'Rising vibration'] as const;
export type Scenario = (typeof scenarios)[number];
export interface FailureWindow {
  minSeconds: number;
  maxSeconds: number;
}

// The demonstrator's P1 end point is a vibration limit, in mm/s RMS.
const endPoint = 5.1;
const baseline = [1.24, 1.32, 1.17, 1.12];
const ripple = 0.045;
const p1WearAmplitude = 4.05;
const knee = 0.85;
const onsetSeconds = 7;
const rapidWearSeconds = 8 * 60;
const progressiveWearSeconds = 4 * 24 * 60 * 60;
const startSeconds = 2.1;

const approach = (start: number, end: number, dt: number, tau: number) =>
  end + (start - end) * Math.exp(-dt / tau);

// Integrate across the transition even when the browser delivers a long frame.
function risingWear(wear: number, dt: number, severeSeconds: number) {
  if (wear >= knee) return approach(wear, 1, dt, severeSeconds);
  const untilKnee = onsetSeconds * Math.log((1 - wear) / (1 - knee));
  if (dt <= untilKnee) return approach(wear, 1, dt, onsetSeconds);
  return approach(knee, 1, dt - untilKnee, severeSeconds);
}

export class Simulator {
  run = true;
  scenario: Scenario = 'Nominal load';
  private t = 0;
  private speed = 1;
  private heat = 1;
  private wear = 0;
  private p1Velocity = 0;
  private limitReached = false;
  private energy = 1248.6;
  private hours = 3812.4;

  private get severeSeconds() {
    return this.scenario === 'Progressive bearing wear' ? progressiveWearSeconds : rapidWearSeconds;
  }

  get failureWindow(): FailureWindow | null {
    const status = level('vibrationH', this.p1Velocity);
    if (
      !this.run ||
      this.scenario === 'Nominal load' ||
      (status !== 'Warning' && status !== 'Critical')
    )
      return null;
    if (this.limitReached) return { minSeconds: 0, maxSeconds: 0 };

    // Both bounding signals increase monotonically under a continued run command.
    // Their limiting values exceed the end point even at the bottom of the ripple.
    const crossing = (offset: number) => {
      const velocity = (seconds: number) =>
        approach(this.speed, 1, seconds, startSeconds) *
        (baseline[2] +
          offset +
          p1WearAmplitude * risingWear(this.wear, seconds, this.severeSeconds));
      if (velocity(0) >= endPoint) return 0;
      let lo = 0,
        hi = 32 * this.severeSeconds;
      while (hi - lo > 0.05) {
        const mid = (lo + hi) / 2;
        if (velocity(mid) >= endPoint) hi = mid;
        else lo = mid;
      }
      return offset > 0 ? lo : hi;
    };
    return { minSeconds: Math.floor(crossing(ripple)), maxSeconds: Math.ceil(crossing(-ripple)) };
  }

  step(dt: number, time: number) {
    this.t += dt;
    this.speed = approach(this.speed, this.run ? 1 : 0, dt, this.run ? startSeconds : 1.05);
    if (!this.run && this.speed < 0.006) this.speed = 0;
    if (this.scenario !== 'Nominal load') {
      if (this.run) this.wear = risingWear(this.wear, dt, this.severeSeconds);
    } else {
      this.limitReached = false;
      this.wear = approach(this.wear, 0, dt, onsetSeconds);
    }
    this.heat = approach(this.heat, this.run ? 1 : 0, dt, this.run ? 45 : 60);
    const t = this.t,
      f = this.speed;
    const wave = (phase: number) =>
      0.58 * Math.sin(t * 0.14 + phase) +
      0.29 * Math.sin(t * 0.39 + phase * 2) +
      0.13 * Math.sin(t * 0.77 + phase / 2);
    const rpm = f * (machine.nominalRPM + 4 * wave(0));
    const q = f * (150 + 2.5 * wave(0.7));
    const dp = f * f * (3.4 + 0.05 * wave(1.4));
    const hyd = (q * dp) / 36;
    const shaft = hyd / 0.76;
    const active = shaft / 0.922;
    const pf = 0.86 + 0.005 * wave(0.3);
    const v = 400 + 0.8 * wave(2);
    const i = (active * 1000) / (Math.sqrt(3) * v * pf);
    if (rpm > 1) this.hours += dt / 3600;
    this.energy += (active * dt) / 3600;
    const sensors: Values = {
      PT1: { suctionPressure: 0.8 + 0.012 * f * wave(1) },
      PT2: { dischargePressure: 0.8 + 0.012 * f * wave(1) + dp },
      FT1: { flowRate: q, fluidTemperature: 27 + 5.4 * this.heat + 0.15 * wave(1.2) },
      CT1: {
        current1: i * 1.006,
        current2: i * 0.992,
        current3: i * 1.002,
        activePower: active,
        powerFactor: pf,
        energy: this.energy,
      },
      VT1: { voltage12: v, voltage23: v - 1.1, voltage31: v + 1.1 },
      WT1: { windingTemperature: 26 + 42 * this.heat + 0.18 * f * wave(2.5) },
      RPM1: {
        rpm,
        frequency: f * 50,
        shaftTorque: rpm > 0 ? (shaft * 60000) / (rpm * 2 * Math.PI) : 0,
        hours: this.hours,
      },
      ST1: { sealTemperature: 26 + 16 * this.heat + 0.2 * f * wave(4), leakage: 0 },
    };
    (['M1', 'M2', 'P1', 'P2'] as SensorId[]).forEach((id, index) => {
      const h =
        f *
        (baseline[index] +
          ripple * wave(index) +
          this.wear * (index === 2 ? p1WearAmplitude : 0.12));
      if (id === 'P1') {
        this.p1Velocity = h;
        if (this.scenario !== 'Nominal load' && h >= endPoint) this.limitReached = true;
      }
      const temp =
        26 +
        ([48.5, 51.2, 46.3, 44.8][index] - 26) * this.heat +
        f * 0.23 * wave(index + 1) +
        (index === 2 ? 7 * this.wear * this.heat : 0);
      sensors[id] = {
        vibrationH: h,
        vibrationV: h * 0.76,
        vibrationA: h * 0.54,
        temperature: temp,
        accelerationRms: h * (1.85 + 0.04 * wave(index)),
        peakAcceleration: h * 0.34,
        envelope: h * 0.15,
        displacement: rpm ? (2 * Math.SQRT2 * h * 1000) / ((2 * Math.PI * rpm) / 60) : 0,
        dominantFrequency: rpm / 60,
      };
    });
    return {
      machineId: machine.id,
      source: 'simulation',
      timestamp: new Date(time).toISOString(),
      running: rpm > 1,
      sensors,
    };
  }
}
