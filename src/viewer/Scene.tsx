import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { XR, useXR } from '@react-three/xr';
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { feed } from '../data/store';
import { createAssembly } from '../model/assembly';
import { FactoryRoom } from '../model/FactoryRoom';
import { CameraRig } from './CameraRig';
import { ProjectLabels } from './labels';
import { InspectionWorld } from '../xr/InspectionWorld';
import { xr } from '../xr/store';
import type { SpatialProps } from './state';
interface Props extends SpatialProps {
  paused: boolean;
  labels: RefObject<HTMLDivElement | null>;
  low: boolean;
  amplified: boolean;
  clear: () => void;
  onReady: () => void;
}
function Lighting({ low }: { low: boolean }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new T.PMREMGenerator(gl),
      room = new RoomEnvironment(),
      target = generator.fromScene(room, 0.035);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.6;
    generator.dispose();
    room.dispose();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);
  return (
    <>
      <hemisphereLight args={['#e7f5ff', '#4c5762', 0.85]} />
      <directionalLight position={[-2, 5, 3]} intensity={2.0} color="#fff5de" />
      <directionalLight position={[2, 2, -3]} intensity={1.65} color="#b6ddff" />
      {!low && <directionalLight position={[1, 0.9, 3]} intensity={0.45} />}
    </>
  );
}
function Contact() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!,
      g = ctx.createRadialGradient(64, 64, 9, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,.75)');
    g.addColorStop(0.55, 'rgba(0,0,0,.46)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
      <planeGeometry args={[3.25, 1.42]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
function AssemblyScene(p: Props) {
  const asset = useMemo(createAssembly, []),
    immersive = useXR((s) => !!s.session),
    last = useRef<unknown>(null),
    state = useRef(''),
    slow = useRef(0);
  const { setDpr, gl } = useThree();
  const capped = useRef(false);
  useEffect(() => {
    capped.current = false;
    slow.current = 0;
    setDpr(p.low ? 0.85 : Math.min(window.devicePixelRatio, 1.6));
  }, [p.low, setDpr]);
  useEffect(() => {
    p.onReady();
    return () => asset.dispose();
  }, [asset, p.onReady]);
  useFrame((_, dt) => {
    const s = feed.get(),
      k = p.mode + (p.selection?.part ?? '');
    if (last.current !== s || state.current !== k) {
      asset.appearance(p.mode, p.selection?.part ?? null, s);
      last.current = s;
      state.current = k;
    }
    asset.tick(Math.min(dt, 0.25), s, p.mode, p.amplified);
    if (!immersive && !p.low && !capped.current) {
      slow.current = dt > 0.045 ? slow.current + 1 : Math.max(0, slow.current - 1);
      if (slow.current > 42) {
        setDpr(Math.min(1, gl.getPixelRatio()));
        capped.current = true;
      }
    }
  }, -2);
  return (
    <>
      <Lighting low={p.low} />
      <Contact />
      <color attach="background" args={['#66747c']} />
      <fog attach="fog" args={['#66747c', 6, 16]} />
      <FactoryRoom />
      <primitive
        object={asset.root}
        onClick={(e: import('@react-three/fiber').ThreeEvent<MouseEvent>) => {
          if (e.delta > 4 || immersive) return;
          e.stopPropagation();
          const pick = asset.resolve(e.object, e.point);
          if (pick) p.select(pick.id, pick.part);
        }}
      />
      <CameraRig immersive={immersive} />
      <ProjectLabels
        asset={asset}
        mode={p.mode}
        root={p.labels}
        selection={p.selection}
        immersive={immersive}
      />
      {immersive && (
        <InspectionWorld
          asset={asset}
          mode={p.mode}
          setMode={p.setMode}
          selection={p.selection}
          select={p.select}
        />
      )}
    </>
  );
}
export default function Scene(p: Props) {
  return (
    <Canvas
      frameloop={p.paused ? 'never' : 'always'}
      dpr={[1, 1.6]}
      camera={{ fov: 58, near: 0.028, far: 45, position: [1.1, 1.25, 3.6] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onPointerMissed={(e) => {
        if (e.type === 'dblclick' || e.detail === 2) p.clear();
      }}
    >
      <XR store={xr}>
        <AssemblyScene {...p} />
      </XR>
    </Canvas>
  );
}
