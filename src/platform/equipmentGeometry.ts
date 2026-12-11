import * as T from 'three';
import type { Mode, Vec } from '../config/sensors';
import { box, cylinder, torus, tube, lathe, mesh, mat, geometry, instances, bolts, boltRing, plate } from '../model/geometry';
import type { AssetKind } from './factory';

const tau = Math.PI * 2;
const times = <TValue,>(n: number, make: (index: number) => TValue) => Array.from({ length: n }, (_, i) => make(i));
type Animation = (phase: number) => void;

function group(parent: T.Object3D, at: Vec = [0, 0, 0]) {
  const child = new T.Group();
  child.position.set(...at);
  parent.add(child);
  return child;
}

function shell(parent: T.Object3D) {
  const child = group(parent);
  child.userData.shell = true;
  return child;
}

function strut(parent: T.Group, name: string, a: Vec, b: Vec, radius: number, material: T.Material) {
  const from = new T.Vector3(...a);
  const to = new T.Vector3(...b);
  const direction = to.clone().sub(from);
  const middle = from.lerp(to, .5);
  const piece = cylinder(parent, name, [middle.x, middle.y, middle.z], radius, direction.length(), material, 'y', radius, 12);
  piece.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
  return piece;
}

function mountFeet(parent: T.Group, xs: number[], halfWidth: number, height: number) {
  for (const x of xs) for (const z of [-halfWidth, halfWidth]) {
    box(parent, 'Foot plate', [x, .045, z], [.27, .07, .25], mat.navy, .016);
    box(parent, 'Support leg', [x, height / 2 + .05, z], [.095, height, .095], mat.edge, .008);
    bolts(parent, 'Anchor bolts', [[x - .09, .09, z], [x + .09, .09, z]], .023, 'y');
  }
}

function ribbedMotor(parent: T.Group, x: number, y: number, z: number, radius: number, length: number) {
  const body = group(parent, [x, y, z]);
  cylinder(body, 'Motor frame', [0, 0, 0], radius, length, mat.blueDark);
  const fins = times(30, i => {
    const a = tau * i / 30;
    return { at: [0, Math.cos(a) * radius, Math.sin(a) * radius] as Vec, rotation: [a, 0, 0] as Vec };
  });
  instances(body, 'Longitudinal cooling fins', geometry('aux motor fins' + length + radius, () => new T.BoxGeometry(length * .88, radius * .26, .014)), mat.edge, fins);
  for (const sign of [-1, 1]) {
    cylinder(body, 'Cast end cap', [sign * length / 2, 0, 0], radius * 1.04, .07, mat.blue);
    boltRing(body, 'Cover fasteners', [sign * (length / 2 + .039), 0, 0], radius * .79, 6, .012);
  }
  box(body, 'Terminal box', [0, radius + .06, 0], [.2, .12, .17], mat.blue, .012);
  return body;
}

function bearing(parent: T.Group, x: number, y: number, radius: number) {
  torus(parent, 'Outer bearing race', [x, y, 0], radius, .019, mat.silver);
  torus(parent, 'Inner bearing race', [x, y, 0], radius * .62, .018, mat.iron);
  const balls = times(12, i => ({ at: [x, y + Math.cos(tau * i / 12) * radius * .82, Math.sin(tau * i / 12) * radius * .82] as Vec }));
  instances(parent, 'Bearing balls', geometry('machine bearing ball' + radius, () => new T.SphereGeometry(radius * .15, 10, 8)), mat.steel, balls);
}

type AddPart = (id: string, travel: Vec) => T.Group;

