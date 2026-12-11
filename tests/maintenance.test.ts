import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compareRepairWindows,
  demoProductionPlan,
  formatRepairWindow,
  planMaintenance,
} from '../src/data/maintenance';
import { accept, empty, type ProductionPlan } from '../src/data/telemetry';

const H = 3_600_000;
const t = Date.parse('2026-11-27T05:00:00Z');
function schedule(slots: [number, number, number][], repairMinutes = 120): ProductionPlan {
  return {
    name: 'Shift plan',
    unit: 't',
    ratedOutputPerHour: 100,
    repairMinutes,
    periods: slots.map(([start, end, rate]) => ({ start: t + start * H, end: t + end * H, rate })),
  };
}

test('minimize integrated loss over contiguous production changes and break ties by earliest start', () => {
  const input = schedule([
    [0, 3, 100],
    [3, 4, 5],
    [4, 8, 35],
    [12, 15, 20],
  ]);
  const { recommended, candidates } = compareRepairWindows(input, t, t + 24 * H);
  // 1 h × 5 + 1 h × 35 ties the later 2 h × 20 shift.
  assert.equal(recommended?.start, t + 3 * H);
  assert.equal(recommended?.expectedLoss, 40);
  assert.equal(recommended?.yieldPercent, 20);
  assert.equal(candidates.length, 1);
  // Finishing a repair at a rate boundary may be optimal, even when it starts inside a period.
  const ending = compareRepairWindows(
    schedule([
      [0, 5, 39],
      [5, 6, 1],
      [6, 10, 80],
    ]),
    t,
    t + 12 * H,
  );
  assert.equal(ending.recommended?.start, t + 4 * H);
  assert.equal(ending.recommended?.expectedLoss, 40);
});

test('exclude elapsed starts, coverage gaps, and windows ending at or beyond the lower failure bound', () => {
  const input = schedule([
    [-3, -0.5, 0],
    [0, 1, 0],
    [2, 3, 0],
    [5, 7, 25],
    [25, 28, 5],
  ]);
  const equality = compareRepairWindows(input, t, t + 7 * H);
  assert.equal(equality.recommended, null);
  assert.deepEqual(
    equality.candidates.map((c) => c.feasible),
    [false, false],
  );
  const justSafe = compareRepairWindows(input, t, t + 7 * H + 1);
  assert.equal(justSafe.recommended?.start, t + 5 * H);
  assert.deepEqual(
    justSafe.candidates.map((c) => c.feasible),
    [true, false],
  );
  const ongoing = compareRepairWindows(schedule([[-1, 3, 0]]), t + 4100, t + 10 * H).recommended!;
  assert.equal(ongoing.start, t + 4100);
  assert.equal(ongoing.expectedLoss, 0);
});

test('local calendar has seven Casablanca dates and the two-hour repair spans offset changes correctly', () => {
  for (const [now, morningHours] of [
    ['2026-02-14T12:00Z', 7],
    ['2026-03-21T12:00Z', 5],
  ] as const) {
    const time = Date.parse(now),
      calendar = demoProductionPlan(time);
    assert.equal(calendar.periods.length, 28);
    assert.equal((calendar.periods[4].end - calendar.periods[4].start) / H, morningHours);
    assert.ok(calendar.periods.every((p, i, arr) => i === 0 || p.start === arr[i - 1].end));
    const chosen = compareRepairWindows(calendar, time, time + 6 * 24 * H).recommended!;
    assert.equal(chosen.expectedLoss, 40);
    assert.equal(chosen.end - chosen.start, 2 * H);
    assert.ok(formatRepairWindow(chosen).startsWith('Sun'));
    assert.match(formatRepairWindow(chosen), /GMT/);
  }
  const weekly = compareRepairWindows(demoProductionPlan(t), t, t + 5 * 24 * H);
  assert.equal(weekly.recommended?.date, '2026-11-29');
  assert.equal(weekly.candidates.length, 7);
  assert.equal(weekly.candidates.at(-1)?.feasible, false);
  const longPlan = schedule([
    [0, 24 * 365 * 50, 90],
    [24 * 365 * 50, 24 * 365 * 50 + 12, 10],
  ]);
  const long = compareRepairWindows(longPlan, t, t + 24 * 366 * 51 * H);
  assert.equal(long.recommended?.expectedLoss, 20);
  assert.ok(
    long.candidates.length <= 7 && long.candidates.some((c) => c.date === long.recommended!.date),
  );
});

