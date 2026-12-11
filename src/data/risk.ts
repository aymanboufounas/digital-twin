import {
  level,
  machine,
  metrics,
  stations,
  type Key,
  type Part,
  type SensorId,
} from '../config/sensors';
import type { FailureWindow } from './simulation';
import { read, type Snapshot } from './telemetry';

export type RiskLevel = 'low' | 'medium' | 'high' | 'unknown';
export interface RiskDriver {
  station: SensorId;
  part: Part;
  metric: Key;
  value: number;
}
export interface RiskAssessment {
  level: RiskLevel;
  driver: RiskDriver | null;
  forecast: FailureWindow | null;
  forecastModel?: string;
}

const monitored = stations.flatMap(({ id, part, keys }) =>
  keys.flatMap((metric) => {
    const bounds = metrics[metric].bounds;
    return bounds ? [{ station: id, part, metric, bounds }] : [];
  }),
);
const ranks = { low: 0, medium: 1, high: 2 } as const;
const unknown: RiskAssessment = { level: 'unknown', driver: null, forecast: null };

export function assessRisk(
  snapshot: Snapshot,
  scope: { part?: Part; station?: SensorId } = {},
): RiskAssessment {
  let driver: RiskDriver | null = null;
  let worst: 'low' | 'medium' | 'high' = 'low';
  let worstMargin = -Infinity;
  let missing = false;
  for (const { station, part, metric, bounds } of monitored) {
    if ((scope.station && scope.station !== station) || (scope.part && scope.part !== part))
      continue;
    const value = read(snapshot, station, metric);
    const minimum = metrics[metric].unit === '°C' ? -273.15 : 0;
    if (value === undefined || !Number.isFinite(value) || value < minimum) {
      missing = true;
      continue;
    }
    const status = level(metric, value);
    const tier = status === 'Critical' ? 'high' : status === 'Warning' ? 'medium' : 'low';
    // Rank equal-tier signals by their distance above the warning limit, expressed
    // in warning-to-critical intervals so °C and mm/s can be compared.
    const margin = (value - bounds[1]) / (bounds[2] - bounds[1]);
    if (ranks[tier] > ranks[worst] || (tier === worst && margin > worstMargin)) {
      worst = tier;
      worstMargin = margin;
      driver = { station, part, metric, value };
    }
  }
  // A fresh alarm is reportable with partial coverage. Low requires all bounded
  // signals in the requested scope; ordinary pressure or RPM alone cannot establish it.
  if (!driver || (missing && worst === 'low')) return unknown;
  if (worst === 'high' && snapshot.source === 'live' && snapshot.link === 'Online') {
    const sample = snapshot.liveForecasts?.[driver.station];
    if (sample?.value?.metric === driver.metric && snapshot.now - sample.time <= machine.staleMs) {
      const { model, minSeconds, maxSeconds } = sample.value;
      const age = Math.max(0, Math.floor((snapshot.now - sample.time) / 1000));
      return {
        level: worst,
        driver,
        forecastModel: model,
        forecast: {
          minSeconds: Math.max(0, minSeconds - age),
          maxSeconds: Math.max(0, maxSeconds - age),
        },
      };
    }
  }
  const forecast =
    worst === 'high' &&
    snapshot.source === 'simulation' &&
    driver.station === 'P1' &&
    driver.metric === 'vibrationH'
      ? (snapshot.simulationForecast ?? null)
      : null;
  return { level: worst, driver, forecast };
}
