import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { XROrigin, useXR } from '@react-three/xr';
import * as T from 'three';
import {
  byId,
  colors,
  format,
  metrics,
  modes,
  stations,
  type SensorId,
  type Vec,
} from '../config/sensors';
import { feed, useFeed } from '../data/store';
import { scenarios } from '../data/simulation';
import { read, stationStatus, operating } from '../data/telemetry';
import { factoryEntrance, type SpatialProps } from '../viewer/state';
import { inAisle } from '../viewer/factoryFloor';
import type { Assembly } from '../model/assembly';
import { button, buttonAt, clear, ink, sign, type Sign } from './sign';
import { createRiskReadout, drawRisk } from './riskReadout';
import { assessRisk } from '../data/risk';
import { planMaintenance } from '../data/maintenance';
import { createMaintenanceDisplay, drawMaintenance } from './maintenanceDisplay';
const offsets: Record<SensorId, Vec> = {
  M1: [-0.2, 0.3, -0.12],
  M2: [-0.17, 0.17, 0.4],
  P1: [-0.06, 0.36, -0.31],
  P2: [0.21, 0.16, 0.41],
  PT1: [0.3, 0.07, 0.12],
  PT2: [-0.12, 0.26, -0.12],
  FT1: [0.19, 0.19, 0.11],
  CT1: [0.05, 0.25, 0.19],
  VT1: [-0.24, 0.37, 0.02],
  WT1: [-0.25, 0.04, 0.34],
  RPM1: [-0.07, 0.16, 0.3],
  ST1: [0.22, -0.02, 0.37],
};
const floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
function stickAxis(value: number) {
  return Math.sign(value) * Math.max(0, (Math.abs(value) - 0.18) / 0.82);
}
export function InspectionWorld({
  asset,
  mode,
  setMode,
  selection,
  select,
}: SpatialProps & { asset: Assembly }) {
  const session = useXR((s) => s.session),
    rig = useRef<T.Group>(null),
    { gl } = useThree(),
    snap = useFeed();
  const risk = useMemo(() => assessRisk(snap), [snap]);
  const [planning, setPlanning] = useState(false);
  const [maintenancePage, setMaintenancePage] = useState(0);
  const [tablet, setTablet] = useState(false),
    [page, setPage] = useState(0),
    [tabletId, setTabletId] = useState<SensorId>('M1');
  const world = useMemo(() => {
    const root = new T.Group(),
      panels = stations.map((s) => {
        const panel = sign(520, 128, 0.29);
        panel.mesh.userData.sensor = s.id;
        root.add(panel.mesh);
        const line = new T.Line(
          new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
          new T.LineBasicMaterial({ color: '#6188af' }),
        );
        line.frustumCulled = false;
        root.add(line);
        return { id: s.id, panel, line };
      });
    const readout = createRiskReadout(root);
    const maintenance = createMaintenanceDisplay(root);
    const expanded = sign(690, 530, 0.48);
    root.add(expanded.mesh);
    root.name = 'VR factory inspection';
    const slate = sign(900, 720, 0.72);
    slate.mesh.name = 'Inspection tablet';
    slate.mesh.visible = false;
    slate.mesh.userData.sign = slate;
    root.add(slate.mesh);
    const rays = [0, 1].map(() => {
      const r = new T.Group();
      r.add(
        new T.Line(
          new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1)]),
          new T.LineBasicMaterial({ color: '#8bc4ff' }),
        ),
      );
      const landing = new T.Mesh(
        new T.RingGeometry(0.045, 0.06, 28),
        new T.MeshBasicMaterial({ color: '#8bc4ff', side: T.DoubleSide }),
      );
      landing.rotation.x = -Math.PI / 2;
      landing.visible = false;
      root.add(r, landing);
      return { beam: r, landing, nextHitCheck: 0, obstructionDistance: Infinity };
    });
    const surfaces = [
      slate.mesh,
      expanded.mesh,
      ...panels.map(({ panel }) => panel.mesh),
      asset.root,
    ];
    function firstSurface(ray: T.Raycaster) {
      if (maintenance.mesh.visible) return ray.intersectObject(maintenance.mesh, false)[0];
      const riskHit = ray.intersectObject(readout.panel.mesh, false)[0];
      if (riskHit?.uv && buttonAt(readout.panel, riskHit.uv)) return riskHit;
      return ray.intersectObjects(surfaces, true).find(({ object }) => {
        if (!(object instanceof T.Mesh)) return false;
        for (let parent: T.Object3D | null = object; parent; parent = parent.parent) {
          if (!parent.visible) return false;
        }
        return true;
      });
    }
    return { root, panels, expanded, slate, rays, firstSurface, readout, maintenance };
  }, [asset]);
  const cameraP = useRef(new T.Vector3()),
    local = useRef(new T.Vector3()),
    global = useRef(new T.Vector3()),
    matrix = useRef(new T.Matrix4()),
    rc = useRef(new T.Raycaster()),
    floorPoint = useRef(new T.Vector3()),
    facing = useRef(new T.Vector3()),
    right = useRef(new T.Vector3()),
    riskHeading = useRef<number | null>(null),
    wasTabletOpen = useRef(false),
    wasPlanning = useRef(false);
  const latest = useRef({ mode, setMode, select, page, planning, risk });
  latest.current = { mode, setMode, select, page, planning, risk };
  function snapTurn(angle: number) {
    const g = rig.current;
    if (!g) return;
    const head = gl.xr.getCamera().getWorldPosition(cameraP.current);
    const localHead = g.worldToLocal(local.current.copy(head));
    g.rotation.y += angle;
    if (riskHeading.current !== null) riskHeading.current += angle;
    g.updateMatrixWorld(true);
    const after = g.localToWorld(localHead);
    g.position.x += head.x - after.x;
    g.position.z += head.z - after.z;
    g.updateMatrixWorld(true);
  }
  function teleport(target: T.Vector3) {
    const g = rig.current;
    if (!g) return;
    const head = gl.xr.getCamera().getWorldPosition(cameraP.current);
    g.position.x += target.x - head.x;
    g.position.z += target.z - head.z;
    g.updateMatrixWorld(true);
  }
  const activate = useRef((action: string) => {
    void action;
  });
  activate.current = (action) => {
    const state = latest.current;
    if (state.planning) {
      if (action === 'maintenance-back' || action === 'tablet') setPlanning(false);
      else if (action.startsWith('maintenance-page:'))
        setMaintenancePage(Number(action.slice('maintenance-page:'.length)));
      return;
    }
    if (action === 'maintenance-open') {
      if (state.risk.level === 'medium' || state.risk.level === 'high') {
        setMaintenancePage(0);
        setPlanning(true);
      }
      return;
    }
    if (action === 'tablet') {
      setTablet((p) => !p);
      return;
    }
    const scenario = scenarios.find((item) => item === action);
    if (scenario) {
      if (feed.get().source === 'simulation') feed.setScenario(scenario);
      return;
    }
    if (action === 'prev' || action === 'next') {
      setPage((state.page + (action === 'next' ? 1 : 2)) % 3);
      return;
    }
    if (action.startsWith('mode:')) {
      state.setMode(modes[Number(action.slice(5))]);
      return;
    }
    if (action.startsWith('id:')) {
      const id = action.slice(3) as SensorId;
      setTabletId(id);
      state.select(id);
    }
  };
  useEffect(() => {
    if (!session) return;
    const selectRay = (event: XRInputSourceEvent) => {
      const ref = gl.xr.getReferenceSpace(),
        g = rig.current;
      if (!ref || !g) return;
      const pose = event.frame.getPose(event.inputSource.targetRaySpace, ref);
      if (!pose) return;
      const m = matrix.current.fromArray(pose.transform.matrix).premultiply(g.matrixWorld);
      rc.current.ray.origin.setFromMatrixPosition(m);
      rc.current.ray.direction.set(0, 0, -1).transformDirection(m);
      const landing = rc.current.ray.intersectPlane(floor, floorPoint.current);
      rc.current.far =
        landing && !latest.current.planning ? landing.distanceTo(rc.current.ray.origin) : Infinity;
      const h = world.firstSurface(rc.current);
      if (h) {
        const o = h.object;
        if (o.userData.sign && h.uv) {
          const b = buttonAt(o.userData.sign as Sign, h.uv);
          if (b) activate.current(b.action);
          return;
        }
        if (o.userData.sensor) {
          activate.current('id:' + o.userData.sensor);
          return;
        }
        const pick = asset.resolve(o, h.point);
        if (pick) {
          latest.current.select(pick.id, pick.part);
          setTabletId(pick.id);
          return;
        }
        return;
      }
      if (latest.current.planning) return;
      if (landing && inAisle(landing.x, landing.z)) teleport(landing);
      else if (rc.current.ray.direction.y > 0.65) activate.current('tablet');
    };
    const cycleMode = () => {
      if (latest.current.planning) return;
      const { mode, setMode } = latest.current;
      setMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
    };
    session.addEventListener('select', selectRay);
    session.addEventListener('squeeze', cycleMode);
    return () => {
      session.removeEventListener('select', selectRay);
      session.removeEventListener('squeeze', cycleMode);
    };
  }, [session, gl, world, asset]);
  useEffect(() => {
    const src = snap.source === 'live' ? 'LIVE' : 'SIMULATION';
    world.panels.forEach(({ id, panel }) => {
      const st = byId[id],
        health = stationStatus(snap, id),
        value = read(snap, id, st.primary);
      clear(panel, colors[health]);
      ink(panel, id + '   ' + st.short, 15, 36, 25, '#b6d9ff', true);
      ink(
        panel,
        format(st.primary, value) + (value === undefined ? '' : ' ' + metrics[st.primary].unit),
        15,
        85,
        38,
        '#ffffff',
        true,
      );
      ink(panel, health + '  ·  ' + src, 15, 113, 19, '#b6c5c8');
      panel.texture.needsUpdate = true;
    });
    if (selection) {
      const st = byId[selection.id],
        p = world.expanded;
      clear(p, colors[stationStatus(snap, st.id)]);
      ink(p, st.id + '   ' + st.name, 20, 45, 31, '#b5daff', true);
      ink(p, src + '  ·  ' + stationStatus(snap, st.id), 20, 77, 21);
      st.keys.forEach((k, i) => {
        const v = read(snap, st.id, k),
          y = 120 + i * 43;
        ink(p, metrics[k].name + (metrics[k].derived ? '  ƒ' : ''), 20, y, 23);
        ink(
          p,
          format(k, v) + (v === undefined ? '' : ' ' + metrics[k].unit),
          465,
          y,
          23,
          '#a9d3ff',
          true,
        );
      });
      ink(p, 'Select again to collapse  ·  ƒ calculated', 20, 508, 20, '#aabcd0');
      p.texture.needsUpdate = true;
      p.mesh.userData.sensor = st.id;
    }
    const s = world.slate;
    clear(s);
    ink(s, 'P-101   /   Inspection tablet', 22, 48, 35, '#e2efff', true);
    ink(
      s,
      src +
        '   ·   ' +
        operating(snap) +
        '   ·   ' +
        snap.link +
        '   ·   ' +
        (snap.last ? new Date(snap.last).toLocaleTimeString('en-GB') : 'No sample'),
      22,
      87,
      24,
    );
    stations.slice(page * 4, page * 4 + 4).forEach((st, i) => {
      button(
        s,
        { x: 15, y: 134 + i * 75, w: 325, h: 64, action: 'id:' + st.id },
        st.id + '  ' + stationStatus(snap, st.id),
        st.id === tabletId,
      );
    });
    button(s, { x: 15, y: 444, w: 150, h: 55, action: 'prev' }, 'Previous');
    button(s, { x: 181, y: 444, w: 159, h: 55, action: 'next' }, 'Next');
    ink(s, 'Stations ' + (page * 4 + 1) + '–' + (page * 4 + 4) + ' of 12', 18, 540, 23);
    const st = byId[tabletId];
    ink(s, st.id + '   ' + st.short, 369, 141, 26, '#96c9ff', true);
    st.keys.forEach((k, i) => {
      const v = read(snap, st.id, k);
      ink(s, metrics[k].name + (metrics[k].derived ? '  ƒ' : ''), 369, 187 + i * 42, 21);
      ink(s, format(k, v) + (v === undefined ? '' : ' ' + metrics[k].unit), 685, 187 + i * 42, 22);
    });
    if (snap.source === 'simulation') {
      ink(s, 'Simulated condition', 18, 588, 21);
      scenarios.forEach((scenario, i) =>
        button(
          s,
          { x: [213, 393, 681][i], y: 554, w: [168, 277, 202][i], h: 58, action: scenario },
          scenario,
          feed.scenario === scenario,
        ),
      );
    }
    modes.forEach((m, i) =>
      button(s, { x: 12 + i * 220, y: 641, w: 210, h: 61, action: 'mode:' + i }, m, m === mode),
    );
    s.texture.needsUpdate = true;
  }, [world, snap, selection, mode, tabletId, page]);
  useEffect(() => {
    drawRisk(world.readout, risk, snap.source);
  }, [world, risk, snap.source]);
  useEffect(() => {
    if (planning)
      drawMaintenance(world.maintenance, planMaintenance(snap, risk), risk, snap, maintenancePage);
  }, [world, planning, snap, risk, maintenancePage]);
  const latches = useRef(new WeakMap<XRInputSource, { snap: boolean; tablet: boolean }>());
  useFrame(({ clock }, delta, frame) => {
    if (!session || !rig.current) return;
    const cam = gl.xr.getCamera();
    cam.getWorldPosition(cameraP.current);
    const g = rig.current;
    for (const { id, panel, line } of world.panels) {
      const anchor = asset.anchors[id].getWorldPosition(local.current),
        p = panel.mesh.position.copy(anchor).add(global.current.fromArray(offsets[id]));
      panel.mesh.lookAt(cameraP.current);
      panel.mesh.visible = id !== selection?.id;
      const attribute = line.geometry.attributes.position;
      attribute.setXYZ(0, anchor.x, anchor.y, anchor.z);
      attribute.setXYZ(1, p.x, p.y, p.z);
      attribute.needsUpdate = true;
      if (id === selection?.id) {
        world.expanded.mesh.position.copy(p);
        world.expanded.mesh.lookAt(cameraP.current);
      }
    }
    world.expanded.mesh.visible = !!selection;
    const head = cameraP.current;
    const slate = world.slate.mesh;
    const forward = cam.getWorldDirection(facing.current);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1).applyQuaternion(g.quaternion);
    forward.normalize();
    const side = right.current.set(-forward.z, 0, forward.x);
    const heading = Math.atan2(-forward.x, -forward.z);
    const current = riskHeading.current ?? heading;
    const turn = Math.atan2(Math.sin(heading - current), Math.cos(heading - current));
    // Leave the card in place for a comfortable glance, and softly follow larger body turns.
    const excess = Math.max(Math.abs(turn) - Math.PI / 5, 0);
    const readoutYaw =
      current + Math.sign(turn) * excess * (1 - Math.exp(-6 * Math.min(delta, 0.1)));
    riskHeading.current = readoutYaw;
    const readout = world.readout;
    readout.panel.mesh.position
      .set(-0.68, -0.1, -1.04)
      .applyAxisAngle(T.Object3D.DEFAULT_UP, readoutYaw)
      .add(head);
    readout.panel.mesh.lookAt(head);
    readout.panel.mesh.visible = !planning;
    const fault =
      !planning && mode === 'Exploded' && (risk.level === 'medium' || risk.level === 'high')
        ? risk.driver
        : null;
    readout.callout.mesh.visible = readout.leader.visible = !!fault;
    if (fault) {
      const target = asset.faultAnchor(fault.station, mode).getWorldPosition(local.current);
      const { mesh: label, canvas } = readout.callout;
      const width = T.MathUtils.clamp(head.distanceTo(target) * 0.28, 0.38, 1.0);
      label.scale.set(width, (width * canvas.height) / canvas.width, 1);
      const labelRight = global.current.set(head.z - target.z, 0, target.x - head.x).normalize();
      label.position.copy(target).addScaledVector(labelRight, 0.31);
      label.position.y += 0.69;
      label.lookAt(head);
      const line = readout.leader.geometry.attributes.position;
      line.setXYZ(0, target.x, target.y, target.z);
      // Attach the leader to the lower edge of the annotation.
      const edge = label.localToWorld(global.current.set(0, -0.5, 0));
      line.setXYZ(1, edge.x, edge.y, edge.z);
      line.needsUpdate = true;
    }
    if (tablet && !planning && !wasTabletOpen.current) {
      slate.position.copy(head).addScaledVector(forward, 0.85);
      slate.position.y -= 0.18;
      slate.lookAt(head);
    }
    wasTabletOpen.current = tablet && !planning;
    slate.visible = tablet && !planning;
    const board = world.maintenance.mesh;
    if (planning && !wasPlanning.current) {
      board.position.copy(head).addScaledVector(forward, 1.04);
      board.position.y -= 0.08;
      board.lookAt(head);
    }
    board.visible = planning;
    wasPlanning.current = planning;
    for (const { beam, landing } of world.rays) {
      beam.visible = false;
      landing.visible = false;
    }
    const ref = gl.xr.getReferenceSpace();
    if (!frame || !ref) return;
    Array.from(session.inputSources)
      .slice(0, 2)
      .forEach((src, i) => {
        const pose = frame.getPose(src.targetRaySpace, ref);
        if (!pose) return;
        const ray = world.rays[i];
        const { beam, landing } = ray;
        beam.visible = true;
        matrix.current
          .fromArray(pose.transform.matrix)
          .premultiply(g.matrixWorld)
          .decompose(beam.position, beam.quaternion, global.current);
        const pointer = rc.current.ray;
        pointer.origin.copy(beam.position);
        pointer.direction.set(0, 0, -1).applyQuaternion(beam.quaternion);
        const point = planning ? null : pointer.intersectPlane(floor, floorPoint.current);
        const distance = point ? point.distanceTo(beam.position) : Infinity;
        // Keep the aim preview light on standalone headsets. Selection always uses a fresh hit.
        if (clock.elapsedTime >= ray.nextHitCheck) {
          rc.current.far = distance;
          ray.obstructionDistance = world.firstSurface(rc.current)?.distance ?? Infinity;
          ray.nextHitCheck = clock.elapsedTime + 0.08;
        }
        beam.scale.z = Math.min(distance, ray.obstructionDistance, 3);
        if (point && distance < ray.obstructionDistance && inAisle(point.x, point.z)) {
          landing.position.copy(point);
          landing.position.y += 0.006;
          landing.visible = true;
          beam.scale.z = distance;
        }
        const gp = src.gamepad;
        if (!gp) return;
        const latch = latches.current.get(src) ?? {
          snap: false,
          tablet: false,
        };
        const x = gp.axes[2] ?? gp.axes[0] ?? 0;
        const y = gp.axes[3] ?? gp.axes[1] ?? 0;
        const moveStick = src.handedness === 'left';
        if (!planning && moveStick && (Math.abs(x) > 0.18 || Math.abs(y) > 0.18)) {
          const step = local.current
            .copy(forward)
            .multiplyScalar(-stickAxis(y))
            .addScaledVector(side, stickAxis(x));
          step.clampLength(0, 1).multiplyScalar(1.35 * Math.min(delta, 0.08));
          const dx = inAisle(head.x + step.x, head.z) ? step.x : 0;
          g.position.x += dx;
          if (inAisle(head.x + dx, head.z + step.z)) g.position.z += step.z;
          g.updateMatrixWorld(true);
        }
        if (!planning && !moveStick && Math.abs(x) > 0.72 && !latch.snap) {
          snapTurn(x > 0 ? -Math.PI / 6 : Math.PI / 6);
          latch.snap = true;
        } else if (Math.abs(x) < 0.45) latch.snap = false;
        const pressed = gp.buttons[4]?.pressed ?? false;
        if (pressed && !latch.tablet) activate.current('tablet');
        latch.tablet = pressed;
        latches.current.set(src, latch);
      });
  });
  useEffect(
    () => () => {
      world.root.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line) {
          o.geometry.dispose();
          const m = o.material;
          if ('map' in m && m.map instanceof T.Texture) m.map.dispose();
          m.dispose();
        }
      });
    },
    [world],
  );
  return (
    <>
      <XROrigin
        ref={rig}
        position={[factoryEntrance[0], 0, factoryEntrance[1]]}
        rotation={[0, Math.atan2(...factoryEntrance), 0]}
      />
      <primitive object={world.root} />
    </>
  );
}