function compressor(part: AddPart, animate: Animation[]) {
  const receiver = part('receiver', [0, 0, 0]);
  mountFeet(receiver, [-.79, .79], .24, .36);
  const vessel = shell(receiver);
  lathe(vessel, 'Welded pressure vessel', 0, .66, 0, [
    [-1.24, .01], [-1.22, .14], [-1.16, .27], [-1.08, .36], [-.98, .405],
    [.98, .405], [1.08, .36], [1.16, .27], [1.22, .14], [1.24, .01],
  ], mat.blue);
  for (const x of [-.98, .98]) torus(vessel, 'Circumferential weld', [x, .66, 0], .407, .012, mat.edge);
  plate(vessel, 'Receiver plate', [0, .67, .41], .5, .14, 'C-201', 'AIR RECEIVER');
  box(receiver, 'Equipment mounting deck', [0, 1.09, 0], [1.9, .075, .54], mat.navy, .022);
  const head = part('head', [0, .22, -.34]);
  const heads = shell(head);
  box(heads, 'Compressor crankcase', [.44, 1.28, 0], [.47, .32, .4], mat.iron, .048);
  const moving = part('pistons', [.08, .18, .35]);
  for (const side of [-1, 1]) {
    const bank = group(heads, [.44, 1.30, 0]);
    bank.rotation.z = side * .50;
    cylinder(bank, 'Cylinder barrel', [0, .26, 0], .115, .4, mat.iron, 'y');
    for (let i = 0; i < 8; i++) cylinder(bank, 'Cooling fin', [0, .14 + i * .043, 0], .16, .018, mat.silver, 'y', .16, 22);
    box(bank, 'Valve head', [0, .51, 0], [.3, .095, .26], mat.blueDark, .02);
    for (const x of [-.10, .10]) for (const z of [-.095, .095]) {
      cylinder(bank, 'Head stud', [x, .34, z], .012, .42, mat.steel, 'y', .012, 8);
    }
    const bore = group(moving, [.44, 1.30, 0]);
    bore.rotation.z = side * .50;
    const piston = group(bore);
    cylinder(piston, 'Piston crown', [0, 0, 0], .104, .11, mat.silver, 'y');
    for (const y of [.014, .035]) torus(piston, 'Piston ring', [0, y, 0], .104, .005, mat.iron, 'y');
    const rod = strut(bore, 'Connecting rod', [0, 0, 0], [0, .24, 0], .027, mat.steel);
    animate.push(phase => {
      const theta = phase + (side === 1 ? Math.PI : 0);
      const pinX = .06 * Math.sin(theta), pinY = .06 * Math.cos(theta);
      const crownY = pinY + Math.sqrt(.27 ** 2 - pinX ** 2);
      piston.position.y = crownY;
      rod.position.set(pinX / 2, (pinY + crownY) / 2, 0);
      rod.rotation.z = Math.atan2(pinX, crownY - pinY);
      rod.scale.y = .27 / .24;
    });
  }
  cylinder(moving, 'Crankshaft', [.44, 1.30, 0], .055, .58, mat.steel, 'z');

  const crankBearing = part('bearing', [.47, .13, .62]);
  const cartridge = group(crankBearing, [.44, 1.30, .205]);
  cartridge.rotation.y = -Math.PI / 2;
  const housing = shell(cartridge);
  torus(housing, 'Crankshaft bearing carrier', [0,0,0], .113, .023, mat.blueDark);
  bearing(cartridge, .008, 0, .089);
  boltRing(housing, 'Bearing retainer screws', [.021,0,0], .113, 6, .012);
  const locator = group(cartridge, [.037,.055,.061]);
  locator.name = 'Crankshaft bearing inspection point';

  const drive = part('drive', [-.28, .1, .27]);
  ribbedMotor(drive, -.59, 1.35, 0, .20, .52).rotation.y = Math.PI / 2;
  const wheel = group(drive, [.44, 1.31, .29]);
  torus(wheel, 'Flywheel rim', [0, 0, 0], .268, .026, mat.amber, 'z');
  cylinder(wheel, 'Flywheel hub', [0, 0, 0], .063, .10, mat.iron, 'z');
  for (let i = 0; i < 6; i++) {
    const a = tau * i / 6;
    strut(wheel, 'Flywheel spoke', [0, 0, 0], [.254 * Math.cos(a), .254 * Math.sin(a), 0], .019, mat.amber);
  }
  for (const z of [.274, .307]) {
    torus(drive, 'Motor pulley', [-.59, 1.35, z], .115, .016, mat.iron, 'z');
    const beltPath: Vec[] = [[-.59, 1.465, z], [.43, 1.582, z], [.64, 1.48, z], [.714, 1.31, z], [.64, 1.14, z], [.44, 1.04, z], [-.59, 1.235, z], [-.695, 1.29, z], [-.705, 1.35, z], [-.68, 1.42, z], [-.59, 1.465, z]];
    tube(drive, 'Transmission belt', beltPath, .015, mat.rubber, 8);
  }
  const cover = shell(drive);
  const rim: Vec[] = [[-.77, 1.35, .35], [-.72, 1.48, .35], [-.60, 1.51, .35], [.43, 1.62, .35], [.69, 1.5, .35], [.76, 1.31, .35], [.68, 1.11, .35], [.44, 1.0, .35], [-.59, 1.19, .35], [-.73, 1.24, .35], [-.77, 1.35, .35]];
  tube(cover, 'Belt guard rolled edge', rim, .015, mat.amber, 8);
  const wires: { at: Vec; rotation: Vec; scale: Vec }[] = [];
  for (const slope of [-.9, .9]) for (let column = -24; column <= 25; column++) {
    let first: Vec | undefined, last: Vec | undefined;
    for (let k = 0; k <= 120; k++) {
      const x = -.78 + k * .013, fraction = T.MathUtils.clamp((x + .59) / 1.03, 0, 1);
      const y = 1.30 + column * .06 + slope * x;
      const cx = -.59 + 1.03 * fraction, cy = 1.35 - .04 * fraction, r = .155 + .146 * fraction;
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) {
        first ??= [x, y, .35]; last = [x, y, .35];
      }
    }
    if (first && last) {
      const dx = last[0] - first[0], dy = last[1] - first[1], length = Math.hypot(dx, dy);
      if (length > .015) wires.push({ at: [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2, .35], rotation: [0, 0, -Math.atan2(dx, dy)], scale: [1, length, 1] });
    }
  }
  instances(cover, 'Expanded metal belt guard', geometry('compressor mesh guard', () => new T.CylinderGeometry(.0035, .0035, 1, 5)), mat.iron, wires);
  animate.push(phase => { wheel.rotation.z = -phase; });
  const manifold = part('manifold', [.27, .20, 0]);
  tube(manifold, 'Delivery pipe', [[.68, 1.75, 0], [.91, 1.74, 0], [1.00, 1.62, 0], [1.00, 1.12, 0], [.92, 1.04, 0]], .031, mat.copper);
  tube(manifold, 'Interstage balance pipe', [[.21, 1.77, -.01], [.18, 1.81, -.14], [.44, 1.83, -.22], [.69, 1.80, -.12], [.68, 1.74, 0]], .022, mat.copper);
  cylinder(manifold, 'Manifold fitting', [-.05, 1.15, .18], .068, .12, mat.brass, 'y', .068, 6);
  cylinder(manifold, 'Gauge case', [-.05, 1.31, .20], .111, .065, mat.steel, 'z');
  cylinder(manifold, 'Gauge face', [-.05, 1.31, .238], .098, .007, mat.silver, 'z');
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * (.18 + i * .264);
    strut(manifold, 'Dial graduation', [-.05 + .075 * Math.cos(a), 1.31 + .075 * Math.sin(a), .243], [-.05 + .088 * Math.cos(a), 1.31 + .088 * Math.sin(a), .243], .003, mat.navy);
  }
  strut(manifold, 'Gauge pointer', [-.05, 1.31, .248], [.009, 1.36, .248], .006, mat.navy);
}

