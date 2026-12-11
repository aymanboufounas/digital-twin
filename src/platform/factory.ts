import { assessRisk } from '../data/risk';
import { feed, type TracePoint } from '../data/store';
import { read, operating, type Snapshot } from '../data/telemetry';
import type { Key, SensorId } from '../config/sensors';

export type AssetKind = 'pump' | 'compressor' | 'motor' | 'conveyor' | 'fan';
export type Asset = { id: string; name: string; kind: AssetKind; zone: string; rated: number; duty: string; x: number; y: number; seed: number; base: number[]; state: 'Running' | 'Standby'; commissioned: string };
export const assets: Asset[] = [
  { id: 'P-101', name: 'Process water pump', kind: 'pump', zone: 'Process water', rated: 37, duty: 'Primary water circulation', x: 24, y: 29, seed: 1, base: [1.3, 47, 20.3, 1485, 4.2, 150], state: 'Running', commissioned: '2022' },
  { id: 'P-102', name: 'Standby water pump', kind: 'pump', zone: 'Process water', rated: 37, duty: 'Backup circulation', x: 24, y: 64, seed: 2, base: [0, 28, 0, 0, .8, 0], state: 'Standby', commissioned: '2022' },
  { id: 'C-201', name: 'Air compressor', kind: 'compressor', zone: 'Utilities', rated: 55, duty: 'Plant instrument air', x: 52, y: 29, seed: 3, base: [3.2, 67, 41.8, 2940, 7.4, 0], state: 'Running', commissioned: '2021' },
  { id: 'M-301', name: 'Mixer drive motor', kind: 'motor', zone: 'Production', rated: 22, duty: 'Continuous mixing line', x: 78, y: 29, seed: 4, base: [1.7, 54, 15.4, 1468, 0, 0], state: 'Running', commissioned: '2023' },
  { id: 'CV-401', name: 'Transfer conveyor', kind: 'conveyor', zone: 'Production', rated: 11, duty: 'Product transfer', x: 78, y: 66, seed: 5, base: [1.1, 39, 6.8, 72, 0, 0], state: 'Running', commissioned: '2023' },
  { id: 'F-501', name: 'Extraction fan', kind: 'fan', zone: 'Utilities', rated: 15, duty: 'Air handling and extraction', x: 52, y: 66, seed: 6, base: [1.4, 42, 9.2, 960, 0, 0], state: 'Running', commissioned: '2024' },
];
export const channels: { name: string; unit: string; ref: [SensorId, Key]; limit?: number; kinds?: AssetKind[] }[] = [
  { name: 'Bearing vibration', unit: 'mm/s', ref: ['P1', 'vibrationH'], limit: 4.5 },
  { name: 'Bearing temperature', unit: '°C', ref: ['P1', 'temperature'], limit: 90 },
  { name: 'Active power', unit: 'kW', ref: ['CT1', 'activePower'] },
  { name: 'Shaft speed', unit: 'RPM', ref: ['RPM1', 'rpm'] },
  { name: 'Discharge pressure', unit: 'bar', ref: ['PT2', 'dischargePressure'], kinds: ['pump', 'compressor'] },
  { name: 'Water flow', unit: 'm³/h', ref: ['FT1', 'flowRate'], kinds: ['pump'] },
];
export const compressorBearingWarning = 2.8;
export function assetChannelLimit(asset: Asset, channel: number) {
  return asset.id === 'C-201' && channel === 0 ? compressorBearingWarning : channels[channel].limit;
}
export function demoValue(asset: Asset, channel: number, time: number) {
  const base = asset.base[channel];
  if (!base || asset.state === 'Standby' && channel !== 1 && channel !== 4) return 0;
  const t = time / 1000;
  return base * (1 + .014 * Math.sin(t / 7 + asset.seed * 2) + .006 * Math.sin(t / 2.7 + asset.seed + channel));
}
export function assetValue(asset: Asset, channel: number, snapshot: Snapshot) {
  return asset.id === 'P-101' ? read(snapshot, ...channels[channel].ref) : demoValue(asset, channel, snapshot.now);
}
export function assetStatus(asset: Asset, snapshot: Snapshot) {
  if (asset.id === 'P-101') {
    const level = assessRisk(snapshot).level;
    if (level === 'unknown') return 'Unknown';
    if (level === 'high') return 'Critical';
    if (level === 'medium') return 'Attention';
    return operating(snapshot) === 'Stopped' ? 'Standby' : 'Healthy';
  }
  if (asset.state === 'Standby') return 'Standby';
  if (asset.id === 'C-201' && demoValue(asset, 0, snapshot.now) >= compressorBearingWarning) return 'Attention';
  return 'Healthy';
}
export function assetHistory(asset: Asset, channel: number, snapshot: Snapshot, seconds: number): TracePoint[] {
  if (asset.id === 'P-101') return feed.trace(...channels[channel].ref, seconds);
  const count = Math.min(150, seconds);
  return Array.from({ length: count + 1 }, (_, i) => { const time = snapshot.now - seconds * 1000 + seconds * 1000 * i / count; return { time, value: demoValue(asset, channel, time) }; });
}
export const valueText = (value: number | undefined, digits = 1) => value === undefined ? 'N/A' : new Intl.NumberFormat('en-GB', { maximumFractionDigits: digits }).format(value);
export const statusClass = (value: string) => value.toLowerCase();
