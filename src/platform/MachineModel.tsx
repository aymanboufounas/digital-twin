import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Box, BoxSelect, ChevronDown, Layers3, Rotate3D, Square } from 'lucide-react';
import type { ComponentRef } from 'react';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as T from 'three';
import { createAssembly } from '../model/assembly';
import { plate } from '../model/geometry';
import { feed, useFeed } from '../data/store';
import { accept, empty, read } from '../data/telemetry';
import { Simulator } from '../data/simulation';
import { assetValue, channels, valueText, type Asset, type AssetKind } from './factory';
import { metrics, type SensorId, type Key, type Mode, type Part, type Vec } from '../config/sensors';
import { components } from './inspectionComponents';
import { createEquipment } from './equipmentGeometry';
import './machine-inspection.css';

class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="sf-model-fallback"><Box size={36} /><b>3D rendering is unavailable</b><span>Enable WebGL 2 to inspect the assembly. Sensor charts are available below.</span></div>;
    return this.props.children;
  }
}

// Keep the fit tight around the silhouette of this machine, including the actual exploded positions.
function framingPoints(root: T.Group) {
  const result: T.Vector3[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible(object => {
    if (!(object instanceof T.Mesh) || object.material.visible === false) return;
    if (object instanceof T.InstancedMesh) object.computeBoundingBox();
    else if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const bounds = object instanceof T.InstancedMesh ? object.boundingBox : object.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) return;
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      result.push(new T.Vector3(x, y, z).applyMatrix4(object.matrixWorld));
    }
  });
  return result;
}

function measureModel(root: T.Group, setMode: (mode: Mode) => void) {
  setMode('Exploded');
  const exploded = framingPoints(root);
  setMode('Solid');
  root.userData.inspectionFraming = { exploded, solid: framingPoints(root) };
}

type ModelProps = { asset: Asset; mode: Mode; selected: string | null; onSelect: (id: string) => void };

function pickedPart(event: ThreeEvent<MouseEvent>, mode: Mode, pump: boolean) {
  if (event.delta > 4) return;
  event.stopPropagation();
  let nearest: string | undefined;
  for (const hit of event.intersections) {
    let part: string | undefined, ghost = false;
    for (let current: T.Object3D | null = hit.object; current; current = current.parent) {
      if (current.userData.part) part = current.userData.part;
      if (current.userData.shell) ghost = true;
    }
    if (!part) continue;
    nearest ??= part;
    if (mode !== 'X-ray' || (!ghost && !(pump && (part === 'inlet' || part === 'outlet')))) return part;
  }
  return nearest;
}

function Pump({ asset, mode, selected, onSelect }: ModelProps) {
  const standby = useMemo(() => {
    const simulator = new Simulator();
    simulator.run = false;
    const now = Date.now();
    return accept(empty('simulation', now), simulator.step(1000, now), now);
  }, []);
  const model = useMemo(() => {
    const assembly = createAssembly();
    if (asset.id === 'P-102') {
      const oldTag = assembly.groups.base.getObjectByName('Asset tag');
      if (oldTag) oldTag.visible = false;
      plate(assembly.groups.base, 'Standby asset tag', [.19, .093, .322], .245, .06, 'P-102', 'STANDBY WATER');
      assembly.root.name = 'P-102 · standby pump and motor';
    }
    measureModel(assembly.root, mode => assembly.tick(8, standby, mode, false));
    return assembly;
  }, [asset.id, standby]);
  const last = useRef<{ mode: Mode; selected: string | null; snapshot: typeof standby } | null>(null);
  useEffect(() => () => model.dispose(), [model]);
  useFrame((_, dt) => {
    const snapshot = asset.id === 'P-101' ? feed.get() : standby;
    if (!last.current || last.current.mode !== mode || last.current.snapshot !== snapshot || last.current.selected !== selected) {
      model.appearance(mode, selected as Part | null, snapshot);
      last.current = { mode, selected, snapshot };
    }
    model.tick(Math.min(dt, .1), snapshot, mode, false);
  });
  const pick = (event: ThreeEvent<MouseEvent>) => {
    const part = pickedPart(event, mode, true);
    if (part) onSelect(part);
  };
  return <primitive object={model.root} onClick={pick} />;
}

function Equipment({ kind, running, mode, selected, onSelect }: Omit<ModelProps, 'asset'> & { kind: Exclude<AssetKind, 'pump'>; running: boolean }) {
  const model = useMemo(() => {
    const equipment = createEquipment(kind);
    measureModel(equipment.root, mode => equipment.tick(8, false, mode));
    return equipment;
  }, [kind]);
  useEffect(() => () => model.dispose(), [model]);
  useLayoutEffect(() => model.appearance(mode, selected), [model, mode, selected]);
  useFrame((_, dt) => model.tick(Math.min(dt, .1), running, mode));
  const pick = (event: ThreeEvent<MouseEvent>) => {
    const part = pickedPart(event, mode, false);
    if (part) onSelect(part);
  };
  return <primitive object={model.root} onClick={pick} />;
}