function motor(part: AddPart, animate: Animation[]) {
  const axisY = .72;
  const housing = part('housing', [0, .04, -.33]);
  mountFeet(housing, [-.53, .53], .29, .25);
  const casing = shell(housing);
  cylinder(casing, 'Finned motor casting', [0, axisY, 0], .424, 1.35, mat.blue);
  const fins = times(42, i => {
    const a = tau * i / 42;
    return { at: [0, axisY + .44 * Math.cos(a), .44 * Math.sin(a)] as Vec, rotation: [a, 0, 0] as Vec };
  });
  instances(casing, 'Cooling ribs', geometry('m301 fins', () => new T.BoxGeometry(1.24, .105, .018)), mat.edge, fins);
  torus(casing, 'Lifting eye', [-.38, 1.25, 0], .075, .016, mat.iron, 'z');
  plate(casing, 'Frame plate', [-.23, .78, .494], .45, .13, 'M-301  /  22 kW', 'MIXER DRIVE MOTOR');
  const terminal = part('terminal', [0, .42, .08]);
  box(terminal, 'Terminal enclosure', [.20, 1.23, 0], [.58, .26, .38], mat.blueDark, .035);
  box(terminal, 'Gasket', [.20, 1.36, 0], [.61, .021, .41], mat.rubber, .01);
  box(terminal, 'Terminal lid', [.20, 1.394, 0], [.62, .05, .42], mat.edge, .014);
  bolts(terminal, 'Lid fasteners', [-.045, .445].flatMap(x => [-.15, .15].map(z => [x, 1.43, z] as Vec)), .024, 'y');
  cylinder(terminal, 'Power gland', [.20, 1.23, .232], .062, .10, mat.brass, 'z', .062, 6);
  tube(terminal, 'Flexible supply conduit', [[.20, 1.23, .27], [.22, 1.18, .45], [.42, .96, .54], [.60, .38, .54], [.83, .20, .56]], .032, mat.rubber);
  const end = part('endshield', [.27, .02, 0]);
  for (const x of [-.73, .73]) {
    const shield = shell(end);
    cylinder(shield, 'Bearing end shield', [x, axisY, 0], .437, .12, mat.blueDark);
    boltRing(shield, 'End shield bolts', [x + Math.sign(x) * .069, axisY, 0], .36, 10, .028);
    bearing(end, x + Math.sign(x) * .057, axisY, .14);
  }
  const winding = part('windings', [0, .04, .62]);
  const coilPath = new T.CatmullRomCurve3([
    [-.55, .288, -.04], [-.65, .32, 0], [-.55, .29, .04], [.55, .29, .04], [.65, .32, 0], [.55, .288, -.04],
  ].map(p => new T.Vector3(...p)), true);
  instances(winding, 'Stator copper loops', geometry('m301 stator loops', () => new T.TubeGeometry(coilPath, 52, .019, 8, true)), mat.copper, times(24, i => ({ at: [0, axisY, 0] as Vec, rotation: [tau * i / 24, 0, 0] as Vec })));
  const rotor = part('rotor', [.83, .04, 0]);
  const spindle = group(rotor, [0, axisY, 0]);
  cylinder(spindle, 'Rotor laminations', [0, 0, 0], .246, 1.08, mat.iron);
  cylinder(spindle, 'Output shaft', [.12, 0, 0], .091, 1.99, mat.steel);
  box(spindle, 'Output key', [.99, .087, 0], [.2, .036, .05], mat.silver, .006);
  const bars = times(26, i => { const a = tau * i / 26; return { at: [0, .244 * Math.cos(a), .244 * Math.sin(a)] as Vec, rotation: [a, 0, .065] as Vec }; });
  instances(spindle, 'Rotor cage bars', geometry('m301 rotor bars', () => new T.BoxGeometry(1.025, .02, .021)), mat.brass, bars);
  animate.push(phase => { spindle.rotation.x = phase; });
}

