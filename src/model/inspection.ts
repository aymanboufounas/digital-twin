import { Group, Object3D } from 'three';
import type { Vec } from '../config/sensors';
import { inspectionLocations } from '../config/inspectionLocations';

export type InspectionSurface = 'housing' | 'internal';

// Put the locator in the same local coordinate system as the highlighted geometry.
export function inspectionRegion(
  parent: Group,
  station: keyof typeof inspectionLocations,
  surface: InspectionSurface,
  anchor: Vec,
  explodedOffset?: Vec,
) {
  const region = new Group();
  region.name = station + ' ' + surface + ' inspection region';
  region.userData.inspectionStation = station;
  region.userData.inspectionSurface = surface;
  if (explodedOffset) region.userData.explodedOffset = explodedOffset;
  parent.add(region);
  const point = new Object3D();
  point.name = station + ' ' + surface + ' inspection anchor';
  point.userData.location = inspectionLocations[station][surface];
  point.position.set(...anchor);
  region.add(point);
  return region;
}