const presets = ['Isometric', 'Front', 'Top'] as const;
type CameraPreset = typeof presets[number];
type CameraCommand = { preset: CameraPreset; revision: number };
const directions: Record<CameraPreset, Vec> = { Isometric: [1.4, .98, 2.8], Front: [0, .025, 1], Top: [0, 1, .001] };
const icons = { Isometric: Box, Front: Square, Top: Layers3 };
function CameraRig({ kind, exploded, command, onOrbit }: { kind: AssetKind; exploded: boolean; command: CameraCommand; onOrbit: () => void }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const freeOrbit = useRef(false);
  const lastCommand = useRef<CameraCommand | null>(null);
  const { camera, size, scene } = useThree();
  useLayoutEffect(() => {
    if (!(camera instanceof T.PerspectiveCamera) || !controls.current || !size.height || !size.width) return;
    if (freeOrbit.current && lastCommand.current === command) return;
    lastCommand.current = command;
    freeOrbit.current = false;
    const root = scene.children.find(child => child.userData.inspectionFraming);
    const points: T.Vector3[] | undefined = root?.userData.inspectionFraming[exploded ? 'exploded' : 'solid'];
    if (!points?.length) return;
    const direction = new T.Vector3(...directions[command.preset]).normalize();
    const right = new T.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right).normalize();
    const slopeY = Math.tan(T.MathUtils.degToRad(camera.fov) / 2) * .86;
    const slopeX = slopeY * size.width / size.height;
    let maxX = -Infinity, minX = Infinity, maxY = -Infinity, minY = Infinity, maxDepth = -Infinity, minDepth = Infinity;
    for (const point of points) {
      const x = point.dot(right), y = point.dot(up), z = point.dot(direction);
      maxX = Math.max(maxX, x + slopeX * z); minX = Math.min(minX, x - slopeX * z);
      maxY = Math.max(maxY, y + slopeY * z); minY = Math.min(minY, y - slopeY * z);
      maxDepth = Math.max(maxDepth, z); minDepth = Math.min(minDepth, z);
    }
    // Each extreme describes a camera-frustum plane. Their intersection gives the minimum fitting distance.
    const depth = Math.max((maxX - minX) / (2 * slopeX), (maxY - minY) / (2 * slopeY));
    const center = right.clone().multiplyScalar((maxX + minX) / 2).addScaledVector(up, (maxY + minY) / 2);
    controls.current.target.copy(center).addScaledVector(direction, (maxDepth + minDepth) / 2);
    camera.position.copy(center).addScaledVector(direction, depth);
    controls.current.update();
  }, [camera, scene, command, kind, exploded, size.width, size.height]);
  return <OrbitControls ref={controls} makeDefault minDistance={.6} maxDistance={12} maxPolarAngle={Math.PI / 2.005} enableDamping onStart={() => { freeOrbit.current = true; onOrbit(); }} />;
}

function StudioLights() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new T.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const environment = generator.fromScene(room, .04);
    const previous = scene.environment, previousIntensity = scene.environmentIntensity;
    scene.environment = environment.texture;
    scene.environmentIntensity = .74;
    generator.dispose(); room.dispose();
    return () => { scene.environment = previous; scene.environmentIntensity = previousIntensity; environment.dispose(); };
  }, [gl, scene]);
  const shadow = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(64, 64, 5, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(0,4,11,.88)'); gradient.addColorStop(.54, 'rgba(0,5,15,.58)'); gradient.addColorStop(1, 'rgba(0,5,15,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => shadow.dispose(), [shadow]);
  return <>
    <color attach="background" args={['#0b1a2b']} /><fog attach="fog" args={['#0b1a2b', 4.5, 14]} />
    <ambientLight intensity={.44} /><hemisphereLight args={['#eff7ff', '#70869d', 1.25]} />
    <directionalLight position={[1, 6, 3]} intensity={2.4} color="#fff5df" />
    <directionalLight position={[-4, 3, 0]} intensity={1.9} color="#85b7ff" />
    <directionalLight position={[2, 2, -4]} intensity={1.8} color="#94daff" />
    <gridHelper args={[22, 88, '#345471', '#213650']} position={[0, -.025, 0]} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.015, 0]}><planeGeometry args={[4.2, 2.2]} /><meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} /></mesh>
  </>;
}