function conveyor(part: AddPart, animate: Animation[]) {
  const frame = part('frame', [0, 0, 0]);
  const axleY = .82, span = 1.23, radius = .14;
  mountFeet(frame, [-.95, .95], .44, .63);
  for (const z of [-.49, .49]) {
    box(frame, 'Longitudinal rail', [0, .74, z], [2.73, .16, .09], mat.blue, .018);
    box(frame, 'Folded lower flange', [0, .65, z], [2.69, .028, .13], mat.edge, .006);
    strut(frame, 'Diagonal brace', [-.95, .19, z], [.91, .66, z], .025, mat.iron);
    strut(frame, 'Diagonal brace', [.95, .19, z], [-.91, .66, z], .025, mat.iron);
    bolts(frame, 'Rail bolts', times(12, i => [-1.23 + i * .224, .75, z + Math.sign(z) * .05]), .024, 'z');
  }
  for (const x of [-.95, .95]) box(frame, 'Crossmember', [x, .28, 0], [.07, .075, .88], mat.iron);
  plate(frame, 'Conveyor plate', [.31, .747, .546], .33, .104, 'CV-401', 'TRANSFER LINE');

  const belt = part('belt', [0, .38, 0]);
  const cover = shell(belt);
  const race = (r: number) => {
    const path = new T.Shape();
    path.moveTo(-span, axleY + r);
    path.lineTo(span, axleY + r);
    path.absarc(span, axleY, r, Math.PI / 2, -Math.PI / 2, true);
    path.lineTo(-span, axleY - r);
    path.absarc(-span, axleY, r, -Math.PI / 2, Math.PI / 2, true);
    path.closePath();
    return path;
  };
  const outline = race(radius + .012);
  outline.holes.push(race(radius - .011));
  mesh(cover, 'Continuous rubber belt', new T.ExtrudeGeometry(outline, { depth: .82, bevelEnabled: false, curveSegments: 24 }), mat.rubber, [0, 0, -.41]);
  const cleats = instances(cover, 'Moving belt tread', geometry('conveyor tread', () => new T.BoxGeometry(.026, .018, .8)), mat.iron, times(28, () => ({ at: [0, 0, 0] as Vec })));
  const marker = new T.Object3D();
  const length = 4 * span + tau * radius;
  animate.push(phase => {
    for (let i = 0; i < cleats.count; i++) {
      const dist = (i * length / cleats.count + phase * .17) % length;
      if (dist < 2 * span) {
        marker.position.set(-span + dist, axleY + radius + .012, 0); marker.rotation.z = 0;
      } else if (dist < 2 * span + Math.PI * radius) {
        const a = Math.PI / 2 - (dist - 2 * span) / radius;
        marker.position.set(span + (radius + .012) * Math.cos(a), axleY + (radius + .012) * Math.sin(a), 0); marker.rotation.z = a - Math.PI / 2;
      } else if (dist < 4 * span + Math.PI * radius) {
        marker.position.set(span - (dist - 2 * span - Math.PI * radius), axleY - radius - .012, 0); marker.rotation.z = Math.PI;
      } else {
        const a = -Math.PI / 2 - (dist - 4 * span - Math.PI * radius) / radius;
        marker.position.set(-span + (radius + .012) * Math.cos(a), axleY + (radius + .012) * Math.sin(a), 0); marker.rotation.z = a - Math.PI / 2;
      }
      marker.updateMatrix(); cleats.setMatrixAt(i, marker.matrix);
    }
    cleats.instanceMatrix.needsUpdate = true;
  });
  cleats.frustumCulled = false;
  const rollers = part('rollers', [0, .05, -.22]);
  for (let i = 0; i < 11; i++) {
    const x = -span + 2 * span * i / 10, end = i === 0 || i === 10, r = end ? radius - .014 : .079, y = end ? axleY : axleY + radius - .014 - r;
    cylinder(rollers, 'Support roller', [x, y, 0], r, .84, mat.steel, 'z');
    cylinder(rollers, 'Bearing shaft', [x, y, 0], r * .34, 1.04, mat.iron, 'z');
    if (end) for (const z of [-.49, .49]) {
      box(rollers, 'Bearing pedestal', [x, y, z], [.18, .17, .095], mat.blueDark, .028);
      torus(rollers, 'Bearing cover', [x, y, z + Math.sign(z) * .055], .057, .012, mat.silver, 'z');
    }
  }
  const drive = part('drive', [-.1, .06, .4]);
  const gearbox = shell(drive);
  box(gearbox, 'Reduction gearbox', [-1.19, .80, .59], [.32, .34, .26], mat.blue, .045);
  ribbedMotor(drive, -.94, .66, .70, .125, .36);
  cylinder(drive, 'Drive shaft', [-1.23, axleY, .47], .045, .32, mat.steel, 'z');
  for (const [x, y, r] of [[-1.23, .82, .109], [-1.10, .70, .06]]) {
    const gear = group(drive, [x, y, .63]);
    cylinder(gear, 'Gearwheel', [0, 0, 0], r, .053, mat.brass, 'z');
    instances(gear, 'Gear teeth', geometry('gear teeth' + r, () => new T.BoxGeometry(.024, .025, .057)), mat.brass, times(16, i => {
      const a = tau * i / 16; return { at: [r * Math.cos(a), r * Math.sin(a), 0] as Vec, rotation: [0, 0, a] as Vec };
    }));
    animate.push(phase => { gear.rotation.z = phase * (r > .1 ? -1 : 1.8); });
  }
}

