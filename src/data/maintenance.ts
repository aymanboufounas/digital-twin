import { stations, type SensorId } from '../config/sensors';
import { assessRisk, type RiskAssessment } from './risk';
import {
  currentProductionPlan,
  planningFailureWindow,
  type ProductionPlan,
  type Snapshot,
} from './telemetry';

export const plantTimeZone = 'Africa/Casablanca';
const hour = 3_600_000;
const day = 24 * hour;
const comparisonDays = 7;
const localClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: plantTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

// Encode a civil clock reading on the UTC calendar for date arithmetic across offset changes.
function civilTime(ms: number) {
  const fields = Object.fromEntries(
    localClock.formatToParts(ms).map((f) => [f.type, Number(f.value)]),
  );
  return Date.UTC(
    fields.year,
    fields.month - 1,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second,
  );
}
const civilDay = (ms: number) => Math.floor(civilTime(ms) / day) * day;
function instant(civil: number) {
  // These shift boundaries (00, 06, 14 and 22 local) are outside Casablanca clock changes.
  const first = civil + (civil - civilTime(civil));
  return first + (civil - civilTime(first));
}

// The demo uses whole-minute maintenance slots; upstream plant plans retain millisecond precision.
type RepairCalendar = ProductionPlan & { startResolution?: 'minute' };

export function demoProductionPlan(now: number): RepairCalendar {
  const first = civilDay(now);
  const periods: ProductionPlan['periods'] = [];
  for (let i = 0; i < comparisonDays; i++) {
    const date = first + day * i,
      weekday = new Date(date).getUTCDay();
    const rates =
      weekday === 0 ? [20, 40, 34, 24] : weekday === 6 ? [34, 68, 58, 40] : [48, 92, 84, 54];
    const boundaries = [0, 6, 14, 22, 24].map((h) => instant(date + hour * h));
    rates.forEach((rate, shift) =>
      periods.push({ start: boundaries[shift], end: boundaries[shift + 1], rate }),
    );
  }
  return {
    name: 'Simulated weekly production forecast',
    startResolution: 'minute',
    unit: 't',
    ratedOutputPerHour: 100,
    repairMinutes: 120,
    periods,
  };
}

export interface RepairWindow {
  start: number;
  end: number;
  /** Plant-local ISO calendar date on which repair begins. */
  date: string;
  expectedLoss: number;
  yieldPercent: number;
  feasible: boolean;
}
export interface MaintenancePlan {
  status: 'inactive' | 'missing-forecast' | 'missing-production' | 'no-window' | 'recommended';
  earliestFailure: number | null;
  limitingStation: SensorId | null;
  deadlineModel: string | null;
  unmodeledStations: SensorId[];
  recommended: RepairWindow | null;
  candidates: RepairWindow[];
  unit: string | null;
  repairMinutes: number | null;
  planName: string | null;
  timeZone: string;
}

type Period = ProductionPlan['periods'][number];
type Coverage = Period[];
function continuousCoverage(periods: Period[]) {
  const blocks: Coverage[] = [];
  for (const period of periods) {
    let block = blocks.at(-1);
    if (!block || period.start !== block.at(-1)!.end) {
      block = [];
      blocks.push(block);
    }
    block.push(period);
  }
  return blocks;
}

function meanOutput(block: Coverage, start: number, end: number) {
  let lo = 0,
    hi = block.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (start < block[mid].end) hi = mid;
    else lo = mid + 1;
  }
  // Integrate only the outage itself. Subtracting cumulative site production
  // can erase low-rate windows that follow a long, very high-output campaign.
  let covered = 0,
    mean = 0;
  for (let i = lo; i < block.length && block[i].start < end; i++) {
    const period = block[i];
    const overlap = Math.min(end, period.end) - Math.max(start, period.start);
    covered += overlap;
    mean += (period.rate - mean) * (overlap / covered);
  }
  return mean;
}

