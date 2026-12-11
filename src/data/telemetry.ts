import {
  byId,
  level,
  machine,
  metrics,
  stations,
  type Key,
  type SensorId,
  type Status,
} from '../config/sensors';

import type { FailureWindow } from './simulation';

export type Source = 'simulation' | 'live';
export interface Sample {
  value: number | null;
  time: number;
}
export type Readings = Partial<Record<SensorId, Partial<Record<Key, Sample>>>>;
export type Values = Partial<
  Record<
    SensorId,
    Partial<Record<Key, number | null>> & {
      timestamp?: string;
      failureForecast?: PlantForecast | null;
    }
  >
>;
export type Link = 'Simulated' | 'Connecting' | 'Online' | 'Disconnected';
export interface PlantForecast extends FailureWindow {
  metric: Key;
  model: string;
}
interface ForecastSample {
  time: number;
  value: PlantForecast | null;
}
export interface ProductionPlan {
  name: string;
  unit: string;
  ratedOutputPerHour: number;
  repairMinutes: number;
  periods: { start: number; end: number; rate: number }[];
}
interface PlanPublication {
  time: number;
  receivedAt: number;
  validUntil: number;
  value: ProductionPlan | null;
}
export interface Snapshot {
  source: Source;
  link: Link;
  now: number;
  last: number | null;
  readings: Readings;
  running: Sample | null;
  simulationForecast?: FailureWindow | null;
  liveForecasts?: Partial<Record<SensorId, ForecastSample>>;
  lastDisconnect?: number;
  productionPlan?: PlanPublication;
}
export const empty = (source: Source, now = Date.now()): Snapshot => ({
  source,
  link: source === 'simulation' ? 'Simulated' : 'Connecting',
  now,
  last: null,
  readings: {},
  running: null,
});
export const fresh = (s: Snapshot, a: Sample | undefined | null) =>
  a &&
  a.value !== null &&
  s.now - a.time <= machine.staleMs &&
  (s.source === 'simulation' || s.link === 'Online')
    ? a.value
    : undefined;
