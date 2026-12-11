import { byId, type SensorId } from './sensors';

export const inspectionLocations = {
  M1: { housing: 'Motor non-drive-end cover', internal: 'Motor non-drive-end bearing' },
  M2: { housing: 'Motor drive-end shield', internal: 'Motor drive-end bearing' },
  P1: { housing: 'Pump drive-end housing', internal: 'Pump drive-end bearing' },
  P2: { housing: 'Pump non-drive-end housing', internal: 'Pump non-drive-end bearing' },
  WT1: { housing: 'Motor stator housing', internal: 'Motor stator winding' },
  ST1: { housing: 'Mechanical seal gland', internal: 'Mechanical seal assembly' },
};

export function internalLocation(id: SensorId) {
  return id in inspectionLocations
    ? inspectionLocations[id as keyof typeof inspectionLocations].internal
    : byId[id].name;
}
