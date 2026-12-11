import * as T from 'three';
import {
  C,
  box,
  cylinder,
  torus,
  tube,
  lathe,
  mat,
  instances,
  geometry,
  bolts,
  boltRing,
  plate,
  rotating,
  mesh,
} from './geometry';
import type { Vec } from '../config/sensors';
import { inspectionRegion } from './inspection';
export function electricMotor(p: T.Group, fan: T.Group) {
  const shell = new T.Group();
  shell.name = 'Cast motor housing';
  shell.userData.shell = true;
  p.add(shell);
  const statorCase = inspectionRegion(shell, 'WT1', 'housing', [-0.74, C + 0.167, 0.166]);
  const endShield = inspectionRegion(shell, 'M2', 'housing', [-0.351, C + 0.098, 0.172]);
  lathe(
    statorCase,
    'Barrel casting',
    -0.94,
    C,
    0,
    [
      [0, 0],
      [0, 0.19],
      [0.035, 0.217],
      [0.09, 0.226],
      [0.48, 0.226],
      [0.55, 0.213],
      [0.575, 0.18],
      [0.6, 0.145],
      [0.6, 0],
    ],
    mat.blue,
  );
  const finPoses = [];
  for (let i = 0; i < 52; i++) {
    const a = (2 * Math.PI * i) / 52;
    finPoses.push({
      at: [-0.654, C + 0.239 * Math.cos(a), 0.239 * Math.sin(a)] as Vec,
      rotation: [a, 0, 0] as Vec,
    });
  }
  instances(
    statorCase,
    'Longitudinal cast cooling fins',
    geometry('motor-fins', () => new T.BoxGeometry(0.485, 0.041, 0.009)),
    mat.edge,
    finPoses,
  );
  for (const [x, r] of [
    [-0.91, 0.219],
    [-0.867, 0.221],
    [-0.407, 0.219],
    [-0.363, 0.205],
  ])
    torus(shell, 'Raised casting seam', [x, C, 0], r, 0.009, mat.blueDark);
  lathe(
    endShield,
    'Drive end shield',
    -0.4,
    C,
    0,
    [
      [0, 0.01],
      [0, 0.212],
      [0.019, 0.222],
      [0.055, 0.211],
      [0.086, 0.176],
      [0.105, 0.13],
      [0.12, 0.105],
      [0.127, 0.088],
      [0.128, 0],
    ],
    mat.blue,
  );
  boltRing(endShield, 'End shield fasteners', [-0.325, C, 0], 0.18, 8, 0.012);
  for (const x of [-0.88, -0.42]) {
    for (const z of [-0.17, 0.17]) {
      box(p, 'Cast motor foot', [x, 0.17, z], [0.145, 0.055, 0.16], mat.blue, 0.016);
      const support = box(
        p,
        'Foot web',
        [x, 0.25, z * 0.78],
        [0.083, 0.16, 0.07],
        mat.blueDark,
        0.012,
      );
      support.rotation.x = z > 0 ? -0.25 : 0.25;
    }
    bolts(
      p,
      'Hold-down nuts',
      [-0.225, 0.225].map((z) => [x, 0.203, z] as Vec),
      0.021,
      'y',
    );
  }
  box(shell, 'Terminal pedestal', [-0.6, 0.709, 0], [0.21, 0.095, 0.16], mat.blueDark, 0.013);
  box(shell, 'Terminal box', [-0.6, 0.793, 0.003], [0.282, 0.117, 0.204], mat.blue, 0.023);
  box(
    shell,
    'Terminal cover gasket',
    [-0.6, 0.852, 0.003],
    [0.294, 0.009, 0.216],
    mat.rubber,
    0.003,
  );
  box(shell, 'Terminal cover', [-0.6, 0.865, 0.003], [0.303, 0.023, 0.226], mat.edge, 0.008);
  bolts(
    shell,
    'Terminal lid fasteners',
    [-0.727, -0.473].flatMap((x) => [-0.082, 0.088].map((z) => [x, 0.881, z] as Vec)),
    0.009,
    'y',
  );
  cylinder(shell, 'Power cable gland', [-0.65, 0.787, 0.129], 0.03, 0.057, mat.brass, 'z', 0.03, 8);
  tube(
    p,
    'Flexible electrical conduit',
    [
      [-0.65, 0.787, 0.15],
      [-0.67, 0.771, 0.205],
      [-0.72, 0.685, 0.239],
      [-0.75, 0.43, 0.27],
      [-0.82, 0.19, 0.273],
      [-0.99, 0.14, 0.272],
    ],
    0.014,
    mat.rubber,
  );
  plate(
    shell,
    'Motor specification plate',
    [-0.635, 0.567, 0.245],
    0.255,
    0.079,
    'IE3  /  37 kW',
    '3~  400 V   50 Hz',
  );
  torus(shell, 'Lifting eye', [-0.827, 0.764, 0], 0.026, 0.006, mat.iron, 'z');
  cylinder(shell, 'Lift eye boss', [-0.827, 0.723, 0], 0.017, 0.042, mat.blueDark, 'y');
  const fanShell = new T.Group();
  fanShell.name = 'Ventilated fan shroud';
  fanShell.userData.shell = true;
  fan.add(fanShell);
  const nonDriveCover = inspectionRegion(fanShell, 'M1', 'housing', [-0.98, C + 0.105, 0.19]);
  lathe(
    nonDriveCover,
    'Spun fan cowl',
    -1.12,
    C,
    0,
    [
      [0, 0.147],
      [0.01, 0.185],
      [0.042, 0.215],
      [0.081, 0.225],
      [0.16, 0.224],
      [0.185, 0.216],
    ],
    mat.blueDark,
  );
  for (let i = 0; i < 8; i++)
    torus(fanShell, 'Fan intake grille', [-1.123, C, 0], 0.027 + i * 0.02, 0.004, mat.iron);
  const gr = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    gr.push({
      at: [-1.125, C + 0.092 * Math.cos(a), 0.092 * Math.sin(a)] as Vec,
      rotation: [a, 0, 0] as Vec,
    });
  }
  instances(
    fanShell,
    'Fan grille spokes',
    geometry('grill', () => new T.BoxGeometry(0.008, 0.17, 0.005)),
    mat.blueDark,
    gr,
  );
  const blades = rotating(fan, 'Cooling fan', [-1.055, C, 0]);
  cylinder(blades, 'Fan hub', [0, 0, 0], 0.056, 0.065, mat.rubber);
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * Math.PI) / 9;
    const b = box(
      blades,
      'Pitched fan blade',
      [0.005, 0.119 * Math.cos(a), 0.119 * Math.sin(a)],
      [0.041, 0.132, 0.018],
      mat.iron,
      0.006,
    );
    b.rotation.set(a, 0.32, 0.12);
  }
  const winding = inspectionRegion(p, 'WT1', 'internal', [0, 0.166, 0.019], [0, 0.06, 0.46]);
  winding.position.set(-0.66, C, 0);
  // Each stationary winding loop runs lengthwise outside the rotor, with a return at each end.
  const loop = geometry('stator coil', () => {
    const curve = new T.CatmullRomCurve3(
      [
        new T.Vector3(-0.2, 0.166, -0.019),
        new T.Vector3(-0.245, 0.177, 0),
        new T.Vector3(-0.2, 0.166, 0.019),
        new T.Vector3(0.2, 0.166, 0.019),
        new T.Vector3(0.245, 0.177, 0),
        new T.Vector3(0.2, 0.166, -0.019),
      ],
      true,
    );
    return new T.TubeGeometry(curve, 48, 0.008, 6, true);
  });
  const coils = Array.from({ length: 24 }, (_, i) => ({
    at: [0, 0, 0] as Vec,
    rotation: [(i * Math.PI) / 12, 0, 0] as Vec,
  }));
  instances(winding, 'Stator winding loops', loop, mat.copper, coils);
  const rotor = rotating(p, 'Induction rotor', [-0.66, C, 0]);
  cylinder(rotor, 'Laminated rotor core', [0, 0, 0], 0.145, 0.43, mat.iron);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const b = box(
      rotor,
      'Rotor conductor',
      [0, 0.146 * Math.cos(a), 0.146 * Math.sin(a)],
      [0.43, 0.008, 0.007],
      mat.copper,
    );
    b.rotation.x = a;
  }
  cylinder(rotor, 'Stainless motor shaft', [0.065, 0, 0], 0.036, 0.89, mat.steel);
  ballBearing(fan, 'M1', -0.932, 0.079);
  ballBearing(p, 'M2', -0.35, 0.079);
}
export function ballBearing(
  owner: T.Group,
  station: 'M1' | 'M2' | 'P1' | 'P2',
  x: number,
  r: number,
) {
  const p = inspectionRegion(owner, station, 'internal', [0, r * 0.6, r * 0.8], [0, 0.11, 0.32]);
  p.position.set(x, C, 0);
  torus(p, 'Bearing outer race', [0, 0, 0], r, 0.012, mat.silver);
  torus(p, 'Bearing inner race', [0, 0, 0], r * 0.64, 0.009, mat.steel);
  const poses = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    poses.push({ at: [0, r * 0.82 * Math.cos(a), r * 0.82 * Math.sin(a)] as Vec });
  }
  instances(
    p,
    'Rolling elements',
    geometry('ball' + r, () => new T.SphereGeometry(r * 0.12, 10, 8)),
    mat.silver,
    poses,
  );
}
export function coupling(p: T.Group, guard: T.Group) {
  const axle = rotating(p, 'Flexible shaft coupling', [-0.075, C, 0]);
  for (const x of [-0.055, 0.055])
    cylinder(axle, 'Coupling jaw hub', [x, 0, 0], 0.075, 0.061, mat.steel);
  cylinder(axle, 'Elastomer spider', [0, 0, 0], 0.08, 0.056, mat.amber);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    box(
      axle,
      'Interlocking coupling jaw',
      [0, 0.062 * Math.cos(a), 0.062 * Math.sin(a)],
      [0.056, 0.027, 0.025],
      mat.iron,
      0.005,
    ).rotation.x = a;
  }
  const skin = new T.Group();
  skin.userData.shell = true;
  skin.name = 'Removable perforated coupling guard';
  guard.add(skin);
  const v: number[] = [],
    idx: number[] = [];
  const point = (x: number, a: number) => v.push(x, C + 0.139 * Math.cos(a), 0.139 * Math.sin(a));
  const nx = 22,
    na = 25,
    a0 = -2.04,
    a1 = 2.04,
    x0 = -0.265,
    x1 = 0.125;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < na; j++) {
      const xl = x0 + ((x1 - x0) * i) / nx,
        xr = xl + (x1 - x0) / nx,
        al = a0 + ((a1 - a0) * j) / na,
        ar = al + (a1 - a0) / na,
        dx = (xr - xl) * 0.2,
        da = (ar - al) * 0.2,
        b = v.length / 3;
      point(xl, al);
      point(xr, al);
      point(xr, ar);
      point(xl, ar);
      point(xl + dx, al + da);
      point(xr - dx, al + da);
      point(xr - dx, ar - da);
      point(xl + dx, ar - da);
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        idx.push(b + k, b + 4 + k, b + n, b + n, b + 4 + k, b + 4 + n);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const safety = mat.amber.clone();
  safety.side = T.DoubleSide;
  mesh(skin, 'Punched curved steel sheet', g, safety);
  for (const x of [x0, x1]) {
    const pts: Vec[] = [];
    for (let i = 0; i <= 25; i++) {
      const a = a0 + ((a1 - a0) * i) / 25;
      pts.push([x, C + 0.14 * Math.cos(a), 0.14 * Math.sin(a)]);
    }
    tube(skin, 'Guard rolled rim', pts, 0.009, mat.amber);
  }
  for (const z of [-0.124, 0.124]) {
    box(skin, 'Guard side skirt', [-0.07, 0.36, z], [0.407, 0.116, 0.012], mat.amber, 0.005);
    for (const x of [-0.22, 0.085]) {
      box(guard, 'Guard mounting bracket', [x, 0.232, z], [0.036, 0.15, 0.015], mat.iron, 0.003);
      bolts(skin, 'Captive guard screw', [[x, 0.346, z + Math.sign(z) * 0.009]], 0.011, 'z');
    }
  }
}