function packet(sensors: unknown) {
  return { machineId: 'P-101', source: 'live', timestamp: new Date(t).toISOString(), sensors };
}
function bearing(reading: number, lower?: number) {
  return {
    vibrationH: reading,
    ...(lower === undefined
      ? {}
      : {
          failureForecast: {
            model: 'Bearing life model',
            metric: 'vibrationH',
            minSeconds: lower,
            maxSeconds: lower + 3600,
          },
        }),
  };
}
test('action depends on all alarmed stations, fresh live forecasts and a valid plant production publication', () => {
  const live = { ...empty('live', t), link: 'Online' as const };
  const medium = accept(live, packet({ P1: bearing(3.2, 12 * 3600) }), t);
  assert.equal(planMaintenance(medium).status, 'missing-production');
  const productionPlan = {
    time: t,
    validUntil: t + 24 * H,
    value: schedule([
      [1, 4, 80],
      [7, 10, 10],
    ]),
  };
  const eligible = { ...medium, productionPlan };
  let plan = planMaintenance(eligible);
  assert.equal(plan.status, 'recommended');
  assert.equal(plan.recommended?.expectedLoss, 20);
  assert.equal(plan.limitingStation, 'P1');
  assert.equal(plan.deadlineModel, 'Bearing life model');
  const both = accept(eligible, packet({ M2: bearing(7, 5 * 3600) }), t);
  plan = planMaintenance(both);
  assert.equal(plan.status, 'recommended');
  assert.equal(plan.limitingStation, 'M2');
  assert.equal(plan.earliestFailure, t + 5 * H);
  assert.equal(plan.recommended?.expectedLoss, 160);
  assert.deepEqual(
    planMaintenance(accept(both, packet({ M2: { failureForecast: null } }), t)).unmodeledStations,
    ['M2'],
  );
  assert.equal(
    planMaintenance({ ...eligible, productionPlan: { ...productionPlan, value: null } }).status,
    'missing-production',
  );
  assert.equal(planMaintenance(accept(eligible, packet({ P1: bearing(1) }), t)).status, 'inactive');
  assert.equal(planMaintenance({ ...eligible, now: t + 9000 }).status, 'inactive');
  assert.equal(planMaintenance({ ...eligible, link: 'Disconnected' }).recommended, null);
});

test('fast wear gives no dated repair recommendation; a longer modeled horizon allows the weekly low', () => {
  const sim = accept(
    empty('simulation', t),
    { ...packet({ P1: { vibrationH: 4.8 } }), source: 'simulation' },
    t,
  );
  assert.equal(
    planMaintenance({ ...sim, simulationForecast: { minSeconds: 600, maxSeconds: 900 } }).status,
    'no-window',
  );
  const slow = planMaintenance({
    ...sim,
    simulationForecast: { minSeconds: 5 * 86400, maxSeconds: 8 * 86400 },
  });
  assert.equal(slow.status, 'recommended');
  assert.equal(slow.recommended?.date, '2026-11-29');
});

test('piecewise optimizer matches a millisecond-by-millisecond reference over irregular rates and deadlines', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const rates = [
      (seed * 7) % 23,
      (seed * 13) % 31,
      (seed * 9) % 17,
      (seed * 11) % 19,
      (seed * 5) % 13,
    ];
    const offsets = [0, 12, 35, 50, 86, 110];
    const duration = 11 + seed,
      now = t + seed,
      deadline = t + 70 + seed;
    const input = {
      ...schedule([]),
      repairMinutes: duration / 60000,
      periods: rates.map((rate, i) => ({ start: t + offsets[i], end: t + offsets[i + 1], rate })),
    };
    const found = compareRepairWindows(input, now, deadline).recommended!;
    let cheapest = Infinity,
      earliest = -1;
    for (let start = now; start + duration < deadline; start++) {
      let total = 0;
      for (const p of input.periods)
        total += Math.max(0, Math.min(p.end, start + duration) - Math.max(p.start, start)) * p.rate;
      if (total < cheapest) {
        cheapest = total;
        earliest = start;
      }
    }
    assert.equal(found.start, earliest);
    assert.ok(Math.abs(found.expectedLoss * H - cheapest) < 1e-7);
  }
});

test('extreme model durations and production rates do not create impossible dates or zero-cost shifts', () => {
  const sample = accept(
    { ...empty('live', t), link: 'Online' },
    packet({ P1: bearing(7, 1e300) }),
    t,
  );
  const plan = planMaintenance(sample);
  assert.equal(plan.status, 'missing-forecast');
  assert.equal(plan.earliestFailure, null);
  assert.deepEqual(plan.unmodeledStations, ['P1']);
  const later = 24 * 365 * 5;
  const input = schedule([
    [0, later, 1e305],
    [later, later + 3, 2e-18],
    [later + 3, later + 6, 1e-18],
  ]);
  input.ratedOutputPerHour = 1e305;
  const choice = compareRepairWindows(input, t, t + (later + 8) * H).recommended!;
  assert.equal(choice.start, t + (later + 3) * H);
  assert.equal(choice.expectedLoss, 2e-18);
  assert.ok(Number.isFinite(choice.yieldPercent));
  const deadline = t + 7 * H + 1;
  const tight = compareRepairWindows(schedule([[5, 7, 40]]), t, deadline).recommended!;
  assert.equal(deadline - tight.end, 1);
  assert.match(formatRepairWindow(tight, 'Africa/Casablanca', true), /\.000/);
});

test('simulation compares whole-minute starts on Saturday and Sunday and rounds a current slot forward', () => {
  const deadline = t + 5 * 24 * H;
  const weekly = compareRepairWindows(demoProductionPlan(t), t, deadline);
  const saturday = weekly.candidates.find((w) => w.date === '2026-11-28')!;
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  assert.equal(clock.format(saturday.start), '23:59');
  assert.equal(clock.format(saturday.end), '01:59');
  assert.equal(saturday.expectedLoss.toFixed(1), '40.3');
  assert.equal(saturday.yieldPercent.toFixed(1), '20.2');
  assert.equal(weekly.recommended?.date, '2026-11-29');
  assert.equal(weekly.recommended?.start, saturday.start + 60_000);
  assert.equal(clock.format(weekly.recommended!.start), '00:00');
  assert.equal(weekly.recommended?.expectedLoss, 40);
  assert.ok(weekly.candidates.every((w) => w.start % 60_000 === 0));
  const now = weekly.recommended!.start + 123;
  const next = compareRepairWindows(demoProductionPlan(now), now, deadline).recommended!;
  assert.equal(next.start, weekly.recommended!.start + 60_000);
});
