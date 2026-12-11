import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Box, Crosshair, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { type Mode } from '../config/sensors';
import type { Snapshot } from '../data/telemetry';
import { valueText, type Asset } from './factory';
import { faultStationLabel, getInspectionFault, type InspectionPhase } from './inspectionFault';
import { useModelFullscreen } from './useModelFullscreen';
import './machine-inspection.css';

const MachineModel = lazy(() => import('./MachineModel'));
const allModes: Mode[] = ['Solid','X-ray','Thermal','Exploded'];

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change',change);
    return () => query.removeEventListener('change',change);
  }, []);
  return reduced;
}

export function MachineInspectionPanel({ asset, snapshot }: { asset: Asset; snapshot: Snapshot }) {
  const fullscreen = useModelFullscreen();
  const reduced = useReducedMotion();
  const fault = getInspectionFault(asset,snapshot);
  const hasFault = !!fault;
  const [mode,setMode] = useState<Mode>('Solid');
  const [phase,setPhase] = useState<InspectionPhase>('manual');
  const [sequence,setSequence] = useState(0);
  const [choice,setChoice] = useState<string|null|undefined>(undefined);
  const [ready,setReady] = useState(false);
  const started = useRef(false);
  const timers = useRef<number[]>([]);
  const selected = choice === undefined ? fault?.part ?? null : choice;
  const cancelTimers = useCallback(() => { timers.current.forEach(id => window.clearTimeout(id)); timers.current=[]; }, []);
  const takeControl = useCallback(() => { cancelTimers(); started.current=true; setPhase('manual'); }, [cancelTimers]);
  const replay = useCallback(() => {
    cancelTimers(); started.current=true;
    setChoice(undefined); setSequence(n=>n+1);
    if (reduced) { setMode('Exploded'); setPhase('focused'); return; }
    setMode('Solid'); setPhase('assembled');
    timers.current.push(window.setTimeout(() => { setMode('Exploded'); setPhase('revealing'); },850));
    timers.current.push(window.setTimeout(() => setPhase('focused'),2450));
  }, [cancelTimers,reduced]);
  const locate = () => {
    cancelTimers(); started.current=true; setChoice(undefined);
    setMode('Exploded'); setPhase('focused'); setSequence(n=>n+1);
  };
  useEffect(() => {
    if (!hasFault) { cancelTimers(); setPhase('manual'); return; }
    if (ready && !started.current) replay();
    else if (reduced && (phase==='assembled' || phase==='revealing')) {
      cancelTimers(); setMode('Exploded'); setPhase('focused');
    }
  }, [ready,hasFault,reduced,phase,cancelTimers,replay]);
  useEffect(() => () => cancelTimers(),[cancelTimers]);
  const choose = (id: string|null) => { takeControl(); setChoice(id); };
  const markReady = useCallback(() => setReady(true),[]);

  return <section ref={fullscreen.panel} className="sf-model-panel sf-panel mi-panel"
    data-model-fullscreen={fullscreen.expanded} data-inspection-phase={phase}
    role={fullscreen.expanded?'dialog':undefined} aria-modal={fullscreen.expanded||undefined}
    aria-label={asset.id+' 3D inspection'}>
    <div className="sf-model-toolbar mi-toolbar">
      <span><Box size={17} aria-hidden="true" />{fullscreen.expanded ? asset.id+' · '+asset.name : 'Digital twin'}</span>
      <div className="mi-mode-list" role="group" aria-label="Model appearance">
        {allModes.filter(m=>m!=='Thermal'||asset.id==='P-101').map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>{takeControl(); setMode(m);}}>{m}</button>)}
      </div>
      <button type="button" ref={fullscreen.toggleButton} className="mi-fullscreen" onClick={fullscreen.toggle}
        aria-label={fullscreen.expanded?'Exit fullscreen':'Enter fullscreen'} title={fullscreen.expanded?'Exit fullscreen':'Enter fullscreen'}>
        {fullscreen.expanded ? <Minimize2 size={18} /> : <Maximize2 size={18}/>}
      </button>
    </div>
    {fault && <div className={'mi-fault-strip '+fault.severity.toLowerCase()} data-fault-station={fault.station} data-fault-metric={fault.metric}>
      <AlertTriangle size={19} aria-hidden="true"/>
      <div className="mi-fault-copy"><span>{fault.source} · {fault.severity} · {faultStationLabel(fault)}</span><strong>{fault.location}</strong>
        <small>{fault.channel} <b>{valueText(fault.value,fault.digits)} {fault.unit}</b> · {fault.severity==='Critical'?'Critical':'Warning'} threshold {fault.threshold} {fault.unit}</small>
      </div>
      <div className="mi-fault-actions">
        <button type="button" aria-label="Locate fault" title="Locate fault" onClick={locate}><Crosshair size={16}/><span>Locate fault</span></button>
        <button type="button" aria-label="Replay inspection" title="Replay inspection" onClick={replay}><RotateCcw size={16}/><span>Replay</span></button>
      </div>
    </div>}
    <div className="sf-model-viewport"><Suspense fallback={<div className="sf-model-fallback">Loading 3D model…</div>}>
      <MachineModel key={asset.id} asset={asset} mode={mode} fault={fault} selected={selected} onSelect={choose}
        sequence={sequence} phase={phase} reduced={reduced} onManual={takeControl} onReady={markReady} />
    </Suspense></div>
    <div className="sf-model-footer"><span>Illustrative assembly · dimensions approximate</span>{asset.id==='P-101'&&<button className="sf-button" onClick={()=>{location.hash='inspection';}}><Box size={16}/> Full inspection &amp; VR</button>}</div>
  </section>;
}
