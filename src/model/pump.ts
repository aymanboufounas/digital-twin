import * as T from 'three';
import {
  C,
  mat,
  box,
  cylinder,
  lathe,
  torus,
  mesh,
  tube,
  bolts,
  boltRing,
  rotating,
  plate,
} from './geometry';
import { ballBearing } from './motor';
import { inspectionRegion } from './inspection';
import type { Vec } from '../config/sensors';
function flange(
  p: T.Group,
  name: string,
  at: Vec,
  r: number,
  axis: 'x' | 'y',
  material = mat.steel,
) {
  const [x, y, z] = at;
  cylinder(p, name, at, r, 0.032, material, axis);
  cylinder(
    p,
    'Flange gasket',
    [x + (axis === 'x' ? 0.02 : 0), y + (axis === 'y' ? 0.02 : 0), z],
    r * 0.92,
    0.007,
    mat.rubber,
    axis,
  );
  cylinder(
    p,
    'Mating flange',
    [x + (axis === 'x' ? 0.04 : 0), y + (axis === 'y' ? 0.04 : 0), z],
    r,
    0.029,
    material,
    axis,
  );
  boltRing(
    p,
    'Flange studs and nuts',
    [x + (axis === 'x' ? 0.059 : 0), y + (axis === 'y' ? 0.059 : 0), z],
    r * 0.83,
    8,
    0.012,
    axis,
  );
}
export function pumpHousing(b: T.Group, v: T.Group) {
  const shell = new T.Group();
  shell.userData.shell = true;
  shell.name = 'Split bearing pedestal';
  b.add(shell);
  const driveEnd = inspectionRegion(shell, 'P1', 'housing', [0.23, C + 0.052, 0.071]);
  const nonDriveEnd = inspectionRegion(shell, 'P2', 'housing', [0.465, C + 0.063, 0.081]);
  // These two surfaces meet on the same profile so a common casting can show separate end conditions.
  lathe(
    driveEnd,
    'Cast bearing carrier, drive end',
    0.12,
    C,
    0,
    [
      [0, 0],
      [0, 0.083],
      [0.023, 0.094],
      [0.055, 0.094],
      [0.068, 0.079],
      [0.12, 0.09],
      [0.15, 0.105],
      [0.225, 0.105],
    ],
    mat.blueDark,
  );
  lathe(
    nonDriveEnd,
    'Cast bearing carrier, non-drive end',
    0.12,
    C,
    0,
    [
      [0.225, 0.105],
      [0.25, 0.105],
      [0.28, 0.085],
      [0.32, 0.099],
      [0.39, 0.103],
      [0.41, 0.09],
      [0.41, 0],
    ],
    mat.blueDark,
  );
  for (const x of [0.15, 0.23, 0.38, 0.49])
    torus(
      x < 0.345 ? driveEnd : nonDriveEnd,
      'Bearing housing stiffener',
      [x, C, 0],
      x === 0.38 ? 0.102 : 0.093,
      0.008,
      mat.edge,
    );
  for (const [x, housing, station] of [
    [0.23, driveEnd, 'P1'],
    [0.465, nonDriveEnd, 'P2'],
  ] as const) {
    box(b, 'Pedestal soleplate', [x, 0.16, 0], [0.118, 0.043, 0.29], mat.blue, 0.012);
    box(housing, 'Pedestal vertical web', [x, 0.291, 0], [0.074, 0.24, 0.136], mat.blueDark, 0.016);
    for (const z of [-0.12, 0.12]) bolts(b, 'Bearing pedestal bolt', [[x, 0.188, z]], 0.015, 'y');
    ballBearing(b, station, x, 0.065);
    cylinder(
      housing,
      'Grease nipple',
      [x - 0.028, 0.59, -0.025],
      0.009,
      0.027,
      mat.brass,
      'y',
      0.006,
      8,
    );
  }
  const shaft = rotating(b, 'Pump shaft', [0.32, C, 0]);
  cylinder(shaft, 'Polished pump shaft', [0.015, 0, 0], 0.027, 0.68, mat.steel);
  const sealGland = inspectionRegion(v, 'ST1', 'housing', [0.555, C + 0.01, 0.067]);
  const sealStack = inspectionRegion(
    v,
    'ST1',
    'internal',
    [0.571, C + 0.046, 0.046],
    [0, 0.05, 0.29],
  );
  for (let i = 0; i < 8; i++)
    torus(sealStack, 'Seal spring turn', [0.515 + i * 0.007, C, 0], 0.047, 0.0031, mat.silver);
  torus(sealGland, 'Seal instrument gland', [0.555, C, 0], 0.068, 0.012, mat.iron);
  cylinder(sealStack, 'Mechanical seal faces', [0.571, C, 0], 0.066, 0.028, mat.iron);
  const casing = new T.Group();
  casing.name = 'Spiral volute casting';
  casing.userData.shell = true;
  v.add(casing);
  // A growing scroll cross-section wraps the impeller before opening at the discharge.
  const vertices: number[] = [],
    indices: number[] = [];
  const n = 90,
    m = 20;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = t * 2 * Math.PI;
    const path = 0.142 + 0.069 * t,
      section = 0.048 + 0.058 * t;
    for (let j = 0; j <= m; j++) {
      const phi = (j * 2 * Math.PI) / m,
        rad = path + section * Math.cos(phi);
      vertices.push(0.69 + 0.096 * Math.sin(phi), C + rad * Math.sin(a), rad * Math.cos(a));
      if (i < n && j < m) {
        const k = i * (m + 1) + j;
        indices.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const scroll = mat.blue.clone();
  scroll.side = T.DoubleSide;
  mesh(casing, 'Volute spiral waterway', g, scroll);
  lathe(
    casing,
    'Bolted casing cover',
    0.664,
    C,
    0,
    [
      [0, 0],
      [0, 0.238],
      [0.02, 0.254],
      [0.057, 0.255],
      [0.071, 0.243],
      [0.085, 0.237],
      [0.101, 0.201],
      [0.122, 0.177],
      [0.142, 0.145],
      [0.162, 0.119],
      [0.196, 0.097],
      [0.218, 0.091],
      [0.219, 0],
    ],
    mat.blue,
  );
  torus(casing, 'Cover register seam', [0.731, C, 0], 0.248, 0.006, mat.blueDark);
  boltRing(casing, 'Cover cap screws', [0.766, C, 0], 0.223, 12, 0.015);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.1;
    const rib = box(
      casing,
      'Radial cast stiffener',
      [0.8, C + 0.157 * Math.cos(a), 0.157 * Math.sin(a)],
      [0.033, 0.126, 0.016],
      mat.edge,
      0.007,
    );
    rib.rotation.x = a;
  }
  for (const z of [-0.15, 0.15]) {
    box(v, 'Pump foundation foot', [0.68, 0.162, z], [0.203, 0.042, 0.13], mat.blue, 0.012);
    const foot = box(
      casing,
      'Pump support gusset',
      [0.68, 0.263, z * 0.85],
      [0.073, 0.2, 0.066],
      mat.blueDark,
      0.012,
    );
    foot.rotation.x = z < 0 ? 0.28 : -0.28;
    bolts(
      v,
      'Pump hold-down nuts',
      [
        [0.643, 0.19, z + Math.sign(z) * 0.024],
        [0.735, 0.19, z + Math.sign(z) * 0.024],
      ],
      0.015,
      'y',
    );
  }
  tube(
    casing,
    'Tangential discharge neck',
    [
      [0.69, 0.52, 0.198],
      [0.69, 0.62, 0.19],
      [0.69, 0.731, 0.17],
      [0.69, 0.811, 0.148],
    ],
    0.082,
    mat.blue,
    28,
  );
  flange(casing, 'Discharge neck flange', [0.69, 0.805, 0.148], 0.131, 'y', mat.blueDark);
  const imp = rotating(v, 'Six-vane impeller', [0.681, C, 0]);
  cylinder(imp, 'Impeller back shroud', [-0.029, 0, 0], 0.19, 0.012, mat.brass);
  cylinder(imp, 'Impeller hub', [0.01, 0, 0], 0.052, 0.081, mat.brass);
  for (let i = 0; i < 6; i++) {
    const verts: number[] = [],
      idx: number[] = [];
    for (let j = 0; j <= 24; j++) {
      const u = j / 24,
        a = (i * Math.PI) / 3 + u * 0.94,
        rad = 0.043 + 0.144 * u;
      for (const [x, da] of [
        [-0.024, -0.024],
        [0.031 - 0.01 * u, -0.024],
        [0.031 - 0.01 * u, 0.024],
        [-0.024, 0.024],
      ])
        verts.push(x, rad * Math.cos(a + da), rad * Math.sin(a + da));
      if (j < 24)
        for (let k = 0; k < 4; k++) {
          const b = j * 4 + k,
            c = j * 4 + ((k + 1) % 4);
          idx.push(b, c, b + 4, c, c + 4, b + 4);
        }
    }
    const blade = new T.BufferGeometry();
    blade.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    blade.setIndex(idx);
    blade.computeVertexNormals();
    mesh(imp, 'Backward-swept vane ' + (i + 1), blade, mat.brass);
  }
}
const glass = new T.MeshPhysicalMaterial({
  color: '#65aab1',
  metalness: 0.15,
  roughness: 0.14,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: T.DoubleSide,
});
export interface FlowPath {
  parent: T.Group;
  curve: T.CatmullRomCurve3;
  offset: number;
}
export function pipes(inlet: T.Group, outlet: T.Group): FlowPath[] {
  // Short sight sections reveal the flow tracer even in the assembled view.
  const hollow = (
    p: T.Group,
    name: string,
    x: number,
    r: number,
    len: number,
    y: number,
    z: number,
  ) => {
    const a = mesh(p, name, new T.CylinderGeometry(r, r, len, 48, 1, true), glass, [x, y, z]);
    a.rotation.z = -Math.PI / 2;
  };
  flange(inlet, 'Suction flange', [0.886, C, 0], 0.142, 'x', mat.iron);
  cylinder(inlet, 'Suction spool', [1.011, C, 0], 0.086, 0.164, mat.steel);
  hollow(inlet, 'Suction sight glass', 1.157, 0.085, 0.135, C, 0);
  for (const x of [1.088, 1.224])
    torus(inlet, 'Sight-glass collar', [x, C, 0], 0.087, 0.01, mat.iron);
  // Open nozzle with an inside wall and visible bore.
  lathe(
    inlet,
    'Open suction nozzle',
    1.221,
    C,
    0,
    [
      [0, 0.087],
      [0.117, 0.087],
      [0.121, 0.083],
      [0.121, 0.071],
      [0.012, 0.071],
    ],
    mat.steel,
  );
  torus(inlet, 'Suction pipe lip', [1.342, C, 0], 0.078, 0.007, mat.silver);
  cylinder(inlet, 'Interior shadow', [1.239, C, 0], 0.071, 0.003, mat.rubber);
  cylinder(outlet, 'Vertical discharge riser', [0.69, 0.939, 0.148], 0.067, 0.172, mat.steel, 'y');
  const elbow: Vec[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI - (i * Math.PI) / 28;
    elbow.push([0.827 + 0.137 * Math.cos(a), 1.011 + 0.137 * Math.sin(a), 0.148]);
  }
  tube(outlet, 'Long-radius discharge elbow', elbow, 0.067, mat.steel, 32);
  cylinder(outlet, 'Outlet spool', [0.877, 1.148, 0.148], 0.067, 0.105, mat.steel);
  cylinder(outlet, 'Flow meter body', [0.978, 1.148, 0.148], 0.076, 0.1, mat.teal);
  torus(outlet, 'Meter clamp A', [0.923, 1.148, 0.148], 0.077, 0.008, mat.iron);
  torus(outlet, 'Meter clamp B', [1.035, 1.148, 0.148], 0.077, 0.008, mat.iron);
  hollow(outlet, 'Discharge sight glass', 1.108, 0.065, 0.137, 1.148, 0.148);
  flange(outlet, 'Outlet flange', [1.19, 1.148, 0.148], 0.111, 'x', mat.iron);
  cylinder(outlet, 'Outlet bore', [1.249, 1.148, 0.148], 0.058, 0.004, mat.rubber);
  const path = (p: T.Group, points: Vec[], offset: number) => ({
    parent: p,
    curve: new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v))),
    offset,
  });
  return [
    path(
      inlet,
      [
        [1.33, C, 0],
        [1.15, C, 0],
        [0.89, C, 0],
      ],
      0,
    ),
    path(outlet, [[0.69, 0.84, 0.148], ...elbow, [0.96, 1.148, 0.148], [1.23, 1.148, 0.148]], 0.36),
  ];
}
export function baseplate(p: T.Group) {
  box(p, 'Machined baseplate deck', [0.012, 0.114, 0], [2.42, 0.052, 0.634], mat.iron, 0.02);
  for (const z of [-0.283, 0.283]) {
    box(p, 'Welded channel beam', [0.012, 0.064, z], [2.39, 0.075, 0.044], mat.navy, 0.006);
    box(p, 'Beam lower flange', [0.012, 0.025, z], [2.402, 0.019, 0.087], mat.iron, 0.005);
    for (const x of [-1.09, -0.4, 0.4, 1.09]) {
      box(p, 'Foundation pad', [x, 0.014, z], [0.205, 0.018, 0.131], mat.rubber, 0.004);
      bolts(p, 'Foundation anchor', [[x, 0.151, z]], 0.019, 'y');
    }
  }
  for (const x of [-0.96, -0.26, 0.41, 0.97])
    box(p, 'Base crossmember', [x, 0.068, 0], [0.054, 0.076, 0.53], mat.navy, 0.007);
  plate(p, 'Asset tag', [0.19, 0.093, 0.321], 0.245, 0.06, 'P-101', 'PROCESS WATER');
}
