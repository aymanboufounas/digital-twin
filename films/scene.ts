// Offline film compositor. Geometry, thermography, thresholds and sample generation
// are imported from the viewer so that the engineering content is reproducible.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAssembly } from '../src/model/assembly';
import { createFactoryRoom } from '../src/model/FactoryRoom';
import { Simulator } from '../src/data/simulation';
import { accept, empty, read, stationStatus } from '../src/data/telemetry';
import { colors, type Mode, type SensorId } from '../src/config/sensors';
type Shot = { start: number; end: number; title: string; caption: string };
const W = 1280,
  H = 720,
  FPS = 24;
const surface = document.createElement('canvas');
surface.width = W;
surface.height = H;
const c = surface.getContext('2d', { alpha: false })!;
const gl = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
gl.setClearColor(0, 0);
gl.toneMapping = T.ACESFilmicToneMapping;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(31, 1, 0.028, 45),
  model = createAssembly(),
  room = createFactoryRoom();
scene.add(model.root, room);
const grid = new T.GridHelper(16, 80, '#2c4149', '#263840');
grid.position.y = -0.01;
grid.material.transparent = true;
grid.material.opacity = 0.45;
scene.add(grid);
const env = new RoomEnvironment(),
  pm = new T.PMREMGenerator(gl),
  sky = pm.fromScene(env, 0.03);
scene.environment = sky.texture;
scene.environmentIntensity = 0.64;
pm.dispose();
env.dispose();
scene.add(new T.HemisphereLight('#eaf5ff', '#48535b', 0.9));
for (const [x, y, z, p, col] of [
  [-2, 5, 3, 2.1, 0xfff2df],
  [2, 2, -3, 1.6, 0xbddaff],
  [1, 1, 3, 0.45, 0xffffff],
]) {
  const l = new T.DirectionalLight(col, p);
  l.position.set(x, y, z);
  scene.add(l);
}
const sh = document.createElement('canvas');
sh.width = 128;
sh.height = 128;
const sc = sh.getContext('2d')!,
  g = sc.createRadialGradient(64, 64, 8, 64, 64, 63);
g.addColorStop(0, '#000c');
g.addColorStop(0.6, '#0007');
g.addColorStop(1, '#0000');
sc.fillStyle = g;
sc.fillRect(0, 0, 128, 128);
const shadow = new T.Mesh(
  new T.PlaneGeometry(3.25, 1.45),
  new T.MeshBasicMaterial({ map: new T.CanvasTexture(sh), transparent: true, depthWrite: false }),
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.001;
scene.add(shadow);
const sim = new Simulator();
let snap = empty('simulation', 0),
  prevSecond = -1,
  init = false;
const start = Date.UTC(2026, 10, 26, 10, 0, 0),
  history: number[] = [];
function text(
  s: string,
  x: number,
  y: number,
  px: number,
  color = '#ecf1ec',
  weight = 500,
  font = 'Barlow',
) {
  c.fillStyle = color;
  c.font = weight + ' ' + px + 'px ' + font;
  c.fillText(s, x, y);
}
function panel(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
  stroke?: string,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = 1;
    c.stroke();
  }
}
function line(ax: number, ay: number, bx: number, by: number, color: string, w = 1) {
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}
const fmt = (v: number | undefined, digits: number) =>
  v === undefined
    ? 'N/D'
    : v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const stage = { x: 27, y: 87, w: 1226, h: 412 };
