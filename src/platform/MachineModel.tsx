import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Box as BoxIcon } from 'lucide-react';
import * as T from 'three';
import { createAssembly } from '../model/assembly';
import { feed } from '../data/store';
import { accept, empty } from '../data/telemetry';
import { Simulator } from '../data/simulation';
import type { Asset } from './factory';
import type { Mode } from '../config/sensors';

class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div className="sf-model-fallback"><BoxIcon size={36} /><b>3D rendering is unavailable</b><span>Enable WebGL 2. Measurements and charts remain available.</span></div> : this.props.children; }
}
function Pump({ mode, asset }: { mode: Mode; asset: Asset }) {
  const model = useMemo(createAssembly, []);
  const standby = useMemo(() => { const sim = new Simulator(); sim.run = false; const now = Date.now(); return accept(empty('simulation', now), sim.step(1000, now), now); }, []);
  useEffect(() => () => model.dispose(), [model]);
  useFrame((_, dt) => { const snapshot = asset.id === 'P-101' ? feed.get() : standby; model.appearance(mode, null, snapshot); model.tick(Math.min(dt, .1), snapshot, mode, false); });
  return <primitive object={model.root} />;
}
function DemoEquipment({ asset, mode }: { asset: Asset; mode: Mode }) {
  const rotor = useRef<T.Group>(null);
  useFrame((_, dt) => { if (rotor.current && asset.state === 'Running') rotor.current.rotation.z += dt * 2.4; });
  const transparent = mode === 'X-ray';
  const material = { color: '#31877e', metalness: .65, roughness: .35, transparent, opacity: transparent ? .3 : 1 };
  const steel = { color: '#9fb1b8', metalness: .75, roughness: .3 };
  const separation = mode === 'Exploded' ? .45 : 0;
  const legs = [-.9, .9].flatMap((x) => [-.35, .35].map((z) => <mesh key={x + ':' + z} position={[x, .2, z]}><boxGeometry args={[.12, .4, .12]} /><meshStandardMaterial {...steel} /></mesh>));
  if (asset.kind === 'compressor') return <group>
    {legs}<mesh position={[0, .7, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.42, .42, 2.3, 48]} /><meshStandardMaterial {...material} /></mesh>
    {[-1.15, 1.15].map((x) => <mesh key={x} position={[x + Math.sign(x) * separation, .7, 0]} rotation={[0, 0, Math.PI / 2]}><sphereGeometry args={[.42, 32, 20]} /><meshStandardMaterial {...material} /></mesh>)}
    <mesh position={[-.15, 1.4 + separation, 0]}><boxGeometry args={[.7, .55, .58]} /><meshStandardMaterial {...steel} /></mesh>
    {[0, 1, 2, 3, 4, 5].map((n) => <mesh key={n} position={[-.15, 1.22 + n * .065 + separation, 0]}><boxGeometry args={[.76, .035, .66]} /><meshStandardMaterial color="#465e67" metalness={.6} roughness={.4} /></mesh>)}
    <mesh position={[.55, 1.21 + separation, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.22, .22, .55, 32]} /><meshStandardMaterial {...material} /></mesh>
    <mesh position={[.9, 1.19, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.1, .1, .1, 24]} /><meshStandardMaterial color="#f3f7f7" /></mesh>
  </group>;
  if (asset.kind === 'conveyor') return <group>
    {[-1.05, 1.05].flatMap((x) => [-.42, .42].map((z) => <mesh key={x + ':' + z} position={[x, .4, z]}><boxGeometry args={[.1, .8, .1]} /><meshStandardMaterial {...steel} /></mesh>))}
    <mesh position={[0, .88 + separation, 0]}><boxGeometry args={[2.8, .1, .83]} /><meshStandardMaterial color="#293f43" roughness={.85} transparent={transparent} opacity={transparent ? .3 : 1} /></mesh>
    {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[-1.25 + i * .23, .78, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.09, .09, .9, 20]} /><meshStandardMaterial {...steel} /></mesh>)}
    {[-.48, .48].map((z) => <mesh key={z} position={[0, .74, z]}><boxGeometry args={[2.9, .18, .09]} /><meshStandardMaterial {...material} /></mesh>)}
    <mesh position={[-1.22 - separation, .64, .7]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.17, .17, .45, 28]} /><meshStandardMaterial {...material} /></mesh>
  </group>;
  if (asset.kind === 'fan') return <group>
    {legs}<mesh position={[0, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.8, .8, .65, 48, 1, true]} /><meshStandardMaterial {...material} side={T.DoubleSide} /></mesh>
    <group ref={rotor} position={[0, 1.05, .36 + separation]}><mesh><sphereGeometry args={[.15, 24, 16]} /><meshStandardMaterial {...steel} /></mesh>{Array.from({ length: 6 }, (_, i) => <group key={i} rotation={[0, 0, i * Math.PI / 3]}><mesh position={[.38, 0, 0]} rotation={[.22, .1, .3]}><boxGeometry args={[.55, .19, .06]} /><meshStandardMaterial {...steel} /></mesh></group>)}</group>
    {[-.34, .34].map((z) => <mesh key={z} position={[0, 1.05, z]}><torusGeometry args={[.79, .045, 10, 64]} /><meshStandardMaterial {...steel} /></mesh>)}
  </group>;
  return <group>
    <mesh position={[0, .18, 0]}><boxGeometry args={[2, .14, .85]} /><meshStandardMaterial {...steel} /></mesh>
    <mesh position={[0, .69, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.4, .4, 1.4, 48]} /><meshStandardMaterial {...material} /></mesh>
    {Array.from({ length: 13 }, (_, i) => <mesh key={i} position={[-.62 + i * .1, .69, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.44, .44, .028, 40]} /><meshStandardMaterial {...material} /></mesh>)}
    <mesh position={[.9 + separation, .69, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.09, .09, .55, 24]} /><meshStandardMaterial {...steel} /></mesh>
    <mesh position={[-.15, 1.18 + separation, 0]}><boxGeometry args={[.46, .25, .45]} /><meshStandardMaterial {...material} /></mesh>
    <mesh position={[-.83 - separation, .69, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.45, .45, .19, 32]} /><meshStandardMaterial color="#374f55" metalness={.6} roughness={.35} /></mesh>
  </group>;
}
function RenderReady({ onReady }: { onReady: () => void }) {
  const reported = useRef(false);
  useFrame(({ gl }) => { if (!reported.current && gl.info.render.calls > 0) { reported.current = true; onReady(); } });
  return null;
}
export default function MachineModel({ asset, mode = 'Solid' }: { asset: Asset; mode?: Mode }) {
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  return <ModelBoundary><div className="sf-model-canvas" data-model-ready={ready}><Canvas camera={{ position: [3.3, 2.8, 4.3], fov: 38 }} dpr={[1, 1.5]} gl={{ antialias: true }}>
    <color attach="background" args={['#edf3f2']} /><ambientLight intensity={1.3} /><hemisphereLight args={['#e6f3ff', '#899c99', 1.5]} /><directionalLight position={[3, 5, 4]} intensity={3} /><directionalLight position={[-3, 2, -3]} intensity={2} color="#c2e0ed" />
    <gridHelper args={[12, 36, '#b5cbc4', '#d8e5df']} position={[0, -.02, 0]} />
    {asset.kind === 'pump' ? <Pump mode={mode} asset={asset} /> : <DemoEquipment asset={asset} mode={mode} />}
    <OrbitControls makeDefault target={[0, .65, 0]} minDistance={1.8} maxDistance={9} maxPolarAngle={Math.PI / 2.02} enableDamping />
    <RenderReady onReady={onReady} />
  </Canvas>{!ready && <div className="sf-model-loading" role="status">Preparing 3D view…</div>}</div></ModelBoundary>;
}
