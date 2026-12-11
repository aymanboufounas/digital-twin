import { memo, useState, useSyncExternalStore } from 'react';
import { Activity, Box, Layers3, Zap } from 'lucide-react';
import type { Snapshot } from '../data/telemetry';
import { assets, assetStatus, assetValue, valueText, type Asset } from './factory';
import { EquipmentDrawing, Plate, project } from './EquipmentDrawing';
import './blueprint.css';

const media = window.matchMedia('(max-width: 650px)');
const subscribe = (fn:()=>void) => { media.addEventListener('change',fn); return () => media.removeEventListener('change',fn); };
const compact = () => media.matches;
const pos:Record<string,[number,number]>={'P-101':[109,51],'P-102':[109,192],'C-201':[330,51],'F-501':[330,192],'M-301':[549,51],'CV-401':[549,192]};
const palette:Record<string,string>={Healthy:'#79e6bc',Standby:'#a9b8cb',Attention:'#ffc271',Critical:'#ff8c87',Unknown:'#b7c6d5'};
const p=(x:number,y:number,z:number)=>project(x,y,z).join(',');
const dims=[0,220,440];
const svgId='floor-twin';
const Geometry=memo(function Geometry(){
  return <g aria-hidden="true"><Plate x={0} y={-8} z={0} w={658} h={8} d={238} coat={['#193854','#142d46','#1b4569']}/>
    {Array.from({length:32},(_,i)=><path key={'x'+i} d={'M'+p(i*21,0,0)+'L'+p(i*21,0,238)} stroke="#31506a" strokeWidth=".75"/>)}
    {Array.from({length:12},(_,i)=><path key={'z'+i} d={'M'+p(0,0,i*21)+'L'+p(658,0,i*21)} stroke="#31506a" strokeWidth=".75"/>)}
    <polygon points={[p(0,0,0),p(0,42,0),p(658,42,0),p(658,0,0)].join(' ')} fill="#173651" stroke="#5286a9" strokeWidth=".8"/>
    {Array.from({length:24},(_,i)=><path key={i} d={'M'+p(2+i*28,1,0)+'L'+p(2+i*28,40,0)} stroke="#2b4d6d" strokeWidth="1"/>)}
    {[0,220,440,653].map(x=><g key={x}><Plate x={x} y={0} z={-4} w={5} h={48} d={6} coat={['#7192ad','#38516d','#4c6c88']}/></g>)}
    <path d={'M'+p(0,40,0)+'L'+p(658,40,0)} stroke="#81a1b9" strokeWidth="2"/>
    {[220,440].map(x=><path key={x} d={'M'+p(x,1,7)+'L'+p(x,1,232)} stroke="#8298aa" strokeWidth="1.8" strokeDasharray="7 5"/>)}
    {[106,118].map((z,i)=><g key={z}><path d={'M'+p(15,1,z)+'L'+p(643,1,z)} stroke="#081c2b" strokeWidth="6"/><path d={'M'+p(15,2,z)+'L'+p(643,2,z)} stroke={i===0?'#578cb4':'#7badbd'} strokeWidth="2.6"/></g>)}
    {Object.values(pos).map(([x,z])=><path key={x+','+z} d={'M'+p(x+28,1,z)+'L'+p(x+53,1,z)+'L'+p(x+53,1,z<100?106:118)} fill="none" stroke="#5682a2" strokeWidth="2"/>)}
    {dims.map((x,i)=><text key={x} x={project(x+20,23,0)[0]} y={project(x+20,23,0)[1]} transform={'rotate(7.87 '+p(x+20,23,0)+')'} fill="#b1cbe1" fontFamily="monospace" fontWeight="600" fontSize="10" letterSpacing=".8">{['PROCESS WATER','UTILITIES','PRODUCTION'][i]}</text>)}
    </g>;
});
function assetLabel(a:Asset,snapshot:Snapshot,layer:string){const v=assetValue(a,2,snapshot);return layer==='Power'?v===undefined?'N/A':valueText(v)+' kW':a.id;}
function AssetNode({asset:a,snapshot,layer,open}:{asset:Asset;snapshot:Snapshot;layer:string;open:(id:string)=>void}){
  const [x,z]=pos[a.id], s=assetStatus(a,snapshot), color=palette[s]; const label=assetLabel(a,snapshot,layer);
  return <g className="bp-node" role="button" tabIndex={0} aria-label={'Inspect '+a.id+' '+a.name} onClick={()=>open(a.id)} onKeyDown={e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();open(a.id);} }} transform={'translate('+p(x,0,z)+')'}>
    <title>{a.id} · {a.name} · {s} · {valueText(assetValue(a,2,snapshot))} kW</title>
    <rect x="-61" y="-58" width="124" height="90" rx="8" fill="transparent"/>
    <path className="bp-pad" d="M-65 2 -42 -18 62 -4 42 17Z" fill="#204668" stroke="#547c9d" strokeWidth="1"/>
    <EquipmentDrawing kind={a.kind} standby={a.state==='Standby'}/>
    <g transform="translate(-35 17)"><rect className="bp-tag" rx="4" width="77" height="20" fill="#0a2036" stroke="#4b7799"/><circle cx="10" cy="10" r="2.7" fill={color}/><text x="18" y="14" fontFamily="monospace" fontSize="12" fill="#e5f5ff" fontWeight="600">{label}</text></g>
  </g>;
}
export function BlueprintFloor({snapshot,open}:{snapshot:Snapshot;open:(id:string)=>void}){
  const [layer,setLayer]=useState('Condition');const small=useSyncExternalStore(subscribe,compact);
  return <section className="sf-panel sf-map-panel bp-panel" aria-labelledby="bp-title"><header className="bp-head"><div><span className="sf-eyebrow"><Layers3 size={13}/> DIGITAL TWIN</span><h2 id="bp-title">Factory floor</h2></div><div className="bp-switch" aria-label="Map layer">{[{label:'Condition',icon:Activity},{label:'Power',icon:Zap}].map(({label,icon:Icon})=><button key={label} aria-pressed={layer===label} onClick={()=>setLayer(label)}><Icon size={14}/>{label}</button>)}</div></header>
    <div className={'bp-stage'+(small?' bp-compact':'')}>
    {small ? <div className="bp-mobile-bays">{['Process water','Utilities','Production'].map(zone=><section key={zone}><h3>{zone}</h3><div>{assets.filter(a=>a.zone===zone).map(a=><button key={a.id} onClick={()=>open(a.id)} aria-label={'Inspect '+a.id+' '+a.name}><svg viewBox="-64 -62 128 88" aria-hidden="true"><EquipmentDrawing kind={a.kind} standby={a.state==='Standby'}/></svg><b><i style={{background:palette[assetStatus(a,snapshot)]}}/>{a.id}</b><small>{layer==='Power'?assetLabel(a,snapshot,layer):a.name}</small></button>)}</div></section>)}</div>
    : <svg className="bp-axon" viewBox="0 0 807 317" aria-label="Interactive isometric floor plan of three production areas"><defs><filter id={svgId+'-shadow'} x="-30%" width="160%" y="-90%" height="300%"><feGaussianBlur stdDeviation="9"/></filter></defs><g transform="translate(151 65)"><polygon points={[p(2,-10,2),p(659,-10,2),p(659,-10,238),p(2,-10,238)].join(' ')} fill="#020b14" opacity=".8" filter={'url(#'+svgId+'-shadow)'}/><Geometry/>{[...assets].sort((a,b)=>pos[a.id][1]-pos[b.id][1]||pos[a.id][0]-pos[b.id][0]).map(a=><AssetNode key={a.id} asset={a} snapshot={snapshot} layer={layer} open={open}/>)}</g><g aria-hidden="true" transform="translate(33 36)" fill="none" stroke="#6b8aa6" strokeWidth="1.4"><path d="M0 14V-6m0 20 14 3M0 14l-10 9"/><circle cy="14" r="2" fill="#93cde9"/></g><text aria-hidden="true" x="31" y="23" fill="#99b6cb" fontSize="9" fontFamily="monospace">Y</text></svg>}
    </div><div className="bp-footer"><div>{['Healthy','Attention','Critical','Standby','Unknown'].filter(s=>assets.some(a=>assetStatus(a,snapshot)===s)).map(s=><span key={s}><i style={{background:palette[s]}}/>{s}</span>)}</div><span className="bp-hint"><Box size={14}/>Select a machine to inspect</span></div></section>;
}
