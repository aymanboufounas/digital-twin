export type Part =
  | 'motor'
  | 'fan'
  | 'drive'
  | 'guard'
  | 'bearings'
  | 'volute'
  | 'inlet'
  | 'outlet'
  | 'base';
export type Category =
  | 'Bearing stations'
  | 'All sensors'
  | 'Vibration'
  | 'Temperature'
  | 'Hydraulic'
  | 'Electrical'
  | 'Hidden';
export type Mode = 'Solid' | 'X-ray' | 'Thermal' | 'Exploded';
export type Status = 'Normal' | 'Acceptable' | 'Warning' | 'Critical' | 'Offline';
export type Vec = [number, number, number];
export type SensorId =
  | 'M1'
  | 'M2'
  | 'P1'
  | 'P2'
  | 'PT1'
  | 'PT2'
  | 'FT1'
  | 'CT1'
  | 'VT1'
  | 'WT1'
  | 'RPM1'
  | 'ST1';

export const machine = {
  id: 'P-101',
  ratedKW: 37,
  nominalRPM: 1485,
  frequencyHz: 50,
  poles: 4,
  waterDensity: 998,
  gravity: 9.80665,
  staleMs: 8000,
};
export const modes: Mode[] = ['Solid', 'X-ray', 'Thermal', 'Exploded'];
export const filters: Category[] = [
  'Bearing stations',
  'All sensors',
  'Vibration',
  'Temperature',
  'Hydraulic',
  'Electrical',
  'Hidden',
];
export const colors: Record<Status, string> = {
  Normal: '#63dbab',
  Acceptable: '#8bcfc5',
  Warning: '#f5c753',
  Critical: '#ff706b',
  Offline: '#91a0ac',
};
export const partNames: Record<Part, string> = {
  motor: 'Electric motor',
  fan: 'Motor cooling fan',
  drive: 'Flexible coupling',
  guard: 'Coupling guard',
  bearings: 'Pump bearing housing',
  volute: 'Pump volute',
  inlet: 'Suction pipe',
  outlet: 'Discharge pipe',
  base: 'Steel baseplate',
};

