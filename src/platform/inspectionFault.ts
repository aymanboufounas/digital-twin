import { byId, metrics, type Key, type SensorId } from '../config/sensors';
import { internalLocation } from '../config/inspectionLocations';
import { assessRisk } from '../data/risk';
import type { Snapshot } from '../data/telemetry';
import { assetValue, compressorBearingWarning, type Asset } from './factory';

export type InspectionPhase = 'assembled' | 'revealing' | 'focused' | 'manual';

export interface InspectionFault {
  part: string;
  station: SensorId | 'DE bearing';
  metric: Key | 'bearingVibration';
  location: string;
  channel: string;
  source: 'Live' | 'Simulation' | 'Demo';
  severity: 'Critical' | 'Attention';
  value: number;
  unit: string;
  digits: number;
  threshold: number;
}

export function getInspectionFault(asset: Asset, snapshot: Snapshot): InspectionFault | null {
  if (asset.id === 'P-101') {
    const { driver, level } = assessRisk(snapshot);
    if (!driver || (level !== 'medium' && level !== 'high')) return null;
    const metric = metrics[driver.metric];
    const bounds = metric.bounds;
    if (!bounds) return null;
    return {
      part: driver.part, station: driver.station, metric: driver.metric,
      location: internalLocation(driver.station), channel: metric.name,
      source: snapshot.source === 'live' ? 'Live' : 'Simulation',
      severity: level === 'high' ? 'Critical' : 'Attention', value: driver.value,
      unit: metric.unit, digits: metric.digits, threshold: bounds[level === 'high' ? 2 : 1],
    };
  }
  if (asset.id === 'C-201') {
    const value = assetValue(asset, 0, snapshot);
    if (value === undefined || value < compressorBearingWarning) return null;
    return {
      part: 'bearing', station: 'DE bearing', metric: 'bearingVibration',
      location: 'Drive-end crankshaft bearing', channel: 'Bearing vibration',
      source: 'Demo', severity: 'Attention', value, unit: 'mm/s', digits: 2, threshold: compressorBearingWarning,
    };
  }
  return null;
}

export function faultStationLabel(fault: InspectionFault) {
  return fault.station === 'DE bearing' ? 'Drive end' : byId[fault.station].id;
}