export const read = (s: Snapshot, id: SensorId, key: Key) => fresh(s, s.readings[id]?.[key]);
export function operating(s: Snapshot): 'Running' | 'Stopped' | 'Unknown' {
  const flag = fresh(s, s.running),
    rpm = read(s, 'RPM1', 'rpm');
  if (flag !== undefined) return flag ? 'Running' : 'Stopped';
  return rpm === undefined ? 'Unknown' : rpm > 1 ? 'Running' : 'Stopped';
}
const rank: Status[] = ['Offline', 'Normal', 'Acceptable', 'Warning', 'Critical'];
export function stationStatus(s: Snapshot, id: SensorId): Status {
  return byId[id].keys.reduce<Status>((result, key) => {
    const next = level(key, read(s, id, key));
    return rank.indexOf(next) > rank.indexOf(result) ? next : result;
  }, 'Offline');
}
type Ref = [SensorId, Key];
interface Formula {
  out: Ref;
  inputs: Ref[];
  evaluate: (...values: number[]) => number;
}
const calc = (out: Ref, inputs: Ref[], evaluate: Formula['evaluate']): Formula => ({
  out,
  inputs,
  evaluate,
});
// Pressure-only head assumes water and equal pressure-tap elevations and velocities.
// Apparent/reactive power use a balanced, sinusoidal three-phase approximation.
const formulas: Formula[] = [
  calc(
    ['PT2', 'differentialPressure'],
    [
      ['PT2', 'dischargePressure'],
      ['PT1', 'suctionPressure'],
    ],
    (d, s) => d - s,
  ),
  calc(
    ['PT2', 'head'],
    [['PT2', 'differentialPressure']],
    (dp) => (dp * 1e5) / (machine.waterDensity * machine.gravity),
  ),
  calc(
    ['FT1', 'hydraulicPower'],
    [
      ['PT2', 'differentialPressure'],
      ['FT1', 'flowRate'],
    ],
    (dp, q) => (dp * q) / 36,
  ),
  calc(
    ['RPM1', 'shaftPower'],
    [
      ['RPM1', 'shaftTorque'],
      ['RPM1', 'rpm'],
    ],
    (t, n) => (t * n * 2 * Math.PI) / 60000,
  ),
  calc(['RPM1', 'load'], [['RPM1', 'shaftPower']], (p) => (p / machine.ratedKW) * 100),
  calc(
    ['FT1', 'efficiency'],
    [
      ['FT1', 'hydraulicPower'],
      ['RPM1', 'shaftPower'],
    ],
    (h, p) => (p > 0 ? (h / p) * 100 : NaN),
  ),
  calc(
    ['CT1', 'apparentPower'],
    [
      ['VT1', 'voltage12'],
      ['VT1', 'voltage23'],
      ['VT1', 'voltage31'],
      ['CT1', 'current1'],
      ['CT1', 'current2'],
      ['CT1', 'current3'],
    ],
    (a, b, c, i, j, k) => (Math.sqrt(3) * (a + b + c) * (i + j + k)) / 9000,
  ),
  calc(
    ['CT1', 'reactivePower'],
    [
      ['CT1', 'apparentPower'],
      ['CT1', 'activePower'],
    ],
    (s, p) => (s >= Math.abs(p) ? Math.sqrt(s * s - p * p) : NaN),
  ),
];
const obj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
function stamp(v: unknown, now: number): number | null {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(v)) return null;
  const n = Date.parse(v);
  return Number.isFinite(n) && n <= now + 2000 ? n : null;
}
function destination(group: string, key: string): [SensorId, Key] | null {
  if (Object.hasOwn(byId, group)) {
    const st = byId[group as SensorId];
    return st.keys.includes(key as Key) ? [st.id, key as Key] : null;
  }
  if (group !== 'motor' && group !== 'pump') return null;
  // Singular legacy voltage/current identify only the first channel.
  const k =
    key === 'voltage'
      ? 'voltage12'
      : key === 'current'
        ? 'current1'
        : key === 'flow'
          ? 'flowRate'
          : key;
  const st = stations.find(
    (s) =>
      s.categories.includes(group === 'motor' ? 'Electrical' : 'Hydraulic') &&
      s.keys.includes(k as Key),
  );
  return st ? [st.id, k as Key] : null;
}
function parseForecast(id: SensorId, field: unknown): PlantForecast | null | undefined {
  if (field === null) return null;
  if (!obj(field)) return undefined;
  const { metric, model, minSeconds, maxSeconds } = field;
  if (
    typeof metric !== 'string' ||
    !byId[id].keys.includes(metric as Key) ||
    !metrics[metric as Key].bounds ||
    typeof model !== 'string' ||
    !model.trim() ||
    model.trim().length > 96 ||
    /[\p{Cc}\p{Cf}]/u.test(model.trim()) ||
    typeof minSeconds !== 'number' ||
    !Number.isFinite(minSeconds) ||
    minSeconds < 0 ||
    typeof maxSeconds !== 'number' ||
    !Number.isFinite(maxSeconds) ||
    maxSeconds < minSeconds
  )
    return undefined;
  return { metric: metric as Key, model: model.trim(), minSeconds, maxSeconds };
}

