import { memo } from 'react';
import type { AssetKind } from './factory';

type V = [number, number, number];
export const project = (x: number, y: number, z: number) => [x * .94 - z * .55, x * .13 + z * .50 - y] as const;
const points = (verts: V[]) => verts.map(v => project(...v).join(',')).join(' ');
type Palette = [string, string, string];
const enamel: Palette = ['#4b9ded','#285ca9','#377cc2'];
const steel: Palette = ['#b3c9df','#56718c','#7997b2'];
const dark: Palette = ['#516578','#243849','#30495e'];
const amber: Palette = ['#e8b667','#8d602d','#b08040'];

export function Plate({ x, y, z, w, h, d, coat = enamel }: {x:number; y:number; z:number; w:number; h:number; d:number; coat?:Palette}) {
  const a:V=[x,y+h,z], b:V=[x+w,y+h,z], c:V=[x+w,y+h,z+d], e:V=[x,y+h,z+d];
  return <g stroke="#0a233d" strokeWidth=".65" strokeLinejoin="round"><polygon points={points([a,b,c,e])} fill={coat[0]}/><polygon points={points([e,c,[x+w,y,z+d],[x,y,z+d]])} fill={coat[2]}/><polygon points={points([b,[x+w,y,z], [x+w,y,z+d],c])} fill={coat[1]}/></g>;
}
function Shaft({ x,y,z,len,r,axis='x',coat=enamel }: {x:number;y:number;z:number;len:number;r:number;axis?:'x'|'y'|'z';coat?:Palette}){
  const pos=(i:number, cap:number):V=>{const a=Math.PI*i/10, u=r*Math.cos(a), v=r*Math.sin(a);return axis==='x'?[x+cap,y+u,z+v]:axis==='y'?[x+u,y+cap,z+v]:[x+u,y+v,z+cap]};
  // Draw the far ring first, then the lit barrel and finally the visible end face.
  const strips=Array.from({length:20},(_,i)=>({i,depth:[pos(i,0),pos(i+1,0)].reduce((sum,p)=>sum+p[0]*.15+p[2]+p[1]*.65,0)})).sort((a,b)=>a.depth-b.depth);
  return <g><polygon fill={coat[1]} points={points(strips.map((_,i)=>pos(i,0)))}/>{strips.map(({i})=><polygon key={i} points={points([pos(i,0),pos(i+1,0),pos(i+1,len),pos(i,len)])} fill={coat[Math.cos((i+.5)*Math.PI/10)>.38 ? 0 : Math.sin((i+.5)*Math.PI/10)>.2 ? 2 : 1]} />)}<polygon points={points(strips.map((_,i)=>pos(i,len)))} fill={axis==='y'?coat[0]:coat[1]} stroke={coat[0]} strokeWidth=".85"/></g>;
}
function Pipe({pts, color='#a6c6dc', width=2}: {pts:V[];color?:string;width?:number}){return <polyline points={points(pts)} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round"/>;}
function Motor({x=0,y=0,z=0}:{x?:number;y?:number;z?:number}){return <g transform={'translate('+project(x,y,z).join(' ')+')'}><Plate x={-19} y={2} z={-11} w={38} h={5} d={22} coat={dark}/><Shaft x={-18} y={18} z={0} len={32} r={13}/>{Array.from({length:8},(_,i)=><Shaft key={i} x={-15+i*3.3} y={18} z={0} len={1.4} r={14}/>)}<Shaft x={12} y={18} z={0} len={6} r={13} coat={steel}/><Shaft x={18} y={18} z={0} len={9} r={4} coat={steel}/><Plate x={-9} y={29} z={-5} w={13} h={6} d={10}/></g>;}
export const EquipmentDrawing = memo(function EquipmentDrawing({kind, standby=false}:{kind:AssetKind;standby?:boolean}) {
  return <g opacity={standby?.85:1}><Plate x={-47} y={0} z={-21} w={94} h={3} d={42} coat={dark}/>
    {kind==='pump' && <><Motor x={-17} y={3}/><Shaft x={8} y={21} z={0} len={10} r={7} coat={amber}/><Plate x={18} y={3} z={-9} w={19} h={7} d={18}/><Shaft x={18} y={22} z={0} len={15} r={16}/><Shaft x={32} y={22} z={0} len={12} r={8} coat={steel}/><Shaft x={43} y={22} z={0} len={3.5} r={12} coat={steel}/><Shaft x={25} y={30} z={-1} len={13} r={6} axis="y"/><Shaft x={25} y={43} z={-1} len={3} r={10} axis="y" coat={steel}/><Shaft x={25} y={46} z={-1} len={.4} r={5} axis="y" coat={dark}/></>}
    {kind==='motor' && <><g transform="scale(1.42)"><Motor y={2}/></g><Pipe pts={[[-8,51,0],[-10,51,7],[-12,45,12],[-20,39,16]]} color="#8bb8d9" width={1.6}/></>}
    {kind==='compressor' && <><Plate x={-27} y={3} z={-10} w={6} h={8} d={20} coat={steel}/><Plate x={24} y={3} z={-10} w={6} h={8} d={20} coat={steel}/><Shaft x={-35} y={19} z={0} len={72} r={13}/><Shaft x={34} y={19} z={0} len={3} r={12} coat={steel}/><Plate x={-25} y={31} z={-7} w={52} h={3} d={14} coat={steel}/><g transform="translate(5 -22) scale(.58)"><Motor/></g>{[-17,-3].map((x,i)=><g key={x}><Shaft x={x} y={34} z={-3+i*7} len={12} r={6} axis="y" coat={steel}/>{[0,1,2,3].map(n=><Shaft key={n} x={x} y={36+n*3} z={-3+i*7} len={1.3} r={8} axis="y" coat={dark}/>)}</g>)}<Pipe pts={[[-17,47,-2],[-17,53,-2],[9,53,-2],[9,27,0]]} color="#d9985c" width={2.2}/><Shaft x={22} y={35} z={6} len={7} r={1.4} axis="y" coat={steel}/><Shaft x={22} y={42} z={6} len={3} r={4} axis="z" coat={steel}/></>}
    {kind==='fan' && <><Plate x={-19} y={3} z={-8} w={5} h={20} d={18} coat={steel}/><Plate x={13} y={3} z={-8} w={5} h={20} d={18} coat={steel}/><Shaft x={0} y={30} z={-15} len={25} r={23} axis="z"/><Shaft x={0} y={30} z={10} len={1} r={20} axis="z" coat={dark}/>{Array.from({length:7},(_,i)=>{const a=i*Math.PI*2/7;const pt=(radius:number,theta:number):V=>[Math.cos(theta)*radius,30+Math.sin(theta)*radius,12];return <polygon key={i} points={points([pt(3,a),pt(16,a-.28),pt(19,a+.07),pt(15,a+.46),pt(3,a+.31)])} fill={steel[i%3]}/>})}<Shaft x={0} y={30} z={12} len={3} r={4} axis="z" coat={steel}/></>}
    {kind==='conveyor' && <>{[-37,28].flatMap(x=>[-13,10].map(z=><Plate key={x+','+z} x={x} y={3} z={z} w={5} h={19} d={4} coat={steel}/>))}<Plate x={-44} y={21} z={-16} w={87} h={5} d={32} coat={dark}/>{Array.from({length:12},(_,i)=><Shaft key={i} x={-40+i*7} y={27} z={-15} len={30} r={2.7} axis="z" coat={steel}/>)}<Plate x={-45} y={22} z={16} w={90} h={6} d={2}/><Shaft x={28} y={21} z={18} len={9} r={6} axis="z"/><Pipe pts={[[-40,34,-16],[39,34,-16]]} width={1.8}/></>}
  </g>;
});
