import type { assessRisk } from '../data/risk';
import type { Source } from '../data/telemetry';

type Assessment = ReturnType<typeof assessRisk>;
export const riskLabel: Record<Assessment['level'], string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  unknown: 'Unknown',
};

const units = [
  { minimum: 172800, divisor: 86400, unit: 'd' },
  { minimum: 7200, divisor: 3600, unit: 'h' },
  { minimum: 120, divisor: 60, unit: 'min' },
];
export function forecastText(forecast: Assessment['forecast'], source: Source = 'simulation') {
  if (!forecast) return 'Unavailable';
  if (forecast.maxSeconds === 0)
    return source === 'live' ? 'Model window elapsed' : 'Threshold reached';
  const { divisor, unit } = units.find(({ minimum }) => forecast.maxSeconds >= minimum) ?? {
    divisor: 1,
    unit: 's',
  };
  const from = Math.floor(forecast.minSeconds / divisor);
  const to = Math.ceil(forecast.maxSeconds / divisor);
  return (from === to ? String(to) : from + '–' + to) + ' ' + unit;
}
