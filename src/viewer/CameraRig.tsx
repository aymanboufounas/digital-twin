import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { inAisle } from './factoryFloor';
import { bindFactoryPointer } from './factoryPointer';
import { factoryEntrance } from './state';

const movementKeys = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowleft',
  'arrowdown',
  'arrowright',
]);
const entryFov = 58;
const entryRange = Math.hypot(...factoryEntrance);
const widestEntryRange = 4.12;

export function CameraRig({ immersive }: { immersive: boolean }) {
  const { camera, gl, size } = useThree();
  const yaw = useRef(0),
    pitch = useRef(0);
  const position = useRef(new T.Vector3());
  const initialized = useRef(false);
  const keys = useRef(new Set<string>());
  const aspect = size.width / Math.max(1, size.height);

  useLayoutEffect(() => {
    if (
      immersive ||
      !aspect ||
      !(camera instanceof T.PerspectiveCamera) ||
      camera instanceof T.ArrayCamera
    )
      return;
    const halfWidth = 1.5; // Half the width of the assembly, including its inlet and outlet.
    const range = Math.min(
      widestEntryRange,
      Math.max(entryRange, halfWidth / (aspect * Math.tan(T.MathUtils.degToRad(entryFov / 2)))),
    );
    if (!initialized.current) {
      const [x, z] = factoryEntrance;
      position.current.set((x * range) / entryRange, 1.48, (z * range) / entryRange);
      camera.position.copy(position.current);
      camera.lookAt(0, 0.66, 0);
      const euler = new T.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      yaw.current = euler.y;
      pitch.current = euler.x;
      initialized.current = true;
    }
    camera.fov = T.MathUtils.clamp(
      T.MathUtils.radToDeg(2 * Math.atan(halfWidth / (aspect * range))),
      entryFov,
      100,
    );
    camera.updateProjectionMatrix();
    camera.position.copy(position.current);
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  }, [immersive, camera, aspect]);

  const walk = useCallback((right: number, ahead: number) => {
    const sin = Math.sin(yaw.current),
      cos = Math.cos(yaw.current);
    const dx = right * cos - ahead * sin,
      dz = -right * sin - ahead * cos;
    // Substeps keep long drags from skipping the skid, while allowing a slide along its edge.
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.12));
    const p = position.current;
    for (let i = 0; i < steps; i++) {
      if (inAisle(p.x + dx / steps, p.z)) p.x += dx / steps;
      if (inAisle(p.x, p.z + dz / steps)) p.z += dz / steps;
    }
  }, []);

  useEffect(() => {
    if (immersive) return;
    const el = gl.domElement;
    const releasePointer = bindFactoryPointer(
      el,
      (dx, dy) => {
        yaw.current -= dx * 0.004;
        pitch.current = T.MathUtils.clamp(pitch.current - dy * 0.004, -1.38, 1.32);
      },
      walk,
    );
    const keyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (movementKeys.has(key)) {
        e.preventDefault();
        keys.current.add(key);
      } else if (!e.repeat && (key === 'q' || key === 'e')) {
        yaw.current += key === 'q' ? Math.PI / 6 : -Math.PI / 6;
      }
    };
    const keyUp = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    el.addEventListener('keydown', keyDown);
    el.addEventListener('blur', blur);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    return () => {
      releasePointer();
      el.removeEventListener('keydown', keyDown);
      el.removeEventListener('blur', blur);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      keys.current.clear();
    };
  }, [immersive, gl, walk]);

  useFrame((_, dt) => {
    if (immersive || !initialized.current) return;
    const k = keys.current;
    if (k.size) {
      const right =
        Number(k.has('d') || k.has('arrowright')) - Number(k.has('a') || k.has('arrowleft'));
      const ahead =
        Number(k.has('w') || k.has('arrowup')) - Number(k.has('s') || k.has('arrowdown'));
      const speed = (Math.min(dt, 0.12) * 1.1) / Math.max(1, Math.hypot(right, ahead));
      walk(right * speed, ahead * speed);
    }
    camera.position.copy(position.current);
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
  }, -1);
  return null;
}
