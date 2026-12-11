import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessRisk } from '../src/data/risk';
import { Simulator } from '../src/data/simulation';
import { accept, empty, type Snapshot, type Values } from '../src/data/telemetry';
import { machine } from '../src/config/sensors';

const start = Date.UTC(2026, 10, 27);
function live(sensors: Values, t = start): Snapshot {
  const snap = { ...empty('live', t), link: 'Online' as const };
  return accept(
    snap,
    { machineId: machine.id, source: 'live', timestamp: new Date(t).toISOString(), sensors },
    t,
  );
}
const p1 = { station: 'P1' } as const;

test('risk tiers preserve configured boundaries; low requires all applicable signals', () => {
  const readings = { vibrationH: 1, vibrationV: 1, vibrationA: 1, temperature: 45 };
  for (const [value, expected] of [
    [1.4, 'low'],
    [2.8, 'medium'],
    [4.5, 'medium'],
    [4.51, 'high'],
  ] as const) {
    const result = assessRisk(live({ P1: { ...readings, vibrationH: value } }), p1);
    assert.equal(result.level, expected);
    assert.equal(result.forecast, null);
  }
  assert.equal(assessRisk(live({ P1: readings })).level, 'unknown');
  assert.equal(assessRisk(live({ P1: { ...readings, vibrationH: -1 } }), p1).level, 'unknown');
  assert.equal(assessRisk(live({ WT1: { windingTemperature: -300 } })).level, 'unknown');
  assert.equal(
    assessRisk(live({ PT1: { suctionPressure: 4.2 } }), { part: 'inlet' }).level,
    'unknown',
  );
});

test('pick the worst fresh measurement, retaining its station and actual component', () => {
  const snap = live({
    ST1: { sealTemperature: 92 },
    P1: { temperature: 95 },
    WT1: { windingTemperature: 107 },
  });
  assert.deepEqual(assessRisk(snap), {
    level: 'high',
    driver: { station: 'ST1', part: 'volute', metric: 'sealTemperature', value: 92 },
    forecast: null,
  });
  assert.equal(assessRisk(snap, { part: 'bearings' }).driver?.station, 'P1');
  assert.equal(assessRisk(snap, { part: 'motor' }).level, 'medium');
  assert.equal(assessRisk(snap, { part: 'base' }).driver, null);
  assert.equal(assessRisk({ ...snap, now: start + machine.staleMs + 1 }).level, 'unknown');
  assert.equal(assessRisk({ ...snap, link: 'Disconnected' }).level, 'unknown');
  const withFresh = live({ WT1: { windingTemperature: 70 } }, start + 9000);
  assert.equal(
    assessRisk({
      ...snap,
      now: start + 9000,
      readings: { ...snap.readings, ...withFresh.readings },
    }).level,
    'unknown',
  );
});

test('illustrative failure window contains the actual first simulated end-point crossing', () => {
  const sim = new Simulator();
  let t = start;
  let snap = empty('simulation', t);
  const sample = (seconds: number) => {
    t += seconds * 1000;
    snap = { ...accept(snap, sim.step(seconds, t), t), simulationForecast: sim.failureWindow };
    return assessRisk(snap);
  };
  assert.equal(sample(60).level, 'low');
  sim.scenario = 'Rising vibration';
  const warning = sample(8);
  assert.equal(warning.level, 'medium');
  assert.equal(warning.forecast, null);
  assert.ok(sim.failureWindow && sim.failureWindow.minSeconds > 0);
  const risk = sample(8);
  assert.equal(risk.level, 'high');
  assert.equal(risk.driver?.station, 'P1');
  assert.equal(risk.driver?.metric, 'vibrationH');
  const initial = risk.forecast!;
  assert.ok(initial.minSeconds > 60 && initial.minSeconds < initial.maxSeconds);
  const followup = sample(20).forecast!;
  assert.ok(Math.abs(initial.minSeconds - 20 - followup.minSeconds) <= 1);
  assert.ok(Math.abs(initial.maxSeconds - 20 - followup.maxSeconds) <= 1);
  let elapsed = 20;
  while (snap.readings.P1!.vibrationH!.value! < 5.1 && elapsed <= initial.maxSeconds + 2) {
    sample(1);
    elapsed++;
  }
  assert.ok(initial.minSeconds <= elapsed && elapsed <= initial.maxSeconds);
  assert.deepEqual(assessRisk(snap).forecast, { minSeconds: 0, maxSeconds: 0 });
  sim.scenario = 'Nominal load';
  assert.equal(sample(1).forecast, null);
});

test('suppress forecasts on stop, stale data, another fault, and live frames', () => {
  const sim = new Simulator();
  sim.scenario = 'Rising vibration';
  const t = start + 20000;
  const snap = {
    ...accept(empty('simulation', t), sim.step(20, t), t),
    simulationForecast: sim.failureWindow,
  };
  assert.ok(assessRisk(snap).forecast);
  assert.equal(assessRisk({ ...snap, now: t + machine.staleMs + 1 }).forecast, null);
  assert.equal(
    assessRisk({
      ...snap,
      readings: { ...snap.readings, WT1: { windingTemperature: { time: t, value: 125 } } },
    }).forecast,
    null,
  );
  const fromLive = { ...live({ P1: { vibrationH: 9 } }), simulationForecast: sim.failureWindow };
  assert.equal(assessRisk(fromLive).level, 'high');
  assert.equal(assessRisk(fromLive).forecast, null);
  sim.run = false;
  assert.equal(sim.failureWindow, null);
});

