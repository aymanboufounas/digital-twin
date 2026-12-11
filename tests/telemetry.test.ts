import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accept, empty, read, operating, stationStatus } from '../src/data/telemetry';
import { Simulator } from '../src/data/simulation';
import { level, machine, stations } from '../src/config/sensors';
import { adapt } from '../bridge/protocol.mjs';
const time = Date.UTC(2026, 10, 26, 12);
const live = () => ({ ...empty('live', time), link: 'Online' as const });
const msg = (sensors: unknown, t = time) => ({
  machineId: 'P-101',
  source: 'live',
  timestamp: new Date(t).toISOString(),
  sensors,
});
test('partial, out-of-order, explicit null, stale and disconnected values', () => {
  const a = accept(live(), msg({ M1: { vibrationH: 1.2, temperature: 47 } }), time);
  const b = accept(a, msg({ M1: { vibrationH: 3.1 } }, time + 4000), time + 4000);
  const c = accept(b, msg({ M1: { vibrationH: 9 } }, time - 1000), time + 4000);
  assert.equal(read(c, 'M1', 'vibrationH'), 3.1);
  assert.equal(stationStatus(c, 'M1'), 'Warning');
  assert.equal(read({ ...c, now: time + 9000 }, 'M1', 'temperature'), undefined);
  assert.equal(read({ ...c, now: time + 9000 }, 'M1', 'vibrationH'), 3.1);
  assert.equal(read({ ...c, link: 'Disconnected' }, 'M1', 'vibrationH'), undefined);
  assert.equal(
    read(
      accept(c, msg({ M1: { vibrationH: null } }, time + 6000), time + 6000),
      'M1',
      'vibrationH',
    ),
    undefined,
  );
});
test('requires the asset, source, typed numeric values and valid sample times', () => {
  const s = live();
  for (const m of [
    { ...msg({}), machineId: 'X' },
    { ...msg({ M1: { temperature: 55 } }), source: 'simulation' },
    msg({ M1: { temperature: 'bad' } }),
    msg({ M1: { temperature: 55, timestamp: 'yesterday' } }),
    msg({ M1: { temperature: 55 } }, time + 50000),
  ])
    assert.equal(accept(s, m, time), s);
  assert.equal(operating(s), 'Unknown');
  assert.equal(stationStatus(s, 'M1'), 'Offline');
});
test('derived quantities use actual prerequisites and the oldest input timestamp', () => {
  const s = accept(
    live(),
    msg({
      pump: { suctionPressure: 0.8, dischargePressure: 4.2, flowRate: 150, head: 900 },
      motor: { voltage: 400, current: 62 },
    }),
    time,
  );
  assert.ok(Math.abs(read(s, 'FT1', 'hydraulicPower')! - 14.1666667) < 0.0001);
  assert.ok(Math.abs(read(s, 'PT2', 'head')! - 34.741) < 0.02);
  assert.equal(read(s, 'VT1', 'voltage23'), undefined);
  assert.equal(read(s, 'FT1', 'efficiency'), undefined);
  const h = accept(s, msg({ PT2: { dischargePressure: 4.3 } }, time + 9000), time + 9000);
  assert.equal(read(h, 'PT2', 'head'), undefined);
});
test('all stations run offline with correlated physics; injected wear, stop and cooling', () => {
  const sim = new Simulator();
  let t = time,
    s = accept(empty('simulation', t), sim.step(1, t), t);
  for (const st of stations)
    for (const key of st.keys) assert.notEqual(read(s, st.id, key), undefined, st.id + ' ' + key);
  assert.equal(operating(s), 'Running');
  assert.ok(Math.abs(read(s, 'FT1', 'efficiency')! - 76) < 0.0001);
  sim.scenario = 'Rising vibration';
  for (let i = 0; i < 18; i++) {
    t += 1000;
    s = accept(s, sim.step(1, t), t);
  }
  assert.equal(stationStatus(s, 'P1'), 'Critical');
  const temp = read(s, 'WT1', 'windingTemperature')!;
  sim.run = false;
  for (let i = 0; i < 10; i++) {
    t += 1000;
    s = accept(s, sim.step(1, t), t);
  }
  assert.equal(read(s, 'RPM1', 'rpm'), 0);
  assert.equal(read(s, 'FT1', 'flowRate'), 0);
  assert.equal(operating(s), 'Stopped');
  assert.ok(read(s, 'WT1', 'windingTemperature')! < temp);
  assert.equal(read(s, 'FT1', 'efficiency'), undefined);
  assert.equal(machine.ratedKW, 37);
});
test('illustrative threshold boundaries are explicit', () => {
  assert.deepEqual(
    [1.39, 1.4, 2.8, 4.5, 4.51].map((v) => level('vibrationH', v)),
    ['Normal', 'Acceptable', 'Warning', 'Warning', 'Critical'],
  );
});
test('MQTT station updates preserve acquisition time and reject unrelated topics', () => {
  const stamp = new Date(time).toISOString();
  assert.deepEqual(
    adapt('plant/P-101/M1', { timestamp: stamp, temperature: 44 }),
    msg({ M1: { temperature: 44 } }),
  );
  assert.equal(adapt('plant/P-102/M1', { timestamp: stamp, temperature: 44 }), null);
  assert.equal(
    adapt('plant/P-101/M1', { source: 'simulation', timestamp: stamp, temperature: 44 }),
    null,
  );
});