const pumpProbes: Partial<Record<string, [SensorId, Key]>> = {
  motor: ['WT1', 'windingTemperature'], fan: ['M1', 'temperature'], drive: ['RPM1', 'rpm'],
  guard: ['RPM1', 'rpm'], bearings: ['P1', 'vibrationH'], volute: ['ST1', 'sealTemperature'],
  inlet: ['PT1', 'suctionPressure'], outlet: ['PT2', 'dischargePressure'],
};
// Demo assets expose machine-level channels. Only associate components with an available channel.
const demoChannels: Record<AssetKind, Record<string, number | undefined>> = {
  pump: { motor: 2, fan: 1, drive: 3, guard: 3, bearings: 0, outlet: 4 },
  compressor: { receiver: 4, head: 4, pistons: 3, drive: 2, manifold: 4 },
  motor: { housing: 1, windings: 2, rotor: 3, endshield: 0, terminal: 2 },
  conveyor: { rollers: 0, drive: 2 },
  fan: { impeller: 3, drive: 2 },
};
function ComponentChannel({ asset, part }: { asset: Asset; part: string }) {
  const snapshot = useFeed();
  let source = 'Demo', title: string, value: number | undefined, unit: string, digits = 1;
  if (asset.id === 'P-101') {
    const probe = pumpProbes[part];
    if (!probe) return null;
    const [station, key] = probe;
    const metric = metrics[key];
    source = station + (snapshot.source === 'simulation' ? ' · Sim' : '');
    title = metric.name; unit = metric.unit; digits = metric.digits; value = read(snapshot, station, key);
  } else {
    const index = demoChannels[asset.kind][part];
    if (index === undefined) return null;
    title = channels[index].name; unit = channels[index].unit; digits = index === 3 ? 0 : 1; value = assetValue(asset, index, snapshot);
  }
  return <div className="mi-channel" aria-label={title}>
    <span>{source} · {title}</span><strong>{valueText(value, digits)} {value !== undefined && <small>{unit}</small>}</strong>
  </div>;
}

function RenderReady({ onReady }: { onReady: () => void }) {
  const reported = useRef(false);
  useFrame(({ gl }) => {
    if (!reported.current && gl.info.render.calls > 0) { reported.current = true; onReady(); }
  });
  return null;
}

export default function MachineModel({ asset, mode = 'Solid' }: { asset: Asset; mode?: Mode }) {
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraCommand>({ preset: 'Isometric', revision: 0 });
  const [orbiting, setOrbiting] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onOrbit = useCallback(() => setOrbiting(true), []);
  const options = components[asset.kind];
  const info = options.find(item => item.id === selected);
  const properties = { asset, mode, selected, onSelect: setSelected };
  return <ModelBoundary><div className="sf-model-canvas mi-view" data-model-ready={ready}>
    <div className="mi-stage">
      <Canvas camera={{ position: [2, 2, 4], fov: 36, near: .025, far: 50 }} dpr={[1, 1.5]} gl={{ antialias: true }} onPointerMissed={() => setSelected(null)}>
        <StudioLights />
        {asset.kind === 'pump' ? <Pump {...properties} /> : <Equipment mode={mode} selected={selected} onSelect={setSelected} kind={asset.kind} running={asset.state === 'Running'} />}
        <CameraRig kind={asset.kind} exploded={mode === 'Exploded'} command={camera} onOrbit={onOrbit} />
        <RenderReady onReady={onReady} />
      </Canvas>
      <div className="mi-views" role="group" aria-label="Camera presets">
        {presets.map(preset => {
          const Icon = icons[preset];
          return <button type="button" key={preset} aria-label={preset + ' view'} title={preset + ' view'}
            aria-pressed={!orbiting && camera.preset === preset}
            onClick={() => { setOrbiting(false); setCamera(previous => ({ preset, revision: previous.revision + 1 })); }}>
            <Icon size={15} aria-hidden="true" /><span>{preset === 'Isometric' ? 'ISO' : preset}</span>
          </button>;
        })}
      </div>
      {selected && <ComponentChannel asset={asset} part={selected} />}
      {!ready && <div className="sf-model-loading" role="status">Preparing 3D view…</div>}
    </div>
    <div className="mi-inspector" data-inspected-part={selected ?? ''}>
      <label className="mi-picker"><BoxSelect aria-hidden="true" size={17} />
        <select aria-label="Inspect component" value={selected ?? ''} onChange={event => setSelected(event.target.value || null)}>
          <option value="">Inspect component</option>
          {options.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select><ChevronDown aria-hidden="true" size={14} />
      </label>
      <span className="mi-detail" aria-live="polite">{info ? info.detail : <><Rotate3D size={15} aria-hidden="true" /> Drag to orbit · zoom to inspect · select a part</>}</span>
    </div>
  </div></ModelBoundary>;
}
