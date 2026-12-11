import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Activity, Box, CalendarDays, ChartNoAxesCombined, ChevronRight, CircleHelp, Clock3, Download, Factory, LayoutDashboard, Menu, Printer, Search, Wrench, X, Zap } from 'lucide-react';
import { feed, useFeed } from '../data/store';
import { assessRisk } from '../data/risk';
import { demoProductionPlan } from '../data/maintenance';
import { read, type Snapshot } from '../data/telemetry';
import { byId, metrics, stations, type SensorId } from '../config/sensors';
import { MaintenanceDashboard } from '../ui/MaintenanceDashboard';
import { FeedControls } from '../ui/FeedControls';
import { assets, assetChannelLimit, assetHistory, assetStatus, assetValue, channels, statusClass, valueText, type Asset } from './factory';
import { analyzeRepairDay } from './dayAnalytics';
import { BarChart, TimeChart, exportCsv } from './Charts';
import './platform.css';
import { BlueprintFloor, InspectionQueue, equipmentImage } from './BlueprintFloor';

import { MachineInspectionPanel } from './MachineInspectionPanel';
const InspectionApp = lazy(() => import('../App'));
const dayClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const color = 'var(--sf-cyan, #59deff)';
const routeNow = () => location.hash === '#maintenance' || location.hash === '#inspection' ? 'inspection' : location.hash.replace(/^#\/?/, '') || 'factory';
function navigate(route: string) { location.hash = '/' + route; }
function Status({ value }: { value: string }) { return <span className={'sf-status ' + statusClass(value)}><i />{value}</span>; }
function Panel({ title, note, children, action, className = '' }: { title: string; note?: string; children: ReactNode; action?: ReactNode; className?: string }) { return <section className={'sf-panel ' + className}><header className="sf-panel-heading"><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{action}</header>{children}</section>; }
function downloadFleet(snapshot: Snapshot) {
  exportCsv('factory-machine-readings.csv', [['Asset', 'Name', 'Zone', 'Source', 'Status', 'Observed UTC', ...channels.map((c) => c.name + ' (' + c.unit + ')')], ...assets.map((a) => [a.id, a.name, a.zone, a.id === 'P-101' ? snapshot.source : 'demonstration', assetStatus(a, snapshot), new Date(snapshot.now).toISOString(), ...channels.map((c, i) => c.kinds && !c.kinds.includes(a.kind) ? null : assetValue(a, i, snapshot) ?? null)])]);
}
function MachineGlyph({ asset }: { asset: Asset }) {
  return <div className="sf-machine-glyph sf-equipment-art">
    <img src={equipmentImage(asset.id)} alt="" width="520" height="320" loading="lazy" />
  </div>;
}
function AssetCard({ asset, snapshot }: { asset: Asset; snapshot: Snapshot }) {
  return <button className="sf-asset-card" onClick={() => navigate('machine/' + asset.id)} aria-label={'Open ' + asset.id + ' ' + asset.name + ' digital twin'}><div className="sf-card-top"><span className="sf-mono">{asset.id}</span><Status value={assetStatus(asset, snapshot)} /></div><MachineGlyph asset={asset} /><h3>{asset.name}</h3><span className="sf-card-zone">{asset.zone} · {asset.rated} kW rated</span><div className="sf-card-readings"><span><small>Vibration</small><b>{valueText(assetValue(asset, 0, snapshot))}<em> mm/s</em></b></span><span><small>Temperature</small><b>{valueText(assetValue(asset, 1, snapshot))}<em> °C</em></b></span></div><span className="sf-open-twin">Open digital twin <Box size={15} /></span></button>;
}
function Fleet({ snapshot, compact = false }: { snapshot: Snapshot; compact?: boolean }) {
  const [search, setSearch] = useState(''), [zone, setZone] = useState('All areas'), [status, setStatus] = useState('All conditions');
  const filtered = assets.filter((a) => (a.id + ' ' + a.name).toLowerCase().includes(search.toLowerCase()) && (zone === 'All areas' || a.zone === zone) && (status === 'All conditions' || assetStatus(a, snapshot) === status));
  return <section className="sf-fleet"><div className="sf-section-head"><div><span className="sf-eyebrow">EQUIPMENT DIRECTORY</span><h2>{compact ? 'Machine directory' : 'Machine fleet'}</h2><p>Select any asset to explore its model, measurements, and condition.</p></div><span className="sf-count">{filtered.length} machines</span></div><div className="sf-filters"><label className="sf-search"><Search size={17} /><input aria-label="Search machines" placeholder="Search name or asset ID…" value={search} onChange={(e) => setSearch(e.target.value)} /></label><select aria-label="Filter by area" value={zone} onChange={(e) => setZone(e.target.value)}>{['All areas', 'Process water', 'Utilities', 'Production'].map((z) => <option key={z}>{z}</option>)}</select><select aria-label="Filter by condition" value={status} onChange={(e) => setStatus(e.target.value)}>{['All conditions', 'Healthy', 'Attention', 'Critical', 'Standby', 'Unknown'].map((s) => <option key={s}>{s}</option>)}</select></div><div className="sf-asset-grid">{filtered.map((a) => <AssetCard key={a.id} asset={a} snapshot={snapshot} />)}</div>{!filtered.length && <div className="sf-empty"><Search size={30} /><h3>No machines match these filters</h3><button className="sf-button" onClick={() => { setSearch(''); setZone('All areas'); setStatus('All conditions'); }}>Clear filters</button></div>}</section>;
}
function ProductionChart({ snapshot }: { snapshot: Snapshot }) {
  const production = demoProductionPlan(snapshot.now);
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(snapshot.now).map((p) => [p.type, p.value]));
  const date = [dateParts.year, dateParts.month, dateParts.day].join('-');
  const profile = analyzeRepairDay(production, { date, start: snapshot.now, end: snapshot.now, expectedLoss: 0, yieldPercent: 0, feasible: true });
  return <Panel title="Production outlook" note="Today’s illustrative production plan" action={<span className="sf-small-badge">Forecast</span>}><div className="sf-production-total"><strong>{valueText(profile.output, 0)} <small>tonnes</small></strong><span>planned today · {valueText(profile.averageLoad ?? undefined)}% average capacity</span></div><TimeChart title="Factory production forecast today" unit="t/h" series={[{ name: 'Production', color, points: profile.profile }]} /><div className="sf-forecast-note"><CalendarDays size={17} /><span>Find a repair window with less production loss.</span><button onClick={() => navigate('maintenance')}>Compare days</button></div></Panel>;
}
function Overview({ snapshot }: { snapshot: Snapshot }) {
  const conditions = assets.map(asset => assetStatus(asset, snapshot));
  const standby = conditions.filter(condition => condition === 'Standby').length;
  const running = conditions.filter(condition => !['Standby', 'Unknown'].includes(condition)).length;
  const alerts = conditions.filter(condition => ['Attention', 'Critical'].includes(condition)).length;
  const power = assets.reduce((sum, asset) => sum + (assetValue(asset, 2, snapshot) ?? 0), 0);
  const indicators = [
    { name: 'Assets on the floor', value: assets.length, note: 'Across 3 plant areas', icon: Factory },
    { name: 'Machines running', value: running, note: standby + ' on standby', icon: Activity },
    { name: 'Require inspection', value: alerts, note: 'Active condition alerts', icon: Wrench },
    { name: 'Measured power', value: valueText(power), note: 'kW · includes simulated assets', icon: Zap },
  ];
  const inspect = (id: string) => navigate('machine/' + id);
  return <>
    <header className="sf-page-heading route-page-title">
      <div><span className="sf-eyebrow">FACTORY OPERATIONS</span><h1>Factory control room</h1></div>
      <button className="sf-button sf-primary" onClick={() => navigate('maintenance')}><CalendarDays size={17} />Maintenance planner</button>
    </header>
    <div className="sf-overview-charts sf-blue-room">
      <BlueprintFloor snapshot={snapshot} open={inspect} />
      <InspectionQueue snapshot={snapshot} open={inspect} />
    </div>
    <div className="sf-kpi-grid route-kpis">
      {indicators.map(({ name, value, note, icon: Icon }) => (
        <article key={name} className={'sf-kpi' + (name === 'Require inspection' ? ' attention' : '')}>
          <div><span>{name}</span><Icon size={18} /></div><strong>{value}</strong><small>{note}</small>
        </article>
      ))}
    </div>
    <div className="route-secondary"><ProductionChart snapshot={snapshot} /></div>
    <Fleet snapshot={snapshot} compact />
  </>;
}
function Analytics({ snapshot }: { snapshot: Snapshot }) {
  return <><header className="sf-page-heading"><div><span className="sf-eyebrow">PERFORMANCE & CONDITION</span><h1>Factory analytics</h1><p>Compare current machine measurements and the plant’s production outlook.</p></div><button className="sf-button" onClick={() => downloadFleet(snapshot)}><Download size={16} /> Export readings</button></header><div className="sf-analytics-grid"><ProductionChart snapshot={snapshot} /><Panel title="Power by machine" note="Current active power · demo assets are simulated"><BarChart title="Active power by machine" unit="kW" items={assets.map((a) => ({ id: a.id, label: a.id, value: assetValue(a, 2, snapshot), sublabel: a.name }))} /></Panel><Panel title="Vibration comparison" note="Horizontal RMS · P-101 uses its selected data source"><BarChart title="Machine bearing vibration" unit="mm/s" items={assets.map((a) => ({ id: a.id, label: a.id, value: assetValue(a, 0, snapshot), color: ['Attention', 'Critical'].includes(assetStatus(a, snapshot)) ? 'var(--sf-amber, #ffbd70)' : color, sublabel: assetStatus(a, snapshot) }))} /></Panel><Panel title="Machine condition" note="Current readings across the illustrative factory"><div className="sf-condition-list">{assets.map((a) => <button key={a.id} onClick={() => navigate('machine/' + a.id)}><span><b>{a.id}</b><small>{a.name}</small></span><Status value={assetStatus(a, snapshot)} /><ChevronRight size={16} /></button>)}</div></Panel></div></>;
}
function MachineDetails({ asset, snapshot }: { asset: Asset; snapshot: Snapshot }) {
  const [seconds, setSeconds] = useState(60), [tab, setTab] = useState('Overview'), [sensor, setSensor] = useState<SensorId>('P1');
  const status = assetStatus(asset, snapshot);
  const source = asset.id === 'P-101' ? snapshot.source === 'live' ? 'Live feed · ' + snapshot.link : 'Simulation · ' + feed.scenario : 'Demo telemetry';
  const risk = asset.id === 'P-101' ? assessRisk(snapshot) : null;
  const readings = channels.map((c, i) => ({ ...c, index: i })).filter((c) => !c.kinds || c.kinds.includes(asset.kind));
  const save = () => {
    const histories = readings.map((c) => assetHistory(asset, c.index, snapshot, seconds));
    const times = [...new Set(histories.flatMap((h) => h.map((p) => p.time)))].sort((a, b) => a - b);
    const maps = histories.map((h) => new Map(h.map((p) => [p.time, p.value])));
    exportCsv(asset.id + '-telemetry.csv', [['Asset', 'Source', 'Time UTC', ...readings.map((c) => c.name + ' (' + c.unit + ')')], ...times.map((t) => [asset.id, source, new Date(t).toISOString(), ...maps.map((m) => m.get(t) ?? null)])]);
  };
  return <><header className="sf-page-heading sf-machine-heading"><div><button className="sf-breadcrumb-button" onClick={() => navigate('machines')}>Machine fleet / {asset.zone}</button><h1><span className="sf-machine-id">{asset.id}</span> {asset.name}</h1><p>{asset.duty} · {asset.rated} kW rated · {asset.id === 'P-101' ? 'Existing inspection model' : 'Illustrative equipment model'}</p></div><div className="sf-button-row"><button className="sf-button" onClick={save}><Download size={16} /> Export data</button><button className="sf-button" onClick={() => window.print()} aria-label="Print machine report"><Printer size={17} /></button></div></header><div className="sf-machine-tabs" role="tablist" aria-label="Machine details">{['Overview', 'Sensor channels', 'Asset information'].map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}<span className="sf-telemetry-source">{source}</span></div>
    {tab === 'Overview' && <><div className="sf-machine-workspace"><MachineInspectionPanel asset={asset} snapshot={snapshot} /><aside className="sf-panel sf-condition-card"><span className="sf-eyebrow">MACHINE CONDITION</span><Status value={status} /><h2>{status === 'Attention' || status === 'Critical' ? 'An inspection is due.' : status === 'Standby' ? 'Ready when needed.' : status === 'Unknown' ? 'Waiting for fresh data.' : 'Operating within limits.'}</h2><p>{asset.id === 'P-101' ? risk?.driver ? byId[risk.driver.station].name + ' · ' + metrics[risk.driver.metric].name + ' is driving this assessment.' : 'Condition is assessed from the available fresh sensor measurements.' : asset.id === 'C-201' ? 'The demo compressor has elevated bearing vibration. Review the trend before arranging an inspection.' : 'Sample measurements demonstrate the factory monitoring workflow.'}</p><div className="sf-condition-readings">{readings.slice(0, 4).map((c) => <div key={c.name}><span>{c.name}</span><b>{valueText(assetValue(asset, c.index, snapshot), c.index === 3 ? 0 : 1)} <small>{c.unit}</small></b></div>)}</div>{asset.id === 'P-101' ? <button className="sf-button sf-primary" onClick={() => navigate('maintenance')}><CalendarDays size={17} /> Plan maintenance</button> : <span className="sf-demo-note">Demonstration asset · no live plant connection</span>}<small className="sf-updated"><Clock3 size={14} /> {timeClock.format(snapshot.now)} · Casablanca</small></aside></div><div className="sf-section-head"><div><span className="sf-eyebrow">OPERATING MEASUREMENTS</span><h2>Sensor trends</h2><p>{asset.id === 'P-101' ? 'Available session history, updated each second. Missing samples remain gaps.' : 'Deterministic simulated measurements for this demo asset.'}</p></div><div className="sf-segment" aria-label="Chart time range">{[[60, '60 sec'], [300, '5 min'], [900, '15 min']].map(([s, label]) => <button key={s} aria-pressed={seconds === s} onClick={() => setSeconds(Number(s))}>{label}</button>)}</div></div><div className="sf-telemetry-grid">{readings.map((c) => { const history = assetHistory(asset, c.index, snapshot, seconds); const observed = history.flatMap(p => typeof p.value === 'number' && Number.isFinite(p.value) ? [p.value] : []); const stats = [['Min', observed.length ? Math.min(...observed) : undefined], ['Mean', observed.length ? observed.reduce((a,b) => a+b,0) / observed.length : undefined], ['Max', observed.length ? Math.max(...observed) : undefined]] as const; return <Panel key={c.name} title={c.name} action={<span className="sf-channel-unit">{c.unit}</span>}><TimeChart title={asset.id + ' ' + c.name} unit={c.unit} threshold={assetChannelLimit(asset,c.index)} series={[{ name: asset.id, color: c.index === 0 ? 'var(--sf-amber, #ffbd70)' : c.index === 1 ? 'var(--sf-blue, #84b4ff)' : color, points: history }]} /><dl className="sf-signal-stats" aria-label={c.name + ' summary for selected range'}>{stats.map(([label,v])=><div key={label}><dt>{label}</dt><dd>{valueText(v,c.index===3?0:1)} <small>{c.unit}</small></dd></div>)}</dl></Panel>; })}</div></>}
    {tab === 'Sensor channels' && <Panel title="Sensor readings" note={asset.id === 'P-101' ? 'Select a station to inspect all its measurement channels.' : 'Illustrative measurements · no physical sensors are connected.'}>{asset.id === 'P-101' ? <><div className="sf-station-picker">{stations.map((st) => <button key={st.id} aria-pressed={sensor === st.id} onClick={() => setSensor(st.id)}>{st.id}<small>{st.name}</small></button>)}</div><div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Channel</th><th>Reading</th><th>Unit</th><th>Source</th></tr></thead><tbody>{byId[sensor].keys.map((k) => <tr key={k}><th>{metrics[k].name}</th><td className="sf-mono">{valueText(read(snapshot, sensor, k), 2)}</td><td>{metrics[k].unit}</td><td>{source}</td></tr>)}</tbody></table></div><details className="sf-feed-settings"><summary>Data source & simulation controls</summary><FeedControls /></details></> : <div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Channel</th><th>Reading</th><th>Unit</th><th>Source</th></tr></thead><tbody>{readings.map((c) => <tr key={c.name}><th>{c.name}</th><td>{valueText(assetValue(asset, c.index, snapshot), 2)}</td><td>{c.unit}</td><td>Demonstration</td></tr>)}</tbody></table></div>}</Panel>}
    {tab === 'Asset information' && <Panel title="Asset record" note="Illustrative equipment directory. Confirm installed equipment specifications before using a live connection."><dl className="sf-asset-record">{[['Asset ID', asset.id], ['Equipment', asset.name], ['Area', asset.zone], ['Duty', asset.duty], ['Rated motor power', asset.rated + ' kW'], ['Demo commissioning year', asset.commissioned], ['Model', 'Procedural illustration, not manufacturer CAD'], ['Data source', source], ['Maintenance forecasting', asset.id === 'P-101' ? 'Condition-based P-101 forecast and plant production plan' : 'Not connected for this demonstration asset']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Panel>}
  </>;
}

export default function Platform() {
  const snapshot = useFeed();
  const [route, setRoute] = useState(routeNow), [mobileNav, setMobileNav] = useState(false);
  useEffect(() => { feed.start(); if (routeNow() !== 'inspection') feed.setScenario('Progressive bearing wear'); return () => feed.stop(); }, []);
  useEffect(() => { const sync = () => { setRoute(routeNow()); setMobileNav(false); document.querySelector('.sf-main')?.scrollTo(0, 0); }; window.addEventListener('hashchange', sync); window.addEventListener('popstate', sync); return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); }; }, []);
  useEffect(() => { if (route !== 'inspection') document.title = (route === 'factory' ? 'Factory overview' : route.startsWith('machine/') ? route.split('/')[1] + ' digital twin' : route === 'maintenance' ? 'Maintenance planner' : route === 'machines' ? 'Machine fleet' : 'Factory analytics') + ' · SmartFactory'; }, [route]);
  const selected = route.startsWith('machine/') ? assets.find((a) => a.id === route.split('/')[1]) : null;
  const nav = [['factory', 'Factory overview', LayoutDashboard], ['machines', 'Machine fleet', Factory], ['analytics', 'Analytics', ChartNoAxesCombined], ['maintenance', 'Maintenance', CalendarDays]] as const;
  if (route === 'inspection') return <Suspense fallback={<div className="loading">Loading factory inspection…</div>}><InspectionApp onDashboard={() => navigate('factory')} /></Suspense>;
  return <div className="sf-platform"><aside className={'sf-sidebar' + (mobileNav ? ' open' : '')}><a className="sf-brand" href="#/factory"><div className="sf-brand-icon"><Factory size={25} /></div><span>SmartFactory<small>DIGITAL TWIN PLATFORM</small></span></a><button className="sf-mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={20} /></button><div className="sf-workspace-switch"><span className="sf-plant-avatar">SF</span><span><strong>Factory workspace</strong><small>Demonstration plant</small></span></div><span className="sf-nav-label">WORKSPACE</span><nav aria-label="Platform navigation">{nav.map(([id, label, Icon]) => <a href={'#/' + id} key={id} aria-current={route === id || id === 'machines' && selected ? 'page' : undefined} className={route === id || id === 'machines' && selected ? 'active' : ''}><Icon size={19} /><span>{label}</span>{id === 'machines' && <small>6</small>}</a>)}</nav><div className="sf-sidebar-bottom"><div className="sf-demo-explainer"><CircleHelp size={19} /><strong>Explore the platform</strong><p>The factory inventory and additional machines use sample data. P-101 supports your existing live feed.</p></div><a className="sf-sidebar-site" href="https://github.com/aymanboufounas/digital-twin" target="_blank" rel="noreferrer"><Box size={18} /><span>Project repository</span></a><div className="sf-workspace-profile"><span>AB</span><div><strong>Ayman Boufounas</strong><small>Factory workspace</small></div></div></div></aside><main className="sf-main"><header className="sf-topbar"><div><button className="sf-mobile-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation"><Menu size={21} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{selected ? 'Digital twin' : route === 'factory' ? 'Factory overview' : route === 'machines' ? 'Machine fleet' : route === 'maintenance' ? 'Maintenance' : 'Analytics'}</strong></div><div><span className="sf-demo-badge">Demo factory</span><time>{dayClock.format(snapshot.now)}</time><span className="sf-blue-time" title="Plant time in Casablanca">{timeClock.format(snapshot.now)}</span><button className="sf-button sf-report-export" onClick={() => downloadFleet(snapshot)}><Download size={15} /> Export report</button></div></header><div className={'sf-content' + (route === 'maintenance' ? ' sf-maintenance-content' : '')}>
    {route === 'factory' ? <Overview snapshot={snapshot} /> : route === 'machines' ? <><header className="sf-page-heading"><div><span className="sf-eyebrow">ASSET MANAGEMENT</span><h1>Machine fleet</h1><p>Explore the factory’s equipment by area and condition.</p></div></header><Fleet snapshot={snapshot} /></> : route === 'analytics' ? <Analytics snapshot={snapshot} /> : route === 'maintenance' ? <MaintenanceDashboard embedded onBack={() => navigate('factory')} /> : selected ? <MachineDetails key={selected.id} asset={selected} snapshot={snapshot} /> : <div className="sf-empty"><h1>Machine not found</h1><button className="sf-button" onClick={() => navigate('machines')}>Open machine fleet</button></div>}
    <footer className="sf-platform-footer"><span>SmartFactory · Factory operations</span><span>Illustrative equipment & forecasts · Africa/Casablanca</span></footer></div></main></div>;
}