export function compareRepairWindows(plan: RepairCalendar, now: number, deadline: number) {
  const duration = plan.repairMinutes * 60_000;
  const blocks = continuousCoverage(plan.periods);
  const step = plan.startResolution === 'minute' ? 60_000 : 1;
  const floorStart = (time: number) => Math.floor(time / step) * step;
  const ceilStart = (time: number) => Math.ceil(time / step) * step;
  const latestSafe = ceilStart(deadline - duration) - step;
  const displayDays = new Set<number>();
  type Cost = { start: number; expectedLoss: number; yieldPercent: number; feasible: boolean };
  function preferred(candidate: Cost, best: Cost | null) {
    if (!best) return true;
    if (best.feasible !== candidate.feasible) return candidate.feasible;
    const difference = candidate.expectedLoss - best.expectedLoss;
    const tolerance = Number.EPSILON * Math.max(candidate.expectedLoss, best.expectedLoss) * 16;
    return Math.abs(difference) <= tolerance ? candidate.start < best.start : difference < 0;
  }
  function bestIn(block: Coverage, lower: number, upper: number): Cost | null {
    const lo = ceilStart(Math.max(lower, block[0].start));
    const hi = floorStart(Math.min(upper, block.at(-1)!.end - duration));
    if (lo > hi) return null;
    // The integral of a fixed-length outage is piecewise linear as its start moves.
    // Its slope changes only when the start or finish crosses a production boundary.
    const starts = [lo, hi, latestSafe];
    for (const period of block)
      starts.push(
        floorStart(period.start),
        ceilStart(period.start),
        floorStart(period.start - duration),
        ceilStart(period.start - duration),
      );
    let best: Cost | null = null;
    for (const start of starts) {
      if (start < lo || start > hi) continue;
      const rate = meanOutput(block, start, start + duration);
      const candidate = {
        start,
        expectedLoss: rate * (duration / hour),
        yieldPercent: (rate / plan.ratedOutputPerHour) * 100,
        feasible: start <= latestSafe,
      };
      if (preferred(candidate, best)) best = candidate;
    }
    return best;
  }
  function window(cost: Cost): RepairWindow {
    return {
      ...cost,
      end: cost.start + duration,
      date: new Date(civilDay(cost.start)).toISOString().slice(0, 10),
    };
  }
  let best: Cost | null = null;
  for (const block of blocks) {
    const first = Math.max(now, block[0].start);
    const last = block.at(-1)!.end - duration;
    if (first > last) continue;
    const result = bestIn(block, first, last);
    if (result?.feasible && preferred(result, best)) best = result;
    // Display bounded daily comparisons even for a long constant-rate live forecast.
    if (displayDays.size < comparisonDays) {
      const lastDay = civilDay(last);
      for (
        let date = civilDay(first);
        date <= lastDay && displayDays.size < comparisonDays;
        date += day
      )
        displayDays.add(date);
    }
  }
  if (best && !displayDays.has(civilDay(best.start))) {
    displayDays.delete(Math.max(...displayDays));
    displayDays.add(civilDay(best.start));
  }
  const candidates: RepairWindow[] = [];
  for (const date of [...displayDays].sort((a, b) => a - b)) {
    const lo = Math.max(now, instant(date)),
      hi = instant(date + day) - 1;
    let bestDay: Cost | null = null;
    for (const block of blocks) {
      const candidate = bestIn(block, lo, hi);
      if (candidate && preferred(candidate, bestDay)) bestDay = candidate;
    }
    if (bestDay) candidates.push(window(bestDay));
  }
  return { recommended: best ? window(best) : null, candidates };
}