const upstream = {
  metric: 'vibrationH' as const,
  model: 'Bearing model v2',
  minSeconds: 120,
  maxSeconds: 300,
};
const frame = (sensors: unknown, t = start) => ({
  machineId: machine.id,
  source: 'live',
  timestamp: new Date(t).toISOString(),
  sensors,
});

test('a named upstream range applies to its high station and metric only and ages from acquisition', () => {
  const t = start + 2000;
  const snap = accept(
    live({}),
    frame(
      {
        P1: {
          vibrationH: 7,
          failureForecast: { ...upstream, model: '  Bearing model v2  ' },
          timestamp: new Date(start).toISOString(),
        },
        M1: { vibrationH: 5 },
      },
      t,
    ),
    t,
  );
  const result = assessRisk(snap);
  assert.deepEqual(result.forecast, { minSeconds: 118, maxSeconds: 298 });
  assert.equal(result.forecastModel, 'Bearing model v2');
  assert.equal(assessRisk(snap, { station: 'M1' }).forecast, null);
  assert.equal(assessRisk(accept(snap, frame({ P1: { temperature: 160 } }, t), t)).forecast, null);
  assert.equal(assessRisk(accept(snap, frame({ M1: { vibrationH: 12 } }, t), t)).forecast, null);
  assert.equal(
    assessRisk(accept(snap, frame({ P1: { vibrationH: 4.5 } }, t), t), p1).forecast,
    null,
  );
  assert.equal(assessRisk({ ...snap, link: 'Disconnected' }).forecast, null);
  const tLater = start + machine.staleMs + 1;
  const refreshedReading = accept(snap, frame({ P1: { vibrationH: 7 } }, tLater), tLater);
  assert.equal(assessRisk(refreshedReading).level, 'high');
  assert.equal(assessRisk(refreshedReading).forecast, null);
  const short = live({
    P1: { vibrationH: 6, failureForecast: { ...upstream, minSeconds: 0, maxSeconds: 1 } },
  });
  assert.deepEqual(assessRisk({ ...short, now: start + 2000 }).forecast, {
    minSeconds: 0,
    maxSeconds: 0,
  });
  const sim = accept(
    empty('simulation', t),
    { ...frame({ P1: { vibrationH: 7, failureForecast: upstream } }, t), source: 'simulation' },
    t,
  );
  assert.equal(assessRisk(sim).forecast, null);
});

test('malformed forecasts do not replace valid ranges; revocation survives late packets and replay', () => {
  const snap = live({ P1: { vibrationH: 6, failureForecast: upstream } });
  for (const bad of [
    [],
    {},
    { ...upstream, model: '' },
    { ...upstream, model: 'a'.repeat(97) },
    { ...upstream, model: 'east\nfloor' },
    { ...upstream, model: 91 },
    { ...upstream, minSeconds: -1 },
    { ...upstream, maxSeconds: Infinity },
    { ...upstream, minSeconds: NaN },
    { ...upstream, maxSeconds: '300' },
    { ...upstream, maxSeconds: 119 },
    { ...upstream, metric: 'windingTemperature' },
    { ...upstream, metric: 'accelerationRms' },
  ]) {
    const next = accept(snap, frame({ P1: { failureForecast: bad } }, start + 1), start + 1);
    assert.equal(next, snap);
  }
  const updated = accept(
    snap,
    frame({ P1: { failureForecast: { ...upstream, model: 'New model' } } }, start + 2),
    start + 2,
  );
  const older = accept(updated, frame({ P1: { failureForecast: null } }, start + 1), start + 2);
  assert.equal(assessRisk(older).forecastModel, 'New model');
  const cleared = accept(updated, frame({ P1: { failureForecast: null } }, start + 3), start + 3);
  assert.equal(assessRisk(cleared).forecast, null);
  for (const t of [start + 2, start + 3]) {
    assert.equal(
      assessRisk(accept(cleared, frame({ P1: { failureForecast: upstream } }, t), start + 3))
        .forecast,
      null,
    );
  }
  const reconnect = { ...snap, liveForecasts: undefined, lastDisconnect: start + 4 };
  const received = (t: number) =>
    accept(reconnect, frame({ P1: { failureForecast: upstream } }, t), start + 5);
  assert.equal(assessRisk(received(start + 4)).forecast, null);
  assert.equal(assessRisk(received(start + 5)).forecastModel, upstream.model);
});

test('both MQTT wire forms preserve the forecast and its clear operation', async () => {
  const { adapt } = await import('../bridge/protocol.mjs');
  const station = { vibrationH: 7, failureForecast: upstream };
  for (const [topic, packet] of [
    ['plant/P-101/P1', { ...station, timestamp: new Date(start).toISOString() }],
    ['plant/P-101/telemetry', frame({ P1: station })],
  ] as const) {
    const snap = accept(live({}), adapt(topic, packet), start);
    assert.equal(assessRisk(snap).forecastModel, upstream.model);
    assert.deepEqual(assessRisk(snap).forecast, { minSeconds: 120, maxSeconds: 300 });
    const clear = adapt('plant/P-101/P1', {
      failureForecast: null,
      timestamp: new Date(start + 1).toISOString(),
    });
    assert.equal(assessRisk(accept(snap, clear, start + 1)).forecast, null);
  }
});
