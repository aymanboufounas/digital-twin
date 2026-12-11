import { useSyncExternalStore } from 'react';
import { type Key, type SensorId } from '../config/sensors';
import { accept, empty, read, type Snapshot, type Source } from './telemetry';
import { Simulator, type Scenario } from './simulation';
export const trends: [SensorId, Key][] = [
  ['RPM1', 'rpm'],
  ['CT1', 'activePower'],
  ['PT2', 'dischargePressure'],
  ['FT1', 'flowRate'],
  ['RPM1', 'frequency'],
  ['P1', 'vibrationH'],
  ['P1', 'temperature'],
];
export type TracePoint = { time: number; value: number | undefined };
export class Feed {
  private state: Snapshot = empty('simulation');
  private listeners = new Set<() => void>();
  private sim = new Simulator();
  private ticker?: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private socket: WebSocket | null = null;
  private generation = 0;
  private lastTick = Date.now();
  private traces = new Map<string, TracePoint[]>();
  endpoint = 'ws://localhost:8787';
  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get scenario() {
    return this.sim.scenario;
  }
  get commanded() {
    return this.sim.run;
  }
  setScenario = (value: Scenario) => {
    this.sim.scenario = value;
    this.publish({ ...this.state, simulationForecast: this.sim.failureWindow });
  };
  setRunning = (value: boolean) => {
    if (this.state.source === 'simulation') {
      this.sim.run = value;
      this.publish({ ...this.state, simulationForecast: this.sim.failureWindow });
    }
  };
  trace(id: SensorId, key: Key, seconds = 60) {
    return (this.traces.get(id + '.' + key) ?? []).filter((p) => p.time >= this.state.now - seconds * 1000);
  }
  private record() {
    const { now } = this.state;
    for (const [id, key] of trends) {
      const ident = id + '.' + key,
        pts = this.traces.get(ident) ?? [];
      const point = { time: now, value: read(this.state, id, key) };
      if (pts.length && Math.floor(pts[pts.length - 1].time / 1000) === Math.floor(now / 1000))
        pts[pts.length - 1] = point;
      else pts.push(point);
      while (pts.length && pts[0].time < now - 900000) pts.shift();
      this.traces.set(ident, pts);
    }
  }
  private publish(next: Snapshot) {
    this.state = next;
    this.record();
    for (const l of this.listeners) l();
  }
  private ingest(msg: unknown, now = Date.now()) {
    const next = accept(this.state, msg, now);
    if (next !== this.state)
      this.publish(
        next.source === 'simulation'
          ? { ...next, simulationForecast: this.sim.failureWindow }
          : next,
      );
  }
  start(source: Source = 'simulation', endpoint = this.endpoint) {
    this.stop();
    this.endpoint = endpoint;
    this.lastTick = Date.now();
    this.traces.clear();
    this.state = empty(source, this.lastTick);
    if (source === 'simulation') {
      this.sim = new Simulator();
      for (let ago = 59; ago >= 0; ago--) {
        const t = this.lastTick - ago * 1000;
        this.ingest(this.sim.step(1, t), t);
      }
    } else {
      this.publish(this.state);
      this.open(endpoint, this.generation, 0);
    }
    this.ticker = setInterval(() => {
      const now = Date.now(),
        dt = Math.max(0, (now - this.lastTick) / 1000);
      this.lastTick = now;
      if (source === 'simulation') this.ingest(this.sim.step(dt, now), now);
      else this.publish({ ...this.state, now });
    }, 1000);
  }
  private open(endpoint: string, gen: number, attempt: number) {
    if (gen !== this.generation) return;
    this.publish({ ...this.state, now: Date.now(), link: 'Connecting' });
    const again = () => {
      if (gen !== this.generation) return;
      const now = Date.now();
      this.publish({
        ...this.state,
        now,
        link: 'Disconnected',
        liveForecasts: undefined,
        lastDisconnect: now,
      });
      this.retry = setTimeout(
        () => this.open(endpoint, gen, attempt + 1),
        Math.min(15000, 800 * 2 ** Math.min(attempt, 5)),
      );
    };
    let ws: WebSocket;
    try {
      ws = new WebSocket(endpoint);
    } catch {
      again();
      return;
    }
    this.socket = ws;
    ws.onopen = () => {
      if (gen === this.generation) {
        attempt = 0;
        this.publish({ ...this.state, now: Date.now(), link: 'Online' });
      }
    };
    ws.onmessage = (e) => {
      if (gen !== this.generation || typeof e.data !== 'string' || e.data.length > 65536) return;
      try {
        this.ingest(JSON.parse(e.data));
      } catch {
        /* A malformed frame cannot displace the last valid sample. */
      }
    };
    ws.onerror = () => ws.close();
    ws.onclose = again;
  }
  stop() {
    this.generation++;
    clearInterval(this.ticker);
    clearTimeout(this.retry);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }
  }
}
export const feed = new Feed();
export const useFeed = () => useSyncExternalStore(feed.subscribe, feed.get, feed.get);