export interface Metric {
  name: string;
  unit: string;
  digits: number;
  derived?: boolean;
  bounds?: [number, number, number];
}
const metric = (
  name: string,
  unit: string,
  digits: number,
  derived = false,
  bounds?: Metric['bounds'],
): Metric => ({ name, unit, digits, derived, bounds });
// Illustrative upper thresholds: acceptable starts at the first bound, warning at the
// second, and critical strictly ABOVE the third. Configure for the installed machine.
const vibration: [number, number, number] = [1.4, 2.8, 4.5];
export const metrics = {
  vibrationH: metric('Horizontal velocity RMS', 'mm/s', 2, false, vibration),
  vibrationV: metric('Vertical velocity RMS', 'mm/s', 2, false, vibration),
  vibrationA: metric('Axial velocity RMS', 'mm/s', 2, false, vibration),
  accelerationRms: metric('Acceleration RMS', 'm/s²', 2),
  peakAcceleration: metric('Peak acceleration', 'g', 2),
  envelope: metric('Envelope acceleration', 'gE', 2),
  temperature: metric('Bearing temperature', '°C', 1, false, [65, 75, 90]),
  displacement: metric('Displacement, peak-to-peak', 'µm', 1),
  dominantFrequency: metric('Dominant frequency', 'Hz', 2),
  suctionPressure: metric('Suction pressure', 'bar(g)', 2),
  dischargePressure: metric('Discharge pressure', 'bar(g)', 2),
  differentialPressure: metric('Differential pressure', 'bar', 2, true),
  head: metric('Pump head', 'm', 1, true),
  flowRate: metric('Volumetric flow', 'm³/h', 1),
  fluidTemperature: metric('Fluid temperature', '°C', 1),
  hydraulicPower: metric('Hydraulic power', 'kW', 2, true),
  efficiency: metric('Pump efficiency', '%', 1, true),
  sealTemperature: metric('Seal temperature', '°C', 1, false, [60, 70, 85]),
  leakage: metric('Seal leakage', 'mL/min', 1),
  rpm: metric('Motor speed', 'RPM', 0),
  frequency: metric('Drive frequency', 'Hz', 1),
  shaftTorque: metric('Shaft torque', 'N·m', 1),
  shaftPower: metric('Shaft power', 'kW', 2, true),
  load: metric('Motor load', '%', 1, true),
  windingTemperature: metric('Winding temperature', '°C', 1, false, [85, 100, 115]),
  voltage12: metric('Voltage L1–L2', 'V', 1),
  voltage23: metric('Voltage L2–L3', 'V', 1),
  voltage31: metric('Voltage L3–L1', 'V', 1),
  current1: metric('Current L1', 'A', 1),
  current2: metric('Current L2', 'A', 1),
  current3: metric('Current L3', 'A', 1),
  activePower: metric('Active power', 'kW', 1),
  reactivePower: metric('Reactive power', 'kvar', 1, true),
  apparentPower: metric('Apparent power', 'kVA', 1, true),
  powerFactor: metric('Power factor', 'cos φ', 2),
  energy: metric('Energy consumption', 'kWh', 2),
  hours: metric('Operating time', 'h', 1),
} as const;
export type Key = keyof typeof metrics;
export interface Station {
  id: SensorId;
  name: string;
  short: string;
  part: Part;
  at: Vec;
  primary: Key;
  keys: Key[];
  categories: Category[];
}
const bearingKeys: Key[] = [
  'vibrationH',
  'vibrationV',
  'vibrationA',
  'temperature',
  'accelerationRms',
  'peakAcceleration',
  'envelope',
  'displacement',
  'dominantFrequency',
];
function bearing(id: SensorId, name: string, short: string, part: Part, at: Vec): Station {
  return {
    id,
    name,
    short,
    part,
    at,
    primary: 'vibrationH',
    keys: bearingKeys,
    categories: ['Bearing stations', 'Vibration', 'Temperature'],
  };
}
// Coordinates are assembly-space metres. Each transducer is parented to the named moving group.
export const stations: Station[] = [
  bearing('M1', 'Motor non-drive end bearing', 'Motor · NDE', 'fan', [-0.98, 0.675, 0.13]),
  bearing('M2', 'Motor drive end bearing', 'Motor · DE', 'motor', [-0.35, 0.65, 0.12]),
  bearing('P1', 'Pump drive end bearing', 'Pump · DE', 'bearings', [0.225, 0.563, 0.055]),
  bearing('P2', 'Pump non-drive end bearing', 'Pump · NDE', 'bearings', [0.49, 0.565, 0.055]),
  {
    id: 'PT1',
    name: 'Suction pressure transmitter',
    short: 'Suction line',
    part: 'inlet',
    at: [1.07, 0.596, 0.008],
    primary: 'suctionPressure',
    keys: ['suctionPressure'],
    categories: ['Hydraulic'],
  },
  {
    id: 'PT2',
    name: 'Discharge pressure transmitter',
    short: 'Discharge line',
    part: 'outlet',
    at: [0.7, 1.075, 0.18],
    primary: 'dischargePressure',
    keys: ['dischargePressure', 'differentialPressure', 'head'],
    categories: ['Hydraulic'],
  },
  {
    id: 'FT1',
    name: 'Discharge flow meter',
    short: 'Discharge flow',
    part: 'outlet',
    at: [0.98, 1.222, 0.145],
    primary: 'flowRate',
    keys: ['flowRate', 'fluidTemperature', 'hydraulicPower', 'efficiency'],
    categories: ['Hydraulic', 'Temperature'],
  },
  {
    id: 'CT1',
    name: 'Motor current transducer',
    short: 'Motor current',
    part: 'motor',
    at: [-0.49, 0.87, 0.07],
    primary: 'current1',
    keys: [
      'current1',
      'current2',
      'current3',
      'activePower',
      'reactivePower',
      'apparentPower',
      'powerFactor',
      'energy',
    ],
    categories: ['Electrical'],
  },
  {
    id: 'VT1',
    name: 'Motor line voltage',
    short: 'Electrical supply',
    part: 'motor',
    at: [-0.65, 0.88, 0.05],
    primary: 'voltage12',
    keys: ['voltage12', 'voltage23', 'voltage31'],
    categories: ['Electrical'],
  },
  {
    id: 'WT1',
    name: 'Motor winding probe',
    short: 'Motor winding',
    part: 'motor',
    at: [-0.68, 0.55, 0.17],
    primary: 'windingTemperature',
    keys: ['windingTemperature'],
    categories: ['Temperature', 'Electrical'],
  },
  {
    id: 'RPM1',
    name: 'Shaft speed pickup',
    short: 'Motor shaft',
    part: 'drive',
    at: [-0.095, 0.52, 0.09],
    primary: 'rpm',
    keys: ['rpm', 'frequency', 'shaftTorque', 'shaftPower', 'load', 'hours'],
    categories: ['Electrical'],
  },
  {
    id: 'ST1',
    name: 'Mechanical seal probe',
    short: 'Mechanical seal',
    part: 'volute',
    at: [0.555, 0.529, 0.066],
    primary: 'sealTemperature',
    keys: ['sealTemperature', 'leakage'],
    categories: ['Temperature', 'Hydraulic'],
  },
];
export const byId = Object.fromEntries(stations.map((s) => [s.id, s])) as Record<SensorId, Station>;
export const shown = (filter: Category) =>
  stations.filter((s) => filter === 'All sensors' || s.categories.includes(filter));
export const format = (key: Key, value: number | undefined) =>
  value === undefined
    ? 'N/A'
    : value.toLocaleString('en-US', {
        minimumFractionDigits: metrics[key].digits,
        maximumFractionDigits: metrics[key].digits,
      });
export function level(key: Key, value: number | undefined): Status {
  if (value === undefined) return 'Offline';
  const b = metrics[key].bounds;
  if (!b) return 'Normal';
  if (value > b[2]) return 'Critical';
  if (value >= b[1]) return 'Warning';
  return value >= b[0] ? 'Acceptable' : 'Normal';
}
