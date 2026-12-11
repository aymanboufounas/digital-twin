import type { Mode, Part, SensorId } from '../config/sensors';
export type Selection = { id: SensorId; part: Part } | null;
export interface SpatialProps {
  mode: Mode;
  setMode: (m: Mode) => void;
  selection: Selection;
  select: (id: SensorId, part?: Part) => void;
}
export const factoryEntrance: [number, number] = [0.7, 2.95];
