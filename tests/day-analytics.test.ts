import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepairDay, dayBounds, integrateOutput } from '../src/platform/dayAnalytics';
import type { ProductionPlan } from '../src/data/telemetry';

test('day details apportion a repair crossing midnight to the correct production day', () => {
  const { start, end } = dayBounds('2026-12-11');
  const plan: ProductionPlan = { name: 'Plant plan', unit: 't', ratedOutputPerHour: 100, repairMinutes: 60, periods: [{ start, end, rate: 10 }, { start: end, end: end + 86400000, rate: 20 }] };
  const window = { date: '2026-12-11', start: end - 1800000, end: end + 1800000, expectedLoss: 15, yieldPercent: 15, feasible: true };
  const result = analyzeRepairDay(plan, window);
  assert.equal(integrateOutput(plan, window.start, window.end).output, 15);
  assert.equal(result.output, 240);
  assert.equal(result.dayLoss, 5);
  assert.equal(result.retainedOutput, 235);
  assert.equal(result.coverageHours, 24);
});

test('unknown production hours remain gaps and are excluded from covered-hour averages', () => {
  const { start, end } = dayBounds('2026-12-11');
  const h = 3600000;
  const plan: ProductionPlan = { name: 'Gapped calendar', unit: 't', ratedOutputPerHour: 100, repairMinutes: 60, periods: [{ start, end: start + 12 * h, rate: 10 }, { start: start + 14 * h, end, rate: 30 }] };
  const result = analyzeRepairDay(plan, { date: '2026-12-11', start: start + 10 * h, end: start + 11 * h, expectedLoss: 10, yieldPercent: 10, feasible: true });
  assert.equal(result.coverageHours, 22);
  assert.equal(result.output, 420);
  assert.equal(result.retainedOutput, 410);
  assert.equal(result.profile[12].value, undefined);
  assert.equal(result.profile[13].value, undefined);
  assert.equal(result.profile[14].value, 30);
  assert.ok(Math.abs(result.averageLoad! - 420 / 22) < 1e-10);
});