export function planMaintenance(
  snapshot: Snapshot,
  risk: RiskAssessment = assessRisk(snapshot),
): MaintenancePlan {
  const result: MaintenancePlan = {
    status: 'inactive',
    earliestFailure: null,
    limitingStation: null,
    deadlineModel: null,
    unmodeledStations: [],
    recommended: null,
    candidates: [],
    unit: null,
    repairMinutes: null,
    planName: null,
    timeZone: plantTimeZone,
  };
  if (risk.level !== 'medium' && risk.level !== 'high') return result;
  for (const { id } of stations) {
    const alarm = assessRisk(snapshot, { station: id });
    if (!alarm.driver || (alarm.level !== 'medium' && alarm.level !== 'high')) continue;
    const failure = planningFailureWindow(snapshot, id, alarm.driver.metric, alarm.level);
    const earliest = failure ? snapshot.now + failure.minSeconds * 1000 : NaN;
    if (!Number.isFinite(new Date(earliest).getTime())) {
      result.unmodeledStations.push(id);
      continue;
    }
    if (result.earliestFailure === null || earliest < result.earliestFailure) {
      result.earliestFailure = earliest;
      result.limitingStation = id;
      result.deadlineModel =
        snapshot.source === 'live'
          ? (snapshot.liveForecasts?.[id]?.value?.model ?? null)
          : 'Simulated P1 wear model';
    }
  }
  if (result.unmodeledStations.length || result.earliestFailure === null) {
    result.status = 'missing-forecast';
    return result;
  }
  const production =
    snapshot.source === 'simulation'
      ? demoProductionPlan(snapshot.now)
      : currentProductionPlan(snapshot);
  if (!production) {
    result.status = 'missing-production';
    return result;
  }
  const { recommended, candidates } = compareRepairWindows(
    production,
    snapshot.now,
    result.earliestFailure,
  );
  return {
    ...result,
    status: recommended ? 'recommended' : 'no-window',
    recommended,
    candidates,
    unit: production.unit,
    repairMinutes: production.repairMinutes,
    planName: production.name,
  };
}

function createRepairClock(timeZone: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, ...options });
  const day = format({ weekday: 'long', day: 'numeric', month: 'long' });
  const shortDay = format({ weekday: 'short', day: 'numeric', month: 'short' });
  const offsets = format({ timeZoneName: 'shortOffset' });
  const offset = (ms: number) =>
    offsets.formatToParts(ms).find((p) => p.type === 'timeZoneName')?.value;
  const base = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  const fractional = { second: '2-digit', fractionalSecondDigits: 3 } as const;
  const clocks = [format(base), format({ ...base, ...fractional })];
  const zoned = { ...base, timeZoneName: 'shortOffset' } as const;
  const zonedClocks = [format(zoned), format({ ...zoned, ...fractional })];
  // Add offsets near a clock change to disambiguate a repeated Casablanca hour.
  const changesOffset = (start: number, end: number) => offset(start - 2 * hour) !== offset(end + 2 * hour);
  const clock = (ms: number, precise = false) =>
    (changesOffset(ms, ms) ? zonedClocks : clocks)[Number(precise)].format(ms);
  function range(window: RepairWindow, precise = false) {
    const { start, end } = window;
    const formatter = (changesOffset(start, end) ? zonedClocks : clocks)[Number(precise)];
    const endDate = shortDay.format(start) === shortDay.format(end) ? '' : shortDay.format(end) + ' ';
    return formatter.format(start) + ' – ' + endDate + formatter.format(end);
  }
  return { day, shortDay, clock, range };
}

const repairClocks = new Map<string, ReturnType<typeof createRepairClock>>();
export function repairClock(timeZone = plantTimeZone) {
  let formats = repairClocks.get(timeZone);
  if (!formats) {
    formats = createRepairClock(timeZone);
    repairClocks.set(timeZone, formats);
  }
  return formats;
}

export function formatRepairWindow(
  window: RepairWindow,
  timeZone = plantTimeZone,
  precise = false,
) {
  const formats = repairClock(timeZone);
  return formats.shortDay.format(window.start) + ' · ' + formats.range(window, precise);
}