// The planning calendar is displayed in Africa/Casablanca. Each input instant must
// have its own UTC offset so clocks repeated during a seasonal change stay distinct.
function calendarInstant(value: unknown): number | null {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.test(
      value,
    )
  )
    return null;
  const day = value.slice(0, 10);
  const midnight = new Date(day + 'T00:00:00Z');
  const time = Date.parse(value);
  if (
    !Number.isFinite(time) ||
    !Number.isFinite(midnight.getTime()) ||
    midnight.toISOString().slice(0, 10) !== day
  )
    return null;
  return time;
}
function planText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= 96 &&
    !/[\p{Cc}\p{Cf}]/u.test(value)
  );
}
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function parseProductionPlan(
  field: unknown,
  frameTime: number,
  now: number,
): PlanPublication | undefined {
  if (field === null)
    return { time: frameTime, receivedAt: now, validUntil: frameTime, value: null };
  if (!obj(field)) return;
  const { name, unit, repairMinutes, ratedOutputPerHour, periods } = field;
  const time = calendarInstant(field.publishedAt),
    validUntil = calendarInstant(field.validUntil);
  if (
    time === null ||
    validUntil === null ||
    validUntil <= time ||
    time > Math.min(frameTime, now) + 2000 ||
    !planText(name) ||
    !planText(unit) ||
    !positive(repairMinutes) ||
    !Number.isFinite(repairMinutes * 60000) ||
    repairMinutes * 60000 < 1 ||
    !positive(ratedOutputPerHour) ||
    !positive(ratedOutputPerHour * (repairMinutes / 60)) ||
    !Array.isArray(periods) ||
    !periods.length
  )
    return;
  const coverage: ProductionPlan['periods'] = [];
  let totalOutput = 0;
  for (const period of periods) {
    if (!obj(period)) return;
    const start = calendarInstant(period.start),
      end = calendarInstant(period.end),
      rate = period.rate;
    if (
      start === null ||
      end === null ||
      end <= start ||
      typeof rate !== 'number' ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      !Number.isFinite((rate / ratedOutputPerHour) * 100) ||
      !Number.isFinite(rate * (repairMinutes / 60))
    )
      return;
    totalOutput += rate * ((end - start) / 3600000);
    if (!Number.isFinite(totalOutput)) return;
    coverage.push({ start, end, rate });
  }
  coverage.sort((a, b) => a.start - b.start);
  if (coverage.some((p, i) => i > 0 && p.start < coverage[i - 1].end)) return;
  return {
    time,
    receivedAt: now,
    validUntil,
    value: {
      name: name.trim(),
      unit: unit.trim(),
      repairMinutes,
      ratedOutputPerHour,
      periods: coverage,
    },
  };
}

export function currentProductionPlan(snapshot: Snapshot): ProductionPlan | null {
  const plan = snapshot.productionPlan;
  if (
    snapshot.source !== 'live' ||
    snapshot.link !== 'Online' ||
    !plan ||
    Math.min(plan.time, plan.receivedAt) <= (snapshot.lastDisconnect ?? -Infinity) ||
    plan.time > snapshot.now ||
    snapshot.now >= plan.validUntil
  )
    return null;
  return plan.value;
}

// Match a planning deadline to its own active station, metric and current severity.
// Keep the original failure instant fixed as the live snapshot clock advances.
export function planningFailureWindow(
  snapshot: Snapshot,
  station: SensorId,
  metric: Key,
  severity: 'low' | 'medium' | 'high' | 'unknown',
): FailureWindow | null {
  const measured = snapshot.readings[station]?.[metric];
  if (
    !measured ||
    (snapshot.source === 'live' && measured.time <= (snapshot.lastDisconnect ?? -Infinity))
  )
    return null;
  const status = level(metric, read(snapshot, station, metric));
  if (
    !(
      (severity === 'medium' && status === 'Warning') ||
      (severity === 'high' && status === 'Critical')
    )
  )
    return null;
  let window: FailureWindow | null | undefined, issued: number;
  if (snapshot.source === 'live') {
    const sample = snapshot.liveForecasts?.[station];
    if (
      !sample?.value ||
      sample.value.metric !== metric ||
      sample.time <= (snapshot.lastDisconnect ?? -Infinity) ||
      snapshot.now - sample.time > machine.staleMs
    )
      return null;
    window = sample.value;
    issued = sample.time;
  } else {
    if (station !== 'P1' || metric !== 'vibrationH') return null;
    window = snapshot.simulationForecast;
    issued = measured.time;
  }
  if (!window || !Number.isFinite(new Date(issued + 1000 * window.maxSeconds).getTime()))
    return null;
  const age = Math.max(0, (snapshot.now - issued) / 1000);
  return {
    minSeconds: Math.max(0, window.minSeconds - age),
    maxSeconds: Math.max(0, window.maxSeconds - age),
  };
}

