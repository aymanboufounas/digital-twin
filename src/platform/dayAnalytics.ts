import { plantTimeZone, type RepairWindow } from '../data/maintenance';
import type { ProductionPlan } from '../data/telemetry';

const localCalendar = new Intl.DateTimeFormat('en-GB', { timeZone: plantTimeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export function dayBounds(date: string) {
  const civil = Date.parse(date + 'T00:00:00Z');
  const instant = (target: number) => {
    let result = target;
    for (let i = 0; i < 3; i++) {
      const p = Object.fromEntries(localCalendar.formatToParts(result).map((v) => [v.type, Number(v.value)]));
      result += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    }
    return result;
  };
  return { start: instant(civil), end: instant(civil + 86400000) };
}
export function integrateOutput(plan: ProductionPlan, start: number, end: number) {
  let output = 0, coveredMs = 0;
  for (const period of plan.periods) {
    const overlap = Math.max(0, Math.min(end, period.end) - Math.max(start, period.start));
    output += overlap / 3600000 * period.rate; coveredMs += overlap;
  }
  return { output, coveredMs };
}
export function summarizeRepairDay(plan: ProductionPlan, window: RepairWindow) {
  const { start, end } = dayBounds(window.date);
  const total = integrateOutput(plan, start, end);
  const dayLoss = integrateOutput(plan, Math.max(start, window.start), Math.min(end, window.end)).output;
  return {
    start, end, dayLoss, output: total.output,
    retainedOutput: Math.max(0, total.output - dayLoss),
    coverageHours: total.coveredMs / 3600000, dayHours: (end - start) / 3600000,
    fullCoverage: total.coveredMs === end - start,
  };
}
export function analyzeRepairDay(plan: ProductionPlan, window: RepairWindow) {
  const summary = summarizeRepairDay(plan, window);
  const { start, end } = summary;
  const profile = [];
  // Respect 23/25-hour days and expose uncovered intervals as missing data.
  for (let time = start; time <= end; time += 3600000) {
    const stop = Math.min(time + 3600000, end);
    const interval = integrateOutput(plan, time, stop);
    const period = plan.periods.find((p) => p.start <= Math.min(time, end - 1) && p.end > Math.min(time, end - 1));
    profile.push({ time, value: time === end ? period?.rate : interval.coveredMs === stop - time && interval.coveredMs > 0 ? interval.output / (interval.coveredMs / 3600000) : undefined });
  }
  const periods = plan.periods.filter((p) => p.start < end && p.end > start).map((p) => ({ start: Math.max(start, p.start), end: Math.min(end, p.end), rate: p.rate }));
  return { ...summary, averageLoad: summary.coverageHours ? summary.output / summary.coverageHours / plan.ratedOutputPerHour * 100 : null, peakRate: Math.max(0, ...periods.map((p) => p.rate)), profile, periods };
}
