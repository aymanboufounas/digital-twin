import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Activity, CircleAlert, Pause, Play, ScanLine, TriangleAlert, Zap } from 'lucide-react';
import type { Snapshot } from '../data/telemetry';
import { getInspectionFault } from './inspectionFault';
import { assets, assetStatus, assetValue, valueText, type Asset } from './factory';
import './blueprint.css';

const routeIds = ['P-101', 'C-201', 'M-301', 'CV-401', 'F-501', 'P-102'];
const stations = routeIds.map(id => assets.find(asset => asset.id === id)!);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const subscribeMotion = (notify: () => void) => {
  reduced.addEventListener('change', notify);
  return () => reduced.removeEventListener('change', notify);
};
const motionSetting = () => {
  try { return sessionStorage.getItem('factory-floor-motion'); } catch { return null; }
};

export function equipmentImage(id: string) {
  return import.meta.env.BASE_URL + 'equipment/' + id + '.webp';
}

function FlowLines({ compact }: { compact?: boolean }) {
  // The route follows the operator's inspection order across each row and back along the next.
  const segments = compact
    ? ['M39 15H52', 'M75 31V36', 'M61 49H48', 'M25 64V69', 'M39 82H52']
    : ['M26 23H37', 'M60 23H70', 'M83.3 47V54', 'M74 71H64', 'M40 71H31'];
  const markerId = compact ? 'floor-phone-arrow' : 'floor-desktop-arrow';
  return (
    <svg className={'route-lines ' + (compact ? 'mobile-path' : 'wide-path')} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <marker id={markerId} viewBox="0 0 8 8" refX="6.8" refY="4" markerWidth="5" markerHeight="5" orient="auto">
          <path d="m1 1 5 3-5 3" fill="none" stroke="#73d8f5" strokeWidth="1.6" strokeLinejoin="round" />
        </marker>
      </defs>
      {segments.map(d => (
        <g key={d}>
          <path d={d} className="route-track" vectorEffect="non-scaling-stroke" />
          <path d={d} className="route-dashes" vectorEffect="non-scaling-stroke" />
          <path d={d} className="route-direction" markerEnd={'url(#' + markerId + ')'} />
        </g>
      ))}
    </svg>
  );
}

function Station({ asset, snapshot, index, power, departing, onInspect }: {
  asset: Asset; snapshot: Snapshot; index: number; power: boolean; departing: string | null;
  onInspect: (id: string) => void;
}) {
  const condition = assetStatus(asset, snapshot);
  const alert = condition === 'Attention' || condition === 'Critical';
  const kw = assetValue(asset, 2, snapshot);
  const label = power ? (kw === undefined ? 'N/A' : valueText(kw) + ' kW') : condition;
  return (
    <button type="button" className={'route-machine route-stop-' + index}
      style={{ '--arrive': index * 70 + 'ms' } as CSSProperties}
      data-condition={condition} data-asset-id={asset.id} data-departing={departing === asset.id}
      aria-label={'Inspect ' + asset.id + ' ' + asset.name}
      title={asset.id + ' · ' + asset.name + ' · ' + condition} onClick={() => onInspect(asset.id)}>
      <span className="route-machine-art" aria-hidden="true">
        <span className="route-plinth" />
        <img src={equipmentImage(asset.id)} alt="" width="520" height="320" draggable={false} />
        {alert && <span className="route-alert-mark"><TriangleAlert size={14} /></span>}
      </span>
      <span className="route-label"><b>{asset.id}</b><span className="route-reading"><i />{label}</span></span>
      <span className="route-name">{asset.name}</span>
    </button>
  );
}

export function BlueprintFloor({ snapshot, open }: { snapshot: Snapshot; open: (id: string) => void }) {
  const [layer, setLayer] = useState('Condition');
  const reduceMotion = useSyncExternalStore(subscribeMotion, () => reduced.matches);
  const [choice, setChoice] = useState(motionSetting);
  const [departing, setDeparting] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const playing = choice === null ? !reduceMotion : choice === 'playing';
  useEffect(() => () => clearTimeout(timer.current), []);
  function toggleMotion() {
    const next = playing ? 'paused' : 'playing';
    setChoice(next);
    try { sessionStorage.setItem('factory-floor-motion', next); } catch { /* Session storage is optional. */ }
  }
  function inspect(id: string) {
    if (!playing || reduceMotion) { open(id); return; }
    if (departing) return;
    setDeparting(id);
    timer.current = window.setTimeout(() => open(id), 235);
  }
  return (
    <section className="sf-panel sf-map-panel route-panel" aria-labelledby="floor-title" data-motion={playing ? 'playing' : 'paused'}>
      <header className="route-heading"><div><h2 id="floor-title">Factory floor</h2><p>Follow the inspection route across six machines.</p></div>
        <div className="route-controls">
          <div className="route-layers" role="group" aria-label="Map layer">
            {[{ label: 'Condition', icon: Activity }, { label: 'Power', icon: Zap }].map(({ label, icon: Icon }) =>
              <button type="button" key={label} onClick={() => setLayer(label)} aria-pressed={layer === label}><Icon size={14} />{label}</button>
            )}
          </div>
          <button type="button" className="route-motion" onClick={toggleMotion} aria-label={(playing ? 'Pause' : 'Play') + ' floor animation'}
            title={(playing ? 'Pause' : 'Play') + ' floor animation'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        </div>
      </header>
      <div className="route-stage" data-opening={departing !== null}>
        <FlowLines /><FlowLines compact />
        <div className="route-stations">
          {stations.map((asset, index) => <Station key={asset.id} asset={asset} index={index} snapshot={snapshot}
            departing={departing} onInspect={inspect} power={layer === 'Power'} />)}
        </div>
      </div>
      <div className="route-foot"><span><ScanLine size={15} />Select a machine to open its 3D inspection.</span><small>Illustrative plant layout</small></div>
    </section>
  );
}

export function InspectionQueue({ snapshot, open }: { snapshot: Snapshot; open: (id: string) => void }) {
  const active = assets.map(asset => ({ asset, status: assetStatus(asset, snapshot) }))
    .filter(item => item.status === 'Attention' || item.status === 'Critical')
    .sort((a, b) => Number(b.status === 'Critical') - Number(a.status === 'Critical'));
  return (
    <section className="sf-panel route-queue" aria-label="Inspection queue">
      <header><CircleAlert size={18} /><h2>Inspection queue</h2><span>{active.length}</span></header>
      {active.length === 0 && <p>No machines currently have an active condition alert.</p>}
      {active.map(({ asset, status }) => {
        const fault = getInspectionFault(asset, snapshot);
        const reason = fault ? fault.location + ' · ' + fault.channel : 'Active condition alert';
        return (
          <button type="button" key={asset.id} data-condition={status} onClick={() => open(asset.id)} aria-label={'Inspect fault on ' + asset.id}>
            <span className="route-queue-id"><b>{asset.id}</b><small>{status}</small></span>
            <strong>{asset.name}</strong><span className="route-queue-reason">{reason}</span>
            <span className="route-queue-action"><ScanLine size={15} />Inspect fault</span>
          </button>
        );
      })}
    </section>
  );
}