export function accept(s: Snapshot, message: unknown, now = Date.now()): Snapshot {
  if (
    !obj(message) ||
    message.machineId !== machine.id ||
    message.source !== s.source ||
    !obj(message.sensors)
  )
    return s;
  const t = stamp(message.timestamp, now);
  if (t === null) return s;
  const readings = { ...s.readings };
  const copied = new Set<SensorId>();
  function set(id: SensorId, key: Key, sample: Sample) {
    if (!copied.has(id)) {
      readings[id] = { ...readings[id] };
      copied.add(id);
    }
    readings[id]![key] = sample;
  }
  let last = s.last,
    running = s.running,
    liveForecasts = s.liveForecasts,
    productionPlan = s.productionPlan,
    changed = false;
  if (
    s.source === 'live' &&
    s.link === 'Online' &&
    Object.hasOwn(message, 'productionPlan') &&
    calendarInstant(message.timestamp) !== null
  ) {
    const plan = parseProductionPlan(message.productionPlan, t, now);
    // A withdrawal at the same time wins over a retransmitted publication.
    if (
      plan &&
      plan.time > (s.lastDisconnect ?? -Infinity) &&
      (!productionPlan ||
        plan.time > productionPlan.time ||
        (plan.time === productionPlan.time && plan.value === null && productionPlan.value !== null))
    ) {
      productionPlan = plan;
      changed = true;
    }
  }
  for (const [group, values] of Object.entries(message.sensors)) {
    if (!obj(values)) continue;
    const time = Object.hasOwn(values, 'timestamp') ? stamp(values.timestamp, now) : t;
    if (time === null) continue;
    if (
      s.source === 'live' &&
      Object.hasOwn(byId, group) &&
      Object.hasOwn(values, 'failureForecast') &&
      time > (s.lastDisconnect ?? -Infinity)
    ) {
      const id = group as SensorId;
      const value = parseForecast(id, values.failureForecast);
      const prev = liveForecasts?.[id];
      // A clear wins against another copy of the revoked model packet with the same timestamp.
      if (
        value !== undefined &&
        (!prev || time > prev.time || (time === prev.time && prev.value !== null))
      ) {
        liveForecasts = { ...liveForecasts, [id]: { time, value } };
        last = Math.max(last ?? 0, time);
        changed = true;
      }
    }
    for (const [key, value] of Object.entries(values)) {
      const target = destination(group, key);
      if (
        !target ||
        metrics[target[1]].derived ||
        (value !== null && (typeof value !== 'number' || !Number.isFinite(value)))
      )
        continue;
      const [id, k] = target;
      if (time < (readings[id]?.[k]?.time ?? -Infinity)) continue;
      set(id, k, { value: value as number | null, time });
      last = Math.max(last ?? 0, time);
      changed = true;
    }
  }
  if (typeof message.running === 'boolean' && t >= (running?.time ?? 0)) {
    running = { value: message.running ? 1 : 0, time: t };
    last = Math.max(last ?? 0, t);
    changed = true;
  }
  if (!changed) return s;
  for (const { out, inputs, evaluate } of formulas) {
    const parts = inputs.map(([id, key]) => readings[id]?.[key]);
    const complete = parts.every((r) => r && r.value !== null);
    const value = complete ? evaluate(...parts.map((r) => r!.value!)) : NaN;
    set(...out, {
      value: Number.isFinite(value) ? value : null,
      time: Math.min(...parts.map((p) => p?.time ?? 0)),
    });
  }
  return { ...s, readings, now, last, running, liveForecasts, productionPlan };
}
