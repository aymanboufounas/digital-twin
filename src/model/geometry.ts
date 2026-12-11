import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Vec } from '../config/sensors';

const cache = new Map<string, T.BufferGeometry>();
export function geometry(key: string, make: () => T.BufferGeometry) {
  let g = cache.get(key);
  if (!g) {
    g = make();
    g.userData.pooled = true;
    cache.set(key, g);
  }
  return g;
}
export function metal(color: T.ColorRepresentation, roughness = 0.42, metalness = 0.48) {
  return new T.MeshStandardMaterial({ color, roughness, metalness });
}
export const mat = {
  blue: metal('#1763a3', 0.38, 0.38),
  blueDark: metal('#124774', 0.45, 0.44),
  edge: metal('#297bb7', 0.36, 0.48),
  navy: metal('#243843', 0.54, 0.7),
  iron: metal('#465864', 0.49, 0.66),
  steel: metal('#aebec4', 0.3, 0.81),
  silver: metal('#d2dadd', 0.28, 0.65),
  amber: metal('#f1a80c', 0.43, 0.42),
  brass: metal('#c49b4c', 0.32, 0.72),
  rubber: metal('#19232b', 0.77, 0.08),
  teal: metal('#42a5a4', 0.38, 0.44),
  copper: metal('#b5754a', 0.31, 0.66),
};
export function mesh(
  parent: T.Object3D,
  name: string,
  geo: T.BufferGeometry,
  material: T.Material,
  at: Vec = [0, 0, 0],
) {
  const m = new T.Mesh(geo, material);
  m.name = name;
  m.position.set(...at);
  parent.add(m);
  return m;
}
export function box(p: T.Object3D, name: string, at: Vec, size: Vec, m: T.Material, r = 0) {
  const [x, y, z] = size,
    radius = Math.min(r, x * 0.42, y * 0.42, z * 0.42);
  const g = geometry('b' + [...size, radius].join('/'), () =>
    radius ? new RoundedBoxGeometry(x, y, z, 2, radius) : new T.BoxGeometry(x, y, z),
  );
  return mesh(p, name, g, m, at);
}
export function cylinder(
  p: T.Object3D,
  name: string,
  at: Vec,
  r: number,
  len: number,
  m: T.Material,
  axis: 'x' | 'y' | 'z' = 'x',
  r2 = r,
  segments = 40,
) {
  const g = geometry(
    'c' + [r, r2, len, segments].join('/'),
    () => new T.CylinderGeometry(r, r2, len, segments),
  );
  const a = mesh(p, name, g, m, at);
  if (axis === 'x') a.rotation.z = -Math.PI / 2;
  if (axis === 'z') a.rotation.x = Math.PI / 2;
  return a;
}
export function lathe(
  p: T.Object3D,
  name: string,
  x: number,
  y: number,
  z: number,
  profile: number[][],
  m: T.Material,
) {
  const g = new T.LatheGeometry(
    profile.map(([length, r]) => new T.Vector2(r, length)),
    60,
  );
  const a = mesh(p, name, g, m, [x, y, z]);
  a.rotation.z = -Math.PI / 2;
  return a;
}
export function tube(
  p: T.Object3D,
  name: string,
  points: Vec[],
  r: number,
  m: T.Material,
  radial = 12,
) {
  return mesh(
    p,
    name,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map((q) => new T.Vector3(...q))),
      Math.max(20, points.length * 8),
      r,
      radial,
      false,
    ),
    m,
  );
}
export function torus(
  p: T.Object3D,
  name: string,
  at: Vec,
  r: number,
  section: number,
  m: T.Material,
  axis: 'x' | 'y' | 'z' = 'x',
) {
  const a = mesh(
    p,
    name,
    geometry('t' + r + '/' + section, () => new T.TorusGeometry(r, section, 8, 64)),
    m,
    at,
  );
  if (axis === 'x') a.rotation.y = Math.PI / 2;
  if (axis === 'y') a.rotation.x = Math.PI / 2;
  return a;
}
interface Pose {
  at: Vec;
  rotation?: Vec;
  scale?: Vec;
}
export function instances(
  p: T.Object3D,
  name: string,
  g: T.BufferGeometry,
  m: T.Material,
  poses: Pose[],
) {
  const a = new T.InstancedMesh(g, m, poses.length),
    helper = new T.Object3D();
  a.name = name;
  poses.forEach((pose, i) => {
    helper.position.set(...pose.at);
    helper.rotation.set(...(pose.rotation ?? [0, 0, 0]));
    helper.scale.set(...(pose.scale ?? [1, 1, 1]));
    helper.updateMatrix();
    a.setMatrixAt(i, helper.matrix);
  });
  a.computeBoundingSphere();
  p.add(a);
  return a;
}
export function bolts(
  p: T.Object3D,
  name: string,
  points: Vec[],
  r = 0.014,
  axis: 'x' | 'y' | 'z' = 'x',
) {
  const rot: Vec =
    axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  return instances(
    p,
    name,
    geometry('hex' + r, () => new T.CylinderGeometry(r, r, r * 0.9, 6)),
    mat.silver,
    points.map((at) => ({ at, rotation: rot })),
  );
}
export function boltRing(
  p: T.Object3D,
  name: string,
  at: Vec,
  rad: number,
  n: number,
  head = 0.012,
  axis: 'x' | 'y' = 'x',
) {
  const [x, y, z] = at,
    pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * (i + 0.5)) / n;
    pts.push(
      axis === 'x'
        ? [x, y + rad * Math.cos(a), z + rad * Math.sin(a)]
        : [x + rad * Math.cos(a), y, z + rad * Math.sin(a)],
    );
  }
  return bolts(p, name, pts, head, axis);
}
export function plate(
  p: T.Object3D,
  name: string,
  at: Vec,
  w: number,
  h: number,
  title: string,
  sub: string,
) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c0cbca';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#43515a';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#1d2b31';
  ctx.font = 'bold 59px monospace';
  ctx.fillText(title, 24, 78);
  ctx.font = '28px monospace';
  ctx.fillText(sub, 25, 122);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return mesh(
    p,
    name,
    new T.PlaneGeometry(w, h),
    new T.MeshStandardMaterial({ map: tex, metalness: 0.38, roughness: 0.55 }),
    at,
  );
}
export function rotating(p: T.Object3D, name: string, at: Vec) {
  const group = new T.Group();
  group.name = name;
  group.position.set(...at);
  group.userData.rotates = true;
  p.add(group);
  return group;
}
export const C = 0.485;
