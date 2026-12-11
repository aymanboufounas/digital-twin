import * as T from 'three';
import {
  byId,
  colors,
  stations,
  partNames,
  type Part,
  type Mode,
  type SensorId,
  type Vec,
} from '../config/sensors';
import { assessRisk } from '../data/risk';
import type { InspectionSurface } from './inspection';
import { electricMotor, coupling } from './motor';
import { pumpHousing, pipes, baseplate } from './pump';
import { box, cylinder, mat, torus } from './geometry';
import { operating, read, stationStatus, type Snapshot } from '../data/telemetry';
const pieces = Object.keys(partNames) as Part[];
const separation: Record<Part, Vec> = {
  base: [0, -0.06, 0],
  fan: [-0.42, 0.08, 0],
  motor: [-0.16, 0.14, 0],
  drive: [0.02, 0.1, 0],
  guard: [-0.035, 0.47, -0.09],
  bearings: [0.16, 0.12, 0],
  volute: [0.34, 0.14, 0],
  inlet: [0.63, 0.15, 0],
  outlet: [0.38, 0.43, 0],
};
export function createAssembly() {
  const root = new T.Group();
  root.name = 'P-101 · pump and motor';
  const groups = {} as Record<Part, T.Group>;
  for (const k of pieces) {
    const p = new T.Group();
    p.name = partNames[k];
    p.userData.part = k;
    root.add(p);
    groups[k] = p;
  }
  baseplate(groups.base);
  electricMotor(groups.motor, groups.fan);
  coupling(groups.drive, groups.guard);
  pumpHousing(groups.bearings, groups.volute);
  const paths = pipes(groups.inlet, groups.outlet);
  const anchors = {} as Record<SensorId, T.Object3D>;
  const indicators = new Map<SensorId, T.MeshBasicMaterial>();
  const lens = new T.SphereGeometry(0.009, 10, 7);
  for (const s of stations) {
    const p = new T.Group();
    p.name = s.id + ' · ' + s.name;
    p.userData.sensor = s.id;
    p.position.set(...s.at);
    groups[s.part].add(p);
    if (s.id.startsWith('PT')) {
      cylinder(p, 'Impulse connection', [0, 0, 0], 0.01, 0.073, mat.brass, 'y');
      cylinder(p, 'Hex process fitting', [0, 0.029, 0], 0.024, 0.029, mat.iron, 'y', 0.024, 6);
      box(p, 'Transmitter head', [0, 0.067, 0], [0.063, 0.048, 0.049], mat.teal, 0.009);
      cylinder(p, 'Transmitter dial', [0, 0.067, 0.026], 0.019, 0.006, mat.silver, 'z');
    } else if (s.id === 'CT1' || s.id === 'VT1') {
      box(p, 'Electrical transducer', [0, 0.014, 0], [0.048, 0.032, 0.036], mat.rubber, 0.004);
      box(p, 'Channel identifier', [0, 0.03, 0], [0.032, 0.004, 0.018], mat.teal);
    } else {
      cylinder(p, 'Measurement stud', [0, 0.008, 0], 0.019, 0.024, mat.brass, 'y', 0.019, 6);
      cylinder(p, 'Sensor body', [0, 0.029, 0], 0.014, 0.029, mat.steel, 'y');
      torus(p, 'Insulation collar', [0, 0.04, 0], 0.014, 0.003, mat.teal, 'y');
      cylinder(p, 'Connector boot', [0, 0.049, 0], 0.009, 0.017, mat.rubber, 'y');
    }
    const a = new T.Object3D();
    a.name = s.id + ' label anchor';
    a.userData.location = s.name;
    a.position.y = s.id.startsWith('PT') ? 0.09 : s.id === 'CT1' || s.id === 'VT1' ? 0.038 : 0.061;
    p.add(a);
    anchors[s.id] = a;
    const lamp = new T.MeshBasicMaterial({ color: colors.Offline, toneMapped: false });
    const marker = new T.Mesh(lens, lamp);
    marker.name = s.id + ' status indicator';
    a.add(marker);
    indicators.set(s.id, lamp);
    const hit = new T.Mesh(
      new T.SphereGeometry(0.033, 10, 8),
      new T.MeshBasicMaterial({ visible: false }),
    );
    hit.name = s.id + ' selection target';
    hit.position.copy(a.position);
    hit.userData.sensor = s.id;
    p.add(hit);
  }
  const rotors: T.Group[] = [];
  const inspectionPoints = new Map<SensorId, Partial<Record<InspectionSurface, T.Object3D>>>();
  const inserts: { region: T.Object3D; home: T.Vector3; travel: T.Vector3; tilt: number }[] = [];
  const entries: {
    part: Part;
    original: T.MeshStandardMaterial;
    display: T.MeshStandardMaterial;
    shell: boolean;
    channel: SensorId | null;
    surface: InspectionSurface | null;
  }[] = [];
  const voluteShell = groups.volute.getObjectByName('Spiral volute casting')!;
  for (const part of pieces) {
    const variants = new Map<string, T.MeshStandardMaterial>();
    groups[part].traverse((o) => {
      if (o.userData.rotates) rotors.push(o as T.Group);
      const { inspectionStation, inspectionSurface, explodedOffset } = o.userData;
      if (inspectionStation && inspectionSurface) {
        const points = inspectionPoints.get(inspectionStation) ?? {};
        const anchor = o.getObjectByName(
          inspectionStation + ' ' + inspectionSurface + ' inspection anchor',
        )!;
        points[inspectionSurface as InspectionSurface] = anchor;
        inspectionPoints.set(inspectionStation, points);
        if (explodedOffset)
          inserts.push({
            region: o,
            home: o.position.clone(),
            travel: new T.Vector3(...(explodedOffset as Vec)),
            tilt: o.getObjectByName('Bearing outer race') ? -0.64 : 0,
          });
      }
      if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return;
      const original = o.material;
      let parent: T.Object3D | null = o,
        shell = false,
        channel: SensorId | null = null,
        surface: InspectionSurface | null = null;
      while (parent && parent !== root) {
        if (parent.userData.shell) shell = true;
        if (parent.userData.inspectionStation) {
          channel = parent.userData.inspectionStation;
          surface = parent.userData.inspectionSurface;
        }
        if (parent.userData.sensor) channel = parent.userData.sensor;
        parent = parent.parent;
      }
      const key = original.uuid + String(shell) + (channel ?? '') + (surface ?? '');
      let display = variants.get(key);
      if (!display) {
        display = original.clone();
        variants.set(key, display);
        entries.push({ part, original, display, shell, channel, surface });
      }
      o.material = display;
    });
  }
  const water = new T.MeshBasicMaterial({ color: '#66d9d3' }),
    positions = paths.map((path) => {
      const particles = new T.InstancedMesh(new T.SphereGeometry(0.008, 8, 6), water, 10);
      particles.name = 'Flow tracers';
      particles.frustumCulled = false;
      path.parent.add(particles);
      return particles;
    });
  const dummy = new T.Object3D(),
    point = new T.Vector3(),
    offset = new T.Vector3();
  let phase = 0,
    rotation = 0,
    speed = 0,
    spread = 0;
  function tick(dt: number, s: Snapshot, mode: Mode, amplified: boolean) {
    const stopped = operating(s) === 'Stopped';
    const target = stopped ? 0 : (read(s, 'RPM1', 'rpm') ?? 0);
    speed = T.MathUtils.damp(speed, target, 8, dt);
    if (target === 0 && speed < 0.5) speed = 0;
    rotation = (rotation + (speed * dt * Math.PI) / 30) % (2 * Math.PI);
    rotors.forEach((r) => (r.rotation.x = rotation));
    const flow = stopped ? 0 : (read(s, 'FT1', 'flowRate') ?? 0);
    phase = (phase + (dt * flow) / 260) % 1;
    paths.forEach((path, i) => {
      for (let n = 0; n < 10; n++) {
        path.curve.getPointAt((phase + n / 10 + path.offset) % 1, point);
        dummy.position.copy(point);
        dummy.position.z += 0.013 * Math.sin(n * 2);
        dummy.scale.set(1.8, 0.82, 0.82);
        dummy.updateMatrix();
        positions[i].setMatrixAt(n, dummy.matrix);
      }
      positions[i].instanceMatrix.needsUpdate = true;
      positions[i].visible = flow !== 0;
    });
    spread = T.MathUtils.damp(spread, mode === 'Exploded' ? 1 : 0, 5, dt);
    for (const k of pieces) {
      offset.fromArray(separation[k]);
      groups[k].position.copy(offset).multiplyScalar(spread);
    }
    for (const { region, home, travel, tilt } of inserts) {
      region.position.copy(home).addScaledVector(travel, spread);
      region.rotation.y = tilt * spread;
    }
    voluteShell.position.set(0.16 * spread, 0, -0.26 * spread);
    const displacement = read(s, 'P1', 'displacement') ?? 0;
    root.position.y = (amplified ? 1350 : 1) * displacement * 0.5e-6 * Math.sin(rotation);
  }
  const cold = new T.Color('#326bc7'),
    mid = new T.Color('#36c4af'),
    warm = new T.Color('#ffc04e'),
    hot = new T.Color('#ef5348'),
    color = new T.Color();
  function activeSurface(mode: Mode): InspectionSurface {
    return mode === 'Exploded' || mode === 'X-ray' ? 'internal' : 'housing';
  }
  function faultAnchor(station: SensorId, mode: Mode) {
    return inspectionPoints.get(station)?.[activeSurface(mode)] ?? anchors[station];
  }
  function appearance(mode: Mode, selected: Part | null, s: Snapshot) {
    const alerts = new Map<SensorId, 'medium' | 'high'>();
    for (const station of inspectionPoints.keys()) {
      const { level } = assessRisk(s, { station });
      if (level === 'medium' || level === 'high') alerts.set(station, level);
    }
    const active = activeSurface(mode);
    indicators.forEach((lamp, id) => lamp.color.set(colors[stationStatus(s, id)]));
    const temp: Partial<Record<Part, number | undefined>> = {
      motor: read(s, 'WT1', 'windingTemperature'),
      fan: read(s, 'M1', 'temperature'),
      drive: read(s, 'M2', 'temperature'),
      bearings: read(s, 'P1', 'temperature'),
      volute: read(s, 'ST1', 'sealTemperature'),
      inlet: read(s, 'FT1', 'fluidTemperature'),
      outlet: read(s, 'FT1', 'fluidTemperature'),
    };
    for (const { part, display, original, shell, channel, surface } of entries) {
      display.color.copy(original.color);
      display.emissive.set(0);
      display.metalness = original.metalness;
      if (mode === 'Thermal' && part !== 'base' && part !== 'guard') {
        const thermalKey = channel
          ? byId[channel].keys.find((k) => k.toLowerCase().includes('temperature'))
          : undefined;
        const t = channel && thermalKey ? read(s, channel, thermalKey) : temp[part];
        if (t === undefined) display.color.set('#65727b');
        else {
          const v = T.MathUtils.clamp((t - 20) / 70, 0, 1) * 3;
          display.color
            .copy(v < 1 ? cold : v < 2 ? mid : warm)
            .lerp(v < 1 ? mid : v < 2 ? warm : hot, Math.min((v % 1) + (v === 3 ? 1 : 0), 1));
        }
        display.metalness = 0.15;
        display.emissive.copy(display.color).multiplyScalar(0.16);
      }
      const risk = channel && surface === active ? alerts.get(channel) : undefined;
      if (risk) {
        const signal = color.set(risk === 'high' ? colors.Critical : colors.Warning);
        if (mode !== 'Thermal') display.color.copy(signal);
        display.emissive.copy(signal).multiplyScalar(0.55);
        display.metalness = Math.min(display.metalness, 0.28);
        display.userData.riskLevel = risk;
      } else {
        delete display.userData.riskLevel;
        if (selected === part) display.emissive.add(color.set('#137885').multiplyScalar(0.3));
      }
      const ghost = mode === 'X-ray' && (shell || part === 'inlet' || part === 'outlet');
      const transparent = ghost || original.transparent;
      if (display.transparent !== transparent) display.needsUpdate = true;
      display.transparent = transparent;
      display.opacity = ghost ? 0.14 : original.opacity;
      display.depthWrite = ghost ? false : original.depthWrite;
    }
  }
  function resolve(object: T.Object3D, world: T.Vector3): { part: Part; id: SensorId } | null {
    let p: T.Object3D | null = object,
      id: SensorId | undefined,
      part: Part | undefined;
    while (p) {
      if (!id) id = p.userData.sensor ?? p.userData.inspectionStation;
      if (p.userData.part) part = p.userData.part;
      p = p.parent;
    }
    if (!part) return null;
    if (id) return { id, part };
    let candidates = stations.filter((s) => s.part === part);
    if (!candidates.length) candidates = part === 'guard' ? [byId.RPM1] : stations;
    const closest = candidates.reduce((a, b) =>
      anchors[a.id].getWorldPosition(new T.Vector3()).distanceToSquared(world) <
      anchors[b.id].getWorldPosition(new T.Vector3()).distanceToSquared(world)
        ? a
        : b,
    );
    return { id: closest.id, part };
  }
  function dispose() {
    const gs = new Set<T.BufferGeometry>(),
      ms = new Set<T.Material>(),
      ts = new Set<T.Texture>();
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        gs.add(o.geometry);
        ms.add(o.material as T.Material);
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    entries.forEach((e) => ms.add(e.original));
    ms.forEach((m) => {
      if (m instanceof T.MeshStandardMaterial && m.map) ts.add(m.map);
      m.dispose();
    });
    ts.forEach((t) => t.dispose());
    gs.forEach((g) => g.dispose());
  }
  return { root, groups, anchors, faultAnchor, tick, appearance, resolve, dispose };
}
export type Assembly = ReturnType<typeof createAssembly>;