function bladeGeometry() {
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, r = .145 + .56 * u, sweep = .46 * u * u, width = .15 + .1 * Math.sin(Math.PI * u);
    for (let j = 0; j <= 6; j++) {
      const v = j / 6 - .5;
      const x = r * Math.cos(sweep) - v * width * Math.sin(sweep), y = r * Math.sin(sweep) + v * width * Math.cos(sweep);
      const z = .10 * (1 - u) + v * (.19 - .11 * u) + .025 * Math.cos(v * Math.PI);
      positions.push(x, y, z);
      if (i < 12 && j < 6) { const n = i * 7 + j; indices.push(n, n + 7, n + 8, n, n + 8, n + 1); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); g.setIndex(indices); g.computeVertexNormals();
  return g;
}

function fan(part: AddPart, animate: Animation[]) {
  const axisY = .99;
  const frame = part('frame', [0, 0, 0]);
  mountFeet(frame, [-.63, .63], .30, .23);
  for (const z of [-.31, .31]) {
    box(frame, 'Mounting skid', [0, .11, z], [1.57, .12, .18], mat.navy, .02);
    for (const side of [-1, 1]) strut(frame, 'Duct support', [side * .63, .21, z], [side * .55, .54, z], .053, mat.blueDark);
  }
  const casing = part('casing', [0, .03, -.28]);
  const duct = shell(casing);
  const barrel = lathe(duct, 'Flared fan duct', 0, axisY, 0, [
    [-.42, .83], [-.41, .87], [-.36, .88], [-.29, .83], [-.21, .80], [.23, .80], [.32, .83], [.38, .89], [.42, .9], [.43, .85], [.36, .82], [.23, .75], [-.23, .75], [-.37, .79], [-.42, .83],
  ], mat.blue);
  barrel.rotation.set(Math.PI / 2, 0, 0);
  for (const z of [-.39, .405]) {
    torus(duct, 'Flange rim', [0, axisY, z], .869, .022, mat.edge, 'z');
    bolts(duct, 'Flange bolts', times(20, i => [.854 * Math.cos(tau * i / 20), axisY + .854 * Math.sin(tau * i / 20), z + Math.sign(z) * .023]), .021, 'z');
  }
  const motor = part('drive', [0, .08, -.47]);
  const support = group(motor, [0, axisY, -.18]);
  ribbedMotor(support, 0, 0, 0, .20, .45).rotation.y = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    strut(support, 'Motor stay', [.17 * Math.cos(a), .17 * Math.sin(a), -.10], [.76 * Math.cos(a), .76 * Math.sin(a), -.15], .032, mat.iron);
  }
  const wheel = part('impeller', [0, .04, .37]);
  const rotor = group(wheel, [0, axisY, .11]);
  cylinder(rotor, 'Rotor hub', [0, 0, 0], .176, .20, mat.silver, 'z', .14);
  cylinder(rotor, 'Nose cone', [0, 0, .125], .106, .10, mat.blueDark, 'z', .15);
  const bladeMaterial = mat.steel.clone(); bladeMaterial.side = T.DoubleSide;
  const blade = geometry('axial fan twisted blade', bladeGeometry);
  for (let i = 0; i < 7; i++)mesh(rotor, 'Swept axial blade', blade, bladeMaterial).rotation.z = i * tau / 7;
  animate.push(phase => { rotor.rotation.z = phase; });
  const guard = part('guard', [0, .03, .75]);
  const grille = shell(guard);
  for (let i = 1; i <= 7; i++)torus(grille, 'Protective grille ring', [0, axisY, .44], i * .113, .009, mat.iron, 'z');
  for (let i = 0; i < 8; i++) {
    const a = i * tau / 8;
    strut(grille, 'Grille spoke', [.10 * Math.cos(a), axisY + .10 * Math.sin(a), .45], [.82 * Math.cos(a), axisY + .82 * Math.sin(a), .43], .009, mat.steel);
  }
}