function drawCall(id: SensorId, title: string, where: [number, number], val: string) {
  const a = model.anchors[id].getWorldPosition(new T.Vector3()).project(camera);
  const x = stage.x + ((a.x + 1) * stage.w) / 2,
    y = stage.y + ((1 - a.y) * stage.h) / 2;
  if (a.z > 1 || Math.abs(a.x) > 1 || Math.abs(a.y) > 1) return;
  const bx = where[0],
    by = where[1],
    w = 179,
    h = 52,
    health = stationStatus(snap, id),
    col = colors[health];
  const ex = Math.max(bx, Math.min(bx + w, x)),
    ey = y < by ? by : y > by + h ? by + h : by + h / 2;
  line(x, y, ex, ey, '#a5c4c3', 1.2);
  panel(bx, by, w, h, 6, '#152930f3', '#597879');
  c.beginPath();
  c.arc(x, y, 5.5, 0, Math.PI * 2);
  c.fillStyle = '#172a2e';
  c.fill();
  c.strokeStyle = col;
  c.lineWidth = 1.6;
  c.stroke();
  c.beginPath();
  c.arc(x, y, 2, 0, Math.PI * 2);
  c.fillStyle = col;
  c.fill();
  text(id, bx + 10, by + 18, 13, col, 500, 'Plex');
  text(title, bx + 47, by + 18, 14, '#c5d4d4');
  text(val, bx + 10, by + 41, 18, '#f0f5ef', 500, 'Plex');
}
function wrap(s: string, x: number, y: number, width: number) {
  c.font = '500 25px Barlow';
  const words = s.split(' ');
  let row = '';
  for (const word of words) {
    const next = row ? row + ' ' + word : word;
    if (c.measureText(next).width > width && row) {
      text(row, x, y, 25, '#c9d6d7');
      y += 32;
      row = word;
    } else row = next;
  }
  if (row) text(row, x, y, 25, '#c9d6d7');
}
function header(film: number, now: number, duration: number) {
  c.fillStyle = '#0d171c';
  c.fillRect(0, 0, W, H);
  line(27, 71, 1253, 71, '#304048');
  c.save();
  c.translate(33, 21);
  c.fillStyle = '#93dbcb';
  c.beginPath();
  for (const [i, [x, y]] of [
    [0, [0, 7]],
    [1, [12, 0]],
    [2, [24, 7]],
    [3, [24, 13]],
    [4, [12, 6]],
    [5, [0, 13]],
  ] as [number, [number, number]][])
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(0, 16);
  c.lineTo(6, 13);
  c.lineTo(12, 16.5);
  c.lineTo(18, 13);
  c.lineTo(24, 16);
  c.lineTo(12, 23);
  c.closePath();
  c.fill();
  c.restore();
  text('COSUMAR', 68, 42, 24, '#eff5ef', 700);
  line(193, 23, 193, 47, '#42535b');
  text('SmartFactory Twin', 210, 42, 22, '#c2d4d3', 500);
  panel(930, 21, 126, 28, 14, '#272b23', '#625a43');
  text('SIMULATION', 948, 40, 14, '#edc375', 500, 'Plex');
  text('P-101  /  ' + (film ? 'INSPECTION' : 'ASSEMBLAGE'), 1078, 40, 14, '#b7c9ca', 500, 'Plex');
  line(28, 690, 1252, 690, '#35444c', 2);
  line(28, 690, 28 + (1224 * now) / duration, 690, '#83d6c3', 3);
}
function instrument(filmShot: number) {
  const x = 866,
    y = stage.y,
    w = 386,
    h = stage.h;
  panel(x, y, w, h, 9, '#17262d', '#3f535a');
  text('P1', x + 22, y + 35, 23, '#9bdece', 600, 'Plex');
  text('Palier côté accouplement', x + 75, y + 34, 20, '#e7efeb', 600);
  line(x + 20, y + 51, x + w - 20, y + 51, '#354b51');
  text('Vibration horizontale RMS', x + 22, y + 84, 19, '#b4c9ca', 500);
  const v = read(snap, 'P1', 'vibrationH'),
    status = stationStatus(snap, 'P1'),
    col = colors[status];
  text(fmt(v, 2), x + 20, y + 143, 52, '#eff5ef', 500, 'Plex');
  text('mm/s', x + 175, y + 140, 21, '#bccdcf', 500, 'Plex');
  const french = {
    Normal: 'Normal',
    Acceptable: 'Acceptable',
    Warning: 'Avertissement',
    Critical: 'Critique',
    Offline: 'Hors ligne',
  }[status];
  c.fillStyle = col;
  c.beginPath();
  c.arc(x + 27, y + 167, 4, 0, Math.PI * 2);
  c.fill();
  text(french, x + 39, y + 174, 19, col);
  const gx = x + 23,
    gy = y + 291,
    gw = 279,
    gh = 85;
  for (const lev of [1.4, 2.8, 4.5]) {
    const yy = gy - (lev / 6) * gh;
    c.setLineDash([4, 5]);
    line(gx, yy, gx + gw, yy, '#52646b');
    c.setLineDash([]);
    text(fmt(lev, 1), gx + gw + 8, yy + 4, 13, '#afbec0', 400, 'Plex');
  }
  history.forEach((n, i, a) => {
    if (i)
      line(
        gx + (gw * (i - 1)) / Math.max(1, a.length - 1),
        gy - (a[i - 1] / 6) * gh,
        gx + (gw * i) / Math.max(1, a.length - 1),
        gy - (n / 6) * gh,
        col,
        2.5,
      );
  });
  text('Historique · 30 s', gx, gy + 19, 15, '#a5b9bd');
  line(x + 20, y + 323, x + w - 20, y + 323, '#354b51');
  text('Température du palier', x + 23, y + 354, 18, '#b7c8ca');
  text(
    fmt(read(snap, 'P1', 'temperature'), 1) + ' °C',
    x + 240,
    y + 354,
    19,
    '#eff4ef',
    500,
    'Plex',
  );
  text('Vitesse moteur', x + 23, y + 388, 18, '#b7c8ca');
  text(fmt(read(snap, 'RPM1', 'rpm'), 0) + ' tr/min', x + 190, y + 388, 19, '#eff4ef', 500, 'Plex');
}
function draw(film: number, frame: number, shots: Shot[]) {
  const t = frame / FPS,
    idx = shots.findIndex((s) => s.end > t),
    index = idx < 0 ? 3 : idx,
    shot = shots[index],
    f = T.MathUtils.clamp((t - shot.start) / (shot.end - shot.start), 0, 1);
  if (!init) {
    for (let i = 30; i > 0; i--) {
      snap = accept(snap, sim.step(1, start - i * 1000), start - i * 1000);
      history.push(read(snap, 'P1', 'vibrationH')!);
    }
    init = true;
  }
  if (film && index >= 1) sim.scenario = 'Rising vibration';
  if (prevSecond !== Math.floor(t)) {
    prevSecond = Math.floor(t);
    const n = start + prevSecond * 1000;
    snap = accept(snap, sim.step(1, n), n);
    history.push(read(snap, 'P1', 'vibrationH')!);
    if (history.length > 31) history.shift();
  }
  const mode: Mode = film
    ? index === 3
      ? 'Thermal'
      : index === 2
        ? 'X-ray'
        : 'Solid'
    : (['Solid', 'Solid', 'X-ray', 'Exploded'] as Mode[])[index];
  model.appearance(mode, null, snap);
  model.tick(1 / FPS, snap, mode, false);
  stage.w = film ? 819 : 1226;
  header(film, t, shots[3].end);
  const roomOn = film === 1 && index === 0;
  room.visible = roomOn;
  grid.visible = !roomOn;
  scene.fog = roomOn ? new T.Fog('#65737a', 5, 14) : new T.FogExp2('#1c2b34', 0.1);
  if (gl.domElement.width !== stage.w || gl.domElement.height !== stage.h)
    gl.setSize(stage.w, stage.h, false);
  camera.aspect = stage.w / stage.h;
  camera.fov = roomOn ? 54 : 31;
  camera.updateProjectionMatrix();
  let az = 0.61 - (0.31 * t) / shots[3].end + 0.08 * Math.sin(t * 0.28),
    el = 0.3 + 0.04 * Math.sin(t * 0.19),
    radius = 2.86;
  const target = new T.Vector3(0.03, 0.54, 0);
  if (!film && index === 2) {
    az = 0.24 + 0.38 * f;
    el = 0.28 + 0.04 * f;
    radius = 2.7;
  }
  if (!film && index === 3) {
    az = 0.6 + 0.2 * f;
    el = 0.31 + 0.09 * f;
    radius = 3.46;
    target.y = 0.67;
  }
  if (film) {
    az = 0.46 + 0.16 * Math.sin(t * 0.22);
    el = 0.33;
    radius = index === 0 ? 2.5 : index === 1 ? 3.08 : 2.9;
    target.x = index === 2 ? 0.18 : 0.02;
  }
  camera.position.set(
    target.x + radius * Math.sin(az) * Math.cos(el),
    target.y + radius * Math.sin(el),
    target.z + radius * Math.cos(az) * Math.cos(el),
  );
  if (roomOn) camera.position.set(0.7 + 0.24 * f, 1.54, 2.6 - 0.48 * f);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  gl.render(scene, camera);
  c.save();
  c.beginPath();
  c.roundRect(stage.x, stage.y, stage.w, stage.h, 8);
  c.clip();
  const bg = c.createRadialGradient(620, 259, 20, 620, 259, 680);
  bg.addColorStop(0, '#293d48');
  bg.addColorStop(1, '#16242d');
  c.fillStyle = roomOn ? '#73828a' : bg;
  c.fillRect(stage.x, stage.y, stage.w, stage.h);
  c.drawImage(gl.domElement, stage.x, stage.y);
  if (!film && index !== 0) {
    const ids: SensorId[] = ['M1', 'M2', 'P1', 'P2'],
      names = ['Moteur · opposé', 'Moteur · entraîn.', 'Pompe · entraîn.', 'Pompe · opposé'];
    const loc: [number, number][] = [
      [95, 161],
      [222, 415],
      [681, 142],
      [981, 407],
    ];
    ids.forEach((id, i) =>
      drawCall(id, names[i], loc[i], fmt(read(snap, id, 'vibrationH'), 2) + ' mm/s'),
    );
  } else if (film && index > 0)
    drawCall('P1', 'Palier de pompe', [504, 157], fmt(read(snap, 'P1', 'vibrationH'), 2) + ' mm/s');
  panel(45, 101, roomOn ? 192 : 153, 28, 4, '#13242cdd');
  text(
    roomOn
      ? 'ATELIER VIRTUEL'
      : {
          Solid: 'VUE SOLIDE',
          'X-ray': 'TRANSPARENCE',
          Thermal: 'VUE THERMIQUE',
          Exploded: 'VUE ÉCLATÉE',
        }[mode],
    55,
    120,
    14,
    '#acd8cc',
    500,
    'Plex',
  );
  if (film && index === 3) {
    panel(47, 445, 223, 42, 4, '#12232bdc');
    text('Surface estimée · 20–90 °C', 55, 465, 15, '#d5e5df');
    const grad = c.createLinearGradient(55, 0, 250, 0);
    ['#326bc7', '#36c4af', '#ffc04e', '#ef5348'].forEach((v, i) => grad.addColorStop(i / 3, v));
    c.fillStyle = grad;
    c.fillRect(56, 473, 200, 4);
  }
  c.restore();
  if (film) instrument(index);
  text(film ? 'INSPECTION D’UN PALIER' : 'POMPE CENTRIFUGE', 31, 538, 15, '#86cbbd', 500, 'Plex');
  text(shot.title, 28, 586, 43, '#f2f5ee', 600);
  wrap(shot.caption, 30, 627, 1175);
  return surface.toDataURL('image/jpeg', 0.91).split(',')[1];
}
Object.assign(window, { renderTwinFrame: draw });
