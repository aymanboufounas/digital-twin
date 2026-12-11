import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accept,
  currentProductionPlan,
  empty,
  planningFailureWindow,
  read,
} from '../src/data/telemetry';
import { adapt } from '../bridge/protocol.mjs';

const at = Date.UTC(2026, 10, 28, 12);
const hour = 3600000;
const iso = (ms: number) => new Date(ms).toISOString();
const live = () => ({ ...empty('live', at), link: 'Online' as const });
const publish = (publishedAt = at) => ({
  name: 'White sugar',
  unit: 't',
  ratedOutputPerHour: 100,
  repairMinutes: 120,
  publishedAt: iso(publishedAt),
  validUntil: iso(publishedAt + 72 * hour),
  periods: [
    { start: iso(at + 24 * hour), end: iso(at + 28 * hour), rate: 20 },
    { start: '2026-11-28T14:00+01:00', end: iso(at + 5 * hour), rate: 70 },
    { start: iso(at + 5 * hour), end: iso(at + 6 * hour), rate: 0 },
  ],
});
const frame = (productionPlan: unknown, time = at, sensors: unknown = {}) => ({
  machineId: 'P-101',
  source: 'live',
  timestamp: iso(time),
  sensors,
  productionPlan,
});

test('aggregate MQTT plan and independent telemetry reach the live snapshot', () => {
  const packet = adapt('plant/P-101/telemetry', frame(publish(), at, { P1: { vibrationH: 3.3 } }));
  const state = accept(live(), packet, at);
  const plan = currentProductionPlan(state)!;
  assert.equal(plan.name, 'White sugar');
  assert.equal(plan.unit, 't');
  assert.deepEqual(
    plan.periods.map((p) => [p.start, p.rate]),
    [
      [at + hour, 70],
      [at + 5 * hour, 0],
      [at + 24 * hour, 20],
    ],
  );
  assert.equal(plan.ratedOutputPerHour, 100);
  assert.equal(plan.repairMinutes, 120);
  assert.equal(read(state, 'P1', 'vibrationH'), 3.3);
  const later = { ...state, now: at + hour };
  assert.equal(currentProductionPlan(later), plan); // Plan freshness follows the declared expiry.
  assert.equal(read(later, 'P1', 'vibrationH'), undefined);
  assert.equal(currentProductionPlan({ ...later, now: at + 72 * hour }), null);
  assert.equal(currentProductionPlan({ ...later, link: 'Disconnected' }), null);
  assert.equal(currentProductionPlan({ ...state, source: 'simulation' }), null);
  assert.equal(accept(live(), { ...packet, machineId: 'P-102' }, at).productionPlan, undefined);
});

test('invalid plan updates preserve prior guidance and do not drop legitimate sensor updates', () => {
  const original = accept(live(), frame(publish()), at);
  const first = currentProductionPlan(original);
  const typed = publish(at + 1000);
  for (const patch of [
    { name: ' ' },
    { unit: '' },
    { ratedOutputPerHour: 0 },
    { ratedOutputPerHour: Number.MAX_VALUE },
    { repairMinutes: '120' },
    { repairMinutes: 0 },
    { validUntil: typed.publishedAt },
    { publishedAt: iso(at + 5000) },
    { periods: [] },
    { publishedAt: '2026-11-31T12:00:00Z' },
    { periods: [{ start: '2026-11-28T13:00:00', end: iso(at + 2 * hour), rate: 2 }] },
    { periods: [{ ...typed.periods[0], rate: -1 }] },
    { periods: [{ ...typed.periods[0], rate: NaN }] },
    { periods: [{ ...typed.periods[0], end: typed.periods[0].start }] },
    { periods: [typed.periods[0], typed.periods[0]] },
  ]) {
    const next = accept(
      original,
      frame({ ...typed, ...patch }, at + 1000, { P1: { vibrationH: 4 } }),
      at + 1000,
    );
    assert.equal(currentProductionPlan(next), first);
    assert.equal(read(next, 'P1', 'vibrationH'), 4);
  }
});

