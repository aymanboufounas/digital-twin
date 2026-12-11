import { useEffect, useMemo } from 'react';
import * as T from 'three';
import type { Vec } from '../config/sensors';
import { geometry, instances, mat, metal } from './geometry';

type Placement = { at: Vec; scale: Vec; rotation?: Vec };
type Batch = { name: string; material: T.Material; poses: Placement[] };

export function createFactoryRoom() {
  const room = new T.Group();
  room.name = 'Process-water pump bay';
  const batches: Batch[] = [];

  // Unit boxes with instance transforms keep repeated wall, roof and glazing details inexpensive in VR.
  function boxBatch(name: string, material: T.Material) {
    const poses: Placement[] = [];
    batches.push({ name, material, poses });
    return (at: Vec, scale: Vec) => poses.push({ at, scale });
  }

  const floor = boxBatch('Concrete bay floor', metal('#444b4f', 0.93, 0.05));
  const wall = boxBatch('Wall and soffit panels', metal('#667378', 0.84, 0.1));
  const seam = boxBatch('Floor expansion joints', metal('#333d40', 0.95, 0.02));
  const paint = boxBatch('Pump safety perimeter', metal('#d4a743', 0.78, 0.08));
  const frame = boxBatch('Structural steelwork', mat.navy);
  const trim = boxBatch('Galvanized rails and housings', mat.iron);
  const ceiling = boxBatch('Galvanized roof decking', metal('#737e81', 0.81, 0.19));
  const door = boxBatch('Service access door', metal('#45656b', 0.68, 0.28));
  const glass = boxBatch(
    'Backlit frosted glass',
    new T.MeshStandardMaterial({
      color: '#bacdcd',
      emissive: '#94acb5',
      emissiveIntensity: 0.52,
      roughness: 0.55,
    }),
  );
  const lamp = boxBatch('Factory light diffusers', new T.MeshBasicMaterial({ color: '#e7f7ef' }));

  floor([0, -0.077, 0], [13, 0.125, 10]);
  for (let x = -6; x <= 6; x += 1.5) seam([x, -0.012, 0.4], [0.009, 0.003, 8.3]);
  for (let z = -4; z <= 4; z += 1.5) seam([0, -0.012, z], [12.5, 0.003, 0.009]);
  for (const z of [-0.73, 0.73]) paint([0, -0.01, z], [3.45, 0.005, 0.035]);
  for (const x of [-1.71, 1.71]) paint([x, -0.01, 0], [0.035, 0.005, 1.47]);

  // Pillars divide the clerestory into six bays, directly below the roof girders.
  for (const z of [-3.8, 4.7]) {
    const inward = -Math.sign(z);
    wall([0, 1.36, z], [12.68, 2.75, 0.08]);
    wall([0, 3.755, z], [12.68, 0.45, 0.08]);
    glass([0, 3.13, z], [12, 0.82, 0.048]);
    for (const x of [-6.16, 6.16]) wall([x, 3.13, z], [0.32, 0.82, 0.08]);
    for (const y of [2.735, 3.535]) trim([0, y, z + inward * 0.024], [12, 0.075, 0.095]);
    for (let x = -6; x <= 6; x += 2) {
      frame([x, 1.95, z + inward * 0.115], [0.12, 3.9, 0.14]);
    }
    for (let x = -5; x <= 5; x += 2) trim([x, 3.13, z], [0.045, 0.76, 0.085]);
    trim([0, 0.17, z + inward * 0.04], [12.55, 0.34, 0.045]);
  }

  for (const x of [-6.3, 6.3]) {
    const inward = -Math.sign(x);
    wall([x, 1.36, 0.45], [0.08, 2.75, 8.6]);
    wall([x, 3.755, 0.45], [0.08, 0.45, 8.6]);
    glass([x, 3.13, 0.45], [0.048, 0.82, 8.5]);
    for (const y of [2.735, 3.535]) trim([x, y, 0.45], [0.095, 0.075, 8.5]);
    for (const z of [-3.75, -1.65, 0.45, 2.55, 4.65]) {
      frame([x + inward * 0.055, 1.95, z], [0.12, 3.9, 0.14]);
    }
    for (const z of [-2.7, -0.6, 1.5, 3.6]) trim([x, 3.13, z], [0.085, 0.76, 0.045]);
    trim([x + inward * 0.04, 0.17, 0.45], [0.045, 0.34, 8.4]);
  }

  // Roof and purlins sit above the continuous transverse girders.
  ceiling([0, 3.99, 0.45], [12.68, 0.12, 8.6]);
  for (let x = -6; x <= 6; x += 2) {
    frame([x, 3.77, 0.45], [0.075, 0.24, 8.42]);
    trim([x, 3.655, 0.45], [0.16, 0.035, 8.42]);
  }
  for (let z = -3.5; z <= 4.5; z += 0.5) trim([0, 3.92, z], [12.55, 0.055, 0.042]);

  for (const x of [-4, -2, 0, 2, 4]) {
    trim([x, 0.5, -3.74], [1.97, 0.94, 0.04]);
    trim([x, 2.54, -3.54], [1.96, 0.1, 0.19]);
    trim([x, 1.78, -3.49], [0.05, 1.01, 0.18]);
    trim([x, 3.6, 0], [1.1, 0.11, 0.22]);
    lamp([x, 3.535, 0], [1.04, 0.023, 0.17]);
  }

  // Service door and louvred intake are recessed against opposite end walls.
  frame([6.236, 1.105, 1.5], [0.085, 2.23, 1.14]);
  door([6.184, 1.075, 1.5], [0.034, 2.14, 1.04]);
  frame([6.161, 1.66, 1.5], [0.026, 0.54, 0.33]);
  glass([6.143, 1.66, 1.5], [0.016, 0.47, 0.26]);
  trim([6.135, 1.01, 1.19], [0.095, 0.035, 0.16]);
  frame([-6.218, 1.42, -0.6], [0.12, 0.77, 1.55]);
  for (let row = 0; row < 7; row++) {
    trim([-6.154, 1.14 + row * 0.09, -0.6], [0.05, 0.034, 1.44]);
  }

  const unitBox = geometry('factory-unit-box', () => new T.BoxGeometry());
  for (const { name, material, poses } of batches) instances(room, name, unitBox, material, poses);

  const header = geometry('factory-unit-header', () => new T.CylinderGeometry(1, 1, 1, 32));
  const pipes: Placement[] = [],
    clamps: Placement[] = [];
  for (let row = 0; row < 3; row++) {
    const radius = 0.07 + row * 0.012;
    const y = 1.45 + row * 0.35;
    pipes.push({ at: [0, y, -3.33], scale: [radius, 12, radius], rotation: [0, 0, -Math.PI / 2] });
    for (const x of [-4.5, -2, 1.5, 4.2]) {
      clamps.push({
        at: [x, y, -3.33],
        scale: [radius + 0.01, 0.055, radius + 0.01],
        rotation: [0, 0, -Math.PI / 2],
      });
    }
  }
  instances(room, 'Process headers', header, mat.steel, pipes);
  instances(room, 'Header pipe clamps', header, mat.iron, clamps);
  return room;
}

export function FactoryRoom() {
  const room = useMemo(createFactoryRoom, []);
  useEffect(
    () => () => {
      const shared = new Set<T.Material>(Object.values(mat)),
        owned = new Set<T.Material>();
      room.traverse((object) => {
        if (object instanceof T.InstancedMesh) {
          object.dispose();
          if (!shared.has(object.material)) owned.add(object.material);
        }
      });
      owned.forEach((material) => material.dispose());
    },
    [room],
  );
  return <primitive object={room} />;
}
