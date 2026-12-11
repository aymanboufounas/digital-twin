import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ProductionPlan } from '../src/data/telemetry';
import { dayBounds, summarizeRepairDay } from '../src/platform/dayAnalytics';
import { estimateDayProfit, validAssumptions, type ProfitAssumptions } from '../src/platform/profit';

const hour = 3600000;
const rates: ProfitAssumptions = { sellingPrice: 16, variableCost: 6, dailyFixedCost: 200, repairCost: 50 };
const planInfo = { name: 'Test production', unit: 't', ratedOutputPerHour: 100, repairMinutes: 60 };

test('profit charges one repair cost and subtracts only the output lost on its start day', () => {
  const date = '2026-12-11';
  const { start, end } = dayBounds(date);
  const plan: ProductionPlan = { ...planInfo, periods: [{ start, end, rate: 10 }, { start: end, end: end + 24 * hour, rate: 20 }] };
  const window = { date, start: end - hour / 2, end: end + hour / 2, expectedLoss: 15, yieldPercent: 15, feasible: true };
  const day = summarizeRepairDay(plan, window);
  assert.equal(day.retainedOutput, 235);
  assert.equal(estimateDayProfit(day, rates), 2100);
});

test('a gap outside the repair interval makes whole-day profit unavailable', () => {
  const date = '2026-12-11';
  const { start, end } = dayBounds(date);
  const plan = { ...planInfo, periods: [{ start, end: start + 12 * hour, rate: 10 }, { start: start + 12 * hour + 1, end, rate: 10 }] };
  const window = { date, start, end: start + hour, expectedLoss: 10, yieldPercent: 10, feasible: true };
  assert.equal(estimateDayProfit(summarizeRepairDay(plan, window), rates), null);
});

test('full Casablanca days with 23 and 25 hours use their actual output and one daily fixed cost', () => {
  for (const [date, dayHours] of [['2026-03-22', 23], ['2026-02-15', 25]] as const) {
    const { start, end } = dayBounds(date);
    const plan = { ...planInfo, periods: [{ start, end, rate: 10 }] };
    const window = { date, start, end: start + hour, expectedLoss: 10, yieldPercent: 10, feasible: true };
    const day = summarizeRepairDay(plan, window);
    assert.equal(day.dayHours, dayHours);
    assert.equal(estimateDayProfit(day, rates), (dayHours - 1) * 100 - 250);
  }
});

test('valid zero inputs and loss-making days are kept, and invalid economics never yield a number', () => {
  const output = { retainedOutput: 20, fullCoverage: true };
  assert.equal(estimateDayProfit(output, { sellingPrice: 0, variableCost: 8, dailyFixedCost: 0, repairCost: 4 }), -164);
  assert.equal(estimateDayProfit(output, { sellingPrice: 0, variableCost: 0, dailyFixedCost: 0, repairCost: 0 }), 0);
  assert.equal(estimateDayProfit(output, null), null);
  assert.equal(estimateDayProfit(output, { ...rates, repairCost: -1 }), null);
  assert.equal(estimateDayProfit(output, { ...rates, sellingPrice: Infinity }), null);
  assert.equal(estimateDayProfit(output, { ...rates, sellingPrice: Number.MAX_VALUE }), null);
  assert.equal(validAssumptions({ ...rates, sellingPrice: '16' }), false);
});