test('withdrawal and disconnect block stale and equal-time replay; a new publication restores the plan', () => {
  const s = accept(live(), frame(publish()), at);
  const cleared = accept(s, frame(null), at);
  assert.equal(currentProductionPlan(cleared), null);
  assert.equal(
    currentProductionPlan(accept(cleared, frame(publish(), at + 1000), at + 1000)),
    null,
  );
  const skewed = accept(live(), frame(publish(at + 1000), at), at);
  // A publication already buffered when the link fell must not reappear even if the publisher's clock was a second ahead.
  assert.equal(
    currentProductionPlan({ ...skewed, lastDisconnect: at + 500, now: at + 1500 }),
    null,
  );
  const restored = accept(cleared, frame(publish(at + 1000), at + 1000), at + 1000);
  assert.ok(currentProductionPlan(restored));
  const reconnected = {
    ...restored,
    link: 'Online' as const,
    lastDisconnect: at + 2000,
    now: at + 3000,
  };
  assert.equal(currentProductionPlan(reconnected), null);
  assert.equal(
    currentProductionPlan(accept(reconnected, frame(publish(at + 1000), at + 3000), at + 3000)),
    null,
  );
  assert.ok(
    currentProductionPlan(accept(reconnected, frame(publish(at + 3000), at + 3000), at + 3000)),
  );
});

test('the planner accepts a fresh station- and metric-matched forecast at warning or critical severity', () => {
  const forecast = {
    metric: 'vibrationH',
    model: 'Edge model',
    minSeconds: 3600,
    maxSeconds: 7200,
  };
  const s = accept(
    live(),
    frame(null, at, {
      P1: { vibrationH: 3.3, failureForecast: forecast },
      P2: { vibrationH: 5.4, failureForecast: { ...forecast, minSeconds: 1800 } },
    }),
    at,
  );
  const now = { ...s, now: at + 375 };
  assert.deepEqual(planningFailureWindow(now, 'P1', 'vibrationH', 'medium'), {
    minSeconds: 3599.625,
    maxSeconds: 7199.625,
  });
  assert.equal(planningFailureWindow(now, 'P2', 'vibrationH', 'high')?.minSeconds, 1799.625);
  assert.equal(planningFailureWindow(now, 'P1', 'vibrationV', 'medium'), null);
  assert.equal(planningFailureWindow(now, 'P1', 'vibrationH', 'high'), null);
  assert.equal(
    planningFailureWindow({ ...now, link: 'Disconnected' }, 'P1', 'vibrationH', 'medium'),
    null,
  );
  assert.equal(
    planningFailureWindow({ ...now, lastDisconnect: at }, 'P1', 'vibrationH', 'medium'),
    null,
  );
  const newModelOnly = accept(
    { ...now, lastDisconnect: at + 500 },
    frame(null, at + 600, { P1: { failureForecast: forecast } }),
    at + 600,
  );
  assert.equal(planningFailureWindow(newModelOnly, 'P1', 'vibrationH', 'medium'), null);
  const stale = accept(s, frame(null, at + 9000, { P1: { vibrationH: 3.4 } }), at + 9000);
  assert.equal(planningFailureWindow(stale, 'P1', 'vibrationH', 'medium'), null);
  const outOfRange = accept(
    s,
    frame(null, at + 500, {
      P1: { failureForecast: { ...forecast, maxSeconds: Number.MAX_VALUE } },
    }),
    at + 500,
  );
  assert.equal(planningFailureWindow(outOfRange, 'P1', 'vibrationH', 'medium'), null);
  const revoked = accept(s, frame(null, at + 500, { P1: { failureForecast: null } }), at + 500);
  assert.equal(planningFailureWindow(revoked, 'P1', 'vibrationH', 'medium'), null);
});

test('modelled P1 simulation windows apply at medium and high without supplying a live calendar', () => {
  const simulation = {
    ...empty('simulation', at),
    simulationForecast: { minSeconds: 50, maxSeconds: 70 },
  };
  const sample = (value: number) => ({ value, time: at });
  const medium = {
    ...simulation,
    now: at + 125,
    readings: { P1: { vibrationH: sample(3.3) }, P2: { vibrationH: sample(3.3) } },
  };
  assert.deepEqual(planningFailureWindow(medium, 'P1', 'vibrationH', 'medium'), {
    minSeconds: 49.875,
    maxSeconds: 69.875,
  });
  assert.equal(planningFailureWindow(medium, 'P2', 'vibrationH', 'medium'), null);
  assert.equal(currentProductionPlan(medium), null);
  const high = { ...medium, readings: { P1: { vibrationH: sample(5.2) } } };
  assert.deepEqual(planningFailureWindow(high, 'P1', 'vibrationH', 'high'), {
    minSeconds: 49.875,
    maxSeconds: 69.875,
  });
});