const builders = { compressor, conveyor, motor, fan };

export function createEquipment(kind: Exclude<AssetKind, 'pump'>) {
  const root = new T.Group();
  const parts: { id: string; group: T.Group; travel: T.Vector3 }[] = [];
  const animations: Animation[] = [];
  const addPart: AddPart = (id, offset) => {
    const owner = group(root);
    owner.userData.part = id;
    parts.push({ id, group: owner, travel: new T.Vector3(...offset) });
    return owner;
  };
  builders[kind](addPart, animations);
  const display: { part: string; material: T.MeshStandardMaterial; original: T.MeshStandardMaterial; shell: boolean }[] = [];
  const originals = new Set<T.Material>(), baseMaterials = new Set<T.Material>(Object.values(mat));
  for (const part of parts) {
    const cache = new Map<string, T.MeshStandardMaterial>();
    part.group.traverse(object => {
      if (!(object instanceof T.Mesh) || !(object.material instanceof T.MeshStandardMaterial)) return;
      let isShell = false;
      for (let p: T.Object3D | null = object; p && p !== part.group; p = p.parent) if (p.userData.shell) isShell = true;
      const original = object.material; originals.add(original);
      const key = original.uuid + String(isShell);
      let material = cache.get(key);
      if (!material) { material = original.clone(); cache.set(key, material); display.push({ part: part.id, material, original, shell: isShell }); }
      object.material = material;
    });
  }
  let phase = 0, spread = 0;
  function tick(dt: number, running: boolean, mode: Mode) {
    spread = T.MathUtils.damp(spread, mode === 'Exploded' ? 1 : 0, 7, dt);
    parts.forEach(part => part.group.position.copy(part.travel).multiplyScalar(spread));
    if (running) phase += dt * 2.6;
    animations.forEach(animate => animate(phase));
  }
  function appearance(mode: Mode, selected: string | null, faultPart?: string) {
    for (const item of display) {
      const ghost = mode === 'X-ray' && item.shell;
      const material = item.material;
      const transparent = ghost || item.original.transparent;
      if (transparent !== material.transparent) material.needsUpdate = true;
      material.transparent = transparent;
      material.opacity = ghost ? .13 : item.original.opacity;
      material.depthWrite = ghost ? false : item.original.depthWrite;
      material.color.copy(item.original.color);
      material.emissive.set(selected === item.part ? '#0d466f' : '#000000');
      if (selected === item.part) material.color.lerp(new T.Color('#71c7ff'), .18);
      if (item.part === faultPart) {
        material.color.set('#ffa945');
        material.emissive.set('#a94b15');
        material.metalness = .28;
      } else material.metalness = item.original.metalness;
    }
  }
  function dispose() {
    const geometries = new Set<T.BufferGeometry>();
    root.traverse(object => {
      if (object instanceof T.Mesh && !object.geometry.userData.pooled) geometries.add(object.geometry);
      if (object instanceof T.InstancedMesh) object.dispose();
    });
    geometries.forEach(g => g.dispose());
    display.forEach(item => item.material.dispose());
    originals.forEach(m => { if (!baseMaterials.has(m)) { if (m instanceof T.MeshStandardMaterial) m.map?.dispose(); m.dispose(); } });
  }
  return { root, tick, appearance, dispose };
}
